'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {encodeBgaSprite}=require('../web/export-pipeline.js');

function mockCanvas(callback) {
  return {toBlob:callback};
}

test('Board Game Arena retains a successful WebP encoding',async()=>{
  const webp={type:'image/webp'};
  const calls=[];
  const result=await encodeBgaSprite(mockCanvas((done,type,quality)=>{
    calls.push([type,quality]);done(webp);
  }));
  assert.deepEqual(result,{blob:webp,ext:'webp'});
  assert.deepEqual(calls,[['image/webp',.88]]);
});

test('Board Game Arena accepts a browser automatic PNG fallback',async()=>{
  const png={type:'image/png'};
  let calls=0;
  const result=await encodeBgaSprite(mockCanvas((done,type)=>{
    calls++;
    assert.equal(type,'image/webp');
    done(png);
  }));
  assert.deepEqual(result,{blob:png,ext:'png'});
  assert.equal(calls,1);
});

test('a null WebP result retries PNG instead of aborting export',async()=>{
  const png={type:'image/png'};
  const calls=[];
  const result=await encodeBgaSprite(mockCanvas((done,type)=>{
    calls.push(type);done(type==='image/webp'?null:png);
  }));
  assert.deepEqual(result,{blob:png,ext:'png'});
  assert.deepEqual(calls,['image/webp','image/png']);
});

test('a throwing WebP encoder also falls back to PNG',async()=>{
  const png={type:'image/png'};
  const calls=[];
  const result=await encodeBgaSprite(mockCanvas((done,type)=>{
    calls.push(type);
    if(type==='image/webp')throw Error('unsupported codec');
    done(png);
  }));
  assert.deepEqual(result,{blob:png,ext:'png'});
  assert.deepEqual(calls,['image/webp','image/png']);
});

test('an already encoded PNG is reused when WebP fails',async()=>{
  const png={type:'image/png'};
  const result=await encodeBgaSprite(mockCanvas((done,type)=>{
    assert.equal(type,'image/webp');done(null);
  }),png);
  assert.deepEqual(result,{blob:png,ext:'png'});
});

test('a broken PNG encoder still reports an honest export error',async()=>{
  const canvas=mockCanvas((done)=>done(null));
  await assert.rejects(encodeBgaSprite(canvas),/PNG encoding failed/);
});
