'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MAX_TEXTURE, previewScale, planSheet, partitionDeck, planSpriteSheet, partitionSprites, visibleBox, trimFromBoxes, normalizeRotation, displaySize, sourceInsetsToDisplay, displayInsetsToSource, trimSourceBox, rotatedFormPlacement } = require('../web/deck-layout.js');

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

test('rotation conversions preserve asymmetric bleeds and page dimensions',()=>{
  const raw={left:7,right:11,top:13,bottom:19};
  const expected=[
    [0,{left:7,right:11,top:13,bottom:19},{width:200,height:300}],
    [90,{left:19,right:13,top:7,bottom:11},{width:300,height:200}],
    [180,{left:11,right:7,top:19,bottom:13},{width:200,height:300}],
    [270,{left:13,right:19,top:11,bottom:7},{width:300,height:200}]
  ];
  for(const [rotation,display,displayDimensions] of expected){
    assert.deepEqual(sourceInsetsToDisplay(raw,rotation),display);
    assert.deepEqual(displayInsetsToSource(display,rotation),raw);
    assert.deepEqual(displaySize(200,300,rotation),displayDimensions);
    assert.deepEqual(trimSourceBox({x:31,y:47,width:200,height:300},display,rotation),
      {left:38,bottom:66,right:220,top:334});
    assert.equal(normalizeRotation(rotation+360),rotation);
  }
  assert.equal(normalizeRotation(-90),270);
  assert.throws(()=>normalizeRotation(45),/multiple of 90/);
  assert.throws(()=>trimSourceBox({x:0,y:0,width:10,height:10},
    {left:11,right:0,top:0,bottom:0},0),/exceeds source/);
});

test('rotated vector form placement exactly fills its displayed page',()=>{
  // Apply the same affine transform as PDF drawing to the four bounding corners.
  const srcWidth=182,srcHeight=268;
  for(const angle of [0,90,180,270]){
    const p=rotatedFormPlacement(srcWidth,srcHeight,angle);
    const rad=p.angle*Math.PI/180;
    const points=[[0,0],[srcWidth,0],[0,srcHeight],[srcWidth,srcHeight]]
      .map(([x,y])=>[p.x+x*Math.cos(rad)-y*Math.sin(rad),
        p.y+x*Math.sin(rad)+y*Math.cos(rad)]);
    const xs=points.map(x=>x[0]),ys=points.map(x=>x[1]);
    assert.ok(Math.abs(Math.min(...xs))<1e-8);
    assert.ok(Math.abs(Math.min(...ys))<1e-8);
    const dim=displaySize(srcWidth,srcHeight,angle);
    assert.ok(Math.abs(Math.max(...xs)-dim.width)<1e-8);
    assert.ok(Math.abs(Math.max(...ys)-dim.height)<1e-8);
  }
});

test('PDF and image-template previews never create giant narrow canvases',()=>{
  // A 14,000-point-tall page used to render at scale 2.5, allocating a
  // 35,000-pixel-high preview on browsers with smaller canvas limits.
  for(const [width,height] of [
    [180,14000],[14000,180],[612,792],[240,340],[1,10000000],
    [10000000,1],[10000000,10000000]
  ]){
    const scale=previewScale(width,height);
    assert.ok(scale>0&&scale<=2.5);
    assert.ok(Math.ceil(width*scale)<=850,
      'Preview width should be bounded for '+width+' × '+height);
    assert.ok(Math.ceil(height*scale)<=1200,
      'Preview height should be bounded for '+width+' × '+height);
  }
  assert.equal(previewScale(100,100),2.5,'Small previews retain normal enlargement');
  for(const dimensions of [[0,100],[-10,200],[NaN,100],[Infinity,100],[100,0]])
    assert.throws(()=>previewScale(...dimensions),/Invalid PDF preview/);
});
