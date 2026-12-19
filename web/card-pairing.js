/* Shared page-pair model for the browser and Mac WebKit host.
 * Zero-based source PDF page references; unpaired sides are null.
 * Mirrors the native PnPDeck alternating, halves, and repeat-back rules.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.PnPCardPairs=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const modes=Object.freeze(['shared','alternating','halves']);
  function fromPages(pageCount,mode='shared',{sharedBack=false}={}){
    if(!Number.isSafeInteger(pageCount)||pageCount<1||pageCount>10000)
      throw new RangeError('Artwork needs 1 to 10,000 PDF pages.');
    if(!modes.includes(mode))throw new RangeError('Unknown card page order.');
    if(mode==='shared'){
      if(sharedBack&&pageCount<2)
        throw new RangeError('A common back requires at least one front page.');
      return Array.from({length:pageCount-(sharedBack?1:0)},(_,i)=>({
        frontPage:i,backPage:sharedBack?pageCount-1:null,copies:1
      }));
    }
    if(mode==='alternating')
      return Array.from({length:Math.ceil(pageCount/2)},(_,i)=>({
        frontPage:i*2,backPage:i*2+1<pageCount?i*2+1:null,copies:1
      }));
    const fronts=Math.ceil(pageCount/2),backs=pageCount-fronts;
    return Array.from({length:fronts},(_,i)=>({
      frontPage:i,backPage:i<backs?fronts+i:null,copies:1
    }));
  }
  // Source files are imported as one logical deck: all front pages first,
  // followed by a separate back document. One back repeats for every front;
  // otherwise back N belongs to front N, leaving unmatched fronts unbacked.
  function fromSeparate(frontCount,backCount){
    if(!Number.isSafeInteger(frontCount)||frontCount<1||frontCount>10000||
      !Number.isSafeInteger(backCount)||backCount<1||backCount>frontCount||
      frontCount+backCount>10000)
      throw new RangeError('Separate files need 1 to N backs for N fronts (10,000 pages maximum).');
    return Array.from({length:frontCount},(_,i)=>({
      frontPage:i,
      backPage:backCount===1?frontCount:
        i<backCount?frontCount+i:null,
      copies:1
    }));
  }
  function fillMissingBacks(cards){
    if(!Array.isArray(cards))throw new TypeError('Expected card pairs.');
    let previous=null;
    return cards.map(card=>{
      if(!card||typeof card!=='object')throw new TypeError('Invalid card pair.');
      if(card.backPage!==null&&card.backPage!==undefined)previous=card.backPage;
      return {...card,backPage:card.backPage??(card.frontPage!==null?previous:null)};
    });
  }
  function withQuantities(cards,copies,overrides,CardQuantities){
    if(!Array.isArray(cards)||!cards.length||!CardQuantities||
      typeof CardQuantities.parse!=='function')
      throw new TypeError('Expected card pairs and quantity planner.');
    const parsed=CardQuantities.parse(cards.length,copies,overrides||'');
    return cards.map((card,index)=>({...card,copies:parsed.quantities[index]}));
  }
  return Object.freeze({modes,fromPages,fromSeparate,fillMissingBacks,withQuantities});
});
