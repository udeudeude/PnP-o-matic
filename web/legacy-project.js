/* Read a native Mac .pnpomatic JSON project alongside explicitly selected artwork.
 * Browser and Mac WebKit use the same adapter. Filesystem paths stored by the
 * original Mac app are NEVER read directly by a web page; the user must supply
 * artwork and ambiguous filenames are rejected, never guessed.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.PnPLegacyProject=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MAX_CARDS=10000,MAX_PROJECT_CHARS=5*1024*1024,MAX_FILE=300*1024*1024;
  const cardSizes=new Set(['pdfPage','poker','bridge','euro','tarot','square','custom']);
  const options={
    paper:new Set(['letter','a4']),
    orientation:new Set(['portrait','landscape']),
    cutStyle:new Set(['edgeMarks','fullLines']),
    duplexFlip:new Set(['longEdge','shortEdge']),
    artworkFit:new Set(['fit','fill']),
    artworkBounds:new Set(['automatic','trim','crop','bleed','media']),
    bleed:new Set(['none','threeMillimeters'])
  };
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function segments(path){
    return path.replace(/\\/g,'/').split('/').filter(part=>part&&part!=='.'&&part!=='..');
  }
  function basename(path){const parts=segments(path);return parts[parts.length-1]||'';}
  function fileKind(file){
    const name=file.name||'';
    if(/\.pdf$/i.test(name))return 'pdfPage';
    if(/\.(png|jpe?g)$/i.test(name))return 'image';
    return null;
  }
  function parse(text){
    if(typeof text!=='string'||!text.length||text.length>MAX_PROJECT_CHARS)
      throw new RangeError('The Mac project is empty or too large.');
    let value;
    try{value=JSON.parse(text);}catch(_){throw new TypeError('The Mac project is not valid JSON.');}
    if(!value||typeof value!=='object'||Array.isArray(value)||value.formatVersion!==1)
      throw new TypeError('This is not a supported original Mac .pnpomatic project (version 1).');
    if(!Array.isArray(value.cards)||!value.cards.length||value.cards.length>MAX_CARDS)
      throw new RangeError('The Mac project must contain 1 to 10,000 card positions.');
    const settings=value.settings;
    if(!settings||typeof settings!=='object'||Array.isArray(settings)||
      !cardSizes.has(settings.cardSize)||typeof settings.lockPairs!=='boolean'||
      Object.entries(options).some(([key,accepted])=>!accepted.has(settings[key])))
      throw new TypeError('The project contains unknown or invalid native print settings.');
    if(typeof settings.customWidth!=='string'||typeof settings.customHeight!=='string'||
      !['in','mm'].includes(settings.customUnit))
      throw new TypeError('The project has invalid custom card units.');
    const paths=new Map();
    const cards=value.cards.map((card,i)=>{
      if(!card||typeof card!=='object'||Array.isArray(card))
        throw new TypeError('Invalid card at position '+(i+1)+'.');
      const read=(asset,side)=>{
        if(asset===null||asset===undefined)return null;
        if(!asset||typeof asset!=='object'||Array.isArray(asset)||
          !['pdfPage','image'].includes(asset.kind)||typeof asset.path!=='string'||
          !asset.path.trim()||asset.path.length>4096||/[\u0000-\u001f]/.test(asset.path))
          throw new TypeError('Invalid '+side+' artwork reference at card '+(i+1)+'.');
        if(!basename(asset.path))throw new TypeError('Missing artwork filename at card '+(i+1)+'.');
        if(asset.kind==='pdfPage'
          ?!Number.isSafeInteger(asset.pageIndex)||asset.pageIndex<0||asset.pageIndex>=MAX_CARDS
          :asset.pageIndex!==undefined&&asset.pageIndex!==null)
          throw new RangeError('Invalid source page at card '+(i+1)+'.');
        if(paths.has(asset.path)&&paths.get(asset.path)!==asset.kind)
          throw new TypeError('A source path cannot be both an image and a PDF.');
        paths.set(asset.path,asset.kind);
        return {kind:asset.kind,path:asset.path,pageIndex:asset.kind==='pdfPage'?asset.pageIndex:null};
      };
      const front=read(card.front,'front'),back=read(card.back,'back');
      // Preserve empty fronts, back-only slots and completely blank positions
      // without fabricating artwork or changing the original slot order.
      return {front,back};
    });
    if(!paths.size)throw new RangeError('The Mac project contains no artwork. Add at least one front or back before importing.');
    return {cards,settings,paths:[...paths].map(([path,kind])=>({path,kind}))};
  }
  function matchSources(project,selectedFiles){
    if(!project||!Array.isArray(project.paths))
      throw new TypeError('Inspect a Mac project before matching artwork.');
    const files=Array.from(selectedFiles||[]);
    const matched=new Map();
    for(const source of project.paths){
      const wanted=basename(source.path);
      const candidates=files.filter(file=>file.name===wanted&&fileKind(file)===source.kind);
      if(!candidates.length)
        throw new Error('Missing artwork: '+wanted+'. Select the source PDF or image files, or their folder.');
      let file;
      // Distinct native paths with the same filename must remain distinct.
      // A lone uploaded `cards.pdf` is not evidence it satisfies two files
      // from different Mac directories.
      const collision=project.paths.filter(other=>basename(other.path)===wanted).length>1;
      if(candidates.length===1&&!collision)file=candidates[0];
      else{
        const sourceParts=segments(source.path),scores=candidates.map(candidate=>{
          const parts=segments(candidate.webkitRelativePath||candidate.name);
          let n=0;
          while(n<parts.length&&n<sourceParts.length&&
            parts[parts.length-1-n]===sourceParts[sourceParts.length-1-n])n++;
          return n;
        });
        const best=Math.max(...scores),winners=candidates.filter((_,i)=>scores[i]===best);
        if(best<2||winners.length!==1)
          throw new Error('Ambiguous artwork filename: '+wanted+'. Select a folder with distinct matching paths or rename the duplicates.');
        file=winners[0];
      }
      if(!Number.isFinite(file.size)||file.size<=0||file.size>MAX_FILE)
        throw new RangeError('The selected source is empty or too large: '+wanted);
      matched.set(source.path,file);
    }
    const unique=new Set(matched.values());
    let total=0;
    for(const file of unique){
      total+=file.size;
      if(total>MAX_FILE)
        throw new RangeError('Selected artwork exceeds 300 MB; split the project before importing.');
    }
    return matched;
  }
  function mapSettings(s){
    const warnings=[];
    const size=s.cardSize==='pdfPage'?'source':s.cardSize;
    const w=Number(s.customWidth),h=Number(s.customHeight);
    if(size==='custom'&&(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0))
      throw new RangeError('The Mac project has invalid custom card dimensions.');
    const factor=s.customUnit==='in'?25.4:1;
    if(s.bleed!=='none')warnings.push('The original Mac project requested 3 mm bleed. Confirm the source trim measurements, then select 3 mm source-art gutters in Print settings; this is not enabled automatically.');
    if(s.artworkBounds!=='automatic')warnings.push('The Mac '+s.artworkBounds+' PDF page-box override is not available in the shared exporter.');
    if(s.artworkFit==='fill')warnings.push('The Mac Fill artwork mode is not currently restored: the shared print exporter uses Fit.');
    if(!s.lockPairs)warnings.push('Unlocked native front/back editing is available in Arrange cards, but the original lock preference is not saved.');
    return {settings:{
      print_size:size,print_width:String(w*factor),print_height:String(h*factor),
      print_paper:s.paper,print_orientation:s.orientation,print_cut:s.cutStyle,
      print_flip:s.duplexFlip,print_pairing:'shared',print_bleed:'none',back:'none',
      make_print:true,make_digital:false,
      left:'0',right:'0',top:'0',bottom:'0',radius:'0'
    },warnings};
  }
  async function convert(text,selectedFiles,{PDFLib,CardImageSource}={}){
    if(!PDFLib?.PDFDocument?.create||!PDFLib?.PDFDocument?.load||
      !CardImageSource?.toPdf)
      throw new TypeError('The PDF and image import libraries are required.');
    const project=parse(text);
    const selected=matchSources(project,selectedFiles);
    const normalized=await PDFLib.PDFDocument.create();
    const sources=new Map(),mappedPages=new Map();
    const resolve=async reference=>{
      if(!reference)return null;
      const key=JSON.stringify(reference);
      if(mappedPages.has(key))return mappedPages.get(key);
      if(normalized.getPageCount()>=MAX_CARDS)
        throw new RangeError('Too many distinct artwork pages for one shared deck.');
      let pdf=sources.get(reference.path);
      if(!pdf){
        const file=selected.get(reference.path);
        if(reference.kind==='pdfPage')pdf=await PDFLib.PDFDocument.load(await file.arrayBuffer());
        else {
          const converted=await CardImageSource.toPdf([file],PDFLib);
          pdf=await PDFLib.PDFDocument.load(converted.bytes);
        }
        sources.set(reference.path,pdf);
      }
      const index=reference.kind==='image'?0:reference.pageIndex;
      if(index>=pdf.getPageCount())
        throw new RangeError('Source PDF '+basename(reference.path)+' has no page '+(index+1)+'.');
      const [page]=await normalized.copyPages(pdf,[index]);
      const destination=normalized.getPageCount();
      normalized.addPage(page);
      mappedPages.set(key,destination);
      return destination;
    };
    const cards=[];
    for(const entry of project.cards){
      const frontPage=await resolve(entry.front);
      const backPage=await resolve(entry.back);
      cards.push({frontPage,backPage,copies:1});
    }
    const mapped=mapSettings(project.settings);
    const artwork=new Uint8Array(await normalized.save());
    if(artwork.byteLength>MAX_FILE)
      throw new RangeError('Converted artwork exceeds the portable project 300 MB limit.');
    return {artwork,cards,
      source:{pageCount:normalized.getPageCount(),frontCount:0,backCount:0},
      settings:mapped.settings,warnings:mapped.warnings,
      importedAssets:project.paths.length};
  }
  return Object.freeze({parse,matchSources,mapSettings,convert});
});
