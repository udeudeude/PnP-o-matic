'use strict';
/* Browser smoke test: real PDF upload, TrimBox detection, export, PNG pixel
 * transparency, PDF page size, and Tabletop Simulator atlas constraints.
 * Requires: npm install --no-save playwright pdf-lib pdfjs-dist@3.11.174 jszip pngjs
 *           npx playwright install chromium
 */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const browserType=process.env.PNP_BROWSER==='webkit'?webkit:chromium;
const PDFLib = require('pdf-lib');
const JSZip = require('jszip');
const { PNG } = require('pngjs');
const root = path.resolve(__dirname,'..');

function serve() {
  const server=http.createServer((req,res)=>{
    const name=(req.url==='/'?'index.html':req.url.slice(1));
    if(!['index.html','deck-layout.js','print-layout.js','print-export.js','card-pairing.js','project-file.js','legacy-project.js','native-export.js','card-quantities.js','template-detect.js','export-pipeline.js','export-budget.js','image-source.js'].includes(name)){res.writeHead(404);res.end();return;}
    const data=fs.readFileSync(path.join(root,'web',name));
    res.writeHead(200,{'content-type':name.endsWith('.js')?'text/javascript':'text/html'});
    res.end(data);
  });
  return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}
async function fixture(withTrim=true) {
  const doc=await PDFLib.PDFDocument.create();
  for(let i=0;i<3;i++){
    const p=doc.addPage([240,340]);
    p.drawRectangle({x:0,y:0,width:240,height:340,color:PDFLib.rgb(1,0,0)});
    p.drawRectangle({x:12,y:12,width:216,height:316,color:PDFLib.rgb(.1,.65,.4)});
    p.drawText('FACE '+(i+1),{x:70,y:150,size:20,color:PDFLib.rgb(1,1,1)});
    if(withTrim)p.setTrimBox(12,12,216,316);
  }
  return Buffer.from(await doc.save());
}
function pixel(img,x,y) { const i=(Math.floor(y)*img.width+Math.floor(x))*4;return Array.from(img.data.subarray(i,i+4));}
// Inspect actual archive central-directory methods, not JSZip's input settings.
// ZIP method 0 = STORE (no recompression); 8 = DEFLATE.
function zipCompressionMethods(bytes) {
  const minimum=Math.max(0,bytes.length-65557);
  let end=bytes.length-22;
  while(end>=minimum && !(bytes.readUInt32LE(end)===0x06054b50 &&
    end+22+bytes.readUInt16LE(end+20)===bytes.length))end--;
  assert.ok(end>=minimum,'ZIP end-of-central-directory missing');
  const count=bytes.readUInt16LE(end+10);
  let pos=bytes.readUInt32LE(end+16);
  const methods=new Map();
  for(let i=0;i<count;i++){
    assert.equal(bytes.readUInt32LE(pos),0x02014b50,'Invalid ZIP central-directory header');
    const nameLength=bytes.readUInt16LE(pos+28);
    const extraLength=bytes.readUInt16LE(pos+30);
    const commentLength=bytes.readUInt16LE(pos+32);
    methods.set(bytes.subarray(pos+46,pos+46+nameLength).toString('utf8'),
      bytes.readUInt16LE(pos+10));
    pos+=46+nameLength+extraLength+commentLength;
  }
  return methods;
}
// The online destinations are part of the primary workflow rather than the
// advanced section. Existing tests that customize export targets must open
// that disclosure as well as the expert settings.
// The simplified interface hides legacy engine toggles behind Combine.
async function setOutput(page,id,checked){
  if(id==='make_digital'){
    await page.locator('#make_digital').evaluate((el,selected)=>{
      el.checked=selected;el.dispatchEvent(new Event('change',{bubbles:true}));
    },checked);
  }else{
    await page.locator('#guided-combine').evaluate(el=>{el.open=true;});
    const control='#'+(id==='target_core'?'include-finished':id);
    if(checked)await page.locator(control).check();
    else await page.locator(control).uncheck();
  }
}
async function openAdvancedSettings(page){
  await page.locator('#guided-advanced').evaluate(el=>{el.open=true;});
  await page.locator('#guided-online').evaluate(el=>{el.open=true;});
  await page.locator('#guided-combine').evaluate(el=>{el.open=true;});
  // Older export-focused acceptance tests deliberately exercise all platforms.
  // The actual first-run product default is now core-only, verified separately.
  await page.getByRole('button',{name:'Select all'}).click();
}
test('full PDF-to-ZIP workflow with true-alpha corners and TTS-friendly texture', {timeout:180000}, async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try {
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];page.on('pageerror',e=>errors.push(String(e)));
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    assert.equal(await page.locator('#export').textContent(),'Make finished cards');
    await setOutput(page,'make_print',true);
    assert.equal(await page.locator('#export').textContent(),'Make printable and digital files');
    await setOutput(page,'make_print',false);
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({name:'example.pdf',mimeType:'application/pdf',buffer:await fixture(true)});
    try{
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'),null,{timeout:12000});
    }catch(e){throw new Error('TrimBox was not applied. Status: '+await page.locator('#status').textContent()+'; browser errors: '+errors.join(' | '),{cause:e});}
    assert.ok(Math.abs(Number(await page.locator('#left').inputValue())-12/72*25.4)<.001);
    assert.ok(Math.abs(Number(await page.locator('#top').inputValue())-12/72*25.4)<.001);
    await page.locator('#radius').fill('8'); // Exaggerate radius to detect noncircular corner approximations.
    await page.locator('#back').selectOption('last');
    const dlWait=page.waitForEvent('download',{timeout:90000});
    await page.locator('#export').click();
    const download=await dlWait;
    const archive=fs.readFileSync(await download.path());
    const zip=await JSZip.loadAsync(archive,{checkCRC32:true});
    const methods=zipCompressionMethods(archive);
    for(const [name,method] of methods){
      if(/\.(png|webp|pdf)$/i.test(name))
        assert.equal(method,0,'Already-compressed asset must use ZIP STORE: '+name);
      if(/\.(csv|json|txt)$/i.test(name))
        assert.equal(method,8,'Text metadata should remain ZIP DEFLATE: '+name);
    }
    const expected=['trimmed-cards.pdf','contact-sheet.pdf','individual-cards/card-001.png',
      'individual-cards/card-002.png','individual-cards/shared-back.png',
      'tabletop-simulator/deck-01.png','tabletop-simulator/back.png','manifest.json'];
    for(const name of expected) assert.ok(zip.file(name),'Missing '+name);
    const card=PNG.sync.read(await zip.file('individual-cards/card-001.png').async('nodebuffer'));
    const topLeft=pixel(card,0,0),center=pixel(card,card.width/2,card.height/2);
    assert.equal(topLeft[3],0,'Rounded corner must be transparent');
    assert.equal(center[3],255,'Card center must be opaque');
    const rpx=8/25.4*300;
    assert.ok(pixel(card,rpx*.28,rpx*.28)[3]<64,'Outside the exact circular corner must stay transparent');
    assert.equal(pixel(card,rpx*.35,rpx*.35)[3],255,'Inside the circular corner must stay opaque');
    assert.ok(center[1]>center[0]*1.3,'Center must show card art, not blank canvas');
    const atlas=PNG.sync.read(await zip.file('tabletop-simulator/deck-01.png').async('nodebuffer'));
    assert.ok(atlas.width<=4096 && atlas.height<=4096,'Atlas exceeds texture limit');
    const manifest=JSON.parse(await zip.file('manifest.json').async('string'));
    assert.equal(manifest.tabletop_simulator[0].count,2);
    assert.equal(manifest.tabletop_simulator[0].hidden_slot_index,
      manifest.tabletop_simulator[0].columns*manifest.tabletop_simulator[0].rows-1);
    const pdf=await PDFLib.PDFDocument.load(await zip.file('trimmed-cards.pdf').async('uint8array'));
    assert.equal(pdf.getPageCount(),3,'Trimmed PDF should retain the common back page');
    assert.ok(Math.abs(pdf.getPage(0).getWidth()-216)<.001,'Finished width differs from TrimBox');
    assert.ok(Math.abs(pdf.getPage(0).getHeight()-316)<.001,'Finished height differs from TrimBox');
    const pdfOperators=await page.evaluate(async data=>{
      const doc=await pdfjsLib.getDocument({data:Uint8Array.from(data)}).promise;
      const first=await doc.getPage(1),ops=await first.getOperatorList();
      return {clipped:ops.fnArray.includes(pdfjsLib.OPS.clip),
        paintOperations:ops.fnArray.length};
    },Array.from(await zip.file('trimmed-cards.pdf').async('uint8array')));
    assert.ok(pdfOperators.clipped,'Vector PDF page is missing rounded clipping operators');
    assert.ok(pdfOperators.paintOperations>5,'Vector PDF page lost artwork operations');
    assert.equal(await page.locator('#download').isVisible(),true,
      'The ZIP must remain available as a direct link for iOS Safari.');
    const manualDownload=page.waitForEvent('download',{timeout:20000});
    await page.locator('#download').click();
    assert.equal((await manualDownload).suggestedFilename(),'pnp-o-matic-digital-cards.zip');
    await page.locator('#left').fill('5');
    await page.locator('#left').dispatchEvent('change');
    assert.equal(await page.locator('#download').isHidden(),true,
      'Changing geometry must invalidate the previously generated ZIP.');
    assert.deepEqual(errors,[],'Browser errors: '+errors.join(', '));
  } finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('detects a red template trim rectangle on same-sized card artwork', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage();
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({name:'art.pdf',mimeType:'application/pdf',buffer:await fixture(false)});
    const template=await PDFLib.PDFDocument.create(),p=template.addPage([240,340]);
    p.drawRectangle({x:0,y:0,width:240,height:340,color:PDFLib.rgb(1,1,1)});
    p.drawRectangle({x:12,y:12,width:216,height:316,borderColor:PDFLib.rgb(1,0,0),borderWidth:1});
    await page.locator('#template').setInputFiles({name:'red-template.pdf',mimeType:'application/pdf',buffer:Buffer.from(await template.save())});
    try{
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Possible cut line detected'),null,{timeout:15000});
    }catch(e){throw new Error('Red cutline detection failed: '+await page.locator('#status').textContent(),{cause:e});}
    assert.ok(Math.abs(Number(await page.locator('#left').inputValue())-12/72*25.4)<.25);
    assert.ok(Math.abs(Number(await page.locator('#bottom').inputValue())-12/72*25.4)<.25);
    const calibrated=await page.locator('#left').inputValue();
    // Four disconnected decorations create convincing row and column peaks,
    // but are not a physical die line. Replacing a valid template must not
    // silently recalibrate a finished deck to this false rectangle.
    const misleading=await PDFLib.PDFDocument.create(),m=misleading.addPage([240,340]);
    m.drawRectangle({x:0,y:0,width:240,height:340,color:PDFLib.rgb(1,1,1)});
    for(const x of [13,227])m.drawLine({start:{x,y:110},end:{x,y:250},
      color:PDFLib.rgb(1,0,0),thickness:1});
    for(const y of [13,331])m.drawLine({start:{x:68,y},end:{x:172,y},
      color:PDFLib.rgb(1,0,0),thickness:1});
    await page.locator('#template').setInputFiles({name:'decorations.pdf',
      mimeType:'application/pdf',buffer:Buffer.from(await misleading.save())});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes(
      'No unambiguous red or magenta card outline found'),null,{timeout:15000});
    assert.equal(await page.locator('#left').inputValue(),calibrated,
      'Unrelated decorations must not replace previous trim measurements');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('repeated cards cross the 69-card sheet boundary without duplicating PNG faces', {timeout:180000}, async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try {
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];page.on('pageerror',e=>errors.push(String(e)));
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'72-card-test.pdf',mimeType:'application/pdf',buffer:await fixture(true)
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    await page.locator('#back').selectOption('last');
    await page.locator('#copies').fill('36');
    await page.locator('#dpi').fill('150');
    const download=page.waitForEvent('download',{timeout:120000});
    await page.locator('#export').click();
    const zip=await JSZip.loadAsync(fs.readFileSync(await (await download).path()));
    assert.equal(zip.file(/individual-cards\/card-\d+\.png$/).length,2);
    assert.ok(zip.file('individual-cards/shared-back.png'));
    assert.ok(zip.file('tabletop-simulator/deck-01.png'));
    assert.ok(zip.file('tabletop-simulator/deck-02.png'));
    assert.ok(!zip.file('tabletop-simulator/deck-03.png'));
    const manifest=JSON.parse(await zip.file('manifest.json').async('string'));
    assert.equal(manifest.faces,2);
    assert.equal(manifest.copies,36);
    assert.deepEqual(manifest.tabletop_simulator.map(s=>s.count),[69,3]);
    assert.deepEqual(manifest.tabletop_simulator.map(s=>s.first_card),[1,70]);

    assert.equal(zip.file(/playingcards-io\/card-\d+\.png$/).length,72);
    assert.ok(zip.file('screentop/cards-01.png'));
    assert.ok(zip.file('screentop/back.png'));
    assert.ok(zip.file('board-game-arena/back.png'));
    // Tabletop Playground uses a conventional sprite grid (unlike TTS's
    // reserved-hidden-cell grid). Its grid must match the same pixel data.
    assert.ok(zip.file('tabletop-playground/cards-01.png'));
    assert.ok(zip.file('tabletop-playground/back.png'));
    assert.equal(manifest.tabletop_playground.length,1);
    assert.deepEqual(manifest.tabletop_playground[0],manifest.screentop[0]);
    const ttpSheet=await zip.file('tabletop-playground/cards-01.png').async('nodebuffer');
    const stSheet=await zip.file('screentop/cards-01.png').async('nodebuffer');
    assert.ok(ttpSheet.equals(stSheet),'TTP and Screentop grids should be pixel-identical.');
    assert.ok(zip.file('tabletopia/back.png'));
    assert.ok(zip.file('virtualtabletop-io/back.png'));
    assert.ok(zip.file('tabletopia/README.txt'));
    assert.ok(zip.file('virtualtabletop-io/README.txt'));
    const expectedMap='face,front_png,copies,first_instance,last_instance\r\n'+
      '1,card-001.png,36,1,36\r\n2,card-002.png,36,37,72\r\n';
    for(const folder of ['playingcards-io','tabletop-playground','tabletopia','virtualtabletop-io']) {
      const file=zip.file(folder+'/card-map.csv');
      assert.ok(file,'Missing quantity map for '+folder);
      assert.equal(await file.async('string'),expectedMap,'Incorrect deck mapping for '+folder);
    }
    assert.equal(manifest.tabletopia.faces_folder,'individual-cards/');
    assert.equal(manifest.virtualtabletop_io.faces_folder,'individual-cards/');
    assert.equal(manifest.version,5);
    assert.equal(manifest.screentop.length,1);
    assert.equal(manifest.screentop[0].count,2);
    const spriteManifest=manifest.screentop[0];
    const sprite=PNG.sync.read(await zip.file('screentop/'+spriteManifest.file).async('nodebuffer'));
    assert.equal(sprite.width,spriteManifest.columns*spriteManifest.card_pixels[0]);
    assert.equal(sprite.height,spriteManifest.rows*spriteManifest.card_pixels[1]);
    assert.ok(sprite.width<=4096&&sprite.height<=4096);
    const bgaSprite=manifest.board_game_arena[0];
    assert.ok(zip.file('board-game-arena/'+bgaSprite.file));
    assert.ok(bgaSprite.file.endsWith('.webp')||bgaSprite.file.endsWith('.png'));
    assert.equal(manifest.board_game_arena_css,'board-game-arena/sprites.css');
    const bgaCss=await zip.file(manifest.board_game_arena_css).async('string');
    assert.match(bgaCss,/pnp-bga-face-1 \{[^\n]*background-position: 0% 0%/);
    assert.match(bgaCss,/pnp-bga-face-2 \{[^\n]*img\/cards-01\.(webp|png)/);

    for(const sheet of manifest.tabletop_simulator) {
      assert.equal(sheet.hidden_slot_index,sheet.columns*sheet.rows-1);
      const image=PNG.sync.read(await zip.file('tabletop-simulator/'+sheet.file).async('nodebuffer'));
      assert.equal(image.width,sheet.columns*sheet.card_pixels[0]);
      assert.equal(image.height,sheet.rows*sheet.card_pixels[1]);
      assert.ok(image.width<=4096&&image.height<=4096);
    }
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();await new Promise(resolve=>server.close(resolve));
  }
});

