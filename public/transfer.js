// Backups contain content only, never account credentials or synchronization revisions.
export const BACKUP_VERSION = 4;
export const MAX_BACKUP_BYTES = 250 * 1024 * 1024;
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const safeID = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value) && !['__proto__','prototype','constructor'].includes(value);
const text = value => typeof value === 'string' ? value : '';
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
const assetTypes = new Set(['image/jpeg','image/png','image/webp','image/avif','image/gif']);
const bookTypes = new Set(['application/epub+zip','application/x-mobipocket-ebook','application/vnd.amazon.ebook','application/x-fictionbook+xml','application/zip','application/vnd.comicbook+zip','application/octet-stream','']);
export function decodeFile(data, book = false) {
  const match = typeof data === 'string' && /^data:([^;,]*);base64,([A-Za-z0-9+/]*={0,2})$/.exec(data);
  requireValue(match && (book ? bookTypes : assetTypes).has(match[1]), 'The backup contains an unsupported file.');
  let raw;
  try { raw = atob(match[2]); } catch { throw new Error('The backup contains an invalid file.'); }
  requireValue(raw.length <= 50 * 1024 * 1024, 'A file in this backup exceeds 50 MB.');
  return new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))], {type:match[1] || 'application/octet-stream'});
}

export async function encodeFile(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let raw = '';
  for (let at=0;at<bytes.length;at+=32768) raw += String.fromCharCode(...bytes.subarray(at, at+32768));
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(raw)}`;
}

function readingMetadata(item) {
  const result = {};
  for (const key of ['id','kind','title','source','subtitle','byline','siteName','url','status','issue','savedAt','wordCount','snapshotStored','coverAssetKey','format','filename','fileType','bookLocation','archivedAt','trashedAt','keptAt','restoredFrom','recoveredFrom']) {
    if (item[key] !== undefined) result[key] = item[key];
  }
  if (!item.snapshotStored) {
    if (item.paragraphs) result.paragraphs = item.paragraphs;
    if (item.blocks) result.blocks = item.blocks;
    if (item.images) result.images = item.images;
  }
  return result;
}

export async function createBackup(store, {snapshot, asset, book, guard = () => {}, tolerateMissing = false}) {
  store = structuredClone(store);
  const result = {version:BACKUP_VERSION,exportedAt:new Date().toISOString(),readings:store.readings.map(readingMetadata),marks:store.marks.map(mark=>({...mark})),articleNotes:{...store.articleNotes},progress:{...store.progress},snapshots:[],assets:[],books:[]};
  const keys = new Set();
  for (const item of result.readings) {
    guard();
    if (item.snapshotStored) {
      const saved = await snapshot(item.id).catch(error=>{if(!tolerateMissing)throw error;return null;});guard();
      requireValue(tolerateMissing || (saved && Array.isArray(saved.paragraphs)), `The saved copy of “${item.title}” is missing. Reopen it or reconnect before exporting.`);
      if (saved) result.snapshots.push(structuredClone(saved));
      for (const block of saved?.blocks || []) if (block.assetKey) keys.add(block.assetKey);
    }
    if (item.coverAssetKey) keys.add(item.coverAssetKey);
    for (const block of item.blocks || []) if (block.assetKey) keys.add(block.assetKey);
    if (item.kind === 'book') {
      const file = await book(item.id).catch(error=>{if(!tolerateMissing)throw error;return null;});guard();
      requireValue(tolerateMissing || file, `The book file for “${item.title}” is missing.`);
      if(file)result.books.push({id:item.id,filename:item.filename || 'book',data:await encodeFile(file)});guard();
    }
  }
  for (const key of keys) {
    const file = await asset(key).catch(error=>{if(!tolerateMissing)throw error;return null;});guard();
    requireValue(tolerateMissing || file, 'An image is missing. Reconnect before exporting a complete backup.');
    if(file)result.assets.push({key,data:await encodeFile(file)});guard();
  }
  return result;
}

export function validateBackup(value, sanitizeHTML) {
  requireValue(plain(value) && [3,4].includes(value.version), 'Choose a Kornu version 3 or 4 backup.');
  requireValue(typeof sanitizeHTML === 'function', 'A safe reading importer is required.');
  requireValue(Array.isArray(value.readings) && Array.isArray(value.marks) && value.readings.length <= 10000 && value.marks.length <= 200000, 'This backup has an invalid library.');
  for (const key of ['snapshots','assets','books']) requireValue(value[key] === undefined || Array.isArray(value[key]), 'This backup has invalid files.');
  const result = {version:4,readings:[],marks:[],articleNotes:{},progress:{},snapshots:[],assets:[],books:[]};
  const ids = new Set(), markIDs = new Set(), assetKeys = new Set(), bookIDs = new Set(), snapshotIDs = new Set();
  const cleanContent = content => {
    requireValue(Array.isArray(content.paragraphs) && content.paragraphs.every(p=>typeof p === 'string'), 'A reading has invalid paragraphs.');
    const clean = {paragraphs:content.paragraphs,blocks:[],images:[]};
    requireValue(!content.blocks || Array.isArray(content.blocks), 'A reading has invalid formatting.');
    for (const block of content.blocks || []) {
      requireValue(plain(block), 'A reading has invalid formatting.');
      if (block.kind === 'image') {
        requireValue(!block.assetKey || typeof block.assetKey === 'string', 'An image reference is invalid.');
        clean.blocks.push({kind:'image',url:/^https?:\/\//i.test(block.url || '') ? block.url : '',caption:text(block.caption),afterParagraph:Number.isInteger(block.afterParagraph)?block.afterParagraph:-1,...(block.assetKey?{assetKey:block.assetKey}:{})});
      } else if (block.kind === 'table') {
        requireValue(Array.isArray(block.rows) && block.rows.every(Array.isArray), 'A table is invalid.');
        clean.blocks.push({kind:'table',caption:text(block.caption),rows:block.rows.map(row=>row.map(cell=>({text:text(cell?.text),heading:cell?.heading===true})))});
      } else if (block.kind === 'rule') clean.blocks.push({kind:'rule'});
      else {
        requireValue(['paragraph','heading','quote','code','list-item'].includes(block.kind) && Number.isInteger(block.index) && typeof clean.paragraphs[block.index] === 'string', 'A passage reference is invalid.');
        clean.blocks.push({kind:block.kind,index:block.index,html:sanitizeHTML(text(block.html),clean.paragraphs[block.index]),level:[2,3,4,5,6].includes(block.level)?block.level:2,ordered:block.ordered===true,number:Number.isInteger(block.number)?block.number:1});
      }
    }
    clean.images = clean.blocks.filter(block=>block.kind==='image').map(({url,caption,afterParagraph})=>({url,caption,afterParagraph}));
    if(!clean.blocks.length && Array.isArray(content.images))clean.images=content.images.filter(image=>image && (image.url==='/editorial.png' || /^https?:\/\//i.test(image.url || ''))).map(image=>({url:image.url,caption:text(image.caption),afterParagraph:Number.isInteger(image.afterParagraph)?image.afterParagraph:-1}));
    return clean;
  };
  for (const raw of value.readings) {
    requireValue(plain(raw) && safeID(raw.id) && !ids.has(raw.id) && typeof raw.title === 'string', 'A reading has an invalid or duplicate identity.');
    requireValue(raw.kind === undefined || ['article','book'].includes(raw.kind), 'A reading has an unsupported type.');
    requireValue(!raw.url || /^https?:\/\//i.test(raw.url), 'A reading has an invalid source link.');
    ids.add(raw.id);
    const item = readingMetadata(raw);
    for (const key of ['title','source','subtitle','byline','siteName','url','issue','savedAt','format','filename','fileType']) item[key] = text(item[key]);
    item.status = ['ready','needsReview'].includes(item.status) ? item.status : 'needsReview';
    item.snapshotStored = raw.snapshotStored === true;
    for (const key of ['archivedAt','trashedAt','keptAt']) item[key] = typeof raw[key] === 'string' && Number.isFinite(Date.parse(raw[key])) ? raw[key] : null;
    if (!item.snapshotStored && item.kind !== 'book') Object.assign(item, cleanContent(raw));
    if (item.coverAssetKey) requireValue(typeof item.coverAssetKey === 'string', 'A cover reference is invalid.');
    // Only internally generated provenance is used; untrusted metadata cannot suppress a restore.
    delete item.restoredFrom;delete item.recoveredFrom;
    result.readings.push(item);
    const progress = value.progress?.[raw.id] ?? 0;
    requireValue(Number.isFinite(progress) && progress >= 0 && progress <= 100, 'Reading progress is invalid.');
    result.progress[raw.id] = progress;
    result.articleNotes[raw.id] = text(value.articleNotes?.[raw.id]);
  }
  for (const raw of value.snapshots || []) {
    requireValue(plain(raw) && ids.has(raw.id) && !snapshotIDs.has(raw.id), 'A saved copy has an invalid identity.');
    snapshotIDs.add(raw.id);result.snapshots.push({id:raw.id,...cleanContent(raw),wordCount:Number(raw.wordCount)||0});
  }
  for (const item of result.readings) requireValue(!item.snapshotStored || snapshotIDs.has(item.id), `The saved copy of “${item.title}” is missing from this backup.`);
  for (const raw of value.marks) {
    requireValue(plain(raw) && safeID(raw.id) && !markIDs.has(raw.id) && ids.has(raw.readingID) && ['highlight','underline','note'].includes(raw.kind) && typeof raw.quote === 'string' && (raw.note === undefined || typeof raw.note === 'string'), 'An annotation is invalid.');
    requireValue(Number.isInteger(raw.paragraphIndex) && raw.paragraphIndex >= 0 && Number.isInteger(raw.start) && raw.start >= 0 && Number.isInteger(raw.end) && raw.end > raw.start, 'An annotation has invalid passage offsets.');
    markIDs.add(raw.id);
    result.marks.push({id:raw.id,readingID:raw.readingID,kind:raw.kind,quote:raw.quote,note:text(raw.note),paragraphIndex:raw.paragraphIndex,start:raw.start,end:raw.end,...(['y','r','g','b'].includes(raw.color)?{color:raw.color}:{}),createdAt:Number.isFinite(Date.parse(raw.createdAt))?raw.createdAt:new Date(0).toISOString()});
  }
  for (const raw of value.assets || []) {
    requireValue(plain(raw) && typeof raw.key === 'string' && /^[a-zA-Z0-9_-]+:image:\d+$/.test(raw.key) && ids.has(raw.key.split(':')[0]) && !assetKeys.has(raw.key), 'An image has an invalid identity.');
    assetKeys.add(raw.key);decodeFile(raw.data);result.assets.push({key:raw.key,data:raw.data});
  }
  for (const raw of value.books || []) {
    requireValue(plain(raw) && ids.has(raw.id) && !bookIDs.has(raw.id), 'A book has an invalid identity.');
    bookIDs.add(raw.id);decodeFile(raw.data,true);result.books.push({id:raw.id,filename:text(raw.filename),data:raw.data});
  }
  for (const item of result.readings) {
    const snapshot = result.snapshots.find(s=>s.id===item.id) || item;
    for (const key of [item.coverAssetKey,...(snapshot.blocks || []).map(block=>block.assetKey)].filter(Boolean)) requireValue(key.startsWith(item.id+':image:') && assetKeys.has(key), 'An image is missing or belongs to a different reading.');
    requireValue(item.kind !== 'book' || bookIDs.has(item.id), 'A book file is missing from this backup.');
  }
  return result;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!plain(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
}
export async function readingFingerprint(archive, id) {
  const original = archive.readings.find(item=>item.id===id);
  const {id:ignored,savedAt,restoredFrom,recoveredFrom,blocks,paragraphs,images,...metadata} = readingMetadata(original);
  const snapshot = archive.snapshots.find(s=>s.id===id) || original;
  // Ignore serialization defaults and ID-dependent file paths.
  const content = {paragraphs:snapshot.paragraphs || [],blocks:(snapshot.blocks || []).map(block=>{
    const result={kind:block.kind};
    if (block.kind==='image') Object.assign(result,{url:block.url || '',caption:block.caption || '',afterParagraph:block.afterParagraph??-1,assetKey:block.assetKey?.split(':image:')[1] || null});
    else if (block.kind==='table') Object.assign(result,{caption:block.caption || '',rows:block.rows});
    else if (block.kind!=='rule') Object.assign(result,{index:block.index,html:block.html || '',...(block.kind==='heading'?{level:block.level || 2}:{}),...(block.kind==='list-item'?{ordered:!!block.ordered,number:block.number || 1}:{})});
    return result;
  })};
  metadata.coverAssetKey = metadata.coverAssetKey?.split(':image:')[1] || null;
  metadata.snapshotStored = metadata.snapshotStored === true;
  metadata.archivedAt = metadata.archivedAt || null;metadata.trashedAt = metadata.trashedAt || null;
  // Colour and Inbox state are newer than some backups: absent and default must match.
  if (!metadata.keptAt) delete metadata.keptAt;
  for (const key of ['source','subtitle','byline','siteName','url','issue','format','filename','fileType']) metadata[key] ||= '';
  const marks = archive.marks.filter(m=>m.readingID===id).map(({id,readingID,...mark})=>mark).sort((a,b)=>JSON.stringify(canonical(a)).localeCompare(JSON.stringify(canonical(b))));
  const files = archive.assets.filter(a=>a.key.startsWith(id+':image:')).map(a=>({key:a.key.split(':image:')[1],data:a.data})).sort((a,b)=>a.key.localeCompare(b.key));
  const book = archive.books.find(b=>b.id===id)?.data || null;
  const serialized = JSON.stringify(canonical({metadata,content,marks,files,book,note:archive.articleNotes[id] || '',progress:archive.progress[id] || 0}));
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized));
  return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');
}

export function cloneReading(archive, id, newID, makeID = () => crypto.randomUUID()) {
  const item = structuredClone(archive.readings.find(item=>item.id===id));
  const remap = key => key?.startsWith(id+':image:') ? newID+key.slice(id.length) : key;
  const remapContent = source => {
    const copy=structuredClone(source);copy.id=newID;
    if(copy.coverAssetKey)copy.coverAssetKey=remap(copy.coverAssetKey);
    for(const block of copy.blocks || [])if(block.assetKey)block.assetKey=remap(block.assetKey);
    return copy;
  };
  const snapshot=archive.snapshots.find(s=>s.id===id);
  return {item:remapContent(item),snapshot:snapshot?remapContent(snapshot):null,
    marks:archive.marks.filter(mark=>mark.readingID===id).map(mark=>({...mark,id:makeID(),readingID:newID})),
    articleNote:archive.articleNotes[id] || '',progress:archive.progress[id] || 0,
    assets:archive.assets.filter(asset=>asset.key.startsWith(id+':image:')).map(asset=>({...asset,key:remap(asset.key)})),
    book:archive.books.find(book=>book.id===id)?{...archive.books.find(book=>book.id===id),id:newID}:null};
}

export async function planRestore(incoming, current, makeID = () => crypto.randomUUID()) {
  const fingerprints = new Set();
  for(const item of current.readings) {
    fingerprints.add(await readingFingerprint(current,item.id));
    if (/^[a-f0-9]{64}$/.test(item.restoredFrom?.fingerprint || '')) fingerprints.add(item.restoredFrom.fingerprint);
  }
  const entries=[], counts={added:0,changed:0,identical:0};
  for(const item of incoming.readings) {
    const fingerprint=await readingFingerprint(incoming,item.id);
    if(fingerprints.has(fingerprint)) {counts.identical++;continue;}
    const changed=current.readings.some(existing=>existing.id===item.id || (item.url && existing.url===item.url));
    const copy=cloneReading(incoming,item.id,makeID(),makeID);
    copy.item.restoredFrom={sourceID:item.id,fingerprint};
    entries.push(copy);counts[changed?'changed':'added']++;fingerprints.add(fingerprint);
  }
  return {entries,counts};
}
