/* Conservative detection of red/magenta manufacturer's cut outlines.
 * Requires a single card outline on an otherwise same-sized template page.
 * Never treat this detection as an authoritative manufacturing die specification.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.CutLineDetector=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function colorMatches(r,g,b,a) {
    if(a<160)return false;
    return (r>=145&&g<r*.68&&b<r*.72) ||
      (r>=125&&b>=90&&g<Math.min(r,b)*.64);
  }
  function bands(counts,threshold) {
    const out=[];
    for(let i=0;i<counts.length;){
      if(counts[i]<threshold){i++;continue;}
      let total=0,weighted=0,peak=0,start=i;
      while(i<counts.length&&counts[i]>=threshold){
        total+=counts[i];weighted+=i*counts[i];peak=Math.max(peak,counts[i]);i++;
      }
      out.push({position:weighted/total,start,end:i-1,peak});
    }
    return out;
  }
  function pair(groups,length){
    let best=null;
    for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){
      const a=groups[i],b=groups[j],distance=b.position-a.position;
      if(distance<length*.40)continue;
      const strength=Math.min(a.peak,b.peak);
      const score=strength/length+distance/length*.04;
      if(!best||score>best.score)best={start:a.position,end:b.position,score};
    }
    return best;
  }
  function locate(pixels,width,height){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<50||height<50||
      !pixels||pixels.length!==width*height*4)throw new RangeError('Invalid RGBA template.');
    const columns=new Uint32Array(width),rows=new Uint32Array(height);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const i=(y*width+x)*4;
      if(colorMatches(pixels[i],pixels[i+1],pixels[i+2],pixels[i+3])){
        columns[x]++;rows[y]++;
      }
    }
    const xp=pair(bands(columns,Math.max(15,Math.floor(height*.35))),width);
    const yp=pair(bands(rows,Math.max(15,Math.floor(width*.35))),height);
    if(!xp||!yp)return null;
    const {start:x0,end:x1}=xp,{start:y0,end:y1}=yp;
    // Reject page borders, filled rectangles, narrow boxes and grossly offset guides.
    if(x0<1||y0<1||x1>width-2||y1>height-2 ||
       x0>width*.3||width-x1>width*.3||
       y0>height*.3||height-y1>height*.3)return null;
    return {x0,y0,x1,y1,kind:'colored-outline',confidence:'candidate'};
  }
  return Object.freeze({locate});
});
