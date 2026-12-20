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


test('genuine 3 mm print bleed aligns the original PDF trim edges without rasterizing',async()=>{
  const src=await PDFLib.PDFDocument.create();
  for(const tint of [PDFLib.rgb(1,0,0),PDFLib.rgb(0,0,1)]){
    const p=src.addPage([200,272]);
    p.drawRectangle({x:0,y:0,width:200,height:272,color:tint});
    p.drawRectangle({x:10,y:10,width:180,height:252,color:PDFLib.rgb(0,1,0)});
    p.setTrimBox(10,10,180,252);
  }
  const result=await PrintExport.build({source:src,PDFLib,PrintLayout,
    CardLayout:require('../web/deck-layout.js'),
    trimInsets:{left:10,right:10,top:10,bottom:10},
    bleed:3*PrintLayout.MM,
    cards:[{frontPage:0,backPage:1,copies:2}],
    cardWidth:180,cardHeight:252});
  assert.equal(result.pageCount,2);
  assert.equal(result.cardCount,2);
  assert.ok(result.layout.bleed>0);
  assert.equal(result.layout.cutSegments.length,72);
  assert.ok(result.layout.scale<1,'3 mm gutters must reduce scale to prevent overlaps');
  const output=await PDFLib.PDFDocument.load(result.bytes);
  assert.equal(output.getPageCount(),2,'Duplex sheets retain matching back sheets');
  for(const page of output.getPages())
    assert.deepEqual(page.getSize(),{width:612,height:792});
  const plain=await PrintExport.build({source:src,PDFLib,PrintLayout,
    cards:[{frontPage:0,backPage:1}],cardWidth:180,cardHeight:252});
  assert.equal(plain.layout.bleed,0,'Existing zero-gutter print remains unchanged');
});

test('source print bleed needs genuine margins rather than stretching a finished page',async()=>{
  const source=await fixtures(1);
  const opts={source,PDFLib,PrintLayout,CardLayout:require('../web/deck-layout.js'),
    cards:[{frontPage:0,backPage:null}],cardWidth:180,cardHeight:252,
    bleed:3*PrintLayout.MM};
  await assert.rejects(()=>PrintExport.build({...opts,
    trimInsets:{left:0,right:0,top:0,bottom:0}}),/does not extend far enough/);
  await assert.rejects(()=>PrintExport.build({...opts,
    trimInsets:{left:3,right:3,top:3,bottom:3}}),/does not extend far enough/);
  await assert.rejects(()=>PrintExport.build({...opts,
    trimInsets:{left:90,right:90,top:0,bottom:0}}),/trim exceeds/);
  await assert.rejects(()=>PrintExport.build({...opts,trimInsets:null}),/requires/);
  await assert.rejects(()=>PrintExport.build({...opts,bleed:Infinity,
    trimInsets:{left:10,right:10,top:10,bottom:10}}),/Print bleed/);
});

test('rotated and nonzero-origin original PDF vector bounds place the real bleed around cuts',()=>{
  const CardLayout=require('../web/deck-layout.js');
  const frame={x:40,y:300,width:180,height:252};
  for(const angle of [0,90,180,270]){
    const visible={x:31,y:47,
      width:angle===90||angle===270?272:200,
      height:angle===90||angle===270?200:272};
    const result=PrintExport.originalPlacement({
      visible,angle,frame,CardLayout,bleed:8,
      insets:{left:10,right:10,top:10,bottom:10}});
    assert.equal(result.embedBox.left,31);
    assert.equal(result.embedBox.bottom,47);
    assert.ok(Object.values(result.reach).every(value=>value>=8));
    const {x,y,width,height}=result.draw;
    const radians=result.draw.angle*Math.PI/180;
    const points=[[0,0],[width,0],[0,height],[width,height]]
      .map(([a,b])=>[x+a*Math.cos(radians)-b*Math.sin(radians),
        y+a*Math.sin(radians)+b*Math.cos(radians)]);
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    assert.ok(Math.abs(Math.min(...xs)-(frame.x-10))<1e-6,
      'Artwork must start at exactly 10 points before the cut');
    assert.ok(Math.abs(Math.min(...ys)-(frame.y-10))<1e-6,
      'Artwork must start at exactly 10 points before the cut');
    assert.ok(Math.abs(Math.max(...xs)-(frame.x+frame.width+10))<1e-6);
    assert.ok(Math.abs(Math.max(...ys)-(frame.y+frame.height+10))<1e-6);
  }
});

