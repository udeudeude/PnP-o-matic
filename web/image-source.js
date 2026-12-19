/* Import a naturally ordered deck of image cards as a browser-local PDF.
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
  const CONVERSION_INPUT_LIMIT=32*1024*1024;
  const RASTER_TYPES=Object.freeze({bmp:'image/bmp',webp:'image/webp',
    tiff:'image/tiff',heic:'image/heic'});
  function kind(file){
    if(!file||typeof file.name!=='string')return null;
    const name=file.name.toLowerCase(),type=(file.type||'').toLowerCase();
    // A recognized filename extension wins over an inconsistent MIME label.
    // In particular, a .pdf mislabelled image/png must not be imported as PNG.
    if(/\.pdf$/.test(name))return 'pdf';
    if(/\.png$/.test(name))return 'png';
    if(/\.(jpg|jpeg)$/.test(name))return 'jpg';
    if(/\.bmp$/.test(name))return 'bmp';
    if(/\.webp$/.test(name))return 'webp';
    if(/\.(tif|tiff)$/.test(name))return 'tiff';
    if(/\.(heic|heif)$/.test(name))return 'heic';
    if(type==='application/pdf')return 'pdf';
    if(type==='image/png')return 'png';
    if(type==='image/jpeg')return 'jpg';
    if(type==='image/bmp'||type==='image/x-ms-bmp')return 'bmp';
    if(type==='image/webp')return 'webp';
    if(type==='image/tiff')return 'tiff';
    if(type==='image/heic'||type==='image/heif')return 'heic';
    return null;
  }
  function isImageFile(file){return ['png','jpg','bmp','webp','tiff','heic'].includes(kind(file));}
  function isPdfFile(file){return kind(file)==='pdf';}
  function isNamedBack(file){return /^(?:shared[-_ ]?)?back\.(?:png|jpe?g|bmp|webp|tiff?|heic|heif)$/i.test(file.name);}
  function orderedFiles(files){
    if(!Array.isArray(files)||!files.length||files.some(file=>!isImageFile(file)))
      throw new TypeError('Choose supported card images only, or one PDF.');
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

  // EXIF orientation is stored in a JPEG APP1 TIFF directory. Read only
  // bounded offsets within that APP1 segment; malformed metadata is ignored.
  function jpegExifOrientation(bytes,start,end){
    if(end-start<14||bytes[start]!==69||bytes[start+1]!==120||
      bytes[start+2]!==105||bytes[start+3]!==102||
      bytes[start+4]!==0||bytes[start+5]!==0)return 1;
    const tiff=start+6;
    const little=bytes[tiff]===73&&bytes[tiff+1]===73;
    const big=bytes[tiff]===77&&bytes[tiff+1]===77;
    if(!little&&!big||tiff+8>end)return 1;
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(view.getUint16(tiff+2,little)!==42)return 1;
    const offset=view.getUint32(tiff+4,little);
    if(offset>end-tiff-2)return 1;
    const dir=tiff+offset,count=view.getUint16(dir,little);
    for(let i=0;i<count&&dir+2+(i+1)*12<=end;i++){
      const entry=dir+2+i*12;
      if(view.getUint16(entry,little)!==274||
        view.getUint16(entry+2,little)!==3||
        view.getUint32(entry+4,little)!==1)continue;
      const value=view.getUint16(entry+8,little);
      return value>=1&&value<=8?value:1;
    }
    return 1;
  }
  // Rotate and/or mirror in PDF coordinates, preserving the original JPEG
  // stream. These eight affine mappings match EXIF's display orientations.
  function imagePlacement(orientation,w,h,PDFLib){
    const draw=(x,y,width,height,angle=0)=>({
      x,y,width,height,...(angle?{rotate:PDFLib.degrees(angle)}:{})
    });
    switch(orientation){
      case 2:return draw(w,0,-w,h);
      case 3:return draw(w,h,w,h,180);
      case 4:return draw(0,h,w,-h);
      case 5:return draw(h,w,-w,h,90);
      case 6:return draw(0,w,w,h,-90);
      case 7:return draw(0,0,w,-h,90);
      case 8:return draw(h,0,w,h,90);
      default:return draw(0,0,w,h);
    }
  }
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
    let pos=2,dimensions=null,orientation=1;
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
      if(marker===225&&orientation===1)
        orientation=jpegExifOrientation(bytes,pos+2,pos+size);
      if((marker>=192&&marker<=195)||(marker>=197&&marker<=199)||
         (marker>=201&&marker<=203)||(marker>=205&&marker<=207)){
        if(size<7)throw malformed();
        dimensions={height:bytes[pos+3]*256+bytes[pos+4],
          width:bytes[pos+5]*256+bytes[pos+6]};
      }
      pos+=size;
    }
    if(!dimensions)throw malformed();
    return {...dimensions,orientation};
  }
  function checkImageSize(info,name){
    if(!Number.isSafeInteger(info.width)||!Number.isSafeInteger(info.height)||
      info.width<1||info.height<1||info.width*info.height>50000000)
      throw new RangeError('Image '+name+' exceeds the supported 50-million-pixel limit.');
  }
  // Shared low-cost preflight for artwork AND manufacturer templates. Calling
  // Image.decode() first is unsafe on mobile: compressed files can advertise
  // enormous canvases before an onload-time dimension check can intervene.
  function inspectImageHeader(bytes,file){
    const format=kind(file);
    if(format!=='png'&&format!=='jpg')
      throw new TypeError('Choose a PNG or JPEG image.');
    const info=imageHeaderSize(bytes,format);
    checkImageSize(info,file.name);
    const swapped=info.orientation>=5&&info.orientation<=8;
    return {...info,displayWidth:swapped?info.height:info.width,
      displayHeight:swapped?info.width:info.height};
  }
  // Format preflight happens BEFORE asking a browser decoder to allocate pixels.
  // Unlike PNG/JPEG, these formats require a browser raster conversion to PNG.
  // TIFF/HEIC decode only on capable browsers; no remote conversion is used.
  function rasterHeader(bytes,format){
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const bad=()=>{throw new Error('Invalid '+format.toUpperCase()+' image header.');};
    const valid=(width,height)=>{
      checkImageSize({width,height},'source');
      return {width,height};
    };
    if(format==='bmp'){
      if(bytes.length<26||bytes[0]!==66||bytes[1]!==77)bad();
      const dib=view.getUint32(14,true);
      if(dib===12&&bytes.length>=26)
        return valid(view.getUint16(18,true),view.getUint16(20,true));
      if(dib<40||bytes.length<54)bad();
      return valid(view.getInt32(18,true),Math.abs(view.getInt32(22,true)));
    }
    if(format==='webp'){
      if(bytes.length<30||String.fromCharCode(...bytes.subarray(0,4))!=='RIFF'||
        String.fromCharCode(...bytes.subarray(8,12))!=='WEBP')bad();
      const chunk=String.fromCharCode(...bytes.subarray(12,16));
      if(chunk==='VP8X')
        return valid(1+bytes[24]+(bytes[25]<<8)+(bytes[26]<<16),
          1+bytes[27]+(bytes[28]<<8)+(bytes[29]<<16));
      if(chunk==='VP8L'&&bytes[20]===47)
        return valid(1+(((bytes[22]&63)<<8)|bytes[21]),
          1+((bytes[24]&15)<<10|bytes[23]<<2|bytes[22]>>6));
      if(chunk==='VP8 '&&bytes[23]===157&&bytes[24]===1&&bytes[25]===42)
        return valid(view.getUint16(26,true)&16383,view.getUint16(28,true)&16383);
      bad();
    }
    if(format==='tiff'){
      if(bytes.length<16)bad();
      const little=bytes[0]===73&&bytes[1]===73,big=bytes[0]===77&&bytes[1]===77;
      if((!little&&!big)||view.getUint16(2,little)!==42)bad();
      const start=view.getUint32(4,little);
      if(start<8||start+2>bytes.length)bad();
      const n=view.getUint16(start,little);
      if(n>1024||start+2+n*12>bytes.length)bad();
      let width=0,height=0;
      for(let i=0;i<n;i++){
        const pos=start+2+i*12,tag=view.getUint16(pos,little);
        if(tag!==256&&tag!==257)continue;
        const type=view.getUint16(pos+2,little),count=view.getUint32(pos+4,little);
        if(count!==1||(type!==3&&type!==4))bad();
        const number=type===3?view.getUint16(pos+8,little):view.getUint32(pos+8,little);
        if(tag===256)width=number;
        else height=number;
      }
      return valid(width,height);
    }
    if(format==='heic'){
      // HEIF stores image extents in 'ispe' item-property boxes. Refuse files
      // lacking inspectable extents rather than decode an unbounded canvas.
      if(bytes.length<32||String.fromCharCode(...bytes.subarray(4,8))!=='ftyp')bad();
      let found=false,width=0,height=0;
      for(let i=12;i+16<=bytes.length;i++){
        if(bytes[i]!==105||bytes[i+1]!==115||bytes[i+2]!==112||bytes[i+3]!==101)continue;
        const size=view.getUint32(i-4);
        if(size<20||i-4+size>bytes.length)continue;
        const w=view.getUint32(i+8),h=view.getUint32(i+12);
        valid(w,h);found=true;
        if(w*h>width*height){width=w;height=h;}
      }
      if(!found)bad();
      return {width,height};
    }
    bad();
  }
  async function browserRasterToPng(bytes,file,isCancelled){
    if(typeof Image!=='function'||typeof document==='undefined'||
      typeof URL==='undefined'||typeof URL.createObjectURL!=='function')
      throw new Error('Browser image decoding is unavailable.');
    const format=kind(file);
    const url=URL.createObjectURL(new Blob([bytes],{type:RASTER_TYPES[format]}));
    try{
      const decoded=await new Promise((resolve,reject)=>{
        const img=new Image();
        img.onload=()=>resolve(img);
        img.onerror=()=>reject(new Error('This browser cannot decode '+file.name+
          '. Convert it to PNG or JPEG, or use a recent Safari for TIFF/HEIC.'));
        img.src=url;
      });
      abortIfNeeded(isCancelled);
      const width=decoded.naturalWidth,height=decoded.naturalHeight;
      checkImageSize({width,height},file.name);
      const canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      try{
        const ctx=canvas.getContext('2d');
        if(!ctx)throw new Error('Cannot allocate a conversion canvas.');
        ctx.drawImage(decoded,0,0,width,height);
        const result=await new Promise((resolve,reject)=>{
          canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG encoding failed.')),'image/png');
        });
        abortIfNeeded(isCancelled);
        return new Uint8Array(await result.arrayBuffer());
      }finally{canvas.width=0;canvas.height=0;}
    }finally{URL.revokeObjectURL(url);}
  }
  async function prepareRaster(bytes,file,{isCancelled,decodeRaster}={}){
    const format=kind(file);
    if(!Object.prototype.hasOwnProperty.call(RASTER_TYPES,format))
      throw new TypeError('Unsupported raster format.');
    if(bytes.byteLength>CONVERSION_INPUT_LIMIT)
      throw new RangeError(file.name+' exceeds the 32 MiB conversion limit.');
    const input=rasterHeader(bytes,format);
    abortIfNeeded(isCancelled);
    const output=new Uint8Array(await (decodeRaster
      ?decodeRaster(bytes,file):browserRasterToPng(bytes,file,isCancelled)));
    abortIfNeeded(isCancelled);
    if(!output.byteLength||output.byteLength>MAX_FILE_BYTES)
      throw new RangeError('Converted PNG must be between 1 byte and 64 MiB.');
    const header=inspectImageHeader(output,{name:file.name+'.png',type:'image/png'});
    // HEIC and TIFF can carry orientation metadata; width and height may swap.
    if(header.width*header.height!==input.width*input.height)
      throw new Error('Decoded image dimensions differ from the source header: '+file.name);
    return {bytes:output,header};
  }
  function abortIfNeeded(isCancelled){
    if(isCancelled?.()){
      const error=new Error('Image import cancelled.');
      error.name='AbortError';
      throw error;
    }
  }
  async function toPdf(files,PDFLib,{isCancelled,onProgress,decodeRaster}={}){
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
      const converted=RASTER_TYPES[format]
        ?await prepareRaster(raw,file,{isCancelled,decodeRaster}):null;
      const imageBytes=converted?converted.bytes:raw;
      const header=converted?converted.header:inspectImageHeader(raw,file);
      // EXIF orientations 5-8 swap displayed width and height. Compare the
      // visible cards, not raw JPEG storage dimensions, before decoding.
      const {displayWidth,displayHeight}=header;
      if(i>0&&(displayWidth!==width||displayHeight!==height))
        throw new Error('Card '+file.name+' displays as '+displayWidth+'x'+displayHeight+
          ' pixels, but the first image is '+width+'x'+height+'. All images must match.');
      const graphic=(format==='png'||converted)?await pdf.embedPng(imageBytes):await pdf.embedJpg(raw);
      checkImageSize(graphic,file.name);
      if(graphic.width!==header.width||graphic.height!==header.height)
        throw new Error('Decoded image dimensions differ from the file header: '+file.name);
      if(i===0){width=displayWidth;height=displayHeight;}
      // The display transform changes placement only; JPEGs remain embedded
      // at original quality and 300 pixels per inch without recompression.
      const w=graphic.width*72/300,h=graphic.height*72/300;
      pdf.addPage([displayWidth*72/300,displayHeight*72/300])
        .drawImage(graphic,imagePlacement(header.orientation||1,w,h,PDFLib));
    }
    abortIfNeeded(isCancelled);
    const bytes=await pdf.save({useObjectStreams:true});
    abortIfNeeded(isCancelled);
    const backLast=sorted.length>1&&isNamedBack(sorted[sorted.length-1]);
    return {bytes,width,height,backLast,
      tgcPokerSize:width===825&&height===1125,
      filenames:sorted.map(f=>f.name)};
  }
  return Object.freeze({kind,isImageFile,isPdfFile,isNamedBack,orderedFiles,toPdf,inspectImageHeader,rasterHeader});
});
