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
  return {pages,inputs,PDFDocument:{async create(){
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
  assert.throws(()=>ImageSource.orderedFiles([picture('a.pdf',1)]),/Choose PNG/);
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
