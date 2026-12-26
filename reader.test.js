import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {icon} from './public/icons.js';
import {readingOutline,markFitsParagraph,markStyle,wholeParagraphNote,sentencesOf,textChunks} from './public/reader-model.js';
import {extractArticle} from './article.js';
import {dictionaryWord} from './public/dictionary.js';
import * as library from './public/library.js';
import * as transfer from './public/transfer.js';
import {createStudio} from './public/studio.js';
import {mergeInk,inkOn} from './public/ink.js';
import {mergeReading,same} from './public/merge.js';
import {landingView,bindLanding,inviteLink,inviteMailto} from './public/landing.js';

const source = await readFile(new URL('./public/app.js',import.meta.url),'utf8');
const html = await readFile(new URL('./public/index.html',import.meta.url),'utf8');
const body = 'Reading slowly gives an idea space to settle before we decide what we think about it. '.repeat(8);
const imported = extractArticle(`<html><body><article><h1>A real structured article</h1><p>${body}</p><h2>Attention &amp; memory</h2><p>A <strong>clear sentence</strong> worth keeping. ${body}</p><h3>Make room</h3><p>${body}</p></article></body></html>`,'https://example.org/structured');
const item = {...imported,id:'article-1',status:'ready',savedAt:'2026-12-05T00:00:00Z'};
const index = item.paragraphs.findIndex(text => text.startsWith('A clear sentence'));
const mark = {id:'prior-note',readingID:item.id,paragraphIndex:index,start:2,end:16,quote:'clear sentence',kind:'note',note:'Original saved thought.',createdAt:'2026-12-05T00:00:00Z'};
const user = {id:'test-account-a',email:'test@example.org',user_metadata:{full_name:'Test Reader'}};
const tick = () => new Promise(resolve => setTimeout(resolve,20));

