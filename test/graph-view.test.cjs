const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {parseHTML} = require('linkedom');
const tick = () => new Promise(resolve=>setImmediate(resolve));
async function setup(call, app={}) {
  const {document,window} = parseHTML('<html><body><main></main></body></html>');
  global.document = document;
  const source = fs.readFileSync(path.join(__dirname,'../dist/assets/graph-view.js'),'utf8');
  const mod = await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const controller = new AbortController();
  const container = document.querySelector('main');
  const opened=[];
  const cleanup = mod.mountGraphView({call,app:{openView() {},openSession:id=>opened.push(id),...app}},container,controller.signal);
  await tick();
  return {document,window,container,controller,cleanup,opened};
}
const day=86400000, t0=Date.UTC(2026,10,20);
const node=(id,title,folder,level,extra={})=>({id,title,folder,level,label:level===null?'Unassessed':['','Novice','Developing','Competent','Proficient','Mastery'][level],
  lastStudiedAt:null,lastAssessedAt:null,lastVerifiedAt:null,reviewDue:false,evidenceSummary:'No scored learner evidence.',reason:'No evidence',estimated:level!==null,
  facets:[],prerequisites:[],calibration:{source:null,at:null},facetStatus:[],events:[],...extra});
const snapshot = {schemaVersion:1,generatedAt:'2026-11-25T00:00:00Z',nodes:[
  node('linear','Linear equations','Algebra',3,{lastStudiedAt:t0,facets:['Isolate','Distribute'],prerequisites:[],calibration:{source:'tutor',at:t0},
    reason:'Automatic tutor-estimated level; not certification.',facetStatus:[{facet:'Isolate',independentChecks:3,lastSuccessAt:t0,repairing:false,proficient:true,masteryReady:false}],
    events:[{id:'e1',at:t0,facet:'Isolate',correct:true,independent:true,mode:'recall',source:{chatId:'chat_one'}}]}),
  node('quad','Quadratics <script>bad()</script>','Algebra',1,{lastStudiedAt:t0+2*day,prerequisites:['linear']}),
  node('free','Free variable','Algebra',null,{lastStudiedAt:t0-day}),
  node('bio','Cells','Biology',4,{lastStudiedAt:t0-5*day,reviewDue:true,reason:'Reassessment due'})
]};
const folders = x => [...x.container.querySelectorAll('[data-folder]')];
const nodeRows = x => [...x.container.querySelectorAll('[data-node-id]')];
const click = (x,el) => el.dispatchEvent(new x.window.Event('click',{bubbles:true}));

