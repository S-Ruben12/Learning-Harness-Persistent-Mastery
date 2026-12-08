'use strict';
// Public LearnHarness 0.7.0 API only. No core-record writes. The only model calls are the
// user-approved background rubric drafts (cheap model slot, see 'Background rubric drafting').
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID,createHash} = require('node:crypto');
const DAY=86400000;
const LABELS=[null,'Novice','Developing','Competent','Proficient','Mastery'];
const ESTIMATE='Automatic tutor-estimated level, not certification.';
const MAX_BYTES=16000000,MAX_EVENTS=10000,MAX_NODES=50000;
// Checks older than this can no longer move a level (scoring window is 120 days),
// so they leave the live file for permanent yearly archives. Nothing is deleted.
const ARCHIVE_AFTER=180*DAY,ARCHIVE_BATCH=30*DAY,MAX_ARCHIVE_FILE=32000000,MAX_ARCHIVE_GROUPS=256;
const DONT_KNOW="I don't know";
// What the learner was asked, without per-occurrence transport metadata (call IDs, signatures),
// so the same task posed twice is recognised as the same task.
function taskOf(content){
  if(typeof content==='string')return content;
  if(!Array.isArray(content))return content;
  return content.filter(b=>b&&b.type!=='thinking').map(b=>b.type==='toolCall'?{type:'toolCall',name:b.name,arguments:b.arguments}:b.type==='text'?{type:'text',text:b.text}:{type:b.type});
}
function safeDirectory(directory) {
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  if(!fs.lstatSync(directory).isDirectory())throw new Error('Unsafe mastery data directory.');
}
function safeFile(target,max=MAX_BYTES) {try{const s=fs.lstatSync(target);if(!s.isFile()||s.size>max)throw new Error('Unsafe mastery file.');return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
function atomic(directory,name,value) {
  safeDirectory(directory);
  const target=path.join(directory,name), tmp=path.join(directory,`.${name}.${randomUUID()}.tmp`);
  safeFile(target);const data=Buffer.from(JSON.stringify(value,null,2)+'\n');if(data.length>MAX_BYTES)throw new Error('Mastery storage limit reached.');
  // Flush the new contents before the rename, and the directory after it, so a power cut
  // leaves either the old file or the new one.
  try {
    const fd=fs.openSync(tmp,'wx',0o600);
    try{let offset=0;while(offset<data.length)offset+=fs.writeSync(fd,data,offset,data.length-offset,null);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
    fs.renameSync(tmp,target);
    let dirFd;try{dirFd=fs.openSync(directory,'r');fs.fsyncSync(dirFd);}catch{/* Best effort. */}finally{if(dirFd!==undefined)fs.closeSync(dirFd);}
  }
  finally {fs.rmSync(tmp,{force:true});}
}
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const hash=v=>createHash('sha256').update(JSON.stringify(v,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value)).digest('hex');
// Bind semantic identity to the exact statement, never a cosmetic display name.
const conceptHash=n=>hash({statement:n.statement??null});
function object(v,keys) {if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k))) throw new Error('Invalid input fields.');}
function text(v,max=160) {if(typeof v!=='string'||!v.trim()||v.length>max||/[\u0000-\u001f]/.test(v)) throw new Error('Invalid bounded text.');return v;}
function strings(v,max=24) {if(!Array.isArray(v)||v.length>max||new Set(v).size!==v.length) throw new Error('Invalid unique list.');v.forEach(x=>text(x));return v;}
function facetList(v) {
  if(!Array.isArray(v)||v.length>12)throw new Error('Invalid rubric facets: provide 2-6 short facets.');
  const out=[],seen=new Set();
  for(const raw of v){if(typeof raw!=='string')throw new Error('Invalid facet text.');const f=raw.trim().replace(/ +/g,' ');text(f,FACET_MAX);const key=f.toLowerCase();if(!seen.has(key)){seen.add(key);out.push(f);}}
  if(out.length<2||out.length>6)throw new Error('Invalid rubric facets: provide 2-6 distinct facets.');
  return out;
}
function validTime(v){return Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;}
function validateState(s) {
  object(s,['schemaVersion','config','events','archive']);if(s.schemaVersion!==1)throw new Error('Unsupported mastery state version; not overwritten.');
  if(own(s,'archive')){
    const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),count=v=>Number.isSafeInteger(v)&&v>=1,when=v=>v===null||validTime(v);
    if(!s.archive||typeof s.archive!=='object'||Array.isArray(s.archive)||Object.keys(s.archive).length>MAX_NODES)throw new Error('Invalid evidence archive summary.');
    for(const [id,a] of Object.entries(s.archive)){
      text(id);
      try{object(a,['count','lastAt','reviewed','lastReviewedAt','groups']);}catch{throw new Error('Invalid evidence archive summary.');}
      if(!count(a.count)||!when(a.lastAt)||!Array.isArray(a.groups)||a.groups.length>MAX_ARCHIVE_GROUPS)throw new Error('Invalid evidence archive summary.');
      if(!Number.isSafeInteger(a.reviewed)||a.reviewed<0||a.reviewed>a.count||!when(a.lastReviewedAt)||(a.reviewed>0)!==(a.lastReviewedAt!==null))throw new Error('Invalid evidence archive review summary.');
      if(a.lastAt===null&&a.groups.length)throw new Error('Invalid evidence archive summary.');
      const keys=new Set();let total=0;
      for(const g of a.groups){
        try{object(g,['rubricHash','conceptHash','count','anyCorrect','lastAt']);}catch{throw new Error('Invalid evidence archive group.');}
        if(!hex(g.rubricHash)||!hex(g.conceptHash)||!count(g.count)||typeof g.anyCorrect!=='boolean'||!validTime(g.lastAt)||g.lastAt>a.lastAt)throw new Error('Invalid evidence archive group.');
        const key=g.rubricHash+g.conceptHash;if(keys.has(key))throw new Error('Duplicate evidence archive group.');keys.add(key);total+=g.count;
      }
      if(total>a.count)throw new Error('Inconsistent evidence archive counts.');
    }
  }
  if(!s.config||typeof s.config!=='object'||Array.isArray(s.config)||Object.keys(s.config).length>MAX_NODES||!Array.isArray(s.events)||s.events.length>MAX_EVENTS)throw new Error('Invalid mastery state.');
  for(const [id,c] of Object.entries(s.config)){text(id);object(c,['folder','facets','prerequisites','rubricReviewed','conceptHash','calibrationSource','calibratedAt','calibrationReason']);if(own(c,'calibrationSource')&&!['tutor','user','auto'].includes(c.calibrationSource))throw new Error('Invalid calibration source.');if(own(c,'calibratedAt')&&!validTime(c.calibratedAt))throw new Error('Invalid calibration time.');if(own(c,'calibrationReason'))text(c.calibrationReason,500);if(own(c,'folder'))text(c.folder);if(own(c,'facets'))strings(c.facets);if(own(c,'prerequisites'))strings(c.prerequisites);if(own(c,'rubricReviewed')&&typeof c.rubricReviewed!=='boolean')throw new Error('Invalid rubric state.');}
  // Schema 1 may lack this field: retain history, never infer past semantics.
  for(const record of [...Object.values(s.config),...s.events])if(own(record,'conceptHash')&&(typeof record.conceptHash!=='string'||!/^[a-f0-9]{64}$/.test(record.conceptHash)))throw new Error('Invalid concept fingerprint hash.');
  const ids=new Set();
  for(const e of s.events){
    object(e,['id','nodeId','facet','at','correct','mode','independent','hints','revealed','selfReport','reviewed','reviewedAt','reviewRole','authority','source','claimHash','rubricHash','conceptHash','prerequisiteOf']);
    for(const k of ['id','claimHash','rubricHash'])if(typeof e[k]!=='string'||!/^[a-f0-9]{64}$/.test(e[k]))throw new Error('Invalid evidence hash.');
    if(ids.has(e.id))throw new Error('Duplicate evidence identity.');ids.add(e.id);
    text(e.nodeId);text(e.facet);if(own(e,'prerequisiteOf'))text(e.prerequisiteOf);
    for(const k of ['correct','independent','hints','revealed','selfReport','reviewed'])if(typeof e[k]!=='boolean')throw new Error('Invalid evidence state.');
    if(e.authority!=='tutor-estimate'||!validTime(e.at)||!['recall','discrimination','composition'].includes(e.mode)||e.independent&&(e.hints||e.revealed||e.selfReport))throw new Error('Invalid evidence semantics.');
    if(e.reviewed?(!validTime(e.reviewedAt)||e.reviewedAt<e.at||e.reviewRole!=='human-ui'):(e.reviewedAt!==null||own(e,'reviewRole')))throw new Error('Invalid review state.');
    object(e.source,['chatId','messageId','kind','digest','promptMessageId','taskHash','toolCallId']);
    for(const k of ['chatId','messageId','kind','promptMessageId'])text(e.source[k]);
    for(const k of ['digest','taskHash'])if(typeof e.source[k]!=='string'||!/^[a-f0-9]{64}$/.test(e.source[k]))throw new Error('Invalid source hash.');
    if(own(e.source,'toolCallId'))text(e.source.toolCallId);
  }
  return s;
}
const EVIDENCE_KEYS=['nodeId','sourceMessageId','facet','correct','mode','independent','hints','revealed','selfReport','observed','prerequisiteOf'];
const boolSchema={type:'boolean'}, textSchema={type:'string',minLength:1,maxLength:160};
const evidenceSchema={type:'object',additionalProperties:false,required:EVIDENCE_KEYS.filter(k=>k!=='prerequisiteOf'),properties:{nodeId:textSchema,sourceMessageId:textSchema,facet:textSchema,correct:boolSchema,mode:{type:'string',enum:['recall','discrimination','composition']},independent:boolSchema,hints:boolSchema,revealed:boolSchema,selfReport:boolSchema,observed:{type:'string',minLength:1,maxLength:2000},prerequisiteOf:textSchema}};
const querySchema={type:'object',additionalProperties:false,properties:{query:{type:'string',maxLength:160},offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:100}}};
const FACET_MAX=120;
const assessSchema={type:'object',additionalProperties:false,required:['nodeId','skills','hints','revealed'],properties:{
  nodeId:{...textSchema,description:'Real graph node ID (n_...). Plan slugs are not graph IDs.'},
  sourceMessageId:{...textSchema,description:'Saved learner answer to assess. Omit to use the latest saved learner answer in this session.'},
  skills:{type:'array',minItems:1,maxItems:6,description:'Rubric skills this answer tested.',items:{type:'object',additionalProperties:false,required:['skill','shown','observed'],properties:{skill:{type:'string',minLength:1,maxLength:FACET_MAX},shown:{type:'boolean',description:'true if the answer showed this skill correctly, false if it got it wrong'},observed:{type:'string',minLength:1,maxLength:2000,description:'Exact quote from the learner answer'}}}},
  rubric:{type:'array',minItems:2,maxItems:6,items:{type:'string',minLength:1,maxLength:FACET_MAX},description:'Only when the node has no rubric yet, or its rubric was auto-drafted and has no checks yet and a different checklist fits better (yours then replaces it): 2-6 short observable skills.'},
  prerequisites:{type:'array',maxItems:8,items:textSchema,description:'Optional, with rubric: real graph node IDs this node builds on.'},
  fromNode:{...textSchema,description:'When this answer was for a more advanced node and visibly shows this prerequisite skill: that advanced node\'s graph ID. Assess the advanced node from the same answer first. Adds the missing link unless the user set the advanced node\'s rubric.'},
  mode:{type:'string',enum:['recall','discrimination','composition']},
  hints:boolSchema,revealed:boolSchema,independent:boolSchema}};