test('Fit and Fill retain independent print placement, including actual source bleed',async()=>{
  const source=await PDFLib.PDFDocument.create();
  const page=source.addPage([340,312]);
  page.drawRectangle({x:0,y:0,width:340,height:312,color:PDFLib.rgb(1,0,0)});
  page.drawRectangle({x:30,y:30,width:280,height:252,color:PDFLib.rgb(0,1,0)});
  const options={source,PDFLib,PrintLayout,CardLayout:require('../web/deck-layout.js'),
    cards:[{frontPage:0,backPage:null}],cardWidth:180,cardHeight:252,
    trimInsets:{left:30,right:30,top:30,bottom:30},bleed:3*PrintLayout.MM};
  // A narrow target leaves large vertical letterboxing in Fit; genuine source
  // bleed cannot bridge it. Fill uses original outer pixels at every cut.
  await assert.rejects(()=>PrintExport.build({...options,fit:'fit'}),/does not extend far enough/);
  const filled=await PrintExport.build({...options,fit:'fill'});
  assert.equal(filled.pageCount,1);
  assert.ok(filled.bytes.byteLength>100);
  await assert.rejects(()=>PrintExport.build({...options,fit:'stretch'}),/Fit must be fit or fill/);
  const noBleedFit=await PrintExport.build({...options,bleed:0,fit:'fit'});
  const noBleedFill=await PrintExport.build({...options,bleed:0,fit:'fill'});
  assert.equal(noBleedFit.pageCount,noBleedFill.pageCount);
  assert.notDeepEqual(Buffer.from(noBleedFit.bytes),Buffer.from(noBleedFill.bytes),
    'Fit and Fill must produce different vector placements');
});

test('explicit PDF page boxes bypass a restrictive CropBox without rasterizing',async()=>{
  const CardLayout=require('../web/deck-layout.js');
  const source=await PDFLib.PDFDocument.create();
  const page=source.addPage([220,292]);
  page.drawRectangle({x:0,y:0,width:220,height:292,color:PDFLib.rgb(1,0,0)});
  page.drawRectangle({x:30,y:30,width:160,height:232,color:PDFLib.rgb(0,1,0)});
  page.setCropBox(30,30,160,232);
  page.setTrimBox(40,40,140,212);
  page.setBleedBox(20,20,180,252);
  const frame={x:0,y:0,width:180,height:252};
  const crop=PrintExport.sourceBounds(page,'crop',null,CardLayout);
  assert.deepEqual(crop.visible,page.getMediaBox());
  assert.deepEqual(crop.insets,{left:30,right:30,top:30,bottom:30});
  const trim=PrintExport.sourceBounds(page,'trim',null,CardLayout);
  assert.deepEqual(trim.insets,{left:40,right:40,top:40,bottom:40});
  assert.deepEqual(PrintExport.sourceBounds(page,'pdfAuto',null,CardLayout).insets,trim.insets);
  page.setTrimBox(30,30,160,232);
  assert.deepEqual(PrintExport.sourceBounds(page,'pdfAuto',null,CardLayout).insets,crop.insets);
  page.setTrimBox(40,40,140,212);
  const bleed=PrintExport.sourceBounds(page,'bleed',null,CardLayout);
  assert.deepEqual(bleed.insets,{left:20,right:20,top:20,bottom:20});
  const media=PrintExport.sourceBounds(page,'media',null,CardLayout);
  assert.deepEqual(media.insets,{left:0,right:0,top:0,bottom:0});
  assert.ok(PrintExport.originalPlacement({...crop,frame,bleed:8,
    fit:'fit',CardLayout}).reach.left>8);
  const options={source,PDFLib,PrintLayout,CardLayout,
    cards:[{frontPage:0,backPage:null}],cardWidth:180,cardHeight:252};
  for(const pageBox of ['pdfAuto','trim','crop','bleed','media']){
    const pdf=await PrintExport.build({...options,pageBox});
    assert.equal((await PDFLib.PDFDocument.load(pdf.bytes)).getPageCount(),1);
    assert.ok(pdf.bytes.length>100);
  }
  // The native "PDF page size" preset must use the chosen boundary, not
  // the document MediaBox or the digital trim size.
  const nativeSize=await PrintExport.build({...options,pageBox:'trim',
    cardWidth:undefined,cardHeight:undefined});
  assert.deepEqual(nativeSize.layout.requestedCardSize,{width:140,height:212});
  page.setRotation(PDFLib.degrees(90));
  const rotatedSize=await PrintExport.build({...options,pageBox:'trim',
    cardWidth:undefined,cardHeight:undefined});
  assert.deepEqual(rotatedSize.layout.requestedCardSize,{width:212,height:140});
  page.setRotation(PDFLib.degrees(0));
  const sourceBleed=await PrintExport.build({...options,pageBox:'crop',
    bleed:3*PrintLayout.MM});
  assert.ok(sourceBleed.bytes.length>100);
  // With automatic measured trim, the CropBox can be identical to the
  // finished face: usable gutter artwork still exists in the MediaBox.
  const autoBleed=await PrintExport.build({...options,bleed:3*PrintLayout.MM,
    trimInsets:{left:0,right:0,top:0,bottom:0}});
  assert.ok(autoBleed.bytes.length>100);
  await assert.rejects(()=>PrintExport.build({...options,pageBox:'unknown'}),
    /Unknown PDF artwork page box/);
  await assert.rejects(()=>PrintExport.build({...options,pageBox:'trim',CardLayout:null}),
    /requires CardLayout/);
  await assert.rejects(()=>PrintExport.build({...options,pageBox:'media',
    bleed:3*PrintLayout.MM}),/does not extend far enough/);
});

