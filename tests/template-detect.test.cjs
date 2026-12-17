'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {locate}=require('../web/template-detect.js');

function raster(w,h,color=[255,0,0,255]){
 const data=new Uint8ClampedArray(w*h*4);
 for(let i=0;i<data.length;i+=4)data.set([255,255,255,255],i);
 function dot(x,y,c=color){const i=(y*w+x)*4;data.set(c,i);}
 return {data,dot};
}
test('finds red single card cut outline with asymmetric inset and noise',()=>{
 const w=250,h=350,{data,dot}=raster(w,h);
 const left=13,right=238,top=9,bottom=327;
 for(let x=left;x<=right;x++){dot(x,top);dot(x,bottom);}
 for(let y=top;y<=bottom;y++){dot(left,y);dot(right,y);}
 for(let i=0;i<100;i++)dot(100+i%20,20+Math.floor(i/20));
 const d=locate(data,w,h);
 assert.ok(d);assert.ok(Math.abs(d.x0-left)<.5);assert.ok(Math.abs(d.x1-right)<.5);
 assert.ok(Math.abs(d.y0-top)<.5);assert.ok(Math.abs(d.y1-bottom)<.5);
});
test('finds magenta outline despite missing rounded corner segments',()=>{
 const w=240,h=340,{data,dot}=raster(w,h,[215,34,186,255]);
 for(let x=20;x<220;x++){if(x>30&&x<210){dot(x,20);dot(x,320);}}
 for(let y=20;y<321;y++){if(y>30&&y<310){dot(20,y);dot(219,y);}}
 const d=locate(data,w,h);
 assert.ok(d);assert.equal(Math.round(d.x0),20);assert.equal(Math.round(d.y1),320);
});
test('refuses blank or red-filled pages and unsupported dimensions',()=>{
 const w=200,h=280,white=raster(w,h);
 assert.equal(locate(white.data,w,h),null);
 const red=raster(w,h);
 for(let i=0;i<red.data.length;i+=4)red.data.set([255,0,0,255],i);
 assert.equal(locate(red.data,w,h),null);
 assert.throws(()=>locate(new Uint8Array(10),w,h),/Invalid/);
});

test('estimates circular corner radius from a genuinely rounded red die line',()=>{
 const w=250,h=350,{data,dot}=raster(w,h);
 const left=13,right=238,top=9,bottom=327,radius=18;
 // Four straight segments plus four quarter-circular corner arcs.
 for(let x=left+radius;x<=right-radius;x++){dot(x,top);dot(x,bottom);}
 for(let y=top+radius;y<=bottom-radius;y++){dot(left,y);dot(right,y);}
 for(let i=0;i<=300;i++){
  const angle=(Math.PI/2)*(i/300),c=Math.cos(angle),s=Math.sin(angle);
  dot(Math.round(left+radius-radius*c),Math.round(top+radius-radius*s));
  dot(Math.round(right-radius+radius*c),Math.round(top+radius-radius*s));
  dot(Math.round(right-radius+radius*c),Math.round(bottom-radius+radius*s));
  dot(Math.round(left+radius-radius*c),Math.round(bottom-radius+radius*s));
 }
 const detected=locate(data,w,h);
 assert.ok(detected);
 assert.ok(Math.abs(detected.radiusPixels-radius)<=2,
  'Estimated radius was '+detected.radiusPixels+' rather than '+radius);
});
test('does not invent a corner radius for square or incomplete cut lines',()=>{
 const w=240,h=340,{data,dot}=raster(w,h);
 for(let x=20;x<=220;x++){dot(x,20);dot(x,320);}
 for(let y=20;y<=320;y++){dot(20,y);dot(220,y);}
 const detected=locate(data,w,h);
 assert.ok(detected);
 assert.equal(detected.radiusPixels,null);
});


test('rejects unrelated red bars that only resemble a cut line in projections',()=>{
 const w=250,h=350,{data,dot}=raster(w,h);
 // Each of these four bars is strong enough to create a projected peak,
 // but none connects to a neighboring edge or forms a complete die line.
 for(let y=110;y<=250;y++){dot(13,y);dot(238,y);}
 for(let x=68;x<=177;x++){dot(x,9);dot(x,327);}
 assert.equal(locate(data,w,h),null);
});
test('accepts an otherwise coherent cut line with short repeated gaps',()=>{
 const w=250,h=350,{data,dot}=raster(w,h);
 const left=13,right=238,top=9,bottom=327;
 // 3/4 of line pixels remain: common dashed or partially rasterized guides.
 for(let x=left;x<=right;x++){
  if(x%4!==0){dot(x,top);dot(x,bottom);}
 }
 for(let y=top;y<=bottom;y++){
  if(y%4!==0){dot(left,y);dot(right,y);}
 }
 const box=locate(data,w,h);
 assert.ok(box,'A mostly continuous four-sided outline should be detected');
 assert.ok(Math.abs(box.x0-left)<.5);
 assert.ok(Math.abs(box.y1-bottom)<.5);
});
