'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {boardGameArenaCss}=require('../web/export-pipeline.js');

test('produces correct multi-sheet CSS atlas positions for WebP and PNG',()=>{
  const css=boardGameArenaCss([
    {file:'cards-01.webp',first_face:1,count:3,columns:2,rows:2},
    {file:'cards-02.png',first_face:4,count:1,columns:1,rows:1}
  ],4,750,1050);
  assert.match(css,/width: 180px; height: 252px/);
  assert.match(css,/pnp-bga-back.*img\/back\.png/);
  assert.match(css,/pnp-bga-face-1 \{[^\n]*cards-01\.webp[^\n]*background-position: 0% 0%/);
  assert.match(css,/pnp-bga-face-2 \{[^\n]*background-size: 200% 200%; background-position: 100% 0%/);
  assert.match(css,/pnp-bga-face-3 \{[^\n]*background-position: 0% 100%/);
  assert.match(css,/pnp-bga-face-4 \{[^\n]*cards-02\.png[^\n]*background-size: 100% 100%; background-position: 0% 0%/);
  assert.equal((css.match(/\.pnp-bga-face-\d+ \{/g)||[]).length,4);
});

test('single-column atlases have finite vertical CSS positions',()=>{
  const css=boardGameArenaCss([
    {file:'cards-01.webp',first_face:1,count:3,columns:1,rows:3}
  ],3,360,540);
  assert.match(css,/pnp-bga-face-2 \{[^\n]*background-size: 100% 300%; background-position: 0% 50%/);
  assert.match(css,/pnp-bga-face-3 \{[^\n]*background-position: 0% 100%/);
  assert.ok(!css.includes('NaN')&&!css.includes('Infinity'));
});

test('covers 210 unique faces across three sheets',()=>{
  const sheets=[100,100,10].map((count,i)=>({
    file:'cards-0'+(i+1)+'.webp',first_face:i*100+1,count,columns:10,rows:10
  }));
  const css=boardGameArenaCss(sheets,210,750,1050);
  assert.equal((css.match(/\.pnp-bga-face-\d+ \{/g)||[]).length,210);
  assert.match(css,/pnp-bga-face-210 \{[^\n]*cards-03\.webp[^\n]*background-position: 100% 0%/);
});

test('rejects omitted faces, unsafe filenames and invalid grid geometry',()=>{
  const valid={file:'cards-01.png',first_face:1,count:2,columns:2,rows:1};
  for(const sheets of [
    [valid], [{...valid,file:'../cards.png'}], [{...valid,file:'evil.png);color:red'}],
    [{...valid,count:3}], [{...valid,columns:0}], [{...valid,first_face:2}]
  ])assert.throws(()=>boardGameArenaCss(sheets,3,750,1050),RangeError);
  assert.throws(()=>boardGameArenaCss([valid],2,NaN,1050),RangeError);
  assert.throws(()=>boardGameArenaCss([],0,750,1050),RangeError);
});
