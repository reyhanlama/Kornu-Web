import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {collectionOf,matchesSearch,notesMarkdown,sanitizeReadingHTML} from './public/library.js';
import {createBackup,validateBackup,planRestore,cloneReading,readingFingerprint,encodeFile,decodeFile} from './public/transfer.js';

const document=new JSDOM('').window.document;
const sanitize=(html,paragraph)=>{const clean=sanitizeReadingHTML(html,document),template=document.createElement('template');template.innerHTML=clean;return paragraph!==undefined && template.content.textContent!==paragraph ? paragraph.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])) : clean;};
const id='reading-a',body='One clear thought beside a café.';
const item={id,title:'Attention',source:'example.org',url:'https://example.org/read',status:'ready',snapshotStored:true,coverAssetKey:id+':image:0',savedAt:'2026-12-05T00:00:00Z'};
const snapshot={id,paragraphs:[body],blocks:[{kind:'paragraph',index:0,html:'One <strong>clear</strong> thought beside a café.'},{kind:'image',assetKey:id+':image:0',url:'https://example.org/image.png',caption:'A view',afterParagraph:0}],images:[],wordCount:7};
const mark={id:'mark-a',readingID:id,paragraphIndex:0,start:4,end:9,quote:'clear',kind:'note',note:'An independent idea.',createdAt:'2026-12-05T00:00:00Z'};
const store={readings:[item],marks:[mark],articleNotes:{[id]:'Why this matters.'},progress:{[id]:42}};
const png=new Blob([new Uint8Array([137,80,78,71])],{type:'image/png'});
const providers={snapshot:async()=>snapshot,asset:async()=>png,book:async()=>null};
const empty={readings:[],marks:[],articleNotes:{},progress:{},snapshots:[],assets:[],books:[]};

test('search ignores case, accents and word order',()=>{
  assert.equal(matchesSearch('café memory','CAFE memory'),true);
  assert.equal(matchesSearch('A café, from memory','memory cafe'),true);
  assert.equal(matchesSearch('café','cafe memory'),false);
});

test('collection is independent of progress; trash takes precedence over archive',()=>{
 assert.equal(collectionOf({...item,progress:100}),'active');
 assert.equal(collectionOf({...item,archivedAt:'now'}),'archive');
 assert.equal(collectionOf({...item,archivedAt:'now',trashedAt:'later'}),'trash');
});

test('Markdown contains notes and source, with escaped formatting and multiline blockquotes',()=>{
 const md=notesMarkdown([{...item,title:'A [title]'}],[{...mark,quote:'first\nsecond'}],store.articleNotes);
 assert.match(md,/A \\\[title\\\]/);assert.match(md,/Source: <https:\/\/example.org\/read>/);
 assert.match(md,/> first\n> second/);assert.match(md,/An independent idea/);assert.match(md,/Why this matters/);
});

test('complete backup gathers every referenced image, uncached snapshot, and retained book',async()=>{
 const archived={...item,archivedAt:'2026-12-04T00:00:00Z',trashedAt:'2026-12-05T00:00:00Z'};
 const book={id:'book-a',kind:'book',title:'A book',format:'EPUB',filename:'book.epub',status:'ready',coverAssetKey:'book-a:image:0'};
 const result=await createBackup({...store,_sync:{secret:'not portable'},readings:[archived,book]}, {...providers,book:async()=>new Blob(['book'],{type:'application/epub+zip'})});
 assert.equal(result.version,4);assert.equal(result.snapshots.length,1);assert.equal(result.assets.length,2);assert.equal(result.books.length,1);
 assert.equal(result.readings[0].trashedAt,archived.trashedAt);assert.equal('_sync' in result,false);
 assert.equal(decodeFile(result.assets[0].data).size,png.size);
});

test('complete export refuses missing snapshots or images and stops on account changes',async()=>{
 await assert.rejects(createBackup(store,{...providers,snapshot:async()=>null}),/saved copy/);
 await assert.rejects(createBackup(store,{...providers,asset:async()=>null}),/image is missing/);
 await assert.rejects(createBackup(store,{...providers,guard:()=>{throw new Error('Account changed');}}),/Account changed/);
});

test('validated version 3 and 4 backups preserve rich text, offsets, images, and collection states',async()=>{
 const backup=await createBackup({...store,readings:[{...item,archivedAt:'2026-12-01T00:00:00Z'}]},providers);
 for(const version of [3,4]){
  const parsed=validateBackup({...backup,version},sanitize);
  assert.equal(parsed.marks[0].start,mark.start);assert.match(parsed.snapshots[0].blocks[0].html,/<strong>clear<\/strong>/);
  assert.equal(parsed.readings[0].archivedAt,'2026-12-01T00:00:00Z');assert.equal(parsed.assets.length,1);
 }
});

