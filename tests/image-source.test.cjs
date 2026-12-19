'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const ImageSource=require('../web/image-source.js');
function file(name,w=825,h=1125,size=42){
  return {name,type:name.endsWith('.jpg')?'image/jpeg':'image/png',size,
    arrayBuffer:async()=>new Uint8Array([w%256,h%256]).buffer,width:w,height:h};
}
function fakePDF(){
  const pages=[],inputs=[];
  return {pages,inputs,degrees:angle=>({angle}),PDFDocument:{async create(){
    return {
      async embedPng(buffer){const id=buffer[buffer.length-1];inputs.push(['png',id]);return {width:images[id][0],height:images[id][1]};},
      async embedJpg(buffer){const id=buffer[buffer.length-1];inputs.push(['jpg',id]);return {width:images[id][0],height:images[id][1]};},
      addPage(size){const page={size,drawImage(image,position){this.image=image;this.position=position;}};pages.push(page);return page;},
      async save(){return new Uint8Array([37,80,68,70]);}
    };
  }}};
}
const images={1:[825,1125],2:[825,1125],3:[300,400]};
function picture(name,id){
  const [width,height]=images[id];
  let bytes;
  if(name.endsWith('.jpg')){
    // Minimal JPEG with a baseline SOF marker; the mock avoids image decoding.
    bytes=Uint8Array.of(255,216,255,192,0,17,8,height>>8,height&255,
      width>>8,width&255,3,1,17,0,2,17,0,3,17,0,255,217,id);
  }else{
    bytes=new Uint8Array(34);
    bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
    new DataView(bytes.buffer).setUint32(16,width);
    new DataView(bytes.buffer).setUint32(20,height);
    bytes[24]=8;bytes[25]=6;bytes[33]=id;
  }
  return {name,size:bytes.length,type:name.endsWith('.jpg')?'image/jpeg':'image/png',
    arrayBuffer:async()=>bytes.buffer};
}
test('image filename ordering is numeric and puts common back last',()=>{
  assert.deepEqual(ImageSource.orderedFiles([picture('card-10.png',1),
    picture('back.png',1),picture('card-2.jpg',2)]).map(f=>f.name),
    ['card-2.jpg','card-10.png','back.png']);
  assert.throws(()=>ImageSource.orderedFiles([picture('a.png',1),picture('A.png',1)]),/Duplicate/);
  assert.throws(()=>ImageSource.orderedFiles([picture('a.pdf',1)]),/Choose supported card images/);
});
test('images embed at original resolution into a 300-pixel-per-inch PDF',async()=>{
  const mock=fakePDF(),seen=[];
  const out=await ImageSource.toPdf([picture('card-10.png',1),
    picture('back.png',1),picture('card-2.jpg',2)],mock,{onProgress:(n)=>seen.push(n)});
  assert.deepEqual(out.filenames,['card-2.jpg','card-10.png','back.png']);
  assert.deepEqual(mock.inputs,[['jpg',2],['png',1],['png',1]]);
  assert.equal(mock.pages.length,3);
  assert.deepEqual(mock.pages[0].size,[198,270]);
  assert.equal(mock.pages[0].position.width,198);
  assert.deepEqual(seen,[1,2,3]);
  assert.equal(out.backLast,true);
  assert.equal(out.tgcPokerSize,true);
  assert.deepEqual(Array.from(out.bytes),[37,80,68,70]);
});
test('image import rejects mismatched dimensions and cancellation',async()=>{
  await assert.rejects(ImageSource.toPdf([picture('one.png',1),picture('two.png',3)],fakePDF()),/must match/);
  await assert.rejects(ImageSource.toPdf([picture('one.png',1)],fakePDF(),
    {isCancelled:()=>true}),{name:'AbortError'});
  await assert.rejects(ImageSource.toPdf([{...picture('a.png',1),size:0}],fakePDF()),/nonempty/);
});

