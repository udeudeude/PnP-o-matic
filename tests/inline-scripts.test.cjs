'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('web/index.html','utf8');
const scripts=Array.from(source.matchAll(/<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi),m=>m[1]);
test('every inline application script parses separately',()=>{
  assert.ok(scripts.length>=2,'Expected main application and progressive disclosure scripts');
  for(const [index,script] of scripts.entries()){
    assert.doesNotThrow(()=>new vm.Script(script,{filename:'web/index.html:inline-'+(index+1)}),
      'Invalid inline script #'+(index+1));
  }
});
test('primary workflow preserves upload, preview, and export controls',()=>{
  for(const id of ['art','folder','canvas','export','download','back','target_core']){
    assert.match(source,new RegExp('id=["\\x27]'+id+'["\\x27]'),id+' is missing');
  }
  assert.match(source,/guided-advanced/,'Advanced settings must remain accessible');
});