const calibrateSchema={type:'object',additionalProperties:false,required:['nodeId','facets'],properties:{nodeId:textSchema,facets:{type:'array',minItems:2,maxItems:6,items:{type:'string',minLength:1,maxLength:FACET_MAX}},prerequisites:{type:'array',maxItems:8,items:textSchema},reason:{type:'string',minLength:1,maxLength:500}}};
const toolResult=details=>({content:[{type:'text',text:JSON.stringify(details)}],details});
function messageText(m) {return typeof m.content==='string'?m.content:(Array.isArray(m.content)?m.content.filter(b=>b.type==='text').map(b=>b.text).join('\n'):'');}
function sourceOf(getSession,chatId,messageId,now) {
  const chat=getSession(chatId), messages=chat?.messages;
  if(!Array.isArray(messages)||chat.id!==chatId)throw new Error('Saved learner session not found.');
  const matches=messages.filter(m=>m.id===messageId);if(matches.length!==1)throw new Error('Ambiguous or missing learner submission.');
  const m=matches[0], index=messages.indexOf(m);
  let prompt,call,learnerText,knownCorrect,kind=m.role,task;
  const before=messages.slice(0,index);
  const findCall=id=>{const found=[];for(const msg of before)if(msg.role==='assistant'&&Array.isArray(msg.content)&&msg.stopReason!=='error'&&msg.stopReason!=='aborted')for(const b of msg.content)if(b.type==='toolCall'&&b.id===id)found.push({prompt:msg,call:b});return found.length===1?found[0]:null;};
  if(m.role==='user') {
    learnerText=messageText(m);prompt=before.slice().reverse().find(p=>p.role==='assistant'&&p.stopReason!=='error'&&p.stopReason!=='aborted');task=taskOf(prompt?.content);
  } else if(m.role==='toolResult'&&m.isError===false) {
    const pair=findCall(m.toolCallId),d=m.details;
    if(pair&&d?.kind==='plugin-question') {
      const ci=pair.prompt.content.indexOf(pair.call),s=pair.prompt.lhQuestions?.[ci];
      const expected={messageId:pair.prompt.id,contentIndex:ci,toolCallId:pair.call.id,toolName:pair.call.name};
      const bound=o=>o&&Object.keys(expected).every(k=>o[k]===expected[k]);
      if(s&&[1,2].includes(s.protocolVersion)&&bound(s.occurrence)&&bound(m.lhQuestionOccurrence)&&s.questionId===d.questionId&&s.pluginId===d.pluginId&&s.typeId===d.typeId&&s.contractVersion===d.contractVersion&&s.input?.question===pair.call.arguments?.question&&m.toolName===pair.call.name&&own(d,'answer')&&typeof d.answeredAt==='string'&&Number.isFinite(Date.parse(d.answeredAt))) {
        ({prompt,call}=pair);kind='plugin-question';task={question:s.input.question,payload:s.input.payload};
        learnerText=[typeof d.answer==='string'?d.answer:JSON.stringify(d.answer),d.thinking].filter(v=>typeof v==='string').join('\n');
      }
    }
    if(pair&&pair.call.name===m.toolName&&d&&!pair.prompt.lhQuestions?.[pair.prompt.content.indexOf(pair.call)]&&!d.dismissed&&typeof d.dontKnow==='boolean'&&Array.isArray(d.answers)&&typeof d.answeredAt==='string'&&Number.isFinite(Date.parse(d.answeredAt))&&d.questionText===pair.call.arguments?.question&&((d.kind==='quiz'&&['quiz','probe'].includes(m.toolName))||(d.kind==='explain'&&['explain','recall'].includes(m.toolName)))) {
      ({prompt,call}=pair);kind='native-question';task={question:call.arguments.question,options:call.arguments.options};
      learnerText=[d.text,d.thinking,d.note,...d.answers.map(a=>a.label)].filter(v=>typeof v==='string').join('\n');
      // An explicit "I don't know" is real negative evidence even with no typed text.
      if(d.dontKnow===true)learnerText=[DONT_KNOW,learnerText].filter(Boolean).join('\n');
      knownCorrect=d.dontKnow?false:(typeof d.correct==='boolean'?d.correct:undefined);
    }
  } else if(m.role==='custom'&&m.customType==='plugin-problem-submission') {
    const d=m.details;
    if(d?.kind==='plugin-problem-submission'&&own(d,'submission')&&typeof d.thinking==='string'&&Number.isFinite(Date.parse(d.submittedAt))) {
      const acks=before.filter(x=>x.role==='toolResult'&&x.isError===false&&x.details?.pluginProblem?.problemId===d.problemId);
      if(acks.length===1){const ack=acks[0],s=ack.details.pluginProblem,pair=findCall(ack.toolCallId);
        if(pair&&ack.toolName===pair.call.name&&s.protocolVersion===1&&s.pluginId===d.pluginId&&s.typeId===d.typeId&&s.contractVersion===d.contractVersion&&typeof s.input?.statement==='string'&&typeof s.input?.modelSolution==='string'&&s.input.statement===pair.call.arguments?.statement) {
          const segment=messages.slice(messages.indexOf(pair.prompt)+1,index),ackIndex=segment.indexOf(ack);
          const interrupted=segment.slice(0,ackIndex).some(x=>x.role==='assistant');
          const closed=segment.some(x=>(x.role==='custom'&&x.customType==='problem-dismissed'&&x.details?.problemCallId===pair.call.id)||(x.role==='toolResult'&&x.toolName==='conclude'&&x.isError===false));
          if(ackIndex>=0&&!interrupted&&!closed){({prompt,call}=pair);kind='plugin-problem-submission';task={statement:s.input.statement,payload:s.input.payload};learnerText=[typeof d.submission==='string'?d.submission:JSON.stringify(d.submission),d.thinking].join('\n');}
        }
      }
    }
  } else if(m.role==='custom'&&m.customType==='practice-thinking'&&typeof m.details?.text==='string') {
    const pair=findCall(m.details.problemCallId);
    if(pair&&pair.call.name==='problem'&&typeof pair.call.arguments?.statement==='string'&&typeof pair.call.arguments?.modelSolution==='string') {
      const poseIndex=messages.indexOf(pair.prompt);
      const segment=messages.slice(poseIndex+1,index);
      const ack=segment.find(x=>x.role==='toolResult'&&x.toolCallId===pair.call.id&&x.toolName==='problem'&&x.isError===false);
      const closed=segment.some(x=>(x.role==='custom'&&x.customType==='problem-dismissed'&&x.details?.problemCallId===pair.call.id)||(x.role==='toolResult'&&x.toolName==='conclude'&&x.isError===false));
      if(ack&&!closed){({prompt,call}=pair);kind='practice-thinking';learnerText=m.details.text;task={statement:call.arguments.statement};}
    }
  }
  if(!learnerText?.trim())throw new Error('Source is not a saved learner submission.');
  if(!prompt)throw new Error('Saved assessment prompt not found.');
  if(!Number.isSafeInteger(m.timestamp)||m.timestamp<0||m.timestamp>now)throw new Error('Invalid saved submission timestamp.');
  return {at:m.timestamp,text:learnerText,knownCorrect,...(m.role==='user'&&prompt?{legacyTaskHash:hash(prompt.content)}:{}),source:{chatId,messageId,kind,digest:hash(m),promptMessageId:prompt.id,taskHash:hash(task),...(call?{toolCallId:call.id}:{})}};
}
function markdown(snapshot) {
  const esc=v=>String(v).replace(/[\r\n]/g,' ').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/[\\`*_{}\[\]()#+.!|~-]/g,c=>'&#'+c.charCodeAt(0)+';');
  const date=t=>t===null?'Not recorded':new Date(t).toISOString();
  return ['---','title: LearnHarness Mastery','type: summary','tags: [learning]','---','','# LearnHarness Mastery','',`Generated at ${snapshot.generatedAt}. Scores are as of this snapshot, not a live measure.`,
    'Coverage is not mastery. Levels are automatic tutor-estimated levels, not certification, and are not machine verified. Review due is not proof of forgetting.',
    'See [[learning/learning-progress|Learning Progress]] for the existing study-coverage record.','',
    '| Folder | Concept | Node ID | Level | Last studied (UTC) | Last assessed (UTC) | Review due | Evidence |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...snapshot.nodes.map(n=>`| ${esc(n.folder)} | ${esc(n.title)} | \`${n.id.replace(/[^A-Za-z0-9_:-]/g,c=>'&#'+c.charCodeAt(0)+';')}\` | ${n.level===null?'0/5 Unassessed':n.level+'/5 '+n.label+' (estimated)'} | ${date(n.lastStudiedAt)} | ${date(n.lastAssessedAt)} | ${n.reviewDue?'Yes':'No'} | ${esc(n.evidenceSummary)} |`),''].join('\n');
}
function evaluateNode(node,rows,now,archived={count:0,lastAt:null,reviewed:0,lastReviewedAt:null,groups:[]}) {
  rows=rows.filter(e=>e.at<=now).sort((a,b)=>a.at-b.at);
  const current=rows.filter(e=>e.sourceValid&&e.mappingValid&&e.conceptValid&&e.rubricHash===hash(node.facets)&&!e.selfReport);
  const window=current.filter(e=>now-e.at<=120*DAY);
  const unique=xs=>{const tasks=new Set(),days=new Set();return xs.filter(e=>{const d=Math.floor(e.at/DAY);if(tasks.has(e.source.taskHash)||days.has(d))return false;tasks.add(e.source.taskHash);days.add(d);return true;});};
  // Unassisted evidence only: independent, no hints, not revealed, not self-reported.
  const unassisted=e=>e.correct===true&&e.independent===true&&e.hints===false&&e.revealed===false&&e.selfReport===false;
  const stats=node.facets.map(facet=>{
    const checks=window.filter(e=>e.facet===facet), miss=checks.filter(e=>!e.correct).at(-1)?.at??null;
    const wins=unique(checks.filter(e=>unassisted(e)&&e.at>(miss??-1)));
    const reviewed=unique(checks.filter(e=>unassisted(e)&&e.reviewed&&e.at>(miss??-1)));
    const direct=xs=>xs.some(e=>!e.prerequisiteOf);
    const spaced=xs=>xs.some((e,i)=>i>0&&e.at-xs[i-1].at>=7*DAY);
    const advanced=xs=>xs.filter(e=>e.mode!=='recall');
    // Level 4: repeated independent success over at least a week.
    const proficient=xs=>xs.length>=(direct(xs)?3:4)&&xs.at(-1).at-xs[0].at>=7*DAY&&now-xs.at(-1).at<45*DAY;
    // Level 5 (expert professional mastery): 100% of facets, >=4 unassisted independent successes
    // on distinct tasks & days (>=5 if only via advanced work), >=2 in advanced cognitive modes
    // (discrimination/composition, never recall-only), >=2 distinct modes, >=21-day span,
    // a >=7-day retention gap, fresh (<45 days), and zero unrepaired misses.
    const mastered=xs=>xs.length>=(direct(xs)?4:5)&&advanced(xs).length>=2&&xs.at(-1).at-xs[0].at>=21*DAY&&new Set(xs.map(e=>e.mode)).size>=2&&spaced(xs)&&now-xs.at(-1).at<45*DAY;
    return {facet,independentChecks:wins.length,advancedChecks:advanced(wins).length,reviewedChecks:reviewed.length,lastSuccessAt:wins.at(-1)?.at??null,repairing:miss!==null&&wins.length<2,hasRecentMiss:miss!==null,proficient:proficient(wins),masteryReady:mastered(wins)};
  });
  // Archived checks (older than the scoring window) keep their verified-at-archive
  // eligibility as a summary: they set the baseline and assessment date, never a facet level.
  const old=archived.groups;
  let level=(current.length||old.length)?((current.some(e=>e.correct)||old.some(g=>g.anyCorrect))?2:1):null;
  if(stats.length&&stats.every(s=>s.independentChecks>=2))level=3;
  if(stats.length&&stats.every(s=>s.proficient))level=4;
  if(stats.length&&stats.every(s=>s.proficient&&s.masteryReady))level=5;
  const assessedTimes=[...(current.length?[current.at(-1).at]:[]),...old.map(g=>g.lastAt)];
  const assessed=assessedTimes.length?Math.max(...assessedTimes):null;
  const reviewDue=assessed!==null&&(now-assessed>=45*DAY||stats.some(s=>s.repairing||(s.lastSuccessAt!==null&&now-s.lastSuccessAt>=45*DAY)));
  if(reviewDue&&level>2)level=2;
  const reviews=rows.filter(e=>e.reviewed),reviewTimes=[...reviews.map(e=>e.reviewedAt),...(archived.lastReviewedAt!==null?[archived.lastReviewedAt]:[])],reviewedCount=reviews.length+archived.reviewed;
  return {...node,level,label:LABELS[level]||'Unassessed',lastAssessedAt:assessed,lastReviewedAt:reviewTimes.length?Math.max(...reviewTimes):null,lastVerifiedAt:null,reviewDue,events:rows.slice().reverse().slice(0,30),eventCount:rows.length+archived.count,archivedCount:archived.count,facetStatus:stats,evidenceSummary:(rows.length||archived.count)?`${rows.length+archived.count} tutor-estimated facet checks`+(archived.count?` (${archived.count} older checks archived)`:'')+`; ${reviewedCount} human reviewed (informational). Not machine verified.`:'No scored learner evidence.',estimated:level!==null,reason:(level===null?'':ESTIMATE+' ')+(level===5?'Every rubric facet has at least four unassisted independent successes on distinct tasks and days over 21+ days, including at least two in advanced modes (discrimination/composition) across two or more modes, with a 7+ day retention gap, recent success, and no unrepaired misses.':reviewDue?'Review due: reassess stale evidence or repair a miss; this is not proof of forgetting.':level===4?'Repeated independent successes over at least a week; level 5 requires 100% of facets to reach 4+ unassisted successes over 21+ days with at least two in advanced modes (discrimination/composition), two or more modes, a 7+ day retention gap, and no recent misses.':level===null?'No eligible scored learner evidence for the current rubric. Coverage is not mastery.':'More independent checks on distinct days and tasks are needed for every rubric facet.')};
}
function activateGraph(ctx,{now=Date.now,draftDelayMs=15000,draftMaxStateBytes=MAX_BYTES/2}={}) {
  const unregister=[];
  let closed=false,archiveNotice=null,writtenNodes=null;
  function active(){if(closed||ctx.signal.aborted)throw new Error('Plugin disabled or aborted.');}
  const statePath=path.join(ctx.dataDirectory,'graph-mastery-state.json');
  const live=id=>ctx.learning.getSession(id);
  // One disk read per session per pass, however many checks reference it.
  // A read that throws is remembered as a transient failure, distinct from a deleted session (null).
  function sessionCache(){
    const seen=new Map(),failed=new Set();
    const lookup=id=>{if(!seen.has(id)){let chat=null;try{chat=ctx.learning.getSession(id);}catch{chat=null;failed.add(id);}seen.set(id,chat);}return seen.get(id);};
    lookup.failed=failed;return lookup;
  }
  // Re-verify each saved answer once per pass, even when it backs several rubric items.
  // Append/merge persistence: if an originating chat session has been deleted, keep the
  // already-recorded evidence permanently valid and mark sourceAvailable: false for the UI.
  function validator(state,lookup,at){
    const memo=new Map();
    return e=>{
      const chat=lookup(e.source.chatId);
      const mappingValid=!e.prerequisiteOf||(own(state.config,e.prerequisiteOf)&&state.config[e.prerequisiteOf].prerequisites?.includes(e.nodeId)===true);
      if(chat===null)return {sourceValid:true,mappingValid,sourceAvailable:false};
      const key=e.source.chatId+'\u0000'+e.source.messageId;
      if(!memo.has(key)){let src=null;try{src=sourceOf(lookup,e.source.chatId,e.source.messageId,at);}catch{src=null;}memo.set(key,src);}
      const src=memo.get(key);
      const taskOk=!!src&&(src.source.taskHash===e.source.taskHash||(src.legacyTaskHash!==undefined&&src.legacyTaskHash===e.source.taskHash));
      const sourceValid=!!src&&src.at===e.at&&src.source.digest===e.source.digest&&taskOk;
      // Score older (0.3.x) checks under the current task identity so the same task is never counted twice.
      return sourceValid&&src.source.taskHash!==e.source.taskHash?{sourceValid,mappingValid,sourceAvailable:true,source:{...e.source,taskHash:src.source.taskHash}}:{sourceValid,mappingValid,sourceAvailable:true};
    };
  }
  const NOFOLLOW=fs.constants.O_NOFOLLOW||0;
  // Open through one descriptor and check that descriptor: no symlink, no hard link, regular file.
  function openArchive(file,create){
    const fd=fs.openSync(file,fs.constants.O_RDWR|fs.constants.O_APPEND|NOFOLLOW|(create?fs.constants.O_CREAT|fs.constants.O_EXCL:0),0o600);
    const st=fs.fstatSync(fd);
    if(!st.isFile()||st.nlink!==1||st.size>MAX_ARCHIVE_FILE){fs.closeSync(fd);throw new Error('Unsafe evidence archive file; not modified.');}
    return fd;
  }
  function writeAll(fd,buffer){let offset=0;while(offset<buffer.length)offset+=fs.writeSync(fd,buffer,offset,buffer.length-offset,null);fs.fsyncSync(fd);}
  function syncDirectory(dir){let fd;try{fd=fs.openSync(dir,'r');fs.fsyncSync(fd);}catch{/* Best effort where directories cannot be fsynced. */}finally{if(fd!==undefined)fs.closeSync(fd);}}
  // Read archived IDs byte-for-byte. A complete final line missing its newline is kept;
  // only an unparseable fragment from an interrupted append is cut, and those checks are still live.
  function scanArchive(fd){
    const size=fs.fstatSync(fd).size,buffer=Buffer.alloc(size);let read=0;
    while(read<size){const n=fs.readSync(fd,buffer,read,size-read,read);if(n===0)break;read+=n;}
    const ids=new Set(),end=buffer.lastIndexOf(0x0a)+1;
    for(const line of buffer.subarray(0,end).toString('utf8').split('\n')){if(!line)continue;let parsed;try{parsed=JSON.parse(line);}catch{throw new Error('Evidence archive is damaged; not modified.');}if(typeof parsed?.id!=='string')throw new Error('Evidence archive is damaged; not modified.');ids.add(parsed.id);}
    let needsNewline=false;
    if(end<size){
      let tail=null;try{tail=JSON.parse(buffer.subarray(end).toString('utf8'));}catch{tail=null;}
      if(typeof tail?.id==='string'){ids.add(tail.id);needsNewline=true;}else{fs.ftruncateSync(fd,end);fs.fsyncSync(fd);}
    }
    return {ids,size:needsNewline?size:end,needsNewline};
  }
  function appendArchive(dir,year,events){
    const pattern=new RegExp(`^evidence-${year}(?:-(\\d+))?\\.jsonl$`);
    const parts=fs.readdirSync(dir).map(f=>{const m=f.match(pattern);return m?{file:path.join(dir,f),n:m[1]?Number(m[1]):1}:null;}).filter(Boolean).sort((a,b)=>a.n-b.n);
    const ids=new Set();let last=null;
    for(const part of parts){const fd=openArchive(part.file,false);try{const scan=scanArchive(fd);scan.ids.forEach(id=>ids.add(id));last={...part,size:scan.size,needsNewline:scan.needsNewline};if(scan.needsNewline&&part!==parts.at(-1))writeAll(fd,Buffer.from('\n'));}finally{fs.closeSync(fd);}}
    const add=events.filter(e=>!ids.has(e.id));if(!add.length)return;
    const data=Buffer.from((last?.needsNewline?'\n':'')+add.map(e=>JSON.stringify(e)).join('\n')+'\n');
    if(last&&last.size+data.length<=MAX_ARCHIVE_FILE){const fd=openArchive(last.file,false);try{writeAll(fd,data);}finally{fs.closeSync(fd);}return;}
    // Full (or first) file for this year: roll over instead of blocking future saves,
    // terminating the previous file's final line first.
    if(last?.needsNewline){const fd=openArchive(last.file,false);try{writeAll(fd,Buffer.from('\n'));}finally{fs.closeSync(fd);}}
    const n=last?last.n+1:1,file=path.join(dir,n===1?`evidence-${year}.jsonl`:`evidence-${year}-${n}.jsonl`);
    const body=Buffer.from(add.map(e=>JSON.stringify(e)).join('\n')+'\n');
    if(body.length>MAX_ARCHIVE_FILE)throw new Error('Too many checks to archive in one pass.');
    const fd=openArchive(file,true);try{writeAll(fd,body);}finally{fs.closeSync(fd);}
    syncDirectory(dir);
  }
  // Move checks older than ARCHIVE_AFTER into permanent yearly files, in monthly batches,
  // then keep a compact per-node summary. Archive first (fsynced), live file second:
  // a crash in between leaves a check in both places and the next pass skips it by ID.
  function compact(state){
    if(!state.events.length)return state;
    const t=now(),oldest=Math.min(...state.events.map(e=>e.at));
    if(t-oldest<ARCHIVE_AFTER+ARCHIVE_BATCH)return state;
    const cutoff=t-ARCHIVE_AFTER,lookup=sessionCache(),check=validator(state,lookup,t);
    const candidates=state.events.filter(e=>e.at<cutoff);
    const results=new Map(candidates.map(e=>[e.id,check(e)]));
    // Never archive on a transient read failure: validity is frozen at archive time.
    const moving=candidates.filter(e=>!lookup.failed.has(e.source.chatId));
    if(!moving.length)return state;
    const dir=path.join(ctx.dataDirectory,'archive');safeDirectory(dir);
    const years=new Map();for(const e of moving){const y=new Date(e.at).getUTCFullYear();if(!years.has(y))years.set(y,[]);years.get(y).push(e);}
    for(const [y,list] of years)appendArchive(dir,y,list);
    const archive={},put=(id,value)=>Object.defineProperty(archive,id,{value,enumerable:true,writable:true,configurable:true});
    for(const [id,a] of Object.entries(state.archive||{}))put(id,{...a,groups:a.groups.map(g=>({...g}))});
    for(const e of moving){
      if(!own(archive,e.nodeId))put(e.nodeId,{count:0,lastAt:null,reviewed:0,lastReviewedAt:null,groups:[]});
      const a=archive[e.nodeId],{sourceValid,mappingValid}=results.get(e.id);
      a.count++;
      if(e.reviewed){a.reviewed++;a.lastReviewedAt=a.lastReviewedAt===null?e.reviewedAt:Math.max(a.lastReviewedAt,e.reviewedAt);}
      if(!sourceValid)continue;
      a.lastAt=a.lastAt===null?e.at:Math.max(a.lastAt,e.at);
      if(!mappingValid||e.selfReport||typeof e.conceptHash!=='string')continue;
      let g=a.groups.find(x=>x.rubricHash===e.rubricHash&&x.conceptHash===e.conceptHash);
      if(!g){g={rubricHash:e.rubricHash,conceptHash:e.conceptHash,count:0,anyCorrect:false,lastAt:e.at};a.groups.push(g);}
      g.count++;g.anyCorrect=g.anyCorrect||e.correct;g.lastAt=Math.max(g.lastAt,e.at);
      if(a.groups.length>MAX_ARCHIVE_GROUPS){
        // Never evict the group for the node's current rubric and concept.
        const cfg=own(state.config,e.nodeId)?state.config[e.nodeId]:null,keep=cfg&&Array.isArray(cfg.facets)?hash(cfg.facets)+cfg.conceptHash:null;
        a.groups.sort((x,y)=>((y.rubricHash+y.conceptHash===keep)-(x.rubricHash+x.conceptHash===keep))||(y.lastAt-x.lastAt));a.groups.length=MAX_ARCHIVE_GROUPS;
      }
    }
    const moved=new Set(moving.map(e=>e.id));
    return {...state,events:state.events.filter(e=>!moved.has(e.id)),archive};
  }
  function read() {active();safeDirectory(ctx.dataDirectory);return safeFile(statePath)?validateState(JSON.parse(fs.readFileSync(statePath,'utf8'))):{schemaVersion:1,config:{},events:[]};}
  function write(state) {
    active();
    // Archiving is housekeeping: if an archive file is unsafe or damaged, keep every check
    // live, save anyway, and tell the user, rather than blocking learning.
    try{state=compact(state);archiveNotice=null;}
    catch(error){
      const reason=error?.code==='ELOOP'?'an archive file is a symbolic link':String(error?.message||error);
      archiveNotice=`Archiving older mastery checks is paused (${reason}). Your checks are safe and still counted; fix or move the problem file in the plugin's data/archive folder.`;
      try{ctx.events.emit('graph-error',{message:archiveNotice});}catch{/* Notification is best effort. */}
    }
    validateState(state);atomic(ctx.dataDirectory,'graph-mastery-state.json',state);
  }
  function record(chatId,input,signal) {
    if(signal?.aborted||ctx.signal.aborted)throw new Error('Plugin execution aborted.');
    object(input,EVIDENCE_KEYS);for(const k of ['nodeId','sourceMessageId','facet'])text(input[k]);
    if(typeof input.observed!=='string'||!input.observed.trim()||input.observed.length>2000)throw new Error('Invalid observed excerpt.');
    for(const k of ['correct','independent','hints','revealed','selfReport'])if(typeof input[k]!=='boolean')throw new Error('Invalid evidence boolean.');
    if(!['recall','discrimination','composition'].includes(input.mode))throw new Error('Invalid assessment mode.');
    const state=read(),cfg=own(state.config,input.nodeId)?state.config[input.nodeId]:{};
    const node=ctx.learning.graph().propositions.find(n=>n.id===input.nodeId);
    if(!node||!cfg.facets?.includes(input.facet))throw new Error('Unknown node or rubric facet; configure in the UI first.');
    if(cfg.conceptHash!==conceptHash(node))throw new Error('Concept changed or legacy rubric; configure in the UI first.');
    if(own(input,'prerequisiteOf')) {
      text(input.prerequisiteOf);
      const parent=own(state.config,input.prerequisiteOf)?state.config[input.prerequisiteOf]:{};
      if(!parent.prerequisites?.includes(input.nodeId)||!state.events.some(e=>e.nodeId===input.prerequisiteOf&&e.source.chatId===chatId&&e.source.messageId===input.sourceMessageId&&!e.prerequisiteOf))throw new Error('Prerequisite credit needs explicit mapping and a directly assessed parent source.');
    }
    const src=sourceOf(live,chatId,input.sourceMessageId,now());
    if(src.knownCorrect===false&&input.correct)throw new Error('Correctness conflicts with the saved learner result.');
    if(!src.text.includes(input.observed))throw new Error('Observed excerpt not present in saved source.');
    const id=hash([chatId,input.sourceMessageId,input.nodeId,input.facet,hash(cfg.facets),cfg.conceptHash]);
    const {observed,sourceMessageId,...claims}=input;
    const claimHash=hash(claims),existing=state.events.find(e=>e.id===id);
    if(existing){if(existing.claimHash!==claimHash||existing.source.digest!==src.source.digest)throw new Error('Conflicting retry: evidence is immutable.');return {event:existing,deduplicated:true};}
    // Anything older would be archived straight away, outside live de-duplication.
    if(src.at<now()-ARCHIVE_AFTER)throw new Error('This answer is too old to record (past the 180-day archive window). Assess fresh work instead.');
    const event={id,nodeId:input.nodeId,facet:input.facet,at:src.at,correct:input.correct,mode:input.mode,independent:input.independent&&!input.hints&&!input.revealed&&!input.selfReport,hints:input.hints,revealed:input.revealed,selfReport:input.selfReport,reviewed:false,reviewedAt:null,authority:'tutor-estimate',source:src.source,claimHash,rubricHash:hash(cfg.facets),conceptHash:cfg.conceptHash};
    if(own(input,'prerequisiteOf'))event.prerequisiteOf=input.prerequisiteOf;
    state.events.push(event);write(state);report();return {event,deduplicated:false};
  }
  function query(input={}) {
    object(input,['query','offset','limit']);const {query='',offset=0,limit=30}=input;
    if(typeof query!=='string'||query.length>160||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new Error('Invalid query bounds.');
    const statements=new Map(ctx.learning.graph().propositions.map(n=>[n.id,n.statement]));
    const state=read(),hashes=new Map(ctx.learning.graph().propositions.map(n=>[n.id,conceptHash(n)]));
    const words=query.toLowerCase().split(/\s+/).filter(Boolean);
    // Compact rows: the full inventory was ~47k characters and tutors skipped it.
    const nodes=report().nodes.map(({id,title,folder,facets,level,calibration})=>{const fresh=own(state.config,id)&&state.config[id].conceptHash===hashes.get(id)&&facets.length>0;const statement=statements.get(id)||'';return {id,title,folder,level,needsCalibration:!fresh,userLocked:fresh&&state.config[id].calibrationSource==='user',autoRubric:fresh&&state.config[id].calibrationSource==='auto',...(fresh?{facets,calibration}:{}),statement:statement.length>160?statement.slice(0,160)+'…':statement};})
      .filter(n=>{const hay=(n.title+' '+n.id+' '+n.folder+' '+n.statement).toLowerCase();return words.every(w=>hay.includes(w));})
      .map((n,i)=>{const q=query.toLowerCase().trim(),title=n.title.toLowerCase();return {n,i,score:!q?0:title===q?4:title.includes(q)?3:(n.id+' '+n.statement).toLowerCase().includes(q)?2:1};})
      .sort((a,b)=>b.score-a.score||a.i-b.i).map(x=>x.n);
    return {nodes:nodes.slice(offset,offset+limit),total:nodes.length,hasMore:offset+limit<nodes.length};
  }
  // One step from a graded answer to a recorded check: resolve the saved answer, set the rubric
  // if the node has none (never over a user rubric), then record each skill through record().
  function latestSource(chatId){
    const lookup=sessionCache(),messages=lookup(chatId)?.messages||[];
    for(let i=messages.length-1;i>=0;i--){try{return sourceOf(lookup,chatId,messages[i].id,now()).source.messageId;}catch{/* not a learner submission */}}
    throw new Error('No saved learner answer in this session yet. Ask a question first; record after the learner answers.');
  }
  function assess(chatId,input,signal) {
    if(signal?.aborted||ctx.signal.aborted)throw new Error('Plugin execution aborted.');
    object(input,['nodeId','sourceMessageId','skills','rubric','prerequisites','fromNode','mode','hints','revealed','independent']);text(input.nodeId);
    const node=ctx.learning.graph().propositions.find(n=>n.id===input.nodeId);
    if(!node)throw new Error('Unknown graph node ID. Plan slugs are not graph IDs; find the real ID with mastery_query_nodes {query:"<keywords>"}.');
    if(!Array.isArray(input.skills)||!input.skills.length||input.skills.length>6)throw new Error('skills must list 1-6 rubric skills the answer showed or got wrong.');
    for(const s of input.skills){object(s,['skill','shown','observed']);text(s.skill);if(typeof s.shown!=='boolean')throw new Error('Each skill needs shown: true or false.');if(typeof s.observed!=='string'||!s.observed.trim())throw new Error('Each skill needs a verbatim observed quote from the answer.');}
    for(const k of ['hints','revealed'])if(typeof input[k]!=='boolean')throw new Error(`${k} must be true or false.`);
    if(own(input,'independent')&&typeof input.independent!=='boolean')throw new Error('independent must be true or false.');
    const mode=input.mode??'recall';if(!['recall','discrimination','composition'].includes(mode))throw new Error('Invalid assessment mode.');
    let sourceMessageId;if(own(input,'sourceMessageId')){text(input.sourceMessageId);sourceMessageId=input.sourceMessageId;}else sourceMessageId=latestSource(chatId);
    // Check the source before any write, so a bad call changes nothing.
    const src=sourceOf(live,chatId,sourceMessageId,now());
    for(const s of input.skills)if(!src.text.includes(s.observed))throw new Error(`Quote not found in the saved answer: "${s.observed.slice(0,80)}". Copy it exactly from the learner's answer.`);
    // Same rule record() enforces, checked up front so nothing is written partially.
    if(src.knownCorrect===false&&input.skills.some(s=>s.shown))throw new Error('LearnHarness graded this answer incorrect, so no skill can be credited as shown from it. Record only the skills it got wrong (shown: false); check the other skills with a fresh question.');
    let state=read(),cfg=own(state.config,input.nodeId)?state.config[input.nodeId]:null,calibrated=null;
    const fresh=!!cfg&&cfg.conceptHash===conceptHash(node)&&(cfg.facets||[]).length>0;
    const lower=xs=>hash(xs.map(f=>String(f).toLowerCase().trim()));
    const replaceAuto=fresh&&cfg.calibrationSource==='auto'&&Array.isArray(input.rubric)&&lower(input.rubric)!==lower(cfg.facets)&&!checkedUnder(state,input.nodeId,cfg);
    const willCalibrate=!fresh||replaceAuto;
    if(!fresh&&!Array.isArray(input.rubric))throw new Error('This node has no rubric yet: include rubric with 2-6 short observable skills (the skills you list must come from it).');
    // fromNode: credit from advanced work. Check everything before any write, so a refusal changes nothing.
    let fromNode=null,addLink=false;
    if(own(input,'fromNode')){
      fromNode=text(input.fromNode);
      if(fromNode===input.nodeId)throw new Error('fromNode must be a different node: the more advanced node whose answer shows this prerequisite skill.');
      const parentNode=ctx.learning.graph().propositions.find(n=>n.id===fromNode);
      if(!parentNode)throw new Error('fromNode is not a graph node ID. Plan slugs are not graph IDs; find the real ID with mastery_query_nodes {query:"<keywords>"}.');
      const pc=own(state.config,fromNode)?state.config[fromNode]:null;
      const parentFresh=!!pc&&pc.conceptHash===conceptHash(parentNode)&&(pc.facets||[]).length>0;
      const direct=state.events.some(e=>e.nodeId===fromNode&&e.source.chatId===chatId&&e.source.messageId===sourceMessageId&&!e.prerequisiteOf&&e.rubricHash===hash(pc?.facets||[]));
      if(!parentFresh||!direct)throw new Error(`Assess the advanced node ${fromNode} from this same answer first (mastery_assess_answer without fromNode), then credit this prerequisite.`);
      addLink=!(pc.prerequisites||[]).includes(input.nodeId);
      if(addLink){
        if(pc.calibrationSource==='user')throw new Error(`The user set the rubric for ${fromNode} and it does not list ${input.nodeId} as a prerequisite, so you set no link and record nothing from advanced work. Assess ${input.nodeId} with a fresh direct question instead.`);
        if((pc.prerequisites||[]).length>=8)throw new Error(`${fromNode} already has 8 prerequisites; no link can be added. Assess ${input.nodeId} with a fresh direct question instead.`);
      }
      // Simulate the final links (including a rubric set in this call) and refuse cycles up front.
      const trial={config:{...state.config}},put=(id,v)=>Object.defineProperty(trial.config,id,{value:v,enumerable:true,writable:true,configurable:true});
      if(willCalibrate&&own(input,'prerequisites'))put(input.nodeId,{...(cfg||{}),prerequisites:Array.isArray(input.prerequisites)?input.prerequisites:[]});
      if(addLink)put(fromNode,{...pc,prerequisites:[...(pc.prerequisites||[]),input.nodeId]});
      acyclic(trial);
    }
    if(willCalibrate){
      calibrated=calibrate({nodeId:input.nodeId,facets:input.rubric,...(own(input,'prerequisites')?{prerequisites:input.prerequisites}:{})},signal);
      state=read();cfg=state.config[input.nodeId];
    }
    if(addLink){
      const pc=state.config[fromNode],value={...pc,prerequisites:[...(pc.prerequisites||[]),input.nodeId]};
      Object.defineProperty(state.config,fromNode,{value,enumerable:true,writable:true,configurable:true});
      acyclic(state);write(state);
    }
    const facetOf=name=>cfg.facets.find(f=>f===name)||cfg.facets.find(f=>f.toLowerCase().trim()===name.toLowerCase().trim());
    const missing=input.skills.filter(s=>!facetOf(s.skill)).map(s=>s.skill);
    if(missing.length)throw new Error(`Not in this node's rubric: ${missing.join('; ')}. Use these exact skills: ${cfg.facets.join(' | ')}`);
    const recorded=[];
    for(const s of input.skills){
      const facet=facetOf(s.skill);
      const r=record(chatId,{nodeId:input.nodeId,sourceMessageId,facet,correct:s.shown,mode,independent:input.independent??(!input.hints&&!input.revealed),hints:input.hints,revealed:input.revealed,selfReport:false,observed:s.observed,...(fromNode?{prerequisiteOf:fromNode}:{})},signal);
      recorded.push({skill:facet,shown:s.shown,deduplicated:r.deduplicated});
    }
    const n=report().nodes.find(x=>x.id===input.nodeId);
    return {nodeId:input.nodeId,title:node.name,sourceMessageId,rubric:cfg.facets,rubricSetNow:!!calibrated?.changed,userLocked:cfg.calibrationSource==='user',recorded,...(fromNode?{fromNode,linkAdded:addLink}:{}),level:n.level,label:n.label,note:'Automatic tutor estimate, not certification. Retrying the same call is safe.'};
  }
  function listSources(chatId,input={}) {
    active();object(input,['limit']);const limit=input.limit??30;if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw new Error('Invalid source limit.');
    const lookup=sessionCache(),messages=lookup(chatId)?.messages||[],sources=[];
    for(let i=messages.length-1;i>=0&&sources.length<limit;i--){try{const src=sourceOf(lookup,chatId,messages[i].id,now());sources.push({...src.source,at:src.at,...(src.knownCorrect!==undefined?{knownCorrect:src.knownCorrect}:{})});}catch{/* Unknown/custom payloads are not learner evidence. */}}
    return {sources};
  }
  function review(input) {
    object(input,['eventId']);text(input.eventId);
    const state=read(),event=state.events.find(e=>e.id===input.eventId);
    if(!event)throw new Error('Unknown evidence event. It may have been archived; archived checks keep their review history but cannot be reviewed again.');
    const chat=live(event.source.chatId);
    if(chat!==null){
      const src=sourceOf(live,event.source.chatId,event.source.messageId,now());
      if(src.at!==event.at||src.source.digest!==event.source.digest||(src.source.taskHash!==event.source.taskHash&&src.legacyTaskHash!==event.source.taskHash))throw new Error('Source changed; cannot approve this evidence.');
    }
    const cfg=state.config[event.nodeId];if(!cfg||event.rubricHash!==hash(cfg.facets||[]))throw new Error('Rubric changed; reassess against current rubric.');
    const node=ctx.learning.graph().propositions.find(n=>n.id===event.nodeId);
    if(!node||cfg.conceptHash!==conceptHash(node)||event.conceptHash!==cfg.conceptHash)throw new Error('Concept changed or legacy evidence; reassess against current statement.');
    if(!event.reviewed){event.reviewed=true;event.reviewedAt=now();event.reviewRole='human-ui';write(state);}
    return report();
  }
  function configure(input) {
    object(input,['nodeId','folder','prerequisites','facets','rubricReviewed']);text(input.nodeId);
    const propositions=ctx.learning.graph().propositions,ids=new Set(propositions.map(n=>n.id));
    if(!ids.has(input.nodeId))throw new Error('Unknown proposition.');
    const state=read(), prev=own(state.config,input.nodeId)?state.config[input.nodeId]:{};
    const value={...prev},fingerprint=conceptHash(propositions.find(n=>n.id===input.nodeId));
    // Only an explicit rubric rebinds to the current concept; folder edits never revive a stale rubric.
    if(own(input,'facets')){value.conceptHash=fingerprint;if(fingerprint!==prev.conceptHash)value.rubricReviewed=false;}
    if(value.conceptHash!==fingerprint)value.rubricReviewed=false;
    if(own(input,'folder'))value.folder=text(input.folder);
    if(own(input,'facets')){value.facets=strings(input.facets);if(hash(value.facets)!==hash(prev.facets||[]))value.rubricReviewed=false;}
    if(own(input,'rubricReviewed')){if(typeof input.rubricReviewed!=='boolean')throw new Error('Invalid rubric review.');value.rubricReviewed=input.rubricReviewed;}
    if(own(input,'prerequisites')){value.prerequisites=strings(input.prerequisites);if(value.prerequisites.some(id=>id===input.nodeId||!ids.has(id)))throw new Error('Invalid prerequisite.');}
    // A link-only edit to an auto-drafted rubric records the link but leaves the draft a draft.
    const linkOnlyOnDraft=prev.calibrationSource==='auto'&&value.conceptHash===prev.conceptHash&&hash(value.facets||[])===hash(prev.facets||[]);
    if(!linkOnlyOnDraft&&(own(input,'facets')||own(input,'prerequisites'))&&(prev.calibrationSource!=='user'||value.conceptHash!==prev.conceptHash||hash(value.facets||[])!==hash(prev.facets||[])||hash(value.prerequisites||[])!==hash(prev.prerequisites||[]))){value.calibrationSource='user';value.calibratedAt=now();delete value.calibrationReason;}
    // Approving a draft makes it the user's rubric, so the tutor can no longer replace it.
    if(input.rubricReviewed===true&&value.calibrationSource==='auto'&&value.conceptHash===fingerprint&&(value.facets||[]).length>0){value.calibrationSource='user';value.calibratedAt=now();}
    Object.defineProperty(state.config,input.nodeId,{value,enumerable:true,writable:true,configurable:true});
    acyclic(state);
    write(state);return report();
  }
  function acyclic(state) {
    const seen=new Set(),visiting=new Set();
    function visit(id){if(visiting.has(id))throw new Error('Prerequisite cycle is not allowed.');if(seen.has(id))return;visiting.add(id);for(const p of (own(state.config,id)?state.config[id].prerequisites||[]:[]))visit(p);visiting.delete(id);seen.add(id);}
    for(const id of Object.keys(state.config))visit(id);
  }
  // Has this node any recorded check (live or archived) under its current rubric and concept?
  function checkedUnder(state,id,cfg){
    const rubric=hash(cfg.facets||[]);
    if(state.events.some(e=>e.nodeId===id&&e.rubricHash===rubric&&e.conceptHash===cfg.conceptHash))return true;
    const a=state.archive&&own(state.archive,id)?state.archive[id]:null;
    return !!a&&a.groups.some(g=>g.rubricHash===rubric&&g.conceptHash===cfg.conceptHash);
  }
  function calibrate(input,signal) {
    if(signal?.aborted||ctx.signal.aborted)throw new Error('Plugin execution aborted.');
    object(input,['nodeId','facets','prerequisites','reason']);text(input.nodeId);
    const propositions=ctx.learning.graph().propositions,node=propositions.find(n=>n.id===input.nodeId);
    if(!node)throw new Error('Unknown proposition.');
    const facets=facetList(input.facets),ids=new Set(propositions.map(n=>n.id));
    const state=read(),prev=own(state.config,input.nodeId)?state.config[input.nodeId]:{};
    let prerequisites=prev.prerequisites||[];
    if(own(input,'prerequisites')){
      if(!Array.isArray(input.prerequisites)||input.prerequisites.length>8||new Set(input.prerequisites).size!==input.prerequisites.length)throw new Error('Invalid prerequisite list: at most 8 unique node IDs.');
      input.prerequisites.forEach(id=>text(id));
      if(input.prerequisites.some(id=>id===input.nodeId||!ids.has(id)))throw new Error('Invalid prerequisite: must be another existing proposition.');
      prerequisites=input.prerequisites.slice();
    }
    const fingerprint=conceptHash(node),current=prev.conceptHash===fingerprint&&Array.isArray(prev.facets)&&prev.facets.length>0;
    const calibration=()=>({source:prev.calibrationSource||null,at:validTime(prev.calibratedAt)?prev.calibratedAt:null});
    if(current&&hash(prev.facets.map(f=>f.toLowerCase()))===hash(facets.map(f=>f.toLowerCase()))&&hash(prev.prerequisites||[])===hash(prerequisites))
      return {changed:false,nodeId:input.nodeId,facets:prev.facets,prerequisites:prev.prerequisites||[],calibration:calibration(),note:'Identical calibration; nothing changed.'};
    if(current&&prev.calibrationSource==='user')throw new Error('This rubric was set by the user and cannot be replaced by the tutor. Assess against it as written.');
    if(own(input,'reason'))text(input.reason,500);
    else if(current&&!(prev.calibrationSource==='auto'&&!checkedUnder(state,input.nodeId,prev)))throw new Error('This node already has a rubric for its current concept; pass an explicit reason to replace it (this resets mastery eligibility).');
    const value={...prev,conceptHash:fingerprint,facets,prerequisites,rubricReviewed:false,calibrationSource:'tutor',calibratedAt:now()};
    if(own(input,'reason'))value.calibrationReason=input.reason;else delete value.calibrationReason;
    Object.defineProperty(state.config,input.nodeId,{value,enumerable:true,writable:true,configurable:true});
    acyclic(state);write(state);report();
    return {changed:true,nodeId:input.nodeId,facets:value.facets,prerequisites:value.prerequisites,calibration:{source:'tutor',at:value.calibratedAt}};
  }
  // New-node gap: extraction commits a node after the tutor turn that taught it, so no
  // earlier turn could assess it. Offer the next turn in that session the learner's own saved
  // answer that followed the node's provenance message. Read-only, deterministic, verified
  // with the same source binding as recording; nothing is scored here.
  function lastTutorTurn(messages){let t=-1;for(const m of messages)if(m.role==='assistant'&&m.stopReason!=='error'&&m.stopReason!=='aborted'&&validTime(m.timestamp)&&m.timestamp>t)t=m.timestamp;return t;}
  function promptText(messages,src){
    const p=messages.find(m=>m.id===src.source.promptMessageId);if(!p)return '';
    if(src.source.toolCallId){const b=Array.isArray(p.content)?p.content.find(x=>x.type==='toolCall'&&x.id===src.source.toolCallId):null;const a=b?.arguments||{};return String(a.question??a.statement??'');}
    return typeof p.content==='string'?p.content:(Array.isArray(p.content)?p.content.filter(b=>b.type==='text').map(b=>b.text).join('\n'):'');
  }
  const clip=(s,n)=>{s=String(s||'');return s.length>n?s.slice(0,n)+'…':s;};
  function pendingFor(chatId,lookup=sessionCache()){
    const messages=lookup(chatId)?.messages;if(!Array.isArray(messages))return [];
    const lastTurn=lastTutorTurn(messages),index=new Map(messages.map((m,i)=>[m.id,i])),t=now();
    const state=read(),assessed=new Set(state.events.map(e=>e.nodeId));for(const id of Object.keys(state.archive||{}))assessed.add(id);
    const hashes=new Map(),out=[];
    for(const n of ctx.learning.graph().propositions){
      const created=Date.parse(n.createdAt);if(!Number.isFinite(created)||created<=lastTurn||created>t||assessed.has(n.id))continue;
      const candidates=[],seen=new Set();
      for(const p of n.provenance||[]){
        if(p.chatId!==chatId||!index.has(p.messageId))continue;
        // Only the first verified learner submission after the teaching that produced the node.
        for(let i=index.get(p.messageId);i<messages.length;i++){
          let src;try{src=sourceOf(lookup,chatId,messages[i].id,t);}catch{continue;}
          if(src.at>=t-ARCHIVE_AFTER&&!seen.has(src.source.messageId)){seen.add(src.source.messageId);candidates.push({sourceMessageId:src.source.messageId,kind:src.source.kind,at:new Date(src.at).toISOString(),...(src.knownCorrect!==undefined?{knownCorrect:src.knownCorrect}:{}),question:clip(promptText(messages,src),800),answer:clip(src.text,1200)});}
          break;
        }
      }
      if(!candidates.length||candidates.length>8)continue;
      if(!hashes.has(n.id))hashes.set(n.id,conceptHash(n));
      const cfg=own(state.config,n.id)?state.config[n.id]:null,fresh=!!cfg&&cfg.conceptHash===hashes.get(n.id)&&(cfg.facets||[]).length>0;
      out.push({nodeId:n.id,title:n.name,statement:n.statement,needsCalibration:!fresh,userLocked:fresh&&cfg.calibrationSource==='user',facets:fresh?cfg.facets:[],prerequisites:cfg?.prerequisites||[],candidates});
      if(out.length>=10)break;
    }
    return out;
  }
  function pending(chatId){
    active();
    return {nodes:pendingFor(chatId),next:'For each node, call mastery_assess_answer now with its nodeId and the candidate sourceMessageId. If needsCalibration is true, include rubric (2-6 short skills); if userLocked, use its facets as written. List only the skills the saved answer actually tested, each with shown true/false and an exact quote. Do not ask the learner to repeat this work; for a skill the answer did not test, record nothing and give one short fresh check when it fits.'};
  }
  function report() {
    const g=ctx.learning.graph(), state=read();
    if(!Array.isArray(g.propositions)||g.propositions.length>MAX_NODES||new Set(g.propositions.map(n=>n.id)).size!==g.propositions.length)throw new Error('Invalid proposition inventory.');
    const lookup=sessionCache(),check=validator(state,lookup,now());
    const rows=state.events.map(e=>({...e,...check(e)}));
    const byNode=new Map();for(const r of rows){if(!byNode.has(r.nodeId))byNode.set(r.nodeId,[]);byNode.get(r.nodeId).push(r);}
    const archiveOf=(id,facets,configured,currentHash)=>{const a=state.archive&&own(state.archive,id)?state.archive[id]:null;if(!a)return undefined;const rubric=hash(facets);return {count:a.count,lastAt:a.lastAt,reviewed:a.reviewed,lastReviewedAt:a.lastReviewedAt,groups:configured?a.groups.filter(g=>g.conceptHash===currentHash&&g.rubricHash===rubric):[]};};
    const nodes=g.propositions.map(n=>{const cfg=own(state.config,n.id)?state.config[n.id]:{},currentHash=conceptHash(n),configured=cfg.conceptHash===currentHash,facets=cfg.facets||[];return evaluateNode({id:n.id,title:n.name,folder:cfg.folder||g.clusters?.find(c=>c.label&&c.members.includes(n.id))?.label || (n.provenance||[]).map(p=>g.sessions?.[p.chatId]).find(Boolean) || 'Ungrouped',facets,prerequisites:cfg.prerequisites||[],rubricReviewed:configured&&cfg.rubricReviewed===true,calibration:{source:configured&&cfg.calibrationSource||null,at:configured&&validTime(cfg.calibratedAt)?cfg.calibratedAt:null},lastStudiedAt:null},(byNode.get(n.id)||[]).map(e=>({...e,conceptValid:configured&&e.conceptHash===currentHash})),now(),archiveOf(n.id,facets,configured,currentHash));});
    for(const [index,n] of nodes.entries()) {
      const times=(byNode.get(n.id)||[]).filter(e=>e.sourceValid).map(e=>e.at);
      const a=state.archive&&own(state.archive,n.id)?state.archive[n.id]:null;if(a&&a.lastAt!==null)times.push(a.lastAt);
      for(const p of g.propositions[index].provenance||[]){if(!p.messageId||p.chatId.startsWith('src_'))continue;const msg=lookup(p.chatId)?.messages?.find(m=>m.id===p.messageId);if(validTime(msg?.timestamp)&&msg.timestamp<=now())times.push(msg.timestamp);}
      n.lastStudiedAt=times.length?Math.max(...times):null;
      // Surface the timing limitation instead of silently showing "unassessed".
      if(n.level===null&&n.eventCount===0){
        const created=Date.parse(g.propositions[index].createdAt);
        const late=Number.isFinite(created)&&(g.propositions[index].provenance||[]).some(p=>{const msgs=lookup(p.chatId)?.messages;return Array.isArray(msgs)&&msgs.some(m=>m.id===p.messageId)&&lastTutorTurn(msgs)<created;});
        if(late)n.evidenceSummary='No scored learner evidence yet. This node was added after the last tutor turn of its session, so it could not be assessed then. Continue that session and the tutor can assess the saved answer, or ask for a fresh check.';
      }
    }
    const nodeIds=new Set(nodes.map(n=>n.id)),edgeSeen=new Set(),edges=[];
    const addEdge=(from,to,kind)=>{if(!nodeIds.has(from)||!nodeIds.has(to)||from===to)return;const k=`${from}\u0000${to}\u0000${kind}`;if(!edgeSeen.has(k)){edgeSeen.add(k);edges.push({from,to,kind});}};
    for(const n of nodes)for(const p of n.prerequisites||[])addEdge(p,n.id,'prerequisite');
    for(const c of g.chains||[])if(c&&Array.isArray(c.premises)&&typeof c.conclusion==='string')for(const p of c.premises)addEdge(p,c.conclusion,'chain');
    const snapshot={schemaVersion:1,generatedAt:new Date(now()).toISOString(),nodes,edges};
    // Only touch the file when mastery content changed, so external file watchers are not woken by every report.
    const body=JSON.stringify({nodes,edges}),file=path.join(ctx.dataDirectory,'mastery-snapshot.json');
    if(writtenNodes===null){try{if(safeFile(file)){const prev=JSON.parse(fs.readFileSync(file,'utf8'));writtenNodes=JSON.stringify({nodes:prev.nodes,edges:prev.edges||[]});}}catch{writtenNodes=null;}}
    if(body!==writtenNodes||!safeFile(file)){atomic(ctx.dataDirectory,'mastery-snapshot.json',snapshot);writtenNodes=body;}
    return snapshot;
  }

  // Background rubric drafting (user-approved in 0.5.0): every node gets a rubric soon after it
  // is created, from the user's cheap model slot, a batch of nodes per call. Never replaces a
  // current tutor or user rubric; results that race a tutor or user rubric are dropped.
  const DRAFT_BATCH=12,DRAFT_MAX_BATCHES=20,DRAFT_TRIES=3,DRAFT_BACKOFF=30*60*1000;
  const DRAFT_PROMPT="You write mastery rubrics for a learning app. For each concept below, list 2–4 short skills (under 80 characters each) that a learner's written answer could visibly show. Example for 'Completing the square': 'Rewrites a quadratic into vertex form'. Each skill must be specific to that concept, checkable from one answer, and different from the others. Do not include prerequisite or broader topics. Reply with JSON only: {\"rubrics\":[{\"nodeId\":\"…\",\"skills\":[\"…\"]}]}";
  const draftFailures=new Map();let drafting=null,draftTimer=null,draftBlockedUntil=0,draftNotice=null;
  const canDraft=()=>!!ctx.inference&&typeof ctx.inference.complete==='function'&&typeof ctx.inference.catalog==='function';
  function needsDraft(){
    const state=read();
    return ctx.learning.graph().propositions.filter(n=>{
      const c=own(state.config,n.id)?state.config[n.id]:null,ch=conceptHash(n);
      if(c&&c.conceptHash===ch&&(c.facets||[]).length>0)return false;
      const f=draftFailures.get(n.id);return !(f&&f.concept===ch&&f.count>=DRAFT_TRIES);
    });
  }
  // Node statements are untrusted text, so a drafted skill that addresses the tutor or names
  // plugin tools is refused rather than stored and shown to the tutor later.
  const looksLikeInstruction=f=>/mastery_|\b(tutor|assistant|system|ignore|instruction|prompt)\b|https?:|[`<>{}]/i.test(f);
  function failDraft(nodes){for(const n of nodes){const ch=conceptHash(n),f=draftFailures.get(n.id);draftFailures.set(n.id,{concept:ch,count:f&&f.concept===ch?f.count+1:1});}}
  function parseDraft(message){
    const raw=(Array.isArray(message?.content)?message.content:[]).filter(c=>c&&c.type==='text').map(c=>c.text).join('');
    const start=raw.indexOf('{'),end=raw.lastIndexOf('}');if(start<0||end<start)return [];
    try{const v=JSON.parse(raw.slice(start,end+1));return Array.isArray(v?.rubrics)?v.rubrics:[];}catch{return [];}
  }
  async function draftBatch(model,batch){
    const lines=batch.map(n=>JSON.stringify({id:n.id,title:String(n.name||'').slice(0,160),statement:String(n.statement||'').slice(0,600)}));
    const message=await ctx.inference.complete({model,purpose:'background',signal:ctx.signal,options:{maxTokens:4000},
      context:{systemPrompt:DRAFT_PROMPT,messages:[{role:'user',content:'Concepts (one JSON object per line):\n'+lines.join('\n'),timestamp:now()}]}});
    if(!message||message.stopReason==='error'||message.stopReason==='aborted')throw new Error(String(message?.errorMessage||'the model call failed'));
    const sent=new Map(batch.map(n=>[n.id,conceptHash(n)])),proposed=new Map();
    for(const r of parseDraft(message)){if(!r||typeof r!=='object'||!sent.has(r.nodeId)||proposed.has(r.nodeId))continue;try{const f=facetList(r.skills);if(f.some(looksLikeInstruction))continue;proposed.set(r.nodeId,f);}catch{/* invalid rubric: counted as a failure below */}}
    // Re-read: a tutor or user rubric written while the model was thinking always wins.
    if(closed||ctx.signal.aborted)return 0;
    const state=read(),current=new Map(ctx.learning.graph().propositions.map(n=>[n.id,n]));let written=0;
    for(const [id,facets] of proposed){
      const n=current.get(id);if(!n||conceptHash(n)!==sent.get(id))continue;
      const prev=own(state.config,id)?state.config[id]:{};
      if(prev.conceptHash===sent.get(id)&&(prev.facets||[]).length>0)continue;
      const value={...prev,conceptHash:sent.get(id),facets,prerequisites:prev.prerequisites||[],rubricReviewed:false,calibrationSource:'auto',calibratedAt:now()};delete value.calibrationReason;
      Object.defineProperty(state.config,id,{value,enumerable:true,writable:true,configurable:true});written++;draftFailures.delete(id);
    }
    if(written){write(state);}
    failDraft(batch.filter(n=>!proposed.has(n.id)));
    return written;
  }
  async function runDrafts(){
    if(!canDraft()||closed||ctx.signal.aborted)return {drafted:0,notice:null};
    if(now()<draftBlockedUntil)return {drafted:0,notice:draftNotice};
    // Leave most of the storage budget for evidence: drafts stop well before the state file limit.
    try{if(safeFile(statePath)&&fs.statSync(statePath).size>draftMaxStateBytes){draftNotice='Rubric drafting stopped to leave room for evidence in the mastery data file. The tutor still sets rubrics when it first assesses a node.';return {drafted:0,notice:draftNotice};}}catch{/* unreadable state is reported by the next refresh */}
    // Nodes that failed before go last, so one node that always errors cannot block the rest.
    const failures=n=>{const f=draftFailures.get(n.id);return f&&f.concept===conceptHash(n)?f.count:0;};
    let pending=needsDraft().sort((a,b)=>failures(a)-failures(b));if(!pending.length)return {drafted:0,notice:draftNotice};
    let model;
    try{const slot=(await ctx.inference.catalog())?.slots?.cheap;if(slot?.model?.provider&&slot?.model?.id)model={provider:slot.model.provider,id:slot.model.id,...(slot.thinkingLevel?{thinkingLevel:slot.thinkingLevel}:{})};}catch{model=undefined;}
    if(!model){draftNotice='Rubric drafting needs a cheap model: choose one in LearnHarness settings and new nodes will get rubrics automatically.';return {drafted:0,notice:draftNotice};}
    let drafted=0;const tried=new Set();
    try{
      for(let b=0;b<DRAFT_MAX_BATCHES&&pending.length&&!closed&&!ctx.signal.aborted;b++){
        // Nodes that failed before are sent alone, so a node that always errors only fails itself.
        const batch=failures(pending[0])>0?pending.slice(0,1):pending.filter(n=>failures(n)===0).slice(0,DRAFT_BATCH);batch.forEach(n=>tried.add(n.id));
        try{drafted+=await draftBatch(model,batch);}catch(error){failDraft(batch);throw error;}
        // Each node is sent at most once per run; failures wait for the next trigger.
        pending=needsDraft().filter(n=>!tried.has(n.id)).sort((a,b)=>failures(a)-failures(b));
      }
      draftNotice=null;
    }catch(error){
      draftBlockedUntil=now()+DRAFT_BACKOFF;
      draftNotice=`Rubric drafting is paused for 30 minutes (${String(error?.message||error).slice(0,160)}). Nodes without a rubric still get one when the tutor first assesses them.`;
    }
    if(drafted){try{report();ctx.events.emit('graph-updated');}catch{/* the next refresh reports it */}}
    return {drafted,notice:draftNotice};
  }
  function draftNow(){if(!drafting)drafting=runDrafts().finally(()=>{drafting=null;});return drafting;}
  function scheduleDrafts(){
    if(!canDraft()||draftDelayMs<0||closed)return;
    clearTimeout(draftTimer);draftTimer=setTimeout(()=>{draftTimer=null;draftNow().catch(()=>{});},draftDelayMs);
    if(typeof draftTimer?.unref==='function')draftTimer.unref();
  }
  unregister.push(()=>{clearTimeout(draftTimer);draftTimer=null;});
  unregister.push(ctx.handle('graph-draft-rubrics',()=>draftNow()));
  unregister.push(ctx.handle('graph-report',()=>{const snapshot=report();const notice=[archiveNotice,draftNotice].filter(Boolean).join(' ');return notice?{...snapshot,notice}:snapshot;}));
  unregister.push(ctx.handle('graph-configure',configure));
  unregister.push(ctx.handle('graph-review',review));
  unregister.push(ctx.handle('graph-evidence',()=>({events:read().events.slice(-300).reverse()})));
  unregister.push(ctx.handle('graph-export',()=>{const snapshot=report();return {snapshot,markdown:markdown(snapshot)};}));
  unregister.push(ctx.registerTools({agents:['teacher','practice','prober'],create(context){const chatId=context.chatId;
    // A throwing factory would drop every mastery tool for the turn, so pending discovery fails closed.
    let waiting=[];try{waiting=pendingFor(chatId);}catch{waiting=[];}
    return [
    ...(waiting.length?[{name:'mastery_pending_assessments',label:'Assess newly added nodes',description:`Call once at the start of this turn, then call mastery_assess_answer for each node it returns. ${waiting.length} graph node(s) were added after your previous turn from teaching in this session, and the learner's saved answer may show them: ${waiting.map(n=>n.title).join('; ').slice(0,300)}.`,parameters:{type:'object',additionalProperties:false,properties:{}},execute:async()=>toolResult(pending(chatId))}]:[]),
    {name:'mastery_assess_answer',label:'Assess learner answer',description:'Record mastery for a learner answer you just judged, in one step: sets the node rubric if it has none (include rubric), then records each tested skill as shown or not, verified against the saved answer. Omit sourceMessageId for the latest saved answer. Returns the rubric and the updated level.',parameters:assessSchema,executionMode:'sequential',execute:async(_id,input,signal)=>toolResult(assess(chatId,input,signal))},
    {name:'mastery_list_sources',label:'List saved learner source IDs',description:'List newest accepted learner-submission references in THIS session, without transcript copies. Use these exact message IDs; if current input is not saved yet, defer recording.',parameters:{type:'object',additionalProperties:false,properties:{limit:{type:'integer',minimum:1,maximum:100}}},execute:async(_id,input)=>toolResult(listSources(chatId,input))},
    {name:'mastery_query_nodes',label:'Find mastery nodes',description:'Find real graph node IDs by keyword (query: words from the concept). Returns compact rows with level and rubric status. Coverage is not mastery.',parameters:querySchema,execute:async(_id,input)=>toolResult(query(input))},
    {name:'mastery_calibrate_node',label:'Calibrate mastery node',description:'Set the rubric facets (2-6 short observable skills) and prerequisite graph node IDs for a real proposition. Calibrate unconfigured nodes before assessing them. Replacing an existing tutor rubric for the same concept needs an explicit reason and resets mastery eligibility. Rubrics set by the user (userLocked) cannot be replaced.',parameters:calibrateSchema,executionMode:'sequential',execute:async(_id,input,signal)=>toolResult(calibrate(input,signal))},
    {name:'mastery_record_evidence',label:'Record learner evidence',description:'Record a tutor-estimated facet check from an exact saved learner source in THIS session. observed must be a verbatim excerpt. Never infer correctness from praise or coverage. Cannot configure rubrics or approve reviews.',parameters:evidenceSchema,executionMode:'sequential',execute:async(_id,input,signal)=>toolResult(record(chatId,input,signal))}
  ];}}));
  unregister.push(ctx.registerInstructions({agents:['teacher','practice','prober'],text:'Recording mastery is part of grading. Whenever you judge a learner\'s saved answer (quiz, explain, recall, probe, a practice submission, or a typed reply to your question), call mastery_assess_answer in the same turn, once for each graph node the answer tests. Give the node ID, which rubric skills the answer showed correctly or incorrectly (each with a verbatim quote from the answer), and whether hints or a revealed answer were involved. If the node has no rubric yet, include 2-6 skills and the tool will set it. Skip recording only when the answer tests no graph node yet, or the work isn\'t the learner\'s own. Never record from your own explanation, praise, topic coverage or implication; credit only the skills the answer visibly shows. Graph node IDs look like n_...; plan slugs are not graph IDs, so find the ID with mastery_query_nodes {query: "<keywords>"} when you do not have it. Never replace a rubric marked userLocked: the user set it, so use its skills as written. When an answer to a more advanced node visibly shows a prerequisite skill, also call mastery_assess_answer on the prerequisite node with fromNode set to the advanced node\'s ID, quoting the step that shows it. Never record advanced work as direct evidence for a prerequisite. When mastery_pending_assessments is offered, call it once at the start of the turn and then assess the work it returns instead of asking the learner to repeat it. No separate inference calls. Levels are an automatic tutor estimate, not certification.'}));
  unregister.push(ctx.events.on(event=>{if(!['turn-settled','record-changed','chats-changed','sources-changed','activity-changed'].includes(event.type)||closed||ctx.signal.aborted)return;try{report();ctx.events.emit('graph-updated');}catch{ctx.events.emit('graph-error',{message:'Mastery snapshot refresh failed; last good export retained. Open the graph view to inspect the error.'});}}));
  unregister.push(ctx.events.on(event=>{if(['jobs-changed','turn-settled','sources-changed'].includes(event.type)&&!closed&&!ctx.signal.aborted)scheduleDrafts();}));
  report();
  scheduleDrafts();
  return ()=>{if(closed)return;closed=true;unregister.reverse().forEach(f=>f());};
}
module.exports={activateGraph};
