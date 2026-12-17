/* Bounded-canvas digital card export.
 * Holds at most one full-resolution face, one card back, a contact-sheet thumbnail,
 * and one Tabletop Simulator sheet in decoded canvas memory at a time.
 * ZIP and PDF bytes still scale with the size of the finished deck.
 */
(function (root, factory) {
  const api=factory();
  if (typeof module === 'object' && module.exports) module.exports=api;
  if (root) root.CardExporter=api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function toBlob(canvas) {
    return new Promise((resolve,reject) =>
      canvas.toBlob(value => value ? resolve(value) : reject(Error('PNG encoding failed')), 'image/png'));
  }

  function makeCanvas(width,height) {
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width<1 || height<1)
      throw Error('Invalid canvas dimensions.');
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    return canvas;
  }
  function release(canvas) {
    if(canvas){canvas.width=0;canvas.height=0;}
  }
  function cardName(n) {
    return 'card-'+String(n).padStart(3,'0')+'.png';
  }
  function placeholderBack(width,height) {
    const canvas=makeCanvas(width,height),ctx=canvas.getContext('2d');
    ctx.fillStyle='#29394a';ctx.fillRect(0,0,width,height);
    ctx.strokeStyle='#c4d4dc';ctx.lineWidth=Math.max(3,width/100);
    ctx.strokeRect(width*.07,height*.07,width*.86,height*.86);
    ctx.fillStyle='#eff5fa';ctx.textAlign='center';
    ctx.font='bold '+Math.round(width*.085)+'px sans-serif';
    ctx.fillText('CARD BACK',width/2,height/2);
    return canvas;
  }
  function opaqueBack(source) {
    const canvas=makeCanvas(source.width,source.height),ctx=canvas.getContext('2d');
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(source,0,0);
    return canvas;
  }
  function verifyCardSize(page, geometry, pixels, pageNumber) {
    const view=page.getViewport({scale:1});
    const g=geometry(view.width,view.height);
    const width=Math.round(g.cw*pixels/72),height=Math.round(g.ch*pixels/72);
    if(width<1 || height<1) throw Error('Card '+pageNumber+' has invalid finished dimensions.');
    return {width,height};
  }
  function sheetCanvas(plan,back) {
    const canvas=makeCanvas(plan.width,plan.height),ctx=canvas.getContext('2d');
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
    const x=(plan.hiddenIndex%plan.columns)*plan.cellWidth;
    const y=Math.floor(plan.hiddenIndex/plan.columns)*plan.cellHeight;
    ctx.drawImage(back,x,y,plan.cellWidth,plan.cellHeight);
    return canvas;
  }
  async function createContactAdder(PDFLib) {
    const pdf=await PDFLib.PDFDocument.create();
    const margin=24,gap=12,columns=3,rows=3,pageWidth=612,pageHeight=792;
    const cellWidth=(pageWidth-2*margin-(columns-1)*gap)/columns;
    const cellHeight=(pageHeight-2*margin-(rows-1)*gap)/rows;
    let count=0;
    return {
      async add(face) {
        if(count%9===0) pdf.addPage([pageWidth,pageHeight]);
        const sheet=pdf.getPage(pdf.getPageCount()-1);
        // Contact sheets need enough pixels for printed inspection, not full 600 dpi artwork.
        const scale=Math.min(1,600/face.width,850/face.height);
        const thumb=makeCanvas(Math.max(1,Math.floor(face.width*scale)),
          Math.max(1,Math.floor(face.height*scale)));
        thumb.getContext('2d').drawImage(face,0,0,thumb.width,thumb.height);
        const image=await pdf.embedPng(new Uint8Array(await (await toBlob(thumb)).arrayBuffer()));
        release(thumb);
        const s=Math.min(cellWidth/image.width,cellHeight/image.height);
        const w=image.width*s,h=image.height*s,col=count%columns,row=Math.floor((count%9)/columns);
        sheet.drawImage(image,{
          x:margin+col*(cellWidth+gap)+(cellWidth-w)/2,
          y:pageHeight-margin-(row+1)*cellHeight-row*gap+(cellHeight-h)/2,
          width:w,height:h
        });
        count++;
      },
      save() {return pdf.save();}
    };
  }

  async function exportDeck(options) {
    const {
      art,trimmedPdf,renderCard,dimensions,PDFLib,JSZip,CardLayout,
      dpi,copies,useLastPageAsBack,trimMm,onProgress
    }=options;
    if (!art || typeof art.getPage!=='function' || !Number.isInteger(art.numPages))
      throw Error('A valid artwork PDF is required.');
    if (!Number.isInteger(copies) || copies<1 || copies>99 ||
        !Number.isInteger(dpi) || dpi<72 || dpi>600)
      throw Error('Invalid resolution or copies.');
    const faceCount=art.numPages-(useLastPageAsBack?1:0);
    if(faceCount<1) throw Error('At least one card face is required.');
    if(faceCount*copies>100000) throw Error('Deck has too many cards for this exporter.');
    const report=(message)=>{if(typeof onProgress==='function')onProgress(message);};
    const first=await art.getPage(1);
    const size=verifyCardSize(first,dimensions,dpi,1);
    const manifest={
      version:2,trim_mm:trimMm,dpi,copies,faces:faceCount,
      has_shared_back:!!useLastPageAsBack,generated_placeholder_back:!useLastPageAsBack,
      platforms:['Tabletop Simulator','Tabletop Playground','Tabletopia','PlayingCards.io',
        'Screentop.gg','Board Game Arena','VirtualTabletop.io'],
      tabletop_simulator:[]
    };
    const zip=new JSZip();
    const facesFolder=zip.folder('individual-cards'),assets=zip.folder('platform-assets');
    const tts=zip.folder('tabletop-simulator');
    let back=null,currentSheet=null,currentPlan=null,groupIndex=0,slot=0;
    const groups=CardLayout.partitionDeck(faceCount*copies);
    const contact=await createContactAdder(PDFLib);
    let finished=false;

    function openSheet() {
      currentPlan=CardLayout.planSheet(groups[groupIndex].count,size.width,size.height);
      currentSheet=sheetCanvas(currentPlan,back);
      slot=0;
    }
    async function finishSheet() {
      if(!currentSheet)return;
      const file='deck-'+String(groupIndex+1).padStart(2,'0')+'.png';
      tts.file(file,await toBlob(currentSheet));
      manifest.tabletop_simulator.push({
        file,columns:currentPlan.columns,rows:currentPlan.rows,
        count:groups[groupIndex].count,first_card:groups[groupIndex].start+1,
        hidden_slot_index:currentPlan.hiddenIndex,
        card_pixels:[currentPlan.cellWidth,currentPlan.cellHeight]
      });
      release(currentSheet);currentSheet=null;
      groupIndex++;
    }
    try {
      if(useLastPageAsBack) {
        report('Rendering shared back');
        const page=await art.getPage(art.numPages);
        const backSize=verifyCardSize(page,dimensions,dpi,art.numPages);
        if(backSize.width!==size.width||backSize.height!==size.height)
          throw Error('Shared back has different finished dimensions from the card faces.');
        back=await renderCard(page,dpi/72);
        const backPng=await toBlob(back);
        facesFolder.file('shared-back.png',backPng);
        assets.file('shared-back.png',backPng);
      } else {
        back=placeholderBack(size.width,size.height);
      }
      const opaque=opaqueBack(back);
      tts.file('back.png',await toBlob(opaque));
      release(opaque);
      for(let i=0;i<faceCount;i++) {
        report('Rendering card '+(i+1)+' of '+faceCount);
        // Avoid retaining a full-deck array of decoded canvases.
        const page=i===0?first:await art.getPage(i+1);
        const thisSize=verifyCardSize(page,dimensions,dpi,i+1);
        if(thisSize.width!==size.width||thisSize.height!==size.height)
          throw Error('Card '+(i+1)+' has different finished dimensions. Split or normalize the deck; stretching is not permitted.');
        const cv=await renderCard(page,dpi/72);
        try {
          const facePng=await toBlob(cv);
          facesFolder.file(cardName(i+1),facePng);
          assets.file(cardName(i+1),facePng);
          await contact.add(cv);
          for(let copy=0;copy<copies;copy++) {
            if(!currentSheet)openSheet();
            const col=slot%currentPlan.columns,row=Math.floor(slot/currentPlan.columns);
            currentSheet.getContext('2d').drawImage(cv,col*currentPlan.cellWidth,
              row*currentPlan.cellHeight,currentPlan.cellWidth,currentPlan.cellHeight);
            slot++;
            if(slot===groups[groupIndex].count) {
              report('Encoding Tabletop Simulator sheet '+(groupIndex+1)+' of '+groups.length);
              await finishSheet();
            }
          }
        } finally {release(cv);}
      }
      if(currentSheet || groupIndex!==groups.length)throw Error('Incomplete Tabletop Simulator sheets.');
      report('Generating PDF files');
      zip.file('contact-sheet.pdf',await contact.save());
      zip.file('trimmed-cards.pdf',await trimmedPdf());
      zip.file('manifest.json',JSON.stringify(manifest,null,2));
      zip.file('README.txt',
        'PnP-o-matic Digital Card Finisher\n\n'+
        'individual-cards/: transparent rounded PNGs and an optional shared-back.png.\n'+
        'trimmed-cards.pdf: original artwork with rounded vector clipping when supported; preserves all source pages.\n'+
        'contact-sheet.pdf: nine card fronts per page.\n'+
        'tabletop-simulator/: texture sheets with last position reserved for the hidden face, plus back.png.\n'+
        'See manifest.json for columns, rows, number of faces and card dimensions for each sheet. Set Back is Hidden on.\n'+
        'platform-assets/: numbered images and optional shared-back; import manually into the other editors.\n'+
        'The other platforms require setup in their game editors. Board Game Arena additionally requires game programming.\n'+
        'If there was no original card back, Tabletop Simulator gets a visibly labeled placeholder back.\n');
      report('Compressing ZIP');
      const output=await zip.generateAsync({type:'blob',streamFiles:true,compression:'DEFLATE',
        compressionOptions:{level:4}});
      finished=true;
      return {blob:output,manifest};
    } finally {
      if(currentSheet)release(currentSheet);
      if(back)release(back);
      if(!finished)report('Export interrupted.');
    }
  }
  return Object.freeze({exportDeck,cardName});
});