test('oversized PNG and JPEG headers are rejected before pdf-lib expands images',async()=>{
  for(const name of ['oversize.png','oversize.jpg']){
    const original=picture(name,1);
    const bytes=new Uint8Array(await original.arrayBuffer());
    if(name.endsWith('.png')){
      new DataView(bytes.buffer).setUint32(16,60000);
      new DataView(bytes.buffer).setUint32(20,60000);
    }else{
      bytes[7]=255;bytes[8]=255;bytes[9]=255;bytes[10]=255;
    }
    const mock=fakePDF();
    await assert.rejects(ImageSource.toPdf([{
      ...original,arrayBuffer:async()=>bytes.buffer
    }],mock),/50-million-pixel limit/);
    assert.equal(mock.inputs.length,0,'embedding must not begin for oversized artwork');
  }
});
test('wrong-size second PNG is rejected before its image is embedded',async()=>{
  const mock=fakePDF();
  await assert.rejects(ImageSource.toPdf([picture('one.png',1),picture('two.png',3)],mock),
    /must match/);
  assert.deepEqual(mock.inputs,[['png',1]]);
});
test('malformed and zero-sized image headers fail before decoding',async()=>{
  for(const name of ['broken.png','broken.jpg']){
    const original=picture(name,1);
    const bytes=new Uint8Array(await original.arrayBuffer());
    bytes[0]=0;
    const mock=fakePDF();
    await assert.rejects(ImageSource.toPdf([{
      ...original,arrayBuffer:async()=>bytes.buffer
    }],mock),/Invalid (PNG|JPEG) image header/);
    assert.equal(mock.inputs.length,0);
  }
  const original=picture('zero.png',1);
  const bytes=new Uint8Array(await original.arrayBuffer());
  new DataView(bytes.buffer).setUint32(16,0);
  const mock=fakePDF();
  await assert.rejects(ImageSource.toPdf([{
    ...original,arrayBuffer:async()=>bytes.buffer
  }],mock),/50-million-pixel limit/);
  assert.equal(mock.inputs.length,0);
});

function jpegWithExif(name,id,orientation,littleEndian=true){
  const source=picture(name,id);
  return {...source,size:source.size+36,async arrayBuffer(){
    const jpeg=new Uint8Array(await source.arrayBuffer()),app1=new Uint8Array(32);
    app1.set([69,120,105,102,0,0],0); // Exif + two NUL bytes
    app1.set(littleEndian?[73,73]:[77,77],6);
    const v=new DataView(app1.buffer);
    v.setUint16(8,42,littleEndian);
    v.setUint32(10,8,littleEndian);
    v.setUint16(14,1,littleEndian);
    v.setUint16(16,0x112,littleEndian);
    v.setUint16(18,3,littleEndian);
    v.setUint32(20,1,littleEndian);
    v.setUint16(24,orientation,littleEndian);
    const out=new Uint8Array(jpeg.length+36);
    out.set(jpeg.subarray(0,2),0);
    out.set([255,225,0,34],2);
    out.set(app1,6);
    out.set(jpeg.subarray(2),38);
    return out.buffer;
  }};
}
test('JPEG EXIF rotations and mirrors place original pixels in the displayed card box',async()=>{
  const w=825*72/300,h=1125*72/300;
  const expected={
    1:[0,0,w,h,0],2:[w,0,-w,h,0],
    3:[w,h,w,h,180],4:[0,h,w,-h,0],
    5:[h,w,-w,h,90],6:[0,w,w,h,-90],
    7:[0,0,w,-h,90],8:[h,0,w,h,90]
  };
  for(let orientation=1;orientation<=8;orientation++){
    const mock=fakePDF(),file=jpegWithExif('face.jpg',2,orientation,orientation%2===0);
    const output=await ImageSource.toPdf([file],mock);
    const reversed=orientation>=5;
    assert.deepEqual([output.width,output.height],reversed?[1125,825]:[825,1125]);
    assert.deepEqual(mock.pages[0].size,reversed?[h,w]:[w,h]);
    const p=mock.pages[0].position;
    assert.deepEqual([p.x,p.y,p.width,p.height,p.rotate?.angle||0],expected[orientation],
      'Wrong PDF transform for EXIF orientation '+orientation);
    assert.deepEqual(mock.inputs,[['jpg',2]],'JPEG must remain embedded without resampling');
  }
});
test('EXIF display dimensions are validated before an inconsistent second image is embedded',async()=>{
  const mock=fakePDF();
  await assert.rejects(ImageSource.toPdf([
    jpegWithExif('first.jpg',2,6),picture('second.png',1)
  ],mock),/displays as .*All images must match/);
  assert.deepEqual(mock.inputs,[['jpg',2]]);
  const consistent=fakePDF();
  const out=await ImageSource.toPdf([
    jpegWithExif('first.jpg',2,6),jpegWithExif('second.jpg',2,8)
  ],consistent);
  assert.equal(out.width,1125);
  assert.equal(out.height,825);
  assert.equal(consistent.pages.length,2);
});

