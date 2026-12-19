/* Conservative preflight for memory-intensive browser exports.
 * Raw RGBA workload is NOT a prediction of PNG or ZIP size.
 * Browser global: CardExportBudget. Node: require('./export-budget.js').
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.CardExportBudget=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MiB=1024*1024;
  function estimate({widthPoints,heightPoints,dpi,faceCount,totalCards,backFaceCount=0,sourceBytes=0}){
    if(![widthPoints,heightPoints,dpi,faceCount,totalCards,backFaceCount,sourceBytes]
      .every(Number.isFinite) || widthPoints<=0 || heightPoints<=0 ||
      !Number.isInteger(dpi)||dpi<72||dpi>600 ||
      !Number.isInteger(faceCount)||faceCount<1 ||
      !Number.isSafeInteger(backFaceCount)||backFaceCount<0 ||
      !Number.isInteger(totalCards)||totalCards<faceCount ||
      sourceBytes<0)throw new RangeError('Invalid export preflight measurements.');
    const cardWidth=Math.round(widthPoints*dpi/72);
    const cardHeight=Math.round(heightPoints*dpi/72);
    const pixels=cardWidth*cardHeight;
    if(pixels<1||pixels>50000000)
      throw new RangeError('A card exceeds the 50-million-pixel renderer limit; lower resolution.');
    const cardRGBA=pixels*4;
    // Estimate a conservative decoded-canvas ceiling: two full cards
    // (render and back), two platform atlases, and a small contact thumbnail.
    // This does NOT account for the PDF renderer, ZIP buffers, browser tabs,
    // operating-system overhead, or PNG encoder allocations.
    const canvasCeiling=cardRGBA*2+2*4096*4096*4+600*850*4;
    const uniqueRaw=(faceCount+backFaceCount)*cardRGBA;
    const expandedRaw=totalCards*cardRGBA;
    const flags=[];
    if(faceCount+backFaceCount>=200)flags.push('many distinct pages');
    if(totalCards>=500)flags.push('many card copies');
    if(uniqueRaw>=512*MiB)flags.push('large distinct-image workload');
    if(expandedRaw>=1024*MiB)flags.push('large expanded-deck workload');
    if(canvasCeiling>=256*MiB)flags.push('high canvas working set');
    if(sourceBytes>=100*MiB)flags.push('large source PDF');
    const high=uniqueRaw>=1024*MiB || expandedRaw>=2048*MiB ||
      canvasCeiling>=384*MiB || sourceBytes>=256*MiB;
    const risk=high?'high':flags.length?'elevated':'normal';
    // Reduce the largest workload below a conservative threshold while
    // preserving card geometry; this recommendation is advisory only.
    const maxCards=Math.max(faceCount+backFaceCount,totalCards);
    const recommended=Math.max(72,Math.min(dpi,Math.floor(dpi*
      Math.sqrt(256*MiB/(Math.max(1,maxCards)*cardRGBA)))));
    return Object.freeze({
      cardWidth,cardHeight,cardRGBA,canvasCeiling,uniqueRaw,expandedRaw,
      risk,flags,recommendedDpi:recommended
    });
  }
  function formatBytes(bytes){
    if(!Number.isFinite(bytes)||bytes<0)throw new RangeError('Invalid byte count.');
    if(bytes>=1024*MiB)return (bytes/(1024*MiB)).toFixed(1)+' GiB';
    if(bytes>=MiB)return (bytes/MiB).toFixed(1)+' MiB';
    if(bytes>=1024)return (bytes/1024).toFixed(1)+' KiB';
    return bytes+' bytes';
  }
  return Object.freeze({estimate,formatBytes});
});