async function app(t, {hash='#/reader/article-1',savedMarks=[mark],storage=null,remoteRows=null,inkRows=[],stageRestoreHook=async()=>{},snapshotLookup=async(id,entries)=>entries.get(id),assetLookup=async(key,entries)=>entries.get(key),dictionaryLookup=async word=>({word,phonetic:'/test/',meanings:[{partOfSpeech:'noun',definition:'A dictionary meaning.',example:'A useful example.'}]})}={}) {
  const errors=[];
  const dom = new JSDOM(html,{url:'http://localhost/'+hash,runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;
  w.structuredClone=structuredClone;w.Blob=Blob;
  let inkWatch=null;const downloads=[];w.URL.createObjectURL=blob=>{downloads.push(blob);return "blob:test";};w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
  t.after(()=>w.close());
  w.addEventListener('error',event=>{ errors.push(event.error);event.preventDefault(); });
  w.matchMedia=query=>({matches:query.includes('reduced-motion'),addEventListener(){},removeEventListener(){}});
  w.scrollTo=({top=0})=>{w.scrollY=top;};w.scrollBy=({top=0})=>{w.scrollY+=top;};
  w.HTMLElement.prototype.scrollIntoView=function(){};
  w.HTMLElement.prototype.scrollTo=function({top=0}){this.scrollTop=top;};
  w.HTMLElement.prototype.scrollBy=function({top=0}){this.scrollTop+=top;};
  w.HTMLElement.prototype.getClientRects=function(){return [this.getBoundingClientRect()];};
  w.Range.prototype.getBoundingClientRect=()=>({top:0,bottom:20,left:0,right:100,width:100,height:20});
  w.Range.prototype.getClientRects=function(){return [this.getBoundingClientRect()];};
  Object.defineProperty(w.document.documentElement,'clientWidth',{value:1440});Object.defineProperty(w.document.documentElement,'clientHeight',{value:900});
  if(storage)for(const [key,value] of Object.entries(storage))w.localStorage.setItem(key,value);
  else w.localStorage.setItem('kornu.web.v1.account.'+user.id,JSON.stringify({readings:[item],marks:savedMarks,articleNotes:{},progress:{}}));
  const uploads=[];let rejectSave=false;let authCallback;
  const snapshots=new Map(),assets=new Map(),books=new Map();
  const remote=structuredClone(remoteRows || [{reading_id:item.id,revision:1,data:{item,marks:savedMarks,progress:0,articleNote:''}}]);
  w.__deps={...library,...transfer,createStudio,mergeInk,inkOn,mergeReading,same,landingView,bindLanding,icon,dictionaryWord,lookupDefinition:dictionaryLookup,
    putSnapshot:async(id,value)=>snapshots.set(id,value),getSnapshot:async id=>snapshotLookup(id,snapshots),
    putAsset:async(key,blob)=>assets.set(key,blob),getAsset:async key=>assetLookup(key,assets),putBook:async(key,blob)=>books.set(key,blob),getBook:async key=>books.get(key),
    stageRestoreFiles:async(entries,prefix)=>{await stageRestoreHook();for(const entry of entries){if(entry.snapshot)snapshots.set(prefix+'snapshot:'+entry.item.id,entry.snapshot);for(const asset of entry.assets)assets.set(prefix+'asset:'+asset.key,asset.blob);if(entry.book)books.set(prefix+'book:'+entry.item.id,entry.book.blob);}},
    discardRestoreFiles:async()=>{},
    cloud:{configured:true,session:async()=>({user}),onAuthChange:callback=>{authCallback=callback;},
      readings:async ids=>structuredClone(ids ? remote.filter(row=>ids.includes(row.reading_id)) : remote),revisions:async()=>remote.map(({reading_id,revision})=>({reading_id,revision})),
      ink:async(since,ids)=>{if(inkRows instanceof Error)throw inkRows;return structuredClone(inkRows).filter(row=>!ids || ids.includes(row.id));},watchInk:(id,change,state)=>{inkWatch={id,change,state,on:true};return()=>{inkWatch.on=false;};},
      saveReading:async(...args)=>{if(rejectSave)throw new Error('Offline');uploads.push(args);const [,id,data,expected]=args;const at=remote.findIndex(row=>row.reading_id===id),prior=remote[at];if(prior && (prior.revision || 1)!==expected)return {status:'conflict',revision:prior.revision || 1,data:prior.data};const row={reading_id:id,data,revision:(prior?.revision || 0)+1};if(at<0)remote.push(row);else remote[at]=row;return {status:'saved',revision:row.revision};},uploadAsset:async()=>{},
      downloadAsset:async()=>null,signOut:async()=>{},signIn:async()=>{}}
  };
  const names=Object.keys(w.__deps);
  w.eval('const {'+names.join(',')+'}=window.__deps;\n'+source.replace(/^import .*;\n/gm,'')+`\nwindow.__app={flushCloudSync,switchAccount,render,store:()=>store,studio:()=>studio,moveReading,indexLibrary,prepareRestore,confirmRestore,backup,checkRemote,refreshProfile,archiveCurrent,exportNotes,revisions:()=>revisions,pending:()=>dirtyReadings};`);
  await tick();await tick();
  const click=selector=>{const target=w.document.querySelector(selector);assert.ok(target,'Missing control '+selector);target.click();assert.deepEqual(errors,[]);};
  const field=()=>w.document.querySelector('#notes textarea');
  const type=value=>{assert.ok(field(),'No note is open');field().value=value;field().dispatchEvent(new w.Event('input',{bubbles:true}));assert.deepEqual(errors,[]);};
  const key=(key,options={},target=w.document.activeElement)=>{target.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options}));assert.deepEqual(errors,[]);};
  const select=async(p,start,end)=>{const el=w.document.querySelector(`#art [data-p="${p}"]`),range=w.document.createRange(),node=el.firstChild;range.setStart(node,start);range.setEnd(node,end);w.getSelection().removeAllRanges();w.getSelection().addRange(range);el.dispatchEvent(new w.MouseEvent('mouseup',{bubbles:true}));await tick();};
  assert.deepEqual(errors,[]);
  return {w,doc:w.document,click,type,key,select,field,uploads,errors,snapshots,assets,books,remote,downloads,recoverCloud:()=>{rejectSave=false;},failCloud:()=>{rejectSave=true;},auth:next=>authCallback(next),inkWatch:()=>inkWatch};
}

test('outline uses real imported heading indices without mutating paragraph anchors',()=>{
  const original=JSON.stringify(item);
  assert.deepEqual(readingOutline(item).map(section=>section.label),['Attention & memory','Make room']);
  assert.deepEqual(readingOutline({paragraphs:['Unstructured article']}),[]);
  assert.equal(markFitsParagraph(mark,item.paragraphs),true);
  assert.equal(markFitsParagraph({...mark,quote:'different'},item.paragraphs),false);
  assert.equal(JSON.stringify(item),original);
});

const marksIn=a=>structuredClone(a.w.__app.store().marks);
const cloudMarks=a=>a.uploads.at(-1)[2].marks;

test('the reader shows imported formatting, saved marks and their notes',async t=>{
  const a=await app(t);
  assert.equal(a.doc.documentElement.dataset.theme,'light');
  assert.equal(a.doc.querySelector('#art h1').textContent,item.title);
  assert.equal(a.doc.querySelector('#art h2').textContent,'Attention & memory');
  assert.equal(a.doc.querySelector('#art strong').textContent,'clear sentence');
  assert.ok(a.doc.querySelector('#over [data-mark="prior-note"]'),'an uncoloured note is underlined in ink');
  assert.equal(a.doc.querySelector('#nprior-note').textContent,mark.note);
  a.click('#nprior-note');assert.equal(a.field().value,mark.note);
});

test('a direct reading link survives loading a profile with no local cache',async t=>{
  const a=await app(t,{storage:{}});
  assert.ok(a.doc.body.classList.contains('reading'));
  assert.equal(a.w.location.hash,'#/reader/article-1');
  assert.equal(a.doc.querySelector('#art h1').textContent,item.title);
});