test('non-EXIF APP1 metadata after an orientation tag does not erase it',async()=>{
  const file=jpegWithExif('photo.jpg',2,6);
  const original=new Uint8Array(await file.arrayBuffer());
  // The first APP1 is 36 bytes including its marker/length; an XMP-like
  // second APP1 before SOF must not reset an earlier EXIF orientation.
  const assembled=new Uint8Array(original.length+8);
  assembled.set(original.subarray(0,38),0);
  assembled.set([255,225,0,6,88,77,80,0],38);
  assembled.set(original.subarray(38),46);
  const mock=fakePDF();
  const output=await ImageSource.toPdf([{
    ...file,size:assembled.length,arrayBuffer:async()=>assembled.buffer
  }],mock);
  assert.deepEqual([output.width,output.height],[1125,825]);
  assert.equal(mock.pages[0].position.rotate.angle,-90);
});

test('manufacturer image preflight rejects dimension bombs before any browser decoding',async()=>{
  for(const filename of ['die.png','die.jpg']){
    const image=picture(filename,1),bytes=new Uint8Array(await image.arrayBuffer());
    const valid=ImageSource.inspectImageHeader(bytes,image);
    assert.equal(valid.displayWidth,825);
    assert.equal(valid.displayHeight,1125);
    if(filename.endsWith('.png')){
      new DataView(bytes.buffer).setUint32(16,60000);
      new DataView(bytes.buffer).setUint32(20,60000);
    }else{
      bytes[7]=255;bytes[8]=255;bytes[9]=255;bytes[10]=255;
    }
    assert.throws(()=>ImageSource.inspectImageHeader(bytes,image),/50-million-pixel limit/);
    bytes[0]=0;
    assert.throws(()=>ImageSource.inspectImageHeader(bytes,image),/Invalid (PNG|JPEG) image header/);
  }
  const image=jpegWithExif('rotated.jpg',2,6);
  const info=ImageSource.inspectImageHeader(new Uint8Array(await image.arrayBuffer()),image);
  assert.deepEqual([info.displayWidth,info.displayHeight],[1125,825]);
});


function alternatePicture(name,id){
  const [width,height]=images[id],ext=name.slice(name.lastIndexOf('.')+1);
  let bytes;
  if(ext==='bmp'){
    bytes=new Uint8Array(54);bytes.set([66,77],0);
    const v=new DataView(bytes.buffer);v.setUint32(14,40,true);
    v.setInt32(18,width,true);v.setInt32(22,height,true);
  }else if(ext==='webp'){
    bytes=new Uint8Array(30);
    bytes.set(Buffer.from('RIFF'),0);bytes.set(Buffer.from('WEBPVP8X'),8);
    const w=width-1,h=height-1;
    bytes.set([w&255,w>>8&255,w>>16,h&255,h>>8&255,h>>16],24);
  }else if(ext==='tiff'){
    bytes=new Uint8Array(38);bytes.set([73,73,42,0,8,0,0,0,2,0],0);
    const v=new DataView(bytes.buffer);
    for(const [n,value] of [[0,width],[1,height]]){
      const pos=10+n*12;
      v.setUint16(pos,256+n,true);v.setUint16(pos+2,4,true);
      v.setUint32(pos+4,1,true);v.setUint32(pos+8,value,true);
    }
  }else if(ext==='heic'){
    bytes=new Uint8Array(48);
    bytes.set(Buffer.from('ftyp'),4);
    bytes.set(Buffer.from('ispe'),24);
    const v=new DataView(bytes.buffer);
    v.setUint32(20,20);v.setUint32(32,width);v.setUint32(36,height);
  }else throw Error('Unexpected test format '+ext);
  return {name,size:bytes.length,type:'',arrayBuffer:async()=>bytes.buffer};
}

