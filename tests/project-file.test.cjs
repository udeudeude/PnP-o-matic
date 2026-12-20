'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const JSZip=require('jszip');
const Pair=require('../web/card-pairing.js');
const Project=require('../web/project-file.js');

function settings(overrides={}){
  const values={
    profile:'manual',left:'3',right:'3',top:'3',bottom:'3',radius:'3',
    dpi:'300',print_paper:'letter',print_orientation:'portrait',
    print_flip:'longEdge',print_cut:'edgeMarks',print_sides:'both',print_size:'poker',
    print_width:'63.5',print_height:'88.9',print_pairing:'shared',
    print_bleed:'none',print_fit:'fit',print_box:'automatic',
    print_back_x:'0',print_back_y:'0',deck_side:'pair',
    back:'none',copies:'1',overrides:'1:3',make_print:true,make_digital:true,
    target_core:true,target_tabletop_simulator:true,target_tabletop_playground:true,
    target_tabletopia:true,target_playingcards_io:true,target_screentop:true,
    target_board_game_arena:true,target_virtualtabletop_io:true
  };
  return {...values,...overrides};
}
function archiveFile(binary){
  const file=Buffer.from(binary);
  file.size=file.byteLength;
  return file;
}
const artwork=Buffer.from('%PDF-1.7\nA dummy test document, not rendered.\n');
async function save(source,cards,opts={}){
  return Project.save({artwork,source,cards,settings:settings(opts.settings),
    template:opts.template??null,JSZip,CardPairs:Pair,outputType:'uint8array'});
}
test('editable project roundtrip retains reordered card identities and quantities',async()=>{
  const initial=Pair.fromPages(3);
  const editor=Pair.createEditor(initial);
  editor.move(0,2);
  editor.remove(1);
  const bytes=await save({pageCount:3,frontCount:0,backCount:0},editor.cards());
  const zip=await JSZip.loadAsync(bytes);
  assert.ok(zip.file('artwork.pdf'));
  assert.ok(zip.file('project.json'));
  assert.equal(Object.keys(zip.files).length,2);
  const result=await Project.open(archiveFile(bytes),{JSZip,CardPairs:Pair});
  assert.deepEqual(result.cards.map(c=>c.sourceFace),[2,1]);
  assert.deepEqual(result.cards.map(c=>c.frontPage),[1,0]);
  assert.equal(result.settings.overrides,'1:3');
  assert.equal(result.settings.print_flip,'longEdge');
  assert.equal(result.settings.print_bleed,'none');
  assert.equal(result.settings.print_fit,'fit');
  assert.equal(result.settings.deck_side,'pair');
  assert.equal(Buffer.compare(Buffer.from(result.artwork),artwork),0);
  const restored=Pair.createEditor(initial);
  restored.restore(result.cards);
  assert.deepEqual(restored.cards(),editor.cards());
  restored.undo();
  assert.deepEqual(restored.cards().map(c=>c.frontPage),[0,1,2]);
});
test('alternating, halves and separate print decks survive editing and reopen',async()=>{
  const modes=[
    {mode:'alternating',front:0,back:0,total:5},
    {mode:'halves',front:0,back:0,total:5},
    {mode:'separate',front:3,back:2,total:5}
  ];
  for(const item of modes){
    const original=item.mode==='separate'?
      Pair.fromSeparate(item.front,item.back):Pair.fromPages(item.total,item.mode);
    const editor=Pair.createEditor(original);
    editor.move(0,1,'back');
    const raw=await save({pageCount:item.total,frontCount:item.front,backCount:item.back},
      editor.cards(),{settings:{print_pairing:item.mode,make_digital:false}});
    const opened=await Project.open(archiveFile(raw),{JSZip,CardPairs:Pair});
    assert.deepEqual(opened.cards,editor.cards());
    assert.equal(opened.source.backCount,item.back);
  }
});
test('reopen embeds a manufacturer template, including binary artwork',async()=>{
  const template={name:'die-line.png',type:'image/png',bytes:new Uint8Array([137,80,78,71])};
  const binary=await save({pageCount:3,frontCount:0,backCount:0},
    Pair.createEditor(Pair.fromPages(3)).cards(),{template});
  const opened=await Project.open(archiveFile(binary),{JSZip,CardPairs:Pair});
  assert.equal(opened.template.name,template.name);
  assert.equal(opened.template.type,template.type);
  assert.deepEqual([...opened.template.bytes],[137,80,78,71]);
});
test('project rejects bogus format, malformed archives and out-of-range references',async()=>{
  const cards=Pair.createEditor(Pair.fromPages(3)).cards();
  const source={pageCount:3,frontCount:0,backCount:0};
  const raw=await save(source,cards);
  const broken=await JSZip.loadAsync(raw);
  const manifest=JSON.parse(await broken.file('project.json').async('string'));
  manifest.cards[0].frontPage=999;
  broken.file('project.json',JSON.stringify(manifest));
  const tampered=await broken.generateAsync({type:'uint8array'});
  await assert.rejects(()=>Project.open(archiveFile(tampered),
    {JSZip,CardPairs:Pair}),/outside the imported source/);
  assert.throws(()=>Pair.createEditor(Pair.fromPages(3)).restore([...cards,cards[0]]),
    /original cards/);
  assert.throws(()=>Pair.createEditor(Pair.fromPages(3)).restore([cards[0],cards[0]]),
    /duplicate/);
  await assert.rejects(()=>Project.open({size:0},{JSZip,CardPairs:Pair}),/empty or too large/);
  await assert.rejects(()=>Project.save({
    artwork,source,cards,settings:{...settings(),print_size:'invalid'},
    JSZip,CardPairs:Pair,outputType:'uint8array'
  }),/Invalid project setting/);
  assert.equal(Project.settingIds.length,Object.keys(settings()).length);
});