test('mark colours and kept state survive a backup, and unknown colours are dropped',async()=>{
  const kept={...item,keptAt:'2026-12-20T00:00:00Z'};
  const marks=['y','r','g','b','<b>'].map((color,i)=>({...mark,id:'mark-'+i,color}));
  const backup=JSON.parse(JSON.stringify(await createBackup({...store,readings:[kept],marks},providers)));
  const result=validateBackup(backup,x=>x);
  assert.equal(result.readings[0].keptAt,kept.keptAt);
  assert.deepEqual(result.marks.map(m=>m.color),['y','r','g','b',undefined]);
});

test('untrusted backup HTML cannot execute or move existing text anchors',async()=>{
 const backup=await createBackup(store,providers);
 backup.snapshots[0].blocks[0].html='<a href="javascript:alert(1)" onclick="bad()">different</a><img src=x onerror=bad()><script>bad()</script>';
 const parsed=validateBackup(backup,sanitize);
 assert.equal(parsed.snapshots[0].blocks[0].html,body);
 assert.equal(parsed.marks[0].start,4);
 assert.equal(sanitizeReadingHTML('<a href="https://example.org" onclick="bad()"><strong>safe</strong></a>',document),'<a href="https://example.org" target="_blank" rel="noopener noreferrer"><strong>safe</strong></a>');
});

test('validation rejects unsupported versions, duplicate identities, broken references and unsafe files',async()=>{
 const original=await createBackup(store,providers);
 for(const edit of [b=>b.version=2,b=>b.readings.push(b.readings[0]),b=>b.readings[0].id='__proto__',b=>b.snapshots=[],b=>b.assets=[],b=>b.marks[0].start=-1,b=>b.readings[0].url='javascript:bad()',b=>b.assets[0].data='data:image/svg+xml;base64,PHN2Zz4=']){
  const backup=structuredClone(original);edit(backup);assert.throws(()=>validateBackup(backup,sanitize));
 }
 assert.equal(original.readings.length,1);
});

test('restoration skips identical content and remaps changed copies, covers, files, and mark identities',async()=>{
 const current=await createBackup(store,providers),incoming=validateBackup(current,sanitize);
 assert.equal(await readingFingerprint(current,id),await readingFingerprint(incoming,id));
 assert.deepEqual((await planRestore(incoming,current)).counts,{added:0,changed:0,identical:1});
 incoming.marks[0].note='A changed thought.';
 let count=0;const plan=await planRestore(incoming,current,()=>`new-${++count}`);
 assert.deepEqual(plan.counts,{added:0,changed:1,identical:0});
 const entry=plan.entries[0];assert.notEqual(entry.item.id,id);assert.notEqual(entry.marks[0].id,mark.id);
 assert.equal(entry.item.coverAssetKey,entry.item.id+':image:0');assert.equal(entry.snapshot.blocks[1].assetKey,entry.item.coverAssetKey);
 assert.equal(entry.marks[0].readingID,entry.item.id);assert.equal(entry.marks[0].start,mark.start);
 const restored={...current,readings:[...current.readings,entry.item],marks:[...current.marks,...entry.marks],snapshots:[...current.snapshots,entry.snapshot],assets:[...current.assets,...entry.assets],progress:{...current.progress,[entry.item.id]:entry.progress},articleNotes:{...current.articleNotes,[entry.item.id]:entry.articleNote}};
 assert.equal((await planRestore(incoming,restored)).counts.identical,1);
 assert.equal(current.marks[0].note,mark.note);
});

test('restoring two captures of one URL keeps their distinct article text',async()=>{
 const archive=await createBackup(store,providers),other=cloneReading(archive,id,'another');
 other.snapshot.paragraphs[0]='A different capture.';other.snapshot.blocks[0].html='A different capture.';
 const incoming={...archive,readings:[...archive.readings,other.item],marks:[...archive.marks,...other.marks],snapshots:[...archive.snapshots,other.snapshot],assets:[...archive.assets,...other.assets],articleNotes:{...archive.articleNotes,another:other.articleNote},progress:{...archive.progress,another:other.progress}};
 const plan=await planRestore(incoming,empty);
 assert.equal(plan.entries.length,2);
});

test('book cloning preserves file bytes and uses a new book and cover identity',async()=>{
 const book={id:'book-a',kind:'book',title:'Book',filename:'a.epub',status:'ready',coverAssetKey:'book-a:image:0'};
 const backup=await createBackup({readings:[book],marks:[],articleNotes:{},progress:{}},{...providers,book:async()=>new Blob(['epub'],{type:'application/epub+zip'})});
 const copy=cloneReading(validateBackup(backup,sanitize),'book-a','book-b');
 assert.equal(copy.book.id,'book-b');assert.equal(copy.assets[0].key,'book-b:image:0');assert.equal(await decodeFile(copy.book.data,true).text(),'epub');
 assert.equal(await encodeFile(decodeFile(copy.assets[0].data)),copy.assets[0].data);
});