test('PDF page-box insets remain display-relative for rotated, offset pages',()=>{
  const CardLayout=require('../web/deck-layout.js');
  const source={getMediaBox:()=>({x:10,y:20,width:200,height:280}),
    getCropBox:()=>({x:20,y:40,width:170,height:250}),
    getRotation:()=>({angle:90})};
  const bounds=PrintExport.sourceBounds(source,'crop',null,CardLayout);
  assert.deepEqual(bounds.visible,source.getMediaBox());
  assert.deepEqual(bounds.insets,{left:20,right:10,top:10,bottom:20});
  const placement=PrintExport.originalPlacement({...bounds,CardLayout,
    frame:{x:5,y:15,width:250,height:170},fit:'fill',bleed:0});
  assert.equal(placement.embedBox.left,10);
  assert.equal(placement.embedBox.bottom,20);
  assert.equal(placement.draw.angle,-90);
});

test('front-only and back-only passes preserve duplex sheet registration without blank companion pages',async()=>{
  const source=await fixtures(12);
  const cards=Array.from({length:10},(_,i)=>({frontPage:i,backPage:10+(i%2)}));
  for(const orientation of ['portrait','landscape']){
    for(const flip of ['longEdge','shortEdge']){
      const config={source,PDFLib,PrintLayout,cards,orientation,flip};
      const duplex=await PrintExport.build(config);
      const fronts=await PrintExport.build({...config,sides:'front'});
      const backs=await PrintExport.build({...config,sides:'back'});
      assert.deepEqual(duplex.pages.map(p=>p.side),['front','back','front','back']);
      assert.deepEqual(fronts.pages.map(p=>p.side),['front','front']);
      assert.deepEqual(backs.pages.map(p=>p.side),['back','back']);
      assert.equal((await PDFLib.PDFDocument.load(fronts.bytes)).getPageCount(),2);
      assert.equal((await PDFLib.PDFDocument.load(backs.bytes)).getPageCount(),2);
      assert.deepEqual(fronts.pages.map(p=>p.placements),
        duplex.pages.filter(p=>p.side==='front').map(p=>p.placements));
      assert.deepEqual(backs.pages.map(p=>p.placements),
        duplex.pages.filter(p=>p.side==='back').map(p=>p.placements));
      assert.equal(backs.pages[0].placements[0].physicalSlot,
        PrintLayout.mirrorSlot(0,flip,orientation));
      assert.equal(backs.pages[1].placements[0].cardIndex,9);
    }
  }
});

