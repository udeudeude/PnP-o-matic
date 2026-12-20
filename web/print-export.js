/* Vector-preserving duplex PDF sheet exporter.
 * Consumes a canonical deck whose cards reference PDF page indices rather
 * than a platform-specific file picker. Both browser and Mac wrapper can call
 * this module with the same cards, layout and PDF.js/pdf-lib integration.
 *
 * Ordinary sheets embed finished card faces. With source bleed enabled, this
 * module instead embeds the ORIGINAL source PDF, aligning a user-confirmed trim
 * rectangle with the cut frame and exposing existing source art in gutters.
 * Never invent bleed by scaling or stretching a finished card.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.PnPPrintExport=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function abortIfNeeded(signal){
    if(signal?.aborted){
      const error=new Error('Print export cancelled.');
      error.name='AbortError';
      throw error;
    }
  }
  function checkCards(cards,sourceCount){
    if(!Array.isArray(cards)||!cards.length)
      throw new RangeError('Add at least one card.');
    let total=0,fronts=false,backs=false;
    for(const card of cards){
      if(!card||typeof card!=='object'||Array.isArray(card))
        throw new TypeError('Each card must be an object.');
      const checkIndex=value=>value===null||(
        Number.isSafeInteger(value)&&value>=0&&value<sourceCount);
      if(!checkIndex(card.frontPage)||!checkIndex(card.backPage))
        throw new RangeError('Card references a missing PDF page.');
      const quantity=card.copies===undefined?1:card.copies;
      if(!Number.isSafeInteger(quantity)||quantity<1||quantity>99)
        throw new RangeError('Each card needs 1 to 99 copies.');
      total+=quantity;
      if(total>10000)throw new RangeError('Print decks currently support at most 10,000 card instances.');
      fronts ||= card.frontPage!==null;
      backs ||= card.backPage!==null;
    }
    if(!fronts&&!backs)throw new RangeError('At least one card side needs artwork.');
    return {total,fronts,backs};
  }
  // Pure geometry: map the visible, unrotated PDF source around its actual
  // trim rectangle into a cut frame. Only real source art can fill the gutter.
  function originalPlacement({visible,angle=0,insets,frame,bleed,fit='fit',CardLayout}){
    if(!CardLayout?.displaySize||!CardLayout?.rotatedFormPlacement||
      !CardLayout?.trimSourceBox)throw new TypeError('PDF source geometry requires CardLayout.');
    if(!visible||![visible.x,visible.y,visible.width,visible.height,
      frame?.x,frame?.y,frame?.width,frame?.height,bleed].every(Number.isFinite)||
      visible.width<=0||visible.height<=0||frame.width<=0||frame.height<=0||bleed<0)
      throw new RangeError('Invalid source or print-frame geometry.');
    if(!insets||!['left','right','top','bottom'].every(key=>
      Number.isFinite(insets[key])&&insets[key]>=0))
      throw new RangeError('Source bleed needs valid trim measurements on all four sides.');
    if(!['fit','fill'].includes(fit))throw new RangeError('Fit must be fit or fill.');
    const trim=CardLayout.trimSourceBox(visible,insets,angle);
    const dim=CardLayout.displaySize(trim.right-trim.left,trim.top-trim.bottom,angle);
    const scale=fit==='fill'?
      Math.max(frame.width/dim.width,frame.height/dim.height):
      Math.min(frame.width/dim.width,frame.height/dim.height);
    const dx=(frame.width-dim.width*scale)/2,dy=(frame.height-dim.height*scale)/2;
    // The full source must reach every gutter edge. Reject absent or
    // insufficient bleed instead of exporting a deceptively white seam.
    const reach={left:insets.left*scale-dx,right:insets.right*scale-dx,
      bottom:insets.bottom*scale-dy,top:insets.top*scale-dy};
    if(bleed>0&&Object.values(reach).some(value=>value+0.001<bleed))
      throw new RangeError('Source artwork does not extend far enough for the requested print bleed. Increase the source trim margin, use smaller bleed, or print without bleed.');
    const placement=CardLayout.rotatedFormPlacement(visible.width,visible.height,angle);
    return {
      embedBox:{left:visible.x,bottom:visible.y,
        right:visible.x+visible.width,top:visible.y+visible.height},
      draw:{x:frame.x+dx-insets.left*scale+placement.x*scale,
        y:frame.y+dy-insets.bottom*scale+placement.y*scale,
        width:visible.width*scale,height:visible.height*scale,
        angle:placement.angle},
      reach
    };
  }
  // In an explicit page-box mode, the selected box is the *cut* boundary.
  // Embed the entire MediaBox, not the CropBox: artwork outside a restrictive
  // CropBox may be needed for genuine bleed. This also keeps /Rotate correct.
  const BOX_GETTERS=Object.freeze({
    trim:'getTrimBox',crop:'getCropBox',bleed:'getBleedBox',media:'getMediaBox'
  });
  function sourceBounds(page,choice,trimInsets,CardLayout){
    if(!CardLayout?.visibleBox||!CardLayout?.trimSourceBox||
      !CardLayout?.sourceInsetsToDisplay)
      throw new TypeError('Page-box printing requires CardLayout.');
    const media=page.getMediaBox(),angle=page.getRotation().angle;
    let selected;
    if(choice==='automatic'){
      const visible=CardLayout.visibleBox(media,page.getCropBox());
      selected=CardLayout.trimSourceBox(visible,trimInsets,angle);
    }else{
      let box;
      if(choice==='pdfAuto'){
        const trim=page.getTrimBox(),crop=page.getCropBox();
        // Match the original Mac automatic choice: PDFKit may synthesize
        // TrimBox, so use it only when smaller than the effective CropBox.
        const distinct=trim.width>0&&trim.height>0&&
          trim.width<=crop.width&&trim.height<=crop.height&&
          (Math.abs(trim.width-crop.width)>0.5||Math.abs(trim.height-crop.height)>0.5);
        box=distinct?trim:crop;
      }else box=page[BOX_GETTERS[choice]]();
      // Explicit boxes follow PDF defaults (Trim/Bleed => Crop => Media).
      // The MediaBox is the ultimate boundary for physical source artwork.
      const rect=CardLayout.visibleBox(media,box);
      selected={left:rect.x,bottom:rect.y,
        right:rect.x+rect.width,top:rect.y+rect.height};
    }
    const raw={left:selected.left-media.x,
      right:media.x+media.width-selected.right,
      bottom:selected.bottom-media.y,
      top:media.y+media.height-selected.top};
    if(Object.values(raw).some(v=>v< -0.001))
      throw new RangeError('Selected PDF page box extends beyond its MediaBox.');
    return {visible:media,angle,
      insets:CardLayout.sourceInsetsToDisplay(raw,angle)};
  }
  async function build({source,PDFLib,PrintLayout,cards,paper='letter',
    orientation='portrait',flip='longEdge',cutStyle='edgeMarks',
    cardWidth,cardHeight,fit='fit',bleed=0,trimInsets=null,pageBox='automatic',CardLayout,
    sides='both',backOffsetX=0,backOffsetY=0,signal,onProgress}){
    abortIfNeeded(signal);
    if(!source||typeof source.getPageCount!=='function'||
      !PDFLib||typeof PDFLib.PDFDocument?.create!=='function'||
      !PrintLayout||typeof PrintLayout.layout!=='function')
      throw new TypeError('Expected a PDF document, PDF library, and print planner.');
    if(!['fit','fill'].includes(fit))throw new RangeError('Fit must be fit or fill.');
    // Registration correction moves back artwork only, not the cut guides.
    // Defaults are zero, so all existing printed output is unchanged.
    const maxOffset=5*(PrintLayout.MM||72/25.4);
    if(![backOffsetX,backOffsetY].every(v=>Number.isFinite(v)&&Math.abs(v)<=maxOffset))
      throw new RangeError('Back registration offsets must be within ±5 mm.');
    if(!Number.isFinite(bleed)||bleed<0||bleed>36)
      throw new RangeError('Print bleed must be between 0 and 36 PDF points.');
    if(pageBox!=='automatic'&&pageBox!=='pdfAuto'&&
      !Object.prototype.hasOwnProperty.call(BOX_GETTERS,pageBox))
      throw new RangeError('Unknown PDF artwork page box.');
    if(bleed>0&&pageBox==='automatic'&&!trimInsets)
      throw new TypeError('Source bleed requires the original PDF and trim measurements.');
    if((bleed>0||pageBox!=='automatic')&&!CardLayout)
      throw new TypeError('Page-box printing requires CardLayout.');
    const pageCount=source.getPageCount();
    const meta=checkCards(cards,pageCount);
    if(!['both','front','back'].includes(sides))
      throw new RangeError('Print sides must be both, front, or back.');
    if(sides==='front'&&!meta.fronts)
      throw new RangeError('No front artwork to print. Choose back sheets or add fronts.');
    if(sides==='back'&&!meta.backs)
      throw new RangeError('No back artwork to print. Choose front sheets or add backs.');
    // Front and back passes MUST keep the same cut frames as the combined
    // duplex export. Selecting only back pages must not change their size
    // when the backs' source PDF dimensions differ from the fronts.
    const first=cards.find(c=>c.frontPage!==null||c.backPage!==null);
    const firstSource=source.getPage(first.frontPage??first.backPage);
    // Native "PDF page size" means the chosen artwork boundary, not the
    // MediaBox. Respect it when a source-sized print omits custom dimensions.
    let sourceSize={width:firstSource.getWidth(),height:firstSource.getHeight()};
    if(pageBox!=='automatic'){
      const bounds=sourceBounds(firstSource,pageBox,null,CardLayout);
      const trim=CardLayout.trimSourceBox(bounds.visible,bounds.insets,bounds.angle);
      sourceSize=CardLayout.displaySize(trim.right-trim.left,
        trim.top-trim.bottom,bounds.angle);
    }
    const size={width:cardWidth??sourceSize.width,height:cardHeight??sourceSize.height};
    const layout=PrintLayout.layout({cardWidth:size.width,cardHeight:size.height,
      paper,orientation,cutStyle,bleed});
    const pages=PrintLayout.pagePlan(meta.total,{
      fronts:meta.fronts&&sides!=='back',backs:meta.backs&&sides!=='front',
      flip,orientation
    });
    const instances=[];
    cards.forEach((card,index)=>{for(let j=0;j<(card.copies??1);j++)instances.push(index);});
    const output=await PDFLib.PDFDocument.create();
    const embeds=new Map(),originalEmbeds=new Map();
    const getEmbed=async index=>{
      if(!embeds.has(index)){
        // pdf-lib embeds PDF vector content, not a flattened screenshot.
        const embedded=await output.embedPage(source.getPage(index));
        embeds.set(index,embedded);
      }
      return embeds.get(index);
    };
    for(let pageIndex=0;pageIndex<pages.length;pageIndex++){
      abortIfNeeded(signal);
      const plan=pages[pageIndex];
      const sheet=output.addPage([layout.width,layout.height]);
      const dx=plan.side==='back'?backOffsetX:0;
      const dy=plan.side==='back'?backOffsetY:0;
      for(const placement of plan.placements){
        abortIfNeeded(signal);
        const card=cards[instances[placement.cardIndex]];
        const sourceIndex=plan.side==='front'?card.frontPage:card.backPage;
        if(sourceIndex===null)continue;
        const frame=layout.frames[placement.physicalSlot];
        if(bleed>0||pageBox!=='automatic'){
          const original=source.getPage(sourceIndex);
          const bounds=sourceBounds(original,pageBox,trimInsets,CardLayout);
          const geometry=originalPlacement({...bounds,
            frame,bleed:layout.bleed,fit,CardLayout});
          // The clipped gutter stays put while the back artwork shifts.
          // Verify that the original source still reaches all gutter edges.
          if(layout.bleed>0&&(
            geometry.reach.left+dx+0.001<layout.bleed||
            geometry.reach.right-dx+0.001<layout.bleed||
            geometry.reach.bottom+dy+0.001<layout.bleed||
            geometry.reach.top-dy+0.001<layout.bleed))
            throw new RangeError('Back registration offset exceeds available source bleed. Reduce the offset or print without bleed.');
          // Page embedding preserves PDF vectors and rotation metadata is
          // handled explicitly. Clip each enlarged rectangle to its own gutter.
          if(!originalEmbeds.has(sourceIndex))
            originalEmbeds.set(sourceIndex,await output.embedPage(original,geometry.embedBox));
          const embedded=originalEmbeds.get(sourceIndex);
          sheet.pushOperators(PDFLib.pushGraphicsState(),
            PDFLib.rectangle(frame.x-layout.bleed,frame.y-layout.bleed,
              frame.width+2*layout.bleed,frame.height+2*layout.bleed),
            PDFLib.clip(),PDFLib.endPath());
          sheet.drawPage(embedded,{x:geometry.draw.x+dx,y:geometry.draw.y+dy,
            width:geometry.draw.width,height:geometry.draw.height,
            rotate:PDFLib.degrees(geometry.draw.angle)});
          sheet.pushOperators(PDFLib.popGraphicsState());
        }else{
          const embedded=await getEmbed(sourceIndex);
          const scale=fit==='fill'
            ?Math.max(frame.width/embedded.width,frame.height/embedded.height)
            :Math.min(frame.width/embedded.width,frame.height/embedded.height);
          const w=embedded.width*scale,h=embedded.height*scale;
          if(!Number.isFinite(scale)||scale<=0)
            throw new RangeError('Artwork has invalid dimensions.');
          // Existing zero-bleed output is unchanged.
          sheet.pushOperators(PDFLib.pushGraphicsState(),
            PDFLib.rectangle(frame.x,frame.y,frame.width,frame.height),
            PDFLib.clip(),PDFLib.endPath());
          sheet.drawPage(embedded,{x:frame.x+(frame.width-w)/2+dx,
            y:frame.y+(frame.height-h)/2+dy,width:w,height:h});
          sheet.pushOperators(PDFLib.popGraphicsState());
        }
      }
      // Cut guides are always drawn after the artwork.
      const ink=PDFLib.rgb(0.25,0.25,0.25);
      for(const line of layout.cutSegments){
        sheet.drawLine({start:{x:line.x1,y:line.y1},
          end:{x:line.x2,y:line.y2},thickness:0.35,color:ink,opacity:0.8});
      }
      if(typeof onProgress==='function')
        onProgress({page:pageIndex+1,totalPages:pages.length,side:plan.side});
    }
    abortIfNeeded(signal);
    const bytes=await output.save();
    abortIfNeeded(signal);
    return {bytes,cardCount:meta.total,sheetCount:Math.ceil(meta.total/9),
      pageCount:pages.length,scale:layout.scale,layout,pages};
  }
  return Object.freeze({build,checkCards,originalPlacement,sourceBounds});
});
