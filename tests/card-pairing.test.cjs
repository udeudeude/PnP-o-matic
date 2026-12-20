'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const P=require('../web/card-pairing.js'),Q=require('../web/card-quantities.js');
test('single-sided and shared last page preserve browser semantics',()=>{
  assert.deepEqual(P.fromPages(3,'shared',{sharedBack:true}),[
    {frontPage:0,backPage:2,copies:1},{frontPage:1,backPage:2,copies:1}]);
  assert.deepEqual(P.fromPages(2,'shared'),[
    {frontPage:0,backPage:null,copies:1},{frontPage:1,backPage:null,copies:1}]);
});
test('alternating pairs match Mac even and odd page counts',()=>{
  assert.deepEqual(P.fromPages(5,'alternating'),[
    {frontPage:0,backPage:1,copies:1},{frontPage:2,backPage:3,copies:1},
    {frontPage:4,backPage:null,copies:1}]);
  assert.deepEqual(P.fromPages(1,'alternating'),[{frontPage:0,backPage:null,copies:1}]);
});
test('halves pair first ceil(n/2) fronts with remaining backs',()=>{
  assert.deepEqual(P.fromPages(5,'halves'),[
    {frontPage:0,backPage:3,copies:1},{frontPage:1,backPage:4,copies:1},
    {frontPage:2,backPage:null,copies:1}]);
  assert.deepEqual(P.fromPages(4,'halves'),[
    {frontPage:0,backPage:2,copies:1},{frontPage:1,backPage:3,copies:1}]);
});
test('fill missing backs copies preceding, not future or imaginary backs',()=>{
  const cards=[{frontPage:0,backPage:null,copies:1},{frontPage:1,backPage:4,copies:1},
    {frontPage:2,backPage:null,copies:1},{frontPage:null,backPage:null,copies:1}];
  assert.deepEqual(P.fillMissingBacks(cards).map(c=>c.backPage),[null,4,4,null]);
  assert.equal(cards[2].backPage,null);
});
test('quantity overrides address card pairs instead of PDF page numbers',()=>{
  assert.deepEqual(P.withQuantities(P.fromPages(5,'halves'),2,'1:3,3:1',Q)
    .map(c=>[c.frontPage,c.backPage,c.copies]),[[0,3,3],[1,4,2],[2,null,1]]);
});
test('invalid count, page order, and single-page back are rejected',()=>{
  for(const n of [0,10001,1.2])assert.throws(()=>P.fromPages(n));
  assert.throws(()=>P.fromPages(2,'wrong'));
  assert.throws(()=>P.fromPages(1,'shared',{sharedBack:true}),/common back/);
  assert.throws(()=>P.withQuantities([],1,'',Q));
});

test('separate PDFs pair by page and repeat exactly one back',()=>{
  assert.deepEqual(P.fromSeparate(3,1),[
    {frontPage:0,backPage:3,copies:1},
    {frontPage:1,backPage:3,copies:1},
    {frontPage:2,backPage:3,copies:1}]);
  assert.deepEqual(P.fromSeparate(3,2),[
    {frontPage:0,backPage:3,copies:1},
    {frontPage:1,backPage:4,copies:1},
    {frontPage:2,backPage:null,copies:1}]);
  assert.deepEqual(P.fromSeparate(2,2).map(c=>c.backPage),[2,3]);
  for(const [f,b] of [[0,1],[1,0],[2,3],[1.5,1],[10000,1]]){
    assert.throws(()=>P.fromSeparate(f,b),/Separate files/);
  }
});

