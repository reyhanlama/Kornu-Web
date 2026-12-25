import {landingView,bindLanding} from './landing.js';
import { icon } from './icons.js';
import { putSnapshot, getSnapshot, putAsset, getAsset, putBook, getBook, stageRestoreFiles, discardRestoreFiles } from './storage.js';
import { cloud } from './cloud.js';
import {dictionaryWord,lookupDefinition} from './dictionary.js';
import {notesMarkdown,sanitizeReadingHTML} from './library.js';
import {createBackup,validateBackup,planRestore,cloneReading,readingFingerprint,decodeFile,MAX_BACKUP_BYTES} from './transfer.js';
import {createStudio} from './studio.js';
import {mergeInk,inkOn} from './ink.js';
import {mergeReading,same} from './merge.js';

// The library, saving and syncing live here. studio.js draws the interface and reaches this file through `host`.
let appearance = 'light';
try { appearance = localStorage.getItem('kornu.appearance.v1') === 'dark' ? 'dark' : 'light'; } catch {}
let profileLoading = false;
let definitionAnchor = null;
let definitionRequest = null;
let definitionCurrentWord = null;

const STORE_KEY = 'kornu.web.v1';
const accountStoreKey = (id) => `${STORE_KEY}.account.${id}`;
const dirtyStoreKey = (id) => `${STORE_KEY}.pending.${id}`;
const uploadedStoreKey = (id) => `${STORE_KEY}.uploaded.${id}`;
const sampleReadings = [
  {
    id: 'sample-noticing', title: 'The Practice of Noticing', source: 'Kornu sample',
    subtitle: 'A small field guide to paying attention', url: 'https://example.com/kornu/noticing',
    status: 'ready', savedAt: new Date().toISOString(),
    paragraphs: [
      'There is a kind of attention that asks nothing of us except that we stay a little longer. We look again at the room, the street, the familiar face, and something ordinary begins to acquire its own shape.',
      'A notebook can hold these moments before they disappear. Not because each one is important, but because writing it down gives us permission to notice what we might otherwise pass by.',
      'At first, the record is modest: a line of light across the table, a sentence overheard on the train, a question that arrives while walking home. Over time, the fragments begin to speak to one another.',
      'The page makes a little room between an experience and the next thing we need to do. In that room, thought has time to arrive.',
      'Paying attention is not a way to collect more. It is a way to be more fully present with what is already here.'
    ],
    images: [{ url: '/editorial.png', caption: 'A place to pause and look again.', afterParagraph: 1 }]
  },
  {
    id: 'sample-room', title: 'A Room for Thought', source: 'Kornu sample',
    subtitle: 'On reading slowly and leaving a mark', url: 'https://example.com/kornu/room-for-thought',
    status: 'ready', savedAt: new Date(Date.now() - 86400000).toISOString(),
    paragraphs: [
      'Reading is often treated as something to finish. Yet the most useful pages may be the ones that interrupt us, asking for a note in the margin or a moment of quiet before we continue.',
      'A mark is a record of meeting an idea. It tells a future reader where we paused, what seemed strange, and what we wanted to remember.',
      'When we return, the page is no longer quite the same. It carries the first reading alongside the second, and our earlier questions become part of the conversation.'
    ], images: []
  }
];

const readStore = (key = STORE_KEY) => {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Array.isArray(saved.readings) && Array.isArray(saved.marks)) {
      saved.readings.forEach((item) => {
        if (item.status === 'preparing') {
          item.status = 'needsReview';
          item.issue = 'Capture was interrupted. Try again to prepare this reading.';
        }
      });
      return saved;
    }
  } catch { /* Start clean if browser storage is unavailable or malformed. */ }
  return { readings: sampleReadings, marks: [], articleNotes: {}, progress: {} };
};
let store = readStore();
let activeStoreKey = STORE_KEY;
let account = null;
let authReady = false;
let cloudStatus = 'Saved in this browser';
let dirtyReadings = new Set();
let uploadedAssets = new Set();
let revisions = new Map();
let localSaveFailed = false;
let mutationVersion = 0;
let retryDelay = 2000;
let refreshing = false;
let pendingRestore = null;
let transferBusy = false;
const searchSnapshots = new Map();
const indexingIDs = new Set();
const indexingErrors = new Set();
let syncTimer;
let syncing = false;
let accountGeneration = 0;
let profileLoadPromise = Promise.resolve();
let clipReady = false;
const clipFromHash = () => location.hash.startsWith('#/clip?') ? new URLSearchParams(location.hash.slice(7)).get('url') : null;
let pendingClipURL = clipFromHash() || sessionStorage.getItem('kornu.pendingClip');
if (pendingClipURL) sessionStorage.setItem('kornu.pendingClip', pendingClipURL);
if (pendingClipURL) document.documentElement.dataset.kornuClipState = cloud.configured ? 'initializing' : 'setup-required';
let clipPendingSync = null;
const changeVersions = new Map();
let toastTimer;
let toastAction = null;
let progressTimer;
let progressID = null;
let studio = null;
let ink = new Map(), inkSince = 0, inkLoaded = false, inkLive = false, stopInk = null, inkTimer;
const inkIDs = new Set();
const bases = new Map();   // each reading as the account last had it, so changes from two devices can be combined
let checking = false;
const loadingSnapshots = new Set();
const snapshotErrors = new Map();
const assetURLs = new Map();
const snapshotCacheKey = (id) => account ? `account:${account.id}:snapshot:${id}` : id;
const assetCacheKey = (key) => account ? `account:${account.id}:asset:${key}` : key;
const localSnapshot = (id) => getSnapshot(snapshotCacheKey(id));
const writeSnapshot = (id, snapshot) => putSnapshot(snapshotCacheKey(id), snapshot);
const writeAsset = (key, blob) => putAsset(assetCacheKey(key), blob);
const bookCacheKey = (id) => account ? `account:${account.id}:book:${id}` : id;
const localBook = (id) => getBook(bookCacheKey(id));

