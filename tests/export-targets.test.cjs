'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {normalizeTargets,targetNames,platformBackDimensions}=require('../web/export-pipeline.js');

test('legacy export defaults to all eight targets',()=>{
  const result=normalizeTargets();
  assert.equal(targetNames.length,8);
  for(const name of targetNames)assert.equal(result[name],true);
  assert.ok(Object.isFrozen(result));
});

test('specific targets suppress all other outputs',()=>{
  const only=normalizeTargets({tabletop_simulator:true});
  assert.deepEqual(Object.entries(only).filter(([,active])=>active).map(([name])=>name),
    ['tabletop_simulator']);
  assert.equal(only.core,false);
  assert.equal(only.playingcards_io,false);
  assert.equal(normalizeTargets({core:true}).core,true);
});

test('invalid or empty output selections are rejected',()=>{
  assert.throws(()=>normalizeTargets({}),/at least one/);
  assert.throws(()=>normalizeTargets({tabletop_simulator:false}),/at least one/);
  assert.throws(()=>normalizeTargets({bogus:true}),/Invalid/);
  assert.throws(()=>normalizeTargets({core:'true'}),/Invalid/);
  assert.throws(()=>normalizeTargets([]),/Invalid/);
  assert.throws(()=>normalizeTargets('core'),/Invalid/);
});

test('platform back dimensions stay bounded without enlarging small images',()=>{
  assert.deepEqual(platformBackDimensions(750,1050),{width:750,height:1050});
  assert.deepEqual(platformBackDimensions(4000,6000),{width:1365,height:2048});
  assert.deepEqual(platformBackDimensions(6000,4000),{width:2048,height:1365});
  assert.deepEqual(platformBackDimensions(500000,1),{width:2048,height:1});
  assert.deepEqual(platformBackDimensions(1,500000),{width:1,height:2048});
  for(const [w,h] of [[1800,2633],[2633,1800],[1500,1500],[1,1]]){
    const result=platformBackDimensions(w,h);
    assert.ok(result.width<=2048&&result.height<=2048);
    assert.ok(result.width<=w&&result.height<=h);
    assert.ok(Math.abs(result.width/result.height-w/h)<Math.max(.001,1/Math.min(w,h)));
  }
  for(const [w,h] of [[0,400],[100,-1],[Infinity,42],[NaN,5],[1.5,2],[5,0]])
    assert.throws(()=>platformBackDimensions(w,h),/Invalid platform back dimensions/);
});
