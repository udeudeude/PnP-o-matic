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

  const targetNames=['core','tabletop_simulator','tabletop_playground','tabletopia',
    'playingcards_io','screentop','board_game_arena','virtualtabletop_io'];
  const targetLabels={
    core:'Finished card files',tabletop_simulator:'Tabletop Simulator',
    tabletop_playground:'Tabletop Playground',tabletopia:'Tabletopia',
    playingcards_io:'PlayingCards.io',screentop:'Screentop.gg',
    board_game_arena:'Board Game Arena',virtualtabletop_io:'VirtualTabletop.io'
  };
  function normalizeTargets(raw) {
    if(raw===undefined || raw===null)
      return Object.freeze(Object.fromEntries(targetNames.map(name=>[name,true])));
    if(!raw || typeof raw!=='object' || Array.isArray(raw) ||
      Object.keys(raw).some(name=>!targetNames.includes(name)) ||
      targetNames.some(name=>raw[name]!==undefined && typeof raw[name]!=='boolean'))
      throw new TypeError('Invalid export target selection.');
    const chosen=Object.fromEntries(targetNames.map(name=>[name,raw[name]===true]));
    if(!Object.values(chosen).some(Boolean))
      throw new RangeError('Select at least one export output.');
    return Object.freeze(chosen);
  }

  function toBlob(canvas) {
    return new Promise((resolve,reject) =>
      canvas.toBlob(value => value ? resolve(value) : reject(Error('PNG encoding failed')), 'image/png'));
  }
  // Safari and some other browsers may return PNG for a WebP request, or
  // produce no blob at all. A failed optional encoder must not abort an
  // otherwise valid Board Game Arena image export.
  async function encodeBgaSprite(canvas, existingPng=null) {
    let candidate=null;
    try {
      candidate=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.88));
    } catch (_) { /* WebP is an optional encoder; try PNG below. */ }
    if(candidate?.type==='image/webp')return {blob:candidate,ext:'webp'};
    if(existingPng)return {blob:existingPng,ext:'png'};
    if(candidate?.type==='image/png')return {blob:candidate,ext:'png'};
    return {blob:await toBlob(canvas),ext:'png'};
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
    if(!g || !Number.isFinite(g.cw) || !Number.isFinite(g.ch) ||
      g.cw<=0 || g.ch<=0)
      throw Error('Card '+pageNumber+' has invalid finished dimensions.');
    const width=Math.round(g.cw*pixels/72),height=Math.round(g.ch*pixels/72);
    if(width<1 || height<1) throw Error('Card '+pageNumber+' has invalid finished dimensions.');
    if(width*height>50000000)
      throw Error('Card '+pageNumber+' exceeds the 50-million-pixel limit. Lower the export resolution.');
    return {width,height,pointWidth:g.cw,pointHeight:g.ch};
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
      dpi,copies,quantityOverrides,CardQuantities,useLastPageAsBack,trimMm,onProgress,signal,targets:requestedTargets
    }=options;
    function checkCancelled() {
      if(signal?.aborted) {
        const error=new Error('Export cancelled.');
        error.name='AbortError';
        throw error;
      }
    }
    checkCancelled();
    const targets=normalizeTargets(requestedTargets);
    const wantsSprites=targets.screentop||targets.tabletop_playground||targets.board_game_arena;
    const wantsFaces=targets.core||targets.tabletopia||targets.virtualtabletop_io;
    const wantsBack=targets.tabletop_simulator||targets.screentop||targets.tabletop_playground||
      targets.tabletopia||targets.playingcards_io||targets.board_game_arena||targets.virtualtabletop_io;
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
    // Pixel rounding can conceal a physical size mismatch (especially at
    // 72 dpi). Require agreement in PDF points as well as raster pixels,
    // allowing 0.01 pt for harmless PDF floating-point imprecision.
    const matchesSize=other=>other.width===size.width&&other.height===size.height&&
      Math.abs(other.pointWidth-size.pointWidth)<=0.01&&
      Math.abs(other.pointHeight-size.pointHeight)<=0.01;
    // Inspect every page's finished geometry before allocating atlases,
    // rendering images, or building a ZIP. A mismatched last page should not
    // waste minutes of work and memory on an otherwise unusable large deck.
    // Include the optional shared back in this check.
    for(let i=2;i<=art.numPages;i++){
      checkCancelled();
      report('Checking page dimensions '+i+' of '+art.numPages);
      const page=await art.getPage(i);
      checkCancelled();
      const measured=verifyCardSize(page,dimensions,dpi,i);
      if(!matchesSize(measured)){
        if(useLastPageAsBack&&i===art.numPages)
          throw Error('Shared back has different finished dimensions from the card faces.');
        throw Error('Card '+i+' has different finished dimensions. Split or normalize the deck; stretching is not permitted.');
      }
    }
    checkCancelled();
    const manifest={
      version:5,trim_mm:trimMm,dpi,copies,faces:faceCount,
      face_quantities:copiesByFace,deck_cards:totalCards,quantity_overrides:parsed.overrides,
      has_shared_back:!!useLastPageAsBack,generated_placeholder_back:!useLastPageAsBack,
      selected_targets:targetNames.filter(name=>targets[name]),
      platforms:targetNames.filter(name=>name!=='core'&&targets[name]).map(name=>targetLabels[name]),
      tabletop_simulator:[]
    };
    const zip=new JSZip();
    // PNG, WebP and PDF content is internally compressed already. Skipping
    // a second DEFLATE pass avoids redundant work on high-resolution decks.
    // Metadata and instructions still benefit from regular ZIP compression.
    const addStored=(folder,name,data)=>folder.file(name,data,{compression:'STORE'});
    const facesFolder=wantsFaces?zip.folder('individual-cards'):null;
    // Retain the historical shared-asset folder only for full finished-card packs.
    const assets=targets.core?zip.folder('platform-assets'):null;
    const tts=targets.tabletop_simulator?zip.folder('tabletop-simulator'):null;
    const screentop=targets.screentop?zip.folder('screentop'):null;
    const bga=targets.board_game_arena?zip.folder('board-game-arena'):null;
    const playing=targets.playingcards_io?zip.folder('playingcards-io'):null;
    const playground=targets.tabletop_playground?zip.folder('tabletop-playground'):null;
    const tabletopia=targets.tabletopia?zip.folder('tabletopia'):null;
    const virtual=targets.virtualtabletop_io?zip.folder('virtualtabletop-io'):null;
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
      if(folder)folder.file('card-map.csv',cardCsv);
    zip.file('card-map.csv',cardCsv);
    manifest.card_map='card-map.csv';
    manifest.tabletop_playground=[];
    manifest.tabletopia={card_map:'tabletopia/card-map.csv',
      faces_folder:'individual-cards/',back_file:'tabletopia/back.png'};
    manifest.virtualtabletop_io={card_map:'virtualtabletop-io/card-map.csv',
      faces_folder:'individual-cards/',back_file:'virtualtabletop-io/back.png'};
    let back=null,currentSheet=null,currentPlan=null,groupIndex=0,slot=0;
    let sprite=null,spritePlan=null,spriteGroupIndex=0,spriteSlot=0;
    const groups=tts?CardLayout.partitionDeck(totalCards):[];
    let cardOrdinal=0;
    const spriteGroups=wantsSprites?CardLayout.partitionSprites(faceCount):[];
    manifest.screentop=[];
    manifest.board_game_arena=[];
    const contact=targets.core?await createContactAdder(PDFLib):null;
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
      if(tts)addStored(tts,file,await toBlob(currentSheet));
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
      const spritePng=(screentop||playground)?await toBlob(sprite):null;
      if(screentop)addStored(screentop,pngName,spritePng);
      // Tabletop Playground's existing-card-sheet importer uses the same
      // ordinary grid as Screentop (no hidden-card cell).
      if(playground)addStored(playground,pngName,spritePng);
      let webName=null;
      if(bga){
        const encoded=await encodeBgaSprite(sprite,spritePng);
        webName=base+'.'+encoded.ext;
        addStored(bga,webName,encoded.blob);
      }
      const g=spriteGroups[spriteGroupIndex];
      const mapping={file:pngName,asset_name:'pnp_cards_'+n,columns:spritePlan.columns,
        rows:spritePlan.rows,count:g.count,first_face:g.start+1,
        card_pixels:[spritePlan.cellWidth,spritePlan.cellHeight]};
      if(screentop)manifest.screentop.push(mapping);
      if(playground)manifest.tabletop_playground.push({...mapping});
      if(bga)manifest.board_game_arena.push({...mapping,file:webName});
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
        if(!matchesSize(backSize))
          throw Error('Shared back has different finished dimensions from the card faces.');
        back=await renderCard(page,dpi/72);
        checkCancelled();
        const backPng=await toBlob(back);
        if(facesFolder)addStored(facesFolder,'shared-back.png',backPng);
        if(assets)addStored(assets,'shared-back.png',backPng);
      } else if(wantsBack) {
        back=placeholderBack(size.width,size.height);
      }
      if(wantsBack){
        const opaque=opaqueBack(back);
        try {
          const platformBack=await toBlob(opaque);
          for(const folder of [tts,screentop,bga,playing,playground,tabletopia,virtual])
            if(folder)addStored(folder,'back.png',platformBack);
        } finally {release(opaque);}
      }
      for(let i=0;i<faceCount;i++) {
        checkCancelled();
        report('Rendering card '+(i+1)+' of '+faceCount);
        checkCancelled();
        // Avoid retaining a full-deck array of decoded canvases.
        const page=i===0?first:await art.getPage(i+1);
        const thisSize=verifyCardSize(page,dimensions,dpi,i+1);
        if(!matchesSize(thisSize))
          throw Error('Card '+(i+1)+' has different finished dimensions. Split or normalize the deck; stretching is not permitted.');
        const cv=await renderCard(page,dpi/72);
        try {
          checkCancelled();
          const facePng=(facesFolder||assets||playing)?await toBlob(cv):null;
          if(facesFolder)addStored(facesFolder,cardName(i+1),facePng);
          if(assets)addStored(assets,cardName(i+1),facePng);
          if(contact)await contact.add(cv);
          if(wantsSprites)await addSprite(cv);
          for(let copy=0;copy<copiesByFace[i];copy++) {
            checkCancelled();
            cardOrdinal++;
            if(playing)addStored(playing,'card-'+String(cardOrdinal).padStart(5,'0')+'.png',facePng);
            if(tts){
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
          }
        } finally {release(cv);}
      }
      if(cardOrdinal!==totalCards)throw Error('Deck quantities were not fully exported.');
      if(currentSheet || groupIndex!==groups.length)throw Error('Incomplete Tabletop Simulator sheets.');
      if(sprite || spriteGroupIndex!==spriteGroups.length)throw Error('Incomplete Screentop/BGA sheets.');
      if(screentop)screentop.file('README.txt',
        'Screentop.gg asset sheets (setup required)\n\n'+
        manifest.screentop.map(p=>p.asset_name+': '+p.file+'; '+p.rows+' Rows, '+p.columns+
          ' Columns; '+p.count+' card faces, beginning with face '+p.first_face).join('\n')+
        '\nback.png: Rows 1, Columns 1.\n\n'+
        'In the Screentop game editor, upload these images as Assets, using exactly the asset names above.\n'+
        'Create a Blank Tile component with the card proportions, then create variants.\n'+
        'The first face on each sheet occupies the top-left cell; subsequent faces progress left to right, then downward.\n'+
        'This pack does NOT yet contain a verified bulk-variant script. Configure variants in Screentop manually.\n');
      if(bga)bga.file('README.txt',
        'Board Game Arena Studio art assets (not a playable game)\n\n'+
        'Copy the card sprite images and back.png into your game img/ directory.\n'+
        'Prefer the WebP images produced here, where the browser supports encoding them.\n'+
        'Card positions, rows, columns, and pixel cell sizes are in manifest.json at archive root.\n'+
        'Configure CSS sprites in your game interface; implement game rules separately.\n'+
        'Browser art must stay at or below 4096 pixels on either axis.\n');
      if(playground)playground.file('README.txt',
        'Tabletop Playground card sheets (manual setup)\n\n'+
        'Open a Card object in the editor and select the cards-NN.png grid.\n'+
        'Each sheet grid is listed in manifest.json > tabletop_playground.\n'+
        'Enter the specified columns and rows; there is NO hidden-card slot.\n'+
        'Use back.png as the separate shared card back.\n'+
        'To match repeated-card quantities, use card-map.csv. The legacy editor lets\n'+
        'you reuse the same sheet index without duplicating image pixels.\n'+
        'Some beta editor builds can instead create a sheet from the images in\n'+
        '../individual-cards/. Actual in-app import remains to be verified.\n');
      if(tabletopia)tabletopia.file('README.txt',
        'Tabletopia Workshop import materials (manual setup)\n\n'+
        'Upload the unique front images from ../individual-cards/card-NNN.png.\n'+
        'Use back.png as the common back, and use card-map.csv for quantities.\n'+
        'This directory avoids duplicating all large artwork files in the ZIP.\n'+
        'Tabletopia accepts PNG transparency for nonrectangular card graphics.\n'+
        'Create a deck in its Workshop; this is NOT a Tabletopia project file.\n');
      if(virtual)virtual.file('README.txt',
        'VirtualTabletop.io Deck Editor import materials (manual setup)\n\n'+
        'Choose Create custom deck > one image per card and one shared back.\n'+
        'Upload the unique images from ../individual-cards/card-NNN.png, and back.png.\n'+
        'card-map.csv identifies each face and number of copies. Set those\n'+
        'quantities in the Deck Editor; this is NOT a native room/widget export.\n');
      if(playing)playing.file('README.txt',
        'PlayingCards.io individual upload pack\n'+
        'Faces are repeated according to default copies and per-face overrides. Files are in deck order.\n'+
        'Upload all card-*.png images using the custom deck image upload interface.\n'+
        'Set back.png as the common card back if wanted.\n');
      if(instance-1!==totalCards)throw Error('Card-map quantities do not match deck size.');
      checkCancelled();
      report('Generating PDF files');
      checkCancelled();
      if(contact)addStored(zip,'contact-sheet.pdf',await contact.save());
      checkCancelled();
      if(targets.core)addStored(zip,'trimmed-cards.pdf',await trimmedPdf());
      checkCancelled();
      zip.file('manifest.json',JSON.stringify(manifest,null,2));
      zip.file('README.txt',
        'PnP-o-matic Digital Card Finisher\n\n'+
        'Selected outputs: '+targetNames.filter(name=>targets[name]).map(name=>targetLabels[name]).join(', ')+'.\n'+
        'card-map.csv and manifest.json record source faces and quantities.\n'+
        (targets.core?'Finished artwork: individual-cards/, trimmed-cards.pdf and contact-sheet.pdf.\n':'')+
        (tts?'tabletop-simulator/: grids reserve final hidden slot; turn on Back is Hidden.\n':'')+
        (screentop?'screentop/: image grids and shared back for manual import.\n':'')+
        (playground?'tabletop-playground/: grids and back for manual import.\n':'')+
        (bga?'board-game-arena/: artwork sprites, not a playable game.\n':'')+
        (playing?'playingcards-io/: one image per card instance and a shared back.\n':'')+
        (tabletopia?'tabletopia/: back and quantities; fronts are in individual-cards/.\n':'')+
        (virtual?'virtualtabletop-io/: back and quantities; fronts are in individual-cards/.\n':'')+
        'No third-party platform import has been verified.\n');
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
  return Object.freeze({exportDeck,cardName,normalizeTargets,targetNames,encodeBgaSprite});
});