test('marks saved by the current app keep their look, place and stored shape',async t=>{
  const whole=item.paragraphs[0];
  const saved=[
    {...mark,id:'old-highlight',kind:'highlight',note:''},
    {...mark,id:'old-underline',kind:'underline',note:'',start:2,end:7,quote:'clear'},
    {...mark,id:'old-memo',paragraphIndex:0,start:0,end:whole.length,quote:whole,note:'About all of it.'},
    {...mark,id:'moved',quote:'words that are gone',note:''}];
  const a=await app(t,{savedMarks:saved});
  assert.ok(a.doc.querySelector('#under [data-mark="old-highlight"]'));assert.ok(a.doc.querySelector('#over [data-mark="old-underline"]'));
  assert.equal(a.doc.querySelector('[data-mark="old-memo"]'),null);assert.equal(a.doc.querySelector('#nold-memo').textContent,'About all of it.');
  assert.match(a.doc.querySelector('#nmoved').textContent,/words that are gone/);
  a.key('Escape',{},a.doc.body);await go(a,'#/marks');
  for(const {id} of saved)assert.ok(a.doc.querySelector(`#wall [data-jump="${id}"]`),id);
  assert.deepEqual(marksIn(a),saved,'looking at marks never rewrites them');assert.equal(a.uploads.length,0);
});

test('editing a saved note persists original ID and anchor through cloud serialization and reload',async t=>{
  const a=await app(t);a.click('#nprior-note');a.type('An edited thought.');a.key('Enter');
  await a.w.__app.flushCloudSync();
  const payload=a.uploads.at(-1)[2];assert.equal(payload.marks[0].note,'An edited thought.');
  assert.deepEqual({...payload.marks[0],note:mark.note},mark);
  const storage=Object.fromEntries(Object.entries(a.w.localStorage));
  const b=await app(t,{storage,remoteRows:[{reading_id:item.id,data:payload}]});
  b.click('#nprior-note');assert.equal(b.field().value,'An edited thought.');
});

test('typing on a sentence highlights it and keeps the note; an untouched draft is never stored',async t=>{
  const a=await app(t);await a.select(0,0,7);a.key('Enter',{},a.doc.body);
  assert.equal(marksIn(a).length,1);assert.ok(a.field());
  a.key('Enter');assert.equal(marksIn(a).length,1);assert.equal(a.field(),null);
  await a.select(0,0,7);a.key('S',{},a.doc.body);
  assert.equal(a.field().value,'S');a.type('Slow is the point.');a.key('Enter');
  const made=marksIn(a).find(entry=>entry.id!==mark.id);
  assert.deepEqual([made.kind,made.color,made.quote,made.note],['note','y','Reading','Slow is the point.']);
  assert.equal(markFitsParagraph(made,item.paragraphs),true);
  await a.w.__app.flushCloudSync();assert.deepEqual(cloudMarks(a).find(entry=>entry.id===made.id),made);
});

test('number keys mark the selection, recolour it, and every change can be undone',async t=>{
  const a=await app(t,{savedMarks:[]});
  await a.select(0,0,7);a.key('3',{},a.doc.body);
  assert.deepEqual([marksIn(a)[0].kind,marksIn(a)[0].color],['highlight','g']);
  await a.select(0,8,14);a.key('4',{},a.doc.body);assert.equal(marksIn(a)[1].kind,'underline');
  a.key('z',{metaKey:true},a.doc.body);assert.equal(marksIn(a).length,1);
  a.key('z',{metaKey:true},a.doc.body);assert.equal(marksIn(a).length,0);
});

test('adding a note to a highlight and clearing it again restores the original mark',async t=>{
  const highlight={...mark,start:0,end:31,quote:item.paragraphs[index].slice(0,31),kind:'highlight',note:''};
  const a=await app(t,{savedMarks:[{...highlight}]});
  a.key('ArrowDown',{},a.doc.body);for(let i=0;i<200&&!/Marked/.test(a.doc.querySelector('#live').textContent);i++)a.key('ArrowUp',{},a.doc.body);
  a.key('Enter',{},a.doc.body);a.type('A thought.');assert.deepEqual([marksIn(a)[0].kind,marksIn(a)[0].color],['note','y']);
  a.type('');assert.deepEqual(marksIn(a).find(entry=>entry.id===mark.id),highlight);
  a.key('Enter');await a.w.__app.flushCloudSync();assert.deepEqual(cloudMarks(a).find(entry=>entry.id===mark.id),highlight);
});

test('Escape while writing puts back exactly what was there, and closes one layer at a time',async t=>{
  const a=await app(t);a.click('#nprior-note');a.type('Changed my mind.');a.key('Escape');
  assert.deepEqual(marksIn(a),[mark]);assert.equal(a.field(),null);assert.ok(a.doc.body.classList.contains('reading'));
  a.key('ArrowDown',{},a.doc.body);a.key('Escape',{},a.doc.body);assert.ok(a.doc.body.classList.contains('reading'));
  a.key('Escape',{},a.doc.body);assert.equal(a.doc.body.classList.contains('reading'),false);
});

