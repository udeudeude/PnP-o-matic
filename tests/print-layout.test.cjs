'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../web/print-layout.js');
const near=(actual,expected,epsilon=1e-7)=>
  assert.ok(Math.abs(actual-expected)<=epsilon,actual+' !== '+expected);
const slots=(flip,orientation)=>Array.from({length:9},(_,n)=>P.mirrorSlot(n,flip,orientation));

test('native Swift parity: portrait and landscape physically mirror the paper edge, not card artwork',()=>{
  assert.deepEqual(slots('longEdge','portrait'),[2,1,0,5,4,3,8,7,6]);
  assert.deepEqual(slots('shortEdge','portrait'),[6,7,8,3,4,5,0,1,2]);
  assert.deepEqual(slots('longEdge','landscape'),[6,7,8,3,4,5,0,1,2]);
  assert.deepEqual(slots('shortEdge','landscape'),[2,1,0,5,4,3,8,7,6]);
  for(const flip of ['longEdge','shortEdge'])for(const orientation of ['portrait','landscape'])
    for(let slot=0;slot<9;slot++)
      assert.equal(P.mirrorSlot(P.mirrorSlot(slot,flip,orientation),flip,orientation),slot);
});

test('native Swift parity: Poker on Letter is exactly 540 × 756 at x=36, y=18 and scale 1',()=>{
  const p=P.layout({cardWidth:180,cardHeight:252});
  assert.deepEqual(p.sheet,{width:612,height:792});
  near(p.scale,1);near(p.gridRect.x,36);near(p.gridRect.y,18);
  near(p.gridRect.width,540);near(p.gridRect.height,756);
  assert.deepEqual(p.frames[0],{x:36,y:522,width:180,height:252});
  assert.deepEqual(p.frames[2],{x:396,y:522,width:180,height:252});
  assert.deepEqual(p.frames[3],{x:36,y:270,width:180,height:252});
  assert.deepEqual(p.frames[8],{x:396,y:18,width:180,height:252});
});

test('native Swift parity: built-in card sizes keep exact scale on Letter and A4',()=>{
  for(const paper of ['letter','a4']){
    for(const name of ['poker','bridge','euro']){
      const card=P.CARDS[name];
      const p=P.layout({paper,cardWidth:card.width,cardHeight:card.height});
      near(p.scale,1);
    }
  }
  near(P.CARDS.euro.width,59*72/25.4);
  near(P.CARDS.euro.height,92*72/25.4);
  assert.equal(P.layout({...{cardWidth:198,cardHeight:342},paper:'letter'}).scale<1,true);
  assert.deepEqual(P.paperSize('a4','landscape'),{width:841.8898,height:595.2756});
});

test('native Swift parity: 3mm gutters cause proportional reduction with no touching artwork frames',()=>{
  const b=3*P.MM;
  const p=P.layout({cardWidth:180,cardHeight:252,bleed:b});
  const expectedScale=Math.min(1,(612-36)/(540+6*b),(792-36)/(756+6*b));
  near(p.scale,expectedScale);near(p.bleed,b*expectedScale);
  near(p.frames[0].x-p.gridRect.x,p.bleed);
  // Trim frames are separated by 2 * bleed, while bleed artwork touches but never overlaps.
  near(p.frames[1].x-(p.frames[0].x+p.frames[0].width),2*p.bleed);
  near(p.frames[0].y-(p.frames[3].y+p.frames[3].height),2*p.bleed);
  assert.equal(p.cutSegments.length,72);
});

test('native Swift parity: margin-only marks, full cuts, and bleed marks are distinct',()=>{
  const options={cardWidth:180,cardHeight:252};
  const edge=P.layout(options);
  assert.equal(edge.cutSegments.length,16);
  // Margin-only lines never cross the artwork grid.
  for(const s of edge.cutSegments){
    assert.equal(s.x1===s.x2||s.y1===s.y2,true);
    if(s.x1===s.x2)assert.ok(s.y2<=edge.gridRect.y||s.y1>=edge.gridRect.y+edge.gridRect.height);
    else assert.ok(s.x2<=edge.gridRect.x||s.x1>=edge.gridRect.x+edge.gridRect.width);
  }
  const full=P.layout({...options,cutStyle:'fullLines'});
  assert.equal(full.cutSegments.length,8);
  const b=P.layout({...options,bleed:3*P.MM,cutStyle:'fullLines'});
  assert.equal(b.cutSegments.length,12);
});

test('native Swift parity: sheet boundaries 1, 8, 9, 10, 17, 54 and 55 preserve paired fronts and backs',()=>{
  for(const count of [1,8,9,10,17,54,55]){
    for(const flip of ['longEdge','shortEdge']){
      const pages=P.pagePlan(count,{fronts:true,backs:true,flip});
      assert.equal(pages.length,Math.ceil(count/9)*2);
      assert.equal(pages.filter(p=>p.side==='front').length,Math.ceil(count/9));
      for(let i=0;i<pages.length;i+=2){
        assert.equal(pages[i].side,'front');assert.equal(pages[i+1].side,'back');
        assert.deepEqual(pages[i].placements.map(p=>p.cardIndex),pages[i+1].placements.map(p=>p.cardIndex));
        for(let j=0;j<pages[i].placements.length;j++){
          const front=pages[i].placements[j],back=pages[i+1].placements[j];
          assert.equal(front.physicalSlot,front.logicalSlot);
          assert.equal(back.physicalSlot,P.mirrorSlot(back.logicalSlot,flip));
        }
      }
    }
  }
  assert.equal(P.pagePlan(10,{fronts:false,backs:true}).length,2);
  assert.equal(P.pagePlan(10,{fronts:true,backs:false}).length,2);
});

test('reject malformed geometry and ambiguous duplex settings',()=>{
  assert.throws(()=>P.layout({cardWidth:0,cardHeight:100}),RangeError);
  assert.throws(()=>P.layout({cardWidth:100,cardHeight:100,bleed:-1}),RangeError);
  assert.throws(()=>P.layout({cardWidth:100,cardHeight:100,paper:'legal'}),RangeError);
  assert.throws(()=>P.mirrorSlot(9),RangeError);
  assert.throws(()=>P.pagePlan(0),RangeError);
  assert.throws(()=>P.pagePlan(10,{fronts:false,backs:false}),RangeError);
  assert.throws(()=>P.pagePlan(10,{flip:'sideways'}),RangeError);
});
