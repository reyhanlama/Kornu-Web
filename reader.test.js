import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {icon} from './public/icons.js';
import {readingOutline,markFitsParagraph,captureReaderPosition,restoreReaderPosition} from './public/reader-model.js';
import {extractArticle} from './article.js';
import {dictionaryWord} from './public/dictionary.js';
import * as library from './public/library.js';
import * as transfer from './public/transfer.js';
import * as command from './public/command.js';

const source = await readFile(new URL('./public/app.js',import.meta.url),'utf8');
const html = await readFile(new URL('./public/index.html',import.meta.url),'utf8');
const body = 'Reading slowly gives an idea space to settle before we decide what we think about it. '.repeat(8);
const imported = extractArticle(`<html><body><article><h1>A real structured article</h1><p>${body}</p><h2>Attention &amp; memory</h2><p>A <strong>clear sentence</strong> worth keeping. ${body}</p><h3>Make room</h3><p>${body}</p></article></body></html>`,'https://example.org/structured');
const item = {...imported,id:'article-1',status:'ready',savedAt:'2026-12-05T00:00:00Z'};
const index = item.paragraphs.findIndex(text => text.startsWith('A clear sentence'));
const mark = {id:'prior-note',readingID:item.id,paragraphIndex:index,start:2,end:16,quote:'clear sentence',kind:'note',note:'Original saved thought.',createdAt:'2026-12-05T00:00:00Z'};
const user = {id:'test-account-a',email:'test@example.org',user_metadata:{full_name:'Test Reader'}};
const tick = () => new Promise(resolve => setTimeout(resolve,20));