test('a note about the whole reading is edited beside the title and can be undone',async t=>{
  const a=await app(t);a.click('#barR [data-a="more"]');a.click('#moreS [data-a="note"]');a.type('Why I kept it.');a.key('Enter');
  assert.equal(a.w.__app.store().articleNotes[item.id],'Why I kept it.');
  await a.w.__app.flushCloudSync();assert.equal(a.uploads.at(-1)[2].articleNote,'Why I kept it.');
  a.key('z',{metaKey:true},a.doc.body);assert.equal(a.w.__app.store().articleNotes[item.id],'');
});

test('profile totals include saved samples and archive, exclude Trash',async t=>{
  const archived={...item,id:'archived-reading',archivedAt:'2026-12-05T00:00:00Z'};
  const trashed={...item,id:'trashed-reading',trashedAt:'2026-12-05T00:00:00Z'};
  const local={readings:[{...item,source:'Kornu sample'},archived,trashed],marks:[mark,{...mark,id:'archived-note',readingID:archived.id},{...mark,id:'trashed-note',readingID:trashed.id}],articleNotes:{},progress:{}};
  const a=await app(t,{storage:{['kornu.web.v1.account.'+user.id]:JSON.stringify(local)},remoteRows:[]});
  a.click('#acct');a.click('[data-action="account"]');
  assert.deepEqual([...a.doc.querySelectorAll('.profile-stats strong')].map(el=>el.textContent),['2','2']);
});

test('theme and text size change without disturbing the page, and are remembered',async t=>{
  const a=await app(t);a.click('#aaB');a.click('#aa [data-k="dark"]');
  assert.equal(a.doc.documentElement.dataset.theme,'dark');assert.equal(a.w.localStorage.getItem('kornu.appearance.v1'),'dark');
  const size=a.doc.querySelector('#fsz');size.value='24';size.dispatchEvent(new a.w.Event('input',{bubbles:true}));
  assert.equal(a.doc.querySelector('#art').style.getPropertyValue('--fs'),'24px');assert.equal(a.w.localStorage.getItem('kornu.text-size.v1'),'24');
});

test('sans serif is a choice on this device: the page changes letters, nothing saved to the account does',async t=>{
  const a=await app(t,{inkRows:[inkRow('bb',{anchor:{...inkRow('x').anchor,place:'text'}})]}),art=a.doc.querySelector('#art'),saved=JSON.stringify(a.w.__app.store());
  assert.equal(art.dataset.face,'serif');
  a.click('#aaB');a.click('#aa [data-face="sans"]');
  assert.equal(art.dataset.face,'sans');assert.equal(a.w.localStorage.getItem('kornu.face.v1'),'"sans"');
  assert.equal(a.doc.activeElement.dataset.face,'sans');assert.equal(a.doc.activeElement.getAttribute('aria-pressed'),'true');
  assert.equal(a.doc.querySelectorAll('#over .ink path').length,1);assert.ok(a.doc.querySelector('#nprior-note'));assert.equal(a.doc.querySelectorAll('article').length,1);
  a.click('#aa [data-face="serif"]');assert.equal(art.dataset.face,'serif');
  assert.equal(JSON.stringify(a.w.__app.store()),saved);assert.equal(a.uploads.length,0);
});

test('cloud failure retains local note and queues the same reading; changing accounts hides prior notes',async t=>{
  const a=await app(t);a.failCloud();a.click('#nprior-note');a.type('Saved while offline.');
  await a.w.__app.flushCloudSync();
  assert.equal(JSON.parse(a.w.localStorage.getItem('kornu.web.v1.account.'+user.id)).marks[0].note,'Saved while offline.');
  assert.ok(JSON.parse(a.w.localStorage.getItem('kornu.web.v1.pending.'+user.id)).includes(item.id));
  await a.w.__app.switchAccount(null);
  assert.equal(a.doc.querySelector('#page'),null);
  assert.equal(a.doc.body.textContent.includes('Saved while offline.'),false);
});

test('Define opens beside a single word without creating a mark and Escape returns focus to the passage',async t=>{
  const a=await app(t);const before=JSON.stringify(marksIn(a));
  await a.select(0,0,7);a.click('[data-m="define"]');await tick();
  assert.equal(a.doc.querySelector('#word-definition').hidden,false);
  assert.equal(a.doc.querySelector('#definition-word').textContent,'reading');
  assert.match(a.doc.querySelector('.definition-body').textContent,/A dictionary meaning/);
  assert.equal(JSON.stringify(marksIn(a)),before);
  a.key('Escape');
  assert.equal(a.doc.querySelector('#word-definition').hidden,true);assert.ok(a.doc.body.classList.contains('reading'));
  assert.equal(a.doc.activeElement.dataset.p,'0');
  await a.select(0,0,14);assert.ok(a.doc.querySelector('#pop'));assert.equal(a.doc.querySelector('[data-m="define"]'),null);
});

