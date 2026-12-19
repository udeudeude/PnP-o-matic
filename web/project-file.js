/* Portable, self-contained editable project for browser and Mac WebKit.
 * This ZIP format is intentionally distinct from the legacy native .pnpomatic file.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.PnPProjectFile=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const FORMAT='pnp-o-matic-portable';
  const VERSION=1;
  const MAX_ARCHIVE=350*1024*1024;
  const MAX_ART=300*1024*1024;
  const MAX_TEMPLATE=50*1024*1024;
  const MAX_META=5*1024*1024;
  const settingIds=Object.freeze([
    'profile','left','right','top','bottom','radius','dpi',
    'print_paper','print_orientation','print_flip','print_cut',
    'print_size','print_width','print_height','print_pairing',
    'back','copies','overrides','make_print','make_digital',
    'target_core','target_tabletop_simulator','target_tabletop_playground',
    'target_tabletopia','target_playingcards_io','target_screentop',
    'target_board_game_arena','target_virtualtabletop_io'
  ]);
  const boolIds=new Set(['make_print','make_digital',
    ...settingIds.filter(id=>id.startsWith('target_'))]);
  const choices={
    profile:['manual','panda','tgc'],
    print_paper:['letter','a4'],print_orientation:['portrait','landscape'],
    print_flip:['longEdge','shortEdge'],print_cut:['edgeMarks','fullLines'],
    print_size:['poker','source','bridge','euro','tarot','square','custom'],
    print_pairing:['shared','alternating','halves','separate'],
    back:['none','last']
  };
  function bytes(value,limit,label){
    let data;
    if(value instanceof Uint8Array)data=value;
    else if(value instanceof ArrayBuffer)data=new Uint8Array(value);
    else if(ArrayBuffer.isView(value))data=new Uint8Array(value.buffer,value.byteOffset,value.byteLength);
    else throw new TypeError(label+' must be binary data.');
    if(!data.byteLength||data.byteLength>limit)throw new RangeError(label+' exceeds size limits.');
    return data;
  }
  function validSettings(settings){
    if(!settings||typeof settings!=='object'||Array.isArray(settings)||
      Object.keys(settings).length!==settingIds.length||
      Object.keys(settings).some(id=>!settingIds.includes(id)))
      throw new TypeError('Project settings are incomplete or unsupported.');
    for(const id of settingIds){
      const value=settings[id];
      if(boolIds.has(id)){
        if(typeof value!=='boolean')throw new TypeError('Invalid project checkbox: '+id);
      }else if(typeof value!=='string'||value.length>1024||
        (choices[id]&&!choices[id].includes(value))){
        throw new TypeError('Invalid project setting: '+id);
      }
    }
    if(!settings.make_print&&!settings.make_digital)
      throw new RangeError('The saved project has no selected output.');
    if(settings.print_pairing!=='shared'&&settings.make_digital)
      throw new RangeError('Per-card backs currently require print output.');
    return settings;
  }
  function validate(meta,CardPairs){
    if(!meta||typeof meta!=='object'||meta.format!==FORMAT||meta.version!==VERSION)
      throw new TypeError('Not a supported PnP-o-matic portable project.');
    validSettings(meta.settings);
    const s=meta.source;
    if(!s||!Number.isSafeInteger(s.pageCount)||s.pageCount<1||s.pageCount>10000||
      !Number.isSafeInteger(s.frontCount)||s.frontCount<0||
      !Number.isSafeInteger(s.backCount)||s.backCount<0)
      throw new RangeError('Invalid saved project source geometry.');
    if(meta.settings.print_pairing==='separate'){
      if(s.frontCount<1||s.backCount<1||s.frontCount+s.backCount!==s.pageCount)
        throw new RangeError('Separate front/back page counts do not match the source.');
    }else if(s.frontCount!==0||s.backCount!==0){
      throw new RangeError('Unexpected separate artwork in the project.');
    }
    const original=meta.settings.print_pairing==='separate'?
      CardPairs.fromSeparate(s.frontCount,s.backCount):
      CardPairs.fromPages(s.pageCount,meta.settings.print_pairing,
        {sharedBack:meta.settings.back==='last'});
    // The edit model verifies source identities and allowed back references
    // as well as page bounds; forged or broken projects cannot index other pages.
    const editor=CardPairs.createEditor(original);
    editor.restore(meta.cards);
    const t=meta.template;
    if(t!==null && (typeof t!=='object'||typeof t.name!=='string'||
      !/^[^/\\]{1,120}\.(pdf|png|jpe?g)$/i.test(t.name)||
      !['application/pdf','image/png','image/jpeg'].includes(t.type)))
      throw new TypeError('Invalid project template metadata.');
    return meta;
  }
  async function save({artwork,source,settings,cards,template=null,JSZip,CardPairs,outputType='blob'}){
    if(!JSZip||!CardPairs)throw new TypeError('Project ZIP and pair editor are required.');
    const art=bytes(artwork,MAX_ART,'Artwork');
    const metadata={format:FORMAT,version:VERSION,source,cards,settings,
      template:template?{name:template.name,type:template.type}:null};
    validate(metadata,CardPairs);
    const templateBytes=template?bytes(template.bytes,MAX_TEMPLATE,'Template'):null;
    const zip=new JSZip();
    zip.file('project.json',JSON.stringify(metadata),{compression:'DEFLATE'});
    zip.file('artwork.pdf',art,{binary:true,compression:'STORE'});
    if(templateBytes)zip.file('template',templateBytes,{binary:true,compression:'STORE'});
    return zip.generateAsync({type:outputType,compression:'DEFLATE',compressionOptions:{level:6}});
  }
  async function open(file,{JSZip,CardPairs}){
    if(!JSZip||!CardPairs)throw new TypeError('Project ZIP and pair editor are required.');
    if(!file||!Number.isFinite(file.size)||file.size<=0||file.size>MAX_ARCHIVE)
      throw new RangeError('Project archive is empty or too large (350 MB maximum).');
    const zip=await JSZip.loadAsync(file,{checkCRC32:true});
    const names=Object.keys(zip.files);
    if(names.length<2||names.length>3||names.some(name=>
      !['project.json','artwork.pdf','template'].includes(name)||zip.files[name].dir))
      throw new TypeError('Invalid project archive entries.');
    const metadataEntry=zip.file('project.json');
    const artEntry=zip.file('artwork.pdf');
    if(!metadataEntry||!artEntry)throw new TypeError('Project metadata or artwork is missing.');
    const size=(entry)=>entry?entry._data?.uncompressedSize:0;
    if(size(metadataEntry)>MAX_META||size(artEntry)>MAX_ART||
      size(zip.file('template'))>MAX_TEMPLATE)
      throw new RangeError('The project contains oversized data.');
    const metaString=await metadataEntry.async('string');
    if(metaString.length>MAX_META)throw new RangeError('Project metadata is oversized.');
    let meta;
    try{meta=JSON.parse(metaString);}catch(_){throw new TypeError('Project metadata is not valid JSON.');}
    validate(meta,CardPairs);
    if(Boolean(meta.template)!==Boolean(zip.file('template')))
      throw new TypeError('Project template contents do not match metadata.');
    const artwork=bytes(await artEntry.async('uint8array'),MAX_ART,'Artwork');
    const template=meta.template?{
      ...meta.template,bytes:bytes(await zip.file('template').async('uint8array'),MAX_TEMPLATE,'Template')
    }:null;
    return {artwork,source:meta.source,settings:meta.settings,cards:meta.cards,template};
  }
  return Object.freeze({FORMAT,VERSION,settingIds,validSettings,validate,save,open});
});
