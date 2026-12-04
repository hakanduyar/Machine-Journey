import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { importBundle, digest } from './import-media-bundle.mjs';
async function fixture(t) {
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'journey-import-test-'));t.after(async()=>{assert.ok(dir.startsWith(path.join(os.tmpdir(),'journey-import-test-')));await fs.rm(dir,{recursive:true,force:true});});
 const root=path.join(dir,'app'),bundleDir=path.join(dir,'bundle');await fs.mkdir(path.join(root,'public/media'),{recursive:true});await fs.mkdir(bundleDir);await fs.writeFile(path.join(root,'public/media/city-sources-extra.json'),'[]\n');
 const files={loop:'loop.mp4',poster:'poster.jpg',credits:'CREDITS.txt'};for(const [k,f]of Object.entries(files))await fs.writeFile(path.join(bundleDir,f),k==='credits'?'Pexels / fixture author':k);
 const item={key:'pexels:123',city:'new-york',viewId:'new-york-fixture-view',source:'https://www.pexels.com/video/test-123/',originalMedia:'https://videos.pexels.com/video-files/123/123-hd.mp4',license:'Pexels License',licenseUrl:'https://www.pexels.com/license/',credit:'Fixture author',reviewRef:'independent-fixture',locationClaim:'Publisher city claim',provenanceLevel:'publisher',notes:'Fixed view, dissolve',exactCameraCoordinatesVerified:false,originalSha256:'a'.repeat(64),loopSha256:digest('loop'),posterSha256:digest('poster'),creditsSha256:digest('Pexels / fixture author'),files};
 const manifest={schemaVersion:2,admission:'INDEPENDENT_MEDIA_APPROVED_NOT_RUNTIME_ADMITTED',items:[item]};
 const opts={root,bundleDir,baselineData:{cities:[{id:'new-york'}],records:[]}};
 const save=async()=>{const bytes=JSON.stringify(manifest);await fs.writeFile(path.join(bundleDir,'manifest.json'),bytes);opts.approvedManifestSha=digest(bytes);};await save();return {opts,item,manifest,save};
}
test('dryrun writes nothing; apply exact assets once; repeat writes zero',async t=>{const f=await fixture(t);assert.equal((await importBundle(f.opts)).filesWritten,0);assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'))),[]);const a=await importBundle({...f.opts,apply:true});assert.equal(a.filesWritten,4);const before=await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'));const b=await importBundle({...f.opts,apply:true});assert.equal(b.filesWritten,0);assert.equal(b.unchanged,1);assert.deepEqual(await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json')),before);});
test('requires exact externally approved manifest bytes',async t=>{const f=await fixture(t);await assert.rejects(importBundle({...f.opts,approvedManifestSha:undefined}),/explicit/);await assert.rejects(importBundle({...f.opts,approvedManifestSha:'b'.repeat(64)}),/SHA mismatch/);});
test('rejects prepared but unreviewed bundles and unknown cities',async t=>{const f=await fixture(t);f.manifest.admission='PREPARED_UNREVIEWED';await f.save();await assert.rejects(importBundle(f.opts),/approved schema/);f.manifest.admission='INDEPENDENT_MEDIA_APPROVED_NOT_RUNTIME_ADMITTED';f.item.city='unknown';await f.save();await assert.rejects(importBundle(f.opts),/key\/city/);});
test('rejects input path traversal and symlink escapes',async t=>{const f=await fixture(t);f.item.files.loop='../outside.mp4';await f.save();await assert.rejects(importBundle(f.opts),/relative asset/); const outside=path.join(path.dirname(f.opts.root),'outside');await fs.mkdir(outside);await fs.writeFile(path.join(outside,'loop.mp4'),'loop');await fs.symlink(outside,path.join(f.opts.bundleDir,'escape'),'junction');f.item.files.loop='escape/loop.mp4';await f.save();await assert.rejects(importBundle(f.opts),/escapes bundle/);});
test('tampered bytes and source binding fail before writes',async t=>{const f=await fixture(t);await fs.writeFile(path.join(f.opts.bundleDir,'loop.mp4'),'wrong');await assert.rejects(importBundle({...f.opts,apply:true}),/asset hash/);f.item.originalMedia='https://evil.example/123.mp4';await f.save();await assert.rejects(importBundle(f.opts),/binding/);assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'))),[]);});
test('view, original hash, URL and source collisions are global, not per city',async t=>{const f=await fixture(t);for(const c of [{reviewedView:{viewId:f.item.viewId}},{originalSha256:f.item.originalSha256.toUpperCase()},{originalAssetUrl:f.item.originalMedia},{provenance:{sourceUrl:f.item.source}}])await assert.rejects(importBundle({...f.opts,baselineData:{cities:[{id:'new-york'}],records:[{cityId:'tokyo',feedId:'old',...c}]}}),/alias collision/);});
test('duplicate incoming items fail before partial application',async t=>{const f=await fixture(t);f.manifest.items.push({...f.item});await f.save();await assert.rejects(importBundle({...f.opts,apply:true}),/duplicate/);assert.equal((await fs.readdir(path.join(f.opts.root,'public/media'))).length,1);});
test('existing destination tamper is not overwritten',async t=>{const f=await fixture(t);await importBundle({...f.opts,apply:true});await fs.writeFile(path.join(f.opts.root,'public/media/city-new-york-pexels-123/loop.mp4'),'wrong');await assert.rejects(importBundle({...f.opts,apply:true}),/existing asset mismatch/);});
test('notes arrays preserve each disclosure and reject unsafe or nonstring entries',async t=>{
 const f=await fixture(t);f.item.notes=['Fixed crop disclosed.','Visible dissolve remains.','City claim only.','Same source and view.','Independent review required.'];await f.save();await importBundle({...f.opts,apply:true});const rows=JSON.parse(await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json')));assert.equal(rows[0].loopNote,'Archived footage, not live. '+f.item.notes.join(' '));
 for(const notes of [[],['valid',null],['valid',7],['valid','C:/Users/person/private'],['valid','password=example'],['valid','https://fixture-user:fixture-password@example.org']]){f.item.notes=notes;await f.save();await assert.rejects(importBundle(f.opts),/metadata: notes/);}
});
async function mevaFixture(t){const f=await fixture(t),name='2018-03-15.14-50-00.14-55-00.bus.G505.r13.avi',u='https://mevadata-public-01.s3.amazonaws.com/drops-123-r13/2018-03-15/14/'+name;Object.assign(f.item,{key:'meva:'+name,city:'butlerville',viewId:'butlerville-g505-canopy-driveway',source:u,originalMedia:u,license:'CC BY 4.0',licenseUrl:'https://mevadata.org/resources/MEVA-data-license.txt',provenanceLevel:'official-camera-location',trim:{start:129,end:149},notes:'Same G505 hardware, distinct reviewed composition; aim or zoom change unknown.'});f.opts.baselineData.cities=[{id:'butlerville'}];await f.save();return f;}
test('MEVA distinct view preserves source hardware, window and explicit allowlist; repeat zero',async t=>{const f=await mevaFixture(t);f.item.privateExtra='C:/Users/private';f.item.trim.privateExtra='password=private';await f.save();const dry=await importBundle(f.opts),applied=await importBundle({...f.opts,apply:true});assert.equal(applied.filesWritten,4);assert.deepEqual(applied.feedIds,dry.feedIds);const raw=await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'),'utf8'),rows=JSON.parse(raw);assert.equal(rows[0].sourceCameraId,'G505');assert.deepEqual(applied.feedIds,[rows[0].feedId]);assert.ok((await fs.stat(path.join(f.opts.root,'public/media',applied.feedIds[0],'loop.mp4'))).isFile());assert.deepEqual(rows[0].sourceWindow,{start:129,end:149});assert.equal(raw.includes('private'),false);assert.equal((await importBundle({...f.opts,apply:true})).filesWritten,0);});
test('MEVA rejects wrong host, source key, license, city, and replay aliases',async t=>{const f=await mevaFixture(t),original={...f.item};for(const patch of [{source:f.item.source.replace('/14/','/15/'),originalMedia:f.item.originalMedia.replace('/14/','/15/')},{originalMedia:f.item.originalMedia.replace('mevadata-public-01.s3.amazonaws.com','evil.example')},{key:f.item.key.replace('G505','G506')},{license:'unknown'},{trim:{start:149,end:129}},{city:'paris'}]){Object.assign(f.item,original,patch);await f.save();await assert.rejects(importBundle(f.opts));}Object.assign(f.item,original);await f.save();await assert.rejects(importBundle({...f.opts,baselineData:{cities:[{id:'butlerville'}],records:[{cityId:'butlerville',feedId:'old',originalAssetUrl:f.item.originalMedia,reviewedView:{viewId:'old-view'}}]}}),/alias collision/);});
test('MEVA accepts observed recording-end-hour folders, rejects unrelated hour',async t=>{const f=await mevaFixture(t),name='2018-03-12.10-55-00.11-00-00.hospital.G341.r13.avi',u='https://mevadata-public-01.s3.amazonaws.com/drops-123-r13/2018-03-12/11/'+name;Object.assign(f.item,{key:'meva:'+name,source:u,originalMedia:u});await f.save();assert.equal((await importBundle(f.opts)).added,1);f.item.source=f.item.originalMedia=u.replace('/11/','/09/');await f.save();await assert.rejects(importBundle(f.opts),/binding/);});
async function commonsFixture(t){
 const f=await fixture(t),name='Timelapse_of_a_road_bridge_in_Tokyo_and_a_moat.webm';
 Object.assign(f.item,{key:'commons:'+name,city:'tokyo',viewId:'tokyo-shimizu-bori-road-bridges',source:'https://commons.wikimedia.org/wiki/File:'+name,originalMedia:'https://upload.wikimedia.org/wikipedia/commons/5/59/'+name,license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',credit:'The Nature Box',provenanceLevel:'publisher-city-claim',locationClaim:'Author identifies Shimizu-bori moat in Tokyo; no camera GPS',trim:{start:3.5,end:18.5},notes:'Source timelapse, disclosed boundary dissolve',commons:{fileTitle:'File:'+name,revision:'546702357',sourcePageSha256:'c'.repeat(64),author:'The Nature Box',derivativeLicense:'CC BY-SA 4.0',derivativeLicenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',derivativeChanges:'Excerpt, muted, resized and boundary dissolve; derivative CC BY-SA 4.0.'}});
 const credit=[f.item.source,f.item.originalMedia,f.item.licenseUrl,f.item.commons.author,f.item.commons.derivativeChanges].join('\n');await fs.writeFile(path.join(f.opts.bundleDir,'CREDITS.txt'),credit);f.item.creditsSha256=digest(credit);f.opts.baselineData.cities=[{id:'tokyo'}];await f.save();return f;
}
test('Commons observed file binding preserves ShareAlike provenance; allowlist and repeat zero',async t=>{
 const f=await commonsFixture(t);f.item.privateExtra='C:/Users/private';f.item.commons.privateExtra='password=private';f.item.trim.privateExtra='private';await f.save();
 const dry=await importBundle(f.opts),applied=await importBundle({...f.opts,apply:true});const raw=await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'),'utf8'),rows=JSON.parse(raw);
 assert.deepEqual(dry.feedIds,applied.feedIds);assert.equal(applied.feedIds[0],rows[0].feedId);assert.equal(rows[0].commons.derivativeLicense,'CC BY-SA 4.0');assert.equal(rows[0].commons.author,'The Nature Box');assert.equal(rows[0].archiveLabel,'ARCHIVE / TIMELAPSE');assert.equal(raw.includes('private'),false);assert.equal((await importBundle({...f.opts,apply:true})).filesWritten,0);
});
test('Commons rejects wrong file/path/host/license, derivative mismatch and missing attribution',async t=>{
 const f=await commonsFixture(t),base=structuredClone(f.item);
 for(const patch of [{credit:'file:C:/private'},{locationClaim:'file:/tmp/private'},{notes:'file:C:/private'},{notes:'file:/tmp/private'},{commons:{...base.commons,author:'file:C:/private'}},{commons:{...base.commons,derivativeChanges:'file:/tmp/private'}},{originalMedia:f.item.originalMedia.replace('/5/59/','/a/ab/')},{originalMedia:f.item.originalMedia.replace('upload.wikimedia.org','evil.example')},{key:'commons:Other.webm'},{license:'CC BY-SA 3.0'},{commons:{...base.commons,derivativeLicense:'CC BY 4.0'}},{commons:{...base.commons,author:'password=private'}},{trim:{start:20,end:10}}]){Object.assign(f.item,structuredClone(base),patch);await f.save();await assert.rejects(importBundle(f.opts));}
 Object.assign(f.item,base);const bad='No attribution';await fs.writeFile(path.join(f.opts.bundleDir,'CREDITS.txt'),bad);f.item.creditsSha256=digest(bad);await f.save();await assert.rejects(importBundle(f.opts),/credits mismatch/);
});
test('Commons CC BY-SA 2.0 requires exact license URL and equal derivative license; unknown licenses rejected',async t=>{
 const f=await commonsFixture(t),url2='https://creativecommons.org/licenses/by-sa/2.0/',setCredits=async()=>{const credit=[f.item.source,f.item.originalMedia,f.item.licenseUrl,f.item.commons.author,f.item.commons.derivativeChanges].join('\n');await fs.writeFile(path.join(f.opts.bundleDir,'CREDITS.txt'),credit);f.item.creditsSha256=digest(credit);};
 Object.assign(f.item,{license:'CC BY-SA 2.0',licenseUrl:url2});Object.assign(f.item.commons,{derivativeLicense:'CC BY-SA 2.0',derivativeLicenseUrl:url2});await setCredits();await f.save();
 const base=structuredClone(f.item);
 for(const patch of [{commons:{...base.commons,derivativeLicense:'CC BY-SA 4.0'}},{commons:{...base.commons,derivativeLicenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/'}},{licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/'},{license:'CC BY-SA 3.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/3.0/',commons:{...base.commons,derivativeLicense:'CC BY-SA 3.0',derivativeLicenseUrl:'https://creativecommons.org/licenses/by-sa/3.0/'}},{license:'CC BY 1.0',licenseUrl:'https://creativecommons.org/licenses/by/1.0/',commons:{...base.commons,derivativeLicense:'CC BY 1.0',derivativeLicenseUrl:'https://creativecommons.org/licenses/by/1.0/'}}]){Object.assign(f.item,structuredClone(base),patch);await setCredits();await f.save();await assert.rejects(importBundle(f.opts),/unsupported Commons license or derivative ShareAlike/);}
 Object.assign(f.item,structuredClone(base));await setCredits();await f.save();
 const applied=await importBundle({...f.opts,apply:true}),rows=JSON.parse(await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'),'utf8'));
 assert.equal(applied.added,1);assert.equal(rows[0].license,'CC BY-SA 2.0');assert.equal(rows[0].licenseUrl,url2);assert.equal(rows[0].commons.derivativeLicense,'CC BY-SA 2.0');assert.equal(rows[0].commons.derivativeLicenseUrl,url2);
});
test('Commons accepts a literal comma in the real filename with exact MD5/source binding; slash, control and mismatched bindings rejected',async t=>{
 const f=await commonsFixture(t),name='Rue_de_Courcelles,_Paris_April_2009.ogv',md5=crypto.createHash('md5').update(name).digest('hex'),media=`https://upload.wikimedia.org/wikipedia/commons/${md5[0]}/${md5.slice(0,2)}/${name}`;
 const setCredits=async()=>{const credit=[f.item.source,f.item.originalMedia,f.item.licenseUrl,f.item.commons.author,f.item.commons.derivativeChanges].join('\n');await fs.writeFile(path.join(f.opts.bundleDir,'CREDITS.txt'),credit);f.item.creditsSha256=digest(credit);};
 Object.assign(f.item,{key:'commons:'+name,source:'https://commons.wikimedia.org/wiki/File:'+name,originalMedia:media});f.item.commons.fileTitle='File:'+name;await setCredits();await f.save();
 const base=structuredClone(f.item);
 const bad=[{key:'commons:Rue/de_Courcelles,_Paris_April_2009.ogv'},{key:'commons:Rue_de_Courcelles,_Paris\nApril_2009.ogv'},{key:'commons:Rue_de_Courcelles,_Paris\u0000April_2009.ogv'},{key:'commons:Rue_de_Courcelles,_Paris_April_2009.ogv;x.ogv'},{key:'commons:Rue_de_Courcelles,Paris_April_2009.ogv'},{source:'https://commons.wikimedia.org/wiki/File:Rue_de_Courcelles%2C_Paris_April_2010.ogv'},{source:'https://commons.wikimedia.org/wiki/File:Rue_de_Courcelles%2F_Paris_April_2009.ogv'},{originalMedia:media.replace(`/${md5[0]}/${md5.slice(0,2)}/`,'/0/00/')},{originalMedia:media.replace(',','%2F')},{commons:{...base.commons,fileTitle:'File:Rue_de_Courcelles_Paris_April_2009.ogv'}}];
 for(const patch of bad){Object.assign(f.item,structuredClone(base),patch);await setCredits();await f.save();await assert.rejects(importBundle(f.opts));}
 Object.assign(f.item,structuredClone(base));await setCredits();await f.save();
 const applied=await importBundle({...f.opts,apply:true}),rows=JSON.parse(await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'),'utf8'));
 assert.equal(applied.added,1);assert.equal(rows[0].originalAssetKey,'commons/'+name);assert.equal(rows[0].commons.fileTitle,'File:'+name);
});
test('Commons CC BY 3.0 quoted metadata preserves exact binding and attribution without entering filesystem names',async t=>{
 const f=await commonsFixture(t),name='Bosphorus_"fixture_view".webm',encoded=encodeURIComponent(name),md5=crypto.createHash('md5').update(name).digest('hex'),licenseUrl='https://creativecommons.org/licenses/by/3.0/';
 Object.assign(f.item,{key:'commons:'+name,source:'https://commons.wikimedia.org/wiki/File:'+encoded,originalMedia:`https://upload.wikimedia.org/wikipedia/commons/${md5[0]}/${md5.slice(0,2)}/${encoded}`,license:'CC BY 3.0',licenseUrl});
 Object.assign(f.item.commons,{fileTitle:'File:'+name,derivativeLicense:'CC BY 3.0',derivativeLicenseUrl:licenseUrl,derivativeChanges:'Excerpt, muted, resized and boundary dissolve; derivative CC BY 3.0.'});
 const setCredits=async()=>{const credit=[f.item.source,f.item.originalMedia,f.item.licenseUrl,f.item.commons.author,f.item.commons.derivativeChanges].join('\n');await fs.writeFile(path.join(f.opts.bundleDir,'CREDITS.txt'),credit);f.item.creditsSha256=digest(credit);await f.save();};
 await setCredits();const base=structuredClone(f.item);
 for(const patch of [
  {licenseUrl:'https://creativecommons.org/licenses/by/4.0/'},
  {licenseUrl:'https://creativecommons.org/licenses/by/3.0'},
  {commons:{...base.commons,derivativeLicenseUrl:'https://creativecommons.org/licenses/by/4.0/'}},
  {commons:{...base.commons,derivativeLicense:'CC BY-SA 4.0'}},
  ...['../"view".webm','folder/"view".webm','folder\\"view".webm','view\n"name".webm','view\u0000"name".webm','%2e%2e%2f"view".webm'].map(value=>({key:'commons:'+value})),
  {source:base.source.replace(encoded,encodeURIComponent('Other_"view".webm'))},
  {originalMedia:base.originalMedia.replace(`/${md5[0]}/${md5.slice(0,2)}/`,'/0/00/')},
  {originalMedia:base.originalMedia.replace('upload.wikimedia.org','evil.example')},
  {commons:{...base.commons,fileTitle:'File:Other_"view".webm'}}
 ]){Object.assign(f.item,structuredClone(base),patch);await setCredits();await assert.rejects(importBundle({...f.opts,apply:true}));assert.deepEqual(await fs.readdir(path.join(f.opts.root,'public/media')),['city-sources-extra.json']);}
 Object.assign(f.item,structuredClone(base));await setCredits();
 const goodCredits=await fs.readFile(path.join(f.opts.bundleDir,'CREDITS.txt'),'utf8');
 for(const required of [f.item.source,f.item.originalMedia,licenseUrl,f.item.commons.author,f.item.commons.derivativeChanges]){
  const bad=goodCredits.replace(required,'omitted');await fs.writeFile(path.join(f.opts.bundleDir,'CREDITS.txt'),bad);f.item.creditsSha256=digest(bad);await f.save();await assert.rejects(importBundle({...f.opts,apply:true}),/credits mismatch/);
 }
 await setCredits();const dry=await importBundle(f.opts),applied=await importBundle({...f.opts,apply:true}),row=JSON.parse(await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'),'utf8'))[0];
 assert.deepEqual(applied.feedIds,dry.feedIds);assert.equal(applied.filesWritten,4);assert.match(row.feedId,/^city-tokyo-commons-[a-f0-9]{16}$/);assert.equal(row.originalAssetKey,'commons/'+name);assert.equal(row.commons.fileTitle,'File:'+name);assert.equal(row.license,'CC BY 3.0');assert.equal(row.licenseUrl,licenseUrl);assert.equal(row.commons.derivativeLicense,'CC BY 3.0');assert.equal(row.commons.derivativeLicenseUrl,licenseUrl);
 assert.deepEqual((await fs.readdir(path.join(f.opts.root,'public/media',row.feedId))).sort(),['CREDITS.txt','loop.mp4','poster.jpg']);assert.equal((await importBundle({...f.opts,apply:true})).filesWritten,0);
});
test('Commons original and source aliases rejected across cities',async t=>{const f=await commonsFixture(t);for(const record of [{originalAssetUrl:f.item.originalMedia},{originalSha256:f.item.originalSha256},{provenance:{sourceUrl:f.item.source}}])await assert.rejects(importBundle({...f.opts,baselineData:{cities:[{id:'tokyo'}],records:[{feedId:'existing',cityId:'paris',...record}]}}),/alias collision/);});

test('Commons credit file rejects local file URIs before write',async t=>{const f=await commonsFixture(t);const file=path.join(f.opts.bundleDir,'CREDITS.txt'),text=await fs.readFile(file,'utf8')+'\nfile:C:/private';await fs.writeFile(file,text);f.item.creditsSha256=digest(text);await f.save();await assert.rejects(importBundle({...f.opts,apply:true}),/private or missing credits/);});
async function iaFixture(t){
 const f=await fixture(t),page='https://creator.example.com/nyc-film';
 Object.assign(f.item,{key:'ia:NYCFixture',source:'https://archive.org/details/NYCFixture',originalMedia:'https://archive.org/download/NYCFixture/traffic.mp4',license:'CC BY 3.0',licenseUrl:'https://creativecommons.org/licenses/by/3.0/',provenanceLevel:'publisher-city-claim',trim:{start:0,end:8},notes:'Fixed Brooklyn traffic timelapse; visible loop wrap.',internetArchive:{itemIdentifier:'NYCFixture',fileName:'traffic.mp4',creator:'Fixture author',derivativeChanges:'Trim, resize, mute.',reviewDecision:'APPROVED',reviewer:'independent-fixture-reviewer'}});
 for(const kind of ['creator','license','city']){const text=kind+' evidence';f.item.internetArchive[kind+'EvidenceUrl']=page;f.item.internetArchive[kind+'EvidenceSha256']=digest(text);f.item.files[kind+'Evidence']=kind+'.txt';await fs.writeFile(path.join(f.opts.bundleDir,kind+'.txt'),text);}
 f.item.files.original='source.mp4';await fs.writeFile(path.join(f.opts.bundleDir,'source.mp4'),'source original');f.item.originalSha256=digest('source original');
 const credit=[f.item.source,f.item.originalMedia,f.item.licenseUrl,f.item.credit,f.item.internetArchive.derivativeChanges].join('\n');await fs.writeFile(path.join(f.opts.bundleDir,'CREDITS.txt'),credit);f.item.creditsSha256=digest(credit);await f.save();return f;
}
test('IA requires reviewed evidence and copies only three derivatives; repeat zero',async t=>{
 const f=await iaFixture(t);f.item.internetArchive.privateExtra='C:/private';await f.save();assert.equal((await importBundle(f.opts)).filesWritten,0);const a=await importBundle({...f.opts,apply:true});assert.equal(a.filesWritten,4);
 assert.deepEqual((await fs.readdir(path.join(f.opts.root,'public/media',a.feedIds[0]))).sort(),['CREDITS.txt','loop.mp4','poster.jpg']);
 const raw=await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'),'utf8'),row=JSON.parse(raw)[0];assert.equal(raw.includes('private'),false);assert.equal(row.internetArchive.creatorEvidenceSha256,f.item.internetArchive.creatorEvidenceSha256);assert.equal(row.originalAssetKey,'archive.org/NYCFixture/traffic.mp4');assert.equal((await importBundle({...f.opts,apply:true})).filesWritten,0);
});
test('IA rejects unreviewed, unsupported license, unbound source and unsafe evidence before writes',async t=>{
 const f=await iaFixture(t),base=structuredClone(f.item);
 for(const patch of [{reviewRef:''},{credit:'password=private'},{locationClaim:'access_token=private'},{license:'unknown'},{license:'CC BY-NC 3.0'},{originalMedia:f.item.originalMedia.replace('NYCFixture','Other')},{originalSha256:'f'.repeat(64)},{internetArchive:{...base.internetArchive,reviewDecision:'PENDING'}},{internetArchive:{...base.internetArchive,reviewer:''}},{internetArchive:{...base.internetArchive,licenseEvidenceUrl:base.source}},{internetArchive:{...base.internetArchive,cityEvidenceSha256:'f'.repeat(64)}},{internetArchive:{...base.internetArchive,creator:'password=private'}},{internetArchive:{...base.internetArchive,licenseEvidenceUrl:'https://fixture-user:fixture-password@example.org/evidence'}},{files:{...base.files,original:undefined}},{files:{...base.files,licenseEvidence:'../outside'}}]){
  Object.assign(f.item,structuredClone(base),patch);await f.save();await assert.rejects(importBundle({...f.opts,apply:true}));assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'))),[]);
 }
 Object.assign(f.item,base);await f.save();await assert.rejects(importBundle({...f.opts,approvedManifestSha:'f'.repeat(64)}),/SHA mismatch/);
 for(const r of [{originalSha256:base.originalSha256},{reviewedView:{viewId:base.viewId}},{originalAssetUrl:base.originalMedia}])await assert.rejects(importBundle({...f.opts,baselineData:{cities:[{id:'new-york'}],records:[{feedId:'previous',...r}]}}),/alias collision/);
});
test('IA verifies actual original, evidence and attribution bytes',async t=>{
 const f=await iaFixture(t);for(const name of ['source.mp4','creator.txt','license.txt','city.txt','loop.mp4']){const p=path.join(f.opts.bundleDir,name),bytes=await fs.readFile(p);await fs.writeFile(p,'tampered');await assert.rejects(importBundle({...f.opts,apply:true}),/hash mismatch/);await fs.writeFile(p,bytes);}
 await fs.writeFile(path.join(f.opts.bundleDir,'CREDITS.txt'),'missing');f.item.creditsSha256=digest('missing');await f.save();await assert.rejects(importBundle(f.opts),/credits mismatch/);
});
test('IA CC0 and public-domain mark need independently reviewed rights-holder statements',async t=>{
 const f=await iaFixture(t);for(const [license,licenseUrl] of [['CC0 1.0','https://creativecommons.org/publicdomain/zero/1.0/'],['Public domain','https://creativecommons.org/publicdomain/mark/1.0/']]){
 Object.assign(f.item,{license,licenseUrl});delete f.item.internetArchive.rightsClaimReviewed;await f.save();await assert.rejects(importBundle(f.opts),/rights-holder claim/);
 Object.assign(f.item.internetArchive,{rightsClaimReviewed:true,rightsHolder:'Fixture creator',rightsStatement:'Fixture creator explicitly declares this original work under the stated rights status.'});
 const credit=[f.item.source,f.item.originalMedia,licenseUrl,f.item.credit,f.item.internetArchive.derivativeChanges].join('\n');await fs.writeFile(path.join(f.opts.bundleDir,'CREDITS.txt'),credit);f.item.creditsSha256=digest(credit);await f.save();assert.equal((await importBundle(f.opts)).added,1);
 }
});

test('IA evidence URLs reject local hosts and decoded workstation paths, preserve public queries',async t=>{
 const f=await iaFixture(t);
 for(const bad of ['https://localhost/private-evidence','https://example.org/evidence#%2FUsers%2Ffixture-user%2Fprivate','https://example.org/Users/fixture-user/private/evidence.html','https://127.0.0.1/evidence','https://10.1.2.3/evidence','https://192.168.1.1/evidence','https://172.16.0.1/evidence','https://[::1]/evidence','https://[fd00::1]/evidence','https://[::ffff:127.0.0.1]/evidence','https://2130706433/evidence','https://intranet/evidence','https://files.internal/evidence','https://files.local/evidence','https://localhost./evidence','https://fixture-user:fixture-password@example.org/evidence','https://example.org/%55sers/fixture-user/evidence','https://example.org/%2555sers/fixture-user/evidence','https://example.org/data/%41ppData/evidence','https://example.org/PrivateProjects/evidence','https://example.org/evidence?file=%2Fhome%2Fuser%2Ffile']){
 f.item.internetArchive.licenseEvidenceUrl=bad;await f.save();await assert.rejects(importBundle({...f.opts,apply:true}),/evidence URL/);
 }
 f.item.internetArchive.licenseEvidenceUrl='https://creator.example.com/film%20rights?version=1&title=Brooklyn%20traffic&percent=100%25';await f.save();assert.equal((await importBundle(f.opts)).added,1);
});

test('IA evidence query credentials are rejected without echoing values',async t=>{
 const f=await iaFixture(t);
 for(const query of ['access_token=synthetic-fixture','TOKEN=synthetic-fixture','api_key=synthetic-fixture','key=synthetic-fixture','secret=synthetic-fixture','auth=synthetic-fixture','signature=synthetic-fixture','X-Amz-Signature=synthetic-fixture','%61ccess_token=synthetic-fixture','%2561ccess_token=synthetic-fixture','note=password%3Dsynthetic-fixture']){
 f.item.internetArchive.licenseEvidenceUrl='https://creator.example.com/evidence?'+query;await f.save();await assert.rejects(importBundle({...f.opts,apply:true}),e=>/credential-like evidence URL query/.test(e.message)&&!e.message.includes('synthetic-fixture'));
 }
});

test('Commons CC BY 2.0 accepts only its exact license pair and preserves derivative attribution',async t=>{
 const f=await commonsFixture(t),licenseUrl='https://creativecommons.org/licenses/by/2.0/';
 Object.assign(f.item,{license:'CC BY 2.0',licenseUrl});
 Object.assign(f.item.commons,{derivativeLicense:'CC BY 2.0',derivativeLicenseUrl:licenseUrl,derivativeChanges:'Daylight excerpt, muted, padded one row; derivative CC BY 2.0.'});
 const save=async()=>{const credit=[f.item.source,f.item.originalMedia,f.item.licenseUrl,f.item.commons.author,f.item.commons.derivativeChanges].join('\n');await fs.writeFile(path.join(f.opts.bundleDir,'CREDITS.txt'),credit);f.item.creditsSha256=digest(credit);await f.save();};
 await save();const base=structuredClone(f.item);
 for(const patch of [{licenseUrl:'https://creativecommons.org/licenses/by/3.0/'},{licenseUrl:'https://creativecommons.org/licenses/by/2.0'},{commons:{...base.commons,derivativeLicense:'CC BY-SA 2.0'}},{commons:{...base.commons,derivativeLicenseUrl:'https://creativecommons.org/licenses/by/3.0/'}}]){
  Object.assign(f.item,structuredClone(base),patch);await save();await assert.rejects(importBundle({...f.opts,apply:true}),/unsupported Commons license or derivative ShareAlike/);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'))),[]);
 }
 Object.assign(f.item,structuredClone(base));await save();const applied=await importBundle({...f.opts,apply:true});
 const rows=JSON.parse(await fs.readFile(path.join(f.opts.root,'public/media/city-sources-extra.json'),'utf8'));
 assert.equal(applied.added,1);assert.equal(rows[0].license,'CC BY 2.0');assert.equal(rows[0].licenseUrl,licenseUrl);
 assert.equal(rows[0].commons.derivativeLicense,'CC BY 2.0');assert.equal(rows[0].commons.derivativeChanges,base.commons.derivativeChanges);
 assert.equal((await importBundle({...f.opts,apply:true})).filesWritten,0);
});
