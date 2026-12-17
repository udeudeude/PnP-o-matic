'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {normalizeTargets,targetNames}=require('../web/export-pipeline.js');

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
