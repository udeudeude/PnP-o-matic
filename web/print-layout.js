/* Portable print imposition geometry, ported from the native Swift
 * Sources/PnPCore/{Imposition,SheetLayout}.swift.
 * All dimensions and segment coordinates are PDF points (72 per inch),
 * origin bottom-left. This module draws nothing and has no browser dependency.
 * Browser global: PnPPrintLayout. Node: require('./print-layout.js').
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.PnPPrintLayout=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MM=72/25.4;
  const PAPERS=Object.freeze({
    letter:Object.freeze({width:612,height:792}),
    a4:Object.freeze({width:595.2756,height:841.8898})
  });
  const CARDS=Object.freeze({
    poker:Object.freeze({width:180,height:252}),
    bridge:Object.freeze({width:162,height:252}),
    euro:Object.freeze({width:59*MM,height:92*MM}),
    tarot:Object.freeze({width:198,height:342}),
    square:Object.freeze({width:180,height:180})
  });
  function paperSize(paper='letter',orientation='portrait'){
    if(!Object.prototype.hasOwnProperty.call(PAPERS,paper))
      throw new RangeError('Paper must be letter or a4.');
    if(!['portrait','landscape'].includes(orientation))
      throw new RangeError('Orientation must be portrait or landscape.');
    const size=PAPERS[paper];
    return orientation==='portrait'?{...size}:{width:size.height,height:size.width};
  }
  function mirrorSlot(slot,flip='longEdge',orientation='portrait'){
    if(!Number.isInteger(slot)||slot<0||slot>8)
      throw new RangeError('Slot must be an integer from 0 through 8.');
    if(!['longEdge','shortEdge'].includes(flip))
      throw new RangeError('Flip must be longEdge or shortEdge.');
    if(!['portrait','landscape'].includes(orientation))
      throw new RangeError('Orientation must be portrait or landscape.');
    const row=Math.floor(slot/3),column=slot%3;
    const mirrorColumns=(flip==='longEdge')===(orientation==='portrait');
    return mirrorColumns?row*3+(2-column):(2-row)*3+column;
  }
  function layout({cardWidth,cardHeight,paper='letter',orientation='portrait',
    bleed=0,cutStyle='edgeMarks'}){
    if(![cardWidth,cardHeight].every(x=>Number.isFinite(x)&&x>0))
      throw new RangeError('Card size must have positive, finite dimensions.');
    if(!Number.isFinite(bleed)||bleed<0)
      throw new RangeError('Bleed must be a nonnegative number of PDF points.');
    if(!['edgeMarks','fullLines'].includes(cutStyle))
      throw new RangeError('Unknown cut style.');
    const sheet=paperSize(paper,orientation);
    const requestedWidth=3*cardWidth+6*bleed;
    const requestedHeight=3*cardHeight+6*bleed;
    const exactFit=requestedWidth<=sheet.width&&requestedHeight<=sheet.height;
    // In native Swift, 18-point outer margins apply only when scaling down.
    const usableWidth=exactFit?sheet.width:Math.max(0,sheet.width-36);
    const usableHeight=exactFit?sheet.height:Math.max(0,sheet.height-36);
    const scale=Math.min(1,usableWidth/requestedWidth,usableHeight/requestedHeight);
    if(!(scale>0))throw new RangeError('Card size does not fit the selected sheet.');
    const w=cardWidth*scale,h=cardHeight*scale,b=bleed*scale;
    const gridWidth=requestedWidth*scale,gridHeight=requestedHeight*scale;
    const x=(sheet.width-gridWidth)/2,y=(sheet.height-gridHeight)/2;
    const frames=Array.from({length:9},(_,slot)=>{
      const col=slot%3,row=Math.floor(slot/3);
      return {x:x+b+col*(w+2*b),y:y+b+(2-row)*(h+2*b),width:w,height:h};
    });
    const segment=(x1,y1,x2,y2)=>({x1,y1,x2,y2});
    let cuts=[];
    if(b>0){
      if(cutStyle==='edgeMarks'){
        const gap=Math.min(1.5,b*0.5);
        for(const f of frames){
          for(const sx of [f.x,f.x+f.width]){
            cuts.push(segment(sx,f.y-b,sx,f.y-gap));
            cuts.push(segment(sx,f.y+f.height+gap,sx,f.y+f.height+b));
          }
          for(const sy of [f.y,f.y+f.height]){
            cuts.push(segment(f.x-b,sy,f.x-gap,sy));
            cuts.push(segment(f.x+f.width+gap,sy,f.x+f.width+b,sy));
          }
        }
      }else{
        const xs=[...new Set(frames.flatMap(f=>[f.x,f.x+f.width]))].sort((a,b)=>a-b);
        const ys=[...new Set(frames.flatMap(f=>[f.y,f.y+f.height]))].sort((a,b)=>a-b);
        cuts=xs.map(sx=>segment(sx,0,sx,sheet.height))
          .concat(ys.map(sy=>segment(0,sy,sheet.width,sy)));
      }
    }else{
      const xs=Array.from({length:4},(_,i)=>x+i*w);
      const ys=Array.from({length:4},(_,i)=>y+i*h);
      if(cutStyle==='fullLines'){
        cuts=xs.map(sx=>segment(sx,0,sx,sheet.height))
          .concat(ys.map(sy=>segment(0,sy,sheet.width,sy)));
      }else{
        const gap=1.5;
        for(const sx of xs){
          const bottom=Math.max(0,y-gap),top=Math.min(sheet.height,y+gridHeight+gap);
          if(bottom>0)cuts.push(segment(sx,0,sx,bottom));
          if(top<sheet.height)cuts.push(segment(sx,top,sx,sheet.height));
        }
        for(const sy of ys){
          const left=Math.max(0,x-gap),right=Math.min(sheet.width,x+gridWidth+gap);
          if(left>0)cuts.push(segment(0,sy,left,sy));
          if(right<sheet.width)cuts.push(segment(right,sy,sheet.width,sy));
        }
      }
    }
    return {sheet,width:sheet.width,height:sheet.height,orientation,paper,
      cardSize:{width:w,height:h},requestedCardSize:{width:cardWidth,height:cardHeight},
      bleed:b,scale,gridRect:{x,y,width:gridWidth,height:gridHeight},
      frames,cutSegments:cuts,cutStyle};
  }
  function pagePlan(cardCount,{fronts=true,backs=false,flip='longEdge',orientation='portrait'}={}){
    if(!Number.isSafeInteger(cardCount)||cardCount<1||cardCount>100000)
      throw new RangeError('Card count must be between 1 and 100,000.');
    if(!fronts&&!backs)throw new RangeError('At least one side must be selected.');
    // Validate flip/orientation even for front-only plans.
    mirrorSlot(0,flip,orientation);
    const pages=[];
    for(let first=0;first<cardCount;first+=9){
      for(const side of ['front','back']){
        if(side==='front'&&!fronts||side==='back'&&!backs)continue;
        const placements=[];
        for(let slot=0;slot<9&&first+slot<cardCount;slot++){
          placements.push({cardIndex:first+slot,logicalSlot:slot,
            physicalSlot:side==='back'?mirrorSlot(slot,flip,orientation):slot});
        }
        pages.push({side,sheetIndex:Math.floor(first/9),placements});
      }
    }
    return pages;
  }
  return Object.freeze({MM,PAPERS,CARDS,paperSize,mirrorSlot,layout,pagePlan});
});
