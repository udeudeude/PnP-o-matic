'use strict';
// Integration check against a live, official manufacturer template.
// Run: node tests/manufacturer-live.test.cjs /path/to/poker-card.png
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PNG}=require('pngjs');
const {locate}=require('../web/template-detect.js');
const file=process.argv[2];
assert.ok(file,'Pass the official PNG file path');
const png=PNG.sync.read(fs.readFileSync(file));
assert.equal(png.width,825,'Official poker template canvas width changed');
assert.equal(png.height,1125,'Official poker template canvas height changed');
const result=locate(png.data,png.width,png.height);
assert.ok(result,'Detector failed on the real manufacturer poker-card template');
const expected=37.5; // 1/8 inch * 300 pixels/inch
for(const [side,value] of Object.entries({
 left:result.x0,right:png.width-result.x1,
 top:result.y0,bottom:png.height-result.y1
}))assert.ok(Math.abs(value-expected)<5,
  side+' cut offset '+value+' differs from 37.5 pixels');
console.log(JSON.stringify({source:file,dimensions:[png.width,png.height],result},null,2));