test('dictionary text is rendered safely',async t=>{
  const a=await app(t,{dictionaryLookup:async word=>({word,meanings:[{partOfSpeech:'noun',definition:'<img src=x onerror=alert(1)>',example:'<script>bad()</script>'}]})});
  await a.select(0,0,7);a.click('[data-m="define"]');await tick();
  assert.equal(a.doc.querySelector('.definition-body img'),null);
  assert.equal(a.doc.querySelector('.definition-body script'),null);
  assert.match(a.doc.querySelector('.definition-body').textContent,/<img/);
});

test('closed lookups cannot reopen on a late response; failures offer retry and no-match is explicit',async t=>{
  let resolve;let calls=0;
  const a=await app(t,{dictionaryLookup:async word=>{calls++;if(calls===1)return new Promise(done=>{resolve=done;});if(calls===2)throw new Error('Offline');return {word,meanings:[]};}});
  await a.select(0,0,7);a.click('[data-m="define"]');a.click('[data-close-definition]');
  resolve({word:'reading',meanings:[]});await tick();assert.equal(a.doc.querySelector('#word-definition').hidden,true);
  await a.select(0,0,7);a.click('[data-m="define"]');await tick();assert.ok(a.doc.querySelector('[data-retry-definition]'));
  a.click('[data-retry-definition]');await tick();assert.match(a.doc.querySelector('.definition-body').textContent,/No English definition/);
});

async function go(a,hash){a.w.location.hash=hash;await tick();await tick();}
const find=async(a,value)=>{a.key('k',{metaKey:true},a.doc.body);const field=a.doc.querySelector('#cq');field.value=value;field.dispatchEvent(new a.w.Event('input',{bubbles:true}));await tick();};
const coldReading=()=>{const cold={...item,id:'cold-reading',title:'Cold reading',snapshotStored:true};delete cold.paragraphs;delete cold.blocks;return cold;};
const slow=()=>{let finish;const delayed=new Promise(resolve=>{finish=()=>resolve({paragraphs:item.paragraphs,blocks:item.blocks,images:[]});});return {finish,snapshotLookup:(id,entries)=>id.endsWith('cold-reading')?delayed:entries.get(id)};};

test('archive, trash, undo and restore preserve annotations and keep collection separate from progress',async t=>{
 const a=await app(t);a.w.__app.moveReading(item.id,'archive');
 assert.ok(a.w.__app.store().readings[0].archivedAt);assert.equal(a.w.__app.store().progress[item.id],0);
 await go(a,'#/now');assert.equal(a.doc.querySelector('#rows [data-open="article-1"]'),null);
 await go(a,'#/archive');assert.ok(a.doc.querySelector('#rows [data-open="article-1"]'));
 a.w.__app.moveReading(item.id,'trash');assert.ok(a.w.__app.store().readings[0].trashedAt);
 await go(a,'#/marks');assert.equal(a.doc.querySelector('[data-jump="prior-note"]'),null);
 await go(a,'#/reader/article-1');assert.equal(a.w.location.hash,'#/trash');assert.equal(a.doc.body.classList.contains('reading'),false);
 a.click('#barL [data-a="restore"]');assert.equal(a.w.__app.store().readings[0].trashedAt,null);
 assert.ok(a.w.__app.store().readings[0].archivedAt);assert.equal(marksIn(a)[0].note,mark.note);
 a.click('[data-action="toast-action"]');assert.ok(a.w.__app.store().readings[0].trashedAt);
 await a.w.__app.flushCloudSync();assert.ok(a.uploads.at(-1)[2].item.trashedAt);
});

test('new readings wait in the Inbox until kept, opened or marked',async t=>{
 const a=await app(t,{hash:'',savedMarks:[]});assert.equal(a.w.location.hash,'#/inbox');
 a.key('m',{},a.doc.body);assert.ok(a.w.__app.store().readings[0].keptAt);assert.equal(a.doc.querySelector('#rows .row'),null);
 await go(a,'#/now');assert.ok(a.doc.querySelector('#rows [data-open="article-1"]'));
 await a.w.__app.flushCloudSync();assert.ok(a.uploads.at(-1)[2].item.keptAt);
});

test('find reaches words, notes and passages in readings that were never opened',async t=>{
 const saved={...item,snapshotStored:true};delete saved.paragraphs;delete saved.blocks;
 const a=await app(t,{hash:'#/library',storage:{},remoteRows:[{reading_id:item.id,revision:1,data:{item:saved,snapshot:{id:item.id,paragraphs:item.paragraphs,blocks:item.blocks,images:[]},marks:[mark],progress:0,articleNote:'A broader question.'}}]});
 await find(a,'clear sentence');assert.match(a.doc.querySelector('#cl').textContent,/Passages/);
 a.key('Enter',{},a.doc.querySelector('#cq'));await tick();
 assert.equal(a.w.location.hash,'#/reader/article-1');assert.ok(a.doc.body.classList.contains('reading'));
 a.key('Escape',{},a.doc.body);a.key('Escape',{},a.doc.body);
 await find(a,'broader question');assert.match(a.doc.querySelector('#cl').textContent,/Your notes/);
 a.key('Escape',{},a.doc.querySelector('#cq'));await find(a,'memory structured WORTH');assert.match(a.doc.querySelector('#cl').textContent,/mention all of these/);
});

