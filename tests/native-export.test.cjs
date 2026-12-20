'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const JSZip=require('jszip');
const NativeExport=require('../web/native-export.js');
const NativeImport=require('../web/legacy-project.js');

const settings={
  print_paper:'letter',print_orientation:'landscape',print_cut:'fullLines',
  print_flip:'shortEdge',print_fit:'fill',print_bleed:'threeMillimeters',
  print_box:'trim',print_size:'poker',print_width:'63.5',print_height:'88.9'
};
const artwork=Buffer.from('%PDF-1.7\nOriginal artwork bytes (codec test).\n');
const cards=[
  {frontPage:2,backPage:1},
  {frontPage:null,backPage:1},
  {frontPage:null,backPage:null},
  {frontPage:0,backPage:null}
];
async function archive(options={}){
  return NativeExport.save({artwork,cards,pageCount:3,settings,
    JSZip,outputType:'uint8array',...options});
}
test('native Mac export ZIP contains a valid version-1 .pnpomatic plus relative PDF',async()=>{
  const bytes=await archive({quantities:[2,1,1,3]});
  const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});
  assert.deepEqual(Object.keys(zip.files).sort(),
    ['OPEN ON MAC.txt','artwork.pdf','cards.pnpomatic']);
  assert.deepEqual(Buffer.from(await zip.file('artwork.pdf').async('uint8array')),artwork);
  const raw=await zip.file('cards.pnpomatic').async('string');
  const parsed=NativeImport.parse(raw);
  assert.equal(parsed.cards.length,7);
  assert.deepEqual(parsed.paths,[{path:'artwork.pdf',kind:'pdfPage'}]);
  const refs=parsed.cards.map(c=>[c.front?.pageIndex??null,c.back?.pageIndex??null]);
  assert.deepEqual(refs,[[2,1],[2,1],[null,1],[null,null],[0,null],[0,null],[0,null]]);
  assert.ok(parsed.cards.every(c=>[c.front,c.back].filter(Boolean).every(a=>
    a.path==='artwork.pdf'&&a.kind==='pdfPage')));
  assert.deepEqual(parsed.settings,{
    cardSize:'poker',customWidth:'63.5',customHeight:'88.9',customUnit:'mm',
    paper:'letter',orientation:'landscape',cutStyle:'fullLines',
    duplexFlip:'shortEdge',artworkFit:'fill',artworkBounds:'trim',
    bleed:'threeMillimeters',lockPairs:true
  });
  const instructions=await zip.file('OPEN ON MAC.txt').async('string');
  assert.match(instructions,/Keep artwork\.pdf and cards\.pnpomatic together/);
  assert.match(instructions,/digital trims, rounded corners/);
  // Already-compressed artwork must not be deflated a second time.
  const entry=zip.file('artwork.pdf');
  assert.equal(entry._data.compression.magic,'\x00\x00');
});
test('source-size cards, custom millimeters, and Mac automatic boxes map exactly',()=>{
  assert.equal(NativeExport.nativeSettings({...settings,print_size:'source',
    print_box:'pdfAuto'}).cardSize,'pdfPage');
  assert.equal(NativeExport.nativeSettings({...settings,print_box:'pdfAuto'})
    .artworkBounds,'automatic');
  const custom=NativeExport.nativeSettings({...settings,print_size:'custom',
    print_width:'59',print_height:'92'});
  assert.equal(custom.cardSize,'custom');
  assert.equal(custom.customWidth,'59');
  assert.equal(custom.customHeight,'92');
  assert.equal(custom.customUnit,'mm');
  assert.deepEqual(NativeExport.project({
    cards:[{frontPage:0,backPage:1}],pageCount:2,
    settings:{...settings,print_box:'crop'},quantities:[2]
  }).cards.map(c=>c.front.pageIndex),[0,0]);
});
test('original Mac export preserves paired versus independent card-move preference',()=>{
  for(const side of ['front','back']){
    const native=NativeExport.project({cards,pageCount:3,
      settings:{...settings,deck_side:side}});
    assert.equal(native.settings.lockPairs,false);
    assert.equal(NativeImport.parse(JSON.stringify(native)).settings.lockPairs,false);
  }
  assert.equal(NativeExport.nativeSettings({...settings,deck_side:'pair'}).lockPairs,true);
  assert.equal(NativeExport.nativeSettings(settings).lockPairs,true);
  assert.throws(()=>NativeExport.nativeSettings({...settings,deck_side:'diagonal'}),
    /Unsupported native card-move preference/);
});

test('refuses measured trim because native PDF boxes would produce different cuts',()=>{
  assert.throws(()=>NativeExport.nativeSettings({...settings,print_box:'automatic'}),
    /cannot reproduce measured trim/);
  assert.throws(()=>NativeExport.nativeSettings({...settings,print_box:'bleed',
    print_fit:'stretch'}),/Unsupported native print setting: print_fit/);
  assert.throws(()=>NativeExport.nativeSettings({...settings,print_size:'custom',
    print_width:'',print_height:'92'}),/positive custom card dimensions/);
});
test('rejects corrupt slots, excessive expansion and unsupported artwork',async()=>{
  assert.throws(()=>NativeExport.nativeCards([{frontPage:3,backPage:null}],3),
    /Invalid front PDF page/);
  assert.throws(()=>NativeExport.nativeCards([{frontPage:null,backPage:-1}],3),
    /Invalid back PDF page/);
  assert.throws(()=>NativeExport.nativeCards([{frontPage:0,backPage:null}],3,[0]),
    /Invalid copy count/);
  assert.throws(()=>NativeExport.nativeCards([{frontPage:0,backPage:null}],3,[100]),
    /Invalid copy count/);
  assert.throws(()=>NativeExport.nativeCards([{frontPage:null,backPage:null}],3),
    /needs artwork/);
  assert.throws(()=>NativeExport.nativeCards(cards,3,[1,2]),
    /do not match the edited deck/);
  assert.throws(()=>NativeExport.nativeCards(
    Array.from({length:102},()=>({frontPage:0,backPage:null})),
    3,Array.from({length:102},()=>99)
  ),/at most 10,000 card positions/);
  await assert.rejects(()=>archive({artwork:new Uint8Array(0)}),/Source artwork/);
  await assert.rejects(()=>archive({pageCount:0}),/Invalid source PDF page count/);
  await assert.rejects(()=>archive({JSZip:null}),/ZIP support/);
});

test('original Mac exports never silently discard printer registration corrections',()=>{
  assert.equal(NativeExport.nativeSettings({...settings,print_back_x:'0',
    print_back_y:'0'}).lockPairs,true);
  assert.throws(()=>NativeExport.nativeSettings({...settings,
    print_back_x:'1.2',print_back_y:'0'}),/cannot store back registration offsets/);
  assert.throws(()=>NativeExport.nativeSettings({...settings,
    print_back_x:'0',print_back_y:'-0.4'}),/cannot store back registration offsets/);
});
