import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {icon} from './public/icons.js';
import {readingOutline,markFitsParagraph,captureReaderPosition,restoreReaderPosition} from './public/reader-model.js';
import {extractArticle} from './article.js';
import {dictionaryWord} from './public/dictionary.js';

const source = await readFile(new URL('./public/app.js',import.meta.url),'utf8');
const html = await readFile(new URL('./public/index.html',import.meta.url),'utf8');
const body = 'Reading slowly gives an idea space to settle before we decide what we think about it. '.repeat(8);
const imported = extractArticle(`<html><body><article><h1>A real structured article</h1><p>${body}</p><h2>Attention &amp; memory</h2><p>A <strong>clear sentence</strong> worth keeping. ${body}</p><h3>Make room</h3><p>${body}</p></article></body></html>`,'https://example.org/structured');
const item = {...imported,id:'article-1',status:'ready',savedAt:'2026-12-05T00:00:00Z'};
const index = item.paragraphs.findIndex(text => text.startsWith('A clear sentence'));
const mark = {id:'prior-note',readingID:item.id,paragraphIndex:index,start:2,end:16,quote:'clear sentence',kind:'note',note:'Original saved thought.',createdAt:'2026-12-05T00:00:00Z'};
const user = {id:'test-account-a',email:'test@example.org',user_metadata:{full_name:'Test Reader'}};
const tick = () => new Promise(resolve => setTimeout(resolve,20));

