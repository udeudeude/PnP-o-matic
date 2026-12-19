'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const P=require('../web/card-pairing.js'),Q=require('../web/card-quantities.js');
test('single-sided and shared last page preserve browser semantics',()=>{
  assert.deepEqual(P.fromPages(3,'shared',{sharedBack:true}),[
    {frontPage:0,backPage:2,copies:1},{frontPage:1,backPage:2,copies:1}]);
  assert.deepEqual(P.fromPages(2,'shared'),[
    {frontPage:0,backPage:null,copies:1},{frontPage:1,backPage:null,copies:1}]);
});
test('alternating pairs match Mac even and odd page counts',()=>{
  assert.deepEqual(P.fromPages(5,'alternating'),[
    {frontPage:0,backPage:1,copies:1},{frontPage:2,backPage:3,copies:1},
    {frontPage:4,backPage:null,copies:1}]);
  assert.deepEqual(P.fromPages(1,'alternating'),[{frontPage:0,backPage:null,copies:1}]);
});
test('halves pair first ceil(n/2) fronts with remaining backs',()=>{
  assert.deepEqual(P.fromPages(5,'halves'),[
    {frontPage:0,backPage:3,copies:1},{frontPage:1,backPage:4,copies:1},
    {frontPage:2,backPage:null,copies:1}]);
  assert.deepEqual(P.fromPages(4,'halves'),[
    {frontPage:0,backPage:2,copies:1},{frontPage:1,backPage:3,copies:1}]);
});
test('fill missing backs copies preceding, not future or imaginary backs',()=>{
  const cards=[{frontPage:0,backPage:null,copies:1},{frontPage:1,backPage:4,copies:1},
    {frontPage:2,backPage:null,copies:1},{frontPage:null,backPage:null,copies:1}];
  assert.deepEqual(P.fillMissingBacks(cards).map(c=>c.backPage),[null,4,4,null]);
  assert.equal(cards[2].backPage,null);
});
test('quantity overrides address card pairs instead of PDF page numbers',()=>{
  assert.deepEqual(P.withQuantities(P.fromPages(5,'halves'),2,'1:3,3:1',Q)
    .map(c=>[c.frontPage,c.backPage,c.copies]),[[0,3,3],[1,4,2],[2,null,1]]);
});
test('invalid count, page order, and single-page back are rejected',()=>{
  for(const n of [0,10001,1.2])assert.throws(()=>P.fromPages(n));
  assert.throws(()=>P.fromPages(2,'wrong'));
  assert.throws(()=>P.fromPages(1,'shared',{sharedBack:true}),/common back/);
  assert.throws(()=>P.withQuantities([],1,'',Q));
});

test('separate PDFs pair by page and repeat exactly one back',()=>{
  assert.deepEqual(P.fromSeparate(3,1),[
    {frontPage:0,backPage:3,copies:1},
    {frontPage:1,backPage:3,copies:1},
    {frontPage:2,backPage:3,copies:1}]);
  assert.deepEqual(P.fromSeparate(3,2),[
    {frontPage:0,backPage:3,copies:1},
    {frontPage:1,backPage:4,copies:1},
    {frontPage:2,backPage:null,copies:1}]);
  assert.deepEqual(P.fromSeparate(2,2).map(c=>c.backPage),[2,3]);
  for(const [f,b] of [[0,1],[1,0],[2,3],[1.5,1],[10000,1]]){
    assert.throws(()=>P.fromSeparate(f,b),/Separate files/);
  }
});
