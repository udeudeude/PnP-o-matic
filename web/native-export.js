/* Export an editable bundle for the original native Mac application.
 * The .pnpomatic format stores file references, not embedded artwork.
 * Ship a copy of the normalized PDF alongside it, using a relative path.
 * Never overwrite the original project or misrepresent browser-only settings.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.PnPNativeExport=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MAX_CARDS=10000,MAX_PAGES=10000,MAX_ART=300*1024*1024;
  const valid={
    print_paper:['letter','a4'],
    print_orientation:['portrait','landscape'],
    print_cut:['edgeMarks','fullLines'],
    print_flip:['longEdge','shortEdge'],
    print_fit:['fit','fill'],
    print_bleed:['none','threeMillimeters'],
    print_box:['pdfAuto','trim','crop','bleed','media'],
    print_size:['source','poker','bridge','euro','tarot','square','custom']
  };
  function nativeSettings(settings){
    if(!settings||typeof settings!=='object'||Array.isArray(settings))
      throw new TypeError('Print settings are missing.');
    for(const [key,values] of Object.entries(valid)){
      if(!values.includes(settings[key])){
        if(key==='print_box'&&settings[key]==='automatic')
          throw new Error('The original Mac app cannot reproduce measured trim settings. In Adjust settings, choose PDF automatic, TrimBox, CropBox, BleedBox, or MediaBox before saving for Mac.');
        throw new TypeError('Unsupported native print setting: '+key+'.');
      }
    }
    // Legacy .pnpomatic has no field for printer registration corrections.
    // Refuse to lose a nonzero correction silently; the portable ZIP retains it.
    for(const id of ['print_back_x','print_back_y']){
      const raw=settings[id]===undefined?'0':settings[id];
      if(typeof raw!=='string'||raw.trim()===''||!Number.isFinite(Number(raw))||
        Math.abs(Number(raw))>5)
        throw new RangeError('Back registration offsets must be within ±5 mm.');
      if(Number(raw)!==0)
        throw new Error('The original Mac project format cannot store back registration offsets. Set both to 0 mm before Save Mac project, or save an editable portable project instead.');
    }
    const side=settings.deck_side===undefined?'pair':settings.deck_side;
    if(!['pair','front','back'].includes(side))
      throw new TypeError('Unsupported native card-move preference.');
    const w=Number(settings.print_width),h=Number(settings.print_height);
    if(settings.print_size==='custom'&&
      (![w,h].every(n=>Number.isFinite(n)&&n>0&&n<=1000)))
      throw new RangeError('Enter positive custom card dimensions in millimeters before saving for Mac.');
    return {
      cardSize:settings.print_size==='source'?'pdfPage':settings.print_size,
      customWidth:settings.print_size==='custom'?String(w):'63.5',
      customHeight:settings.print_size==='custom'?String(h):'88.9',
      customUnit:'mm',
      paper:settings.print_paper,
      orientation:settings.print_orientation,
      cutStyle:settings.print_cut,
      duplexFlip:settings.print_flip,
      artworkFit:settings.print_fit,
      artworkBounds:settings.print_box==='pdfAuto'?'automatic':settings.print_box,
      bleed:settings.print_bleed,
      lockPairs:side==='pair'
    };
  }
  function nativeCards(cards,pageCount,quantities){
    if(!Number.isSafeInteger(pageCount)||pageCount<1||pageCount>MAX_PAGES)
      throw new RangeError('Invalid source PDF page count.');
    if(!Array.isArray(cards)||!cards.length||cards.length>MAX_CARDS)
      throw new RangeError('An original Mac deck needs 1 to 10,000 card positions.');
    if(quantities!==undefined&&(!Array.isArray(quantities)||quantities.length!==cards.length))
      throw new RangeError('Card copy counts do not match the edited deck.');
    let total=0,hasArtwork=false;
    const out=[];
    for(let i=0;i<cards.length;i++){
      const card=cards[i];
      if(!card||typeof card!=='object'||Array.isArray(card))
        throw new TypeError('Invalid card at position '+(i+1)+'.');
      const asset=(page,side)=>{
        if(page===null)return null;
        if(!Number.isSafeInteger(page)||page<0||page>=pageCount)
          throw new RangeError('Invalid '+side+' PDF page at card '+(i+1)+'.');
        hasArtwork=true;
        return {kind:'pdfPage',path:'artwork.pdf',pageIndex:page};
      };
      const front=asset(card.frontPage,'front'),back=asset(card.backPage,'back');
      const copies=quantities===undefined?1:quantities[i];
      if(!Number.isSafeInteger(copies)||copies<1||copies>99)
        throw new RangeError('Invalid copy count at card '+(i+1)+'.');
      total+=copies;
      if(total>MAX_CARDS)
        throw new RangeError('The original Mac app supports at most 10,000 card positions after expanding copies.');
      for(let c=0;c<copies;c++)out.push({front,back});
    }
    if(!hasArtwork)throw new RangeError('A Mac project needs artwork on at least one card side.');
    return out;
  }
  function project({cards,pageCount,settings,quantities}){
    return {formatVersion:1,settings:nativeSettings(settings),
      cards:nativeCards(cards,pageCount,quantities)};
  }
  async function save({artwork,cards,pageCount,settings,quantities,JSZip,outputType='blob'}){
    if(typeof JSZip!=='function')throw new TypeError('ZIP support is required.');
    const bytes=artwork instanceof Uint8Array?artwork:
      artwork instanceof ArrayBuffer?new Uint8Array(artwork):
      ArrayBuffer.isView(artwork)?new Uint8Array(artwork.buffer,artwork.byteOffset,artwork.byteLength):null;
    if(!bytes||!bytes.byteLength||bytes.byteLength>MAX_ART)
      throw new RangeError('Source artwork must be a PDF no larger than 300 MB.');
    const native=project({cards,pageCount,settings,quantities});
    const readme=[
      'PnP-o-matic: original Mac project',
      '',
      '1. Unzip this archive into a folder.',
      '2. Keep artwork.pdf and cards.pnpomatic together.',
      '3. Open cards.pnpomatic in the original PnP-o-matic Mac application.',
      '',
      'All front and back references point to the included artwork.pdf.',
      'Edited positions, blank sides, repeated artwork, and card copy counts are',
      'preserved. Copy counts become repeated physical card positions.',
      'The original Mac project format stores print settings, not browser-only',
      'digital trims, rounded corners, templates, or online tabletop options.',
      'Front-only/back-only printing is an export choice in the unified app,',
      'not a preference stored in original Mac .pnpomatic project files.',
      'To preserve those too, separately save the portable editable project ZIP.',
      'This archive never changes your original project or source files.',
      ''
    ].join('\n');
    const zip=new JSZip();
    zip.file('cards.pnpomatic',JSON.stringify(native,null,2)+'\n',{compression:'DEFLATE'});
    zip.file('artwork.pdf',bytes,{binary:true,compression:'STORE'});
    zip.file('OPEN ON MAC.txt',readme,{compression:'DEFLATE'});
    return zip.generateAsync({type:outputType,compression:'DEFLATE',compressionOptions:{level:6}});
  }
  return Object.freeze({nativeSettings,nativeCards,project,save});
});