const $ = (selector, root = document) => root.querySelector(selector);
const esc = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const compactItem = (item) => {
  if (!item.snapshotStored) return item;
  const { blocks, paragraphs, images, ...metadata } = item;
  return metadata;
};
const compactStore = () => ({ readings:store.readings.map(compactItem), marks:store.marks, articleNotes:store.articleNotes, progress:store.progress, _sync:{pending:[...dirtyReadings],revisions:Object.fromEntries(revisions),bases:Object.fromEntries([...dirtyReadings].filter(id => bases.has(id)).map(id => [id,bases.get(id)]))} });
const inStore = id => { const item = store.readings.find(entry => entry.id === id);return item && {item:compactItem(item),marks:store.marks.filter(mark => mark.readingID === id),progress:store.progress[id] || 0,articleNote:store.articleNotes[id] || ''}; };
const keepBase = (id, {item,marks,progress,articleNote}) => bases.set(id,structuredClone({item,marks:marks || [],progress:progress || 0,articleNote:articleNote || ''}));
const persistStore = () => {
  try { localStorage.setItem(activeStoreKey, JSON.stringify(compactStore())); localSaveFailed=false;return true; }
  catch { localSaveFailed=true;setCloudStatus('Couldn’t save on this device');notify('Couldn’t save on this device. Keep this tab open and export a backup.');return false; }
};
const save = (readingID = null) => {
  mutationVersion++;
  if (account && readingID) {
    dirtyReadings.add(readingID);
    changeVersions.set(readingID, (changeVersions.get(readingID) || 0) + 1);
  }
  const stored=persistStore();
  if (account && readingID) { persistPending();scheduleCloudSync(); }
  return stored;
};
const uid = () => crypto.randomUUID();
// Book support is paused in this web preview. Preserve saved books for a later release.
const visibleReadings = () => store.readings.filter(item => item.kind !== 'book' && !item.trashedAt);
const marksFor = (id) => store.marks.filter((mark) => mark.readingID === id).sort((a, b) => a.paragraphIndex - b.paragraphIndex || a.start - b.start);
const textFor = item => item.paragraphs ? item : searchSnapshots.get(item.id) || null;
const wordCounts = new WeakMap();
function minutes(item) {
  let words = item.wordCount;
  const text = words ? null : textFor(item)?.paragraphs;
  if (text) { if (!wordCounts.has(text)) wordCounts.set(text, text.join(' ').trim().split(/\s+/).length);words = wordCounts.get(text); }
  return Math.max(1, Math.ceil((words || 0) / 220));
}

function notify(message, action = null, label = 'Undo') {
  const toast = $('#toast');
  toastAction = action && {run:action,label};
  toast.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button" data-action="toast-action">${esc(label)}</button>` : ''}`;
  toast.classList.add('visible');
  clearTimeout(toastTimer);toastTimer = setTimeout(hideToast, action ? 6000 : 3200);
}
function hideToast() { clearTimeout(toastTimer);toastAction = null;$('#toast').classList.remove('visible'); }
function runToast() { const action = toastAction;hideToast();action?.run(); }

function profileName() {
  return account?.user_metadata?.full_name || account?.user_metadata?.name || account?.email?.split('@')[0] || 'Your profile';
}

function profileInitials() {
  return profileName().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

let shownAccess = '';
bindLanding(document);
function accessView() {
  const loading = cloud.configured && !authReady, setup = !cloud.configured;
  const [title,text] = loading ? ['Opening your library.','Checking your profile…'] :
    setup ? ['Kornu needs its account connection.','Connect the Supabase project to use Kornu.'] :
    ['Read with a pen in your hand.',pendingClipURL ? 'Sign in to save the article you just clipped. Kornu finishes saving it when you return.' : 'I kept changing apps to take notes while I was reading. Kornu is my try at keeping both on the same page.'];
  if (!loading && !setup) return landingView(text, Boolean(pendingClipURL));
  return `<main class="access quiet"><span class="wordmark" role="img" aria-label="Kornu"></span><div><h1>${title}</h1><p>${text}</p></div><a href="/privacy.html">Privacy</a></main>`;
}

function loadSet(key) {
  try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); }
  catch { return new Set(); }
}

function setCloudStatus(message) {
  cloudStatus = message;
  document.body.toggleAttribute('data-sync-trouble', /paused|Couldn’t/.test(message));
  document.querySelectorAll('[data-cloud-status]').forEach((element) => { element.textContent = message; });
}

function accountGuard(generation = accountGeneration) {
  return () => { if (generation !== accountGeneration) throw new Error('The account changed. This operation was stopped.'); };
}
function persistPending() {
  if (!account) return;
  try { localStorage.setItem(dirtyStoreKey(account.id),JSON.stringify([...dirtyReadings])); }
  catch { /* The library's atomic _sync record is the primary outbox. */ }
}
function persistUploaded() {
  if (!account) return;
  try { localStorage.setItem(uploadedStoreKey(account.id),JSON.stringify([...uploadedAssets])); }
  catch { /* Immutable file uploads can be retried safely. */ }
}
function scheduleCloudSync(delay = 1400, announce = true) {
  if (!account || !dirtyReadings.size) return;
  if (announce && !localSaveFailed) setCloudStatus('Saved on this device · syncing…');
  clearTimeout(syncTimer);
  syncTimer=setTimeout(flushCloudSync,delay);
}

async function flushCloudSync() {
  if (!account || syncing) return;
  syncing=true;let resend=false;
  const userID=account.id,generation=accountGeneration,guard=accountGuard(generation);
  try {
    for (const readingID of [...dirtyReadings]) {
      guard();
      const item=store.readings.find(entry=>entry.id===readingID);
      if (!item) {dirtyReadings.delete(readingID);continue;}
      if (item.status==='preparing') continue;
      const version=changeVersions.get(readingID) || 0;
      const snapshot=item.snapshotStored ? await localSnapshot(readingID) : null;guard();
      if(item.snapshotStored && !snapshot)throw new Error('A saved article copy is missing on this device.');
      const payload=structuredClone({item:compactItem(item),snapshot,marks:store.marks.filter(mark=>mark.readingID===readingID),progress:store.progress[readingID] || 0,articleNote:store.articleNotes[readingID] || ''});
      const keys=[...new Set([...(snapshot?.blocks || []).map(block=>block.assetKey),item.coverAssetKey].filter(Boolean))];
      for(const key of keys) {
        if(uploadedAssets.has(key))continue;
        const blob=await savedAsset(key);guard();
        if(!blob)throw new Error('An image is missing on this device. Reopen the reading before syncing.');
        await cloud.uploadAsset(userID,key,blob);guard();uploadedAssets.add(key);persistUploaded();
      }
      if(item.kind==='book' && !uploadedAssets.has(readingID+':book')) {
        const file=await localBook(readingID);guard();if(!file)throw new Error('A saved book file is missing.');
        await cloud.uploadBook(userID,readingID,file);guard();uploadedAssets.add(readingID+':book');persistUploaded();
      }
      const result=await cloud.saveReading(userID,readingID,payload,revisions.get(readingID) ?? null);guard();
      if(result?.status==='conflict') {if(combine(readingID,result,snapshot)){resend=true;continue;}await preserveConflict(readingID,result,generation);guard();continue;}
      if(result?.status!=='saved' || !Number.isSafeInteger(result.revision))throw new Error('The profile did not confirm this save. Your changes stay on this device.');
      revisions.set(readingID,result.revision);keepBase(readingID,payload);
      if((changeVersions.get(readingID) || 0)===version) {
        dirtyReadings.delete(readingID);
        if(clipPendingSync?.id===readingID){document.documentElement.dataset.kornuClipState=clipPendingSync.state;clipPendingSync=null;}
      }
      persistStore();persistPending();
    }
    guard();retryDelay=2000;
    if(!localSaveFailed)setCloudStatus(dirtyReadings.size ? 'Saved on this device · waiting to sync' : 'Saved to your profile');
    if(dirtyReadings.size && ![...dirtyReadings].every(id=>store.readings.find(item=>item.id===id)?.status==='preparing'))scheduleCloudSync(resend ? 0 : 1400,false);
  } catch(error) {
    if(generation===accountGeneration) {
      if(!localSaveFailed)setCloudStatus('Saved on this device · sync paused');
      if(clipPendingSync){document.documentElement.dataset.kornuClipState=clipPendingSync.state+'-local';clipPendingSync=null;}
      notify(error.message || 'Profile sync is unavailable.');
      scheduleCloudSync(retryDelay,false);retryDelay=Math.min(60000,retryDelay*2);
    }
  } finally {
    syncing=false;
    if(generation!==accountGeneration && dirtyReadings.size)scheduleCloudSync(0);
  }
}