test('portable project preserves card-move preference and migrates earlier projects',async()=>{
  const source={pageCount:2,frontCount:0,backCount:0};
  const cards=Pair.createEditor(Pair.fromPages(2)).cards();
  for(const side of ['front','back']){
    const raw=await save(source,cards,{settings:{deck_side:side}});
    const opened=await Project.open(archiveFile(raw),{JSZip,CardPairs:Pair});
    assert.equal(opened.settings.deck_side,side);
  }
  const raw=await save(source,cards);
  const zip=await JSZip.loadAsync(raw);
  const meta=JSON.parse(await zip.file('project.json').async('string'));
  delete meta.settings.deck_side;
  zip.file('project.json',JSON.stringify(meta));
  const old=await Project.open(archiveFile(await zip.generateAsync({type:'uint8array'})),
    {JSZip,CardPairs:Pair});
  assert.equal(old.settings.deck_side,'pair');
  meta.settings.deck_side='invalid';
  zip.file('project.json',JSON.stringify(meta));
  const corrupted=await zip.generateAsync({type:'uint8array'});
  await assert.rejects(()=>Project.open(archiveFile(corrupted),
    {JSZip,CardPairs:Pair}),/Invalid project setting: deck_side/);
});

test('portable project preserves independent front moves and arbitrary front/back slot edits',async()=>{
  const initial=Pair.fromPages(4,'alternating');
  const editor=Pair.createEditor(initial,4);
  editor.move(0,1,'front');
  editor.replace(0,'back',2);
  editor.copy(0,1,'back');
  const source={pageCount:4,frontCount:0,backCount:0};
  const raw=await save(source,editor.cards(),{settings:{print_pairing:'alternating'}});
  const opened=await Project.open(archiveFile(raw),{JSZip,CardPairs:Pair});
  const restored=Pair.createEditor(initial,4);
  restored.restore(opened.cards);
  assert.deepEqual(restored.cards(),editor.cards());
  assert.deepEqual(restored.cards().map(c=>[c.sourceFace,c.frontPage,c.backPage]),
    [[2,2,2],[1,0,2]]);
  const zip=await JSZip.loadAsync(raw);
  const meta=JSON.parse(await zip.file('project.json').async('string'));
  meta.cards[0].backPage=meta.source.pageCount;
  zip.file('project.json',JSON.stringify(meta));
  const broken=await zip.generateAsync({type:'uint8array'});
  await assert.rejects(()=>Project.open(archiveFile(broken),
    {JSZip,CardPairs:Pair}),/outside the imported source/);
});

