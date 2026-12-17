'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parse}=require('../web/card-quantities.js');
test('defaults to copies-per-face without overrides',()=>{
  assert.deepEqual(parse(3,2,''),{quantities:[2,2,2],total:6,overrides:0});
});
test('only specified face quantities change, preserving face order',()=>{
  assert.deepEqual(parse(4,2,'1:3, 4:1;2:5'),{quantities:[3,5,2,1],total:11,overrides:3});
});
test('rejects bad token, duplicate, zero, oversized and out-of-range indices',()=>{
  for(const s of ['1=x','1:0','1:100','1:2,1:3','0:1','4:2','1:1.5','-1:2'])
    assert.throws(()=>parse(3,2,s),s);
});
test('rejects impossible default, face count, and deck limits',()=>{
  assert.throws(()=>parse(2,0,''));
  assert.throws(()=>parse(100001,1,''));
  assert.throws(()=>parse(1100,99,''),/100,000/);
});
