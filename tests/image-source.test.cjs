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
      async embedPng(buffer){inputs.push(['png',buffer[0]]);return {width:images[buffer[0]][0],height:images[buffer[0]][1]};},
      async embedJpg(buffer){inputs.push(['jpg',buffer[0]]);return {width:images[buffer[0]][0],height:images[buffer[0]][1]};},
      addPage(size){const page={size,drawImage(image,position){this.image=image;this.position=position;}};pages.push(page);return page;},
      async save(){return new Uint8Array([37,80,68,70]);}
    };
  }}};
}
const images={1:[825,1125],2:[825,1125],3:[300,400]};
function picture(name,id){return {name,size:10,type:name.endsWith('.jpg')?'image/jpeg':'image/png',
  arrayBuffer:async()=>Uint8Array.of(id).buffer};}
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