test('print-side selection validates artwork and keeps identical duplex cut frames',async()=>{
  const source=await PDFLib.PDFDocument.create();
  source.addPage([100,150]).drawRectangle({
    x:0,y:0,width:100,height:150,color:PDFLib.rgb(1,0,0)
  });
  source.addPage([200,300]).drawRectangle({
    x:0,y:0,width:200,height:300,color:PDFLib.rgb(0,0,1)
  });
  const common={source,PDFLib,PrintLayout,cards:[{frontPage:0,backPage:1}]};
  const back=await PrintExport.build({...common,sides:'back'});
  const front=await PrintExport.build({...common,sides:'front'});
  const duplex=await PrintExport.build(common);
  assert.deepEqual(back.layout.requestedCardSize,{width:100,height:150});
  assert.deepEqual(front.layout.requestedCardSize,{width:100,height:150});
  assert.deepEqual(duplex.layout.requestedCardSize,back.layout.requestedCardSize);
  assert.deepEqual(front.layout.frames,duplex.layout.frames);
  assert.deepEqual(back.layout.frames,duplex.layout.frames);
  assert.deepEqual(back.pages.map(p=>p.side),['back']);
  const onlyBack=await PrintExport.build({
    ...common,sides:'back',cards:[{frontPage:null,backPage:1}]
  });
  assert.deepEqual(onlyBack.layout.requestedCardSize,{width:200,height:300});
  await assert.rejects(()=>PrintExport.build({...common,sides:'none'}),/Print sides/);
  await assert.rejects(()=>PrintExport.build({
    ...common,sides:'back',cards:[{frontPage:0,backPage:null}]
  }),/No back artwork/);
  await assert.rejects(()=>PrintExport.build({
    ...common,sides:'front',cards:[{frontPage:null,backPage:1}]
  }),/No front artwork/);
});

test('back registration shifts artwork, not fronts or cut guides; rejects unsafe corrections',async()=>{
  const source=await fixtures(2),cards=[{frontPage:0,backPage:1}];
  async function trace(backOffsetX=0,backOffsetY=0){
    const drawings=[];
    const trackedLib={...PDFLib,PDFDocument:{create:async()=>{
      const doc=await PDFLib.PDFDocument.create();
      const addPage=doc.addPage.bind(doc);
      doc.addPage=size=>{
        const sheet=addPage(size),draw=sheet.drawPage.bind(sheet);
        sheet.drawPage=(page,options)=>{
          drawings.push({x:options.x,y:options.y});
          return draw(page,options);
        };
        return sheet;
      };
      return doc;
    }}};
    const result=await PrintExport.build({source,PDFLib:trackedLib,PrintLayout,
      cards,backOffsetX,backOffsetY});
    return {drawings,result};
  }
  const normal=await trace(),shifted=await trace(6,-3);
  assert.equal(normal.drawings.length,2);
  assert.deepEqual(shifted.drawings[0],normal.drawings[0],
    'Front-page artwork must remain fixed');
  assert.ok(Math.abs(shifted.drawings[1].x-normal.drawings[1].x-6)<1e-7);
  assert.ok(Math.abs(shifted.drawings[1].y-normal.drawings[1].y+3)<1e-7);
  assert.deepEqual(shifted.result.layout.cutSegments,normal.result.layout.cutSegments);
  assert.deepEqual((await PDFLib.PDFDocument.load(shifted.result.bytes))
    .getPages().map(page=>page.getSize()),[{width:612,height:792},{width:612,height:792}]);
  for(const offset of [Infinity,NaN,5*PrintLayout.MM+0.01,-5*PrintLayout.MM-0.01]){
    await assert.rejects(()=>PrintExport.build({source,PDFLib,PrintLayout,cards,
      backOffsetX:offset}),/registration offsets/);
  }
});

test('bleed printing refuses back corrections that expose a blank gutter',async()=>{
  const source=await PDFLib.PDFDocument.create();
  for(let i=0;i<2;i++){
    const page=source.addPage([200,272]);
    page.drawRectangle({x:0,y:0,width:200,height:272,color:PDFLib.rgb(1,0,0)});
    page.setTrimBox(10,10,180,252);
  }
  const options={source,PDFLib,PrintLayout,
    CardLayout:require('../web/deck-layout.js'),
    pageBox:'trim',bleed:3*PrintLayout.MM,
    cardWidth:180,cardHeight:252,cards:[{frontPage:0,backPage:1}]};
  const safe=await PrintExport.build(options);
  assert.equal(safe.pageCount,2);
  await assert.rejects(()=>PrintExport.build({...options,backOffsetX:4}),
    /registration offset exceeds available source bleed/);
});
