'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MAX_TEXTURE, planSheet, partitionDeck, planSpriteSheet, partitionSprites, visibleBox, trimFromBoxes } = require('../web/deck-layout.js');

test('every supported face count has a reserved hidden cell and fits texture limits', () => {
  for (let n = 1; n <= 69; n++) {
    for (const [w,h] of [[750,1050],[1050,750],[300,300],[10000,18000]]) {
      const p = planSheet(n,w,h);
      assert.ok(p.columns <= 10 && p.rows <= 7);
      assert.ok(p.columns * p.rows >= n + 1);
      assert.equal(p.hiddenIndex,p.columns*p.rows-1);
      assert.ok(p.width <= MAX_TEXTURE && p.height <= MAX_TEXTURE);
      assert.equal(p.width,p.columns*p.cellWidth);
      assert.equal(p.height,p.rows*p.cellHeight);
      assert.ok(Math.abs(p.cellWidth/p.cellHeight-w/h) < 0.02);
    }
  }
});
test('69 cards fit in 10 by 7, 70 cards split into 69 and 1', () => {
  const p=planSheet(69,750,1050);
  assert.equal(p.columns,10);
  assert.equal(p.rows,7);
  assert.deepEqual(partitionDeck(70),[{start:0,count:69},{start:69,count:1}]);
  assert.deepEqual(partitionDeck(0),[]);
  assert.equal(partitionDeck(145).reduce((s,x)=>s+x.count,0),145);
});
test('trim boxes correctly account for nonzero page origins and asymmetric bleed', () => {
  assert.deepEqual(trimFromBoxes({x:10,y:20,width:220,height:320},{x:18,y:31,width:203,height:290}),
    {left:8,right:9,top:19,bottom:11});
  assert.throws(()=>trimFromBoxes({x:0,y:0,width:200,height:300},{x:0,y:0,width:200,height:300}),/No usable/);
  assert.throws(()=>trimFromBoxes({x:0,y:0,width:200,height:300},{x:-1,y:0,width:200,height:300}),/No usable/);
});
test('rejects invalid input',()=>{
  for(const n of [0,-1,70,2.5,NaN]) assert.throws(()=>planSheet(n,300,400));
  assert.throws(()=>planSheet(3,0,100));
  assert.throws(()=>partitionDeck(-1));
});

test('sprite grids contain every face, have no reserved hidden slot, and stay below 4096 pixels',()=>{
  for(let n=1;n<=100;n++){
    for(const [w,h] of [[750,1050],[1600,900],[900,900]]){
      const p=planSpriteSheet(n,w,h);
      assert.ok(p.columns*p.rows>=n);
      assert.ok(p.columns<=10&&p.rows<=10);
      assert.ok(p.width<=4096&&p.height<=4096);
      assert.equal(p.width,p.columns*p.cellWidth);
      assert.equal(p.height,p.rows*p.cellHeight);
    }
  }
  assert.deepEqual(partitionSprites(201),[{start:0,count:100},{start:100,count:100},{start:200,count:1}]);
  assert.deepEqual(partitionSprites(0),[]);
  assert.throws(()=>planSpriteSheet(101,400,600));
  assert.throws(()=>planSpriteSheet(1,0,200));
});

test('PDF visible geometry uses the MediaBox/CropBox intersection',()=>{
  assert.deepEqual(visibleBox({x:0,y:0,width:300,height:400},
    {x:25,y:35,width:250,height:330}),{x:25,y:35,width:250,height:330});
  assert.deepEqual(visibleBox({x:10,y:20,width:200,height:300},
    {x:0,y:10,width:160,height:250}),{x:10,y:20,width:150,height:240});
  const v=visibleBox({x:0,y:0,width:300,height:400},{x:25,y:35,width:250,height:330});
  assert.deepEqual(trimFromBoxes(v,{x:50,y:60,width:200,height:280}),
    {left:25,right:25,top:25,bottom:25});
  assert.throws(()=>visibleBox({x:0,y:0,width:100,height:100},
    {x:100,y:100,width:20,height:20}),/do not overlap/);
});
