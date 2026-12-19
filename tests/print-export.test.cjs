'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const PDFLib=require('pdf-lib');
const PrintLayout=require('../web/print-layout.js');
const PrintExport=require('../web/print-export.js');

async function fixtures(count){
  const doc=await PDFLib.PDFDocument.create();
  for(let i=0;i<count;i++){
    const page=doc.addPage([180,252]);
    page.drawRectangle({x:15,y:15,width:150,height:222,
      color:PDFLib.rgb((i%3)/3,.5,.2)});
  }
  return doc;
}

test('vector nine-up PDF: 10 fronts and a repeated back yield four true-size alternating sheets',async()=>{
  const source=await fixtures(11),events=[];
  const cards=Array.from({length:10},(_,i)=>({frontPage:i,backPage:10,copies:1}));
  const result=await PrintExport.build({source,PDFLib,PrintLayout,cards,
    paper:'letter',orientation:'portrait',flip:'longEdge',
    onProgress:event=>events.push(event)});
  assert.equal(result.cardCount,10);
  assert.equal(result.sheetCount,2);
  assert.equal(result.pageCount,4);
  assert.equal(result.scale,1);
  assert.deepEqual(result.pages.map(x=>x.side),['front','back','front','back']);
  assert.equal(result.pages[1].placements[0].physicalSlot,2);
  assert.equal(result.pages[3].placements[0].physicalSlot,2);
  assert.deepEqual(events.map(e=>e.page),[1,2,3,4]);
  const pdf=await PDFLib.PDFDocument.load(result.bytes);
  assert.equal(pdf.getPageCount(),4);
  for(const page of pdf.getPages()){
    assert.deepEqual(page.getSize(),{width:612,height:792});
    assert.ok(page.node.Contents(),'Every printed sheet should have drawn content.');
  }
});

test('A4 landscape short-edge, 3 copies per face, and 8+1 split use native geometry',async()=>{
  const source=await fixtures(3);
  const cards=[{frontPage:0,backPage:2,copies:3},
    {frontPage:1,backPage:2,copies:7}];
  const result=await PrintExport.build({source,PDFLib,PrintLayout,cards,
    paper:'a4',orientation:'landscape',flip:'shortEdge',cutStyle:'fullLines',
    cardWidth:180,cardHeight:252});
  assert.equal(result.cardCount,10);
  assert.equal(result.pageCount,4);
  assert.equal(result.pages[1].placements[0].physicalSlot,2);
  assert.equal(result.pages[2].placements.length,1);
  const pdf=await PDFLib.PDFDocument.load(result.bytes);
  assert.equal(pdf.getPageCount(),4);
  for(const page of pdf.getPages()){
    assert.ok(Math.abs(page.getWidth()-841.8898)<1e-6);
    assert.ok(Math.abs(page.getHeight()-595.2756)<1e-6);
  }
});

test('front-only, back-only, missing individual backs, and nonuniform card art are permitted',async()=>{
  const source=await fixtures(3);
  const front=await PrintExport.build({source,PDFLib,PrintLayout,
    cards:[{frontPage:0,backPage:null},{frontPage:1,backPage:null}]});
  assert.equal(front.pageCount,1);
  const back=await PrintExport.build({source,PDFLib,PrintLayout,
    cards:[{frontPage:null,backPage:2,copies:1}]});
  assert.equal(back.pageCount,1);
  assert.equal(back.pages[0].side,'back');
  const mixed=await PrintExport.build({source,PDFLib,PrintLayout,
    cards:[{frontPage:0,backPage:2},{frontPage:1,backPage:null}],
    fit:'fill'});
  assert.equal(mixed.pageCount,2);
  assert.equal(mixed.pages[1].placements.length,2);
  const pdf=await PDFLib.PDFDocument.load(mixed.bytes);
  assert.equal(pdf.getPageCount(),2);
  const blanks=await PrintExport.build({source,PDFLib,PrintLayout,cards:[
    {frontPage:0,backPage:2},
    {frontPage:null,backPage:2},
    {frontPage:null,backPage:null},
    {frontPage:1,backPage:null}
  ]});
  assert.deepEqual(blanks.pages.map(p=>p.side),['front','back']);
  assert.equal(blanks.pages[0].placements.length,4,
    'Completely empty positions still occupy physical slots');
  assert.equal(blanks.pages[1].placements[1].physicalSlot,1,
    'Back-only positions retain duplex mirroring');
  assert.equal((await PDFLib.PDFDocument.load(blanks.bytes)).getPageCount(),2);
});

test('invalid pairings are rejected and abort propagates without yielding a partial PDF',async()=>{
  const source=await fixtures(2);
  for(const cards of [[],[{frontPage:2,backPage:null}],
    [{frontPage:null,backPage:null}],
    [{frontPage:0,backPage:null,copies:0}],
    [{frontPage:0,backPage:null,copies:101}]]){
    await assert.rejects(()=>PrintExport.build({source,PDFLib,PrintLayout,cards}));
  }
  const controller=new AbortController();controller.abort();
  await assert.rejects(
    ()=>PrintExport.build({source,PDFLib,PrintLayout,
      cards:[{frontPage:0,backPage:1}],signal:controller.signal}),
    {name:'AbortError'});
});
