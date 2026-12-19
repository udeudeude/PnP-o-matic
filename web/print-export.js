/* Vector-preserving duplex PDF sheet exporter.
 * Consumes a canonical deck whose cards reference PDF page indices rather
 * than a platform-specific file picker. Both browser and Mac wrapper can call
 * this module with the same cards, layout and PDF.js/pdf-lib integration.
 *
 * Source pages are FINISHED card faces (for example from trimmedPdf()). Original
 * source bleed cannot be inferred from a trimmed PDF; geometry may reserve
 * space for bleed, but a production release must add a separate source-bleed
 * adapter before offering true extended-artwork printing.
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
  async function build({source,PDFLib,PrintLayout,cards,paper='letter',
    orientation='portrait',flip='longEdge',cutStyle='edgeMarks',
    cardWidth,cardHeight,fit='fit',signal,onProgress}){
    abortIfNeeded(signal);
    if(!source||typeof source.getPageCount!=='function'||
      !PDFLib||typeof PDFLib.PDFDocument?.create!=='function'||
      !PrintLayout||typeof PrintLayout.layout!=='function')
      throw new TypeError('Expected a PDF document, PDF library, and print planner.');
    if(!['fit','fill'].includes(fit))throw new RangeError('Fit must be fit or fill.');
    const pageCount=source.getPageCount();
    const meta=checkCards(cards,pageCount);
    // The first nonempty face is a safe default for custom card dimensions.
    const first=cards.find(c=>c.frontPage!==null||c.backPage!==null);
    const firstSource=source.getPage(first.frontPage??first.backPage);
    const size={width:cardWidth??firstSource.getWidth(),height:cardHeight??firstSource.getHeight()};
    const layout=PrintLayout.layout({cardWidth:size.width,cardHeight:size.height,
      paper,orientation,cutStyle,bleed:0});
    const pages=PrintLayout.pagePlan(meta.total,{fronts:meta.fronts,backs:meta.backs,flip,orientation});
    const instances=[];
    cards.forEach((card,index)=>{for(let j=0;j<(card.copies??1);j++)instances.push(index);});
    const output=await PDFLib.PDFDocument.create();
    const embeds=new Map();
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
      for(const placement of plan.placements){
        abortIfNeeded(signal);
        const card=cards[instances[placement.cardIndex]];
        const sourceIndex=plan.side==='front'?card.frontPage:card.backPage;
        if(sourceIndex===null)continue;
        const embedded=await getEmbed(sourceIndex),frame=layout.frames[placement.physicalSlot];
        const scale=fit==='fill'
          ?Math.max(frame.width/embedded.width,frame.height/embedded.height)
          :Math.min(frame.width/embedded.width,frame.height/embedded.height);
        const w=embedded.width*scale,h=embedded.height*scale;
        if(!Number.isFinite(scale)||scale<=0)
          throw new RangeError('Artwork has invalid dimensions.');
        // Clip to the actual cut rectangle, even for Fill artwork.
        sheet.pushOperators(PDFLib.pushGraphicsState(),
          PDFLib.rectangle(frame.x,frame.y,frame.width,frame.height),
          PDFLib.clip(),PDFLib.endPath());
        sheet.drawPage(embedded,{x:frame.x+(frame.width-w)/2,
          y:frame.y+(frame.height-h)/2,width:w,height:h});
        sheet.pushOperators(PDFLib.popGraphicsState());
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
  return Object.freeze({build,checkCards});
});