test('repeat separate back pages over empty slots without overwriting assigned backs',()=>{
  const original=P.fromSeparate(6,2),editor=P.createEditor(original,8);
  assert.deepEqual(original.map(c=>c.backPage),[6,7,null,null,null,null]);
  assert.equal(editor.repeatBackSequence(6,2),true);
  assert.deepEqual(editor.cards().map(c=>c.backPage),[6,7,6,7,6,7]);
  assert.equal(editor.repeatBackSequence(6,2),false,'Repeating a complete sequence is a no-op');
  assert.equal(editor.undo(),true,'One Undo reverses the entire sequence');
  assert.deepEqual(editor.cards().map(c=>c.backPage),[6,7,null,null,null,null]);
  assert.equal(editor.canUndo(),false);
  assert.equal(editor.redo(),true);
  const saved=editor.cards(),reopened=P.createEditor(original,8);
  assert.equal(reopened.restore(saved),true);
  assert.deepEqual(reopened.cards(),saved,'Portable project restoration preserves repeated backs');
  assert.deepEqual(original.map(c=>c.backPage),[6,7,null,null,null,null],
    'Original imported cards remain unchanged');
  assert.throws(()=>editor.repeatBackSequence(7,2),/valid separate back pages/);
  assert.throws(()=>editor.repeatBackSequence(6,1),/two or more/);
  assert.throws(()=>editor.repeatBackSequence(-1,2),/valid separate back pages/);
  const edited=P.createEditor(original,8);
  edited.replace(3,'back',6);
  edited.replace(4,'front',null);
  edited.repeatBackSequence(6,2);
  assert.deepEqual(edited.cards().map(c=>c.backPage),[6,7,6,6,null,7],
    'Existing backs stay assigned, and empty-front slots remain empty');
});

test('ordered editor moves paired fronts and backs together and can undo and redo',()=>{
  const original=P.fromPages(6,'alternating');
  const editor=P.createEditor(original);
  assert.equal(editor.isDirty(),false);
  assert.equal(editor.move(0,2),true);
  assert.deepEqual(editor.cards().map(c=>[c.frontPage,c.backPage]),[[2,3],[4,5],[0,1]]);
  assert.deepEqual(original.map(c=>c.frontPage),[0,2,4],'original card pairs stay immutable');
  assert.equal(editor.canUndo(),true);
  assert.equal(editor.undo(),true);
  assert.deepEqual(editor.cards().map(c=>c.frontPage),[0,2,4]);
  assert.equal(editor.isDirty(),false);
  assert.equal(editor.redo(),true);
  assert.deepEqual(editor.cards().map(c=>c.frontPage),[2,4,0]);
  assert.equal(editor.isDirty(),true);
});

test('unlocked front/back moves retain the other side in its slot',()=>{
  const editor=P.createEditor(P.fromPages(6,'alternating'));
  editor.move(0,2,'front');
  assert.deepEqual(editor.cards().map(c=>[c.frontPage,c.backPage]),
    [[2,1],[4,3],[0,5]]);
  editor.move(2,0,'back');
  assert.deepEqual(editor.cards().map(c=>[c.frontPage,c.backPage]),
    [[2,5],[4,1],[0,3]]);
  editor.undo();
  assert.deepEqual(editor.cards().map(c=>c.backPage),[1,3,5]);
});

test('remove card preserves source references and its edit history',()=>{
  const editor=P.createEditor(P.fromPages(3));
  editor.remove(1);
  assert.deepEqual(editor.cards().map(c=>c.frontPage),[0,2]);
  editor.undo();
  assert.deepEqual(editor.cards().map(c=>c.frontPage),[0,1,2]);
  editor.redo();
  assert.deepEqual(editor.cards().map(c=>c.frontPage),[0,2]);
  editor.remove(0);
  assert.throws(()=>editor.remove(0),/at least one/);
  assert.throws(()=>editor.move(0,3),/outside this deck/);
  assert.throws(()=>editor.move(0,0,'something'),/Choose paired/);
});

test('native-style fill blank backs is undoable, preserves explicit backs, and restores in projects',()=>{
  const original=[
    {frontPage:0,backPage:null,copies:1},
    {frontPage:1,backPage:7,copies:1},
    {frontPage:2,backPage:null,copies:1},
    {frontPage:3,backPage:8,copies:1},
    {frontPage:4,backPage:null,copies:1}
  ];
  const editor=P.createEditor(original);
  assert.equal(editor.fillMissingBacksFromPrevious(),true);
  assert.deepEqual(editor.cards().map(c=>c.backPage),[null,7,7,8,8]);
  assert.equal(editor.fillMissingBacksFromPrevious(),false,'Repeat should be a no-op');
  assert.equal(editor.undo(),true);
  assert.deepEqual(editor.cards().map(c=>c.backPage),[null,7,null,8,null]);
  assert.equal(editor.redo(),true);
  assert.deepEqual(editor.cards().map(c=>c.backPage),[null,7,7,8,8]);
  const reopen=P.createEditor(original);
  assert.equal(reopen.restore(editor.cards()),true);
  assert.deepEqual(reopen.cards(),editor.cards());
  assert.deepEqual(original.map(c=>c.backPage),[null,7,null,8,null]);
  const noBacks=P.createEditor(P.fromPages(2));
  assert.equal(noBacks.fillMissingBacksFromPrevious(),false);
  assert.equal(noBacks.canUndo(),false);
});