async function app(t, {savedMarks=[mark],storage=null,remoteRows=null,narrow=false,stageRestoreHook=async()=>{},snapshotLookup=async(id,entries)=>entries.get(id),assetLookup=async(key,entries)=>entries.get(key),dictionaryLookup=async word=>({word,phonetic:'/test/',meanings:[{partOfSpeech:'noun',definition:'A dictionary meaning.',example:'A useful example.'}]})}={}) {
  const errors=[];
  const dom = new JSDOM(html,{url:'http://localhost/#/reader/article-1',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;
  w.structuredClone=structuredClone;w.Blob=Blob;
  const downloads=[];w.URL.createObjectURL=blob=>{downloads.push(blob);return "blob:test";};w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
  t.after(()=>w.close());
  w.addEventListener('error',event=>{ errors.push(event.error);event.preventDefault(); });
  w.matchMedia=()=>({matches:narrow,addEventListener(){},removeEventListener(){}});
  w.scrollTo=({top=0})=>{w.scrollY=top;};w.scrollBy=({top=0})=>{w.scrollY+=top;};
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
  const snapshots=new Map(),assets=new Map(),books=new Map();
  const remote=structuredClone(remoteRows || [{reading_id:item.id,revision:1,data:{item,marks:savedMarks,progress:0,articleNote:''}}]);
  w.__deps={...library,...transfer,...command,icon,readingOutline,markFitsParagraph,captureReaderPosition,restoreReaderPosition,dictionaryWord,lookupDefinition:dictionaryLookup,
    putSnapshot:async(id,value)=>snapshots.set(id,value),getSnapshot:async id=>snapshotLookup(id,snapshots),
    putAsset:async(key,blob)=>assets.set(key,blob),getAsset:async key=>assetLookup(key,assets),putBook:async(key,blob)=>books.set(key,blob),getBook:async key=>books.get(key),
    stageRestoreFiles:async(entries,prefix)=>{await stageRestoreHook();for(const entry of entries){if(entry.snapshot)snapshots.set(prefix+'snapshot:'+entry.item.id,entry.snapshot);for(const asset of entry.assets)assets.set(prefix+'asset:'+asset.key,asset.blob);if(entry.book)books.set(prefix+'book:'+entry.item.id,entry.book.blob);}},
    discardRestoreFiles:async()=>{},
    getAllSnapshotEntries:async()=>[],getAllAssets:async()=>[],inspectBook:async()=>{},openBook:async()=>{},
    cloud:{configured:true,session:async()=>({user}),onAuthChange:callback=>{authCallback=callback;},
      readings:async()=>structuredClone(remote),
      saveReading:async(...args)=>{if(rejectSave)throw new Error('Offline');uploads.push(args);const [,id,data,expected]=args;const at=remote.findIndex(row=>row.reading_id===id),prior=remote[at];if(prior && (prior.revision || 1)!==expected)return {status:'conflict',revision:prior.revision || 1,data:prior.data};const row={reading_id:id,data,revision:(prior?.revision || 0)+1};if(at<0)remote.push(row);else remote[at]=row;return {status:'saved',revision:row.revision};},uploadAsset:async()=>{},
      downloadAsset:async()=>null,signOut:async()=>{},signIn:async()=>{}}
  };
  const names=Object.keys(w.__deps);
  w.eval('const {'+names.join(',')+'}=window.__deps;\n'+source.replace(/^import .*;\n/gm,'')+`\nwindow.__app={flushCloudSync,switchAccount,render,store:()=>store,rememberPosition,markFitsParagraph,inspectSelection,moveReading,indexLibrary,prepareRestore,confirmRestore,backup,refreshProfile,archiveCurrent,exportNotes,revisions:()=>revisions,pending:()=>dirtyReadings};`);
  await tick();await tick();
  const click=selector=>{const target=w.document.querySelector(selector);assert.ok(target,'Missing control '+selector);target.click();assert.deepEqual(errors,[]);};
  const type=value=>{const field=w.document.querySelector('#passage-note-text');assert.ok(field);field.value=value;field.dispatchEvent(new w.Event('input',{bubbles:true}));assert.deepEqual(errors,[]);};
  assert.deepEqual(errors,[]);
  return {w,doc:w.document,click,type,uploads,errors,snapshots,assets,books,remote,downloads,recoverCloud:()=>{rejectSave=false;},failCloud:()=>{rejectSave=true;},auth:next=>authCallback(next)};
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

test('profile totals include saved samples and archive, exclude Trash and empty drafts',async t=>{
  const archived={...item,id:'archived-reading',archivedAt:'2026-12-05T00:00:00Z'};
  const trashed={...item,id:'trashed-reading',trashedAt:'2026-12-05T00:00:00Z'};
  const local={readings:[{...item,source:'Kornu sample'},archived,trashed],marks:[mark,{...mark,id:'archived-note',readingID:archived.id},{...mark,id:'trashed-note',readingID:trashed.id}],articleNotes:{},progress:{}};
  const a=await app(t,{storage:{['kornu.web.v1.account.'+user.id]:JSON.stringify(local)},remoteRows:[]});
  a.click('[data-add-paragraph="0"]');
  a.click('[data-action="account"]');
  assert.deepEqual([...a.doc.querySelectorAll('.profile-stats strong')].map(el=>el.textContent),['2','2']);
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

test('theme changes in the Aa menu preserve editor and Escape closes one interaction layer',async t=>{
  const a=await app(t);a.click('.context-note[data-edit-note="prior-note"]');a.type('Kept while changing appearance.');
  a.doc.querySelector('.reader-type-menu').open=true;a.click('[data-appearance-choice="light"]');
  assert.equal(a.doc.documentElement.dataset.theme,'light');assert.equal(a.doc.querySelector('#passage-note-text').value,'Kept while changing appearance.');
  assert.equal(a.doc.querySelector('[data-appearance-choice="light"]').getAttribute('aria-pressed'),'true');
  assert.equal(a.doc.querySelector('.reader-type-menu').open,true);
  a.click('[data-type-size="larger"]');
  assert.equal(a.doc.querySelector('.product-reader').dataset.textSize,'larger');
  assert.equal(a.doc.querySelector('[data-type-size="larger"]').getAttribute('aria-pressed'),'true');
  a.doc.querySelector('.reader-type-menu').open=false;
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

async function go(a,hash){a.w.location.hash=hash;await tick();await tick();}
const searchFor=(a,value)=>{const field=a.doc.querySelector('#library-search');field.value=value;field.dispatchEvent(new a.w.Event('input',{bubbles:true}));};

test('archive, trash, undo and restore preserve annotations and keep collection separate from progress',async t=>{
 const a=await app(t);a.w.__app.moveReading(item.id,'archive');
 assert.ok(a.w.__app.store().readings[0].archivedAt);assert.equal(a.w.__app.store().progress[item.id],0);
 await go(a,'#/library');assert.equal(a.doc.querySelector('[data-open="article-1"]'),null);
 a.doc.querySelector('#library-collection').value='archive';a.doc.querySelector('#library-collection').dispatchEvent(new a.w.Event('change',{bubbles:true}));assert.ok(a.doc.querySelector('[data-open="article-1"]'));
 a.w.__app.moveReading(item.id,'trash');assert.ok(a.w.__app.store().readings[0].trashedAt);
 await go(a,'#/marks');assert.equal(a.doc.querySelector('[data-jump="prior-note"]'),null);
 await go(a,'#/reader/article-1');assert.match(a.doc.body.textContent,/This reading is in Trash/);
 a.click('[data-lifecycle="restore"]');assert.ok(a.doc.querySelector('.product-reader'));
 assert.ok(a.w.__app.store().readings[0].archivedAt);assert.equal(a.w.__app.store().marks[0].note,mark.note);
 a.click('[data-action="undo-collection"]');assert.ok(a.w.__app.store().readings[0].trashedAt);
 await a.w.__app.flushCloudSync();assert.ok(a.uploads.at(-1)[2].item.trashedAt);
});

test('library searches an unopened snapshot without fetching images and opens its matching passage',async t=>{
 const saved={...item,snapshotStored:true};delete saved.paragraphs;delete saved.blocks;
 const a=await app(t,{storage:{},remoteRows:[{reading_id:item.id,revision:1,data:{item:saved,snapshot:{id:item.id,paragraphs:item.paragraphs,blocks:item.blocks,images:[]},marks:[mark],progress:0,articleNote:'A broader question.'}}]});
 await go(a,'#/library');searchFor(a,'clear sentence');await tick();
 const result=a.doc.querySelector('[data-search-open="article-1"]');assert.ok(result);assert.match(result.textContent,/clear sentence/);
 result.click();await tick();await tick();assert.ok(a.doc.querySelector('.is-current-passage'));
 await go(a,'#/library');searchFor(a,'broader question');assert.ok(a.doc.querySelector('[data-search-open="article-1"]'));
 a.click('[data-search-open="article-1"]');await tick();await tick();assert.equal(a.doc.querySelector('#article-note-text').value,'A broader question.');
});

test('Library to reader retains navigation and restores the searched row, position and focus',async t=>{
 const a=await app(t);await go(a,'#/library');searchFor(a,'structured');await tick();
 const navigation=a.doc.querySelector('.sidebar-nav').textContent;
 a.w.scrollTo({top:600});a.click('[data-search-open="article-1"]');await tick();await tick();
 assert.equal(a.doc.querySelector('.sidebar-nav').textContent,navigation);
 assert.ok(a.doc.querySelector('.reader-library-link'));
 a.click('.reader-library-link');await tick();await tick();
 assert.equal(a.doc.querySelector('#library-search').value,'structured');
 assert.equal(a.w.scrollY,600);
 assert.equal(a.doc.activeElement.dataset.searchOpen,'article-1');
 await go(a,'#/reader/article-1');await go(a,'#/library');
 assert.equal(a.w.scrollY,600);
});

test('cached article text appears on the first render while images load without interrupting a note',async t=>{
 let finishAsset;const delayedAsset=new Promise(resolve=>{finishAsset=resolve;});
 const saved={...item,snapshotStored:true};delete saved.paragraphs;delete saved.blocks;
 const snapshot={paragraphs:item.paragraphs,blocks:[...item.blocks,{kind:'image',assetKey:'delayed-photo',caption:'Saved photo'}],images:[]};
 const a=await app(t,{remoteRows:[{reading_id:item.id,revision:1,data:{item:saved,snapshot,marks:[mark],progress:0}}],assetLookup:()=>delayedAsset});
 assert.ok(a.doc.querySelector('#reading-paper').textContent.includes('clear sentence'));
 assert.equal(a.doc.querySelector('.reader-loading'),null);
 a.click('[data-edit-note="prior-note"]');a.type('Keep typing while the photo loads.');
 const editor=a.doc.querySelector('#passage-note-text');
 finishAsset(new Blob(['image'],{type:'image/png'}));await tick();await tick();
 assert.equal(a.doc.querySelector('#passage-note-text'),editor);
 assert.equal(editor.value,'Keep typing while the photo loads.');
 assert.equal(a.doc.activeElement,editor);
 a.click('[data-close-note]');await go(a,'#/library');
 const states=[];const observer=new a.w.MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.querySelector?.('#reading-paper'))states.push(node.textContent);});
 observer.observe(a.doc.querySelector('#app'),{childList:true});
 await go(a,'#/reader/article-1');observer.disconnect();
 assert.ok(states.length);assert.match(states[0],/clear sentence/);assert.doesNotMatch(states[0],/Opening saved text|Preparing your copy/);
 assert.ok(a.doc.querySelector('.article-figure img'));
});

test('a slow article opens inside the reader shell and cannot replace a newer destination',async t=>{
 let finishSnapshot;const delayedSnapshot=new Promise(resolve=>{finishSnapshot=resolve;});
 const a=await app(t,{snapshotLookup:(id,entries)=>id.endsWith('cold-reading')?delayedSnapshot:entries.get(id)});
 const cold={...item,id:'cold-reading',title:'Cold reading',snapshotStored:true};delete cold.paragraphs;delete cold.blocks;
 a.w.__app.store().readings.push(cold);await go(a,'#/reader/cold-reading');
 assert.ok(a.doc.querySelector('.sidebar-nav'));assert.ok(a.doc.querySelector('#reading-paper'));
 assert.equal(a.doc.querySelector('.article-body').getAttribute('aria-busy'),'true');
 assert.ok(a.doc.querySelector('.article-end').hidden);
 await go(a,'#/reader/article-1');finishSnapshot({paragraphs:item.paragraphs,blocks:item.blocks,images:[]});await tick();await tick();
 assert.equal(a.w.location.hash,'#/reader/article-1');
 assert.equal(a.doc.querySelector('.article-head h1').textContent,item.title);
 await go(a,'#/reader/cold-reading');assert.equal(a.doc.querySelector('.reader-loading'),null);
});

test('cold text restores the saved reader position after loading and never saves the loading position',async t=>{
 let finishSnapshot;const delayedSnapshot=new Promise(resolve=>{finishSnapshot=resolve;});
 const a=await app(t,{snapshotLookup:(id,entries)=>id.endsWith('cold-reading')?delayedSnapshot:entries.get(id)});
 const cold={...item,id:'cold-reading',snapshotStored:true};delete cold.paragraphs;delete cold.blocks;
 a.w.__app.store().readings.push(cold);
 const key='kornu.reader-position.v1.'+user.id+'.cold-reading';a.w.sessionStorage.setItem(key,JSON.stringify({scrollTop:420}));
 await go(a,'#/reader/cold-reading');a.w.__app.rememberPosition();
 assert.equal(JSON.parse(a.w.sessionStorage.getItem(key)).scrollTop,420);
 finishSnapshot({paragraphs:item.paragraphs,blocks:item.blocks,images:[]});await tick();await tick();
 assert.equal(a.doc.querySelector('#reading-paper').scrollTop,420);
});

test('a cold Notebook jump is kept until its saved passage exists',async t=>{
 let finishSnapshot;const delayedSnapshot=new Promise(resolve=>{finishSnapshot=resolve;});
 const a=await app(t,{snapshotLookup:(id,entries)=>id.endsWith('cold-reading')?delayedSnapshot:entries.get(id)});
 const cold={...item,id:'cold-reading',snapshotStored:true};delete cold.paragraphs;delete cold.blocks;
 a.w.__app.store().readings.push(cold);a.w.__app.store().marks.push({...mark,id:'cold-note',readingID:cold.id});
 a.w.sessionStorage.setItem('kornu.jump','cold-note');await go(a,'#/reader/cold-reading');
 assert.equal(a.w.sessionStorage.getItem('kornu.jump'),'cold-note');
 finishSnapshot({paragraphs:item.paragraphs,blocks:item.blocks,images:[]});await tick();await tick();
 assert.equal(a.w.sessionStorage.getItem('kornu.jump'),null);
 assert.ok(a.doc.querySelector('[data-mark-ids~="cold-note"].is-current-passage'));
});

test('late saved text cannot reopen a reader after changing accounts',async t=>{
 let finishSnapshot;const delayedSnapshot=new Promise(resolve=>{finishSnapshot=resolve;});
 const a=await app(t,{snapshotLookup:(id,entries)=>id.endsWith('cold-reading')?delayedSnapshot:entries.get(id)});
 const cold={...item,id:'cold-reading',snapshotStored:true};delete cold.paragraphs;delete cold.blocks;
 a.w.__app.store().readings.push(cold);await go(a,'#/reader/cold-reading');
 await a.w.__app.switchAccount(null);finishSnapshot({paragraphs:item.paragraphs,blocks:item.blocks,images:[]});await tick();await tick();
 assert.equal(a.doc.querySelector('#reading-paper'),null);
 assert.equal(a.w.__app.store().readings.some(reading=>reading.id==='cold-reading'),false);
 assert.deepEqual(a.errors,[]);
});

test('sync conflict keeps both versions and puts the open reader on its recovered local copy',async t=>{
 const a=await app(t);a.click('[data-edit-note="prior-note"]');a.type('Local device thought.');
 a.remote[0]={reading_id:item.id,revision:2,data:{item,marks:[{...mark,note:'Other device thought.'}],progress:0,articleNote:''}};
 await a.w.__app.flushCloudSync();
 const recovered=a.w.__app.store().readings.find(entry=>entry.recoveredFrom?.readingID===item.id);
 assert.ok(recovered);assert.equal(a.w.__app.store().marks.find(entry=>entry.readingID===recovered.id).note,'Local device thought.');
 assert.equal(a.w.__app.store().marks.find(entry=>entry.readingID===item.id).note,'Other device thought.');
 assert.equal(a.w.location.hash,'#/reader/'+recovered.id);
 await a.w.__app.flushCloudSync();
 assert.equal(a.remote.find(row=>row.reading_id===item.id).data.marks[0].note,'Other device thought.');
 assert.equal(a.remote.find(row=>row.reading_id===recovered.id).data.marks[0].note,'Local device thought.');
});

test('legacy pending edits without a revision are recovered rather than overwritten during migration',async t=>{
 const local={readings:[item],marks:[{...mark,note:'Legacy offline thought.'}],articleNotes:{},progress:{}};
 const storage={['kornu.web.v1.account.'+user.id]:JSON.stringify(local),['kornu.web.v1.pending.'+user.id]:JSON.stringify([item.id])};
 const a=await app(t,{storage});await a.w.__app.flushCloudSync();
 assert.ok(a.w.__app.store().marks.some(entry=>entry.note==='Legacy offline thought.'));
 assert.ok(a.w.__app.store().marks.some(entry=>entry.note===mark.note));
 assert.ok(a.w.__app.store().readings.some(entry=>entry.recoveredFrom));
});

test('retry sync recovers queued edits after reconnect and records revision and outbox atomically',async t=>{
 const a=await app(t);a.failCloud();a.click('[data-edit-note="prior-note"]');a.type('Saved during interruption.');await a.w.__app.flushCloudSync();
 const stored=JSON.parse(a.w.localStorage.getItem('kornu.web.v1.account.'+user.id));
 assert.ok(stored._sync.pending.includes(item.id));assert.match(a.doc.body.textContent,/sync paused/);
 a.recoverCloud();a.click('[data-action="retry-sync"]');await tick();await tick();
 const saved=JSON.parse(a.w.localStorage.getItem('kornu.web.v1.account.'+user.id));
 assert.equal(saved._sync.pending.length,0);assert.equal(saved._sync.revisions[item.id],2);
 assert.equal(a.remote[0].data.marks[0].note,'Saved during interruption.');
});

test('background profile refresh preserves an active editor and pending local text',async t=>{
 const a=await app(t);a.click('[data-edit-note="prior-note"]');
 const field=a.doc.querySelector('#passage-note-text');
 a.remote[0]={reading_id:item.id,revision:2,data:{item,marks:[{...mark,note:'Remote change.'}],progress:22,articleNote:''}};
 await a.w.__app.refreshProfile();
 assert.equal(a.doc.querySelector('#passage-note-text'),field);assert.equal(field.value,mark.note);
 a.type('Kept locally.');await a.w.__app.refreshProfile();
 assert.ok(a.w.__app.store().marks.some(mark=>mark.note==='Kept locally.'));
});

test('backup restoration previews changed versions and restores twice without repeated duplicates',async t=>{
 const a=await app(t);const incoming=await a.w.__app.archiveCurrent();incoming.marks[0].note='A restored thought.';
 await a.w.__app.prepareRestore(new File([JSON.stringify(incoming)],'backup.json',{type:'application/json'}));
 assert.match(a.doc.querySelector('.modal').textContent,/Changed versions kept separately/);
 assert.equal(a.w.__app.store().readings.length,1);
 await a.w.__app.confirmRestore();
 assert.equal(a.w.__app.store().readings.length,2);assert.ok(a.w.__app.store().marks.some(mark=>mark.note==='A restored thought.'));
 assert.ok(a.w.__app.store().marks.some(entry=>entry.note===mark.note));
 await a.w.__app.prepareRestore(new File([JSON.stringify(incoming)],'backup.json'));
 assert.equal(a.doc.querySelector('[data-action="confirm-restore"]').disabled,true);
 assert.equal(a.w.__app.store().readings.length,2);
});

test('restore refuses metadata quota failure and leaves the original library intact',async t=>{
 const a=await app(t);const incoming=await a.w.__app.archiveCurrent();incoming.marks[0].note='Backup change.';
 await a.w.__app.prepareRestore(new File([JSON.stringify(incoming)],'backup.json'));
 const original=a.w.Storage.prototype.setItem;
 a.w.Storage.prototype.setItem=function(){throw new Error('Storage quota exceeded.');};
 await a.w.__app.confirmRestore();a.w.Storage.prototype.setItem=original;
 assert.equal(a.w.__app.store().readings.length,1);assert.equal(a.w.__app.store().marks[0].note,mark.note);
 assert.match(a.doc.body.textContent,/Restore stopped safely/);
});

test('restore stops if the library changes after preview and never overwrites the new edit',async t=>{
 const a=await app(t);const incoming=await a.w.__app.archiveCurrent();incoming.marks[0].note='Backup change.';
 await a.w.__app.prepareRestore(new File([JSON.stringify(incoming)],'backup.json'));
 a.w.__app.moveReading(item.id,'archive'); // closes the preview and invalidates its operation
 await a.w.__app.confirmRestore();
 assert.equal(a.w.__app.store().readings.length,1);assert.ok(a.w.__app.store().readings[0].archivedAt);
});

test('account change during backup validation cannot put prior account data in the next profile',async t=>{
 const a=await app(t);const incoming=await a.w.__app.archiveCurrent();incoming.marks[0].note='Private backup thought.';
 let release,started;
 const fileStarted=new Promise(resolve=>{started=resolve;});
 const pending=a.w.__app.prepareRestore({size:100,text:()=>{started();return new Promise(resolve=>{release=resolve;});}});
 await fileStarted;
 a.w.__app.switchAccount({id:'other-account',email:'other@example.org'});
 release(JSON.stringify(incoming));await pending;await tick();
 assert.equal(a.doc.body.textContent.includes('Private backup thought.'),false);
 assert.equal(a.w.__app.store().marks.some(mark=>mark.note==='Private backup thought.'),false);
});

test('note export downloads readable Markdown with sources and excludes trashed readings',async t=>{
 const a=await app(t);a.w.__app.exportNotes(item.id);
 assert.equal(a.downloads.length,1);assert.match(await a.downloads[0].text(),/Original saved thought/);assert.match(await a.downloads[0].text(),/https:\/\/example.org\/structured/);
 a.w.__app.moveReading(item.id,'trash');a.w.__app.exportNotes(item.id);assert.equal(a.downloads.length,1);
});

test('cancelling during staged restore prevents its metadata commit',async t=>{
 let releaseStage,started;
 const stageStarted=new Promise(resolve=>{started=resolve;});
 const a=await app(t,{stageRestoreHook:()=>{started();return new Promise(resolve=>{releaseStage=resolve;});}});
 const incoming=await a.w.__app.archiveCurrent();incoming.marks[0].note='A backup thought.';
 await a.w.__app.prepareRestore(new File([JSON.stringify(incoming)],'backup.json'));
 const operation=a.w.__app.confirmRestore();await stageStarted;
 a.click('[data-action="close-modal"]');releaseStage();await operation;
 assert.equal(a.w.__app.store().readings.length,1);assert.equal(a.w.__app.store().marks[0].note,mark.note);
 assert.equal(a.doc.querySelector('.modal'),null);
});

test('missing saved text offers retry without discarding its snapshot identity or annotations',async t=>{
 const saved={...item,snapshotStored:true};delete saved.paragraphs;delete saved.blocks;
 const a=await app(t,{storage:{},remoteRows:[{reading_id:item.id,revision:1,data:{item:saved,marks:[mark],progress:0,articleNote:''}}]});
 await tick();assert.ok(a.doc.querySelector('[data-action="retry-reading"]'));
 assert.equal(a.w.__app.store().readings[0].snapshotStored,true);assert.equal(a.w.__app.store().marks[0].note,mark.note);
 a.remote[0].data.snapshot={id:item.id,paragraphs:item.paragraphs,blocks:item.blocks,images:[]};
 a.click('[data-action="retry-reading"]');await tick();await tick();
 assert.ok(a.doc.querySelector('.product-reader'));assert.ok(a.doc.querySelector('[data-edit-note="prior-note"]'));
});