/* Takes in what another device changed and keeps what was changed here. False when only a person can decide. */
function combine(id,result,snapshot) {
  const remote=result.data;
  if(remote?.item?.id!==id || !same(remote.snapshot,snapshot))return false;
  const merged=mergeReading(bases.get(id),inStore(id),remote);
  if(!merged)return false;
  store.readings[store.readings.findIndex(item=>item.id===id)]=merged.item;
  store.marks=store.marks.filter(mark=>mark.readingID!==id).concat(merged.marks);
  store.progress[id]=merged.progress;store.articleNotes[id]=merged.articleNote;
  revisions.set(id,result.revision);keepBase(id,remote);mutationVersion++;
  if(same(inStore(id),bases.get(id)))dirtyReadings.delete(id);
  persistStore();persistPending();render();
  return true;
}
/* Picks up highlights and notes made on another device while this page is in view. */
async function checkRemote() {
  if(!account || checking || refreshing || syncing || profileLoading || transferBusy || document.visibilityState!=='visible')return;
  checking=true;const generation=accountGeneration;
  try {
    const rows=await cloud.revisions();
    if(generation!==accountGeneration)return;
    const ids=rows.filter(row=>row.revision>(revisions.get(row.reading_id) || 0) && !dirtyReadings.has(row.reading_id) && row.reading_id!==studio.editing()).map(row=>row.reading_id);
    if(ids.length)await loadProfile(account.id,generation,true,ids);
  } catch { /* The next look, or the next save, reports a lasting problem. */ }
  finally {checking=false;}
}
setInterval(checkRemote,5000);

async function savedAsset(key) {
  const userID=account?.id,guard=accountGuard(),cacheKey=assetCacheKey(key);
  let blob=await getAsset(cacheKey);guard();
  if(!blob && userID){blob=await cloud.downloadAsset(userID,key);guard();await putAsset(cacheKey,blob);guard();}
  return blob;
}
async function savedBook(id) {
  const userID=account?.id,guard=accountGuard(),cacheKey=bookCacheKey(id);
  let file=await getBook(cacheKey);guard();
  if(!file && userID){file=await cloud.downloadBook(userID,id);guard();await putBook(cacheKey,file);guard();}
  return file;
}

async function loadProfile(userID,generation,background=false,ids=null) {
  if(!background)setCloudStatus('Loading your profile…');
  const guard=accountGuard(generation);
  try {
    const rows=await cloud.readings(ids);guard();
    for(const row of rows) {
      const data=row.data;
      if(!data?.item || data.item.id!==row.reading_id)continue;
      if(dirtyReadings.has(row.reading_id) || (background && row.reading_id===studio.editing()))continue;
      // Fetched before this device's own last save finished.
      if(row.revision<revisions.get(row.reading_id))continue;
      if(data.snapshot){await putSnapshot(`account:${userID}:snapshot:${row.reading_id}`,data.snapshot);guard();searchSnapshots.set(row.reading_id,data.snapshot);}
      // An edit can arrive while the snapshot is written. Never replace that edit.
      if(dirtyReadings.has(row.reading_id))continue;
      const position=store.readings.findIndex(item=>item.id===row.reading_id);
      if(position>=0)store.readings[position]=data.item;else store.readings.unshift(data.item);
      store.marks=store.marks.filter(mark=>mark.readingID!==row.reading_id).concat(data.marks || []);
      store.progress[row.reading_id]=data.progress || 0;store.articleNotes[row.reading_id]=data.articleNote || '';
      if(Number.isSafeInteger(row.revision))revisions.set(row.reading_id,row.revision);
      keepBase(row.reading_id,data);
      for(const key of [...(data.snapshot?.blocks || []).map(block=>block.assetKey),data.item.coverAssetKey].filter(Boolean))uploadedAssets.add(key);
      if(data.item.kind==='book')uploadedAssets.add(row.reading_id+':book');
    }
    profileLoading=false;persistStore();persistUploaded();mutationVersion++;
    render();
    if(dirtyReadings.size)scheduleCloudSync(0);else if(!localSaveFailed)setCloudStatus('Saved to your profile');
  } catch(error) {
    if(generation===accountGeneration){profileLoading=false;if(!localSaveFailed)setCloudStatus('Saved on this device · sync paused');if(!background){notify(error.message || 'Your profile could not be loaded.');render();}}
  }
}

/* Handwriting is read from the account and kept in memory. If it cannot be read, everything else still works. */
async function loadInk(ids=null) {
  if(!account)return;
  const generation=accountGeneration;
  try {
    const rows=await cloud.ink(ids || !inkSince ? '' : new Date(inkSince-10000).toISOString(),ids);
    if(generation!==accountGeneration)return;
    if(!ids)for(const row of rows)inkSince=Math.max(inkSince,Date.parse(row.updated_at) || 0);
    const changed=mergeInk(ink,rows,inkLoaded,Date.now());
    if(!ids)inkLoaded=true;
    if(changed.size)studio.inked(changed);
  } catch(error) { console.warn('Handwriting could not be loaded.',error); }
}
function watchInk() {
  stopInk?.();const generation=accountGeneration,here=callback=>value=>{if(generation===accountGeneration)callback(value);};
  stopInk=cloud.watchInk(account.id,here(id=>{inkIDs.add(id);clearTimeout(inkTimer);inkTimer=setTimeout(()=>{const ids=[...inkIDs];inkIDs.clear();loadInk(ids);},40);}),
    here(up=>{inkLive=up;if(up)loadInk();}));
}
// Without the live connection, look again every few seconds while the page is in view.
setInterval(()=>{if(account && !inkLive && document.visibilityState==='visible')loadInk();},8000);

async function refreshProfile() {
  if(!account || refreshing || document.visibilityState==='hidden' || transferBusy)return;
  loadInk();
  refreshing=true;
  try {await flushCloudSync();if(account)await loadProfile(account.id,accountGeneration,true);}
  finally {refreshing=false;}
}

