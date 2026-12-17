/* Per-face deck quantities. 1-based face indices, no card image replication in memory.
 * Both the web app and Node tests use this parser.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.CardQuantities=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function parse(faceCount,defaultCopies,overrides){
    if(!Number.isSafeInteger(faceCount)||faceCount<1||faceCount>100000)
      throw new RangeError('Face count must be between 1 and 100,000.');
    if(!Number.isSafeInteger(defaultCopies)||defaultCopies<1||defaultCopies>99)
      throw new RangeError('Default copies must be between 1 and 99.');
    if(typeof overrides!=='string'||overrides.length>20000)
      throw new TypeError('Quantity overrides must be a short text field.');
    const quantities=new Array(faceCount).fill(defaultCopies),seen=new Set();
    const tokens=overrides.trim().split(/[\s,;]+/).filter(Boolean);
    for(const token of tokens){
      const match=/^([1-9]\d*):([1-9]\d*)$/.exec(token);
      if(!match)throw new Error('Invalid quantity "'+token+'". Use face:copies, such as 1:3, 5:2.');
      const face=Number(match[1]),qty=Number(match[2]);
      if(!Number.isSafeInteger(face)||face>faceCount)
        throw new RangeError('Card face '+match[1]+' is outside this '+faceCount+'-face deck.');
      if(!Number.isSafeInteger(qty)||qty<1||qty>99)
        throw new RangeError('Face '+face+' must have 1 to 99 copies.');
      if(seen.has(face))throw new Error('Quantity for face '+face+' was specified more than once.');
      seen.add(face);quantities[face-1]=qty;
    }
    const total=quantities.reduce((a,b)=>a+b,0);
    if(total>100000)throw new RangeError('A deck may contain at most 100,000 card instances.');
    return {quantities,total,overrides:seen.size};
  }
  return Object.freeze({parse});
});