async function app(t, {savedMarks=[mark],storage=null,remoteRows=null,narrow=false,dictionaryLookup=async word=>({word,phonetic:'/test/',meanings:[{partOfSpeech:'noun',definition:'A dictionary meaning.',example:'A useful example.'}]})}={}) {
  const errors=[];
  const dom = new JSDOM(html,{url:'http://localhost/#/reader/article-1',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;
  t.after(()=>w.close());
  w.addEventListener('error',event=>{ errors.push(event.error);event.preventDefault(); });
  w.matchMedia=()=>({matches:narrow,addEventListener(){},removeEventListener(){}});
  w.scrollTo=()=>{};w.scrollBy=()=>{};
  w.HTMLElement.prototype.scrollIntoView=function(){};
  w.HTMLElement.prototype.scrollTo=function({top=0}){this.scrollTop=top;};
  w.HTMLElement.prototype.scrollBy=function({top=0}){this.scrollTop+=top;};
  w.HTMLElement.prototype.getClientRects=function(){return [this.getBoundingClientRect()];};
  w.Range.prototype.getBoundingClientRect=()=>({top:0,bottom:20,left:0,right:100,width:100,height:20});
  w.Range.prototype.getClientRects=function(){return [this.getBoundingClientRect()];};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
  if(storage)for(const [key,value] of Object.entries(storage))w.localStorage.setItem(key,value);
  else w.localStorage.setItem('kornu.web.v1.account.'+user.id,JSON.stringify({readings:[item],marks:savedMarks,articleNotes:{},progress:{}}));
  const uploads=[];let rejectSave=false;let authCallback;
  const snapshots=new Map();
  w.__deps={icon,readingOutline,markFitsParagraph,captureReaderPosition,restoreReaderPosition,dictionaryWord,lookupDefinition:dictionaryLookup,
    putSnapshot:async(id,value)=>snapshots.set(id,value),getSnapshot:async id=>snapshots.get(id),
    putAsset:async()=>{},getAsset:async()=>null,putBook:async()=>{},getBook:async()=>null,
    getAllSnapshotEntries:async()=>[],getAllAssets:async()=>[],inspectBook:async()=>{},openBook:async()=>{},
    cloud:{configured:true,session:async()=>({user}),onAuthChange:callback=>{authCallback=callback;},
      readings:async()=>remoteRows || [{reading_id:item.id,data:{item,marks:savedMarks,progress:0,articleNote:''}}],
      saveReading:async(...args)=>{if(rejectSave)throw new Error('Offline');uploads.push(args);},uploadAsset:async()=>{},
      downloadAsset:async()=>null,signOut:async()=>{},signIn:async()=>{}}
  };
  const names=Object.keys(w.__deps);
  w.eval('const {'+names.join(',')+'}=window.__deps;\n'+source.replace(/^import .*;\n/gm,'')+`\nwindow.__app={flushCloudSync,switchAccount,render,store:()=>store,rememberPosition,markFitsParagraph,inspectSelection};`);
  await tick();await tick();
  const click=selector=>{const target=w.document.querySelector(selector);assert.ok(target,'Missing control '+selector);target.click();assert.deepEqual(errors,[]);};
  const type=value=>{const field=w.document.querySelector('#passage-note-text');assert.ok(field);field.value=value;field.dispatchEvent(new w.Event('input',{bubbles:true}));assert.deepEqual(errors,[]);};
  assert.deepEqual(errors,[]);
  return {w,doc:w.document,click,type,uploads,errors,snapshots,failCloud:()=>{rejectSave=true;},auth:next=>authCallback(next)};
}

test('outline uses real imported heading indices without mutating paragraph anchors',()=>{
  const original=JSON.stringify(item);
  assert.deepEqual(readingOutline(item).map(section=>section.label),['Attention & memory','Make room']);
  assert.deepEqual(readingOutline({paragraphs:['Unstructured article']}),[]);
  assert.equal(markFitsParagraph(mark,item.paragraphs),true);
  assert.equal(markFitsParagraph({...mark,quote:'different'},item.paragraphs),false);
  assert.equal(JSON.stringify(item),original);
});

test('integrated reader renders imported formatting, actual outline, and saved account note',async t=>{
  const a=await app(t);
  assert.ok(a.doc.querySelector('.product-reader'));
  assert.equal(a.doc.documentElement.dataset.theme,'dark');
  assert.equal(a.doc.querySelectorAll('.workspace-sidebar [data-reader-section]').length,2);
  assert.equal(a.doc.querySelector('.body-heading .article-paragraph').textContent,'Attention & memory');
  assert.equal(a.doc.querySelector('strong .text-segment').textContent,'clear sentence');
  a.click('[data-edit-note="prior-note"]');
  assert.equal(a.doc.querySelector('#passage-note-text').value,mark.note);
  assert.equal(a.doc.querySelector('#passage-note-text').closest('[data-note-id]').dataset.noteId,mark.id);
});

test('a direct reading link survives loading a profile with no local cache',async t=>{
  const a=await app(t,{storage:{}});
  assert.ok(a.doc.querySelector('.product-reader'));
  assert.equal(a.w.location.hash,'#/reader/article-1');
  assert.equal(a.doc.querySelector('.article-head h1').textContent,item.title);
});

test('editing a saved note persists original ID and anchor through cloud serialization and reload',async t=>{
  const a=await app(t);a.click('.context-note[data-edit-note="prior-note"]');a.type('An edited thought.');
  await a.w.__app.flushCloudSync();
  const payload=a.uploads.at(-1)[2];assert.equal(payload.marks[0].note,'An edited thought.');
  assert.deepEqual({...payload.marks[0],note:mark.note},mark);
  const storage=Object.fromEntries(Object.entries(a.w.localStorage));
  const b=await app(t,{storage,remoteRows:[{reading_id:item.id,data:payload}]});
  b.click('.context-note[data-edit-note="prior-note"]');
  assert.equal(b.doc.querySelector('#passage-note-text').value,'An edited thought.');
});

test('an empty paragraph draft is excluded from local/cloud payloads and discarded on Done',async t=>{
  const a=await app(t);a.click('[data-add-paragraph="0"]');
  const draft=a.doc.querySelector('[data-note-id]').dataset.noteId;
  assert.equal(a.w.__app.store().marks.some(entry=>entry.id===draft),true);
  await a.w.__app.flushCloudSync();
  // A progress save during editing must not persist the empty draft either.
  a.w.__app.rememberPosition();a.click('[data-action="finish"]');await a.w.__app.flushCloudSync();
  assert.equal(a.uploads.at(-1)[2].marks.some(entry=>entry.id===draft),false);
  assert.equal(JSON.parse(a.w.localStorage.getItem('kornu.web.v1.account.'+user.id)).marks.some(entry=>entry.id===draft),false);
  a.click('[data-close-note]');assert.equal(a.w.__app.store().marks.some(entry=>entry.id===draft),false);
});

test('a new paragraph note saves, synchronizes count, and delete can be undone',async t=>{
  const a=await app(t);a.click('[data-add-paragraph="0"]');a.type('A new passage thought.');
  const id=a.doc.querySelector('[data-note-id]').dataset.noteId;a.click('[data-close-note]');
  assert.equal(a.doc.querySelector('.desk-total').textContent,'2');
  a.click(`.context-note[data-edit-note="${id}"]`);a.click('[data-delete-mark]');
  assert.equal(a.w.__app.store().marks.some(entry=>entry.id===id),false);
  a.click('[data-action="undo-mark"]');assert.equal(a.w.__app.store().marks.find(entry=>entry.id===id).note,'A new passage thought.');
});

test('selection notes remain drafts until text is entered',async t=>{
  const a=await app(t);
  const text=a.doc.querySelector('[data-paragraph="0"] .article-paragraph').firstChild;
  const range=a.doc.createRange();range.setStart(text,0);range.setEnd(text,7);
  const quote=range.toString();a.w.getSelection().addRange(range);a.w.__app.inspectSelection();a.click('[data-mark-kind="note"]');
  const id=a.doc.querySelector('[data-note-id]').dataset.noteId;
  a.click('[data-action="finish"]');await a.w.__app.flushCloudSync();
  assert.equal(a.uploads.at(-1)[2].marks.some(entry=>entry.id===id),false);
  a.type('A thought about the selected words.');await a.w.__app.flushCloudSync();
  assert.equal(a.uploads.at(-1)[2].marks.find(entry=>entry.id===id).quote,quote);
});

test('opening Add note on a highlight preserves the original mark until a note is written',async t=>{
  const highlight={...mark,kind:'highlight',note:''};
  const a=await app(t,{savedMarks:[{...highlight}]});
  a.click('.text-segment[data-inspect-marks]');a.click('#selection-menu [data-edit-note="prior-note"]');
  a.click('[data-action="finish"]');await a.w.__app.flushCloudSync();
  assert.deepEqual({...a.uploads.at(-1)[2].marks[0]},highlight);
  a.click('[data-close-note]');assert.equal(a.w.__app.store().marks[0].kind,'highlight');
});

test('narrow reader opens notes as a dismissible modal and returns focus to Notes',async t=>{
  const a=await app(t,{narrow:true});
  assert.equal(a.doc.querySelector('.reader-aside').classList.contains('reader-aside-hidden'),true);
  a.click('[data-action="toggle-marks"]');
  assert.equal(a.doc.querySelector('.reader-aside').getAttribute('aria-modal'),'true');
  assert.equal(a.doc.querySelector('#reading-paper').inert,true);
  a.click('[data-action="dismiss-reader-pane"]');
  assert.equal(a.doc.querySelector('#reading-paper').inert,false);
  assert.equal(a.doc.activeElement.dataset.action,'toggle-marks');
});

test('theme changes in Settings preserve editor and Escape closes one interaction layer',async t=>{
  const a=await app(t);a.click('.context-note[data-edit-note="prior-note"]');a.type('Kept while changing appearance.');
  a.click('[data-action="reader-settings"]');a.click('#appearance-dark');
  assert.equal(a.doc.documentElement.dataset.theme,'light');assert.equal(a.doc.querySelector('#passage-note-text').value,'Kept while changing appearance.');
  a.doc.querySelector('#reader-settings').close();
  a.doc.querySelector('#passage-note-text').dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(a.doc.querySelector('#passage-note-text'),null);
  assert.equal(a.doc.querySelector('.reader-aside').classList.contains('reader-aside-hidden'),false);
});

test('cloud failure retains local note and queues the same reading; changing accounts hides prior notes',async t=>{
  const a=await app(t);a.failCloud();a.click('.context-note[data-edit-note="prior-note"]');a.type('Saved while offline.');
  await a.w.__app.flushCloudSync();
  assert.equal(JSON.parse(a.w.localStorage.getItem('kornu.web.v1.account.'+user.id)).marks[0].note,'Saved while offline.');
  assert.ok(JSON.parse(a.w.localStorage.getItem('kornu.web.v1.pending.'+user.id)).includes(item.id));
  await a.w.__app.switchAccount(null);
  assert.equal(a.doc.querySelector('.product-reader'),null);
  assert.equal(a.doc.body.textContent.includes('Saved while offline.'),false);
});

function selectFirstWord(a,end=7) {
  const text=a.doc.querySelector('[data-paragraph="0"] .article-paragraph').firstChild;
  const range=a.doc.createRange();range.setStart(text,0);range.setEnd(text,end);
  a.w.getSelection().removeAllRanges();a.w.getSelection().addRange(range);a.w.__app.inspectSelection();
}

test('Define opens beside a single word without creating a mark and Escape returns focus to the passage',async t=>{
  const a=await app(t);const before=JSON.stringify(a.w.__app.store().marks);
  selectFirstWord(a);a.click('[data-define-word="reading"]');await tick();
  assert.equal(a.doc.querySelector('#word-definition').hidden,false);
  assert.equal(a.doc.querySelector('#definition-word').textContent,'reading');
  assert.match(a.doc.querySelector('.definition-body').textContent,/A dictionary meaning/);
  assert.equal(JSON.stringify(a.w.__app.store().marks),before);
  a.doc.activeElement.dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(a.doc.querySelector('#word-definition').hidden,true);
  assert.equal(a.doc.activeElement.classList.contains('article-paragraph'),true);
  selectFirstWord(a,14);assert.equal(a.doc.querySelector('[data-define-word]'),null);
});

test('one-word saved highlights offer Define and dictionary text is rendered safely',async t=>{
  const a=await app(t,{savedMarks:[{...mark,kind:'highlight',note:'',end:7,quote:'clear'}],
    dictionaryLookup:async word=>({word,meanings:[{partOfSpeech:'noun',definition:'<img src=x onerror=alert(1)>',example:'<script>bad()</script>'}]})});
  a.click('.text-segment[data-inspect-marks]');a.click('[data-define-word="clear"]');await tick();
  assert.equal(a.doc.querySelector('.definition-body img'),null);
  assert.equal(a.doc.querySelector('.definition-body script'),null);
  assert.match(a.doc.querySelector('.definition-body').textContent,/<img/);
});

test('closed lookups cannot reopen on a late response; failures offer retry and no-match is explicit',async t=>{
  let resolve;let calls=0;
  const a=await app(t,{dictionaryLookup:async word=>{calls++;if(calls===1)return new Promise(done=>{resolve=done;});if(calls===2)throw new Error('Offline');return {word,meanings:[]};}});
  selectFirstWord(a);a.click('[data-define-word]');a.click('[data-close-definition]');
  resolve({word:'reading',meanings:[]});await tick();assert.equal(a.doc.querySelector('#word-definition').hidden,true);
  selectFirstWord(a);a.click('[data-define-word]');await tick();assert.ok(a.doc.querySelector('[data-retry-definition]'));
  a.click('[data-retry-definition]');await tick();assert.match(a.doc.querySelector('.definition-body').textContent,/No English definition/);
});