test('detects trim from matching PNG template, previews it, and rejects mismatched images', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage();
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'art.pdf',mimeType:'application/pdf',buffer:await fixture(false)
    });
    await page.waitForFunction(()=>!document.querySelector('#export').disabled);
    const w=720,h=1020,im=new PNG({width:w,height:h});
    for(let i=0;i<im.data.length;i+=4)im.data.set([255,255,255,255],i);
    function red(x,y){const offset=(y*w+x)*4;im.data.set([244,0,32,255],offset);}
    // Artwork is 240x340 PDF points, so this RGB image maps at 3 pixels per point.
    const left=36,right=684,top=36,bottom=984,radiusPx=48;
    for(let x=left+radiusPx;x<=right-radiusPx;x++){red(x,top);red(x,bottom);}
    for(let y=top+radiusPx;y<=bottom-radiusPx;y++){red(left,y);red(right,y);}
    for(let j=0;j<=300;j++){
      const ang=Math.PI/2*j/300,c=Math.cos(ang),s=Math.sin(ang);
      red(Math.round(left+radiusPx-radiusPx*c),Math.round(top+radiusPx-radiusPx*s));
      red(Math.round(right-radiusPx+radiusPx*c),Math.round(top+radiusPx-radiusPx*s));
      red(Math.round(right-radiusPx+radiusPx*c),Math.round(bottom-radiusPx+radiusPx*s));
      red(Math.round(left+radiusPx-radiusPx*c),Math.round(bottom-radiusPx+radiusPx*s));
    }
    await page.locator('#template').setInputFiles({
      name:'die.png',mimeType:'image/png',buffer:PNG.sync.write(im)
    });
    try{
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Possible cut line detected'),null,{timeout:9000});
    }catch(e){throw new Error('PNG template recognition failed: '+await page.locator('#status').textContent(),{cause:e});}
    for(const edge of ['left','right','top','bottom']){
      assert.ok(Math.abs(Number(await page.locator('#'+edge).inputValue())-12/72*25.4)<.15,
        edge+' cutline did not scale from template pixels into PDF points');
    }
    assert.ok(Math.abs(Number(await page.locator('#radius').inputValue())-48/3/72*25.4)<.4,
      'Expected a manufacturer corner radius derived from the curved outline');
    await page.locator('#mode').click(); // source overlay -> image template preview
    assert.match(await page.locator('#page').textContent(),/Template 1 \/ 1/);
    await page.locator('#next').click(); // image is only one page
    assert.match(await page.locator('#page').textContent(),/Template 1 \/ 1/);
    const bad=new PNG({width:600,height:600});
    bad.data.fill(255);
    await page.locator('#template').setInputFiles({
      name:'wrong.png',mimeType:'image/png',buffer:PNG.sync.write(bad)
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('aspect ratio differs'),null,{timeout:15000});
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('touch-first narrow viewport keeps controls accessible and previews responsive', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try{
    const context=await browser.newContext({viewport:{width:320,height:720},hasTouch:true,isMobile:true});
    const page=await context.newPage();
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'touch-art.pdf',mimeType:'application/pdf',buffer:await fixture(true)
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    assert.ok(await page.locator('#export').isEnabled());
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),true,
      'Mobile screen should not need horizontal scrolling');
    await page.locator('#mode').tap();
    await page.waitForFunction(()=>document.querySelector('#page').textContent.startsWith('Source 1'));
    await page.locator('#next').tap();
    await page.waitForFunction(()=>document.querySelector('#page').textContent.startsWith('Source 2'));
    await page.locator('#prev').tap();
    await page.waitForFunction(()=>document.querySelector('#page').textContent.startsWith('Source 1'));
    await page.locator('#mode').tap();
    await page.waitForFunction(()=>document.querySelector('#page').textContent.startsWith('Finished card 1'));
    await context.close();
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('non-uniform per-face quantities expand in PDF face order, with validation', {timeout:180000},async()=>{
  const server=await serve();
  const browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'quantities.pdf',mimeType:'application/pdf',buffer:await fixture(true)
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    await page.locator('#back').selectOption('last'); // two faces, last PDF page is the back.
    await page.locator('#copies').fill('2');
    await page.locator('#copies').dispatchEvent('change');
    await page.locator('#overrides').fill('1:3, 2:1');
    assert.match(await page.locator('#quantitySummary').textContent(),/4 cards across 2 faces/);
    assert.equal(await page.locator('#export').isEnabled(),true);
    await page.locator('#overrides').fill('1:3, 1:4');
    assert.equal(await page.locator('#export').isDisabled(),true,'Duplicate face indices must disable export.');
    await page.locator('#overrides').fill('1:3, 2:1');
    const download=page.waitForEvent('download',{timeout:120000});
    await page.locator('#export').click();
    const zip=await JSZip.loadAsync(fs.readFileSync(await (await download).path()));
    const manifest=JSON.parse(await zip.file('manifest.json').async('string'));
    assert.equal(manifest.version,5);
    assert.equal(manifest.deck_cards,4);
    assert.deepEqual(manifest.face_quantities,[3,1]);
    assert.equal(manifest.tabletop_simulator[0].count,4);
    const names=Object.keys(zip.files).filter(name=>/^playingcards-io\/card-\d+\.png$/.test(name)).sort();
    assert.equal(names.length,4);
    const contents=await Promise.all(names.map(name=>zip.file(name).async('nodebuffer')));
    assert.ok(contents[0].equals(contents[1])&&contents[1].equals(contents[2]),
      'The first three copies should contain the first face.');
    assert.ok(!contents[2].equals(contents[3]),'The final card should use the second face.');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('a PDF CropBox nested inside MediaBox preserves image and vector trim alignment', {timeout:180000},async()=>{
  const server=await serve();
  const browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    const pdf=await PDFLib.PDFDocument.create(),p=pdf.addPage([300,400]);
    p.drawRectangle({x:0,y:0,width:300,height:400,color:PDFLib.rgb(1,0,0)});
    p.drawRectangle({x:50,y:60,width:200,height:280,color:PDFLib.rgb(0,.7,.2)});
    p.drawText('CENTER',{x:90,y:180,size:16,color:PDFLib.rgb(1,1,1)});
    p.setCropBox(25,35,250,330);
    p.setTrimBox(50,60,200,280);
    await page.locator('#art').setInputFiles({
      name:'crop.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    for(const edge of ['left','right','top','bottom']){
      assert.ok(Math.abs(Number(await page.locator('#'+edge).inputValue())-25/72*25.4)<.001,
        edge+' must be measured from the visible CropBox, not the MediaBox.');
    }
    await page.locator('#dpi').fill('150');
    await page.locator('#dpi').dispatchEvent('change');
    const download=page.waitForEvent('download',{timeout:90000});
    await page.locator('#export').click();
    const zip=await JSZip.loadAsync(fs.readFileSync(await (await download).path()));
    const png=PNG.sync.read(await zip.file('individual-cards/card-001.png').async('nodebuffer'));
    assert.ok(Math.abs(png.width-200/72*150)<2);
    assert.ok(Math.abs(png.height-280/72*150)<2);
    const center=pixel(png,png.width/2,png.height/2);
    assert.ok(center[1]>center[0]*2,'Raster crop must contain green finished artwork.');
    const cut=await zip.file('trimmed-cards.pdf').async('uint8array');
    const doc=await PDFLib.PDFDocument.load(cut),out=doc.getPage(0);
    assert.ok(Math.abs(out.getWidth()-200)<.001,'Vector PDF width must be within 0.001pt.');
    assert.ok(Math.abs(out.getHeight()-280)<.001,'Vector PDF height must be within 0.001pt.');
    const vectorSample=await page.evaluate(async bytes=>{
      const doc=await pdfjsLib.getDocument({data:Uint8Array.from(bytes)}).promise;
      const p=await doc.getPage(1),vp=p.getViewport({scale:2});
      const c=document.createElement('canvas');c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);
      const ctx=c.getContext('2d');await p.render({canvasContext:ctx,viewport:vp}).promise;
      const center=ctx.getImageData(c.width/2|0,c.height/2|0,1,1).data;
      return Array.from(center);
    },Array.from(cut));
    assert.ok(vectorSample[1]>vectorSample[0]*2,
      'Vector-clipped PDF must retain the centered green artwork.');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('rotated PDF pages keep PNG and vector PDF pixels aligned in all four orientations',
  {timeout:180000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const pdf=await PDFLib.PDFDocument.create();
    const {displayInsetsToSource}=require('../web/deck-layout.js');
    const displayInsets={left:12,right:9,top:15,bottom:18};
    for(const angle of [90,180,270,0]){
      const sideways=angle===90||angle===270;
      const width=sideways?340:240,height=sideways?240:340;
      const p=pdf.addPage([width,height]);
      p.setRotation(PDFLib.degrees(angle));
      // Four asymmetric, vector-drawn colored quadrants expose mirroring or
      // rotation errors that a uniform test-card background would miss.
      const colors=[PDFLib.rgb(.9,.1,.15),PDFLib.rgb(.1,.8,.25),
        PDFLib.rgb(.15,.3,.95),PDFLib.rgb(.9,.75,.15)];
      p.drawRectangle({x:0,y:0,width:width/2,height:height/2,color:colors[0]});
      p.drawRectangle({x:width/2,y:0,width:width/2,height:height/2,color:colors[1]});
      p.drawRectangle({x:0,y:height/2,width:width/2,height:height/2,color:colors[2]});
      p.drawRectangle({x:width/2,y:height/2,width:width/2,height:height/2,color:colors[3]});
      const inset=displayInsetsToSource(displayInsets,angle);
      p.setTrimBox(inset.left,inset.bottom,width-inset.left-inset.right,
        height-inset.top-inset.bottom);
    }
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];page.on('pageerror',e=>errors.push(String(e)));
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'rotations.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    for(const [id,points] of Object.entries(displayInsets)){
      assert.ok(Math.abs(Number(await page.locator('#'+id).inputValue())-points/72*25.4)<.001,
        'Displayed '+id+' inset did not match PDF TrimBox');
    }
    await page.locator('#dpi').fill('96');
    await page.locator('#radius').fill('0');
    const download=page.waitForEvent('download',{timeout:120000});
    await page.locator('#export').click();
    const zip=await JSZip.loadAsync(fs.readFileSync(await (await download).path()));
    const trimmed=await zip.file('trimmed-cards.pdf').async('uint8array');
    const vector=await PDFLib.PDFDocument.load(trimmed);
    assert.equal(vector.getPageCount(),4);
    const samples=[[.2,.2],[.8,.2],[.2,.8],[.8,.8]];
    const pdfPixels=await page.evaluate(async({bytes,samples})=>{
      const doc=await pdfjsLib.getDocument({data:Uint8Array.from(bytes)}).promise;
      const outputs=[];
      for(let i=1;i<=doc.numPages;i++){
        const p=await doc.getPage(i),vp=p.getViewport({scale:96/72});
        const cv=document.createElement('canvas');cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
        const ctx=cv.getContext('2d',{willReadFrequently:true});
        await p.render({canvasContext:ctx,viewport:vp}).promise;
        outputs.push({width:cv.width,height:cv.height,
          pixels:samples.map(([x,y])=>Array.from(ctx.getImageData(Math.floor(x*cv.width),
            Math.floor(y*cv.height),1,1).data))});
        cv.width=0;cv.height=0;
      }
      return outputs;
    },{bytes:Array.from(trimmed),samples});
    for(let i=0;i<4;i++){
      const p=vector.getPage(i);
      assert.ok(Math.abs(p.getWidth()-219)<.001,'Wrong width for rotation '+[90,180,270,0][i]);
      assert.ok(Math.abs(p.getHeight()-307)<.001,'Wrong height for rotation '+[90,180,270,0][i]);
      assert.equal(p.getRotation().angle,0);
      const png=PNG.sync.read(await zip.file('individual-cards/card-'+String(i+1).padStart(3,'0')+'.png').async('nodebuffer'));
      assert.equal(png.width,pdfPixels[i].width);
      assert.equal(png.height,pdfPixels[i].height);
      for(let j=0;j<samples.length;j++){
        const [x,y]=samples[j];
        const raster=pixel(png,x*png.width,y*png.height);
        const pdfSample=pdfPixels[i].pixels[j];
        for(let channel=0;channel<3;channel++)
          assert.ok(Math.abs(raster[channel]-pdfSample[channel])<=5,
            'Vector and PNG pixels diverge at page '+(i+1)+
            ', quadrant '+j+', channel '+channel+': '+raster+' vs '+pdfSample);
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('210 distinct cards export without retaining all full-resolution canvases',
  {timeout:300000,skip:process.env.PNP_BROWSER==='webkit'?
    'Full-deck stress runs in Chromium; separate WebKit integration tests cover engine differences.':false},
  async()=>{
  const source=await PDFLib.PDFDocument.create();
  for(let i=0;i<210;i++){
    const p=source.addPage([180,252]);
    p.drawRectangle({x:0,y:0,width:180,height:252,color:PDFLib.rgb(.2,.25,.38)});
    p.drawRectangle({x:6,y:6,width:168,height:240,color:PDFLib.rgb(.3,.65,.4)});
    p.drawText(String(i+1),{x:65,y:120,size:18,color:PDFLib.rgb(1,1,1)});
    p.setTrimBox(6,6,168,240);
  }
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];page.on('pageerror',e=>errors.push(String(e)));
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'210-real-pdf-pages.pdf',mimeType:'application/pdf',
      buffer:Buffer.from(await source.save())
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    await page.locator('#dpi').fill('144');
    await page.locator('#dpi').dispatchEvent('change');
    await page.waitForFunction(()=>document.querySelector('#budgetSummary').textContent.includes('elevated'));
    const download=page.waitForEvent('download',{timeout:260000});
    await page.locator('#export').click();
    const archive=await JSZip.loadAsync(fs.readFileSync(await (await download).path()));
    const manifest=JSON.parse(await archive.file('manifest.json').async('string'));
    assert.equal(manifest.faces,210);
    assert.equal(manifest.deck_cards,210);
    assert.deepEqual(manifest.tabletop_simulator.map(g=>g.count),[69,69,69,3]);
    assert.deepEqual(manifest.screentop.map(g=>g.count),[100,100,10]);
    assert.equal(archive.file(/individual-cards\/card-\d+\.png$/).length,210);
    assert.equal(archive.file(/playingcards-io\/card-\d+\.png$/).length,210);
    const first=PNG.sync.read(await archive.file('individual-cards/card-001.png').async('nodebuffer'));
    const last=PNG.sync.read(await archive.file('individual-cards/card-210.png').async('nodebuffer'));
    assert.equal(first.width,336);assert.equal(first.height,480);
    assert.equal(last.width,336);assert.equal(last.height,480);
    assert.equal(pixel(first,0,0)[3],0);
    assert.equal(pixel(last,0,0)[3],0);
    assert.equal(await page.locator('#download').isVisible(),true);
    assert.deepEqual(errors,[],'Unexpected browser errors during stress test.');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('high-risk exports require explicit confirmation before allocating card canvases',
  {timeout:90000}, async()=>{
  const pdf=await PDFLib.PDFDocument.create();
  for(let i=0;i<10;i++){
    const p=pdf.addPage([700,700]);
    p.drawRectangle({x:0,y:0,width:700,height:700,color:PDFLib.rgb(.4,.6,.7)});
    p.setTrimBox(3,3,694,694);
  }
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'large-artwork.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    await page.locator('#dpi').fill('600');
    await page.locator('#dpi').dispatchEvent('change');
    await page.waitForFunction(()=>document.querySelector('#budgetSummary').textContent.includes('Risk: high'));
    let dialogSeen=false;
    page.once('dialog',async dialog=>{
      dialogSeen=true;
      assert.ok(dialog.message().includes('high browser memory risk'));
      await dialog.dismiss();
    });
    await page.locator('#export').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Export cancelled.'));
    assert.equal(dialogSeen,true);
    assert.equal(await page.locator('#download').isHidden(),true);
    assert.equal(await page.locator('#export').isEnabled(),true);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('cancel after rendering begins, then retry a completed export', {timeout:180000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try {
    const page=await browser.newPage({acceptDownloads:true});
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);

    // Exercise the actual exporter, with cancellation issued during card 4.
    // This is deterministic and verifies cleanup rather than relying on timing.
    const check=await page.evaluate(async()=>{
      const controller=new AbortController(),progress=[];
      let renders=0;
      const fakePage={getViewport:()=>({width:180,height:252})};
      const fakeArt={numPages:100,getPage:async()=>fakePage};
      let errorName=null;
      try {
        await CardExporter.exportDeck({
          art:fakeArt,dimensions:(w,h)=>({cw:w,ch:h}),
          renderCard:async()=>{
            renders++;
            const canvas=document.createElement('canvas');
            canvas.width=180;canvas.height=252;
            const ctx=canvas.getContext('2d');
            ctx.fillStyle='#327ac2';ctx.fillRect(0,0,180,252);
            return canvas;
          },
          trimmedPdf:async()=>{throw Error('Cancelled deck reached trimmed PDF generation');},
          PDFLib,JSZip,CardLayout,CardQuantities,
          dpi:72,copies:1,quantityOverrides:'',useLastPageAsBack:false,trimMm:{},
          signal:controller.signal,
          onProgress:message=>{
            progress.push(message);
            if(message==='Rendering card 4 of 100')controller.abort();
          }
        });
      } catch(error) {errorName=error.name;}
      return {renders,errorName,progress};
    });
    assert.equal(check.errorName,'AbortError');
    assert.equal(check.renders,3,'Rendering should stop before card four');
    assert.ok(check.progress.includes('Export interrupted.'));

    // Exercise the visible Cancel button and confirm the export UI unlocks.
    await page.locator('#art').setInputFiles({
      name:'cancel-and-retry.pdf',mimeType:'application/pdf',buffer:await fixture(true)
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    await page.evaluate(()=>{
      window.__realCardExporter=CardExporter;
      window.CardExporter={...CardExporter,exportDeck:({signal})=>new Promise((resolve,reject)=>{
        signal.addEventListener('abort',()=>{
          const error=new Error('Export cancelled.');error.name='AbortError';reject(error);
        },{once:true});
      })};
    });
    await page.locator('#export').click();
    assert.equal(await page.locator('#cancel').isVisible(),true);
    await page.locator('#cancel').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Export cancelled. No file was created.');
    assert.equal(await page.locator('#cancel').isVisible(),false);
    assert.equal(await page.locator('#export').isEnabled(),true);
    assert.equal(await page.locator('#download').isVisible(),false);

    await page.evaluate(()=>{window.CardExporter=window.__realCardExporter;});
    const download=page.waitForEvent('download',{timeout:90000});
    await page.locator('#export').click();
    const archive=await JSZip.loadAsync(fs.readFileSync(await (await download).path()));
    assert.ok(archive.file('individual-cards/card-001.png'),'Retry must produce actual card assets.');
    assert.equal(await page.locator('#cancel').isVisible(),false);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('replacing valid artwork with a corrupt PDF clears stale export and recovers', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try {
    const page=await browser.newPage();
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'valid.pdf',mimeType:'application/pdf',buffer:await fixture(true)
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    assert.equal(await page.locator('#export').isEnabled(),true);

    await page.locator('#art').setInputFiles({
      name:'corrupt.pdf',mimeType:'application/pdf',buffer:Buffer.from('not a PDF')
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Cannot load artwork'));
    assert.equal(await page.locator('#export').isDisabled(),true);
    assert.equal(await page.locator('#prev').isDisabled(),true);
    assert.equal(await page.locator('#download').isVisible(),false);
    assert.match(await page.locator('#quantitySummary').textContent(),/Load artwork/);
    assert.equal(await page.locator('#page').textContent(),'No file');

    await page.locator('#art').setInputFiles({
      name:'restored.pdf',mimeType:'application/pdf',buffer:await fixture(true)
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    assert.equal(await page.locator('#export').isEnabled(),true);
    await page.locator('#art').setInputFiles([]);
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='Choose a PDF or card images to begin.');
    assert.equal(await page.locator('#export').isDisabled(),true,
      'Clearing the artwork picker must not retain the previous document.');
    assert.equal(await page.locator('#page').textContent(),'No file');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('selective exports omit unselected platform payloads and recover after changes', {timeout:180000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try {
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];page.on('pageerror',e=>errors.push(String(e)));
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'selective.pdf',mimeType:'application/pdf',buffer:await fixture(true)
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    await page.locator('#back').selectOption('last');
    await page.locator('#dpi').fill('120');
    await page.locator('#dpi').dispatchEvent('change');
    for(const name of ['core','tabletop_playground','tabletopia','playingcards_io',
      'screentop','board_game_arena','virtualtabletop_io'])
      if(name==='core')await setOutput(page,'target_core',false);
      else await page.locator('#target_'+name).uncheck();
    assert.equal(await page.locator('#export').isEnabled(),true);
    assert.equal(await page.locator('#download').isHidden(),true);
    let download=page.waitForEvent('download',{timeout:80000});
    await page.locator('#export').click();
    let zip=await JSZip.loadAsync(fs.readFileSync(await (await download).path()),{checkCRC32:true});
    let manifest=JSON.parse(await zip.file('manifest.json').async('string'));
    assert.deepEqual(manifest.selected_targets,['tabletop_simulator']);
    assert.ok(zip.file('tabletop-simulator/deck-01.png'));
    assert.ok(zip.file('tabletop-simulator/back.png'));
    for(const absent of ['trimmed-cards.pdf','contact-sheet.pdf',
      'individual-cards/card-001.png','platform-assets/card-001.png',
      'playingcards-io/card-00001.png','screentop/cards-01.png',
      'tabletop-playground/cards-01.png','tabletopia/back.png',
      'board-game-arena/back.png','virtualtabletop-io/back.png'])
      assert.equal(zip.file(absent),null,'Unexpected payload: '+absent);

    await page.locator('#target_tabletop_simulator').uncheck();
    assert.equal(await page.locator('#export').isDisabled(),true,
      'Export must require one selected target.');
    await setOutput(page,'target_core',true);
    assert.equal(await page.locator('#export').isEnabled(),true);
    download=page.waitForEvent('download',{timeout:80000});
    await page.locator('#export').click();
    zip=await JSZip.loadAsync(fs.readFileSync(await (await download).path()),{checkCRC32:true});
    manifest=JSON.parse(await zip.file('manifest.json').async('string'));
    assert.deepEqual(manifest.selected_targets,['core']);
    assert.ok(zip.file('individual-cards/card-001.png'));
    assert.ok(zip.file('trimmed-cards.pdf'));
    assert.ok(zip.file('contact-sheet.pdf'));
    assert.equal(zip.file('tabletop-simulator/deck-01.png'),null);
    assert.equal(zip.file('tabletop-playground/cards-01.png'),null);

    await setOutput(page,'target_core',false);
    await page.locator('#target_tabletopia').check();
    download=page.waitForEvent('download',{timeout:80000});
    await page.locator('#export').click();
    zip=await JSZip.loadAsync(fs.readFileSync(await (await download).path()),{checkCRC32:true});
    manifest=JSON.parse(await zip.file('manifest.json').async('string'));
    assert.deepEqual(manifest.selected_targets,['tabletopia']);
    assert.ok(zip.file('individual-cards/card-001.png'),
      'Tabletopia must retain the unique front images referred to by its quantity map.');
    assert.ok(zip.file('tabletopia/card-map.csv'));
    assert.ok(zip.file('tabletopia/back.png'));
    assert.equal(zip.file('individual-cards/shared-back.png'),null,
      'A platform-only deck must not encode an unrequested print-resolution back');
    assert.equal(zip.file('trimmed-cards.pdf'),null);
    assert.equal(zip.file('platform-assets/card-001.png'),null);
    assert.equal(zip.file('playingcards-io/card-00001.png'),null);
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});


test('imports a numbered PNG deck with named shared back and accurate 300-pixel geometry',
  {timeout:180000},async()=>{
  const server=await serve();
  const browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    function png(color){
      const img=new PNG({width:825,height:1125});
      for(let i=0;i<img.data.length;i+=4)img.data.set([...color,255],i);
      return PNG.sync.write(img);
    }
    // Deliberately unsorted: card-2 must precede card-10 and back.png goes last.
    await page.locator('#art').setInputFiles([
      {name:'card-10.png',mimeType:'image/png',buffer:png([220,20,20])},
      {name:'back.png',mimeType:'image/png',buffer:png([30,30,220])},
      {name:'card-2.png',mimeType:'image/png',buffer:png([20,210,20])}
    ]);
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('The Game Crafter poker image dimensions'),
      null,{timeout:30000});
    assert.equal(await page.locator('#back').inputValue(),'last');
    assert.equal(Number(await page.locator('#left').inputValue()),3.175);
    assert.match(await page.locator('#status').textContent(),/The Game Crafter poker image dimensions/);
    for(const box of await page.locator('.target-grid input').all())
      if(await box.getAttribute('id')!=='target_core')await box.uncheck();
    await page.locator('#dpi').fill('144');
    await page.locator('#dpi').dispatchEvent('change');
    const download=page.waitForEvent('download',{timeout:120000});
    await page.locator('#export').click();
    const zip=await JSZip.loadAsync(fs.readFileSync(await (await download).path()),{checkCRC32:true});
    const manifest=JSON.parse(await zip.file('manifest.json').async('string'));
    assert.equal(manifest.faces,2);
    assert.equal(manifest.has_shared_back,true);
    assert.equal(manifest.selected_targets.join(','),'core');
    const first=PNG.sync.read(await zip.file('individual-cards/card-001.png').async('nodebuffer'));
    const second=PNG.sync.read(await zip.file('individual-cards/card-002.png').async('nodebuffer'));
    const back=PNG.sync.read(await zip.file('individual-cards/shared-back.png').async('nodebuffer'));
    assert.equal(first.width,360);
    assert.equal(first.height,504);
    assert.ok(pixel(first,180,252)[1]>180,'card-2.png should be the first face');
    assert.ok(pixel(second,180,252)[0]>180,'card-10.png should be the second face');
    assert.ok(pixel(back,180,252)[2]>180,'named back.png should be the shared back');
    assert.equal(pixel(first,0,0)[3],0,'PNG corner should remain transparent');
    const pdf=await PDFLib.PDFDocument.load(await zip.file('trimmed-cards.pdf').async('uint8array'));
    assert.equal(pdf.getPageCount(),3);
    assert.ok(Math.abs(pdf.getPage(0).getWidth()-180)<.01);
    assert.ok(Math.abs(pdf.getPage(0).getHeight()-252)<.01);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});



test('JPEG EXIF orientation 6 rotates image pixels and accepts an upright common back',
  {timeout:180000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    async function jpeg(width,height,quadrants){
      const encoded=await page.evaluate(({width,height,quadrants})=>{
        const c=document.createElement('canvas');c.width=width;c.height=height;
        const ctx=c.getContext('2d');
        const colors=quadrants?['#ee1010','#10d010','#1010ee','#eeee10']:
          ['#f08820','#f08820','#f08820','#f08820'];
        for(let n=0;n<4;n++){
          ctx.fillStyle=colors[n];
          ctx.fillRect((n%2)*width/2,Math.floor(n/2)*height/2,width/2,height/2);
        }
        return c.toDataURL('image/jpeg',.98).split(',')[1];
      },{width,height,quadrants});
      return Buffer.from(encoded,'base64');
    }
    // EXIF orientation=6: stored 600x400 landscape displays as 400x600.
    const stored=await jpeg(600,400,true),app1=Buffer.alloc(32);
    app1.set([69,120,105,102,0,0],0);
    app1.write('II',6,'ascii');
    app1.writeUInt16LE(42,8);
    app1.writeUInt32LE(8,10);
    app1.writeUInt16LE(1,14);
    app1.writeUInt16LE(0x112,16);
    app1.writeUInt16LE(3,18);
    app1.writeUInt32LE(1,20);
    app1.writeUInt16LE(6,24);
    const rotated=Buffer.concat([stored.subarray(0,2),Buffer.from([255,225,0,34]),
      app1,stored.subarray(2)]);
    await page.locator('#art').setInputFiles([
      {name:'card-1.jpg',mimeType:'image/jpeg',buffer:rotated},
      {name:'back.jpg',mimeType:'image/jpeg',buffer:await jpeg(400,600,false)}
    ]);
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes(
      'image cards loaded'),null,{timeout:30000});
    assert.equal(await page.locator('#back').inputValue(),'last');
    for(const id of ['left','right','top','bottom','radius'])
      await page.locator('#'+id).fill('0');
    await page.locator('#dpi').fill('72');
    for(const box of await page.locator('.target-grid input').all())
      if(await box.getAttribute('id')!=='target_core')await box.uncheck();
    const wait=page.waitForEvent('download',{timeout:120000});
    await page.locator('#export').click();
    const zip=await JSZip.loadAsync(fs.readFileSync(await (await wait).path()),{checkCRC32:true});
    const face=PNG.sync.read(await zip.file('individual-cards/card-001.png').async('nodebuffer'));
    assert.deepEqual([face.width,face.height],[96,144],
      'EXIF rotation must swap visible pixel dimensions without stretching.');
    const tl=pixel(face,24,36),tr=pixel(face,72,36);
    const bl=pixel(face,24,108),br=pixel(face,72,108);
    assert.ok(tl[2]>150&&tl[0]<100,'Source bottom-left blue should become displayed top-left');
    assert.ok(tr[0]>150&&tr[1]<100,'Source top-left red should become displayed top-right');
    assert.ok(bl[0]>140&&bl[1]>140,'Source bottom-right yellow should become displayed bottom-left');
    assert.ok(br[1]>140&&br[0]<100,'Source top-right green should become displayed bottom-right');
    const back=PNG.sync.read(await zip.file('individual-cards/shared-back.png').async('nodebuffer'));
    assert.deepEqual([back.width,back.height],[96,144]);
    const pdf=await PDFLib.PDFDocument.load(await zip.file('trimmed-cards.pdf').async('uint8array'));
    assert.equal(pdf.getPageCount(),2);
    assert.ok(Math.abs(pdf.getPage(0).getWidth()-96)<.001);
    assert.ok(Math.abs(pdf.getPage(0).getHeight()-144)<.001);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('calibrates a template chosen during a slow artwork load, but respects intervening edits',
  {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try{
    const page=await browser.newPage();
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.evaluate(()=>{
      const original=File.prototype.arrayBuffer;
      File.prototype.arrayBuffer=function(...args){
        if(!this.name.startsWith('delayed-'))return original.apply(this,args);
        return new Promise((resolve,reject)=>{
          window.__releaseArtwork=()=>{window.__releaseArtwork=null;return original.apply(this,args).then(resolve,reject);};
        });
      };
    });
    const cut=await PDFLib.PDFDocument.create(),p=cut.addPage([240,340]);
    p.setTrimBox(18,18,204,304);
    await page.locator('#art').setInputFiles({
      name:'delayed-art.pdf',mimeType:'application/pdf',buffer:await fixture(false)
    });
    await page.waitForFunction(()=>typeof window.__releaseArtwork==='function');
    await page.locator('#template').setInputFiles({
      name:'correct-template.pdf',mimeType:'application/pdf',buffer:Buffer.from(await cut.save())
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes(
      'Template loaded. Choose artwork'),null,{timeout:15000});
    await page.evaluate(()=>window.__releaseArtwork());
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes(
      'Applied explicit matching template TrimBox'),null,{timeout:15000});
    assert.ok(Math.abs(Number(await page.locator('#left').inputValue())-18/72*25.4)<.001,
      'Finishing a delayed artwork import should resume calibration after template load.');

    // In the same race, a typed measurement must take precedence over the
    // template suggestion, even if the artwork has not finished decoding.
    await page.locator('#art').setInputFiles({
      name:'delayed-second.pdf',mimeType:'application/pdf',buffer:await fixture(false)
    });
    await page.waitForFunction(()=>typeof window.__releaseArtwork==='function'&&
      document.querySelector('#status').textContent.includes('3 PDF pages loaded.')===false);
    await page.locator('#left').fill('8');
    await page.evaluate(()=>window.__releaseArtwork());
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes(
      'PDF pages loaded'),null,{timeout:15000});
    assert.equal(Number(await page.locator('#left').inputValue()),8,
      'An intervening manual trim edit must suppress automatic recalibration.');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

// Regression: a slow previously selected PDF must never replace a newer
// template or silently restore its trim settings after a late file read.
test('rapid template replacement ignores a late PDF file read', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try{
    const page=await browser.newPage();
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'art-no-trim.pdf',mimeType:'application/pdf',buffer:await fixture(false)
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('No explicit TrimBox'));
    async function templatePdf(inset){
      const doc=await PDFLib.PDFDocument.create(),p=doc.addPage([240,340]);
      p.drawRectangle({x:0,y:0,width:240,height:340,color:PDFLib.rgb(1,1,1)});
      p.setTrimBox(inset,inset,240-2*inset,340-2*inset);
      return Buffer.from(await doc.save());
    }
    await page.evaluate(()=>{
      // PDF.js exposes getDocument through a read-only module export in both
      // browser engines, so assigning pdfjsLib.getDocument cannot delay it.
      // Stall the actual File read instead, which exercises the same
      // stale-selection boundary without a nonfunctional mock.
      const original=File.prototype.arrayBuffer;
      File.prototype.arrayBuffer=function(...args){
        const promise=original.apply(this,args);
        if(this.name!=='old.pdf')return promise;
        return new Promise((resolve,reject)=>{
          window.__releaseOldTemplate=()=>promise.then(resolve,reject);
        });
      };
    });
    await page.locator('#template').setInputFiles({
      name:'old.pdf',mimeType:'application/pdf',buffer:await templatePdf(5)
    });
    await page.waitForFunction(()=>typeof window.__releaseOldTemplate==='function');
    assert.equal(await page.locator('#export').isDisabled(),true,
      'An in-flight template replacement must disable exporting.');
    await page.locator('#template').setInputFiles({
      name:'new.pdf',mimeType:'application/pdf',buffer:await templatePdf(20)
    });
    await page.waitForFunction(()=>
      document.querySelector('#status').textContent.includes('Applied explicit matching template TrimBox'));
    const newInset=20/72*25.4;
    assert.ok(Math.abs(Number(await page.locator('#left').inputValue())-newInset)<.001);
    await page.evaluate(()=>window.__releaseOldTemplate());
    await page.waitForTimeout(300);
    assert.ok(Math.abs(Number(await page.locator('#left').inputValue())-newInset)<.001,
      'Old template completion must not overwrite the new trim geometry.');
    assert.doesNotMatch(await page.locator('#status').textContent(),/Template:|Preview:/);
    await page.locator('#mode').click();
    await page.locator('#mode').click();
    await page.waitForFunction(()=>document.querySelector('#page').textContent.includes('Template'));
    assert.equal(await page.locator('#page').textContent(),'Template 1 / 1');
  } finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('obsolete cutline detection cannot overwrite a newer template or manual adjustment',
  {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try{
    const page=await browser.newPage();
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'no-trim.pdf',mimeType:'application/pdf',buffer:await fixture(false)
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('No explicit TrimBox'));
    async function templatePdf(inset){
      const doc=await PDFLib.PDFDocument.create(),p=doc.addPage([240,340]);
      p.setTrimBox(inset,inset,240-2*inset,340-2*inset);
      return Buffer.from(await doc.save());
    }
    await page.evaluate(()=>{
      const real=PDFLib.PDFDocument.load;
      let hold=true;
      PDFLib.PDFDocument.load=function(...args){
        const promise=real.apply(this,args);
        if(!hold)return promise;
        hold=false;
        return new Promise((resolve,reject)=>{
          window.__releaseOldDetector=()=>promise.then(resolve,reject);
        });
      };
    });
    await page.locator('#template').setInputFiles({
      name:'old-detection.pdf',mimeType:'application/pdf',buffer:await templatePdf(5)
    });
    await page.waitForFunction(()=>typeof window.__releaseOldDetector==='function');
    await page.locator('#template').setInputFiles({
      name:'new-detection.pdf',mimeType:'application/pdf',buffer:await templatePdf(18)
    });
    await page.waitForFunction(()=>
      document.querySelector('#status').textContent.includes('Applied explicit matching template TrimBox'));
    const freshInset=18/72*25.4;
    assert.ok(Math.abs(Number(await page.locator('#left').inputValue())-freshInset)<.001);
    await page.evaluate(()=>window.__releaseOldDetector());
    await page.waitForTimeout(250);
    assert.ok(Math.abs(Number(await page.locator('#left').inputValue())-freshInset)<.001);

    // Delay a manually requested detection, then edit the bleed field.
    await page.evaluate(()=>{
      const real=PDFLib.PDFDocument.load;
      let held=false;
      PDFLib.PDFDocument.load=function(...args){
        const promise=real.apply(this,args);
        if(held)return promise;
        held=true;
        return new Promise((resolve,reject)=>{
          window.__releaseManualDetector=()=>promise.then(resolve,reject);
        });
      };
    });
    await page.locator('#detect').click();
    await page.waitForFunction(()=>typeof window.__releaseManualDetector==='function');
    // Dispatch input but NOT change: the user is still typing on a mobile
    // keyboard, and the detector must not overwrite the uncommitted edit.
    await page.evaluate(()=>{
      const input=document.querySelector('#left');
      input.value='8';
      input.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await page.evaluate(()=>window.__releaseManualDetector());
    await page.waitForTimeout(250);
    assert.equal(Number(await page.locator('#left').inputValue()),8,
      'Typing without blur must invalidate a pending automatic calculation.');

    // Starting a ZIP export must also invalidate any detector launched just
    // beforehand, so every exported card retains the same user-selected trim.
    await page.locator('#dpi').fill('72');
    await page.locator('#dpi').dispatchEvent('change');
    for(const option of await page.locator('.target-grid input').all())
      if(await option.getAttribute('id')!=='target_core')await option.uncheck();
    await page.evaluate(()=>{
      const real=PDFLib.PDFDocument.load;
      let held=false;
      PDFLib.PDFDocument.load=function(...args){
        const promise=real.apply(this,args);
        if(held)return promise;
        held=true;
        return new Promise((resolve,reject)=>{
          window.__releaseExportDetector=()=>promise.then(resolve,reject);
        });
      };
    });
    await page.locator('#detect').click();
    await page.waitForFunction(()=>typeof window.__releaseExportDetector==='function');
    const download=page.waitForEvent('download',{timeout:60000});
    await page.locator('#export').click();
    await page.evaluate(()=>window.__releaseExportDetector());
    const zip=await JSZip.loadAsync(fs.readFileSync(await (await download).path()),{checkCRC32:true});
    assert.equal(Number(await page.locator('#left').inputValue()),8,
      'A detection that finishes during ZIP export must not rewrite trim.');
    const exported=await PDFLib.PDFDocument.load(await zip.file('trimmed-cards.pdf').async('uint8array'));
    assert.ok(Math.abs(exported.getPage(0).getWidth()-
      (240-(8+Number(await page.locator('#right').inputValue()))*72/25.4))<.01,
      'The PDF must use the trim frozen at export start.');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('repository PDF fixtures validate real page boxes and reject mixed deck sizes before encoding',
  {timeout:180000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try {
    const page=await browser.newPage({acceptDownloads:true});
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#dpi').fill('72');
    for(const option of await page.locator('.target-grid input').all())
      if(await option.getAttribute('id')!=='target_core')await option.uncheck();
    await page.locator('#radius').fill('0');
    await page.evaluate(()=>{
      window.__encoded=0;
      const original=HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob=function(...args){
        window.__encoded++;
        return original.apply(this,args);
      };
    });
    const known=[
      {file:'05-pdf-variations/all-distinct-page-boxes.pdf',
        size:[186,262],insets:[17,17,17,17]},
      // The visible CropBox is [21,29,245,330], NOT the wider MediaBox.
      {file:'05-pdf-variations/nonzero-mediabox-origin.pdf',
        size:[196,272],insets:[14,14,15,14]}
    ];
    for(const fixtureInfo of known){
      const file=path.join(root,'test-fixtures',fixtureInfo.file);
      await page.locator('#art').setInputFiles({
        name:path.basename(file),mimeType:'application/pdf',buffer:fs.readFileSync(file)
      });
      await page.waitForFunction(()=>
        document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
      const measured=await Promise.all(['left','right','top','bottom'].map(
        id=>page.locator('#'+id).inputValue().then(Number)));
      for(let i=0;i<4;i++)
        assert.ok(Math.abs(measured[i]-fixtureInfo.insets[i]*25.4/72)<.001,
          fixtureInfo.file+' inset '+i+': '+measured[i]);
      const download=page.waitForEvent('download',{timeout:60000});
      await page.locator('#export').click();
      const archive=fs.readFileSync(await (await download).path());
      const zip=await JSZip.loadAsync(archive,{checkCRC32:true});
      const pdfBytes=await zip.file('trimmed-cards.pdf').async('uint8array');
      const pdf=await PDFLib.PDFDocument.load(pdfBytes);
      assert.equal(pdf.getPageCount(),1);
      assert.ok(Math.abs(pdf.getPage(0).getWidth()-fixtureInfo.size[0])<.001);
      assert.ok(Math.abs(pdf.getPage(0).getHeight()-fixtureInfo.size[1])<.001);
      const png=PNG.sync.read(await zip.file('individual-cards/card-001.png').async('nodebuffer'));
      assert.deepEqual([png.width,png.height],fixtureInfo.size);
      const rendered=await page.evaluate(async pdfData=>{
        const doc=await pdfjsLib.getDocument({data:Uint8Array.from(pdfData)}).promise;
        try{
          const p=await doc.getPage(1),v=p.getViewport({scale:1});
          const canvas=document.createElement('canvas');
          canvas.width=Math.round(v.width);canvas.height=Math.round(v.height);
          const ctx=canvas.getContext('2d',{willReadFrequently:true});
          await p.render({canvasContext:ctx,viewport:v}).promise;
          const coords=[[.2,.2],[.5,.5],[.8,.8]];
          return coords.map(([x,y])=>{
            const at=ctx.getImageData(Math.floor(x*canvas.width),Math.floor(y*canvas.height),1,1).data;
            return Array.from(at);
          });
        }finally{await doc.destroy();}
      },Array.from(pdfBytes));
      for(const [index,point] of [[.2,.2],[.5,.5],[.8,.8]].entries()){
        const a=pixel(png,point[0]*png.width,point[1]*png.height);
        for(let k=0;k<3;k++)
          assert.ok(Math.abs(a[k]-rendered[index][k])<85,
            fixtureInfo.file+' raster/vector misalignment at point '+index+' channel '+k);
      }
    }
    // The pre-existing eight-page mixed-size PDF must fail before generating
    // a single image, rather than rendering seven pages and then failing.
    await page.locator('#art').setInputFiles({
      name:'mixed-size-pages.pdf',mimeType:'application/pdf',
      buffer:fs.readFileSync(path.join(root,'test-fixtures/02-card-sizes/mixed-size-pages.pdf'))
    });
    await page.waitForFunction(()=>!document.querySelector('#export').disabled);
    await page.evaluate(()=>window.__encoded=0);
    await page.locator('#export').click();
    await page.waitForFunction(()=>
      document.querySelector('#status').textContent.includes('different finished dimensions'));
    assert.equal(await page.evaluate(()=>window.__encoded),0,
      'Mixed page sizes must fail before rendering or image encoding.');
    assert.equal(await page.locator('#download').isHidden(),true);
    // 180.0 and 180.2 points produce identical 180-pixel PNG widths at
    // 72 dpi. The physical PDF dimensions must still fail preflight.
    const nearMatch=await PDFLib.PDFDocument.create();
    nearMatch.addPage([180,252]);
    nearMatch.addPage([180.2,252]);
    await page.locator('#art').setInputFiles({
      name:'subpixel-mixed-size.pdf',mimeType:'application/pdf',
      buffer:Buffer.from(await nearMatch.save())
    });
    // Source readiness is indicated by the new two-page preview and export
    // button, not a transient status sentence that auto-detection may replace.
    await page.waitForFunction(()=>
      document.querySelector('#page').textContent.includes(' / 2')&&
      !document.querySelector('#export').disabled);
    for(const id of ['left','right','top','bottom'])
      await page.locator('#'+id).fill('0');
    await page.evaluate(()=>window.__encoded=0);
    await page.locator('#export').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Card 2 has different finished dimensions'));
    assert.equal(await page.evaluate(()=>window.__encoded),0,
      'Subpixel PDF page mismatch must fail before any PNG encoding.');
    assert.equal(await page.locator('#download').isHidden(),true);
  }finally{
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('oversized manufacturer image is rejected before Image decoding or object URL allocation', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try{
    const page=await browser.newPage();
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.evaluate(()=>{
      window.__templateUrls=0;
      const original=URL.createObjectURL.bind(URL);
      URL.createObjectURL=(...args)=>{window.__templateUrls++;return original(...args);};
    });
    const bomb=Buffer.alloc(34);
    Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]).copy(bomb);
    bomb.writeUInt32BE(60000,16);bomb.writeUInt32BE(60000,20);
    await page.locator('#template').setInputFiles({
      name:'giant-dieline.png',mimeType:'image/png',buffer:bomb
    });
    await page.waitForFunction(()=>
      document.querySelector('#status').textContent.includes('50-million-pixel limit'));
    assert.equal(await page.evaluate(()=>window.__templateUrls),0,
      'A malicious template must not reach createObjectURL or Image decoding');
    assert.equal(await page.locator('#detectOutline').isEnabled(),true,
      'An invalid template must leave the interface usable');
    const good=new PNG({width:24,height:32});
    good.data.fill(255);
    await page.locator('#template').setInputFiles({
      name:'ordinary-template.png',mimeType:'image/png',buffer:PNG.sync.write(good)
    });
    await page.waitForFunction(()=>
      document.querySelector('#status').textContent.includes('Template loaded. Choose artwork'));
    assert.equal(await page.evaluate(()=>window.__templateUrls),1,
      'Recovery must use the actual image-preview pipeline');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('blank trim fields must not become zero or leave a stale finished export',
  {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try {
    const page=await browser.newPage({acceptDownloads:true});
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'trimmed.pdf',mimeType:'application/pdf',buffer:await fixture(true)
    });
    await page.waitForFunction(()=>
      document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    for(const option of await page.locator('.target-grid input').all())
      if(await option.getAttribute('id')!=='target_core')await option.uncheck();
    await page.locator('#dpi').fill('72');
    await page.locator('#radius').fill('4');
    assert.equal(await page.locator('#export').isEnabled(),true);

    const download=page.waitForEvent('download',{timeout:60000});
    await page.locator('#export').click();
    const zip=await JSZip.loadAsync(fs.readFileSync(await (await download).path()),{checkCRC32:true});
    assert.ok(zip.file('trimmed-cards.pdf'));
    await page.waitForFunction(()=>!document.querySelector('#download').hidden);

    // Clearing a field is not permission to use zero bleed or square corners.
    // This is especially important with touch keyboards, where empty fields
    // can remain focused and the "change" event has not fired yet.
    for(const id of ['left','right','top','bottom','radius']){
      const control=page.locator('#'+id),original=await control.inputValue();
      assert.ok(original.length>0,'Expected an initial measurement for '+id);
      await control.fill('');
      assert.equal(await page.locator('#export').isDisabled(),true,
        'Missing '+id+' must block all card exports');
      assert.match(await page.locator('#budgetSummary').textContent(),
        /Invalid trim or corner radius/,
        'Missing '+id+' must produce a visible preflight error');
      assert.equal(await page.locator('#download').isHidden(),true,
        'A previously generated ZIP must be invalidated when '+id+' is cleared');
      await control.fill(original);
      assert.equal(await page.locator('#export').isEnabled(),true,
        'Restoring '+id+' must permit export again');
    }
    const retry=page.waitForEvent('download',{timeout:60000});
    await page.locator('#export').click();
    assert.ok(await (await retry).path(),'Restored measurements must still export');
  } finally {
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('tall PDF never allocates an unbounded Safari preview in either view mode',
  {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try{
    const page=await browser.newPage();
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    const doc=await PDFLib.PDFDocument.create(),tall=doc.addPage([180,14000]);
    tall.drawRectangle({x:0,y:0,width:180,height:14000,color:PDFLib.rgb(.1,.4,.7)});
    const failures=[];
    page.on('pageerror',error=>failures.push(error.message));
    await page.locator('#art').setInputFiles({
      name:'tall-print-sheet.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())
    });
    for(const [view,label] of [[0,'Finished card 1 / 1'],[1,'Source 1 / 1']]){
      if(view)await page.locator('#mode').click();
      await page.waitForFunction(expected=>{
        const c=document.querySelector('#canvas');
        return document.querySelector('#page').textContent===expected&&c.width>0&&c.height>0;
      },label,{timeout:20000});
      const dims=await page.locator('#canvas').evaluate(c=>[c.width,c.height]);
      assert.ok(dims[0]<=850&&dims[1]<=1200,
        'A '+label+' preview exceeded 850 × 1200: '+dims.join(' × '));
    }
    assert.deepEqual(failures,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('Board Game Arena export falls back to PNG when Safari-style WebP encoding returns null',
  {timeout:180000},async()=>{
  const server=await serve();
  const browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try {
    const page=await browser.newPage({acceptDownloads:true});
    const libraries={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libraries))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.evaluate(()=>{
      const original=HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob=function(done,type,...args){
        if(type==='image/webp'){done(null);return;}
        return original.call(this,done,type,...args);
      };
    });
    await page.locator('#art').setInputFiles({
      name:'bga-encoder.pdf',mimeType:'application/pdf',buffer:await fixture(true)
    });
    await page.waitForFunction(()=>!document.querySelector('#export').disabled,
      null,{timeout:15000});
    for(const name of ['core','tabletop_simulator','tabletop_playground','tabletopia',
      'playingcards_io','screentop','virtualtabletop_io'])
      if(name==='core')await setOutput(page,'target_core',false);
      else await page.locator('#target_'+name).uncheck();
    await page.locator('#export').click();
    await page.waitForFunction(()=>!document.querySelector('#download').hidden,
      null,{timeout:120000});
    const bytes=Buffer.from(await page.evaluate(async()=>{
      const response=await fetch(document.querySelector('#download').href);
      return Array.from(new Uint8Array(await response.arrayBuffer()));
    }));
    const zip=await JSZip.loadAsync(bytes);
    const manifest=JSON.parse(await zip.file('manifest.json').async('string'));
    assert.deepEqual(manifest.selected_targets,['board_game_arena']);
    assert.equal(manifest.board_game_arena[0].file,'cards-01.png');
    const front=await zip.file('board-game-arena/cards-01.png').async('nodebuffer');
    assert.equal(front.subarray(1,4).toString('ascii'),'PNG');
    assert.equal(zip.file('board-game-arena/cards-01.webp'),null);
    assert.ok(zip.file('board-game-arena/back.png'));
    const css=await zip.file('board-game-arena/sprites.css').async('string');
    assert.match(css,/pnp-bga-face-1 \{[^\n]*img\/cards-01\.png/);
    assert.ok(!css.includes('cards-01.webp'));
    assert.equal(manifest.board_game_arena_css,'board-game-arena/sprites.css');
  } finally {
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('600-dpi shared back is bounded for platform-only decks without a redundant full-size PNG',
  {timeout:180000},async()=>{
  const server=await serve();
  const browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try {
    const page=await browser.newPage({acceptDownloads:true});
    const libraries={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libraries))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    // Regression: a bounded platform back must retain the entire original
    // artwork; placeholder labels must remain centered at large source sizes.
    const backGeometry=await page.evaluate(()=>{
      const source=document.createElement('canvas');
      source.width=2400;source.height=2700;
      const ctx=source.getContext('2d');
      ctx.fillStyle='#0044ff';ctx.fillRect(0,0,2400,2700);
      ctx.fillStyle='#ff1010';ctx.fillRect(2300,0,100,2700);
      const scaled=CardExporter.opaqueBack(source);
      const edge=Array.from(scaled.getContext('2d').getImageData(
        scaled.width-8,Math.floor(scaled.height/2),1,1).data);
      const placeholder=CardExporter.placeholderBack(3000,4000);
      const cx=Math.floor(placeholder.width*.3),cy=Math.floor(placeholder.height*.45);
      const area=placeholder.getContext('2d').getImageData(cx,cy,
        Math.floor(placeholder.width*.4),Math.floor(placeholder.height*.1));
      let labelPixels=0;
      for(let i=0;i<area.data.length;i+=4)
        if(area.data[i]>220&&area.data[i+1]>220&&area.data[i+2]>220)labelPixels++;
      const result={edge,labelPixels,placeholderWidth:placeholder.width,
        placeholderHeight:placeholder.height};
      source.width=source.height=0;scaled.width=scaled.height=0;
      placeholder.width=placeholder.height=0;
      return result;
    });
    assert.ok(backGeometry.edge[0]>180&&backGeometry.edge[2]<100,
      'Resized back lost the right edge of the original artwork');
    assert.ok(backGeometry.labelPixels>1000,
      'Large placeholder back must keep CARD BACK centered and visible');
    assert.equal(Math.max(backGeometry.placeholderWidth,backGeometry.placeholderHeight),2048);
    // Legacy acceptance scenarios exercise advanced controls explicitly.
    await openAdvancedSettings(page);
    await page.locator('#art').setInputFiles({
      name:'high-resolution-backs.pdf',mimeType:'application/pdf',buffer:await fixture(true)
    });
    await page.waitForFunction(()=>!document.querySelector('#export').disabled,null,{timeout:15000});
    await page.locator('#back').selectOption('last');
    await page.locator('#dpi').fill('600');
    for(const name of ['core','tabletop_playground','tabletopia','playingcards_io',
      'screentop','virtualtabletop_io'])
      if(name==='core')await setOutput(page,'target_core',false);
      else await page.locator('#target_'+name).uncheck();
    await page.evaluate(()=>{
      const original=HTMLCanvasElement.prototype.toBlob;
      window.__backEncodingSizes=[];
      HTMLCanvasElement.prototype.toBlob=function(callback,type,...args){
        window.__backEncodingSizes.push([this.width,this.height,type||'image/png']);
        return original.call(this,callback,type,...args);
      };
    });
    await page.locator('#export').click();
    await page.waitForFunction(()=>!document.querySelector('#download').hidden,null,{timeout:120000});
    const bytes=Buffer.from(await page.evaluate(async()=>{
      const response=await fetch(document.querySelector('#download').href);
      return Array.from(new Uint8Array(await response.arrayBuffer()));
    }));
    const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});
    const manifest=JSON.parse(await zip.file('manifest.json').async('string'));
    assert.deepEqual(manifest.selected_targets,['tabletop_simulator','board_game_arena']);
    assert.equal(zip.file('individual-cards/shared-back.png'),null);
    const back=PNG.sync.read(await zip.file('tabletop-simulator/back.png').async('nodebuffer'));
    assert.ok(back.width<=2048&&back.height<=2048);
    assert.equal(Math.max(back.width,back.height),2048);
    assert.equal(pixel(back,0,0)[3],255,'Platform back must remain opaque');
    const bga=PNG.sync.read(await zip.file('board-game-arena/back.png').async('nodebuffer'));
    assert.equal(bga.width,back.width);assert.equal(bga.height,back.height);
    const encodes=await page.evaluate(()=>window.__backEncodingSizes);
    assert.ok(!encodes.some(([w,h,type])=>w===1800&&h===2633&&type==='image/png'),
      'Platform-only back must not be encoded at 600-dpi full print resolution');
  } finally {
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});


function generatedCard(color) {
  const width=300,height=420,image=new PNG({width,height});
  for(let i=0;i<width*height;i++){
    const offset=i*4;
    image.data[offset]=color[0];
    image.data[offset+1]=color[1];
    image.data[offset+2]=color[2];
    image.data[offset+3]=255;
  }
  return PNG.sync.write(image);
}
async function openImportPage(page,server) {
  const libs={
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
  };
  for(const [url,file] of Object.entries(libs))await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
  await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
}
test('online tabletop export is discoverable, independently selectable and recoverable', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    assert.equal(await page.locator('#guided-advanced').evaluate(el=>el.open),false);
    assert.equal(await page.locator('#guided-online summary').textContent(),'Online tabletops (choose a platform)');
    assert.equal(await page.locator('#guided-task-picker').isVisible(),true);
    assert.equal(await page.locator('#export').textContent(),'Make finished cards');
    assert.deepEqual(await page.locator('#guided-online input[type=checkbox]').evaluateAll(
      els=>els.filter(el=>el.checked).map(el=>el.id)),[]);
    assert.equal(await page.locator('#guided-online').evaluate(el=>el.open),false);
    const advanced=await page.locator('#guided-advanced').boundingBox();
    const exportPanel=await page.locator('#guided-export').boundingBox();
    assert.ok(advanced.y<exportPanel.y,'Settings should come before export in visual order');
    await page.locator('#guided-online summary').click();
    await page.getByRole('button',{name:'Select all'}).click();
    assert.equal(await page.locator('#guided-online summary').textContent(),'Online tabletops (7 of 7 selected)');
    await page.getByRole('button',{name:'Clear all'}).click();
    assert.equal(await page.locator('#guided-online summary').textContent(),'Online tabletops (choose a platform)');
    // The online task remains selected, with no destination. Clearing online
    // services does not unexpectedly re-enable finished cards.
    assert.equal(await page.locator('#target_core').isChecked(),false);
    assert.equal(await page.locator('#export').textContent(),'Make digital files');
    await page.locator('#guided-task-picker [data-task="cards"]').click();
    assert.equal(await page.locator('#export').textContent(),'Make finished cards');
    await page.locator('#art').setInputFiles({
      name:'front.png',mimeType:'image/png',buffer:generatedCard([80,140,200])
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('image cards loaded'),null,{timeout:30000});
    // The first-run ZIP should contain finished cards, not seven unrelated services.
    let firstDownload=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    const coreZip=await JSZip.loadAsync(fs.readFileSync(await (await firstDownload).path()));
    assert.deepEqual(JSON.parse(await coreZip.file('manifest.json').async('string')).selected_targets,['core']);
    assert.ok(coreZip.file('individual-cards/card-001.png'));
    assert.equal(coreZip.file('tabletop-simulator/deck-01.png'),null);
    assert.equal(coreZip.file('tabletopia/back.png'),null);
    await setOutput(page,'target_core',false);
    assert.equal(await page.locator('#guided-online').evaluate(el=>el.open),true);
    assert.equal(await page.locator('#export').isDisabled(),true);
    assert.ok((await page.locator('#output-validation').textContent()).length>10,
      'A blocked output must explain the problem outside advanced settings');
    await setOutput(page,'make_digital',false);
    await page.locator('#target_tabletop_simulator').check();
    assert.equal(await page.locator('#make_digital').isChecked(),true,
      'Choosing an online destination should also enable digital export.');
    assert.equal(await page.locator('#export').textContent(),'Make online tabletop files');
    assert.equal(await page.locator('#guided-online summary').textContent(),'Online tabletops (1 of 7 selected)');
    assert.equal(await page.locator('#output-validation').textContent(),'');
    assert.equal(await page.locator('#export').isDisabled(),false);
    const waiting=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    const zip=await JSZip.loadAsync(fs.readFileSync(await (await waiting).path()));
    assert.ok(zip.file('tabletop-simulator/deck-01.png'));
    assert.equal(zip.file('individual-cards/card-001.png'),null);
    // Choosing individual cards from print-only mode should likewise turn on
    // digital output, without quietly selecting online services.
    await setOutput(page,'make_digital',false);
    await page.locator('#target_tabletop_simulator').uncheck();
    await setOutput(page,'target_core',true);
    assert.equal(await page.locator('#make_digital').isChecked(),true);
    assert.equal(await page.locator('#export').textContent(),'Make finished cards');
    assert.equal(await page.locator('#guided-online summary').textContent(),'Online tabletops (choose a platform)');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
test('guided workflow and ZIP deck import preserve natural ordering, shared back, and download', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];page.on('pageerror',err=>errors.push(String(err)));
    await openImportPage(page,server);
    assert.equal(await page.locator('#guided-advanced').evaluate(el=>el.open),false);
    assert.equal(await page.locator('#guided-source h2').textContent(),'1. Add your cards');
    assert.equal(await page.locator('#guided-preview h2').textContent(),'2. Check the cut');
    assert.equal(await page.locator('#guided-export h2').textContent(),'3. Make your cards');
    const archive=new JSZip();
    archive.file('cards/card-10.png',generatedCard([20,50,180]));
    archive.file('cards/back.png',generatedCard([190,30,50]));
    archive.file('cards/card-2.png',generatedCard([40,180,70]));
    const bytes=await archive.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
    await page.locator('#art').setInputFiles({name:'cards.zip',mimeType:'application/zip',buffer:bytes});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('image cards loaded'),null,{timeout:30000});
    assert.equal(await page.locator('#export').isDisabled(),false);
    assert.equal(await page.locator('#back').inputValue(),'last');
    assert.ok((await page.locator('#status').textContent()).includes('3 image cards'));
    assert.ok((await page.locator('#guided-status').textContent()).includes('Cards loaded'));
    // Explicitly use the advanced controls, without making the ordinary workflow noisy.
    await openAdvancedSettings(page);
    await page.locator('#dpi').fill('72');
    await page.locator('#dpi').dispatchEvent('change');
    for(const name of ['tabletop_simulator','tabletop_playground','tabletopia','playingcards_io','screentop','board_game_arena','virtualtabletop_io'])
      if(name==='core')await setOutput(page,'target_core',false);
      else await page.locator('#target_'+name).uncheck();
    const waiting=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    const actual=await JSZip.loadAsync(fs.readFileSync(await (await waiting).path()));
    const manifest=JSON.parse(await actual.file('manifest.json').async('string'));
    assert.equal(manifest.faces,2);
    assert.equal(manifest.has_shared_back,true);
    assert.ok(actual.file('individual-cards/card-001.png'));
    assert.ok(actual.file('individual-cards/shared-back.png'));
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
test('a print-only ZIP contains real nine-up duplex PDF sheets without digital exports', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    await setOutput(page,'make_digital',false);
    await setOutput(page,'make_print',true);
    assert.equal(await page.locator('#export').textContent(),'Make printable PDF');
    const archive=new JSZip();
    for(let i=1;i<=10;i++)archive.file('card-'+i+'.png',generatedCard([10+i*13,80,140]));
    archive.file('back.png',generatedCard([190,40,25]));
    const bytes=await archive.generateAsync({type:'nodebuffer'});
    await page.locator('#art').setInputFiles({name:'cards.zip',mimeType:'application/zip',buffer:bytes});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('image cards loaded'),null,{timeout:30000});
    assert.equal(await page.locator('#export').isDisabled(),false);
    assert.equal(await page.locator('#guided-advanced').evaluate(el=>el.open),false);
    const download=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    const actualDownload=await download;
    assert.equal(actualDownload.suggestedFilename(),'pnp-o-matic-nine-up.pdf');
    const pdfBytes=fs.readFileSync(await actualDownload.path());
    const result=await PDFLib.PDFDocument.load(pdfBytes);
    assert.equal(result.getPageCount(),4); // 2 front sheets + 2 mirrored back sheets
    for(const sheet of result.getPages()){
      assert.equal(sheet.getWidth(),612);
      assert.equal(sheet.getHeight(),792);
    }
    assert.equal(await page.locator('#preview-print').isVisible(),true);
    assert.match(await page.locator('#status').textContent(),/4 printable PDF pages/);
    // Inspect real rendered output, not just page dimensions or placement math.
    const samples=await page.evaluate(async bytes=>{
      const doc=await pdfjsLib.getDocument({data:new Uint8Array(bytes)}).promise;
      const sample=async(pageNo,x,y)=>{
        const sheet=await doc.getPage(pageNo),viewport=sheet.getViewport({scale:1});
        const canvas=document.createElement('canvas');
        canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        const context=canvas.getContext('2d');
        await sheet.render({canvasContext:context,viewport}).promise;
        const data=Array.from(context.getImageData(x,y,1,1).data);
        canvas.width=0;canvas.height=0;
        return data;
      };
      return {
        first:await sample(1,126,144),
        back:await sample(2,486,144),
        tenth:await sample(3,126,144)
      };
    },Array.from(pdfBytes));
    const close=(actual,expected)=>expected.forEach((value,i)=>
      assert.ok(Math.abs(actual[i]-value)<=10,'Unexpected printed color '+i+': '+actual));
    close(samples.first,[23,80,140]);
    close(samples.back,[190,40,25]);
    close(samples.tenth,[140,80,140]);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
test('folder import and unsupported ZIP error remain recoverable', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage();
    const errors=[];page.on('pageerror',err=>errors.push(String(err)));
    await openImportPage(page,server);
    const invalid=new JSZip();invalid.file('README.txt','not a card');
    await page.locator('#art').setInputFiles({name:'invalid.zip',mimeType:'application/zip',buffer:await invalid.generateAsync({type:'nodebuffer'})});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('ZIP has no supported card images'));
    assert.equal(await page.locator('#export').isDisabled(),true);
    assert.equal(await page.locator('#guided-status').getAttribute('data-state'),'error');
    // A webkitdirectory picker must receive a real directory path in Playwright.
    const directory=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pnp-cards-'));
    try{
      fs.writeFileSync(path.join(directory,'card-10.png'),generatedCard([10,10,100]));
      fs.writeFileSync(path.join(directory,'card-2.png'),generatedCard([10,100,10]));
      fs.writeFileSync(path.join(directory,'back.png'),generatedCard([100,10,10]));
      await page.locator('#folder').setInputFiles(directory);
      // Browser File objects can read from the selected directory lazily.
      // Keep the files alive until conversion and preview have completed.
      await page.waitForFunction(()=>{
        const status=document.querySelector('#status').textContent;
        return status.includes('image cards loaded')||status.includes('Cannot load artwork:');
      },null,{timeout:30000});
      const status=await page.locator('#status').textContent();
      assert.match(status,/3 image cards loaded/,status);
      assert.equal(await page.locator('#export').isDisabled(),false);
      assert.equal(await page.locator('#back').inputValue(),'last');
      assert.deepEqual(errors,[]);
    }finally{fs.rmSync(directory,{recursive:true,force:true});}
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('half-deck and alternating page imports produce distinct duplex backs', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    await page.locator('#art').setInputFiles(Array.from({length:5},(_,i)=>({
      name:'card-'+(i+1)+'.png',mimeType:'image/png',
      buffer:generatedCard([20+i*30,80,140])
    })));
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('image cards loaded'),null,{timeout:30000});
    await openAdvancedSettings(page);
    for(const [mode,red] of [['halves',110],['alternating',50]]){
      await page.locator('#print_pairing').selectOption(mode);
      assert.equal(await page.locator('#make_print').isChecked(),true);
      assert.equal(await page.locator('#make_digital').isChecked(),false);
      assert.match(await page.locator('#quantitySummary').textContent(),/3 cards across 3 faces/);
      assert.equal(await page.locator('#export').isDisabled(),false);
      const download=page.waitForEvent('download',{timeout:50000});
      await page.locator('#export').click();
      const result=await download,bytes=fs.readFileSync(await result.path());
      assert.match(result.suggestedFilename(),/nine-up\.pdf$/);
      assert.equal((await PDFLib.PDFDocument.load(bytes)).getPageCount(),2);
      const pixel=await page.evaluate(async data=>{
        const doc=await pdfjsLib.getDocument({data:new Uint8Array(data)}).promise;
        const sheet=await doc.getPage(2),viewport=sheet.getViewport({scale:1});
        const cv=document.createElement('canvas');
        cv.width=Math.ceil(viewport.width);cv.height=Math.ceil(viewport.height);
        const ctx=cv.getContext('2d');await sheet.render({canvasContext:ctx,viewport}).promise;
        const out=Array.from(ctx.getImageData(486,144,1,1).data);
        cv.width=0;cv.height=0;await doc.destroy();return out;
      },Array.from(bytes));
      assert.ok(Math.abs(pixel[0]-red)<15,mode+' back was incorrect: '+pixel);
      assert.ok(Math.abs(pixel[1]-80)<12,mode+' back was incorrect: '+pixel);
    }
    await setOutput(page,'make_print',false);
    await setOutput(page,'make_digital',true);
    assert.equal(await page.locator('#back').isDisabled(),true,
      'A paired digital deck must not offer an unrelated shared-back selector.');
    await page.locator('#print_pairing').selectOption('shared');
    assert.equal(await page.locator('#back').isDisabled(),false,
      'Returning to shared page order must restore the common-back selector.');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('separate front and back PDFs print correctly and preserve blank unmatched backs', {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await openImportPage(page,server);
    const makePdf=async colors=>{
      const doc=await PDFLib.PDFDocument.create();
      for(const rgb of colors){
        const sheet=doc.addPage([180,252]);
        sheet.drawRectangle({x:0,y:0,width:180,height:252,color:PDFLib.rgb(...rgb)});
      }
      return Buffer.from(await doc.save());
    };
    await page.locator('#art').setInputFiles({name:'fronts.pdf',mimeType:'application/pdf',
      buffer:await makePdf([[.2,.3,.7],[.3,.8,.2],[.7,.2,.2]])});
    await page.waitForFunction(()=>document.querySelector('#page').textContent.includes('/ 3'),null,{timeout:20000});
    assert.equal(await page.locator('#separate-backs').evaluate(el=>el.open),false);
    await page.locator('#separate-backs').evaluate(el=>{el.open=true;});
    await page.locator('#backArt').setInputFiles({name:'backs.pdf',mimeType:'application/pdf',
      buffer:await makePdf([[.9,.8,.1],[.6,.2,.8]])});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('3 fronts and 2 back page(s) loaded'),null,{timeout:20000});
    assert.equal(await page.locator('#print_pairing').inputValue(),'separate');
    assert.equal(await page.locator('#page').textContent(),'Front 1 / 3');
    await page.locator('#next').click();
    await page.locator('#next').click();
    await page.locator('#next').click();
    await page.waitForFunction(()=>document.querySelector('#page').textContent==='Back 1 / 2');
    assert.equal(await page.locator('#make_print').isChecked(),true);
    assert.equal(await page.locator('#make_digital').isChecked(),false);
    assert.equal(await page.locator('#make_digital').isDisabled(),false);
    assert.match(await page.locator('#quantitySummary').textContent(),/3 cards across 3 faces/);
    assert.equal(await page.locator('#export').isDisabled(),false);
    const dl=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    const data=fs.readFileSync(await (await dl).path());
    assert.equal((await PDFLib.PDFDocument.load(data)).getPageCount(),2);
    const colors=await page.evaluate(async bytes=>{
      const doc=await pdfjsLib.getDocument({data:new Uint8Array(bytes)}).promise;
      const sheet=await doc.getPage(2),vp=sheet.getViewport({scale:1});
      const cv=document.createElement('canvas');cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
      const ctx=cv.getContext('2d');await sheet.render({canvasContext:ctx,viewport:vp}).promise;
      const sample=x=>Array.from(ctx.getImageData(x,144,1,1).data);
      const out=[sample(486),sample(306),sample(126)];
      cv.width=0;cv.height=0;await doc.destroy();return out;
    },Array.from(data));
    assert.ok(colors[0][0]>200&&colors[0][1]>170&&colors[0][2]<80,'First back lost its artwork: '+colors[0]);
    assert.ok(colors[1][0]>120&&colors[1][2]>150,'Second back lost its artwork: '+colors[1]);
    assert.ok(colors[2][0]>245&&colors[2][1]>245&&colors[2][2]>245,'Unmatched back should be blank: '+colors[2]);
    assert.equal(await page.locator('#repeatBackSequence').isVisible(),true);
    await page.locator('#repeatBackSequence').click();
    assert.equal(await page.locator('#repeatBackSequence').isVisible(),false);
    const repeatedDownload=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    const repeatedBytes=fs.readFileSync(await (await repeatedDownload).path());
    const repeatedColor=await page.evaluate(async bytes=>{
      const doc=await pdfjsLib.getDocument({data:new Uint8Array(bytes)}).promise;
      const sheet=await doc.getPage(2),vp=sheet.getViewport({scale:1});
      const cv=document.createElement('canvas');cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
      const ctx=cv.getContext('2d');await sheet.render({canvasContext:ctx,viewport:vp}).promise;
      const color=Array.from(ctx.getImageData(126,144,1,1).data);
      cv.width=0;cv.height=0;await doc.destroy();return color;
    },Array.from(repeatedBytes));
    assert.ok(repeatedColor[0]>200&&repeatedColor[1]>170&&repeatedColor[2]<80,
      'The third back should repeat the first yellow back: '+repeatedColor);
    await page.locator('#deck-edit > summary').click();
    await page.locator('#deck-undo').click();
    assert.equal(await page.locator('#repeatBackSequence').isVisible(),true);
    await page.locator('#deck-redo').click();
    assert.equal(await page.locator('#repeatBackSequence').isVisible(),false);
    await page.locator('#backArt').setInputFiles([]);
    await page.waitForFunction(()=>document.querySelector('#page').textContent.includes('/ 3')&&document.querySelector('#make_digital').disabled===false,null,{timeout:20000});
    assert.equal(await page.locator('#make_digital').isDisabled(),false);
    assert.equal(await page.locator('#back').isDisabled(),false);
    assert.equal(await page.locator('#print_pairing').inputValue(),'shared');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('distinct and missing backs survive a combined print and digital export', {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',err=>errors.push(String(err)));
    await openImportPage(page,server);
    const makePdf=async colors=>{
      const pdf=await PDFLib.PDFDocument.create();
      for(const c of colors){
        const p=pdf.addPage([180,252]);
        p.drawRectangle({x:0,y:0,width:180,height:252,color:PDFLib.rgb(...c)});
      }
      return Buffer.from(await pdf.save());
    };
    await page.locator('#art').setInputFiles({name:'fronts.pdf',mimeType:'application/pdf',
      buffer:await makePdf([[.9,.1,.1],[.1,.9,.1],[.1,.1,.9]])});
    await page.waitForFunction(()=>!document.querySelector('#saveProject').disabled);
    await page.locator('#backArt').setInputFiles({name:'backs.pdf',mimeType:'application/pdf',
      buffer:await makePdf([[.95,.8,.1],[.6,.2,.8]])});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('3 fronts and 2 back page(s) loaded'),
      null,{timeout:25000});
    await openAdvancedSettings(page);
    assert.equal(await page.locator('#make_digital').isDisabled(),false);
    await setOutput(page,'make_digital',true);
    for(const name of ['tabletop_simulator','tabletop_playground','tabletopia','playingcards_io',
      'screentop','board_game_arena','virtualtabletop_io'])
      if(name==='core')await setOutput(page,'target_core',false);
      else await page.locator('#target_'+name).uncheck();
    const diagnostic=await page.evaluate(()=>({
      makePrint:document.querySelector('#make_print').checked,
      makeDigital:document.querySelector('#make_digital').checked,
      targetCore:document.querySelector('#target_core').checked,
      exportDisabled:document.querySelector('#export').disabled,
      issue:document.querySelector('#output-validation').textContent,
      status:document.querySelector('#status').textContent,
      budget:document.querySelector('#budgetSummary').textContent
    }));
    assert.equal(diagnostic.exportDisabled,false,JSON.stringify(diagnostic));
    const dl=page.waitForEvent('download',{timeout:90000});
    await page.locator('#export').click({timeout:12000});
    const download=await dl;
    assert.match(download.suggestedFilename(),/outputs\.zip$/);
    const zip=await JSZip.loadAsync(fs.readFileSync(await download.path()));
    const manifest=JSON.parse(await zip.file('manifest.json').async('string'));
    assert.equal(manifest.has_individual_backs,true);
    assert.equal(manifest.has_shared_back,false);
    assert.deepEqual(manifest.source_page_by_face,[1,2,3]);
    assert.deepEqual(manifest.source_page_by_back,[4,5,null]);
    assert.deepEqual(manifest.trimmed_pdf_source_pages,[1,2,3,4,5]);
    assert.ok(zip.file('individual-backs/back-001.png'));
    assert.ok(zip.file('individual-backs/back-002.png'));
    assert.equal(zip.file('individual-backs/back-003.png'),null);
    assert.equal(zip.file('individual-cards/shared-back.png'),null);
    const map=await zip.file('card-map.csv').async('string');
    assert.match(map,/face,front_png,back_png,copies,first_instance,last_instance/);
    assert.match(map,/3,card-003.png,,1,3,3/);
    const one=PNG.sync.read(await zip.file('individual-backs/back-001.png').async('nodebuffer'));
    const two=PNG.sync.read(await zip.file('individual-backs/back-002.png').async('nodebuffer'));
    const center=image=>pixel(image,Math.floor(image.width/2),Math.floor(image.height/2));
    assert.ok(center(one)[0]>200&&center(one)[1]>160&&center(one)[2]<100,
      'First back lost its artwork: '+center(one));
    assert.ok(center(two)[0]>130&&center(two)[2]>160,'Second back lost its artwork: '+center(two));
    assert.equal((await PDFLib.PDFDocument.load(await zip.file('trimmed-cards.pdf').async('nodebuffer'))).getPageCount(),5);
    assert.ok(zip.file('print/duplex-nine-up.pdf'));
    assert.match(await zip.file('README.txt').async('string'),/different backs for different cards/);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('alternating front and back page order supports digital-only export', {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    await openImportPage(page,server);
    await page.locator('#art').setInputFiles(Array.from({length:5},(_,i)=>({
      name:'card-'+(i+1)+'.png',mimeType:'image/png',
      buffer:generatedCard([25+i*35,60,150])
    })));
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('image cards loaded'),
      null,{timeout:30000});
    await openAdvancedSettings(page);
    await page.locator('#print_pairing').selectOption('alternating');
    await setOutput(page,'make_digital',true);
    await setOutput(page,'make_print',false);
    for(const name of ['tabletop_simulator','tabletop_playground','tabletopia','playingcards_io',
      'screentop','board_game_arena','virtualtabletop_io'])
      if(name==='core')await setOutput(page,'target_core',false);
      else await page.locator('#target_'+name).uncheck();
    assert.equal(await page.locator('#export').isDisabled(),false);
    const dl=page.waitForEvent('download',{timeout:90000});
    await page.locator('#export').click();
    const download=await dl;
    assert.match(download.suggestedFilename(),/digital-cards\.zip$/);
    const archive=await JSZip.loadAsync(fs.readFileSync(await download.path()));
    const manifest=JSON.parse(await archive.file('manifest.json').async('string'));
    assert.deepEqual(manifest.source_page_by_face,[1,3,5]);
    assert.deepEqual(manifest.source_page_by_back,[2,4,null]);
    const back=PNG.sync.read(await archive.file('individual-backs/back-001.png').async('nodebuffer'));
    assert.ok(Math.abs(pixel(back,Math.floor(back.width/2),Math.floor(back.height/2))[0]-60)<15);
    assert.equal(archive.file('individual-backs/back-003.png'),null);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('online tabletop assets retain real individual backs instead of silently using the placeholder', {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    await openImportPage(page,server);
    await page.locator('#art').setInputFiles([
      {name:'card-1.png',mimeType:'image/png',buffer:generatedCard([210,30,40])},
      {name:'card-2.png',mimeType:'image/png',buffer:generatedCard([30,50,210])},
      {name:'card-3.png',mimeType:'image/png',buffer:generatedCard([50,210,40])}
    ]);
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('image cards loaded'),
      null,{timeout:30000});
    await openAdvancedSettings(page);
    await page.locator('#print_pairing').selectOption('alternating');
    await setOutput(page,'make_digital',true);
    await setOutput(page,'make_print',false);
    const dl=page.waitForEvent('download',{timeout:90000});
    await page.locator('#export').click();
    const zip=await JSZip.loadAsync(fs.readFileSync(await (await dl).path()));
    const meta=JSON.parse(await zip.file('manifest.json').async('string'));
    assert.equal(meta.has_individual_backs,true);
    assert.deepEqual(meta.source_page_by_back,[2,null]);
    assert.ok(zip.file('individual-backs/back-001.png'));
    assert.equal(zip.file('individual-backs/back-002.png'),null);
    for(const platform of ['tabletop-simulator','screentop','tabletop-playground',
      'tabletopia','playingcards-io','board-game-arena','virtualtabletop-io']){
      assert.ok(zip.file(platform+'/back.png'),platform+' must retain a grid placeholder');
      assert.match(await zip.file(platform+'/README.txt').async('string'),/PLACEHOLDER/);
    }
    assert.match(await zip.file('README.txt').async('string'),/manual deck grouping or separate decks/);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('one rearranged deck has the same order in digital cards and nine-up PDF', {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    await page.locator('#art').setInputFiles([
      {name:'card-1.png',mimeType:'image/png',buffer:generatedCard([200,20,40])},
      {name:'card-2.png',mimeType:'image/png',buffer:generatedCard([40,210,60])},
      {name:'card-3.png',mimeType:'image/png',buffer:generatedCard([70,80,220])}
    ]);
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('image cards loaded'),null,{timeout:30000});
    await page.locator('#deck-edit').evaluate(el=>el.open=true);
    assert.equal(await page.locator('#deck-count').textContent(),'3');
    await page.getByRole('button',{name:'Move card 1 down'}).click();
    assert.match(await page.locator('#deck-list li').first().textContent(),/Front page 2/);
    await page.locator('#deck-undo').click();
    assert.match(await page.locator('#deck-list li').first().textContent(),/Front page 1/);
    await page.locator('#deck-redo').click();
    assert.match(await page.locator('#deck-list li').first().textContent(),/Front page 2/);
    await setOutput(page,'make_print',true);
    await openAdvancedSettings(page);
    await page.locator('#overrides').fill('1:3');
    assert.match(await page.locator('#quantitySummary').textContent(),/5 cards across 3 faces/);
    for(const target of ['tabletop_simulator','tabletop_playground','tabletopia','playingcards_io','screentop','board_game_arena','virtualtabletop_io'])
      await page.locator('#target_'+target).uncheck();
    assert.equal(await page.locator('#export').isDisabled(),false);
    const download=page.waitForEvent('download',{timeout:70000});
    await page.locator('#export').click();
    const result=await download;
    assert.match(result.suggestedFilename(),/outputs\.zip$/);
    const archive=await JSZip.loadAsync(fs.readFileSync(await result.path()));
    const manifest=JSON.parse(await archive.file('manifest.json').async('string'));
    assert.deepEqual(manifest.source_page_by_face,[2,1,3]);
    assert.deepEqual(manifest.face_quantities,[1,3,1]);
    assert.equal(manifest.deck_cards,5);
    assert.equal(manifest.faces,3);
    const first=PNG.sync.read(await archive.file('individual-cards/card-001.png').async('nodebuffer'));
    const second=PNG.sync.read(await archive.file('individual-cards/card-002.png').async('nodebuffer'));
    assert.deepEqual(pixel(first,Math.floor(first.width/2),Math.floor(first.height/2)).slice(0,3),[40,210,60]);
    assert.deepEqual(pixel(second,Math.floor(second.width/2),Math.floor(second.height/2)).slice(0,3),[200,20,40]);
    const print=Buffer.from(await archive.file('print/duplex-nine-up.pdf').async('uint8array'));
    assert.equal((await PDFLib.PDFDocument.load(print)).getPageCount(),1);
    const pixels=await page.evaluate(async bytes=>{
      const doc=await pdfjsLib.getDocument({data:new Uint8Array(bytes)}).promise;
      const sheet=await doc.getPage(1),vp=sheet.getViewport({scale:1});
      const cv=document.createElement('canvas');cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
      const ctx=cv.getContext('2d');await sheet.render({canvasContext:ctx,viewport:vp}).promise;
      const sample=x=>Array.from(ctx.getImageData(x,144,1,1).data);
      const result=[sample(126),sample(306)];cv.width=0;cv.height=0;await doc.destroy();
      return result;
    },Array.from(print));
    assert.ok(Math.abs(pixels[0][1]-210)<15,'First printed card did not follow edited order: '+pixels[0]);
    assert.ok(Math.abs(pixels[1][0]-200)<15,'Second printed card did not follow edited order: '+pixels[1]);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('portable project ZIP reopens edited artwork and separate duplex backs in both engines',
  {timeout:180000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    const original=await fixture(true);
    await page.locator('#art').setInputFiles({
      name:'original.pdf',mimeType:'application/pdf',buffer:original
    });
    await page.waitForFunction(()=>document.querySelector('#deck-count').textContent==='3' &&
      !document.querySelector('#saveProject').disabled);
    await page.locator('#deck-edit').evaluate(element=>{element.open=true;});
    await page.getByRole('button',{name:'Move card 1 down'}).click();
    await page.locator('#guided-advanced').evaluate(element=>{element.open=true;});
    await page.locator('#overrides').fill('1:4, 3:2');
    await page.locator('#print_flip').selectOption('shortEdge');
    const savedDownload=page.waitForEvent('download',{timeout:60000});
    await page.locator('#saveProject').click();
    const downloaded=await savedDownload;
    assert.equal(downloaded.suggestedFilename(),'pnp-o-matic-project.zip');
    const saved=fs.readFileSync(await downloaded.path());
    const project=await JSZip.loadAsync(saved,{checkCRC32:true});
    const metadata=JSON.parse(await project.file('project.json').async('string'));
    assert.deepEqual(metadata.cards.map(card=>card.sourceFace),[2,1,3]);
    assert.equal(metadata.settings.overrides,'1:4, 3:2');
    assert.equal(metadata.settings.print_flip,'shortEdge');
    assert.ok(project.file('artwork.pdf'),'The source PDF must be embedded.');

    await page.locator('#art').setInputFiles({
      name:'replacement.pdf',mimeType:'application/pdf',buffer:original
    });
    await page.waitForFunction(()=>document.querySelector('#saveProject').disabled===false);
    await page.locator('#projectOpen').setInputFiles({
      name:'saved-project.zip',mimeType:'application/zip',buffer:saved
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project reopened'),
      null,{timeout:30000});
    assert.equal(await page.locator('#overrides').inputValue(),'1:4, 3:2');
    assert.equal(await page.locator('#print_flip').inputValue(),'shortEdge');
    assert.deepEqual((await page.locator('#deck-list .deck-card-jump span').allTextContents())
      .map(text=>/Original face (\d+)/.exec(text)?.[1]),['2','1','3']);
    assert.equal(await page.locator('#project-name').isVisible(),true);

    const backDoc=await PDFLib.PDFDocument.create();
    const back=backDoc.addPage([240,340]);
    back.drawRectangle({x:0,y:0,width:240,height:340,color:PDFLib.rgb(.1,.2,.8)});
    const singleBack=Buffer.from(await backDoc.save());
    await page.locator('#backArt').setInputFiles({
      name:'back.pdf',mimeType:'application/pdf',buffer:singleBack
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('3 fronts') &&
      !document.querySelector('#saveProject').disabled);
    assert.equal(await page.locator('#print_pairing').inputValue(),'separate');
    await page.locator('#art').setInputFiles({
      name:'fronts.pdf',mimeType:'application/pdf',buffer:original
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('3 fronts'));
    const duplexDownload=page.waitForEvent('download',{timeout:60000});
    await page.locator('#saveProject').click();
    const duplexArchive=fs.readFileSync(await (await duplexDownload).path());
    await page.locator('#projectOpen').setInputFiles({
      name:'duplex-project.zip',mimeType:'application/zip',buffer:duplexArchive
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project reopened'),
      null,{timeout:30000});
    assert.equal(await page.locator('#print_pairing').inputValue(),'separate');
    assert.equal(await page.locator('#make_print').isChecked(),true);
    assert.equal(await page.locator('#make_digital').isChecked(),false);
    assert.deepEqual((await page.locator('#deck-list .deck-card-jump span').allTextContents())
      .map(text=>/Back page (\d+)/.exec(text)?.[1]),['4','4','4']);
    assert.deepEqual(errors,[],'Browser errors: '+errors.join(' | '));
  }finally{
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});


test('card editor thumbnails show actual paired fronts and backs after reorder and undo',
  {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    const doc=await PDFLib.PDFDocument.create();
    const palette=[[230,35,30],[35,45,220],[30,210,65],[235,205,35]];
    for(const rgb of palette){
      const p=doc.addPage([240,340]);
      p.drawRectangle({x:0,y:0,width:240,height:340,
        color:PDFLib.rgb(...rgb.map(x=>x/255))});
    }
    await page.locator('#art').setInputFiles({
      name:'paired-art.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())
    });
    await page.waitForFunction(()=>document.querySelector('#deck-count').textContent==='4',
      null,{timeout:25000});
    await openAdvancedSettings(page);
    await page.locator('#print_pairing').selectOption('alternating');
    await page.locator('#deck-edit').evaluate(el=>{el.open=true;});
    const ready=()=>page.waitForFunction(()=>{
      const images=[...document.querySelectorAll('#deck-list .deck-thumb')];
      return images.length===4&&images.every(img=>img.complete&&img.naturalWidth>0);
    },null,{timeout:25000});
    const actual=()=>page.locator('#deck-list li').evaluateAll(rows=>rows.map(row=>
      [...row.querySelectorAll('img.deck-thumb')].map(img=>{
        const canvas=document.createElement('canvas');
        canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
        const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
        const sample=[...ctx.getImageData(Math.floor(canvas.width/2),
          Math.floor(canvas.height/2),1,1).data].slice(0,3);
        canvas.width=0;canvas.height=0;
        return sample;
      })
    ));
    const approximately=(got,expected)=>assert.ok(
      got.every((value,i)=>Math.abs(value-expected[i])<17),
      'Wrong thumbnail color: '+got+' versus '+expected);
    await ready();
    let colors=await actual();
    assert.equal(colors.length,2);
    approximately(colors[0][0],palette[0]);
    approximately(colors[0][1],palette[1]);
    approximately(colors[1][0],palette[2]);
    approximately(colors[1][1],palette[3]);
    await page.getByRole('button',{name:'Inspect card 1 back'}).click();
    await page.waitForFunction(()=>document.querySelector('#page').textContent.includes('Finished card 2 / 4'),
      null,{timeout:12000});
    await page.getByRole('button',{name:'Move card 1 down'}).click();
    await ready();
    colors=await actual();
    approximately(colors[0][0],palette[2]);
    approximately(colors[0][1],palette[3]);
    await page.locator('#deck-undo').click();
    await ready();
    colors=await actual();
    approximately(colors[0][0],palette[0]);
    approximately(colors[0][1],palette[1]);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('fill blank backs is available only when useful, follows edit history, and updates each card',
  {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    const makePdf=async colors=>{
      const doc=await PDFLib.PDFDocument.create();
      for(const color of colors){
        const p=doc.addPage([180,252]);
        p.drawRectangle({x:0,y:0,width:180,height:252,color:PDFLib.rgb(...color)});
      }
      return Buffer.from(await doc.save());
    };
    await page.locator('#art').setInputFiles({name:'fronts.pdf',mimeType:'application/pdf',
      buffer:await makePdf([[1,0,0],[0,1,0],[0,0,1],[1,1,0]])});
    await page.waitForFunction(()=>document.querySelector('#deck-count').textContent==='4',null,{timeout:25000});
    await page.locator('#backArt').setInputFiles({name:'backs.pdf',mimeType:'application/pdf',
      buffer:await makePdf([[.9,.3,.1],[.2,.7,.8]])});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('4 fronts and 2 back page(s) loaded'),
      null,{timeout:25000});
    await page.locator('#deck-edit > summary').click();
    const backs=()=>page.locator('#deck-list li .deck-card-meta').allTextContents();
    assert.match((await backs())[2],/no back/);
    assert.match((await backs())[3],/no back/);
    assert.equal(await page.locator('#deck-fill-backs').isVisible(),true);
    await page.locator('#deck-fill-backs').click();
    assert.match((await backs())[2],/Back page 6/);
    assert.match((await backs())[3],/Back page 6/);
    assert.equal(await page.locator('#deck-fill-backs').isVisible(),false);
    await page.locator('#deck-undo').click();
    assert.match((await backs())[2],/no back/);
    assert.equal(await page.locator('#deck-fill-backs').isVisible(),true);
    await page.locator('#deck-redo').click();
    assert.match((await backs())[3],/Back page 6/);
    const download=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    const bytes=fs.readFileSync(await (await download).path());
    const thirdBack=await page.evaluate(async input=>{
      const doc=await pdfjsLib.getDocument({data:new Uint8Array(input)}).promise;
      const sheet=await doc.getPage(2),vp=sheet.getViewport({scale:1});
      const cv=document.createElement('canvas');
      cv.width=Math.ceil(vp.width);cv.height=Math.ceil(vp.height);
      const ctx=cv.getContext('2d');
      await sheet.render({canvasContext:ctx,viewport:vp}).promise;
      const rgb=Array.from(ctx.getImageData(126,144,1,1).data).slice(0,3);
      cv.width=0;cv.height=0;await doc.destroy();
      return rgb;
    },Array.from(bytes));
    assert.ok(thirdBack[1]>150&&thirdBack[2]>170&&thirdBack[0]<100,
      'Filled back should print second back artwork on third card: '+thirdBack);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('shared slot editor replaces artwork, copies sides, reopens projects, and prints the edited deck',
  {timeout:180000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    const doc=await PDFLib.PDFDocument.create();
    for(const color of [[1,0,0],[0,1,0],[0,0,1]]){
      const p=doc.addPage([180,252]);
      p.drawRectangle({x:0,y:0,width:180,height:252,color:PDFLib.rgb(...color)});
    }
    await page.locator('#art').setInputFiles({
      name:'source.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())
    });
    await page.waitForFunction(()=>document.querySelector('#deck-count').textContent==='3',
      null,{timeout:25000});
    await page.locator('#deck-edit > summary').click();
    const row=index=>page.locator('#deck-list li').nth(index);
    const meta=index=>row(index).locator('.deck-card-meta').textContent();
    await row(0).locator('.deck-slot-edit > summary').click();
    await row(0).getByLabel('Source page for card 1').fill('3');
    await row(0).getByRole('button',{name:'Set front'}).click();
    assert.match(await meta(0),/Original face 1.*Front page 3/);
    await row(1).locator('.deck-slot-edit > summary').click();
    await row(1).getByLabel('Source page for card 2').fill('1');
    await row(1).getByRole('button',{name:'Set back'}).click();
    assert.match(await meta(1),/Back page 1/);
    await row(2).locator('.deck-slot-edit > summary').click();
    await row(2).getByLabel('Copy from card for card 3').fill('2');
    await row(2).getByRole('button',{name:'Copy both'}).click();
    assert.match(await meta(2),/Front page 2.*Back page 1/);
    await page.locator('#deck-undo').click();
    assert.match(await meta(2),/Front page 3.*no back/);
    await page.locator('#deck-redo').click();
    assert.match(await meta(2),/Front page 2.*Back page 1/);
    await row(0).getByLabel('Source page for card 1').fill('99');
    await row(0).getByRole('button',{name:'Set back'}).click();
    assert.match(await page.locator('#status').textContent(),/Cannot edit deck.*between 1 and 3/);
    assert.match(await meta(0),/Front page 3.*no back/);
    const savedDownload=page.waitForEvent('download',{timeout:50000});
    await page.locator('#saveProject').click();
    const savedBytes=fs.readFileSync(await (await savedDownload).path());
    await page.locator('#projectOpen').setInputFiles({
      name:'slot-edits.zip',mimeType:'application/zip',buffer:savedBytes
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project reopened'),
      null,{timeout:30000});
    assert.match(await meta(0),/Front page 3.*no back/);
    assert.match(await meta(1),/Front page 2.*Back page 1/);
    assert.match(await meta(2),/Front page 2.*Back page 1/);
    await setOutput(page,'make_print',true);
    await setOutput(page,'make_digital',false);
    const printedDownload=page.waitForEvent('download',{timeout:60000});
    await page.locator('#export').click();
    const printed=fs.readFileSync(await (await printedDownload).path());
    const printedDoc=await PDFLib.PDFDocument.load(printed);
    assert.equal(printedDoc.getPageCount(),2,'Edited front and back sheets should both print');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('range back fill skips assigned artwork, is undoable, and survives project reopen into print PDF',
  {timeout:180000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    const pdf=await PDFLib.PDFDocument.create();
    for(const color of [[1,0,0],[0,1,0],[0,0,1],[1,1,0]]){
      const p=pdf.addPage([180,252]);
      p.drawRectangle({x:0,y:0,width:180,height:252,color:PDFLib.rgb(...color)});
    }
    await page.locator('#art').setInputFiles({
      name:'four.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())
    });
    await page.waitForFunction(()=>document.querySelector('#deck-count').textContent==='4',
      null,{timeout:25000});
    await page.locator('#deck-edit > summary').click();
    const row=index=>page.locator('#deck-list li').nth(index);
    const meta=index=>row(index).locator('.deck-card-meta').textContent();
    await row(0).locator('.deck-slot-edit > summary').click();
    await row(0).getByLabel('Source page for card 1').fill('4');
    await row(0).getByRole('button',{name:'Set back'}).click();
    await row(1).locator('.deck-slot-edit > summary').click();
    await row(1).getByLabel('Source page for card 2').fill('2');
    await row(1).getByRole('button',{name:'Set back'}).click();
    await row(0).getByLabel('Fill through card for card 1').fill('4');
    await row(0).getByRole('button',{name:'Copy back to blanks'}).click();
    assert.match(await meta(1),/Back page 2/,'Explicit back must remain');
    assert.match(await meta(2),/Back page 4/);
    assert.match(await meta(3),/Back page 4/);
    await page.locator('#deck-undo').click();
    assert.match(await meta(2),/no back/);
    assert.match(await meta(3),/no back/);
    assert.match(await meta(1),/Back page 2/);
    await page.locator('#deck-redo').click();
    assert.match(await meta(3),/Back page 4/);

    const saving=page.waitForEvent('download',{timeout:60000});
    await page.locator('#saveProject').click();
    const archive=fs.readFileSync(await (await saving).path());
    await page.locator('#projectOpen').setInputFiles({
      name:'filled.zip',mimeType:'application/zip',buffer:archive
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project reopened'),
      null,{timeout:30000});
    assert.match(await meta(1),/Back page 2/);
    assert.match(await meta(3),/Back page 4/);
    await setOutput(page,'make_print',true);
    await setOutput(page,'make_digital',false);
    const downloading=page.waitForEvent('download',{timeout:60000});
    await page.locator('#export').click();
    const result=fs.readFileSync(await (await downloading).path());
    const printDoc=await PDFLib.PDFDocument.load(result);
    assert.equal(printDoc.getPageCount(),2,'Paired front and back sheets are produced');
    const colors=await page.evaluate(async bytes=>{
      const doc=await pdfjsLib.getDocument({data:Uint8Array.from(bytes)}).promise;
      const back=await doc.getPage(2),viewport=back.getViewport({scale:1});
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await back.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
      const ctx=canvas.getContext('2d');
      const frames=PnPPrintLayout.layout({cardWidth:180,cardHeight:252}).frames;
      const output=[0,1,2,5].map(slot=>{
        const frame=frames[slot],x=Math.floor(frame.x+frame.width/2),
          y=Math.floor(viewport.height-(frame.y+frame.height/2));
        return Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3);
      });
      canvas.width=0;canvas.height=0;await doc.destroy();
      return output;
    },Array.from(result));
    const yellow=rgb=>rgb[0]>180&&rgb[1]>180&&rgb[2]<60;
    const green=rgb=>rgb[0]<60&&rgb[1]>180&&rgb[2]<60;
    assert.ok(yellow(colors[0])&&green(colors[1])&&
      yellow(colors[2])&&yellow(colors[3]),
      'Rendered duplex backs must show protected green and copied yellow: '+JSON.stringify(colors));
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('original Mac project opens with selected artwork, retains pairs and saves portably',
  {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    const libs={
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js':'node_modules/pdfjs-dist/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js':'node_modules/pdfjs-dist/build/pdf.worker.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js':'node_modules/pdf-lib/dist/pdf-lib.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js':'node_modules/jszip/dist/jszip.min.js'
    };
    for(const [url,file] of Object.entries(libs))
      await page.route(url,route=>route.fulfill({path:path.join(root,file)}));
    await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
    await page.locator('#guided-alternative-source').evaluate(el=>{el.open=true;});
    await page.locator('#legacy-import').evaluate(el=>{el.open=true;});
    const fronts=await PDFLib.PDFDocument.create();
    for(const color of [PDFLib.rgb(.9,.15,.15),PDFLib.rgb(.15,.25,.9)]){
      const side=fronts.addPage([240,340]);
      side.drawRectangle({x:0,y:0,width:240,height:340,color});
    }
    const backs=await PDFLib.PDFDocument.create();
    backs.addPage([240,340]).drawRectangle({
      x:0,y:0,width:240,height:340,color:PDFLib.rgb(.15,.9,.25)
    });
    const legacy={
      formatVersion:1,settings:{
        cardSize:'poker',customWidth:'2.5',customHeight:'3.5',customUnit:'in',
        paper:'a4',orientation:'landscape',cutStyle:'fullLines',
        duplexFlip:'shortEdge',artworkFit:'fit',artworkBounds:'automatic',
        bleed:'none',lockPairs:false
      },
      cards:[
        {front:{kind:'pdfPage',path:'art/fronts.pdf',pageIndex:1},
          back:{kind:'pdfPage',path:'art/backs.pdf',pageIndex:0}},
        {front:{kind:'pdfPage',path:'art/fronts.pdf',pageIndex:0},
          back:{kind:'pdfPage',path:'art/backs.pdf',pageIndex:0}},
        {front:{kind:'pdfPage',path:'art/fronts.pdf',pageIndex:1},
          back:{kind:'pdfPage',path:'art/backs.pdf',pageIndex:0}},
        {front:{kind:'pdfPage',path:'art/fronts.pdf',pageIndex:0},
          back:{kind:'pdfPage',path:'art/backs.pdf',pageIndex:0}},
        {front:null,back:{kind:'pdfPage',path:'art/backs.pdf',pageIndex:0}},
        {front:null,back:null}
      ]
    };
    await page.locator('#legacyFile').setInputFiles({
      name:'Cards.pnpomatic',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(legacy))
    });
    await page.locator('#legacyArtwork').setInputFiles([
      {name:'fronts.pdf',mimeType:'application/pdf',buffer:Buffer.from(await fronts.save())},
      {name:'backs.pdf',mimeType:'application/pdf',buffer:Buffer.from(await backs.save())}
    ]);
    await page.locator('#legacyLoad').click();
    await page.waitForFunction(()=>{
      const status=document.querySelector('#status').textContent;
      return status.startsWith('Opened 6 cards')||status.startsWith('Cannot open Mac project');
    },null,{timeout:60000});
    const status=await page.locator('#status').textContent();
    assert.match(status,/^Opened 6 cards/,status);
    assert.equal(await page.locator('#print_paper').inputValue(),'a4');
    assert.equal(await page.locator('#print_flip').inputValue(),'shortEdge');
    assert.equal(await page.locator('#print_cut').inputValue(),'fullLines');
    assert.equal(await page.locator('#make_print').isChecked(),true);
    assert.equal(await page.locator('#make_digital').isChecked(),false);
    await page.locator('#deck-edit').evaluate(el=>{el.open=true;});
    assert.equal(await page.locator('#deck-count').textContent(),'6');
    assert.equal(await page.locator('#deck-side').inputValue(),'front',
      'Unlocked native projects default to independent front movement');
    await page.locator('#deck-side').selectOption('back');
    const savedDownload=page.waitForEvent('download',{timeout:60000});
    await page.locator('#saveProject').click();
    const saved=fs.readFileSync(await (await savedDownload).path());
    const zip=await JSZip.loadAsync(saved);
    const metadata=JSON.parse(await zip.file('project.json').async('string'));
    assert.equal(metadata.cards.length,6);
    assert.deepEqual(metadata.cards.map(c=>[c.frontPage,c.backPage]),
      [[0,1],[2,1],[0,1],[2,1],[null,1],[null,null]]);
    assert.equal(metadata.source.originalCardCount,6);
    assert.equal(metadata.settings.deck_side,'back',
      'Portable projects preserve the exact independent move mode');
    const normalized=await PDFLib.PDFDocument.load(await zip.file('artwork.pdf').async('uint8array'));
    assert.equal(normalized.getPageCount(),3);
    await page.locator('#projectOpen').setInputFiles({
      name:'converted.zip',mimeType:'application/zip',buffer:saved
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project reopened'),
      null,{timeout:60000});
    assert.equal(await page.locator('#deck-count').textContent(),'6');
    assert.equal(await page.locator('#deck-side').inputValue(),'back');
    assert.equal(await page.locator('#deck-undo').isDisabled(),true,
      'Reopening must not let Undo expose synthetic import placeholders');
    // Digital export must not silently discard blank fronts; print keeps slots.
    await setOutput(page,'make_digital',true);
    assert.match(await page.locator('#budgetSummary').textContent(),
      /Digital cards need front artwork in every slot/);
    assert.equal(await page.locator('#export').isDisabled(),true);
    assert.equal(await page.locator('#blank-front-warning').isVisible(),true,
      'Digital incompatibility must be explained beside the output choice');
    await setOutput(page,'make_digital',false);
    assert.equal(await page.locator('#blank-front-warning').isVisible(),false);
    const printed=page.waitForEvent('download',{timeout:60000});
    await page.locator('#export').click();
    const printPdf=await PDFLib.PDFDocument.load(fs.readFileSync(await (await printed).path()));
    assert.equal(printPdf.getPageCount(),2,'Printable PDF retains paired sheets and blank positions');
    assert.deepEqual(errors,[],'Browser errors: '+errors.join(' | '));
  }finally{
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});


test('drag artwork between front/back slots, including empty positions, while row moves remain independent',
  {timeout:180000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await openImportPage(page,server);
    const pdf=await PDFLib.PDFDocument.create();
    for(const color of [[1,0,0],[0,1,0],[0,0,1],[1,1,0]]){
      const p=pdf.addPage([180,252]);
      p.drawRectangle({x:0,y:0,width:180,height:252,color:PDFLib.rgb(...color)});
    }
    await page.locator('#art').setInputFiles({
      name:'four-cards.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())
    });
    await page.waitForFunction(()=>document.querySelector('#deck-count').textContent==='4',
      null,{timeout:25000});
    await page.locator('#deck-edit > summary').click();
    await page.waitForFunction(()=>[...document.querySelectorAll('#deck-list .deck-thumb')]
      .every(image=>image.complete&&image.naturalWidth>0),null,{timeout:20000});
    const row=i=>page.locator('#deck-list li').nth(i);
    const side=(i,which)=>row(i).locator('[data-deck-side="'+which+'"]');
    const meta=i=>row(i).locator('.deck-card-meta').textContent();
    // Move the pointer through the HTML drag threshold and across the target.
    // Locator.dragTo can collapse the gesture while resolving scrollable rows.
    const drag=async(source,target)=>{
      await source.scrollIntoViewIfNeeded();
      await target.scrollIntoViewIfNeeded();
      const a=await source.boundingBox(),b=await target.boundingBox();
      assert.ok(a&&b,'Source and target must both be visible');
      const sx=a.x+a.width/2,sy=a.y+a.height/2;
      await page.mouse.move(sx,sy);
      await page.mouse.down();
      await page.mouse.move(sx+8,sy+8,{steps:5});
      const tx=b.x+b.width/2,ty=b.y+b.height/2;
      await page.mouse.move(tx,ty,{steps:18});
      // WebKit may dispatch only dragenter when a gesture ends immediately.
      // Continue moving inside the target so dragover can authorize the drop.
      await page.mouse.move(tx+3,ty+3,{steps:4});
      await page.mouse.move(tx,ty,{steps:4});
      await page.mouse.up();
    };
    await page.evaluate(()=>{
      window.pnpDragTrace=[];
      for(const name of ['mousedown','mousemove','mouseup','pointerdown','pointermove',
        'pointerup','dragstart','dragenter','dragover','drop','dragend']){
        document.addEventListener(name,event=>{
          const trace=window.pnpDragTrace;
          if(trace.length<75)trace.push(name+':'+event.target.tagName.toLowerCase()+
            '.'+event.target.className+':'+event.defaultPrevented);
        },true);
      }
    });
    const geometry=await page.evaluate(()=>{
      const container=document.querySelector('#deck-list');
      const source=container.querySelector('[data-card-index="0"][data-deck-side="front"] img');
      const target=container.querySelector('[data-card-index="2"][data-deck-side="front"]');
      const box=el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
      const a=source.getBoundingClientRect(),b=target.getBoundingClientRect();
      return {source:box(source),target:box(target),scrollTop:container.scrollTop,
        viewport:box(container),
        atSource:document.elementFromPoint(a.x+a.width/2,a.y+a.height/2)?.outerHTML.slice(0,170),
        atTarget:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.outerHTML.slice(0,170)};
    });
    await drag(side(0,'front').locator('img'),side(2,'front'));
    assert.match(await meta(2),/Front page 1/,
      'Geometry: '+JSON.stringify(geometry)+
      ' Drag trace: '+JSON.stringify(await page.evaluate(()=>window.pnpDragTrace))+
      ' Status: '+await page.locator('#status').textContent());
    assert.match(await meta(0),/Front page 1/,'Dragging artwork must copy, not move it');
    await page.locator('#deck-undo').click();
    assert.match(await meta(2),/Front page 3/);
    await page.locator('#deck-redo').click();
    assert.match(await meta(2),/Front page 1/);
    await row(1).locator('.deck-slot-edit > summary').click();
    await row(1).getByRole('button',{name:'Clear front'}).click();
    assert.match(await meta(1),/No front/);
    assert.equal(await side(1,'front').getAttribute('draggable'),'false');
    await row(1).locator('.deck-slot-edit').evaluate(el=>{el.open=false;});
    await page.evaluate(()=>{window.pnpDragTrace=[];});
    const blankGeometry=await page.evaluate(()=>{
      const list=document.querySelector('#deck-list');
      const source=list.querySelector('[data-card-index="3"][data-deck-side="front"] img');
      const target=list.querySelector('[data-card-index="1"][data-deck-side="front"]');
      const box=el=>{const a=el.getBoundingClientRect();return [a.x,a.y,a.width,a.height];};
      return {source:box(source),target:box(target),viewport:box(list),scrollTop:list.scrollTop};
    });
    await drag(side(3,'front').locator('img'),side(1,'front'));
    assert.match(await meta(1),/Front page 4/,
      'A blank front must accept artwork directly; geometry: '+JSON.stringify(blankGeometry)+
      '; trace: '+JSON.stringify(await page.evaluate(()=>window.pnpDragTrace))+
      '; status: '+await page.locator('#status').textContent());
    await row(0).locator('.deck-slot-edit > summary').click();
    await row(0).getByLabel('Source page for card 1').fill('4');
    await row(0).getByRole('button',{name:'Set back'}).click();
    await row(1).locator('.deck-slot-edit > summary').click();
    await row(1).getByLabel('Source page for card 2').fill('2');
    await row(1).getByRole('button',{name:'Set back'}).click();
    await row(0).locator('.deck-slot-edit').evaluate(el=>{el.open=false;});
    await row(1).locator('.deck-slot-edit').evaluate(el=>{el.open=false;});
    await page.keyboard.down('Alt');
    try{await drag(side(0,'back').locator('img'),side(3,'back'));}
    finally{await page.keyboard.up('Alt');}
    assert.match(await meta(1),/Back page 2/,'Range fill must preserve an assigned back');
    assert.match(await meta(2),/Back page 4/);
    assert.match(await meta(3),/Back page 4/);
    await page.locator('#deck-undo').click();
    assert.match(await meta(2),/no back/,'Alt-drag range must undo in one step');
    assert.match(await meta(3),/no back/);
    await page.locator('#deck-redo').click();
    assert.match(await meta(3),/Back page 4/);
    // Row dragging must still rearrange cards, rather than copying artwork.
    await drag(row(3).locator('.deck-drag-grip'),row(0).locator('.deck-drag-grip'));
    assert.match(await meta(0),/Original face 4/);
    await page.locator('#deck-undo').click();
    assert.match(await meta(0),/Original face 1/);
    await setOutput(page,'make_print',true);
    await setOutput(page,'make_digital',false);
    const downloading=page.waitForEvent('download',{timeout:60000});
    await page.locator('#export').click();
    const printed=await PDFLib.PDFDocument.load(fs.readFileSync(await (await downloading).path()));
    assert.equal(printed.getPageCount(),2,'Both edited front and back sheets must export');
    assert.deepEqual(errors,[],'Browser errors: '+errors.join(' | '));
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('print source bleed renders real outer artwork and preserves cut-edge geometry', {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await openImportPage(page,server);
    await openAdvancedSettings(page);
    const pdf=await PDFLib.PDFDocument.create(),artwork=pdf.addPage([200,272]);
    // Green is the cut face. Red exists ONLY beyond its edges in the source.
    artwork.drawRectangle({x:0,y:0,width:200,height:272,color:PDFLib.rgb(1,0,0)});
    artwork.drawRectangle({x:10,y:10,width:180,height:252,color:PDFLib.rgb(0,1,0)});
    artwork.setTrimBox(10,10,180,252);
    await page.locator('#art').setInputFiles({name:'bleed-source.pdf',
      mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Applied explicit artwork TrimBox'));
    assert.ok(Math.abs(Number(await page.locator('#left').inputValue())-10*25.4/72)<.001);
    await setOutput(page,'make_digital',false);
    await setOutput(page,'make_print',true);
    await page.locator('#print_bleed').selectOption('threeMillimeters');
    const dl=page.waitForEvent('download',{timeout:60000});
    await page.locator('#export').click();
    const sheetBytes=fs.readFileSync(await (await dl).path());
    const printed=await PDFLib.PDFDocument.load(sheetBytes);
    assert.equal(printed.getPageCount(),1);
    const layout=require('../web/print-layout.js').layout({
      cardWidth:180,cardHeight:252,bleed:3*72/25.4});
    const f=layout.frames[0],b=layout.bleed;
    const rgb=await page.evaluate(async ({data,samples})=>{
      const doc=await pdfjsLib.getDocument({data:Uint8Array.from(data)}).promise;
      const pdfPage=await doc.getPage(1),viewport=pdfPage.getViewport({scale:1});
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      const ctx=canvas.getContext('2d');
      await pdfPage.render({canvasContext:ctx,viewport}).promise;
      const pixels=samples.map(([x,y])=>Array.from(ctx.getImageData(
        Math.round(x),Math.round(viewport.height-y),1,1).data).slice(0,3));
      await doc.destroy();return pixels;
    },{data:Array.from(sheetBytes),samples:[
      [f.x+f.width/2,f.y+f.height/2],
      [f.x-b/2,f.y+f.height/2],
      [f.x+f.width+b/2,f.y+f.height/2]
    ]});
    assert.ok(rgb[0][1]>190&&rgb[0][0]<80,'Cut face should retain green interior: '+JSON.stringify(rgb));
    for(const sample of rgb.slice(1))
      assert.ok(sample[0]>190&&sample[1]<90,
        'The bleed gutter must show original red pixels, not white or stretched green: '+JSON.stringify(rgb));
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('print Fit/Fill selection changes actual PDF artwork and survives project reopen',
  {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',err=>errors.push(String(err)));
    await openImportPage(page,server);
    await openAdvancedSettings(page);
    const art=await PDFLib.PDFDocument.create(),face=art.addPage([300,252]);
    face.drawRectangle({x:0,y:0,width:300,height:252,color:PDFLib.rgb(0,.8,.1)});
    await page.locator('#art').setInputFiles({name:'wide-card.pdf',
      mimeType:'application/pdf',buffer:Buffer.from(await art.save())});
    await page.waitForFunction(()=>!document.querySelector('#saveProject').disabled);
    for(const id of ['left','right','top','bottom'])
      await page.locator('#'+id).fill('0');
    await setOutput(page,'make_digital',false);
    await setOutput(page,'make_print',true);
    assert.equal(await page.locator('#print_fit').inputValue(),'fit');
    const print=async()=>{
      const download=page.waitForEvent('download',{timeout:60000});
      await page.locator('#export').click();
      return fs.readFileSync(await (await download).path());
    };
    const fit=await print();
    await page.locator('#print_fit').selectOption('fill');
    const savedDownload=page.waitForEvent('download',{timeout:60000});
    await page.locator('#saveProject').click();
    const saved=fs.readFileSync(await (await savedDownload).path());
    const zip=await JSZip.loadAsync(saved);
    const metadata=JSON.parse(await zip.file('project.json').async('string'));
    assert.equal(metadata.settings.print_fit,'fill');
    await page.locator('#projectOpen').setInputFiles({
      name:'fitted-project.zip',mimeType:'application/zip',buffer:saved});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project reopened'),
      null,{timeout:60000});
    assert.equal(await page.locator('#print_fit').inputValue(),'fill');
    const fill=await print();
    const frame=require('../web/print-layout.js').layout({cardWidth:180,cardHeight:252}).frames[0];
    const at=[Math.floor(frame.x+frame.width/2),Math.floor(792-(frame.y+frame.height-6))];
    const sample=async bytes=>page.evaluate(async ({data,at})=>{
      const doc=await pdfjsLib.getDocument({data:Uint8Array.from(data)}).promise;
      const p=await doc.getPage(1),v=p.getViewport({scale:1});
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(v.width);canvas.height=Math.ceil(v.height);
      const ctx=canvas.getContext('2d');
      await p.render({canvasContext:ctx,viewport:v}).promise;
      return Array.from(ctx.getImageData(...at,1,1).data);
    },{data:Array.from(bytes),at});
    const fitPixel=await sample(fit),fillPixel=await sample(fill);
    assert.ok(fitPixel[0]>200,'Fit should leave white top letterbox: '+JSON.stringify(fitPixel));
    assert.ok(fillPixel[0]<80&&fillPixel[1]>150,
      'Fill should crop the sides and paint the top edge: '+JSON.stringify(fillPixel));
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('PDF page-box print mode reveals source artwork hidden outside CropBox and survives reopen',
  {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await openImportPage(page,server);
    await openAdvancedSettings(page);
    const doc=await PDFLib.PDFDocument.create(),p=doc.addPage([220,292]);
    // The source has RED genuine bleed outside the GREEN face, but PDF.js
    // hides it behind this page's restrictive CropBox.
    p.drawRectangle({x:0,y:0,width:220,height:292,color:PDFLib.rgb(1,0,0)});
    p.drawRectangle({x:30,y:30,width:160,height:232,color:PDFLib.rgb(0,1,0)});
    p.setCropBox(30,30,160,232);
    p.setTrimBox(40,40,140,212);
    await page.locator('#art').setInputFiles({name:'cropped-but-not-empty.pdf',
      mimeType:'application/pdf',buffer:Buffer.from(await doc.save())});
    await page.waitForFunction(()=>!document.querySelector('#saveProject').disabled);
    await setOutput(page,'make_digital',false);
    await setOutput(page,'make_print',true);
    await page.locator('#print_box').selectOption('crop');
    await page.locator('#print_bleed').selectOption('threeMillimeters');
    const dl=page.waitForEvent('download',{timeout:60000});
    await page.locator('#export').click();
    const bytes=fs.readFileSync(await (await dl).path());
    const printed=await PDFLib.PDFDocument.load(bytes);
    assert.equal(printed.getPageCount(),1);
    const layout=require('../web/print-layout.js').layout({
      cardWidth:180,cardHeight:252,bleed:3*72/25.4});
    const frame=layout.frames[0],gutter=layout.bleed;
    const samples=[[frame.x+frame.width/2,frame.y+frame.height/2],
      [frame.x-gutter/2,frame.y+frame.height/2],
      [frame.x+frame.width+gutter/2,frame.y+frame.height/2]];
    const rgb=await page.evaluate(async ({data,samples})=>{
      const pdf=await pdfjsLib.getDocument({data:Uint8Array.from(data)}).promise;
      const p=await pdf.getPage(1),vp=p.getViewport({scale:1});
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
      const ctx=canvas.getContext('2d');
      await p.render({canvasContext:ctx,viewport:vp}).promise;
      const result=samples.map(([x,y])=>Array.from(ctx.getImageData(
        Math.round(x),Math.round(vp.height-y),1,1).data).slice(0,3));
      await pdf.destroy();return result;
    },{data:Array.from(bytes),samples});
    assert.ok(rgb[0][1]>185&&rgb[0][0]<90,
      'The finished face should retain the actual green artwork: '+JSON.stringify(rgb));
    for(const sample of rgb.slice(1))
      assert.ok(sample[0]>185&&sample[1]<90,
        'Real red source artwork outside the CropBox must fill each gutter: '+JSON.stringify(rgb));
    const projectDownload=page.waitForEvent('download',{timeout:60000});
    await page.locator('#saveProject').click();
    const archive=fs.readFileSync(await (await projectDownload).path());
    const zip=await JSZip.loadAsync(archive);
    const meta=JSON.parse(await zip.file('project.json').async('string'));
    assert.equal(meta.settings.print_box,'crop');
    await page.locator('#projectOpen').setInputFiles({
      name:'crop-mode.zip',mimeType:'application/zip',buffer:archive});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project reopened'),
      null,{timeout:60000});
    assert.equal(await page.locator('#print_box').inputValue(),'crop');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('original Mac project ZIP round-trips through native importer with independent backs and copies',
  {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({headless:true,
    ...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await openImportPage(page,server);
    await openAdvancedSettings(page);
    await page.locator('#mac-project-save').evaluate(el=>{el.open=true;});
    const source=await fixture(true);
    await page.locator('#art').setInputFiles({name:'native-roundtrip.pdf',
      mimeType:'application/pdf',buffer:source});
    await page.waitForFunction(()=>!document.querySelector('#saveNative').disabled,
      null,{timeout:30000});
    await page.locator('#back').selectOption('last');
    await page.locator('#overrides').fill('1:2, 2:3');
    // Native print geometry cannot silently substitute for browser measured trim.
    await page.locator('#saveNative').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent
      .includes('cannot reproduce measured trim'),null,{timeout:15000});
    assert.equal(await page.locator('#nativeDownload').isHidden(),true);
    await page.locator('#print_box').selectOption('pdfAuto');
    const dl=page.waitForEvent('download',{timeout:60000});
    await page.locator('#saveNative').click();
    const zipData=fs.readFileSync(await (await dl).path());
    const zip=await JSZip.loadAsync(zipData,{checkCRC32:true});
    assert.deepEqual(Object.keys(zip.files).sort(),
      ['OPEN ON MAC.txt','artwork.pdf','cards.pnpomatic']);
    const nativeRaw=await zip.file('cards.pnpomatic').async('string');
    const legacy=require('../web/legacy-project.js').parse(nativeRaw);
    assert.equal(legacy.settings.lockPairs,true);
    assert.deepEqual(legacy.cards.map(c=>c.front?.pageIndex??null),[0,0,1,1,1]);
    assert.deepEqual(legacy.cards.map(c=>c.back?.pageIndex??null),[2,2,2,2,2]);
    const art=Buffer.from(await zip.file('artwork.pdf').async('uint8array'));
    assert.equal((await PDFLib.PDFDocument.load(art)).getPageCount(),3);
    // Unzip is all that is required: both original Mac files are relative.
    await page.locator('#guided-alternative-source').evaluate(el=>{el.open=true;});
    await page.locator('#legacy-import').evaluate(el=>{el.open=true;});
    await page.locator('#legacyFile').setInputFiles({name:'cards.pnpomatic',
      mimeType:'application/json',buffer:Buffer.from(nativeRaw)});
    await page.locator('#legacyArtwork').setInputFiles({name:'artwork.pdf',
      mimeType:'application/pdf',buffer:art});
    await page.locator('#legacyLoad').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent
      .includes('Opened 5 cards from 1 source'),null,{timeout:60000});
    assert.equal(await page.locator('#deck-count').textContent(),'5');
    await page.locator('#deck-edit').evaluate(el=>{el.open=true;});
    assert.equal(await page.locator('#deck-side').inputValue(),'pair');
    // Independent side-move selection is represented by unlocked native pairs.
    await page.locator('#deck-side').selectOption('back');
    const unlockedDownload=page.waitForEvent('download',{timeout:60000});
    await page.locator('#saveNative').click();
    const unlockedZip=await JSZip.loadAsync(
      fs.readFileSync(await (await unlockedDownload).path()));
    const unlocked=require('../web/legacy-project.js').parse(
      await unlockedZip.file('cards.pnpomatic').async('string'));
    assert.equal(unlocked.settings.lockPairs,false);
    assert.deepEqual(errors,[]);
  }finally{
    await browser.close();await new Promise(resolve=>server.close(resolve));
  }
});


// Real browser decoding, not a stub: common BMP and WebP fixtures must become
// card source PDFs on both Chromium and WebKit without changing other paths.
test('BMP/WebP image import and WebP ZIP import work in both browser engines',
  {timeout:120000},async()=>{
  const server=await serve();
  const browser=await browserType.launch({headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})});
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    const samples=[
      ['standard.bmp','image/bmp'],
      ['webp.webp','image/webp']
    ];
    for(const [filename,mimeType] of samples){
      const buffer=fs.readFileSync(path.join(root,'test-fixtures/03-image-formats',filename));
      await page.locator('#art').setInputFiles({name:filename,mimeType,buffer});
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('image cards loaded'),
        null,{timeout:30000});
      assert.equal(await page.locator('#export').isDisabled(),false,filename+' must be exportable');
      assert.ok(await page.locator('#canvas').evaluate(canvas=>canvas.width>0&&canvas.height>0),
        filename+' must be previewable');
    }
    const archive=new JSZip();
    archive.file('deck/front.webp',
      fs.readFileSync(path.join(root,'test-fixtures/03-image-formats/webp.webp')));
    const zipped=await archive.generateAsync({type:'nodebuffer'});
    await page.locator('#art').setInputFiles({name:'webp-deck.zip',mimeType:'application/zip',buffer:zipped});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('image cards loaded'),
      null,{timeout:30000});
    assert.equal(await page.locator('#export').isDisabled(),false);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('one browser/Mac workflow exports separate front and duplex-mirrored back passes, then reopens the choice',
  {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try{
    const page=await browser.newPage({acceptDownloads:true});
    const errors=[];page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    await openAdvancedSettings(page);
    await setOutput(page,'make_digital',false);
    await setOutput(page,'make_print',true);
    const doc=await PDFLib.PDFDocument.create();
    const colors=[
      PDFLib.rgb(.8,.1,.1),PDFLib.rgb(.1,.8,.1),
      PDFLib.rgb(.1,.1,.8),PDFLib.rgb(.8,.8,.1)
    ];
    for(const color of colors){
      const sheet=doc.addPage([180,252]);
      sheet.drawRectangle({x:0,y:0,width:180,height:252,color});
    }
    await page.locator('#art').setInputFiles({
      name:'paired-cards.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())
    });
    await page.waitForFunction(()=>{
      const editor=document.querySelector('#deck-edit');
      return editor&&!editor.hidden&&document.querySelector('#deck-count').textContent==='4'&&
        !document.querySelector('#saveProject').disabled;
    },null,{timeout:20000});
    await page.locator('#print_pairing').selectOption('alternating');
    await page.waitForFunction(()=>!document.querySelector('#export').disabled);
    const sample=async(bytes,positions)=>page.evaluate(async({bytes,positions})=>{
      const doc=await pdfjsLib.getDocument({data:new Uint8Array(bytes)}).promise;
      const sheet=await doc.getPage(1),viewport=sheet.getViewport({scale:1});
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await sheet.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
      const ctx=canvas.getContext('2d');
      const samples=positions.map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data));
      canvas.width=0;canvas.height=0;
      return samples;
    },{bytes:Array.from(bytes),positions});
    const assertColor=(actual,expected)=>{
      expected.forEach((v,i)=>assert.ok(Math.abs(actual[i]-v)<=12,
        'Printed pass has wrong source color: '+JSON.stringify(actual)+' expected '+expected));
    };
    await page.locator('#print_sides').selectOption('front');
    assert.match(await page.locator('#budgetSummary').textContent(),/fronts only/);
    let waiting=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    let download=await waiting;
    assert.match(download.suggestedFilename(),/fronts-nine-up\.pdf$/);
    let bytes=fs.readFileSync(await download.path());
    assert.equal((await PDFLib.PDFDocument.load(bytes)).getPageCount(),1);
    let samples=await sample(bytes,[[126,144],[306,144]]);
    assertColor(samples[0],[204,26,26,255]);
    assertColor(samples[1],[26,26,204,255]);

    await page.locator('#print_sides').selectOption('back');
    assert.match(await page.locator('#budgetSummary').textContent(),/backs only/);
    waiting=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    download=await waiting;
    assert.match(download.suggestedFilename(),/backs-nine-up\.pdf$/);
    bytes=fs.readFileSync(await download.path());
    assert.equal((await PDFLib.PDFDocument.load(bytes)).getPageCount(),1);
    samples=await sample(bytes,[[486,144],[306,144]]);
    assertColor(samples[0],[26,204,26,255]);
    assertColor(samples[1],[204,204,26,255]);

    waiting=page.waitForEvent('download',{timeout:50000});
    await page.locator('#saveProject').click();
    download=await waiting;
    const project=fs.readFileSync(await download.path());
    await page.locator('#projectOpen').setInputFiles({
      name:'separate-passes.zip',mimeType:'application/zip',buffer:project
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project reopened'),
      null,{timeout:30000});
    assert.equal(await page.locator('#print_sides').inputValue(),'back');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('back registration changes rendered back ink only and survives portable project reopening',
  {timeout:120000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    await openAdvancedSettings(page);
    await setOutput(page,'make_digital',false);
    await setOutput(page,'make_print',true);
    const source=await PDFLib.PDFDocument.create();
    source.addPage([180,252]).drawRectangle({x:0,y:0,width:180,height:252,
      color:PDFLib.rgb(1,0,0)});
    const back=source.addPage([180,252]);
    back.drawRectangle({x:0,y:0,width:90,height:252,color:PDFLib.rgb(0,0,1)});
    back.drawRectangle({x:90,y:0,width:90,height:252,color:PDFLib.rgb(0,1,0)});
    await page.locator('#art').setInputFiles({name:'registration.pdf',
      mimeType:'application/pdf',buffer:Buffer.from(await source.save())});
    await page.waitForFunction(()=>!document.querySelector('#export').disabled);
    await page.locator('#print_pairing').selectOption('alternating');
    await page.locator('#print_back_x').evaluate(el=>{el.closest('details').open=true;});
    const render=async(bytes)=>page.evaluate(async(data)=>{
      const doc=await pdfjsLib.getDocument({data:Uint8Array.from(data)}).promise;
      const sample=[];
      for(const number of [1,2]){
        const p=await doc.getPage(number),viewport=p.getViewport({scale:1});
        const canvas=document.createElement('canvas');
        canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        const ctx=canvas.getContext('2d');
        await p.render({canvasContext:ctx,viewport}).promise;
        const x=number===1?126:489;
        sample.push(Array.from(ctx.getImageData(x,Math.round(viewport.height-650),1,1).data));
        canvas.width=0;canvas.height=0;
      }
      await doc.destroy();return sample;
    },Array.from(bytes));
    let download=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    const normal=await render(fs.readFileSync(await (await download).path()));
    assert.ok(normal[0][0]>200&&normal[0][1]<60,'Front should be red');
    assert.ok(normal[1][1]>200&&normal[1][2]<60,'Unshifted back should be green');
    await page.locator('#print_back_x').fill('2');
    await page.locator('#print_back_x').dispatchEvent('change');
    download=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    const shifted=await render(fs.readFileSync(await (await download).path()));
    assert.deepEqual(shifted[0],normal[0],'Back correction must leave fronts untouched');
    assert.ok(shifted[1][2]>200&&shifted[1][1]<60,'Shifted back should be blue');
    download=page.waitForEvent('download',{timeout:50000});
    await page.locator('#saveProject').click();
    const project=fs.readFileSync(await (await download).path());
    await page.locator('#projectOpen').setInputFiles({
      name:'registration-project.zip',mimeType:'application/zip',buffer:project});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project reopened'),
      null,{timeout:30000});
    assert.equal(await page.locator('#print_back_x').inputValue(),'2');
    assert.equal(await page.locator('#print_back_y').inputValue(),'0');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('primary source picker reopens a saved project; alternative source methods stay discoverable',
  {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    assert.equal(await page.locator('#guided-alternative-source').evaluate(el=>el.open),false);
    assert.equal(await page.locator('#art').isVisible(),true);
    assert.equal(await page.locator('#folder').isVisible(),false);
    assert.equal(await page.locator('#projectOpen').isVisible(),false);
    assert.equal(await page.locator('#legacyFile').isVisible(),false);
    assert.match(await page.locator('#source-help').textContent(),/saved project/);
    assert.equal(await page.locator('#guided-task-picker [data-task="print"]').isVisible(),true);
    assert.equal(await page.locator('#target_core').isVisible(),false);
    await page.locator('#guided-alternative-source summary').first().click();
    assert.equal(await page.locator('#folder').isVisible(),true);
    assert.equal(await page.locator('#projectOpen').isVisible(),true);
    assert.equal(await page.locator('#legacy-import').isVisible(),true);
    await page.locator('#guided-alternative-source summary').first().click();
    await page.locator('#art').setInputFiles({
      name:'card.png',mimeType:'image/png',buffer:generatedCard([80,120,160])
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('image cards loaded'),
      null,{timeout:30000});
    await setOutput(page,'make_print',true);
    await setOutput(page,'make_digital',false);
    const downloading=page.waitForEvent('download',{timeout:30000});
    await page.locator('#saveProject').click();
    const saved=fs.readFileSync(await (await downloading).path());
    const entries=await JSZip.loadAsync(saved);
    assert.ok(entries.file('project.json'));
    await page.locator('#art').setInputFiles({
      name:'reopen-through-primary.zip',mimeType:'application/zip',buffer:saved
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Project reopened'),
      null,{timeout:30000});
    assert.equal(await page.locator('#make_print').isChecked(),true);
    assert.equal(await page.locator('#make_digital').isChecked(),false);
    assert.match(await page.locator('#project-name').textContent(),/reopen-through-primary.zip/);
    assert.equal(await page.locator('#export').isDisabled(),false);
    assert.equal(await page.locator('#guided-alternative-source').evaluate(el=>el.open),false);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});


test('purpose-first tasks switch exclusively, platforms require a choice, and combinations are deliberate',
  {timeout:90000},async()=>{
  const server=await serve(),browser=await browserType.launch({
    headless:true,...(browserType===chromium?{args:['--no-sandbox']}:{})
  });
  try{
    const page=await browser.newPage({acceptDownloads:true}),errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    await openImportPage(page,server);
    const task=mode=>page.locator('#guided-task-picker [data-task="'+mode+'"]');
    assert.equal(await task('cards').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#guided-combine').evaluate(el=>el.open),false);
    assert.equal(await page.locator('#target_core').isVisible(),false);
    // A platform chosen directly from the initial card task is a switch, not
    // an accidental extra export.
    await page.locator('#guided-online').evaluate(el=>{el.open=true;});
    await page.locator('#target_tabletop_simulator').check();
    assert.equal(await page.locator('#make_print').isChecked(),false);
    assert.equal(await page.locator('#target_core').isChecked(),false);
    assert.equal(await task('online').getAttribute('aria-pressed'),'true');
    await task('cards').click();
    await task('print').click();
    assert.equal(await task('print').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#make_print').isChecked(),true);
    assert.equal(await page.locator('#make_digital').isChecked(),false);
    assert.equal(await page.locator('#target_core').isChecked(),false);
    assert.equal(await page.locator('#export').textContent(),'Make printable PDF');
    await page.locator('#guided-combine').evaluate(el=>{el.open=true;});
    // An old print-only project can retain inactive digital preferences.
    // The visible checkbox must represent actual exports, not latent settings.
    await page.locator('#target_core').evaluate(el=>{el.checked=true;});
    assert.equal(await page.locator('#make_digital').isChecked(),false);
    assert.equal(await page.locator('#include-finished').isChecked(),false);
    // Inactive tabletop preferences must not hitchhike into a finished-card job.
    await page.locator('#target_tabletop_playground').evaluate(el=>{el.checked=true;});
    await page.locator('#include-finished').check();
    assert.equal(await page.locator('#make_digital').isChecked(),true);
    assert.equal(await page.locator('#target_tabletop_playground').isChecked(),false);
    assert.equal(await page.locator('#export').textContent(),'Make printable and digital files');
    await task('print').click();
    await page.locator('#target_core').evaluate(el=>{el.checked=true;});
    await page.locator('#target_tabletop_playground').evaluate(el=>{el.checked=true;});
    await page.locator('#guided-online').evaluate(el=>{el.open=true;});
    await page.locator('#target_tabletop_simulator').check();
    assert.equal(await page.locator('#target_core').isChecked(),false);
    assert.equal(await page.locator('#target_tabletop_playground').isChecked(),false);
    assert.equal(await page.locator('#make_digital').isChecked(),true);
    await task('cards').click();
    assert.equal(await page.locator('#make_print').isChecked(),false);
    assert.equal(await page.locator('#make_digital').isChecked(),true);
    assert.equal(await page.locator('#target_core').isChecked(),true);
    await task('online').click();
    assert.equal(await page.locator('#guided-online').evaluate(el=>el.open),true);
    assert.equal(await page.locator('#target_core').isChecked(),false);
    assert.match(await page.locator('#guided-choice').textContent(),/Choose an online platform/);
    await page.locator('#art').setInputFiles({
      name:'card.png',mimeType:'image/png',buffer:generatedCard([80,140,200])
    });
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('image cards loaded'),null,{timeout:30000});
    assert.equal(await page.locator('#export').isDisabled(),true);
    await page.locator('#target_tabletop_simulator').check();
    assert.equal(await page.locator('#export').isDisabled(),false);
    assert.equal(await page.locator('#export').textContent(),'Make online tabletop files');
    await page.locator('#guided-online').evaluate(el=>{el.open=false;});
    await task('online').click();
    assert.equal(await page.locator('#guided-online').evaluate(el=>el.open),true);
    assert.equal(await page.locator('#target_tabletop_simulator').isChecked(),true,
      'Reselecting Online play must retain the chosen platform');
    // Adding print requires opening the explicit Combine disclosure.
    assert.equal(await page.locator('#guided-combine').evaluate(el=>el.open),false);
    await setOutput(page,'make_print',true);
    assert.match(await page.locator('#guided-combine summary').textContent(),/2 selected/);
    assert.match(await page.locator('#guided-choice').textContent(),/print sheets.*online platform/);
    assert.equal(await page.locator('#export').textContent(),'Make printable and digital files');
    // A primary task button replaces, rather than silently accumulating, outputs.
    await task('print').click();
    assert.equal(await page.locator('#make_print').isChecked(),true);
    assert.equal(await page.locator('#make_digital').isChecked(),false);
    assert.equal(await page.locator('#target_tabletop_simulator').isChecked(),false);
    assert.equal(await page.locator('#guided-combine').evaluate(el=>el.open),false);
    const waiting=page.waitForEvent('download',{timeout:50000});
    await page.locator('#export').click();
    const file=await waiting;
    assert.match(file.suggestedFilename(),/\.pdf$/);
    assert.ok((fs.readFileSync(await file.path())).subarray(0,5).toString().startsWith('%PDF-'));
    const previousLink=await page.locator('#download').getAttribute('href');
    await task('print').click();
    assert.equal(await page.locator('#download').getAttribute('href'),previousLink,
      'Reselecting the current output must not invalidate a completed download');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
