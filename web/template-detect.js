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
  // Estimate a circular corner radius from colored pixels in all four corners.
  // For a point (dx,dy) on a circle tangent to both outer edges,
  // radius = dx + dy + sqrt(2*dx*dy). Require concordant arc samples
  // in every corner. A square or a broken guide does not yield a radius.
  function estimateCornerRadius(pixels,width,height,box){
    const {x0,x1,y0,y1}=box;
    const left=Math.round(x0),right=Math.round(x1),
      top=Math.round(y0),bottom=Math.round(y1);
    const maxProbe=Math.round(Math.min((right-left)*.28,(bottom-top)*.28));
    function colored(x,y){
      if(x<0||y<0||x>=width||y>=height)return false;
      const i=(y*width+x)*4;
      return colorMatches(pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]);
    }
    const cornerRadii=[];
    for(const vEdge of [top,bottom])for(const hEdge of [left,right]){
      const signY=vEdge===top?1:-1,signX=hEdge===left?1:-1;
      const middle=Math.round((left+right)/2),samples=[];
      for(let d=2;d<maxProbe;d++){
        const y=vEdge+signY*d;
        let x=null;
        for(let xx=hEdge;hEdge===left?xx<=middle:xx>=middle;xx+=signX)
          if(colored(xx,y)){x=xx;break;}
        if(x===null)continue;
        const dx=Math.abs(x-hEdge),dy=Math.abs(y-vEdge);
        if(dx<=1){if(samples.length>=3)break;continue;}
        if(dx>maxProbe*1.7)continue;
        const r=dx+dy+Math.sqrt(2*dx*dy);
        if(Number.isFinite(r))samples.push(r);
      }
      if(samples.length<3)return null;
      samples.sort((a,b)=>a-b);
      const radius=samples[Math.floor(samples.length/2)];
      if(radius<4||radius>.28*Math.min(right-left,bottom-top))return null;
      cornerRadii.push(radius);
    }
    cornerRadii.sort((a,b)=>a-b);
    const median=(cornerRadii[1]+cornerRadii[2])/2;
    if(cornerRadii.some(r=>Math.abs(r-median)>Math.max(3,median*.2)))return null;
    return median;
  }
  // Projected row/column totals alone can mistake four unrelated red
  // decorations for a cutting rectangle. Require each of the four proposed
  // sides to contain a mostly continuous, geometrically aligned guide.
  // Ignore only genuine circular corner arcs and a few pixels of endpoint
  // noise; ordinary separated bars must never calibrate artwork.
  function coherentOutline(pixels,width,height,box,radiusPixels){
    const left=Math.round(box.x0),right=Math.round(box.x1);
    const top=Math.round(box.y0),bottom=Math.round(box.y1);
    const radius=radiusPixels===null?0:Math.ceil(radiusPixels);
    function colored(x,y){
      if(x<0||y<0||x>=width||y>=height)return false;
      const i=(y*width+x)*4;
      return colorMatches(pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]);
    }
    function support(horizontal,at,from,to){
      const inset=radius+3;
      const start=Math.ceil(from+inset),end=Math.floor(to-inset);
      if(end<start)return 0;
      let hits=0,total=0;
      for(let pos=start;pos<=end;pos++){
        total++;
        for(let offset=-2;offset<=2;offset++){
          if(horizontal?colored(pos,at+offset):colored(at+offset,pos)){
            hits++;break;
          }
        }
      }
      return hits/total;
    }
    return support(true,top,left,right)>=.7 &&
      support(true,bottom,left,right)>=.7 &&
      support(false,left,top,bottom)>=.7 &&
      support(false,right,top,bottom)>=.7;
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
    const radiusPixels=estimateCornerRadius(pixels,width,height,{x0,y0,x1,y1});
    if(!coherentOutline(pixels,width,height,{x0,y0,x1,y1},radiusPixels))return null;
    return {x0,y0,x1,y1,radiusPixels,kind:'colored-outline',confidence:'candidate'};
  }
  return Object.freeze({locate});
});
