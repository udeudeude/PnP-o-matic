/* Import a naturally ordered deck of PNG/JPEG cards as a browser-local PDF.
 * The original image pixels are embedded, not resampled; image PDFs are raster,
 * unlike vector-preserving exports from vector PDF artwork.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.CardImageSource=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MAX_FILE_BYTES=64*1024*1024,MAX_TOTAL_BYTES=512*1024*1024;
  function kind(file){
    if(!file||typeof file.name!=='string')return null;
    const name=file.name.toLowerCase(),type=(file.type||'').toLowerCase();
    // A recognized filename extension wins over an inconsistent MIME label.
    // In particular, a .pdf mislabelled image/png must not be imported as PNG.
    if(/\.pdf$/.test(name))return 'pdf';
    if(/\.png$/.test(name))return 'png';
    if(/\.(jpg|jpeg)$/.test(name))return 'jpg';
    if(type==='application/pdf')return 'pdf';
    if(type==='image/png')return 'png';
    if(type==='image/jpeg')return 'jpg';
    return null;
  }
  function isImageFile(file){return kind(file)==='png'||kind(file)==='jpg';}
  function isPdfFile(file){return kind(file)==='pdf';}
  function isNamedBack(file){return /^(?:shared[-_ ]?)?back\.(?:png|jpe?g)$/i.test(file.name);}
  function orderedFiles(files){
    if(!Array.isArray(files)||!files.length||files.some(file=>!isImageFile(file)))
      throw new TypeError('Choose PNG/JPEG card images only, or one PDF.');
    const seen=new Set();
    for(const file of files){
      const key=file.name.toLowerCase();
      if(seen.has(key))throw new Error('Duplicate image filename: '+file.name);
      seen.add(key);
    }
    // Only a conventional "back" filename is placed last automatically.
    // All remaining faces use numeric-aware filename order (card-2 before card-10).
    const sorted=[...files].sort((a,b)=>Number(isNamedBack(a))-Number(isNamedBack(b))||
      a.name.localeCompare(b.name,'en',{numeric:true,sensitivity:'base'}));
    if(sorted.filter(isNamedBack).length>1)
      throw new Error('Multiple shared-back images found; use only one back.png or shared-back.png.');
    return sorted;
  }
  // Read dimensions from compressed file headers before pdf-lib decodes a PNG.
  // A small malicious PNG can otherwise announce an enormous bitmap and exhaust
  // memory in Safari during embedPng(), before the former pixel check executes.
  function imageHeaderSize(bytes,format){
    const malformed=()=>new Error('Invalid '+(format==='png'?'PNG':'JPEG')+' image header.');
    if(format==='png'){
      const signature=[137,80,78,71,13,10,26,10];
      if(bytes.length<24||signature.some((n,i)=>bytes[i]!==n)||
        String.fromCharCode(...bytes.subarray(12,16))!=='IHDR')
        throw malformed();
      const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      return {width:view.getUint32(16),height:view.getUint32(20)};
    }
    if(format!=='jpg')throw new TypeError('Unsupported image format.');
    if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)throw malformed();
    let pos=2;
    while(pos<bytes.length){
      if(bytes[pos++]!==255)throw malformed();
      while(pos<bytes.length&&bytes[pos]===255)pos++;
      if(pos>=bytes.length)break;
      const marker=bytes[pos++];
      if(marker===217||marker===218)break; // End of image or pixel scan.
      if(marker===216||marker===1||(marker>=208&&marker<=215))continue;
      if(pos+2>bytes.length)break;
      const size=bytes[pos]*256+bytes[pos+1];
      if(size<2||pos+size>bytes.length)throw malformed();
      if((marker>=192&&marker<=195)||(marker>=197&&marker<=199)||
         (marker>=201&&marker<=203)||(marker>=205&&marker<=207)){
        if(size<7)throw malformed();
        return {height:bytes[pos+3]*256+bytes[pos+4],
          width:bytes[pos+5]*256+bytes[pos+6]};
      }
      pos+=size;
    }
    throw malformed();
  }
  function checkImageSize(info,name){
    if(!Number.isSafeInteger(info.width)||!Number.isSafeInteger(info.height)||
      info.width<1||info.height<1||info.width*info.height>50000000)
      throw new RangeError('Image '+name+' exceeds the supported 50-million-pixel limit.');
  }
  function abortIfNeeded(isCancelled){
    if(isCancelled?.()){
      const error=new Error('Image import cancelled.');
      error.name='AbortError';
      throw error;
    }
  }
  async function toPdf(files,PDFLib,{isCancelled,onProgress}={}){
    const sorted=orderedFiles(files);
    if(!PDFLib||!PDFLib.PDFDocument||typeof PDFLib.PDFDocument.create!=='function')
      throw new TypeError('PDF library unavailable.');
    let inputBytes=0;
    for(const file of sorted){
      if(!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_FILE_BYTES)
        throw new RangeError('Image '+file.name+' must be nonempty and at most 64 MiB.');
      inputBytes+=file.size;
      if(inputBytes>MAX_TOTAL_BYTES)
        throw new RangeError('Image collection exceeds 512 MiB; import it in smaller decks.');
    }
    const pdf=await PDFLib.PDFDocument.create();
    let width=0,height=0;
    for(let i=0;i<sorted.length;i++){
      abortIfNeeded(isCancelled);
      const file=sorted[i];
      onProgress?.(i+1,sorted.length,file.name);
      const raw=new Uint8Array(await file.arrayBuffer());
      abortIfNeeded(isCancelled);
      const format=kind(file);
      const header=imageHeaderSize(raw,format);
      checkImageSize(header,file.name);
      // Reject mismatched images before any expensive PNG inflation.
      if(i>0&&(header.width!==width||header.height!==height))
        throw new Error('Card '+file.name+' is '+header.width+'x'+header.height+
          ' pixels, but the first image is '+width+'x'+height+'. All images must match.');
      const graphic=format==='png'?await pdf.embedPng(raw):await pdf.embedJpg(raw);
      checkImageSize(graphic,file.name);
      if(graphic.width!==header.width||graphic.height!==header.height)
        throw new Error('Decoded image dimensions differ from the file header: '+file.name);
      if(i===0){width=header.width;height=header.height;}
      // Manufacturers such as The Game Crafter specify 300 pixels per inch.
      // This maps source pixel coordinates to real card measurements without
      // downsampling the image. Files from other sources may need manual trim.
      const w=graphic.width*72/300,h=graphic.height*72/300;
      pdf.addPage([w,h]).drawImage(graphic,{x:0,y:0,width:w,height:h});
    }
    abortIfNeeded(isCancelled);
    const bytes=await pdf.save({useObjectStreams:true});
    abortIfNeeded(isCancelled);
    const backLast=sorted.length>1&&isNamedBack(sorted[sorted.length-1]);
    return {bytes,width,height,backLast,
      tgcPokerSize:width===825&&height===1125,
      filenames:sorted.map(f=>f.name)};
  }
  return Object.freeze({kind,isImageFile,isPdfFile,orderedFiles,toPdf});
});