test('slot replacement and copy retain destination identity, quantities and undo history',()=>{
  const original=PnPTestOriginal();
  function PnPTestOriginal(){
    return [{frontPage:0,backPage:3,copies:1},
      {frontPage:1,backPage:null,copies:1},
      {frontPage:2,backPage:4,copies:1}];
  }
  const editor=P.createEditor(original,6);
  assert.equal(editor.replace(1,'front',5),true);
  assert.equal(editor.replace(1,'back',4),true);
  assert.equal(editor.replace(1,'back',4),false,'No-op does not add history');
  assert.equal(editor.copy(1,0,'front'),true);
  assert.equal(editor.copy(2,0,'back'),true);
  assert.equal(editor.copy(0,2,'pair'),true);
  assert.deepEqual(editor.cards().map(c=>[c.sourceFace,c.frontPage,c.backPage]),
    [[1,5,4],[2,5,4],[3,5,4]]);
  assert.deepEqual(original.map(c=>[c.frontPage,c.backPage]),[[0,3],[1,null],[2,4]]);
  assert.equal(editor.replace(0,'back',null),true);
  assert.equal(editor.cards()[0].backPage,null);
  editor.undo();
  assert.equal(editor.cards()[0].backPage,4);
  editor.redo();
  assert.equal(editor.cards()[0].backPage,null);
  const reopened=P.createEditor(original,6);
  assert.equal(reopened.restore(editor.cards()),true);
  assert.deepEqual(reopened.cards(),editor.cards());
  assert.equal(reopened.cards()[1].sourceFace,2);
});

test('source page bounds and saved card identity remain validated after slot editing',()=>{
  const initial=P.fromPages(4,'alternating');
  const editor=P.createEditor(initial,4);
  assert.equal(editor.move(0,1,'front'),true);
  const saved=editor.cards();
  const reopened=P.createEditor(initial,4);
  assert.equal(reopened.restore(saved),true,'Front-only move must remain saveable');
  assert.deepEqual(reopened.cards(),saved);
  assert.equal(editor.replace(0,'front',null),true,'Clearing a front creates a real blank slot');
  assert.throws(()=>editor.replace(0,'front',4),/outside the imported artwork/);
  assert.throws(()=>editor.replace(0,'back',-1),/outside the imported artwork/);
  assert.throws(()=>editor.replace(0,'left',1),/Choose a front or back/);
  assert.throws(()=>editor.copy(0,99,'pair'),/outside this deck/);
  assert.throws(()=>editor.copy(0,1,'invalid'),/Choose paired/);
  assert.throws(()=>P.createEditor(initial,3),/page count/);
  const badFront=saved.map(c=>({...c}));badFront[0].frontPage=100;
  assert.throws(()=>reopened.restore(badFront),/outside the imported source/);
  const badBack=saved.map(c=>({...c}));badBack[0].backPage=100;
  assert.throws(()=>reopened.restore(badBack),/outside the imported source/);
  assert.deepEqual(reopened.cards(),saved,'Rejected edits leave current deck unchanged');
});