test('opening a reading and going back keeps your place in the list, and the address follows',async t=>{
 const a=await app(t,{hash:'#/library'});assert.equal(a.w.location.hash,'#/library');
 a.key('Enter',{},a.doc.body);assert.equal(a.w.location.hash,'#/reader/article-1');
 a.w.history.back();await tick();await tick();
 assert.equal(a.w.location.hash,'#/library');assert.equal(a.doc.body.classList.contains('reading'),false);
 assert.equal(a.doc.querySelector('#rows .row.on').dataset.open,'article-1');
});

test('text appears before saved images, and an arriving image does not interrupt a note',async t=>{
 let finishAsset;const delayedAsset=new Promise(resolve=>{finishAsset=resolve;});
 const saved={...item,snapshotStored:true};delete saved.paragraphs;delete saved.blocks;
 const snapshot={paragraphs:item.paragraphs,blocks:[...item.blocks,{kind:'image',assetKey:'delayed-photo',caption:'Saved photo'}],images:[]};
 const a=await app(t,{remoteRows:[{reading_id:item.id,revision:1,data:{item:saved,snapshot,marks:[mark],progress:0}}],assetLookup:()=>delayedAsset});
 assert.ok(a.doc.querySelector('#art').textContent.includes('clear sentence'));
 a.click('#nprior-note');a.type('Keep typing while the photo loads.');
 const editor=a.field();
 finishAsset(new Blob(['image'],{type:'image/png'}));await tick();await tick();
 assert.equal(a.field(),editor);assert.equal(editor.value,'Keep typing while the photo loads.');assert.equal(a.doc.activeElement,editor);
 assert.ok(a.doc.querySelector('#art figure img'));
});

test('a slow article opens at once and cannot replace a newer destination',async t=>{
 const {finish,snapshotLookup}=slow();const a=await app(t,{snapshotLookup});
 a.w.__app.store().readings.push(coldReading());await go(a,'#/reader/cold-reading');
 assert.equal(a.doc.querySelector('#art h1').textContent,'Cold reading');assert.match(a.doc.querySelector('#art').textContent,/Opening saved text/);
 await go(a,'#/reader/article-1');finish();await tick();await tick();
 assert.equal(a.w.location.hash,'#/reader/article-1');assert.equal(a.doc.querySelector('#art h1').textContent,item.title);
 await go(a,'#/reader/cold-reading');assert.doesNotMatch(a.doc.querySelector('#art').textContent,/Opening saved text/);
});

test('loading a reading never changes its saved progress',async t=>{
 const {finish,snapshotLookup}=slow();const a=await app(t,{snapshotLookup});
 a.w.__app.store().readings.push(coldReading());a.w.__app.store().progress['cold-reading']=42;
 await go(a,'#/reader/cold-reading');a.doc.querySelector('#sc').dispatchEvent(new a.w.Event('scroll'));
 finish();await tick();await tick();assert.equal(a.w.__app.store().progress['cold-reading'],42);
});

test('late saved text cannot reopen a reader after changing accounts',async t=>{
 let finishSnapshot;const delayedSnapshot=new Promise(resolve=>{finishSnapshot=resolve;});
 const a=await app(t,{snapshotLookup:(id,entries)=>id.endsWith('cold-reading')?delayedSnapshot:entries.get(id)});
 const cold={...item,id:'cold-reading',snapshotStored:true};delete cold.paragraphs;delete cold.blocks;
 a.w.__app.store().readings.push(cold);await go(a,'#/reader/cold-reading');
 await a.w.__app.switchAccount(null);finishSnapshot({paragraphs:item.paragraphs,blocks:item.blocks,images:[]});await tick();await tick();
 assert.equal(a.doc.querySelector('#page'),null);
 assert.equal(a.w.__app.store().readings.some(reading=>reading.id==='cold-reading'),false);
 assert.deepEqual(a.errors,[]);
});

test('sync conflict keeps both versions and puts the open reader on its recovered local copy',async t=>{
 const a=await app(t);a.click('#nprior-note');a.type('Local device thought.');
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
 const a=await app(t);a.failCloud();a.click('#nprior-note');a.type('Saved during interruption.');await a.w.__app.flushCloudSync();
 const stored=JSON.parse(a.w.localStorage.getItem('kornu.web.v1.account.'+user.id));
 assert.ok(stored._sync.pending.includes(item.id));assert.match(a.doc.body.textContent,/sync paused/);
 a.key('Enter');a.recoverCloud();a.click('#acct');a.click('[data-action="retry-sync"]');await tick();await tick();
 const saved=JSON.parse(a.w.localStorage.getItem('kornu.web.v1.account.'+user.id));
 assert.equal(saved._sync.pending.length,0);assert.equal(saved._sync.revisions[item.id],2);
 assert.equal(a.remote[0].data.marks[0].note,'Saved during interruption.');
});