function switchAccount(user) {
  if (authReady && account?.id === user?.id) return profileLoadPromise;
  const hadAccount = Boolean(account);
  flushProgress();studio.finishEdit();studio.unmount();
  $('#app').innerHTML = '';   // nothing of one account stays on screen for the next
  const generation = ++accountGeneration;
  stopInk?.();stopInk = null;clearTimeout(inkTimer);inkIDs.clear();ink = new Map();inkSince = 0;inkLoaded = inkLive = false;
  clearTimeout(syncTimer);
  for (const url of assetURLs.values()) URL.revokeObjectURL(url);
  assetURLs.clear();
  closeModal();
  authReady = true;
  account = user;
  profileLoading = Boolean(user);
  activeStoreKey = user ? accountStoreKey(user.id) : STORE_KEY;
  store = readStore(activeStoreKey);
  dirtyReadings = user ? loadSet(dirtyStoreKey(user.id)) : new Set();
  uploadedAssets = user ? loadSet(uploadedStoreKey(user.id)) : new Set();
  changeVersions.clear();
  revisions=new Map(Object.entries(store._sync?.revisions || {}));
  for(const id of store._sync?.pending || [])dirtyReadings.add(id);
  bases.clear();
  if(user)for(const {id} of store.readings){const base=dirtyReadings.has(id) ? store._sync?.bases?.[id] : inStore(id);if(base)keepBase(id,base);}
  localSaveFailed=false;retryDelay=2000;pendingRestore=null;hideToast();
  searchSnapshots.clear();indexingIDs.clear();indexingErrors.clear();snapshotErrors.clear();loadingSnapshots.clear();mutationVersion++;
  cloudStatus = user ? 'Loading your profile…' : 'Saved in this browser';
  if (!user && pendingClipURL) document.documentElement.dataset.kornuClipState = 'auth-required';
  // A link to a reading survives signing in, but never carries over to another account.
  if (hadAccount) history.replaceState(null, '', location.pathname + location.search);
  render();
  if (user) { loadInk();watchInk(); }
  profileLoadPromise = user ? loadProfile(user.id, generation).then(() => { if (clipReady) importPendingClip(); }) : Promise.resolve();
  return profileLoadPromise;
}

function hasGuestLibrary() {
  const guest = readStore(STORE_KEY);
  return guest.readings.some((item) => item.source !== 'Kornu sample') || guest.marks.length ||
    Object.keys(guest.articleNotes || {}).length || Object.keys(guest.progress || {}).length;
}

