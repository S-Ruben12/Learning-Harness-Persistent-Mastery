const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
test('distribution advertises the graph-only release',()=>{
  const manifest=require('../dist/manifest.json');
  assert.equal(manifest.version,'0.6.0');
  assert.doesNotMatch(manifest.description,/wiki|sync/i);
  assert.equal(manifest.minAppVersion,'0.7.0');
  assert.equal(manifest.backend,'combined.cjs');
  assert.doesNotMatch(manifest.description,/algebra/i);
});
test('packaged backend activates only the graph engine and cleans up',t=>{
  const fs=require('node:fs'),os=require('node:os');
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'combined-test-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const handlers={};
  const ctx={dataDirectory:directory,signal:new AbortController().signal,handle:(n,f)=>{handlers[n]=f;return()=>delete handlers[n]},learning:{graph:()=>({propositions:[],clusters:[],sessions:{}}),getSession:()=>null},registerTools:()=>()=>{},registerInstructions:()=>()=>{},events:{on:()=>()=>{},emit:()=>{}}};
  const api=require('../dist/'+require('../dist/manifest.json').backend);
  const dispose=api.activate(ctx);
  assert.equal(handlers.report,undefined,'algebra handlers removed');
  assert.equal(handlers.start,undefined);
  assert.deepEqual(handlers['graph-report']().nodes,[]);
  dispose();assert.equal(handlers['graph-report'],undefined);
  assert.equal(fs.existsSync(path.join(__dirname,'../dist/backend.cjs')),false);
});
test('frontend registers one Mastery view and its sidebar + graph actions',async()=>{
  const {activate}=await import(pathToFileURL(path.join(__dirname,'../dist/main.js')).href);
  const views=[],actions=[],places=[];
  activate({registerView:v=>views.push(v),registerAction:a=>actions.push(a),placeAction:p=>places.push(p),app:{openView(){}}});
  assert.deepEqual(views.map(v=>v.id),['mastery']);
  assert.ok(actions.find(v=>v.name==='Open Mastery'));
  assert.ok(places.find(p=>p.location==='sidebar'));
  assert.ok(places.find(p=>p.location==='graph'));
});
