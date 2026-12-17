'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {exportDeck}=require('../web/export-pipeline.js');

test('a pre-cancelled export does not fetch pages or allocate canvases',async()=>{
  const controller=new AbortController();
  controller.abort();
  let pageReads=0;
  const art={numPages:100,getPage:async()=>{pageReads++;throw Error('Should never fetch a PDF page.');}};
  await assert.rejects(exportDeck({art,signal:controller.signal}),error=>
    error.name==='AbortError' && /cancelled/i.test(error.message));
  assert.equal(pageReads,0);
});