test('BMP, WebP, TIFF and HEIC decode to lossless PNG in the same card order',async()=>{
  const mock=fakePDF(),seen=[];
  const convert=async(raw,file)=>{
    seen.push(file.name);
    assert.deepEqual(ImageSource.rasterHeader(raw,ImageSource.kind(file)),
      {width:825,height:1125});
    return new Uint8Array(await picture('normalized.png',1).arrayBuffer());
  };
  const files=[
    alternatePicture('card-10.webp',1),alternatePicture('card-2.bmp',1),
    alternatePicture('back.heic',1),alternatePicture('card-3.tiff',1)
  ];
  const result=await ImageSource.toPdf(files,mock,{decodeRaster:convert});
  assert.deepEqual(result.filenames,
    ['card-2.bmp','card-3.tiff','card-10.webp','back.heic']);
  assert.deepEqual(seen,result.filenames);
  assert.equal(result.backLast,true);
  assert.equal(mock.pages.length,4);
  assert.deepEqual(mock.inputs,[['png',1],['png',1],['png',1],['png',1]]);
  assert.equal(result.width,825);assert.equal(result.height,1125);
  assert.equal(ImageSource.kind({name:'photo.HEIF',type:'application/octet-stream'}),'heic');
  assert.equal(ImageSource.kind({name:'art.pdf',type:'image/tiff'}),'pdf');
});

test('alternate raster preflight blocks implausible pixels and corrupt headers before decode',async()=>{
  for(const name of ['bad.bmp','bad.webp','bad.tiff','bad.heic']){
    const f=alternatePicture(name,1),bytes=new Uint8Array(await f.arrayBuffer());
    bytes[0]=0; // BMP, TIFF and WebP broken; HEIC ftyp is checked separately
    if(name.endsWith('heic'))bytes[4]=0;
    let called=0;
    await assert.rejects(()=>ImageSource.toPdf([{
      ...f,arrayBuffer:async()=>bytes.buffer
    }],fakePDF(),{decodeRaster:async()=>{called++;return []}}),/Invalid/);
    assert.equal(called,0);
  }
  for(const name of ['huge.bmp','huge.webp','huge.tiff','huge.heic']){
    const f=alternatePicture(name,1),bytes=new Uint8Array(await f.arrayBuffer());
    const view=new DataView(bytes.buffer);
    if(name.endsWith('.bmp'))view.setInt32(18,60000,true);
    if(name.endsWith('.webp'))bytes.set([255,255,0],24);
    if(name.endsWith('.tiff'))view.setUint32(18,60000,true);
    if(name.endsWith('.heic'))view.setUint32(32,60000);
    await assert.rejects(()=>ImageSource.toPdf([{
      ...f,arrayBuffer:async()=>bytes.buffer
    }],fakePDF(),{decodeRaster:async()=>{throw Error('Should not decode');}}),
      /50-million-pixel limit/);
  }
});

test('alternate image conversion checks actual decoded size, cancellation and format failures',async()=>{
  const source=alternatePicture('front.webp',1);
  await assert.rejects(()=>ImageSource.toPdf([source],fakePDF(),{
    decodeRaster:async()=>new Uint8Array(await picture('wrong.png',3).arrayBuffer())
  }),/Decoded image dimensions differ/);
  await assert.rejects(()=>ImageSource.toPdf([source],fakePDF(),{
    decodeRaster:async()=>{throw Error('Decoder does not support WebP');}
  }),/Decoder does not support WebP/);
  await assert.rejects(()=>ImageSource.toPdf([source],fakePDF(),{
    isCancelled:()=>true,decodeRaster:async()=>{throw Error('Must not be called');}
  }),{name:'AbortError'});
  assert.throws(()=>ImageSource.orderedFiles([source,picture('front.webp',1)]),/Duplicate/);
  assert.equal(ImageSource.isImageFile({name:'source.svg'}),false);
});
