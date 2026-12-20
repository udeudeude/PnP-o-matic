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
  // One ordered deck shared by print and digital outputs. Edit history stores
  // page references, not images or decoded PDF pages, so Undo stays inexpensive.
  function createEditor(initialCards,sourcePageCount){
    if(!Array.isArray(initialCards)||initialCards.length<1||initialCards.length>10000||
      initialCards.some(card=>!card||typeof card!=='object'||
        !(card.frontPage===null||(Number.isSafeInteger(card.frontPage)&&card.frontPage>=0))||
        !(card.backPage===null||(Number.isSafeInteger(card.backPage)&&card.backPage>=0))))
      throw new TypeError('Expected an ordered deck of valid card pairs.');
    const highestPage=Math.max(-1,...initialCards.flatMap(card=>
      [card.frontPage,card.backPage].filter(page=>page!==null)));
    const pageCount=sourcePageCount===undefined?highestPage+1:sourcePageCount;
    if(!Number.isSafeInteger(pageCount)||pageCount<1||pageCount>10000||
      highestPage>=pageCount)
      throw new RangeError('Artwork page count does not match card references.');
    const original=initialCards.map((card,i)=>({...card,sourceFace:i+1}));
    let current=original.map(card=>({...card})),past=[],future=[];
    const snapshot=()=>current.map(card=>({...card}));
    let clean=JSON.stringify(current);
    function commit(next){
      if(JSON.stringify(next)===JSON.stringify(current))return false;
      past.push(snapshot());
      if(past.length>50)past.shift();
      current=next;
      future=[];
      return true;
    }
    function indexOfCard(index){
      if(!Number.isSafeInteger(index)||index<0||index>=current.length)
        throw new RangeError('Card position is outside this deck.');
    }
    function move(from,to,side='pair'){
      indexOfCard(from);indexOfCard(to);
      if(!['pair','front','back'].includes(side))
        throw new RangeError('Choose paired cards, fronts, or backs.');
      if(from===to)return false;
      const next=snapshot();
      if(side==='pair'){
        next.splice(to,0,next.splice(from,1)[0]);
      }else{
        const key=side==='front'?'frontPage':'backPage';
        const values=next.map(card=>card[key]);
        values.splice(to,0,values.splice(from,1)[0]);
        values.forEach((value,i)=>{next[i][key]=value;});
        if(side==='front'){
          const ids=current.map(card=>card.sourceFace);
          ids.splice(to,0,ids.splice(from,1)[0]);
          ids.forEach((id,i)=>{next[i].sourceFace=id;});
        }
      }
      return commit(next);
    }
    function remove(index){
      indexOfCard(index);
      if(current.length===1)throw new RangeError('Keep at least one card in the deck.');
      const next=snapshot();next.splice(index,1);
      return commit(next);
    }
    // Replace one slot's artwork without changing its quantity/identity.
    // Page references address the imported source PDF, not the card position.
    function replace(index,side,page){
      indexOfCard(index);
      if(side!=='front'&&side!=='back')
        throw new RangeError('Choose a front or back to replace.');
      if(page!==null&&
        (!Number.isSafeInteger(page)||page<0||page>=pageCount))
        throw new RangeError('Source page is outside the imported artwork.');
      const next=snapshot();
      next[index][side+'Page']=page;
      return commit(next);
    }
    // Copy one or both sides of another slot. Keep destination identity and
    // quantity override; copied artwork may legitimately appear many times.
    function copy(from,to,side='pair'){
      indexOfCard(from);indexOfCard(to);
      if(!['pair','front','back'].includes(side))
        throw new RangeError('Choose paired cards, fronts, or backs.');
      const next=snapshot(),source=current[from];
      if(side==='pair'||side==='front')next[to].frontPage=source.frontPage;
      if(side==='pair'||side==='back')next[to].backPage=source.backPage;
      return commit(next);
    }
    // Native-style copy-fill: carry one source side through a contiguous range
    // in either direction. Occupied slots and card identities are never replaced.
    // Commit once so Undo and project saving treat the whole fill as one edit.
    function copyFill(from,through,side='back'){
      indexOfCard(from);indexOfCard(through);
      if(side!=='front'&&side!=='back')
        throw new RangeError('Choose fronts or backs to fill.');
      const key=side+'Page',value=current[from][key];
      if(value===null)
        throw new RangeError('The selected source card has no '+side+' artwork.');
      if(from===through)return false;
      const next=snapshot(),step=from<through?1:-1;
      for(let index=from+step;step>0?index<=through:index>=through;index+=step){
        if(next[index][key]===null)next[index][key]=value;
      }
      return commit(next);
    }
    // Cycle imported backs into unassigned card positions. Do not overwrite
    // assigned artwork or create a back for a completely blank-front slot.
    // Store the result as one undoable canonical deck edit.
    function repeatBackSequence(startPage,count){
      if(!Number.isSafeInteger(startPage)||startPage<0||
        !Number.isSafeInteger(count)||count<2||startPage+count>pageCount)
        throw new RangeError('Repeat backs requires two or more valid separate back pages.');
      const next=snapshot();
      for(let i=0;i<next.length;i++){
        if(next[i].frontPage!==null&&next[i].backPage===null)
          next[i].backPage=startPage+(i%count);
      }
      return commit(next);
    }
    function restore(savedCards){
      if(!Array.isArray(savedCards)||savedCards.length<1||
        savedCards.length>original.length)
        throw new RangeError('Saved deck must contain 1 to N original cards.');
      const seen=new Set();
      const next=savedCards.map(card=>{
        if(!card||!Number.isSafeInteger(card.sourceFace)||
          card.sourceFace<1||card.sourceFace>original.length||
          seen.has(card.sourceFace))
          throw new RangeError('Invalid or duplicate saved card identity.');
        seen.add(card.sourceFace);
        const base=original[card.sourceFace-1];
        if(!(card.frontPage===null||(Number.isSafeInteger(card.frontPage)&&
          card.frontPage>=0&&card.frontPage<pageCount))||
          !(card.backPage===null||(Number.isSafeInteger(card.backPage)&&
            card.backPage>=0&&card.backPage<pageCount)))
          throw new RangeError('Saved card refers to artwork outside the imported source.');
        return {...base,frontPage:card.frontPage,backPage:card.backPage};
      });
      return commit(next);
    }
    // Match the native editor: fill only empty backs after an earlier back;
    // preserve leading blanks, each explicit back, and a single Undo step.
    function fillMissingBacksFromPrevious(){
      return commit(fillMissingBacks(snapshot()));
    }
    // Opening a project is not an edit. Keep its restored state as the new
    // clean checkpoint so Undo never exposes synthetic validation placeholders.
    function markClean(){
      past=[];future=[];
      clean=JSON.stringify(current);
    }
    function undo(){
      if(!past.length)return false;
      future.push(snapshot());current=past.pop();return true;
    }
    function redo(){
      if(!future.length)return false;
      past.push(snapshot());current=future.pop();return true;
    }
    return Object.freeze({
      cards:snapshot,move,remove,replace,copy,copyFill,repeatBackSequence,fillMissingBacksFromPrevious,undo,redo,restore,markClean,
      originalCount:()=>original.length,
      canUndo:()=>past.length>0,canRedo:()=>future.length>0,
      isDirty:()=>JSON.stringify(current)!==clean
    });
  }
  return Object.freeze({modes,fromPages,fromSeparate,fillMissingBacks,withQuantities,createEditor});
});
