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