function accountModal() {
  if (!cloud.configured) {
    showModal(`<button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Make this space yours.</h2><p>Google sign-in needs a Kornu cloud project. The app is ready to connect once its Supabase URL, publishable key, and Google provider are set up.</p><div class="modal-actions"><button class="primary-button" data-action="close-modal">Keep reading here</button></div>`);
    return;
  }
  if (!account) {
    showModal(`<button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Take your readings with you.</h2><p>Sign in to save articles, images, highlights, notes, and reading progress to your private profile.</p><div class="modal-actions"><button class="outline-button" data-action="close-modal">Not now</button><button class="primary-button" data-action="sign-in-google">Continue with Google ${icon('arrow', 16)}</button></div><div class="modal-footnote">Your current browser library stays here until you choose to copy it into your profile.</div>`);
    return;
  }
  const savedIDs = new Set(visibleReadings().map(item => item.id));
  const saved = savedIDs.size;
  const marks = store.marks.filter(mark => savedIDs.has(mark.readingID)).length;
  showModal(`<button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><div class="profile-identity"><span class="account-avatar profile-avatar" aria-hidden="true">${esc(profileInitials())}</span><div><h2>${esc(profileName())}</h2><p>${esc(account.email || '')}</p></div></div><div class="profile-save-state"><span class="profile-state-dot"></span><span data-cloud-status>${esc(cloudStatus)}</span></div><div class="profile-stats"><div><strong>${saved}</strong><span>Saved article${saved === 1 ? '' : 's'}</span></div><div><strong>${marks}</strong><span>Mark${marks === 1 ? '' : 's'} & notes</span></div></div>${hasGuestLibrary() ? `<button class="profile-import" data-action="copy-browser-library">Copy this browser's library into my profile ${icon('arrow', 16)}</button>` : ''}<div class="profile-footer"><button data-action="sign-out">Sign out</button><button class="primary-button" data-action="close-modal">Done</button></div>`);
}

async function copyBrowserLibrary() {
  if(!account || transferBusy)return;
  transferBusy=true;const generation=accountGeneration,guard=accountGuard(generation),version=mutationVersion;
  try {
    const guest=readStore(STORE_KEY);
    const incoming=await createBackup(guest,{snapshot:getSnapshot,asset:getAsset,book:getBook,guard});guard();
    const current=await archiveCurrent({tolerateMissing:true});guard();
    const plan=await planRestore(validateBackup(incoming,safeRestoreHTML),current);guard();
    await installCopies(plan.entries,generation,version);guard();closeModal();render();scheduleCloudSync(0);notify(`${plan.entries.length} readings copied. Existing work preserved.`);
  } catch(error){if(generation===accountGeneration)notify(error.message || 'The browser library could not be copied.');}
  finally{transferBusy=false;}
}

async function indexLibrary() {
  const generation=accountGeneration,guard=accountGuard(generation);
  const pending=store.readings.filter(item=>item.kind!=='book' && item.snapshotStored && !searchSnapshots.has(item.id) && !indexingIDs.has(item.id) && !indexingErrors.has(item.id));
  pending.forEach(item=>indexingIDs.add(item.id));
  for(let at=0;at<pending.length;at+=8) {
    await Promise.all(pending.slice(at,at+8).map(async item=>{
      try {const snapshot=await localSnapshot(item.id);guard();if(!snapshot)throw new Error('Missing snapshot');searchSnapshots.set(item.id,snapshot);}
      catch {if(generation===accountGeneration)indexingErrors.add(item.id);}
      finally {if(generation===accountGeneration)indexingIDs.delete(item.id);}
    }));
    if(generation!==accountGeneration)return;
    studio.update();
  }
}

const LIFECYCLE = {
  keep:['keptAt',true,'Moved to Reading now.'], archive:['archivedAt',true,'Reading archived.'], unarchive:['archivedAt',false,'Moved out of the Archive.'],
  trash:['trashedAt',true,'Moved to Trash.'], restore:['trashedAt',false,'Reading restored.']
};
function moveReading(id,action) {
  const item=store.readings.find(item=>item.id===id),[key,on,message]=LIFECYCLE[action];if(!item)return;
  const before=item[key] || null,generation=accountGeneration;
  item[key]=on?new Date().toISOString():null;
  save(id);closeModal();render();
  notify(message,()=>{
    const current=store.readings.find(item=>item.id===id);if(generation!==accountGeneration || !current)return;
    if(key==='keptAt' && !before)delete current.keptAt;else current[key]=before;
    save(id);render();notify('Library change undone.');
  });
}

async function hydrateReading(id) {
  const item=store.readings.find(entry=>entry.id===id);
  if(!item?.snapshotStored || loadingSnapshots.has(id))return;
  const known=textFor(item);
  if(known && (known.blocks || []).every(block=>!block.assetKey || assetURLs.has(block.assetKey)))return;
  loadingSnapshots.add(id);
  const generation=accountGeneration,guard=accountGuard(generation),userID=account?.id;
  try {
    let snapshot=known || await localSnapshot(id);guard();
    if(!snapshot && userID){const rows=await cloud.readings();guard();snapshot=rows.find(row=>row.reading_id===id)?.data?.snapshot;if(snapshot){await putSnapshot(`account:${userID}:snapshot:${id}`,snapshot);guard();}}
    if(!snapshot)throw new Error('The article text is unavailable on this device. Reconnect and try again. Your notes remain saved.');
    snapshotErrors.delete(id);
    // Text appears before saved images finish loading.
    if(!known){searchSnapshots.set(id,snapshot);studio.update();}
    const keys=[...new Set((snapshot.blocks || []).map(block=>block.assetKey).filter(Boolean))];
    await Promise.all(keys.map(async key=>{
      if(assetURLs.has(key))return;
      try{const blob=await savedAsset(key);guard();if(blob)assetURLs.set(key,URL.createObjectURL(blob));}
      catch{/* A failed image keeps its placeholder; it never discards the saved text. */}
    }));
  } catch(error){if(generation===accountGeneration)snapshotErrors.set(id,error.message || 'Could not load the saved copy.');}
  finally{if(generation===accountGeneration){loadingSnapshots.delete(id);if(snapshotErrors.has(id))studio.update();else studio.imagesReady(id);}}
}

// Progress is saved a moment after you stop scrolling, and at once when you leave the page.
function setProgress(id,value) {
  if(progressID && progressID!==id)flushProgress();
  store.progress[id]=value;progressID=id;clearTimeout(progressTimer);
  if(value>=100)flushProgress();else progressTimer=setTimeout(flushProgress,400);
}
function flushProgress() { clearTimeout(progressTimer);const id=progressID;progressID=null;if(id && store.readings.some(item=>item.id===id))save(id); }

function render() {
  if (!cloud.configured || !authReady || !account) { studio.unmount();const view = accessView();if (view !== shownAccess || !$('#app .access')) $('#app').innerHTML = view;shownAccess = view;return; }
  if (!$('#world')) studio.mount($('#app'));
  studio.update();
  indexLibrary();
}

let modalOrigin=null;
function showModal(html, className = '') {
  closeDefinition();
  modalOrigin=document.activeElement;
  $('#modal-root').innerHTML = `<div class="modal-backdrop"><div class="modal ${className}" role="dialog" aria-modal="true" tabindex="-1">${html}</div></div>`;
  $('#app').inert=true;
  const heading=$('.modal h2');if(heading){heading.id='modal-title';$('.modal').setAttribute('aria-labelledby','modal-title');}
  ($('.modal input, .modal textarea') || $('.modal button') || $('.modal'))?.focus({preventScroll:true});
}
function closeModal() { $('#modal-root').innerHTML = '';$('#app').inert=false;pendingRestore=null;if(modalOrigin?.isConnected)modalOrigin.focus({preventScroll:true});modalOrigin=null; }

function closeDefinition(resume = false) {
  definitionRequest?.abort();definitionRequest = null;
  const bubble = $('#word-definition');if (!bubble || bubble.hidden) return;
  bubble.hidden = true;
  if (resume && definitionAnchor?.element?.isConnected) {
    const origin = definitionAnchor.element;
    if (!origin.hasAttribute('tabindex')) origin.tabIndex=-1;
    origin.focus({preventScroll:true});
  }
}

function positionDefinition() {
  const bubble = $('#word-definition');if (bubble.hidden || !definitionAnchor) return;
  const rect = definitionAnchor.range?.getBoundingClientRect() || definitionAnchor.element.getBoundingClientRect();
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
  const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
  bubble.style.maxHeight = Math.max(80,Math.min(420,height - 24)) + 'px';
  const bounds = bubble.getBoundingClientRect();
  bubble.style.left = Math.max(left+12,Math.min(left+width-bounds.width-12,rect.left+(rect.width-bounds.width)/2))+'px';
  const above = rect.top-bounds.height-10;
  bubble.style.top = Math.max(top+12,Math.min(top+height-bounds.height-12,above>=top+12 ? above : rect.bottom+10))+'px';
}

async function showDefinition(text) {
  const word = dictionaryWord(text);if (!word || !definitionAnchor) return;
  closeDefinition();definitionCurrentWord=word;
  const request = new AbortController();definitionRequest=request;
  const bubble = $('#word-definition');
  bubble.innerHTML = `<header><div><span class="definition-label">English dictionary</span><h2 id="definition-word">${esc(word)}</h2></div><button data-close-definition aria-label="Close definition">${icon('close',18)}</button></header><div class="definition-body" aria-live="polite" aria-busy="true"><p role="status">Looking up this word…</p></div><footer>Via <a href="https://dictionaryapi.dev/" target="_blank" rel="noopener noreferrer">Free Dictionary API</a><span>Only this word is sent for lookup.</span></footer>`;
  bubble.hidden=false;positionDefinition();bubble.querySelector('button').focus({preventScroll:true});
  try {
    const result = await lookupDefinition(word,{signal:request.signal});
    if (definitionRequest !== request || request.signal.aborted) return;
    const body = bubble.querySelector('.definition-body');
    body.innerHTML = result.meanings.length ? `${result.phonetic ? `<p class="definition-phonetic">${esc(result.phonetic)}</p>` : ''}<ol>${result.meanings.map(meaning => `<li><span class="definition-part">${esc(meaning.partOfSpeech)}</span><p>${esc(meaning.definition)}</p>${meaning.example ? `<blockquote>${esc(meaning.example)}</blockquote>` : ''}</li>`).join('')}</ol><p class="definition-source"><a href="https://en.wiktionary.org/wiki/${encodeURIComponent(word)}" target="_blank" rel="noopener noreferrer">Wiktionary</a>${result.license ? ` · <a href="${esc(result.license.url)}" target="_blank" rel="noopener noreferrer">${esc(result.license.name)}</a>` : ''}</p>` : '<p>No English definition found. Try selecting the base form of the word.</p>';
    body.setAttribute('aria-busy','false');positionDefinition();
  } catch {
    if (definitionRequest !== request || request.signal.aborted) return;
    const body = bubble.querySelector('.definition-body');
    body.innerHTML='<p>Couldn’t reach the dictionary. Check your connection and try again.</p><button class="definition-retry" data-retry-definition>Try again</button>';
    body.setAttribute('aria-busy','false');positionDefinition();
  }
}

async function importLink(url, existingID = null, fromClip = false) {
  const generation=accountGeneration,guard=accountGuard(generation);
  if (existingID && (store.readings.find(item=>item.id===existingID)?.snapshotStored || marksFor(existingID).length || store.articleNotes[existingID])) {
    existingID = null;
    notify('Making a new copy so your existing marks stay in place.');
  }
  let item = existingID ? store.readings.find((entry) => entry.id === existingID) : null;
  if (!item) {
    item = { id: uid(), title: 'New reading', source: new URL(url).hostname.replace(/^www\./, ''), subtitle: '', url, status: 'preparing', issue: '', savedAt: new Date().toISOString(), paragraphs: [], images: [] };
    store.readings.unshift(item);
  }
  item.status = 'preparing'; item.issue = ''; save(item.id); studio.saving(item.id); render();
  if (fromClip) document.documentElement.dataset.kornuClipState = 'capturing';
  try {
    const response = await fetch('/api/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
    const data = await response.json();guard();
    if (!response.ok) throw new Error(data.error || 'Import failed.');
    if (existingID && account) {
      for (const key of uploadedAssets) if (key.startsWith(`${item.id}:image:`)) uploadedAssets.delete(key);
      persistUploaded();
    }
    const blocks = data.blocks || [];
    const pictures = blocks.filter((block) => block.kind === 'image');
    if (fromClip) document.documentElement.dataset.kornuClipState = 'images';
    let cursor = 0, failed = 0, coverAssetKey = null;
    async function worker() {
      while (cursor < pictures.length) {
        const index = cursor++;
        const picture = pictures[index];
        const key = `${item.id}:image:${index}`;
        try {
          const assetResponse = await fetch('/api/asset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: picture.url }) });
          if (!assetResponse.ok) throw new Error('Image unavailable.');
          const blob = await assetResponse.blob();guard();
          await writeAsset(key, blob);guard();
          picture.assetKey = key;
          assetURLs.set(key, URL.createObjectURL(blob));
          if (!coverAssetKey) coverAssetKey = key;
        } catch { failed++; }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, pictures.length) }, worker));guard();
    const snapshot={id:item.id,paragraphs:data.paragraphs,blocks,images:data.images,wordCount:data.wordCount};
    await writeSnapshot(item.id,snapshot);guard();searchSnapshots.set(item.id,snapshot);
    const issue = [data.warning, failed ? `${failed} image${failed === 1 ? '' : 's'} could not be saved for offline reading.` : ''].filter(Boolean).join(' ');
    Object.assign(item, {
      title: data.title, source: data.source, subtitle: data.subtitle, byline: data.byline,
      url: data.url, paragraphs: data.paragraphs, blocks, images: data.images,
      wordCount: data.wordCount, snapshotStored: true, coverAssetKey,
      status: data.warning?.startsWith('Only an opening preview') ? 'needsReview' : 'ready', issue
    });
    notify(item.status === 'ready' ? `Saved “${item.title.length > 48 ? item.title.slice(0, 47).trimEnd() + '…' : item.title}”.` : 'Only a preview was found.', studio.reading() ? () => studio.openReading(item.id) : null, 'Open');
  } catch (error) { if(generation!==accountGeneration)return;item.status = 'needsReview'; item.issue = error.message || 'Import failed.'; notify('This link needs review.'); }
  save(item.id); render();
  if (fromClip) {
    document.documentElement.dataset.kornuClipReadingId = item.id;
    document.documentElement.dataset.kornuClipIssue = item.issue || '';
    const finalState = item.status === 'ready' ? 'saved' : 'review';
    if (account) {
      clipPendingSync = { id: item.id, state: finalState };
      document.documentElement.dataset.kornuClipState = 'syncing';
    } else document.documentElement.dataset.kornuClipState = finalState;
  }
}

function importPendingClip() {
  if (!clipReady || !pendingClipURL) return;
  if (!account) {
    document.documentElement.dataset.kornuClipState = 'auth-required';
    return;
  }
  const rawURL = pendingClipURL;
  pendingClipURL = null;
  sessionStorage.removeItem('kornu.pendingClip');
  if (location.hash.startsWith('#/clip?')) { history.replaceState(null, '', '#/library');studio.route(); }
  let url;
  try {
    url = new URL(rawURL);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid article link.');
  } catch { document.documentElement.dataset.kornuClipState = 'invalid'; notify('This clip does not contain a valid article link.'); return; }
  const existing = store.readings.find((item) => item.url === url.href && !item.id.startsWith('sample-'));
  if (existing) {
    if(existing.trashedAt){document.documentElement.dataset.kornuClipState='review';document.documentElement.dataset.kornuClipReadingId=existing.id;document.documentElement.dataset.kornuClipIssue='This reading is in Trash. Restore it in Kornu.';history.replaceState(null,'','#/trash');studio.route();notify('That reading is in your Trash. Restore it to read it.');return;}
    studio.openReading(existing.id);
    document.documentElement.dataset.kornuClipReadingId = existing.id;
    document.documentElement.dataset.kornuClipIssue = existing.issue || '';
    document.documentElement.dataset.kornuClipState = existing.status === 'ready' ? 'saved' : 'review';
    notify('Already in your library.');
    return;
  }
  importLink(url.href, null, true);
}

function downloadText(filename,text,type='text/plain') {
  const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function copyMark(id) {
  const mark=store.marks.find(mark=>mark.id===id),item=store.readings.find(item=>item.id===mark?.readingID);
  if(!item)return;
  const content=notesMarkdown([item],[mark],{});
  try {await navigator.clipboard.writeText(content);notify('Quote and note copied.');}
  catch {showModal(`<button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Copy your passage</h2><label for="copy-passage">Quote, thought, and source</label><textarea id="copy-passage" rows="10" readonly>${esc(content)}</textarea>`);$('#copy-passage')?.select();}
}
async function copyText(text) {
  try {await navigator.clipboard.writeText(text);notify('Copied.');}
  catch {notify('Couldn’t copy. Select the text and copy it from the browser menu.');}
}
function exportNotes(id) {
  const items=visibleReadings().filter(item=>item.id===id),marks=marksFor(id);
  if(!items.length || (!marks.length && !store.articleNotes[id])){notify('There are no notes to export.');return;}
  downloadText('kornu-reading-notes.md',notesMarkdown(items,marks,store.articleNotes),'text/markdown');
}
// Exports exactly what the Notebook is showing.
function exportMarks(entries) {
  if(!entries.length){notify('There are no notes to export.');return;}
  const items=[...new Set(entries.map(entry=>entry.it))],marks=entries.filter(entry=>!entry.m.article).map(entry=>entry.m);
  const notes=Object.fromEntries(entries.filter(entry=>entry.m.article).map(entry=>[entry.it.id,entry.m.note]));
  downloadText('kornu-notebook.md',notesMarkdown(items,marks,notes),'text/markdown');
}

async function archiveCurrent({onlyID=null,tolerateMissing=false}={}) {
  const guard=accountGuard(),captured=structuredClone(compactStore());
  if(onlyID){captured.readings=captured.readings.filter(item=>item.id===onlyID);captured.marks=captured.marks.filter(mark=>mark.readingID===onlyID);}
  const userID=account?.id;
  let remoteRows;
  return createBackup(captured,{
    guard,tolerateMissing,
    snapshot:async id=>{
      const key=userID?`account:${userID}:snapshot:${id}`:id;
      let snapshot=await getSnapshot(key);guard();
      if(!snapshot && userID){remoteRows ||= await cloud.readings();guard();snapshot=remoteRows.find(row=>row.reading_id===id)?.data?.snapshot;if(snapshot){await putSnapshot(key,snapshot);guard();}}
      return snapshot;
    },asset:savedAsset,book:savedBook
  });
}
async function backup() {
  if(transferBusy)return;
  transferBusy=true;const generation=accountGeneration;
  notify('Preparing a complete backup…');
  try {
    await profileLoadPromise;accountGuard(generation)();
    const archive=await archiveCurrent();accountGuard(generation)();
    downloadText(`kornu-backup-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify(archive),'application/json');
    notify('Complete backup downloaded.');
  } catch(error){if(generation===accountGeneration)notify(error.message || 'The backup could not be prepared.');}
  finally{transferBusy=false;}
}
function safeRestoreHTML(html,paragraph) {
  const clean=sanitizeReadingHTML(html,document),template=document.createElement('template');template.innerHTML=clean;
  return typeof paragraph==='string' && template.content.textContent!==paragraph?esc(paragraph):clean;
}
async function prepareRestore(file) {
  if(!file || transferBusy)return;
  transferBusy=true;const generation=accountGeneration,guard=accountGuard(generation);
  try {
    await profileLoadPromise;guard();
    const version=mutationVersion;
    if(file.size>MAX_BACKUP_BYTES)throw new Error('Choose a backup smaller than 250 MB.');
    const raw=await file.text();guard();
    let parsed;try{parsed=JSON.parse(raw);}catch{throw new Error('This file is not a readable JSON backup.');}
    const incoming=validateBackup(parsed,safeRestoreHTML);
    const current=await archiveCurrent({tolerateMissing:true});guard();
    const plan=await planRestore(incoming,current);guard();
    if(mutationVersion!==version)throw new Error('Your library changed while preparing the restore. Choose the backup again.');
    pendingRestore={...plan,generation,version};
    const {added,changed,identical}=plan.counts;
    showModal(`<button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Bring your readings back.</h2><p>Your existing readings and notes will stay intact.</p><dl class="restore-summary"><div><dt>New readings</dt><dd>${added}</dd></div><div><dt>Changed versions kept separately</dt><dd>${changed}</dd></div><div><dt>Identical readings skipped</dt><dd>${identical}</dd></div></dl><p>Restored readings will be saved to this profile. Archive and Trash states are preserved.</p><div class="modal-actions"><button class="outline-button" data-action="close-modal">Cancel</button><button class="primary-button" data-action="confirm-restore" ${plan.entries.length?'':'disabled'}>Restore ${plan.entries.length} reading${plan.entries.length===1?'':'s'}</button></div>`);
  } catch(error){if(generation===accountGeneration){pendingRestore=null;showModal(`<button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Could not prepare this backup.</h2><p>${esc(error.message)}</p><p>Your library has not changed.</p>`);}}
  finally{transferBusy=false;}
}
async function installCopies(entries,generation,version,ensureActive=()=>{}) {
  const guard=accountGuard(generation),userID=account?.id;
  if(!userID)throw new Error('Sign in before restoring readings.');
  const prefix=`account:${userID}:`;
  const staged=entries.map(entry=>({...entry,assets:entry.assets.map(asset=>({...asset,blob:decodeFile(asset.data)})),book:entry.book?{...entry.book,blob:decodeFile(entry.book.data,true)}:null}));
  let installed=false;
  try {
    guard();ensureActive();await stageRestoreFiles(staged,prefix);guard();ensureActive();
    if(mutationVersion!==version)throw new Error('Your library changed. Prepare the restore again; nothing has been replaced.');
    const next={...store,readings:[...entries.map(entry=>entry.item),...store.readings],marks:[...store.marks,...entries.flatMap(entry=>entry.marks)],articleNotes:{...store.articleNotes},progress:{...store.progress}};
    const pending=new Set(dirtyReadings);
    for(const entry of entries){pending.add(entry.item.id);next.articleNotes[entry.item.id]=entry.articleNote;next.progress[entry.item.id]=entry.progress;}
    // Single metadata write is the commit point; files are already durable and identities are fresh.
    localStorage.setItem(activeStoreKey,JSON.stringify({readings:next.readings.map(compactItem),marks:next.marks,articleNotes:next.articleNotes,progress:next.progress,_sync:{pending:[...pending],revisions:Object.fromEntries(revisions)}}));
    store=next;dirtyReadings=pending;localSaveFailed=false;mutationVersion++;installed=true;
    for(const entry of entries){changeVersions.set(entry.item.id,1);if(entry.snapshot)searchSnapshots.set(entry.item.id,entry.snapshot);}
    persistPending();return entries;
  } finally {if(!installed)await discardRestoreFiles(staged,prefix).catch(()=>{});}
}
async function confirmRestore() {
  if(!pendingRestore || transferBusy)return;
  transferBusy=true;const plan=pendingRestore;
  const button=$('[data-action="confirm-restore"]');if(button){button.disabled=true;button.textContent='Restoring…';}
  try {
    await installCopies(plan.entries,plan.generation,plan.version,()=>{if(pendingRestore!==plan)throw new Error('Restore cancelled.');});accountGuard(plan.generation)();pendingRestore=null;
    closeModal();history.replaceState(null,'','#/library');studio.route();render();scheduleCloudSync(0);
    notify(`${plan.entries.length} reading${plan.entries.length===1?'':'s'} restored. Existing work preserved.`);
  } catch(error){if(plan.generation===accountGeneration && pendingRestore===plan){pendingRestore=null;showModal(`<button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Restore stopped safely.</h2><p>${esc(error.message)}</p><p>Your existing library is intact.</p>`);}}
  finally{transferBusy=false;}
}

async function preserveConflict(id,result,generation) {
  const guard=accountGuard(generation),version=mutationVersion,editVersion=changeVersions.get(id) || 0;
  const archive=await archiveCurrent({onlyID:id});guard();
  const localFingerprint=await readingFingerprint(archive,id);guard();
  const remote=result.data;
  if(remote?.item?.id===id) {
    const remoteArchive={...archive,readings:[remote.item],snapshots:remote.snapshot?[remote.snapshot]:[],marks:remote.marks || [],articleNotes:{[id]:remote.articleNote || ''},progress:{[id]:remote.progress || 0}};
    const remoteFingerprint=await readingFingerprint(remoteArchive,id);guard();
    if(localFingerprint===remoteFingerprint && mutationVersion===version){revisions.set(id,result.revision);dirtyReadings.delete(id);persistStore();persistPending();return;}
  }
  const copy=cloneReading(archive,id,uid());copy.item.recoveredFrom={readingID:id,at:new Date().toISOString()};
  await installCopies([copy],generation,version);guard();
  // Move an open editor onto its preserved copy before installing the other device's snapshot.
  studio.relocate(id,copy.item.id);
  if(remote?.item?.id===id) {
    if(remote.snapshot){await putSnapshot(`account:${account.id}:snapshot:${id}`,remote.snapshot);guard();searchSnapshots.set(id,remote.snapshot);}
    if((changeVersions.get(id) || 0)===editVersion){
      const at=store.readings.findIndex(item=>item.id===id);store.readings[at]=remote.item;
      keepBase(id,remote);store.marks=store.marks.filter(mark=>mark.readingID!==id).concat(remote.marks || []);
      store.progress[id]=remote.progress || 0;store.articleNotes[id]=remote.articleNote || '';dirtyReadings.delete(id);
      revisions.set(id,result.revision);
    }
  } else {dirtyReadings.delete(id);revisions.delete(id);}
  persistStore();persistPending();render();
  notify('Another device changed this reading. Both versions have been kept.');
}

function setTheme(next) {
  appearance = next;document.documentElement.dataset.theme = next;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',next === 'dark' ? '#141310' : '#f4f3f0');
  try { localStorage.setItem('kornu.appearance.v1',next); } catch { notify('Appearance changed for this visit only.'); }
}

function showShortcuts() {
  const mod = /Mac|iP/.test(navigator.platform) ? '⌘' : 'Ctrl', keys = list => list.split(' ').map(key => `<kbd>${key}</kbd>`).join('');
  const rows = list => `<dl>${list.map(([label,combo]) => `<div><dt>${label}</dt><dd>${keys(combo)}</dd></div>`).join('')}</dl>`;
  showModal(`<button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Keyboard shortcuts</h2><div class="shortcuts"><section><h3>Reading</h3>${rows([['Step through sentences','↑ ↓'],['Select several','⇧ ↓'],['Highlight','1 2 3'],['Underline','4'],['Write a note','Just&nbsp;type'],['Remove the mark','⌫'],['Undo',`${mod} Z`],['Next or previous reading','] ['],['Text size','+ −'],['Back to the list','Esc']])}</section><section><h3>Library</h3>${rows([['Move','↑ ↓'],['Open','↵'],['Keep','M'],['Archive','E'],['Inbox','G I'],['Reading now','G R'],['Library','G L'],['Notebook','G N']])}<h3>Everywhere</h3>${rows([['Find or save',`${mod} K`],['Save a link',`${mod} V`],['This list','?']])}</section></div>`,'wide');
}

document.addEventListener('click', event => {
  const target = event.target.closest('[data-close-definition],[data-retry-definition],[data-action]');
  if (!target) { if (event.target.classList.contains('modal-backdrop')) closeModal();return; }
  if (target.hasAttribute('data-close-definition')) return closeDefinition(true);
  if (target.hasAttribute('data-retry-definition')) return showDefinition(definitionCurrentWord);
  const action = target.dataset.action;
  if (action === 'toast-action') runToast();
  else if (action === 'account') accountModal();
  else if (action === 'theme') setTheme(appearance === 'dark' ? 'light' : 'dark');
  else if (action === 'shortcuts') showShortcuts();
  else if (action === 'sign-in-google') cloud.signIn().catch((error) => notify(error.message || 'Google sign-in could not start.'));
  else if (action === 'sign-out') cloud.signOut().then(() => { closeModal(); switchAccount(null); }).catch((error) => notify(error.message || 'Sign out failed.'));
  else if (action === 'copy-browser-library') copyBrowserLibrary();
  else if (action === 'close-modal') closeModal();
  else if (action === 'backup') { studio.finishEdit();backup(); }
  else if (action === 'restore-backup') { closeModal();$('#backup-file').value = '';$('#backup-file').click(); }
  else if (action === 'confirm-restore') confirmRestore();
  else if (action === 'retry-sync') { retryDelay = 2000;indexingErrors.clear();refreshProfile(); }
});
$('#backup-file').addEventListener('change', event => prepareRestore(event.target.files?.[0]));
document.addEventListener('pointerdown', event => { if (!event.target.closest('#word-definition')) closeDefinition(); }, {capture:true});
document.addEventListener('focusin', event => { if (!event.target.closest('#word-definition')) closeDefinition(); });
// Registered before the studio's own keys, so an open dialog always gets the first say.
document.addEventListener('keydown', event => {
  if (event.isComposing) return;
  const modal = $('.modal');
  if (event.key === 'Escape') {
    if (!$('#word-definition').hidden) { event.preventDefault();closeDefinition(true); }
    else if (modal) { event.preventDefault();closeModal(); }
    return;
  }
  if (!modal || event.key !== 'Tab') return;
  const controls = [...modal.querySelectorAll('button,input,textarea,select,a[href]')].filter(control => !control.disabled && !control.hidden), first = controls[0], last = controls.at(-1);
  if (!modal.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) { event.preventDefault();(event.shiftKey ? last : first)?.focus(); }
});
window.addEventListener('online',()=>{retryDelay=2000;refreshProfile();});
window.addEventListener('focus',refreshProfile);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshProfile();else flushProgress();});
window.addEventListener('pagehide',flushProgress);
window.addEventListener('resize',positionDefinition);
window.visualViewport?.addEventListener('resize',positionDefinition);
window.visualViewport?.addEventListener('scroll',positionDefinition);
window.addEventListener('hashchange', () => {
  const clip = clipFromHash();
  if (clip) { pendingClipURL = clip;sessionStorage.setItem('kornu.pendingClip', clip); }
  else studio.route();
  importPendingClip();
});

studio = createStudio({win:window, host:{
  uid,
  item:id => store.readings.find(item => item.id === id && item.kind !== 'book'),
  readings:() => store.readings.filter(item => item.kind !== 'book'),
  text:textFor, minutes, marksFor,
  marks:() => store.marks,
  ink:id => inkOn(ink,id),
  marked:() => new Set([...store.marks.map(mark => mark.readingID),...[...ink.keys()].filter(id => inkOn(ink,id).length)]),
  articleNote:id => store.articleNotes[id] || '',
  progress:id => store.progress[id] || 0,
  profile:() => ({id:account?.id || 'guest',name:profileName(),initials:profileInitials()}),
  status:() => cloudStatus,
  loading:() => profileLoading,
  indexing:() => indexingIDs.size > 0,
  error:id => snapshotErrors.get(id) || '',
  assetURL:key => assetURLs.get(key),
  cleanHTML:html => sanitizeReadingHTML(html,document),
  ensure:hydrateReading,
  reopen(id) { snapshotErrors.delete(id);indexingErrors.delete(id);hydrateReading(id);studio.update(); },
  putMark(mark) { const at = store.marks.findIndex(entry => entry.id === mark.id);if (at < 0) store.marks.push(mark);else store.marks[at] = mark;save(mark.readingID); },
  dropMark(id) { const mark = store.marks.find(entry => entry.id === id);if (!mark) return;store.marks = store.marks.filter(entry => entry !== mark);save(mark.readingID); },
  setArticleNote(id,note) { if ((store.articleNotes[id] || '') === note) return;store.articleNotes[id] = note;save(id); },
  setProgress, leave:flushProgress, lifecycle:moveReading,
  find(url) { let href = url;try { href = new URL(url).href; } catch { /* Reported when saving. */ }return store.readings.find(item => (item.url === url || item.url === href) && !item.id.startsWith('sample-')); },
  save(url,id = null) { try { url = new URL(url).href; } catch { notify('That isn’t a web address.');return; }importLink(url,id); },
  toast:notify,
  toastUndo() { if (toastAction?.label !== 'Undo') return false;runToast();return true; },
  copyMark, copyText, exportNotes, exportMarks,
  define(word,range,element) { definitionAnchor = {range,element};showDefinition(word); },
  closeDefinition, setTheme, shortcuts:showShortcuts,
  blocked:event => Boolean(event?.defaultPrevented || $('.modal') || event?.target.closest?.('#word-definition'))
}});

setTheme(appearance);
render();
if (cloud.configured) {
  cloud.onAuthChange((user) => switchAccount(user));
  cloud.session().then((session) => switchAccount(session?.user || null)).then(() => { clipReady = true; importPendingClip(); })
    .catch((error) => {
      authReady = true;
      clipReady = true;
      render();
      profileLoadPromise.then(importPendingClip);
      notify(error.message || 'Your account could not be opened.');
    });
}
