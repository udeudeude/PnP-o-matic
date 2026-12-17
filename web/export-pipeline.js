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
      dpi,copies,quantityOverrides,CardQuantities,useLastPageAsBack,trimMm,onProgress,signal
    }=options;
    function checkCancelled() {
      if(signal?.aborted) {
        const error=new Error('Export cancelled.');
        error.name='AbortError';
        throw error;
      }
    }
    checkCancelled();
    if (!art || typeof art.getPage!=='function' || !Number.isInteger(art.numPages))
      throw Error('A valid artwork PDF is required.');
    if (!Number.isInteger(copies) || copies<1 || copies>99 ||
        !Number.isInteger(dpi) || dpi<72 || dpi>600)
      throw Error('Invalid resolution or copies.');
    const faceCount=art.numPages-(useLastPageAsBack?1:0);
    if(faceCount<1) throw Error('At least one card face is required.');
    const parsed=CardQuantities.parse(faceCount,copies,quantityOverrides||'');
    const copiesByFace=parsed.quantities,totalCards=parsed.total;
    const report=(message)=>{if(typeof onProgress==='function')onProgress(message);};
    const first=await art.getPage(1);
    checkCancelled();
    const size=verifyCardSize(first,dimensions,dpi,1);
    const manifest={
      version:4,trim_mm:trimMm,dpi,copies,faces:faceCount,
      face_quantities:copiesByFace,deck_cards:totalCards,quantity_overrides:parsed.overrides,
      has_shared_back:!!useLastPageAsBack,generated_placeholder_back:!useLastPageAsBack,
      platforms:['Tabletop Simulator','Tabletop Playground','Tabletopia','PlayingCards.io',
        'Screentop.gg','Board Game Arena','VirtualTabletop.io'],
      tabletop_simulator:[]
    };
    const zip=new JSZip();
    const facesFolder=zip.folder('individual-cards'),assets=zip.folder('platform-assets');
    const tts=zip.folder('tabletop-simulator');
    const screentop=zip.folder('screentop'),bga=zip.folder('board-game-arena');
    const playing=zip.folder('playingcards-io');
    const playground=zip.folder('tabletop-playground');
    const tabletopia=zip.folder('tabletopia');
    const virtual=zip.folder('virtualtabletop-io');
    // All platforms share the same distinct card faces. Copy counts and exact
    // source-file names are recorded once for consistent manual imports.
    let instance=1;
    const cardRows=copiesByFace.map((count,i)=>{
      const first=instance;
      instance+=count;
      return {face:i+1,front_png:cardName(i+1),copies:count,
        first_instance:first,last_instance:instance-1};
    });
    const cardCsv='face,front_png,copies,first_instance,last_instance\r\n'+
      cardRows.map(x=>[x.face,x.front_png,x.copies,x.first_instance,x.last_instance]
        .join(',')).join('\r\n')+'\r\n';
    for(const folder of [playing,playground,tabletopia,virtual])
      folder.file('card-map.csv',cardCsv);
    zip.file('card-map.csv',cardCsv);
    manifest.card_map='card-map.csv';
    manifest.tabletop_playground=[];
    manifest.tabletopia={card_map:'tabletopia/card-map.csv',
      faces_folder:'individual-cards/',back_file:'tabletopia/back.png'};
    manifest.virtualtabletop_io={card_map:'virtualtabletop-io/card-map.csv',
      faces_folder:'individual-cards/',back_file:'virtualtabletop-io/back.png'};
    let back=null,currentSheet=null,currentPlan=null,groupIndex=0,slot=0;
    let sprite=null,spritePlan=null,spriteGroupIndex=0,spriteSlot=0;
    const groups=CardLayout.partitionDeck(totalCards);
    let cardOrdinal=0;
    const spriteGroups=CardLayout.partitionSprites(faceCount);
    manifest.screentop=[];
    manifest.board_game_arena=[];
    const contact=await createContactAdder(PDFLib);
    checkCancelled();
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
    function openSprites() {
      spritePlan=CardLayout.planSpriteSheet(spriteGroups[spriteGroupIndex].count,size.width,size.height);
      sprite=makeCanvas(spritePlan.width,spritePlan.height);
      spriteSlot=0;
    }
    async function finishSprites() {
      if(!sprite)return;
      const n=String(spriteGroupIndex+1).padStart(2,'0'),base='cards-'+n;
      const pngName=base+'.png';
      const spritePng=await toBlob(sprite);
      screentop.file(pngName,spritePng);
      // Tabletop Playground's existing-card-sheet importer uses the same
      // ordinary grid as Screentop (no hidden-card cell).
      playground.file(pngName,spritePng);
      const image=await new Promise((resolve,reject)=>
        sprite.toBlob(b=>b?resolve(b):reject(Error('Sprite encoding failed')),'image/webp',.88));
      const ext=image.type==='image/webp'?'webp':'png',webName=base+'.'+ext;
      bga.file(webName,image);
      const g=spriteGroups[spriteGroupIndex];
      const mapping={file:pngName,asset_name:'pnp_cards_'+n,columns:spritePlan.columns,
        rows:spritePlan.rows,count:g.count,first_face:g.start+1,
        card_pixels:[spritePlan.cellWidth,spritePlan.cellHeight]};
      manifest.screentop.push(mapping);
      manifest.tabletop_playground.push({...mapping});
      manifest.board_game_arena.push({...mapping,file:webName});
      release(sprite);sprite=null;spriteGroupIndex++;
    }
    async function addSprite(face) {
      if(!sprite)openSprites();
      const col=spriteSlot%spritePlan.columns,row=Math.floor(spriteSlot/spritePlan.columns);
      sprite.getContext('2d').drawImage(face,col*spritePlan.cellWidth,
        row*spritePlan.cellHeight,spritePlan.cellWidth,spritePlan.cellHeight);
      spriteSlot++;
      if(spriteSlot===spriteGroups[spriteGroupIndex].count)await finishSprites();
    }
    try {
      checkCancelled();
      if(useLastPageAsBack) {
        report('Rendering shared back');
        const page=await art.getPage(art.numPages);
        const backSize=verifyCardSize(page,dimensions,dpi,art.numPages);
        if(backSize.width!==size.width||backSize.height!==size.height)
          throw Error('Shared back has different finished dimensions from the card faces.');
        back=await renderCard(page,dpi/72);
        checkCancelled();
        const backPng=await toBlob(back);
        facesFolder.file('shared-back.png',backPng);
        assets.file('shared-back.png',backPng);
      } else {
        back=placeholderBack(size.width,size.height);
      }
      const opaque=opaqueBack(back);
      const platformBack=await toBlob(opaque);
      tts.file('back.png',platformBack);
      screentop.file('back.png',platformBack);
      bga.file('back.png',platformBack);
      playing.file('back.png',platformBack);
      playground.file('back.png',platformBack);
      tabletopia.file('back.png',platformBack);
      virtual.file('back.png',platformBack);
      release(opaque);
      for(let i=0;i<faceCount;i++) {
        checkCancelled();
        report('Rendering card '+(i+1)+' of '+faceCount);
        checkCancelled();
        // Avoid retaining a full-deck array of decoded canvases.
        const page=i===0?first:await art.getPage(i+1);
        const thisSize=verifyCardSize(page,dimensions,dpi,i+1);
        if(thisSize.width!==size.width||thisSize.height!==size.height)
          throw Error('Card '+(i+1)+' has different finished dimensions. Split or normalize the deck; stretching is not permitted.');
        const cv=await renderCard(page,dpi/72);
        try {
          checkCancelled();
          const facePng=await toBlob(cv);
          facesFolder.file(cardName(i+1),facePng);
          assets.file(cardName(i+1),facePng);
          await contact.add(cv);
          await addSprite(cv);
          for(let copy=0;copy<copiesByFace[i];copy++) {
            checkCancelled();
            cardOrdinal++;
            playing.file('card-'+String(cardOrdinal).padStart(5,'0')+'.png',facePng);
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
      if(cardOrdinal!==totalCards)throw Error('Deck quantities were not fully exported.');
      if(currentSheet || groupIndex!==groups.length)throw Error('Incomplete Tabletop Simulator sheets.');
      if(sprite || spriteGroupIndex!==spriteGroups.length)throw Error('Incomplete Screentop/BGA sheets.');
      screentop.file('README.txt',
        'Screentop.gg asset sheets (setup required)\n\n'+
        manifest.screentop.map(p=>p.asset_name+': '+p.file+'; '+p.rows+' Rows, '+p.columns+
          ' Columns; '+p.count+' card faces, beginning with face '+p.first_face).join('\n')+
        '\nback.png: Rows 1, Columns 1.\n\n'+
        'In the Screentop game editor, upload these images as Assets, using exactly the asset names above.\n'+
        'Create a Blank Tile component with the card proportions, then create variants.\n'+
        'The first face on each sheet occupies the top-left cell; subsequent faces progress left to right, then downward.\n'+
        'This pack does NOT yet contain a verified bulk-variant script. Configure variants in Screentop manually.\n');
      bga.file('README.txt',
        'Board Game Arena Studio art assets (not a playable game)\n\n'+
        'Copy the card sprite images and back.png into your game img/ directory.\n'+
        'Prefer the WebP images produced here, where the browser supports encoding them.\n'+
        'Card positions, rows, columns, and pixel cell sizes are in manifest.json at archive root.\n'+
        'Configure CSS sprites in your game interface; implement game rules separately.\n'+
        'Browser art must stay at or below 4096 pixels on either axis.\n');
      playground.file('README.txt',
        'Tabletop Playground card sheets (manual setup)\n\n'+
        'Open a Card object in the editor and select the cards-NN.png grid.\n'+
        'Each sheet grid is listed in manifest.json > tabletop_playground.\n'+
        'Enter the specified columns and rows; there is NO hidden-card slot.\n'+
        'Use back.png as the separate shared card back.\n'+
        'To match repeated-card quantities, use card-map.csv. The legacy editor lets\n'+
        'you reuse the same sheet index without duplicating image pixels.\n'+
        'Some beta editor builds can instead create a sheet from the images in\n'+
        '../individual-cards/. Actual in-app import remains to be verified.\n');
      tabletopia.file('README.txt',
        'Tabletopia Workshop import materials (manual setup)\n\n'+
        'Upload the unique front images from ../individual-cards/card-NNN.png.\n'+
        'Use back.png as the common back, and use card-map.csv for quantities.\n'+
        'This directory avoids duplicating all large artwork files in the ZIP.\n'+
        'Tabletopia accepts PNG transparency for nonrectangular card graphics.\n'+
        'Create a deck in its Workshop; this is NOT a Tabletopia project file.\n');
      virtual.file('README.txt',
        'VirtualTabletop.io Deck Editor import materials (manual setup)\n\n'+
        'Choose Create custom deck > one image per card and one shared back.\n'+
        'Upload the unique images from ../individual-cards/card-NNN.png, and back.png.\n'+
        'card-map.csv identifies each face and number of copies. Set those\n'+
        'quantities in the Deck Editor; this is NOT a native room/widget export.\n');
      playing.file('README.txt',
        'PlayingCards.io individual upload pack\n'+
        'Faces are repeated according to default copies and per-face overrides. Files are in deck order.\n'+
        'Upload all card-*.png images using the custom deck image upload interface.\n'+
        'Set back.png as the common card back if wanted.\n');
      if(instance-1!==totalCards)throw Error('Card-map quantities do not match deck size.');
      checkCancelled();
      report('Generating PDF files');
      checkCancelled();
      zip.file('contact-sheet.pdf',await contact.save());
      checkCancelled();
      zip.file('trimmed-cards.pdf',await trimmedPdf());
      checkCancelled();
      zip.file('manifest.json',JSON.stringify(manifest,null,2));
      zip.file('README.txt',
        'PnP-o-matic Digital Card Finisher\n\n'+
        'individual-cards/: transparent rounded PNGs and an optional shared-back.png.\n'+
        'trimmed-cards.pdf: original artwork with rounded vector clipping when supported; preserves all source pages.\n'+
        'contact-sheet.pdf: nine card fronts per page.\n'+
        'tabletop-simulator/: texture sheets with last position reserved for the hidden face, plus back.png.\n'+
        'See manifest.json for face_quantities, deck_cards, grid dimensions and slot counts. Set Back is Hidden on.\n'+
        'tabletop-playground/: ordinary card grids, back and quantity map for manual deck setup.\n'+
        'tabletopia/ and virtualtabletop-io/: backs and card maps; use unique art in individual-cards/.\n'+
        'platform-assets/: numbered images and optional shared-back; import manually into the other editors.\n'+
        'The other platforms require setup in their game editors. Board Game Arena additionally requires game programming.\n'+
        'If there was no original card back, Tabletop Simulator gets a visibly labeled placeholder back.\n');
      report('Compressing ZIP');
      checkCancelled();
      // JSZip's final generateAsync call is not cancellable. Cancellation
      // takes effect between card renders and before archive compression.
      const output=await zip.generateAsync({type:'blob',streamFiles:true,compression:'DEFLATE',
        compressionOptions:{level:4}});
      checkCancelled();
      finished=true;
      return {blob:output,manifest};
    } finally {
      if(currentSheet)release(currentSheet);
      if(sprite)release(sprite);
      if(back)release(back);
      if(!finished)report('Export interrupted.');
    }
  }
  return Object.freeze({exportDeck,cardName});
});