test('portable project round-trips native blank fronts, back-only and empty positions',async()=>{
  const initial=[
    {frontPage:null,backPage:1,copies:1},
    {frontPage:null,backPage:null,copies:1},
    {frontPage:0,backPage:null,copies:1}
  ];
  const editor=Pair.createEditor(initial,2);
  assert.equal(editor.replace(1,'front',0),true);
  assert.equal(editor.undo(),true);
  const cards=editor.cards();
  const source={pageCount:2,frontCount:0,backCount:0,originalCardCount:3};
  const data=await save(source,cards,{settings:{make_print:true,make_digital:false}});
  const reopened=await Project.open(archiveFile(data),{JSZip,CardPairs:Pair});
  assert.deepEqual(reopened.cards,cards);
  const restored=Pair.createEditor(Array.from({length:3},()=>({
    frontPage:0,backPage:null,copies:1
  })),2);
  restored.restore(reopened.cards);
  assert.deepEqual(restored.cards().map(c=>[c.frontPage,c.backPage]),
    [[null,1],[null,null],[0,null]]);
});

test('portable project preserves more editable native slots than unique artwork pages',async()=>{
  const cards=Pair.createEditor([
    {frontPage:0,backPage:1,copies:1},
    {frontPage:0,backPage:1,copies:1},
    {frontPage:0,backPage:null,copies:1}
  ],2).cards();
  const source={pageCount:2,frontCount:0,backCount:0,originalCardCount:3};
  const bytes=await save(source,cards);
  const restored=await Project.open(archiveFile(bytes),{JSZip,CardPairs:Pair});
  const editor=Pair.createEditor(Array.from({length:3},()=>({
    frontPage:0,backPage:null,copies:1
  })),2);
  editor.restore(restored.cards);
  assert.equal(editor.cards().length,3);
  assert.deepEqual(editor.cards(),cards);
  assert.equal(restored.source.originalCardCount,3);
  await assert.rejects(()=>save({...source,originalCardCount:2},cards),/original cards/);
  await assert.rejects(()=>save({...source,originalCardCount:10001},cards),/Invalid original card count/);
});


test('portable projects remember bleed and print fitting, migrating old archives',async()=>{
  const source={pageCount:2,frontCount:0,backCount:0};
  const cards=Pair.createEditor(Pair.fromPages(2)).cards();
  const raw=await save(source,cards,{settings:{print_bleed:'threeMillimeters',print_fit:'fill'}});
  const restored=await Project.open(archiveFile(raw),{JSZip,CardPairs:Pair});
  assert.equal(restored.settings.print_bleed,'threeMillimeters');
  assert.equal(restored.settings.print_fit,'fill');
  // A genuine old version-1 portable archive has no new setting.
  const zip=await JSZip.loadAsync(raw),meta=JSON.parse(await zip.file('project.json').async('string'));
  delete meta.settings.print_bleed;
  delete meta.settings.print_fit;
  zip.file('project.json',JSON.stringify(meta));
  const old=await zip.generateAsync({type:'uint8array'});
  const reopened=await Project.open(archiveFile(old),{JSZip,CardPairs:Pair});
  assert.equal(reopened.settings.print_bleed,'none');
  assert.equal(reopened.settings.print_fit,'fit');
  meta.settings.print_bleed='invalid';
  zip.file('project.json',JSON.stringify(meta));
  const invalid=await zip.generateAsync({type:'uint8array'});
  await assert.rejects(()=>Project.open(archiveFile(invalid),
    {JSZip,CardPairs:Pair}),/Invalid project setting: print_bleed/);
  meta.settings.print_bleed='none';
  meta.settings.print_fit='stretch';
  zip.file('project.json',JSON.stringify(meta));
  const invalidFit=await zip.generateAsync({type:'uint8array'});
  await assert.rejects(()=>Project.open(archiveFile(invalidFit),
    {JSZip,CardPairs:Pair}),/Invalid project setting: print_fit/);
});