test('background profile refresh preserves an active editor and pending local text',async t=>{
 const a=await app(t);a.click('#nprior-note');
 const field=a.field();
 a.remote[0]={reading_id:item.id,revision:2,data:{item,marks:[{...mark,note:'Remote change.'}],progress:22,articleNote:''}};
 await a.w.__app.refreshProfile();
 assert.equal(a.field(),field);assert.equal(field.value,mark.note);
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
 await tick();assert.ok(a.doc.querySelector('#art [data-a="reopen"]'));
 assert.equal(a.w.__app.store().readings[0].snapshotStored,true);assert.equal(a.w.__app.store().marks[0].note,mark.note);
 a.remote[0].data.snapshot={id:item.id,paragraphs:item.paragraphs,blocks:item.blocks,images:[]};
 a.click('#art [data-a="reopen"]');await tick();await tick();
 assert.equal(a.doc.querySelector('#nprior-note').textContent,mark.note);
});

test('sentences and strip pieces cover the text without moving any offset',()=>{
  const text='Dr. Smith read it twice. “Was it true?” Yes.';
  assert.deepEqual(sentencesOf(text).map(s=>text.slice(s.a,s.b)),['Dr. Smith read it twice.','“Was it true?”','Yes.']);
  const paragraphs=Array.from({length:192},(_,i)=>'x'.repeat(40+i%7*60)),chunks=textChunks({paragraphs},22);
  assert.ok(chunks.length<=22);assert.equal(chunks[0].from,0);assert.equal(chunks.at(-1).to,191);
  chunks.slice(1).forEach((chunk,i)=>assert.equal(chunk.from,chunks[i].to+1));
});

test('mark colours are optional and never change what older marks look like',()=>{
  assert.deepEqual([{kind:'highlight'},{kind:'underline'},{kind:'note'},{kind:'note',color:'r'},{kind:'note',color:'b'}].map(markStyle),['hl','ul','ul','hl','ul']);
  assert.equal(wholeParagraphNote({kind:'note',paragraphIndex:0,start:0,end:3},['abc']),true);
  assert.equal(wholeParagraphNote({kind:'note',color:'y',paragraphIndex:0,start:0,end:3},['abc']),false);
});

test('signing out shows a page to mark, and marking it saves nothing',async t=>{
  const a=await app(t);
  await a.w.__app.switchAccount(null);a.w.__app.render();
  const saved=JSON.stringify(a.w.localStorage),line=a.doc.querySelectorAll('.ls')[1];
  assert.ok(a.doc.querySelector('[data-action=sign-in-google]'));
  a.doc.querySelector('[data-pen=g]').click();line.click();
  assert.equal(line.dataset.mark,'g');assert.equal(line.getAttribute('aria-pressed'),'true');
  a.w.__app.render();
  assert.equal(a.doc.querySelectorAll('.ls')[1],line,'a repeat render keeps the page and its marks');
  line.dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  assert.equal(line.dataset.mark,undefined);
  assert.equal(JSON.stringify(a.w.localStorage),saved);
});

const inkRow=(id,extra={})=>({id,reading_id:item.id,edited_at:1000,deleted:false,updated_at:'2026-12-24T10:00:00Z',strokes:[{c:'b',p:[4,6,2,30,20,2.4,60,8,2]}],
  anchor:{block:0,paragraph:index,offset:2,end:16,base:21,quote:item.paragraphs[index].slice(2,40),place:'margin',leftHand:false,createdAt:1},...extra});
