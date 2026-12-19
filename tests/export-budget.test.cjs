'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {estimate,formatBytes}=require('../web/export-budget.js');

test('typical 54-face poker deck remains in the normal preflight class',()=>{
  const b=estimate({widthPoints:63/25.4*72,heightPoints:88/25.4*72,
    dpi:300,faceCount:54,totalCards:54,sourceBytes:1000000});
  assert.equal(b.cardWidth,744);
  assert.equal(b.cardHeight,1039);
  assert.equal(b.risk,'normal');
  assert.ok(b.uniqueRaw>100*1024*1024);
  assert.equal(b.expandedRaw,b.uniqueRaw);
  assert.equal(b.recommendedDpi,300);
});
test('hundreds of 300 dpi pages warn and suggest a lower resolution',()=>{
  const b=estimate({widthPoints:180,heightPoints:252,dpi:300,
    faceCount:240,totalCards:480,sourceBytes:20000000});
  assert.equal(b.risk,'elevated');
  assert.ok(b.recommendedDpi<300);
  assert.ok(b.flags.includes('many distinct pages'));
});
test('extremely large exports require an explicit high-risk decision',()=>{
  const b=estimate({widthPoints:200,heightPoints:300,dpi:600,
    faceCount:500,totalCards:500,sourceBytes:100000000});
  assert.equal(b.risk,'high');
  assert.ok(b.uniqueRaw>=1024*1024*1024);
  assert.ok(b.recommendedDpi>=72);
});
test('copy counts affect expanded workload but not unique artwork workload',()=>{
  const a=estimate({widthPoints:200,heightPoints:300,dpi:300,
    faceCount:3,totalCards:3});
  const b=estimate({widthPoints:200,heightPoints:300,dpi:300,
    faceCount:3,totalCards:2000});
  assert.equal(a.uniqueRaw,b.uniqueRaw);
  assert.equal(b.expandedRaw/a.expandedRaw,2000/3);
  assert.ok(b.flags.includes('many card copies'));
});
test('reject invalid dimensions and unsupported resolution early',()=>{
  for(const values of [
    {widthPoints:0,heightPoints:200,dpi:300,faceCount:1,totalCards:1},
    {widthPoints:200,heightPoints:200,dpi:0,faceCount:1,totalCards:1},
    {widthPoints:200,heightPoints:200,dpi:300,faceCount:2,totalCards:1},
    {widthPoints:200,heightPoints:200,dpi:600,faceCount:1,totalCards:1,sourceBytes:-1}
  ])assert.throws(()=>estimate(values),RangeError);
  assert.equal(formatBytes(1024*1024),'1.0 MiB');
  assert.equal(formatBytes(1024*1024*1024),'1.0 GiB');
});


test('distinct card backs count toward the export preflight without changing legacy estimates',()=>{
  const frontOnly=estimate({widthPoints:180,heightPoints:252,dpi:300,faceCount:3,totalCards:3});
  const paired=estimate({widthPoints:180,heightPoints:252,dpi:300,faceCount:3,totalCards:3,backFaceCount:2});
  assert.equal(paired.uniqueRaw,frontOnly.uniqueRaw+2*frontOnly.cardRGBA);
  assert.equal(paired.expandedRaw,frontOnly.expandedRaw);
  assert.throws(()=>estimate({widthPoints:180,heightPoints:252,dpi:300,faceCount:3,totalCards:3,backFaceCount:-1}),/Invalid export preflight/);
});