test('portable projects preserve PDF print page box and old archives default safely',async()=>{
  const source={pageCount:2,frontCount:0,backCount:0};
  const cards=Pair.createEditor(Pair.fromPages(2)).cards();
  const raw=await save(source,cards,{settings:{print_box:'trim'}});
  const opened=await Project.open(archiveFile(raw),{JSZip,CardPairs:Pair});
  assert.equal(opened.settings.print_box,'trim');
  const autoSettings=Project.validSettings({...settings(),print_box:'pdfAuto'});
  assert.equal(autoSettings.print_box,'pdfAuto');
  const zip=await JSZip.loadAsync(raw),meta=JSON.parse(await zip.file('project.json').async('string'));
  delete meta.settings.print_box;
  zip.file('project.json',JSON.stringify(meta));
  const previous=await Project.open(archiveFile(await zip.generateAsync({type:'uint8array'})),
    {JSZip,CardPairs:Pair});
  assert.equal(previous.settings.print_box,'automatic');
  meta.settings.print_box='not-a-PDF-box';
  zip.file('project.json',JSON.stringify(meta));
  const invalidBytes=await zip.generateAsync({type:'uint8array'});
  await assert.rejects(()=>Project.open(
    archiveFile(invalidBytes),{JSZip,CardPairs:Pair}),
    /Invalid project setting: print_box/);
});

test('portable projects retain print pass choice and migrate old duplex settings',async()=>{
  const source={pageCount:2,frontCount:0,backCount:0};
  const cards=Pair.createEditor(Pair.fromPages(2)).cards();
  for(const sides of ['front','back','both']){
    const raw=await save(source,cards,{settings:{print_sides:sides}});
    const reopened=await Project.open(archiveFile(raw),{JSZip,CardPairs:Pair});
    assert.equal(reopened.settings.print_sides,sides);
  }
  const raw=await save(source,cards,{settings:{print_sides:'back'}});
  const zip=await JSZip.loadAsync(raw);
  const meta=JSON.parse(await zip.file('project.json').async('string'));
  delete meta.settings.print_sides;
  zip.file('project.json',JSON.stringify(meta));
  const old=await Project.open(archiveFile(await zip.generateAsync({type:'uint8array'})),
    {JSZip,CardPairs:Pair});
  assert.equal(old.settings.print_sides,'both');
  meta.settings.print_sides='neither';
  zip.file('project.json',JSON.stringify(meta));
  const invalid=await zip.generateAsync({type:'uint8array'});
  await assert.rejects(()=>Project.open(
    archiveFile(invalid),{JSZip,CardPairs:Pair}),
    /Invalid project setting: print_sides/);
});

test('registration settings round-trip, old projects default to zero, and out-of-range shifts fail',async()=>{
  const cards=Pair.createEditor(Pair.fromPages(2)).cards();
  const source={pageCount:2,frontCount:0,backCount:0};
  const archive=await save(source,cards,{settings:{print_back_x:'1.2',print_back_y:'-0.8'}});
  const opened=await Project.open(archiveFile(archive),{JSZip,CardPairs:Pair});
  assert.equal(opened.settings.print_back_x,'1.2');
  assert.equal(opened.settings.print_back_y,'-0.8');
  const old=await JSZip.loadAsync(archive);
  const meta=JSON.parse(await old.file('project.json').async('string'));
  delete meta.settings.print_back_x;
  delete meta.settings.print_back_y;
  old.file('project.json',JSON.stringify(meta));
  const restored=await Project.open(archiveFile(await old.generateAsync({type:'uint8array'})),
    {JSZip,CardPairs:Pair});
  assert.equal(restored.settings.print_back_x,'0');
  assert.equal(restored.settings.print_back_y,'0');
  for(const bad of ['', 'Infinity', 'NaN', '5.01', '-5.1']){
    await assert.rejects(()=>save(source,cards,{settings:{print_back_x:bad}}),
      /registration offsets/);
  }
});