test('opens as a closed folder list with average mastery, node count and last studied',async()=>{
  const x = await setup(async()=>snapshot);
  assert.deepEqual(folders(x).map(f=>f.dataset.folder),['Algebra','Biology']);
  assert.equal(nodeRows(x).length,0,'folders start closed');
  const algebra=folders(x)[0];
  assert.equal(algebra.querySelector('button').getAttribute('aria-expanded'),'false');
  assert.equal(algebra.querySelector('[data-cell="mastery"]').textContent,'2.0/5');
  assert.match(algebra.querySelector('[data-cell="mastery"]').getAttribute('title'),/2 of 3 nodes assessed/);
  assert.equal(algebra.querySelector('[data-cell="count"]').textContent,'3');
  assert.equal(algebra.querySelector('[data-cell="date"]').textContent,'2026-11-22');
  assert.equal(folders(x)[1].querySelector('[data-cell="mastery"]').textContent,'4.0/5');
  assert.ok(!/algebra starter/i.test(x.container.textContent));
  x.cleanup();
});
test('expanding a folder shows its nodes with explicit 0/5-5/5 badges and last studied, escaped',async()=>{
  const x = await setup(async()=>snapshot);
  click(x,folders(x)[0].querySelector('button'));
  assert.equal(folders(x)[0].querySelector('button').getAttribute('aria-expanded'),'true');
  const rows=nodeRows(x);assert.equal(rows.length,3);
  const linear=rows.find(r=>r.dataset.nodeId==='linear');
  assert.equal(linear.querySelector('[data-cell="mastery"]').textContent,'3/5');
  assert.equal(linear.querySelector('[data-cell="date"]').textContent,'2026-11-20');
  assert.equal(rows.find(r=>r.dataset.nodeId==='free').querySelector('[data-cell="mastery"]').textContent,'0/5');
  assert.equal(x.container.querySelectorAll('script').length,0);
  click(x,folders(x)[0].querySelector('button'));
  assert.equal(nodeRows(x).length,0);
  x.cleanup();
});
test('clicking a node opens a detail panel with estimate, rubric, prerequisites and evidence',async()=>{
  const x = await setup(async()=>snapshot);
  click(x,folders(x)[0].querySelector('button'));
  click(x,nodeRows(x).find(r=>r.dataset.nodeId==='quad'));
  let panel=x.container.querySelector('[data-detail]');
  assert.ok(panel,'detail panel');
  assert.match(panel.textContent,/Linear equations/,'prerequisite named');
  click(x,nodeRows(x).find(r=>r.dataset.nodeId==='linear'));
  panel=x.container.querySelector('[data-detail]');
  assert.equal(panel.dataset.detail,'linear');
  assert.match(panel.textContent,/3\/5 Competent/);
  assert.match(panel.textContent,/estimated/i);
  assert.match(panel.textContent,/Isolate/);
  assert.match(panel.textContent,/Calibrated by tutor/);
  const open=[...panel.querySelectorAll('button')].find(b=>b.textContent==='Open session');
  click(x,open);assert.deepEqual(x.opened,['chat_one']);
  assert.equal(panel.querySelectorAll('input[type=checkbox]').length,0,'no review checkboxes');
  click(x,panel.querySelector('button[aria-label="Close details"]'));
  assert.equal(x.container.querySelector('[data-detail]'),null);
  x.cleanup();
});
test('search expands matching folders; due filter narrows rows',async()=>{
  const x = await setup(async()=>snapshot);
  const search = x.container.querySelector('input[type="search"]');
  search.value='linear'; search.dispatchEvent(new x.window.Event('input'));
  assert.deepEqual(nodeRows(x).map(r=>r.dataset.nodeId),['linear']);
  search.value=''; search.dispatchEvent(new x.window.Event('input'));
  assert.equal(nodeRows(x).length,0,'clearing search restores closed folders');
  const due = x.container.querySelector('input[name="due"]');
  due.checked=true; due.dispatchEvent(new x.window.Event('change'));
  assert.deepEqual(folders(x).map(f=>f.dataset.folder),['Biology']);
  x.cleanup();
});
test('manual calibration override sends folder, facets and prerequisites only',async()=>{
  const calls=[];
  const x=await setup(async(op,input)=>{calls.push({op,input});return snapshot;});
  click(x,folders(x)[0].querySelector('button'));
  click(x,nodeRows(x).find(r=>r.dataset.nodeId==='linear'));
  const form=x.container.querySelector('[data-detail] form');
  assert.ok(form,'calibration form');
  form.querySelector('[name="folder"]').value='Math / Algebra';
  form.querySelector('[name="facets"]').value='isolate\ndistribute\n\nboth-sides';
  form.querySelector('[name="prerequisites"]').value='quad';
  form.dispatchEvent(new x.window.Event('submit',{cancelable:true}));
  await tick();
  assert.deepEqual(calls.find(c=>c.op==='graph-configure').input,{nodeId:'linear',folder:'Math / Algebra',facets:['isolate','distribute','both-sides'],prerequisites:['quad']});
  x.cleanup();
});
test('expanded folders and open detail survive refresh; late response cannot repaint after unmount',async()=>{
  let n=0,resolve;
  const x=await setup(async()=>{n++;if(n<=2)return snapshot;return new Promise(r=>resolve=r);});
  click(x,folders(x)[1].querySelector('button'));
  click(x,nodeRows(x)[0]);
  const refresh=[...x.container.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Refresh levels');
  click(x,refresh);await tick();
  assert.equal(nodeRows(x).length,1);assert.equal(x.container.querySelector('[data-detail]').dataset.detail,'bio');
  click(x,refresh);await tick();
  x.controller.abort();x.cleanup();resolve(snapshot);await tick();
  assert.equal(x.container.children.length,0);
});
test('export downloads real backend Markdown and JSON snapshot',async()=>{
  const downloads=[];
  const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;
  URL.createObjectURL=blob=>{downloads.push(blob);return 'blob:test';}; URL.revokeObjectURL=()=>{};
  try{
    const x=await setup(async op=>op==='graph-export'?{snapshot,markdown:'# Actual export'}:snapshot);
    const find=label=>[...x.container.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===label);
    click(x,find('Export MD'));await tick();
    assert.equal(await downloads[0].text(),'# Actual export');
    click(x,find('Export JSON'));await tick();
    assert.equal(JSON.parse(await downloads[1].text()).nodes.length,4);
    x.cleanup();
  }finally{URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;}
});

test('an auto-drafted rubric is labelled as drafted automatically in the detail panel',async()=>{
  const auto={...snapshot,nodes:snapshot.nodes.map(n=>n.id==='free'?{...n,facets:['States it','Applies it'],calibration:{source:'auto',at:t0}}:n)};
  const x=await setup(async()=>auto);
  click(x,x.container.querySelector('[data-folder] button'));await tick();
  click(x,[...x.container.querySelectorAll('[data-node-id]')].find(e=>e.dataset.nodeId==='free'));await tick();
  assert.match(x.container.querySelector('[data-detail]').textContent,/Drafted automatically/);
  x.cleanup();
});

test('graph mode renders interactive nodes with 0/5 to ★ 5/5 badges, topological edges with arrowheads, focus highlight, and topic filter',async()=>{
  const rich={
    ...snapshot,
    nodes:[...snapshot.nodes, node('expert','Expert Topic','Algebra',5,{lastStudiedAt:t0,facets:['A','B']})],
    edges:[{from:'linear',to:'quad',kind:'prerequisite'}]
  };
  const x=await setup(async()=>rich);
  const graphBtn=x.container.querySelector('[data-view="graph"]');
  click(x,graphBtn);
  const cards=[...x.container.querySelectorAll('[data-graph-node-id]')];
  assert.equal(cards.length,5,'all nodes rendered in graph mode');
  assert.match(cards.find(c=>c.dataset.graphNodeId==='free').textContent,/0\/5/);
  assert.match(cards.find(c=>c.dataset.graphNodeId==='linear').textContent,/3\/5/);
  assert.match(cards.find(c=>c.dataset.graphNodeId==='expert').textContent,/★ 5\/5/);
  const linearCard=cards.find(c=>c.dataset.graphNodeId==='linear');
  const quadCard=cards.find(c=>c.dataset.graphNodeId==='quad');
  assert.ok(parseInt(linearCard.style.left,10) < parseInt(quadCard.style.left,10),'parent placed left of dependent in layered layout');
  const edges=[...x.container.querySelectorAll('.lhm-edge')];
  assert.equal(edges.length,1,'prerequisite edge drawn');
  assert.match(edges[0].getAttribute('marker-end'),/url\(#lhm-arr-prereq\)/,'directional arrowhead present');
  // Scroll position is preserved when clicking a node to open the detail panel
  const scrollEl=x.container.querySelector('.lhm-graph-scroll');
  scrollEl.scrollTop=420; scrollEl.scrollLeft=180;
  click(x,quadCard);
  assert.equal(scrollEl.scrollTop,420,'scrollTop does not jump back to top on node click');
  assert.equal(scrollEl.scrollLeft,180,'scrollLeft does not reset on node click');
  assert.ok(x.container.querySelector('.lhm-graph-canvas').classList.contains('lhm-has-focus'));
  assert.ok(x.container.querySelector('.lhm-edge').classList.contains('lhm-edge-in'));
  assert.ok(x.container.querySelector('[data-graph-node-id="linear"]').classList.contains('lhm-rel-in'));
  // Clicking expert opens its detail inspector
  click(x,x.container.querySelector('[data-graph-node-id="expert"]'));
  const panel=x.container.querySelector('[data-detail]');
  assert.equal(panel.dataset.detail,'expert');
  assert.match(panel.textContent,/★ 5\/5 Mastery/);
  // Topic search bar filters graph by folder/topic name
  const topicSearch=x.container.querySelector('.lhm-graph-topic-search');
  topicSearch.value='bio'; topicSearch.dispatchEvent(new x.window.Event('input'));
  assert.equal(x.container.querySelectorAll('[data-graph-node-id]').length,1);
  x.cleanup();
});

test('deleted or archived chat sessions show a clean French status label instead of failing',async()=>{
  const archivedSnap={
    ...snapshot,
    nodes:[
      node('linear','Linear equations','Algebra',3,{
        facets:['Isolate'],
        events:[
          {id:'e_deleted',at:t0,facet:'Isolate',correct:true,independent:true,mode:'composition',sourceAvailable:false,source:{chatId:'chat_gone'}},
          {id:'e_race',at:t0-day,facet:'Isolate',correct:true,independent:true,mode:'recall',sourceAvailable:true,source:{chatId:'chat_just_deleted'}}
        ]
      })
    ]
  };
  const x=await setup(async()=>archivedSnap,{openSession:()=>{throw new Error('Session not found');}});
  click(x,folders(x)[0].querySelector('button'));
  click(x,nodeRows(x)[0]);
  const panel=x.container.querySelector('[data-detail]');
  assert.match(panel.textContent,/Session supprimée \/ archivée/);
  const openBtn=[...panel.querySelectorAll('button')].find(b=>b.textContent==='Open session');
  assert.ok(openBtn,'live-at-render session still offers Open session');
  click(x,openBtn);
  assert.equal([...panel.querySelectorAll('button')].filter(b=>b.textContent==='Open session').length,0,'failed open replaces button with archived label');
  assert.equal(panel.querySelectorAll('.lhm-session-archived').length,2);
  x.cleanup();
});