test('handwriting from the iPad appears beside its words, and new writing arrives while the page is open',async t=>{
  const rows=[inkRow('aa'),inkRow('bb',{anchor:{...inkRow('x').anchor,place:'text'}})];
  const a=await app(t,{inkRows:rows,savedMarks:[]});
  assert.ok(a.doc.querySelector('#notes #iaa path[fill="var(--ib)"]'),'margin ink');
  assert.equal(a.doc.querySelectorAll('#over .ink path').length,1,'ink on the words');
  assert.match(a.doc.querySelector('#iaa').getAttribute('aria-label'),/clear sentence/);
  assert.equal(a.inkWatch().id,user.id);
  assert.equal(a.w.__app.studio().reading(),item.id);
  assert.match(a.doc.querySelector('[data-s="inbox"]').getAttribute('aria-label'),/, 0$/,'an article with handwriting is one you are reading');
  rows.push(inkRow('cc',{strokes:[{c:'r',p:[0,0,2,10,10,2]}]}));a.inkWatch().change('cc');await new Promise(done=>setTimeout(done,90));
  assert.ok(a.doc.querySelector('#icc path[fill="var(--ir)"]'));
  rows[0]={...rows[0],deleted:true,edited_at:2000};a.inkWatch().change('aa');await new Promise(done=>setTimeout(done,90));
  assert.equal(a.doc.querySelector('#iaa'),null,'erased on the iPad');
  assert.ok(a.uploads.every(([,,data])=>!('ink' in data)));assert.deepEqual(a.errors,[]);
});
test('arriving handwriting does not interrupt a note, and never carries over to another account',async t=>{
  const rows=[],a=await app(t,{inkRows:rows});
  a.click('#nprior-note');a.type('Half a thought');const field=a.field();
  rows.push(inkRow('aa'));a.inkWatch().change('aa');await new Promise(done=>setTimeout(done,90));
  assert.equal(a.field(),field);assert.equal(field.value,'Half a thought');assert.ok(a.doc.querySelector('#iaa'));
  const first=a.inkWatch();rows.length=0;a.auth({...user,id:'test-account-b'});await tick();await tick();
  assert.equal(first.on,false);assert.equal(a.doc.querySelector('.ink'),null);
  first.change('aa');await new Promise(done=>setTimeout(done,90));assert.equal(a.doc.querySelector('.ink'),null);
});
test('the reader works when handwriting cannot be loaded',async t=>{
  const a=await app(t,{inkRows:new Error('No such table')});
  assert.equal(a.doc.querySelector('#nprior-note').textContent,mark.note);assert.deepEqual(a.errors,[]);
});

const ipadMark={id:'from-ipad',readingID:item.id,paragraphIndex:0,start:0,end:7,quote:item.paragraphs[0].slice(0,7),kind:'highlight',color:'g',note:'',createdAt:'2026-12-24T10:00:00Z'};
test('changes from two devices are combined, without a second copy of the article',async t=>{
 const a=await app(t);a.click('#nprior-note');a.type('Local thought.');
 a.remote[0]={reading_id:item.id,revision:2,data:{item,marks:[mark,ipadMark],progress:30,articleNote:'From the iPad'}};
 await a.w.__app.flushCloudSync();await tick();await a.w.__app.flushCloudSync();
 assert.equal(a.w.__app.store().readings.length,1);assert.equal(a.field().value,'Local thought.','typing continues');
 const saved=a.remote[0].data;assert.equal(saved.marks.find(m=>m.id===mark.id).note,'Local thought.');assert.deepEqual(saved.marks.find(m=>m.id===ipadMark.id),ipadMark);
 assert.equal(saved.articleNote,'From the iPad');assert.equal(a.w.__app.pending().size,0);
});
test('a change made offline is still combined after the page is reloaded',async t=>{
 const base={item,marks:[mark],progress:0,articleNote:''},local={readings:[item],marks:[{...mark,note:'Offline thought.'}],articleNotes:{},progress:{},_sync:{pending:[item.id],revisions:{[item.id]:1},bases:{[item.id]:base}}};
 const a=await app(t,{storage:{['kornu.web.v1.account.'+user.id]:JSON.stringify(local)},remoteRows:[{reading_id:item.id,revision:2,data:{item,marks:[mark,ipadMark],progress:0,articleNote:''}}]});
 await a.w.__app.flushCloudSync();await tick();await a.w.__app.flushCloudSync();
 assert.equal(a.w.__app.store().readings.length,1);assert.deepEqual(a.remote[0].data.marks.map(m=>m.id).sort(),['from-ipad','prior-note']);
 assert.equal(a.remote[0].data.marks.find(m=>m.id===mark.id).note,'Offline thought.');
});
test('a highlight made on the iPad appears without reloading',async t=>{
 const a=await app(t);a.remote[0]={reading_id:item.id,revision:2,data:{item,marks:[mark,ipadMark],progress:0,articleNote:''}};
 await a.w.__app.checkRemote();assert.ok(a.doc.querySelector('#under [data-mark="from-ipad"]'));assert.equal(a.w.__app.revisions().get(item.id),2);assert.deepEqual(a.errors,[]);
});

test('the sign-in page offers an invite and puts sign-in first after a clip',()=>{
  const read=clipping=>new JSDOM(landingView('Text',clipping)).window.document;
  const link=read(false).querySelector('.lgo a');
  assert.equal(link.textContent,'Get an invite');assert.equal(link.href,inviteLink());
  const url=new URL(inviteLink('me+kornu@example.com'));
  assert.equal(url.host,'mail.google.com');assert.equal(url.searchParams.get('to'),'me+kornu@example.com');
  assert.equal(url.searchParams.get('su'),'Could I try Kornu?');
  const lines=url.searchParams.get('body').split('\r\n');
  assert.equal(lines.length,9);assert.equal(lines[0],'Hi Reyhan,');assert.equal(lines[1],'');assert.match(lines[6],/Google account/);
  assert.equal(new URL(inviteMailto()).searchParams.get('body'),url.searchParams.get('body'));
  assert.equal(read(false).querySelector('small a').href,inviteMailto());
  assert.equal(read(true).querySelector('.lgo').firstElementChild.dataset.action,'sign-in-google');
});
