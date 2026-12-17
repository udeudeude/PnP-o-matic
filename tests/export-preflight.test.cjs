'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {exportDeck}=require('../web/export-pipeline.js');
const CardQuantities=require('../web/card-quantities.js');

function input(sizes, sharedBack=false){
  const reads=[], progress=[];
  let renders=0,archives=0;
  const art={
    numPages:sizes.length,
    async getPage(n){
      reads.push(n);
      const [width,height]=sizes[n-1];
      return {getViewport(){return {width,height};}};
    }
  };
  return {
    reads,progress,
    counts(){return {renders,archives};},
    options:{
      art,dpi:72,copies:1,CardQuantities,quantityOverrides:'',
      useLastPageAsBack:sharedBack,
      dimensions:(w,h)=>({cw:w,ch:h}),
      onProgress:message=>progress.push(message),
      renderCard:async()=>{renders++;throw Error('Rendered before geometry check');},
      JSZip:class{constructor(){archives++;throw Error('Allocated ZIP before geometry check');}}
    }
  };
}

test('rejects a late mixed-size face before encoding any preceding card',async()=>{
  const job=input([[180,252],[180,252],[180,252],[200,252]]);
  await assert.rejects(exportDeck(job.options),/Card 4 has different finished dimensions/);
  assert.deepEqual(job.reads,[1,2,3,4]);
  assert.deepEqual(job.counts(),{renders:0,archives:0});
  assert.ok(job.progress.some(s=>s.includes('Checking page dimensions 4 of 4')));
});

test('checks a separate shared back before starting export',async()=>{
  const job=input([[180,252],[180,252],[180,256]],true);
  await assert.rejects(exportDeck(job.options),/Shared back has different finished dimensions/);
  assert.deepEqual(job.counts(),{renders:0,archives:0});
});

test('rejects a giant later page without allocating browser canvases',async()=>{
  const job=input([[180,252],[20000,20000]]);
  await assert.rejects(exportDeck(job.options),/Card 2 exceeds the 50-million-pixel limit/);
  assert.deepEqual(job.counts(),{renders:0,archives:0});
});

test('cancellation during geometry inspection stops before rendering',async()=>{
  const controller=new AbortController();
  const job=input([[180,252],[180,252],[180,252]]);
  job.options.signal=controller.signal;
  job.options.onProgress=msg=>{
    job.progress.push(msg);
    if(msg.includes('Checking page dimensions 2'))controller.abort();
  };
  await assert.rejects(exportDeck(job.options),e=>e.name==='AbortError');
  assert.deepEqual(job.counts(),{renders:0,archives:0});
});

test('rejects physically different cards even when they round to identical raster pixels',async()=>{
  // At 72 dpi, 180.0 and 180.2 PDF points both round to 180 image pixels.
  // They must not become a single supposedly uniform print deck.
  const job=input([[180,252],[180.2,252]]);
  await assert.rejects(exportDeck(job.options),/Card 2 has different finished dimensions/);
  assert.deepEqual(job.counts(),{renders:0,archives:0});
});

test('rejects a subpixel mismatch in the shared back before export',async()=>{
  const job=input([[180,252],[180,252.2]],true);
  await assert.rejects(exportDeck(job.options),/Shared back has different finished dimensions/);
  assert.deepEqual(job.counts(),{renders:0,archives:0});
});

test('does not mistake floating-point jitter for a different print size',async()=>{
  const job=input([[180,252],[180.0005,251.9995]]);
  await assert.rejects(exportDeck(job.options),/Allocated ZIP before geometry check/);
  assert.deepEqual(job.reads,[1,2]);
  assert.deepEqual(job.counts(),{renders:0,archives:1});
});

test('rejects nonfinite or nonpositive trim dimensions before allocating an archive',async()=>{
  for(const dimensions of [[NaN,252],[Infinity,252],[180,NaN],[-1,252],[180,0]]){
    const job=input([dimensions]);
    await assert.rejects(exportDeck(job.options),/Card 1 has invalid finished dimensions/);
    assert.deepEqual(job.counts(),{renders:0,archives:0});
  }
});
