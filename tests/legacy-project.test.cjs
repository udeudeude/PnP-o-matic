'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Native=require('../web/legacy-project.js');
const settings={
  cardSize:'poker',customWidth:'2.5',customHeight:'3.5',customUnit:'in',
  paper:'letter',orientation:'portrait',cutStyle:'edgeMarks',
  duplexFlip:'longEdge',artworkFit:'fit',artworkBounds:'automatic',
  bleed:'none',lockPairs:true
};
const pdf=(path,pageIndex)=>({kind:'pdfPage',path,pageIndex});
const image=path=>({kind:'image',path});
const project=(cards,config=settings)=>JSON.stringify({formatVersion:1,settings:config,cards});
const file=(name,pageCount,webkitRelativePath='')=>({
  name,size:256,webkitRelativePath,async arrayBuffer(){
    return Buffer.from(JSON.stringify({pageCount}));
  }
});
class FakeDocument {
  constructor(pages=[]){this.pages=pages;}
  getPageCount(){return this.pages.length;}
  async copyPages(source,indices){return indices.map(i=>{
    if(!source.pages[i])throw Error('Cannot copy missing page.');
    return source.pages[i];
  });}
  addPage(page){this.pages.push(page);}
  async save(){return Buffer.from(JSON.stringify(this.pages));}
}
const PDFLib={PDFDocument:{
  async create(){return new FakeDocument();},
  async load(raw){
    const json=JSON.parse(Buffer.from(raw).toString('utf8'));
    return new FakeDocument(Array.from({length:json.pageCount},(_,i)=>({id:i})));
  }
}};
const CardImageSource={async toPdf(files){
  assert.equal(files.length,1);
  return {bytes:Buffer.from(JSON.stringify({pageCount:1}))};
}};
const deps={PDFLib,CardImageSource};
test('parses actual Mac JSON shape and retains repeated source identities',()=>{
  const body=project([
    {front:pdf('art/cards.pdf',2),back:image('art/back.png')},
    {front:pdf('art/cards.pdf',0),back:image('art/back.png')}
  ]);
  const value=Native.parse(body);
  assert.equal(value.cards.length,2);
  assert.deepEqual(value.paths,[
    {path:'art/cards.pdf',kind:'pdfPage'},{path:'art/back.png',kind:'image'}
  ]);
});
test('maps source pages and repeated backs into one editable shared PDF',async()=>{
  const body=project([
    {front:pdf('../art/cards.pdf',2),back:image('../art/back.png')},
    {front:pdf('../art/cards.pdf',0),back:image('../art/back.png')},
    {front:pdf('../art/cards.pdf',2),back:null}
  ]);
  const output=await Native.convert(body,[file('cards.pdf',4),file('back.png',1)],deps);
  assert.equal(output.source.pageCount,3);
  assert.deepEqual(output.cards,[
    {frontPage:0,backPage:1,copies:1},
    {frontPage:2,backPage:1,copies:1},
    {frontPage:0,backPage:null,copies:1}
  ]);
  assert.equal(JSON.parse(Buffer.from(output.artwork).toString()).length,3);
  assert.equal(output.settings.make_print,true);
  assert.equal(output.settings.make_digital,false);
  assert.equal(output.settings.print_fit,'fit');
  assert.equal(output.settings.print_box,'pdfAuto');
  assert.equal(output.settings.left,'0');
  assert.equal(output.importedAssets,2);
});
test('fails closed for missing and ambiguous artwork, accepts unambiguous folder suffix',()=>{
  const body=project([{front:pdf('art/front.pdf',0),back:null}]);
  const native=Native.parse(body);
  assert.throws(()=>Native.matchSources(native,[]),/Missing artwork/);
  const first=file('front.pdf',1,'assets/art/front.pdf');
  const second=file('front.pdf',1,'assets/other/front.pdf');
  assert.equal(Native.matchSources(native,[first,second]).get('art/front.pdf'),first);
  assert.throws(()=>Native.matchSources(native,[
    file('front.pdf',1,'setA/art/front.pdf'),file('front.pdf',1,'setB/art/front.pdf')
  ]),/Ambiguous/);
  assert.throws(()=>Native.matchSources(native,[
    file('front.pdf',1),file('front.pdf',1)
  ]),/Ambiguous/);
  const distinct=Native.parse(project([
    {front:pdf('setA/front.pdf',0),back:pdf('setB/front.pdf',0)}
  ]));
  assert.throws(()=>Native.matchSources(distinct,[file('front.pdf',1)]),/Ambiguous/);
  const a=file('front.pdf',1,'project/setA/front.pdf');
  const b=file('front.pdf',1,'project/setB/front.pdf');
  assert.equal(Native.matchSources(distinct,[a,b]).get('setA/front.pdf'),a);
  assert.equal(Native.matchSources(distinct,[a,b]).get('setB/front.pdf'),b);
});
test('refuses missing PDF page and unsupported image without inventing artwork',async()=>{
  await assert.rejects(()=>Native.convert(
    project([{front:pdf('cards.pdf',4),back:null}]),[file('cards.pdf',3)],deps
  ),/no page 5/);
  // TIFF and HEIC are native Mac images. Matching the files is now allowed;
  // the browser decoder still reports explicitly if a platform cannot render them.
  for(const extension of ['tiff','heic','bmp','webp']){
    const name='scans.'+extension;
    const converted=await Native.convert(
      project([{front:image(name),back:null}]),[file(name,1)],deps);
    assert.equal(converted.source.pageCount,1);
    assert.deepEqual(converted.cards,[{frontPage:0,backPage:null,copies:1}]);
  }
  await assert.rejects(()=>Native.convert(
    project([{front:image('art.svg'),back:null}]),[file('art.svg',1)],deps
  ),/Missing artwork/);
});
test('imports Mac back-only and fully blank slots without shifting their positions',async()=>{
  const body=project([
    {front:pdf('front.pdf',0),back:null},
    {front:null,back:image('back.png')},
    {front:null,back:null},
    {front:pdf('front.pdf',0),back:image('back.png')}
  ]);
  const parsed=Native.parse(body);
  assert.equal(parsed.cards.length,4);
  assert.equal(parsed.paths.length,2);
  const converted=await Native.convert(body,[file('front.pdf',1),file('back.png',1)],deps);
  assert.deepEqual(converted.cards,[
    {frontPage:0,backPage:null,copies:1},
    {frontPage:null,backPage:1,copies:1},
    {frontPage:null,backPage:null,copies:1},
    {frontPage:0,backPage:1,copies:1}
  ]);
  assert.equal(converted.source.pageCount,2);
  assert.throws(()=>Native.parse(project([{front:null,back:null}])),/contains no artwork/);
});
test('rejects malformed project versions, assets, and native settings',()=>{
  assert.throws(()=>Native.parse(JSON.stringify({formatVersion:2,cards:[],settings})),/not a supported/);
  assert.throws(()=>Native.parse(project([{front:pdf('a.pdf',-1)}])),/Invalid source page/);
  assert.throws(()=>Native.parse(project([{front:image('a.png'),back:null}],
    {...settings,duplexFlip:'unknown'})),/invalid native print settings/);
  assert.throws(()=>Native.parse(project([{front:pdf('a.pdf',0),back:null}],
    {...settings,customUnit:'px'})),/custom card units/);
});
test('restores supported geometry and explicitly flags unsupported native behavior',()=>{
  const converted=Native.mapSettings({...settings,cardSize:'custom',
    customWidth:'2.5',customHeight:'3.5',customUnit:'in',
    paper:'a4',orientation:'landscape',cutStyle:'fullLines',
    duplexFlip:'shortEdge',bleed:'threeMillimeters',artworkBounds:'trim',
    artworkFit:'fill',lockPairs:false});
  assert.equal(converted.settings.print_size,'custom');
  assert.equal(converted.settings.print_width,'63.5');
  assert.ok(Math.abs(Number(converted.settings.print_height)-88.9)<1e-9);
  assert.equal(converted.settings.print_flip,'shortEdge');
  assert.equal(converted.settings.print_cut,'fullLines');
  assert.equal(converted.settings.print_fit,'fill');
  assert.equal(converted.settings.print_box,'trim');
  assert.equal(converted.warnings.length,1);
  assert.equal(converted.settings.deck_side,'front');
  assert.equal(Native.mapSettings(settings).settings.deck_side,'pair');
  assert.ok(converted.warnings.every(warning=>!warning.includes('Fill artwork')));
});