test('blank-front and back-only slots can be edited, moved and restored without artwork invention',()=>{
  const original=[
    {frontPage:null,backPage:1,copies:1},
    {frontPage:null,backPage:null,copies:1},
    {frontPage:0,backPage:null,copies:1}
  ];
  const editor=P.createEditor(original,2);
  assert.deepEqual(editor.cards().map(c=>c.frontPage),[null,null,0]);
  assert.equal(editor.copyFill(2,0,'front'),true);
  assert.deepEqual(editor.cards().map(c=>c.frontPage),[0,0,0]);
  assert.equal(editor.undo(),true);
  assert.deepEqual(editor.cards().map(c=>c.frontPage),[null,null,0]);
  assert.equal(editor.move(0,2,'pair'),true);
  const saved=editor.cards();
  const restored=P.createEditor(original,2);
  restored.restore(saved);
  assert.deepEqual(restored.cards(),saved);
  assert.equal(restored.replace(1,'front',null),true);
  assert.equal(restored.replace(0,'back',null),false);
  assert.throws(()=>restored.replace(0,'front',2),/outside the imported artwork/);
  assert.equal(P.createEditor([{frontPage:null,backPage:null,copies:1}],2).cards()[0].frontPage,null);
});

test('native-style range fill copies only into blank backs and is one Undo step',()=>{
  const initial=[
    {frontPage:0,backPage:5,copies:1},
    {frontPage:1,backPage:null,copies:2},
    {frontPage:2,backPage:6,copies:1},
    {frontPage:3,backPage:null,copies:3},
    {frontPage:4,backPage:null,copies:1}
  ];
  const editor=P.createEditor(initial,7);
  assert.equal(editor.copyFill(0,4,'back'),true);
  assert.deepEqual(editor.cards().map(c=>c.backPage),[5,5,6,5,5],
    'Filled gaps must keep their existing explicit backs');
  assert.deepEqual(editor.cards().map(c=>c.sourceFace),[1,2,3,4,5]);
  assert.deepEqual(editor.cards().map(c=>c.copies),[1,2,1,3,1]);
  assert.equal(editor.copyFill(0,4,'back'),false,'Repeating a fill is a no-op');
  assert.equal(editor.undo(),true,'Entire range fill is undone at once');
  assert.deepEqual(editor.cards().map(c=>c.backPage),[5,null,6,null,null]);
  assert.equal(editor.canUndo(),false);
  assert.equal(editor.redo(),true);
  assert.deepEqual(editor.cards().map(c=>c.backPage),[5,5,6,5,5]);
  const restore=P.createEditor(initial,7);
  assert.equal(restore.restore(editor.cards()),true);
  assert.deepEqual(restore.cards(),editor.cards(),'Edited backs persist in projects');

  editor.undo();
  assert.equal(editor.copyFill(2,0,'back'),true,'Reverse ranges must work');
  assert.deepEqual(editor.cards().map(c=>c.backPage),[5,6,6,null,null]);
  assert.equal(editor.undo(),true);
  assert.deepEqual(editor.cards().map(c=>c.backPage),[5,null,6,null,null]);
  assert.throws(()=>editor.copyFill(1,4,'back'),/has no back artwork/);
  assert.throws(()=>editor.copyFill(0,5,'back'),/outside this deck/);
  assert.throws(()=>editor.copyFill(0,2,'pair'),/Choose fronts or backs/);
  assert.equal(editor.copyFill(0,4,'front'),false,'Occupied fronts are protected');
  assert.equal(editor.canRedo(),true,'No-op must preserve redo history');
});

test('restored project becomes a clean Undo checkpoint without exposing synthetic slots',()=>{
  const placeholders=Array.from({length:4},()=>({frontPage:0,backPage:null,copies:1}));
  const editor=P.createEditor(placeholders,3);
  const saved=[
    {sourceFace:1,frontPage:0,backPage:1},
    {sourceFace:2,frontPage:2,backPage:1},
    {sourceFace:3,frontPage:0,backPage:1},
    {sourceFace:4,frontPage:2,backPage:null}
  ];
  assert.equal(editor.restore(saved),true);
  assert.equal(editor.canUndo(),true);
  editor.markClean();
  assert.equal(editor.isDirty(),false);
  assert.equal(editor.canUndo(),false);
  assert.equal(editor.undo(),false);
  assert.deepEqual(editor.cards().map(c=>[c.frontPage,c.backPage]),
    [[0,1],[2,1],[0,1],[2,null]]);
  editor.move(0,2);
  assert.equal(editor.isDirty(),true);
  assert.equal(editor.undo(),true);
  assert.equal(editor.isDirty(),false);
});
