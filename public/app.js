import { icon } from './icons.js';
import { putSnapshot, getSnapshot, putAsset, getAsset, putBook, getBook, stageRestoreFiles, discardRestoreFiles } from './storage.js';
import { cloud } from './cloud.js';
import { inspectBook, openBook } from './book.js';
import {readingOutline,markFitsParagraph,captureReaderPosition,restoreReaderPosition} from './reader-model.js';
import {dictionaryWord,lookupDefinition} from './dictionary.js';
import {collectionOf,findReading,matchesSearch,notesMarkdown,sanitizeReadingHTML} from './library.js';
import {createCommandBar,snippet} from './command.js';
import {createBackup,validateBackup,planRestore,cloneReading,readingFingerprint,decodeFile,MAX_BACKUP_BYTES} from './transfer.js';

let appearance = 'dark';
try { appearance = localStorage.getItem('kornu.appearance.v1') === 'light' ? 'light' : 'dark'; } catch {}
document.documentElement.dataset.theme = appearance;
let readerTextSize = 'standard';
let readerNotesFilter = 'all';
let notesListScroll = 0;
let notebookReturnID = null;
let selectionOrigin = null;
let removedMark = null;
let convertedMark = null;
let profileLoading = false;
let definitionAnchor = null;
let definitionRequest = null;
let definitionCurrentWord = null;
const readerPositions = new Map();
const notebookPosition = {y:0};
let libraryJourney = null;
let routedFromLibrary = false;
let lastRenderedView = null;
const warmingReadings = new Set();
let restoreNotebookPosition = false;
const readerScroller = () => document.querySelector('.product-reader #reading-paper');
const readerPositionKey = id => `kornu.reader-position.v1.${account?.id || 'guest'}.${id}`;

function rememberPosition() {
  const scroller = readerScroller();
  if (!scroller || !readerID || scroller.querySelector('.article-body[aria-busy=true]')) return;
  const position = captureReaderPosition(scroller);
  readerPositions.set(readerID,position);
  try { sessionStorage.setItem(readerPositionKey(readerID),JSON.stringify(position)); } catch {}
}

const STORE_KEY = 'kornu.web.v1';
const accountStoreKey = (id) => `${STORE_KEY}.account.${id}`;
const dirtyStoreKey = (id) => `${STORE_KEY}.pending.${id}`;
const uploadedStoreKey = (id) => `${STORE_KEY}.uploaded.${id}`;
const markNames = { highlight: 'Highlight', underline: 'Underline', note: 'Note' };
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
let collection = 'active';
let collectionUndo = null;
let pendingRestore = null;
let transferBusy = false;
let pendingSearchHit = null;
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
let arrivingClipID = null;
let clipPendingSync = null;
const changeVersions = new Map();
let view = location.hash.match(/^#\/(inbox|library|marks|reader)/)?.[1] || 'library';
let readerID = location.hash.match(/^#\/reader\/([^/]+)/)?.[1] || null;
let search = '';
let filter = 'all';
let notebookKind = 'all';
let showReaderMarks = false;
let annotationKind = null;
let focusReading = false;
let returnToReading = null;
let activePassageID = null;
let draftNoteID = null;
let selection = null;
let hoveredMark = null;
let openNoteID = null;
let toastTimer;
let progressTimer;
let lastRenderedReader = null;
let openInitialReaderAtTop = false;
let activeBookView = null;
let bookMountToken = 0;
const loadingSnapshots = new Set();
const snapshotErrors = new Map();
const assetURLs = new Map();
const snapshotCacheKey = (id) => account ? `account:${account.id}:snapshot:${id}` : id;
const assetCacheKey = (key) => account ? `account:${account.id}:asset:${key}` : key;
const localSnapshot = (id) => getSnapshot(snapshotCacheKey(id));
const writeSnapshot = (id, snapshot) => putSnapshot(snapshotCacheKey(id), snapshot);
const localAsset = (key) => getAsset(assetCacheKey(key));
const writeAsset = (key, blob) => putAsset(assetCacheKey(key), blob);
const bookCacheKey = (id) => account ? `account:${account.id}:book:${id}` : id;
const localBook = (id) => getBook(bookCacheKey(id));
const writeBook = (id, blob) => putBook(bookCacheKey(id), blob);

const $ = (selector, root = document) => root.querySelector(selector);
const esc = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const compactItem = (item) => {
  if (!item.snapshotStored) return item;
  const { blocks, paragraphs, images, ...metadata } = item;
  return metadata;
};
const persistedMarks = () => store.marks.filter(mark => mark.id !== draftNoteID || mark.note?.trim()).map(mark => convertedMark?.id === mark.id && !mark.note?.trim() ? convertedMark : mark);
const compactStore = () => ({ readings:store.readings.map(compactItem), marks:persistedMarks(), articleNotes:store.articleNotes, progress:store.progress, _sync:{pending:[...dirtyReadings],revisions:Object.fromEntries(revisions)} });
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
const reading = () => store.readings.find((item) => item.id === readerID);
// Book support is paused in this web preview. Preserve saved books for a later release.
const visibleReadings = () => store.readings.filter(item => item.kind !== 'book' && !item.trashedAt);
const activeReadings = () => visibleReadings().filter(item => !item.archivedAt);
const marksFor = (id) => store.marks.filter((mark) => mark.readingID === id).sort((a, b) => a.paragraphIndex - b.paragraphIndex || a.start - b.start);
const wordCount = (item) => item.wordCount || item.paragraphs?.join(' ').trim().split(/\s+/).length || 0;
const minutes = (item) => Math.max(1, Math.ceil(wordCount(item) / 220));
const day = (value) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(value));
const featureSource = (item) => item.coverAssetKey ? assetURLs.get(item.coverAssetKey) || null : item.kind === 'book' ? null : item.images?.[0]?.url || null;
const notify = (message) => {
  const toast = $('#toast'); toast.textContent = message; toast.classList.add('visible');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('visible'), 3200);
};

/* Motion: one set of timings for the whole app (see the motion tokens in spread.css). */
const cssEscape = value => globalThis.CSS?.escape ? globalThis.CSS.escape(String(value)) : String(value).replace(/["\\]/g, '\\$&');
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let forceArrive = false, returningID = null, settledNoteID = null;
// Page changes run as a view transition: a cover grows into the open page, and the page settles back onto its cover.
function transitionView(update, from, to, fromID, toID) {
  if (typeof document.startViewTransition !== 'function' || reducedMotion()) { update();return; }
  const root = document.documentElement, named = [];
  const name = (element) => { if (element) { element.style.viewTransitionName = 'kornu-sheet';named.push(element); } };
  root.dataset.vt = to === 'reader' && from !== 'reader' ? 'open' : from === 'reader' && to !== 'reader' ? 'close' : 'swap';
  if (root.dataset.vt === 'open') name(document.querySelector(`.cover[data-open="${cssEscape(toID || '')}"],.line[data-open="${cssEscape(toID || '')}"]`));
  const transition = document.startViewTransition(() => {
    named.splice(0).forEach(element => { element.style.viewTransitionName = ''; });
    update();
    if (root.dataset.vt === 'close' && fromID) {
      const cover = document.querySelector(`.cover[data-open="${cssEscape(fromID)}"],.line[data-open="${cssEscape(fromID)}"]`);
      if (cover && cover.getBoundingClientRect().bottom > 0 && cover.getBoundingClientRect().top < innerHeight) name(cover);
    }
  });
  transition.finished.finally(() => { named.forEach(element => { element.style.viewTransitionName = ''; });delete root.dataset.vt; });
}

function route(next, id) {
  rememberPosition();
  if (view === 'library' && next !== 'library') {
    libraryJourney = {y:scrollY,id:next === 'reader' ? id : null};
    routedFromLibrary = true;
  }
  if (view === 'marks') { notebookPosition.y = scrollY;restoreNotebookPosition = false; }
  if (next === 'marks' && view === 'reader') { notebookReturnID = readerID;restoreNotebookPosition = true; }
  const destination = next === 'reader' ? `#/reader/${id}` : `#/${next}`;
  if (location.hash === destination) render();
  else location.hash = destination;
}

function navItem(area, label, symbol) {
  return `<button class="nav-item ${view === area || (view === 'reader' && area === 'library') ? 'active' : ''}" data-route="${area}" aria-label="${esc(label)}">${icon(symbol)}<span>${label}</span>${area === 'inbox' && activeReadings().some((item) => item.status !== 'ready') ? '<i class="nav-dot"></i>' : ''}</button>`;
}

function profileName() {
  return account?.user_metadata?.full_name || account?.user_metadata?.name || account?.email?.split('@')[0] || 'Your profile';
}

function profileInitials() {
  return profileName().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

function accountMenu() {
  const trigger = account ? `<span class="account-avatar" aria-hidden="true">${esc(profileInitials())}</span><span class="account-trigger-name">${esc(profileName().split(' ')[0])}</span>` : `${icon('dots', 20)}<span>More</span>`;
  const profile = account ? `<button class="menu-profile" data-action="account"><span class="account-avatar" aria-hidden="true">${esc(profileInitials())}</span><span class="menu-profile-copy"><strong>${esc(profileName())}</strong><small>${esc(account.email || '')}</small></span></button><div class="more-status" data-cloud-status>${esc(cloudStatus)}</div><button data-action="account">${icon('account', 17)} View profile</button>` : `<div class="more-status" data-cloud-status>Saved in this browser</div><button data-action="account">${icon('account', 17)} Sign in with Google</button>`;
  return `<details class="topbar-more account-menu"><summary aria-label="${account ? 'Open profile menu' : 'More options'}">${trigger}</summary><div class="more-panel">${profile}<button data-action="reader-settings">Settings</button><button data-action="retry-sync">Retry sync</button><button data-action="backup">${icon('download', 17)} Export backup</button><button data-action="restore-backup">Restore backup</button><a href="/privacy.html" target="_blank" rel="noopener noreferrer">Privacy at Kornu</a>${account ? `<div class="menu-divider"></div><button data-action="sign-out">Sign out</button>` : ''}</div></details>`;
}

function workspaceSidebar(item, withOutline = false) {
  return `<aside class="sidebar">
      <button class="brand" data-route="library" aria-label="Kornu library"><img src="/wordmark.svg" alt="Kornu"></button>
      <button class="sidebar-command" data-command-open aria-label="Search and commands" aria-keyshortcuts="Meta+K">${icon('search',15)}<span>Search</span><kbd>⌘K</kbd></button>
      <nav class="sidebar-nav" aria-label="Primary">
        ${navItem('library', 'Library', 'book')}${navItem('marks', 'Notebook', 'mark')}${navItem('inbox', 'Inbox', 'tray')}
      </nav>
      <button class="primary-button sidebar-add" data-action="add" aria-label="Add a link">${icon('plus',16)}<span>Add a link</span></button>
      ${withOutline ? `<aside class="workspace-sidebar reader-outline" ${readingOutline(item).length ? '' : 'hidden'}><p class="desk-nav-label">IN THIS READING</p><nav aria-label="Article sections">${outlineButtons(item)}</nav></aside>` : item ? `<div class="sidebar-current"><p>Current reading</p><button data-open="${esc(item.id)}">${icon('book',15)}<span>${esc(item.title)}</span></button></div>` : ''}
      <div class="sidebar-profile">${accountMenu()}</div>
    </aside>`;
}

function shell(content, title) {
  const item = view === 'reader' ? reading() : null;
  const name = view === 'marks' ? 'Notebook' : view === 'reader' ? 'Reading' : title;
  return `<div class="app-shell workspace-design view-${view} ${focusReading && view === 'reader' ? 'is-focus-reading' : ''}">
    ${workspaceSidebar(item)}
    <div class="workspace">
      <header class="topbar">
        <div class="breadcrumb">${account?.id === 'local-design-preview' ? '<span class="local-preview-label">Local preview</span>' : ''}${icon(view === 'marks' ? 'mark' : view === 'inbox' ? 'tray' : 'book',15)}<span>${esc(name)}</span>
          ${item ? icon('chevron-right',14) + `<strong>${esc(item.title)}</strong>` : ''}</div>
        <div class="topbar-actions">
          ${item ? `<button class="focus-reading-button" data-action="focus-reading" aria-pressed="${focusReading}">${icon('book',15)}<span>${focusReading ? 'Exit focus' : 'Focus'}</span></button><a class="plain-button original-link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Original ${icon('external',14)}</a>` : ''}
          <div class="mobile-profile">${accountMenu()}</div>
        </div>
      </header>
      <main class="main-content">${content}</main>
    </div>
    <nav class="mobile-nav" aria-label="Primary mobile">${navItem('library', 'Library', 'book')}${navItem('inbox', 'Inbox', 'tray')}${navItem('marks', 'Notebook', 'mark')}<button class="nav-item" data-action="add">${icon('plus')}<span>Add link</span></button></nav>
  </div>`;
}

function accessView() {
  const loading = cloud.configured && !authReady;
  const setup = !cloud.configured;
  return `<main class="access-screen"><div class="access-inner"><div class="access-brand"><img src="/wordmark.svg" alt="Kornu"><span>Your reading space</span></div><div class="access-copy"><div class="eyebrow">${loading ? 'OPENING KORNU' : setup ? 'ACCOUNT SETUP NEEDED' : 'WELCOME TO KORNU'}</div><h1>${loading ? 'Opening your library.' : setup ? 'Kornu needs its account connection.' : 'A place for everything worth reading.'}</h1><p>${loading ? 'Checking your profile…' : setup ? 'Connect the Supabase project to use Kornu.' : pendingClipURL ? 'Sign in to save the article you just clipped. We’ll continue the capture after you return.' : 'Save articles, make your marks, and find your thoughts again.'}</p>${!loading && !setup ? `<button class="access-signin" data-action="sign-in-google">Continue with Google ${icon('arrow', 19)}</button><small>Your readings and notes stay with your profile.</small>` : ''}</div><div class="access-footer"><span>Collect.</span><span>Read.</span><span>Remember.</span><a href="/privacy.html">Privacy</a></div></div></main>`;
}

function loadSet(key) {
  try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); }
  catch { return new Set(); }
}

function setCloudStatus(message) {
  cloudStatus = message;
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
  syncing=true;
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
      const payload=structuredClone({item:compactItem(item),snapshot,marks:persistedMarks().filter(mark=>mark.readingID===readingID),progress:store.progress[readingID] || 0,articleNote:store.articleNotes[readingID] || ''});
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
      if(result?.status==='conflict') {await preserveConflict(readingID,result,generation);guard();continue;}
      if(result?.status!=='saved' || !Number.isSafeInteger(result.revision))throw new Error('The profile did not confirm this save. Your changes stay on this device.');
      revisions.set(readingID,result.revision);
      if((changeVersions.get(readingID) || 0)===version) {
        dirtyReadings.delete(readingID);
        if(clipPendingSync?.id===readingID){document.documentElement.dataset.kornuClipState=clipPendingSync.state;clipPendingSync=null;}
      }
      persistStore();persistPending();
    }
    guard();retryDelay=2000;
    if(!localSaveFailed)setCloudStatus(dirtyReadings.size ? 'Saved on this device · waiting to sync' : 'Saved to your profile');
    if(dirtyReadings.size && ![...dirtyReadings].every(id=>store.readings.find(item=>item.id===id)?.status==='preparing'))scheduleCloudSync(1400,false);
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

async function loadProfile(userID,generation,background=false) {
  if(!background)setCloudStatus('Loading your profile…');
  const guard=accountGuard(generation);
  try {
    const rows=await cloud.readings();guard();
    for(const row of rows) {
      const data=row.data;
      if(!data?.item || data.item.id!==row.reading_id)continue;
      if(dirtyReadings.has(row.reading_id) || (background && row.reading_id===readerID && (openNoteID || $('#article-note-text'))))continue;
      if(data.snapshot){await putSnapshot(`account:${userID}:snapshot:${row.reading_id}`,data.snapshot);guard();searchSnapshots.set(row.reading_id,data.snapshot);}
      // An edit can arrive while the snapshot is written. Never replace that edit.
      if(dirtyReadings.has(row.reading_id))continue;
      const position=store.readings.findIndex(item=>item.id===row.reading_id);
      if(position>=0)store.readings[position]=data.item;else store.readings.unshift(data.item);
      store.marks=store.marks.filter(mark=>mark.readingID!==row.reading_id).concat(data.marks || []);
      store.progress[row.reading_id]=data.progress || 0;store.articleNotes[row.reading_id]=data.articleNote || '';
      if(Number.isSafeInteger(row.revision))revisions.set(row.reading_id,row.revision);
      for(const key of [...(data.snapshot?.blocks || []).map(block=>block.assetKey),data.item.coverAssetKey].filter(Boolean))uploadedAssets.add(key);
      if(data.item.kind==='book')uploadedAssets.add(row.reading_id+':book');
    }
    profileLoading=false;persistStore();persistUploaded();mutationVersion++;
    if(!background || (!openNoteID && !$('#article-note-text'))){render();preloadCovers();}
    if(dirtyReadings.size)scheduleCloudSync(0);else if(!localSaveFailed)setCloudStatus('Saved to your profile');
  } catch(error) {
    if(generation===accountGeneration){profileLoading=false;if(!localSaveFailed)setCloudStatus('Saved on this device · sync paused');if(!background){notify(error.message || 'Your profile could not be loaded.');render();}}
  }
}

async function refreshProfile() {
  if(!account || refreshing || document.visibilityState==='hidden' || transferBusy)return;
  refreshing=true;
  try {await flushCloudSync();if(account)await loadProfile(account.id,accountGeneration,true);}
  finally {refreshing=false;}
}

function switchAccount(user) {
  if (authReady && account?.id === user?.id) return profileLoadPromise;
  authReady = true;
  const initialAccountLoad = !account;
  const generation = ++accountGeneration;
  clearTimeout(syncTimer);
  for (const url of assetURLs.values()) URL.revokeObjectURL(url);
  assetURLs.clear();
  closeModal();
  account = user;
  profileLoading = Boolean(user);
  convertedMark = removedMark = null;
  activeStoreKey = user ? accountStoreKey(user.id) : STORE_KEY;
  store = readStore(activeStoreKey);
  dirtyReadings = user ? loadSet(dirtyStoreKey(user.id)) : new Set();
  uploadedAssets = user ? loadSet(uploadedStoreKey(user.id)) : new Set();
  changeVersions.clear();
  revisions=new Map(Object.entries(store._sync?.revisions || {}));
  for(const id of store._sync?.pending || [])dirtyReadings.add(id);
  localSaveFailed=false;retryDelay=2000;collection='active';collectionUndo=null;pendingRestore=null;pendingSearchHit=null;
  search='';filter='all';searchSnapshots.clear();indexingIDs.clear();indexingErrors.clear();snapshotErrors.clear();loadingSnapshots.clear();mutationVersion++;
  libraryJourney=null;routedFromLibrary=false;lastRenderedView=null;warmingReadings.clear();
  cloudStatus = user ? 'Loading your profile…' : 'Saved in this browser';
  if (!user && pendingClipURL) document.documentElement.dataset.kornuClipState = 'auth-required';
  if (!initialAccountLoad || !user) { view = 'library'; readerID = null; }
  readerPositions.clear();
  notebookReturnID = null;
  openNoteID = draftNoteID = null;
  annotationKind = null;
  returnToReading = null;
  activePassageID = null;
  focusReading = false;
  showReaderMarks = false;
  if (view !== 'reader') location.hash = '#/' + view;
  render();
  preloadCovers();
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
    showModal(`<div class="modal-overline">KORNU ACCOUNT</div><button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Make this space yours.</h2><p>Google sign-in needs a Kornu cloud project. The app is ready to connect once its Supabase URL, publishable key, and Google provider are set up.</p><div class="modal-actions"><button class="primary-button" data-action="close-modal">Keep reading here</button></div>`);
    return;
  }
  if (!account) {
    showModal(`<div class="modal-overline">KORNU ACCOUNT</div><button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Take your readings with you.</h2><p>Sign in to save articles, images, highlights, notes, and reading progress to your private profile.</p><div class="modal-actions"><button class="outline-button" data-action="close-modal">Not now</button><button class="primary-button" data-action="sign-in-google">Continue with Google ${icon('arrow', 16)}</button></div><div class="modal-footnote">Your current browser library stays here until you choose to copy it into your profile.</div>`);
    return;
  }
  const savedIDs = new Set(visibleReadings().map(item => item.id));
  const saved = savedIDs.size;
  const marks = store.marks.filter(mark => savedIDs.has(mark.readingID) && !(mark.id === draftNoteID && !mark.note?.trim())).length;
  showModal(`<div class="modal-overline">KORNU PROFILE</div><button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><div class="profile-identity"><span class="account-avatar profile-avatar" aria-hidden="true">${esc(profileInitials())}</span><div><h2>${esc(profileName())}</h2><p>${esc(account.email || '')}</p></div></div><div class="profile-save-state"><span class="profile-state-dot"></span><span data-cloud-status>${esc(cloudStatus)}</span></div><div class="profile-stats"><div><strong>${saved}</strong><span>Saved article${saved === 1 ? '' : 's'}</span></div><div><strong>${marks}</strong><span>Mark${marks === 1 ? '' : 's'} & notes</span></div></div>${hasGuestLibrary() ? `<button class="profile-import" data-action="copy-browser-library">Copy this browser's library into my profile ${icon('arrow', 16)}</button>` : ''}<div class="profile-footer"><button data-action="sign-out">Sign out</button><button class="primary-button" data-action="close-modal">Done</button></div>`);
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


const libraryHits = new Map();
const COVER_TINTS = 6;
function coverTint(item) { let h = 0;for (const c of String(item.title || item.source || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;return h % COVER_TINTS; }
function readingStatus(item) {
  const progress=store.progress[item.id] || 0;
  return item.status==='ready' ? progress>=100?'Finished':progress>0?`${progress}% read`:'' : item.status==='preparing'?'Preparing…':'Needs review';
}
function rowOptions(item) { return `<button class="reading-options" data-reading-options="${esc(item.id)}" aria-label="Options for ${esc(item.title)}">${icon('dots',16)}</button>`; }
// A saved reading on the desk: a plain paper cover. The bookmark and the bottom edge say how far you got.
function coverItem(item) {
  const progress=store.progress[item.id] || 0,count=marksFor(item.id).length;
  return `<div class="reading-row-wrap cover-wrap ${item.id===returningID?'is-returning':''}"><button class="reading-row cover ${item.id===readerID?'selected':''}" data-tint="${coverTint(item)}" data-open="${esc(item.id)}" aria-label="${esc(item.title)}, ${esc(item.source)}${progress?`, ${progress}% read`:''}${count?`, ${count} mark${count===1?'':'s'}`:''}">${progress>0?'<i class="cover-bookmark" aria-hidden="true"></i>':''}<strong class="cover-title">${esc(item.title)}</strong><span class="cover-meta"><span>${esc(item.source)}</span><span>${minutes(item)} min${count?` · ${count} mark${count===1?'':'s'}`:''}</span></span><span class="cover-edge" aria-hidden="true"><i style="width:${progress}%"></i></span></button>${rowOptions(item)}</div>`;
}
// A reading as one line of type: title, then where it came from. Search hits show the matching words.
function readingRow(item) { return readingLine(item); }
// When a reading arrived, for the Inbox: today and yesterday in words, older saves as a date.
function savedWhen(item) {
  if (!item.savedAt) return '';
  const days = Math.round((new Date().setHours(0,0,0,0) - new Date(item.savedAt).setHours(0,0,0,0)) / 86400000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : day(item.savedAt);
}
function readingLine(item, when = '') {
  const hit=search.trim() && libraryHits.get(item.id),status=readingStatus(item);
  // In the Inbox, a save that is still arriving shows its state as a dot, why it stopped, and a way to try again.
  const waiting=when && item.status!=='ready',preparing=item.status==='preparing';
  if(waiting) return `<div class="reading-row-wrap line-wrap inbox-waiting-row ${item.id===returningID?'is-returning':''}"><button class="reading-row line" data-open="${esc(item.id)}"><span class="line-main"><strong>${esc(item.title)}</strong>${!preparing && item.issue?`<span class="line-snippet">${esc(item.issue)}</span>`:''}</span><span class="line-meta"><span class="inbox-state ${preparing?'is-preparing':'is-review'}">${preparing?'Preparing':'Needs review'}</span><span>${esc(item.source)}</span><time datetime="${esc(item.savedAt)}">${esc(when)}</time></span></button>${preparing?'':`<button class="inbox-retry" data-retry="${esc(item.id)}">Try again</button>`}${rowOptions(item)}</div>`;
  return `<div class="reading-row-wrap line-wrap ${item.id===returningID?'is-returning':''}"><button class="reading-row line ${item.id===readerID?'selected':''}" ${hit?'data-search-open':'data-open'}="${esc(item.id)}"><span class="line-main"><strong>${esc(item.title)}</strong>${hit?.text?`<span class="line-snippet">${esc(hit.text)}</span>`:''}${item.recoveredFrom?'<span class="reading-provenance">Recovered version · your edits were preserved</span>':item.restoredFrom?'<span class="reading-provenance">Restored from backup</span>':''}</span><span class="line-meta">${esc(item.source)}${status?` · ${esc(status)}`:''}${when?`<time datetime="${esc(item.savedAt)}">${esc(when)}</time>`:''}</span></button>${rowOptions(item)}</div>`;
}

function libraryPanel() {
  libraryHits.clear();
  const readings=store.readings.filter(item=>item.kind!=='book' && collectionOf(item)===collection);
  const ready=readings.filter(item=>item.status==='ready' || collection!=='active' || search.trim());
  const filtered=ready.filter(item=>{
    const match=findReading(item,marksFor(item.id),store.articleNotes[item.id],searchSnapshots.get(item.id),search);
    if(!match)return false;
    libraryHits.set(item.id,match);
    return true;
  }).sort((a,b)=>(libraryHits.get(b.id)?.score || 0)-(libraryHits.get(a.id)?.score || 0));
  const collectionControl=`<label class="desk-collection"><span class="visually-hidden">Show</span><select id="library-collection" aria-label="Library collection">${[['active','Library'],['archive','Archive'],['trash','Trash']].map(([key,label])=>`<option value="${key}" ${collection===key?'selected':''}>${label}</option>`).join('')}</select></label>`;
  const head=`<header class="desk-head"><h1 class="visually-hidden">${{active:'Library',archive:'Archive',trash:'Trash'}[collection]}</h1><label class="desk-search">${icon('search',16)}<input id="library-search" type="search" placeholder="Search your library" value="${esc(search)}" autocomplete="off"></label>${collectionControl}</header>`;
  const indexStatus=search.trim() && indexingIDs.size?`<p class="library-search-status" role="status">Searching saved article text… ${indexingIDs.size} remaining.</p>`:search.trim() && indexingErrors.size?`<p class="library-search-status" role="status">Some article text is unavailable on this device. <button data-action="retry-search">Try again</button></p>`:'';
  const empty=(title,body)=>`<div class="desk-empty"><strong>${title}</strong><p>${body}</p></div>`;
  if(collection==='active' && !search.trim()) {
    const progress=item=>store.progress[item.id] || 0;
    const desk=filtered.filter(item=>progress(item)<100).sort((a,b)=>(progress(b)>0)-(progress(a)>0) || (a.id===readerID?-1:b.id===readerID?1:0));
    const finished=filtered.filter(item=>progress(item)>=100);
    return `<div class="content-wrap desk-library">${head}<section class="desk-section"><h2>On the desk</h2>${desk.length?`<div class="reading-list shelf">${desk.map(coverItem).join('')}</div>`:empty('Nothing on the desk.','Paste a link with ⌘K, or save one from the Kornu clipper.')}</section>${finished.length?`<section class="desk-section"><h2>Finished</h2><div class="reading-list lines">${finished.map(readingRow).join('')}</div></section>`:''}</div>`;
  }
  const label=search.trim()?`${filtered.length} result${filtered.length===1?'':'s'}`:collection==='archive'?'Put away, with your thoughts intact':'Readings stay here until you restore them';
  const list=filtered.length?`<div class="reading-list lines">${filtered.map(readingRow).join('')}</div>`:empty(search.trim()?(indexingIDs.size?'Searching your library…':indexingErrors.size?'No matches in available readings.':'No matches.'):'Nothing here yet.',search.trim()?'Try other words.':collection==='archive'?'Archive a reading from its options menu.':'Readings you move to Trash will appear here.');
  return `<div class="content-wrap desk-library">${head}${indexStatus}<section class="desk-section"><h2>${label}</h2>${list}</section></div>`;
}

function renderKeepingSearch() {
  const field=$('#library-search'),focused=document.activeElement===field,caret=field?.selectionStart;
  render();
  if(focused){const next=$('#library-search');next?.focus({preventScroll:true});if(caret!==null)next?.setSelectionRange(caret,caret);}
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
    if(view==='library' && search.trim())renderKeepingSearch();
  }
}
function readingOptions(id) {
  const item=store.readings.find(item=>item.id===id);if(!item)return;
  const state=collectionOf(item);
  showModal(`<div class="modal-overline">READING OPTIONS</div><button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>${esc(item.title)}</h2><div class="reading-action-list">${state==='trash'?`<button data-lifecycle="restore" data-reading-id="${esc(id)}">Restore reading</button>`:`<button data-lifecycle="${state==='archive'?'unarchive':'archive'}" data-reading-id="${esc(id)}">${state==='archive'?'Move to active library':'Archive reading'}</button><button data-export-reading="${esc(id)}">Export this reading’s notes</button><button data-lifecycle="trash" data-reading-id="${esc(id)}">Move to Trash</button>`}</div><p class="modal-footnote">${state==='trash'?'Restoring brings back the article and all its notes.':'Your article, notes, and reading position stay intact.'}</p>`);
}
function moveReading(id,action) {
  const item=store.readings.find(item=>item.id===id);if(!item)return;
  if(openNoteID)closePassageNote(false);
  collectionUndo={id,archivedAt:item.archivedAt || null,trashedAt:item.trashedAt || null,generation:accountGeneration};
  if(action==='archive')item.archivedAt=new Date().toISOString();
  if(action==='unarchive')item.archivedAt=null;
  if(action==='trash')item.trashedAt=new Date().toISOString();
  if(action==='restore')item.trashedAt=null;
  save(id);closeModal();
  if(action==='trash' && view==='reader'){view='library';readerID=null;history.replaceState(null,'','#/library');}
  render();notify(action==='trash'?'Moved to Trash.':action==='archive'?'Reading archived.':'Reading restored.');
  $('#toast').insertAdjacentHTML('beforeend',' <button data-action="undo-collection">Undo</button>');
}
function openSearchReading(id) {
  const item=store.readings.find(item=>item.id===id);if(!item)return;
  pendingSearchHit={...libraryHits.get(id),readingID:id};route('reader',id);
}
function applySearchHit() {
  const item=reading(),hit=pendingSearchHit;
  if(!hit || hit.readingID!==item?.id || (item.snapshotStored && !item.paragraphs))return false;
  pendingSearchHit=null;
  requestAnimationFrame(()=>{
    if(readerID!==idOfHit || view!=='reader')return;
    if(hit.type==='mark') {jumpTo(hit.markID);const mark=store.marks.find(mark=>mark.id===hit.markID);if(mark?.kind==='note')openPassageNote(mark);}
    else if(hit.type==='reading-note')articleNoteModal();
    else if(Number.isInteger(hit.paragraphIndex)) {const target=$(`#reading-paper [data-paragraph="${hit.paragraphIndex}"] .article-paragraph`);if(target){target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({behavior:'instant',block:'center'});target.classList.add('is-current-passage');}}
  });
  const idOfHit=hit.readingID;
  return true;
}

function libraryView() {
  return shell(libraryPanel(), 'Library');
}

// Inbox: what is still arriving, then what arrived last. Laid out like the Notebook: one centred column,
// a real title and search field, newest first, with the day each reading arrived.
function inboxView() {
  const query = search.trim().toLowerCase();
  const matches = item => `${item.title} ${item.source}`.toLowerCase().includes(query);
  const newest = (a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0);
  const all = activeReadings().filter(item => item.kind !== 'book');
  const pending = all.filter(item => item.status !== 'ready' && matches(item)).sort(newest);
  const recent = all.filter(item => item.status === 'ready' && matches(item)).sort(newest).slice(0, 12);
  const preparing = all.filter(item => item.status === 'preparing').length;
  const review = all.filter(item => item.status !== 'ready' && item.status !== 'preparing').length;
  const summary = [preparing && `${preparing} being prepared`, review && `${review} ${review === 1 ? 'needs' : 'need'} review`].filter(Boolean).join(' · ') || 'Everything you saved is ready to read';
  const quiet = text => `<p class="inbox-quiet">${text}</p>`;
  const list = items => `<div class="reading-list lines">${items.map(item => readingLine(item, savedWhen(item))).join('')}</div>`;
  const body = !all.length
    ? `<div class="nb-empty"><strong>Nothing saved yet.</strong><p>Paste a link with ⌘K, or save one from the Kornu clipper. New saves arrive here first.</p></div>`
    : `<section class="desk-section inbox-section"><h2>Waiting${pending.length ? `<span class="inbox-count">${pending.length}</span>` : ''}</h2>${pending.length ? list(pending) : quiet(query ? 'Nothing waiting matches.' : 'Nothing waiting. New saves are prepared here, then move to your desk.')}</section>
    <section class="desk-section inbox-section"><h2>Recently saved</h2>${recent.length ? list(recent) : quiet(query ? 'No matches. Try other words.' : 'Nothing saved recently.')}</section>`;
  return shell(`<div class="content-wrap desk-library desk-notebook desk-inbox">
    <header class="nb-head"><div><h1>Inbox</h1><p>${summary}</p></div></header>
    <div class="nb-tools"><label class="nb-search">${icon('search',16)}<input id="library-search" type="search" placeholder="Search what you saved" value="${esc(search)}" autocomplete="off"></label></div>
    ${body}</div>`, 'Inbox');
}

// Notebook: the place to find a passage again. A clear title, a real search field, filters with counts,
// and passages grouped under the reading they came from, newest reading first.
function marksView() {
  const matching = store.marks.filter((mark) => {
    const item = visibleReadings().find((entry) => entry.id === mark.readingID);
    if (!item) return false;
    if (mark.kind === 'note' && !mark.note?.trim() && mark.id === draftNoteID) return false;
    return matchesSearch(`${mark.quote} ${mark.note || ''} ${item?.title || ''}`,search);
  }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const results = matching.filter(mark => notebookKind === 'all' || mark.kind === notebookKind);
  const readingCount = new Set(results.map(mark => mark.readingID)).size;
  const categories = [{kind:'all',label:'All'}, ...annotationKinds];
  const filters = `<nav class="notebook-filters nb-filters" aria-label="Filter saved passages">${categories.map(({kind,label}) => `<button type="button" data-notebook-kind="${kind}" aria-pressed="${notebookKind === kind}">${label}<span class="notebook-filter-count">${kind === 'all' ? matching.length : matching.filter(mark => mark.kind === kind).length}</span></button>`).join('')}</nav>`;
  const groups = new Map();
  for (const mark of results) { if (!groups.has(mark.readingID)) groups.set(mark.readingID, []);groups.get(mark.readingID).push(mark); }
  const kindIcon = kind => icon(annotationKinds.find(entry => entry.kind === kind)?.symbol || 'mark', 14);
  const list = [...groups].map(([id, marks]) => {
    const item = store.readings.find(entry => entry.id === id);
    const ordered = marks.slice().sort((a, b) => a.paragraphIndex - b.paragraphIndex || a.start - b.start);
    return `<section class="nb-group" aria-label="${esc(item?.title || 'Reading')}"><header class="nb-group-head"><div><h2>${esc(item?.title || 'Reading')}</h2><span>${esc(item?.source || '')} · ${marks.length} ${marks.length === 1 ? 'passage' : 'passages'}</span></div><button class="nb-open-reading" data-open="${esc(id)}">Open reading ${icon('arrow',14)}</button></header>
      <div class="nb-cards">${ordered.map(mark => `<button class="mark-result nb-card" data-kind="${esc(mark.kind)}" data-jump="${esc(mark.id)}"><span class="nb-card-meta"><span class="nb-kind">${kindIcon(mark.kind)}${esc(markNames[mark.kind] || 'Mark')}</span><time datetime="${esc(mark.createdAt)}">${day(mark.createdAt)}</time></span><span class="nb-card-quote">${esc(mark.quote)}</span>${mark.note?.trim() ? `<span class="nb-card-note">${esc(mark.note)}</span>` : ''}<span class="nb-card-go">Show in reading ${icon('arrow',13)}</span></button>`).join('')}</div></section>`;
  }).join('');
  const filtered = search.trim() || notebookKind !== 'all';
  const empty = `<div class="nb-empty"><strong>${filtered ? 'Nothing matches.' : 'Nothing saved yet.'}</strong><p>${filtered ? 'Try other words, or choose All.' : 'Highlight a line or write a note while you read. Everything you mark is collected here.'}</p>${filtered ? '' : '<button class="nb-open-reading" data-route="library">Go to your library</button>'}</div>`;
  const summary = results.length ? `${results.length} ${results.length === 1 ? 'passage' : 'passages'} from ${readingCount} ${readingCount === 1 ? 'reading' : 'readings'}` : '';
  return shell(`<div class="content-wrap desk-library desk-notebook">${notebookReturnID ? `<button class="notebook-back" data-open="${esc(notebookReturnID)}">${icon('back',14)} Back to reading</button>` : ''}
    <header class="nb-head"><div><h1>Notebook</h1><p>${summary || 'Your highlights, underlines and notes'}</p></div><button class="nb-export" data-action="export-notebook" ${results.length ? '' : 'disabled'}>${icon('download',14)} Export</button></header>
    <div class="nb-tools"><label class="nb-search">${icon('search',16)}<input id="library-search" type="search" placeholder="Search passages and notes" value="${esc(search)}" autocomplete="off"></label>${filters}</div>
    ${list || empty}</div>`, 'Notebook');
}

function noteNumber(mark) {
  return marksFor(mark.readingID).filter((item) => item.kind === 'note').findIndex((item) => item.id === mark.id) + 1;
}

function markedText(item, paragraph, index, richHTML = null) {
  const marks = marksFor(item.id).filter(mark => mark.paragraphIndex === index && markFitsParagraph(mark,item.paragraphs));
  const original = richHTML || esc(paragraph);
  if (!marks.length) return original;
  const template = document.createElement('template');
  template.innerHTML = original;
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let cursor = 0;
  for (const node of nodes) {
    const start = cursor, end = start + node.textContent.length;
    cursor = end;
    const points = [...new Set([start, end, ...marks.flatMap((mark) => [mark.start, mark.end]).filter((point) => point > start && point < end)])].sort((a, b) => a - b);
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < points.length - 1; i++) {
      const from = points[i], to = points[i + 1];
      const piece = node.textContent.slice(from - start, to - start);
      const active = marks.filter((mark) => mark.start <= from && mark.end >= to);
      if (!active.length) fragment.append(document.createTextNode(piece));
      else {
        const span = document.createElement('span');
        span.className = ['text-segment', ...new Set(active.map((mark) => `mark-${mark.kind}`))].join(' ');
        span.dataset.markIds = active.map(mark => mark.id).join(' ');
        const note = active.find(mark => mark.kind === 'note');
        if (note) span.dataset.editNote = note.id;
        {
          span.dataset.inspectMarks = active.map(mark => mark.id).join(' ');
          span.tabIndex = 0;
          span.setAttribute('role', 'button');
          span.setAttribute('aria-label', active.length > 1 ? 'Choose a saved passage' : (note ? 'Open note on ' : 'Edit mark on ') + active[0].quote);
          span.setAttribute('aria-expanded', String(active.some(mark => mark.id === openNoteID)));
        }
        span.textContent = piece;
        fragment.append(span);
      }
    }
    node.replaceWith(fragment);
  }
  return template.innerHTML;
}

function articleParagraph(item, text, index) {
  const figures = (item.images || []).filter(image => image.afterParagraph === index).map(image =>
    `<figure><img src="${esc(image.url)}" alt="${esc(image.caption || '')}" loading="lazy" referrerpolicy="no-referrer"><figcaption>${esc(image.caption || '')}</figcaption></figure>`).join('');
  return `<div class="paragraph-wrap" data-paragraph="${index}"><p class="article-paragraph">${markedText(item,text,index)}</p>${paragraphNoteButton(index)}</div>${figures}`;
}

function passageNote(mark) {
  const status = mark.id === draftNoteID && !mark.note?.trim() ? 'Start typing to save this note' : cloudStatus;
  return `<form class="passage-note" data-mark-ids="${esc(mark.id)}" data-note-id="${esc(mark.id)}" aria-label="Passage note">
    <div class="passage-note-top"><div class="editor-title">${icon('message-square-text',16)}<span>Passage note</span></div>
      <button type="button" data-close-note>${icon('check',14)} Done</button></div>
    <section class="note-context" aria-label="Selected passage">
      <div class="note-context-head"><span>In the article</span><button type="button" data-jump="${esc(mark.id)}" aria-label="Find selected passage in article" title="Find in article">${icon('external',14)}</button></div>
      <blockquote>${esc(mark.quote)}</blockquote>
    </section>
    <div class="note-writing-surface"><label for="passage-note-text">Your thought</label>
      <textarea id="passage-note-text" rows="6" placeholder="What does this bring to mind?">${esc(mark.note || '')}</textarea>
      <div class="passage-note-foot"><span class="note-save-indicator">${icon('check',12)}<span class="passage-note-status" ${mark.note?.trim()?'data-cloud-status':''} aria-live="polite">${esc(status)}</span></span>
        <button type="button" data-copy-mark="${esc(mark.id)}">Copy</button><button type="button" data-delete-mark="${esc(mark.id)}" aria-label="Delete note" title="Delete note">${icon('trash-2',14)}</button></div>
    </div>
  </form>`;
}

const annotationKinds = [
  {kind:'note', label:'Notes', symbol:'message-square-text'},
  {kind:'highlight', label:'Highlights', symbol:'highlighter'},
  {kind:'underline', label:'Underlines', symbol:'underline'}
];

function annotationDock(item) {
  const marks = marksFor(item.id);
  return `<div class="annotation-dock-wrap">
    ${returnToReading?.readingID === item.id ? `<button class="resume-reading" data-action="resume-reading">${icon('back',14)} Back to reading</button>` : ''}
    <nav class="annotation-dock" aria-label="Reading annotations">
    ${annotationKinds.map(({kind,label,symbol}) => {
      const count = marks.filter(mark => mark.kind === kind).length;
      const expanded = showReaderMarks && annotationKind === kind;
      return `<button type="button" data-annotation-kind="${kind}" aria-expanded="${expanded}" aria-controls="reader-annotations" aria-label="${label}, ${count} in this reading">
        <span class="dock-tool-icon">${icon(symbol,17)}</span><span class="dock-tool-label">${label}</span><span class="annotation-count">${count}</span></button>`;
    }).join('')}
  </nav></div>`;
}

function openAnnotationCategory(kind) {
  if (!annotationKinds.some(entry => entry.kind === kind)) return;
  hideSelection();
  const wasOpen = showReaderMarks && annotationKind === kind;
  if (openNoteID) closePassageNote(false);
  annotationKind = kind;
  activePassageID = null;
  document.querySelectorAll('.is-current-passage').forEach(element => element.classList.remove('is-current-passage'));
  showReaderMarks = !wasOpen;
  refreshReaderNotes();
  positionMarkers();
  $(`[data-annotation-kind="${kind}"]`)?.focus({preventScroll:true});
}

function rememberReadingPlace() {
  if (readerScroller()) returnToReading = {readingID:readerID,position:captureReaderPosition(readerScroller())};
}

function browseMark(direction) {
  const marks = marksFor(readerID).filter(mark => !annotationKind || mark.kind === annotationKind);
  if (!marks.length) return;
  rememberReadingPlace();
  const index = marks.findIndex(mark => mark.id === (openNoteID || activePassageID));
  const nextIndex = index < 0 ? (direction > 0 ? 0 : marks.length - 1) : (index + direction + marks.length) % marks.length;
  const next = marks[nextIndex];
  if (openNoteID) closePassageNote(false);
  activePassageID = next.id;
  jumpTo(next.id);
  refreshReaderNotes();
  const anchor = document.querySelector(`[data-mark-ids~="${next.id}"]`);
  anchor?.classList.add('is-current-passage');
}

function toggleReadingFocus() {
  const position = captureReaderPosition(readerScroller());
  focusReading = !focusReading;
  $('.product-reader')?.classList.toggle('is-focus-reading',focusReading);
  const button = $('[data-action="focus-reading"]');
  button?.setAttribute('aria-pressed',String(focusReading));
  if (button) button.querySelector('span').textContent = focusReading ? 'Exit focus' : 'Focus';
  syncReaderUI();
  restoreReaderPosition(readerScroller(),position);
}

function readerNotes(item) {
  const marks = marksFor(item.id);
  const active = marks.find(mark => mark.id === openNoteID);
  const visible = marks.filter(mark => readerNotesFilter === 'all' || (readerNotesFilter === 'notes' ? mark.kind === 'note' : mark.kind !== 'note'));
  return `<aside id="reader-annotations" class="workspace-context reader-aside ${showReaderMarks || active ? '' : 'reader-aside-hidden'}" aria-label="Notes and marks">
    <header><div><strong>Notes &amp; marks</strong><span class="context-count">${marks.length}</span></div><div class="desk-pane-actions">${active ? '' : `<button class="desk-add-note" data-action="add-paragraph-note">${icon('notebook-pen',14)} Add note</button>`}<button data-action="toggle-marks" aria-label="Close notes pane">${icon('close',16)}</button></div></header>
    ${active ? passageNote(active) : `<div class="desk-note-filters" role="group" aria-label="Filter notes and marks">${[['all','All',marks.length],['notes','Notes',marks.filter(mark => mark.kind === 'note').length],['marks','Marks',marks.filter(mark => mark.kind !== 'note').length]].map(([id,label,count]) => `<button data-reader-filter="${id}" aria-pressed="${readerNotesFilter === id}">${label} <span>${count}</span></button>`).join('')}</div>
    <div class="context-list">${visible.map(mark => `<button class="context-note" data-mark-ids="${esc(mark.id)}" ${mark.id === activePassageID ? 'aria-current="true"' : ''} ${mark.kind === 'note' ? 'data-edit-note' : 'data-jump'}="${esc(mark.id)}"><span class="desk-note-meta"><span class="context-kind">${icon(mark.kind === 'note' ? 'message-square-text' : mark.kind === 'underline' ? 'underline' : 'highlighter',13)}${esc(markNames[mark.kind])}</span><span>Passage ${mark.paragraphIndex + 1}</span></span>${mark.note ? `<p>${esc(mark.note)}</p>` : ''}<blockquote>${esc(mark.quote)}</blockquote><span class="context-note-action">${icon(mark.kind === 'note' ? 'notebook-pen' : 'book',13)}${mark.kind === 'note' ? 'Edit note' : 'Show passage'}</span></button>`).join('') || '<div class="empty-context"><strong>No saved passages here yet.</strong><p>Select words to highlight, underline, or add a note.</p></div>'}</div>
    <footer class="desk-notes-footer"><button data-action="article-note">${store.articleNotes[item.id] ? 'Edit reading note' : 'Add a note about this reading'}</button><span data-cloud-status>${esc(cloudStatus)}</span></footer>`}</aside>`;
}

function refreshReaderNotes() {
  const item = reading();
  if (!item || view !== 'reader') return;
  const position = captureReaderPosition(readerScroller());
  const list = $('.context-list');
  if (list?.clientHeight) notesListScroll = list.scrollTop;
  const panel = $('.reader-aside');
  if (panel) panel.outerHTML = readerNotes(item);
  if ($('.context-list')) $('.context-list').scrollTop = notesListScroll;
  syncReaderUI();
  layoutMargin();
  restoreReaderPosition(readerScroller(),position);
  emphasizeMarks();
}

function refreshParagraph(index) {
  const item = reading();
  const element = $(`[data-paragraph="${index}"] .article-paragraph`);
  if (!item || !element) return;
  const block = item.blocks?.find(block => block.index === index);
  element.innerHTML = markedText(item, item.paragraphs[index], index, block?.html);
  emphasizeMarks();
  scheduleMargin();
}

function articleBlock(item, block) {
  if (block.kind === 'rule') return '<hr class="body-rule">';
  if (block.kind === 'image') {
    const saved = block.assetKey && assetURLs.get(block.assetKey);
    return `<figure class="article-figure">${saved ? `<img src="${esc(saved)}" alt="${esc(block.caption || '')}" loading="lazy">` : '<div class="image-unavailable">This image could not be saved.</div>'}<figcaption>${esc(block.caption || '')}</figcaption></figure>`;
  }
  if (block.kind === 'table') {
    return `<div class="article-table-scroll"><table>${block.rows.map((row) => `<tr>${row.map((cell) => `<${cell.heading ? 'th' : 'td'}>${esc(cell.text)}</${cell.heading ? 'th' : 'td'}>`).join('')}</tr>`).join('')}</table>${block.caption ? `<div class="table-caption">${esc(block.caption)}</div>` : ''}</div>`;
  }
  const index = block.index;
  const paragraph = item.paragraphs[index] || '';
  const tag = block.kind === 'heading' ? (block.level <= 2 ? 'h2' : 'h3') : block.kind === 'quote' ? 'blockquote' : block.kind === 'code' ? 'pre' : 'p';
  const typeClass = `body-${block.kind}`;
  const listPrefix = block.kind === 'list-item' ? `<span class="list-prefix" aria-hidden="true">${block.ordered ? `${Number(block.number) || 1}.` : '•'}</span>` : '';
  return `<div class="paragraph-wrap ${typeClass}" data-paragraph="${index}">${listPrefix}<${tag} class="article-paragraph">${markedText(item, paragraph, index, block.html)}</${tag}>${block.kind === 'heading' ? '' : paragraphNoteButton(index)}</div>`;
}

function bookReaderView(item) {
  const progress = store.progress[item.id] || 0;
  return shell(`<div class="book-reader"><div class="book-reader-head"><button class="back-button" data-route="library">${icon('back', 17)} Library</button><div class="book-reader-heading"><span>${esc(item.format || 'EBOOK')} ${item.byline ? `· ${esc(item.byline)}` : ''}</span><strong>${esc(item.title)}</strong></div><button class="plain-button" data-action="book-toc">Contents</button></div><div class="book-reading-area"><div id="book-view-mount" class="book-view-mount"><div class="book-loading">Opening your book…</div></div><aside id="book-toc" class="book-toc" hidden><div class="overline">CONTENTS</div><div id="book-toc-list"></div></aside></div><div class="book-reader-foot"><button class="outline-button" data-action="book-prev">${icon('back', 15)} Previous</button><span class="book-progress">${progress}% read</span><button class="outline-button" data-action="book-next">Next ${icon('arrow', 15)}</button></div></div>`, item.title, 'Library');
}

function bookTOC(items, depth = 0) {
  return (items || []).map((item) => `<button class="book-toc-item" style="padding-left:${12 + Math.min(depth, 3) * 15}px" data-book-href="${esc(item.href || '')}">${esc(item.label || 'Untitled section')}</button>${bookTOC(item.subitems, depth + 1)}`).join('');
}

async function mountBookReader(id, token) {
  const item = store.readings.find((entry) => entry.id === id);
  const mount = $('#book-view-mount');
  if (!item || !mount) return;
  try {
    const file = await savedBook(id);
    if (token !== bookMountToken) return;
    if (!file) throw new Error('The book file is missing from this browser.');
    const view = await openBook(mount, file, item, (location) => {
      if (token !== bookMountToken || !Number.isInteger(location?.index)) return;
      const progress = Math.max(0, Math.min(100, Math.round((location.fraction || 0) * 100)));
      const changed = item.bookLocation !== location.index || store.progress[id] !== progress;
      item.bookLocation = location.index;
      store.progress[id] = progress;
      const label = $('.book-progress'); if (label) label.textContent = `${progress}% read`;
      if (changed) save(id);
    });
    if (token !== bookMountToken) { view.close(); return; }
    activeBookView = view;
    const toc = $('#book-toc-list');
    if (toc) toc.innerHTML = bookTOC(view.book.toc) || '<p class="book-toc-empty">No contents list in this file.</p>';
  } catch (error) {
    if (token === bookMountToken) mount.innerHTML = `<div class="book-loading book-load-error"><strong>Could not open this book.</strong><p>${esc(error.message || 'This file could not be read.')}</p><button class="outline-button" data-action="add">Add another file</button></div>`;
  }
}

function paragraphNoteButton(index) {
  return `<button type="button" class="desk-paragraph-note" data-add-paragraph="${index}" aria-label="Add note on passage ${index + 1}" title="Add note on this passage">${icon('message-square-text',14)}</button>`;
}

function outlineButtons(item) {
  return readingOutline(item).map((section,index) => `<button data-reader-section="${section.index}" style="--section-depth:${Math.min(2,Math.max(0,section.level - 2))}"><span class="desk-section-number">${String(index + 1).padStart(2,'0')}</span><span>${esc(section.label)}</span></button>`).join('');
}

// One place for how the page looks: text size and light or dark. Replaces the gear dialog and the size select.
const readerSizes = [['standard','Standard'],['large','Large'],['larger','Larger']];
function readerTypeMenu() {
  return `<details class="reader-type-menu"><summary aria-label="Text size and appearance" title="Text size and appearance"><span aria-hidden="true">Aa</span></summary><div class="type-panel" role="group" aria-label="Text size and appearance">
    <p class="type-panel-label" id="type-size-label">Text size</p><div class="type-segmented" role="group" aria-labelledby="type-size-label">${readerSizes.map(([value,label]) => `<button type="button" data-type-size="${value}" aria-label="${label}" aria-pressed="${readerTextSize === value}"><span aria-hidden="true">A</span></button>`).join('')}</div>
    <p class="type-panel-label" id="type-theme-label">Appearance</p><div class="type-segmented" role="group" aria-labelledby="type-theme-label">${['light','dark'].map(value => `<button type="button" data-appearance-choice="${value}" aria-pressed="${appearance === value}">${value === 'light' ? 'Light' : 'Dark'}</button>`).join('')}</div>
  </div></details>`;
}
document.addEventListener('click', event => {
  const size = event.target.closest?.('[data-type-size]'), theme = event.target.closest?.('[data-appearance-choice]');
  if (size && size.dataset.typeSize !== readerTextSize) {
    const position = captureReaderPosition(readerScroller());readerTextSize = size.dataset.typeSize;
    const shell = $('.product-reader');if (shell) shell.dataset.textSize = readerTextSize;
    restoreReaderPosition(readerScroller(), position);rememberPosition();
  }
  if (theme && theme.dataset.appearanceChoice !== appearance) $('#appearance-dark').click();
  if (size || theme) {
    document.querySelectorAll('[data-type-size]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.typeSize === readerTextSize)));
    document.querySelectorAll('[data-appearance-choice]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.appearanceChoice === appearance)));
    return;
  }
  // A click anywhere else puts the open reader menus away (not the scripted click that flips the theme).
  if (!event.isTrusted) return;
  for (const open of document.querySelectorAll('.product-reader :is(.reader-type-menu,.reader-more)[open]')) if (!open.contains(event.target)) open.open = false;
});

function integratedReader(item) {
  const sections = readingOutline(item);
  const count = marksFor(item.id).length;
  return `<div class="app-shell workspace-design product-reader journey-reader ${focusReading ? 'is-focus-reading' : ''}" data-has-outline="${Boolean(sections.length)}" data-notes-open="${showReaderMarks}" data-text-size="${readerTextSize}">
    ${workspaceSidebar(item,true)}
    <header class="topbar workspace-topbar"><div class="breadcrumb desk-document-title"><button class="reader-brand" data-route="library" aria-label="Back to library"><img src="/wordmark.svg" alt="Kornu"></button><button class="reader-library-link" data-route="library">${icon('back',14)}<span>Library</span></button>${icon("chevron-right",14)}<span>${esc(item.title)}</span></div>
      <nav class="workspace-top-actions" aria-label="Reading actions">${readerTypeMenu()}<button data-route="marks" class="desk-notebook-link" aria-label="Notebook">${icon('notebook-pen',15)}<span>Notebook</span></button><button class="reader-focus" data-action="focus-reading" aria-pressed="${focusReading}">${icon('book',15)}<span>Focus</span></button><button data-action="toggle-marks" aria-label="Notes and marks" aria-expanded="${showReaderMarks}" aria-controls="reader-annotations">${icon('panel-right',16)}<span class="reader-notes-label">Notes</span><span class="desk-total">${count}</span></button><details class="reader-more"><summary aria-label="More reading actions">${icon('dots',18)}</summary><div class="more-panel"><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Open original</a><button data-export-reading="${esc(item.id)}">Export this reading’s notes</button><button data-retry="${esc(item.id)}">Recapture article</button><button data-reading-options="${esc(item.id)}">Reading options</button></div></details></nav>
    </header>
    <div class="desk-reading-toolbar"><div class="desk-toolbar-nav">${sections.length ? `<button data-action="reader-contents" aria-label="In this reading" aria-haspopup="dialog" class="reader-contents-button">${icon('book',15)}<span>In this reading</span></button>` : ''}<button data-action="resume-reading" ${returnToReading?.readingID === item.id ? '' : 'hidden'}>${icon('back',14)}<span>Previous position</span></button></div></div>
    <main class="sheet" id="reading-paper" tabindex="0" aria-label="Article reading area"><header class="article-head"><div class="desk-publication"><span>${esc(item.source)}</span><span>${minutes(item)} min read</span></div><h1>${esc(item.title)}</h1>${item.byline ? `<p class="article-byline">By ${esc(item.byline)}</p>` : ''}${item.subtitle ? `<p class="article-deck">${esc(item.subtitle)}</p>` : ''}<p class="reader-tip">Select words to highlight or add a note.</p></header>
    ${item.issue ? `<div class="capture-notice" role="status"><strong>This copy may be incomplete.</strong><p>${esc(item.issue)}</p><button data-retry="${esc(item.id)}">Retry capture</button></div>` : ''}
    <article class="article-body" ${!item.paragraphs ? 'aria-busy="true"' : ''}>${!item.paragraphs ? '<p class="reader-loading" role="status">Opening saved text…</p>' : item.blocks ? item.blocks.map(block => articleBlock(item,block)).join('') : (item.paragraphs || []).map((text,index) => articleParagraph(item,text,index)).join('')}</article><div class="article-end" ${!item.paragraphs ? 'hidden' : ''}><p>You reached the end of this reading.</p><div class="article-end-actions"><button data-action="finish">${store.progress[item.id] === 100 ? 'Finished' : 'Mark as finished'} ${icon('check',15)}</button>${count ? `<button data-route="marks">Review your ${count} ${count === 1 ? 'mark' : 'marks'}</button>` : ''}</div></div></main>
    ${readerNotes(item)}<div class="reader-backdrop" data-action="dismiss-reader-pane" hidden></div></div>`;
}

function syncReaderUI() {
  const shell = $('.product-reader');
  if (!shell) return;
  const notes = $('#reader-annotations');
  const shown = showReaderMarks || Boolean(openNoteID);
  shell.dataset.notesOpen = String(shown);
  const modal = shown && matchMedia('(max-width:820px)').matches;
  $('.reader-backdrop').hidden = !modal;
  for (const element of shell.children) element.inert = modal && element !== notes && !element.classList.contains('reader-backdrop');
  if (modal) { notes.setAttribute('role','dialog');notes.setAttribute('aria-modal','true'); }
  else { notes.removeAttribute('role');notes.removeAttribute('aria-modal'); }
  for (const button of shell.querySelectorAll('[data-action="toggle-marks"]')) button.setAttribute('aria-expanded',String(shown));
  const count = $('.desk-total');if (count) count.textContent = marksFor(readerID).length;
  for (const span of shell.querySelectorAll('.text-segment')) {
    const ids = span.dataset.markIds.split(' ');
    span.classList.toggle('is-current-passage',ids.includes(activePassageID));
    span.setAttribute('aria-expanded',String(ids.includes(openNoteID)));
  }
  if (modal && !notes.contains(document.activeElement)) (openNoteID ? $('#passage-note-text') : notes.querySelector('button'))?.focus({preventScroll:true});
  const back=$('[data-action=resume-reading]');if(back)back.hidden=returnToReading?.readingID!==readerID;
  updateReaderOutline();
}

function updateReaderOutline() {
  const scroller = readerScroller();if (!scroller) return;
  const headings = [...scroller.querySelectorAll('.body-heading')];
  const edge = scroller.getBoundingClientRect().top + 64;
  const atEnd = scroller.scrollHeight > scroller.clientHeight && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
  const current = atEnd ? headings.at(-1) : headings.filter(element => element.getBoundingClientRect().top <= edge).at(-1) || headings[0];
  document.querySelectorAll('[data-reader-section]').forEach(button => {
    if (button.dataset.readerSection === current?.dataset.paragraph) button.setAttribute('aria-current','location');else button.removeAttribute('aria-current');
  });
}

function openReaderContents() {
  const item = reading();if (!item) return;
  $('#reader-contents nav').innerHTML = outlineButtons(item);
  updateReaderOutline();
  $('#reader-contents').showModal();
}

function addParagraphNote(index) {
  const item = reading();const quote = item?.paragraphs?.[index];if (!quote) return;
  if (openNoteID) closePassageNote(false);
  const existing = marksFor(item.id).find(mark => mark.kind === 'note' && mark.paragraphIndex === index && mark.start === 0 && mark.end === quote.length);
  const mark = existing || {id:uid(),readingID:item.id,paragraphIndex:index,start:0,end:quote.length,quote,kind:'note',note:'',createdAt:new Date().toISOString()};
  if (!existing) { store.marks.push(mark);draftNoteID = mark.id; }
  openPassageNote(mark);
}

function showMarkActions(ids, target) {
  const marks = ids.map(id => store.marks.find(mark => mark.id === id)).filter(Boolean);
  if (!marks.length) return;
  if (marks.length === 1 && marks[0].kind === 'note') return openPassageNote(marks[0]);
  selectionOrigin = target;
  definitionAnchor = {element:target};
  const menu = $('#selection-menu');
  menu.dataset.mode = marks.length > 1 ? 'choose' : 'actions';
  menu.innerHTML = marks.length > 1 ? marks.map(mark => `<button data-pick-mark="${esc(mark.id)}"><small>${esc(markNames[mark.kind])}</small><span>${esc(mark.quote)}</span></button>`).join('') :
    `${defineButton(marks[0].quote)}<button data-copy-mark="${esc(marks[0].id)}">Copy quote and note</button><button data-edit-note="${esc(marks[0].id)}">${icon('message-square-text',15)} Add note</button><button data-delete-mark="${esc(marks[0].id)}">${icon('trash-2',15)} Remove ${esc(markNames[marks[0].kind].toLowerCase())}</button>`;
  menu.hidden = false;
  const rect = target.getBoundingClientRect(), bounds = menu.getBoundingClientRect();
  menu.style.left = Math.max(8,Math.min(innerWidth - bounds.width - 8,rect.left)) + 'px';
  menu.style.top = Math.max(8,Math.min(innerHeight - bounds.height - 8,rect.bottom + 8)) + 'px';
}

function settingsDialog() {
  closeDefinition();
  $('#appearance-dark').setAttribute('aria-checked',String(appearance === 'dark'));
  $('#reader-settings').showModal();
}

function readerView() {
  if(reading()?.trashedAt)return shell(`<div class="content-wrap"><div class="empty"><h1>This reading is in Trash.</h1><p>Restore it to read it and revisit your notes.</p><button class="primary-button" data-lifecycle="restore" data-reading-id="${esc(readerID)}">Restore reading</button><button class="outline-button" data-route="library">Back to library</button></div></div>`,'Trash');
  const item = reading();
  if (!item) return libraryView();
  if (item.status === 'preparing') {
    return shell(`<div class="reader-layout reader-pending"><div class="reader-main"><div class="reader-toolbar"><button class="back-button" data-route="library">${icon('back', 17)} Library</button><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" class="plain-button">Original ${icon('external', 15)}</a></div><article class="paper pending-paper" aria-busy="true" aria-live="polite"><div class="article-overline">${esc(item.source)}</div><h1>Saving your reading.</h1><p class="pending-description">Preparing the article's text and images. It will open here when ready.</p><div class="pending-lines" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div></article></div></div>`, 'Saving reading', 'Library');
  }
  if (item.status !== 'ready' && !(item.status === 'needsReview' && item.snapshotStored)) {
    return shell(`<div class="content-wrap"><div class="reader-back"><button class="back-button" data-route="inbox">${icon('back', 16)} Back to Inbox</button></div><div class="review-screen"><div class="eyebrow">NEEDS REVIEW</div><h1>${esc(item.title)}</h1><p>${esc(item.issue || 'Kornu could not prepare this link.')}</p><div class="review-actions"><button class="primary-button" data-retry="${esc(item.id)}">Try again</button><a class="outline-button" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Open original ${icon('external', 16)}</a></div></div></div>`, 'Review', 'Inbox');
  }
  if (item.kind === 'book') return bookReaderView(item);
  if (item.snapshotStored && !item.blocks && snapshotErrors.has(item.id)) {
    return shell(`<div class="content-wrap"><div class="review-screen" role="status"><div class="eyebrow">SAVED COPY UNAVAILABLE</div><h1>Could not open this copy.</h1><p>${esc(snapshotErrors.get(item.id))}</p><button class="primary-button" data-action="retry-reading">Try again</button></div></div>`,item.title);
  }
  return integratedReader(item);

}

function positionMarkers() {
  const note = $('.reader-aside');
  if (!note) return;
  const viewport = window.visualViewport;
  const keyboard = viewport ? Math.max(0,innerHeight - viewport.height - viewport.offsetTop) : 0;
  note.style.setProperty('--keyboard',keyboard + 'px');
}

async function hydrateReading(id) {
  if(loadingSnapshots.has(id))return;
  loadingSnapshots.add(id);
  const item=store.readings.find(entry=>entry.id===id),generation=accountGeneration,guard=accountGuard(generation),userID=account?.id;
  let assetsChanged=false;
  try {
    const hadText=Boolean(item.paragraphs && item.blocks);
    let snapshot=await (searchSnapshots.get(id) || localSnapshot(id));guard();
    if(!snapshot && userID){const rows=await cloud.readings();guard();snapshot=rows.find(row=>row.reading_id===id)?.data?.snapshot;if(snapshot){await putSnapshot(`account:${userID}:snapshot:${id}`,snapshot);guard();}}
    if(!snapshot)throw new Error('The article text is unavailable on this device. Reconnect and try again. Your notes remain saved.');
    searchSnapshots.set(id,snapshot);snapshotErrors.delete(id);
    item.paragraphs=snapshot.paragraphs;item.blocks=snapshot.blocks || [];item.images=snapshot.images || [];
    // Text and the search destination become available before saved images finish loading.
    if(!hadText && view==='reader' && readerID===id)render();
    const keys=[...new Set(item.blocks.map(block=>block.assetKey).filter(Boolean))];
    await Promise.all(keys.map(async key=>{
      if(assetURLs.has(key))return;
      try{const blob=await savedAsset(key);guard();if(blob){assetURLs.set(key,URL.createObjectURL(blob));assetsChanged=true;}}
      catch{/* A failed image keeps its placeholder; it never discards the saved text. */}
    }));
  } catch(error){if(generation===accountGeneration)snapshotErrors.set(id,error.message || 'Could not load the saved copy.');}
  finally{if(generation===accountGeneration){loadingSnapshots.delete(id);if((assetsChanged || snapshotErrors.has(id)) && view==='reader' && readerID===id && !openNoteID)render();}}
}

async function warmReadingTarget(event) {
  const target=event.target.closest?.('[data-open],[data-search-open]');
  const id=target?.dataset.open || target?.dataset.searchOpen;
  const item=store.readings.find(item=>item.id===id);
  if(!item?.snapshotStored || item.blocks || searchSnapshots.has(id) || warmingReadings.has(id))return;
  const generation=accountGeneration;warmingReadings.add(id);
  try {const snapshot=await localSnapshot(id);if(snapshot && generation===accountGeneration)searchSnapshots.set(id,snapshot);}
  catch {/* Opening the reading reports unavailable saved text. */}
  finally {if(generation===accountGeneration)warmingReadings.delete(id);}
}
document.addEventListener('pointerover',warmReadingTarget);
document.addEventListener('focusin',warmReadingTarget);

function render() {
  closeDefinition();
  const token = ++bookMountToken;
  if (activeBookView) { activeBookView.close(); activeBookView = null; }
  if (!cloud.configured || !authReady || !account) {
    document.body.dataset.reader = 'false';
    $('#app').innerHTML = accessView();
    return;
  }
  if (view === 'reader' && !reading() && profileLoading) {
    document.body.dataset.reader = 'false';
    $('#app').innerHTML = shell('<div class="content-wrap" role="status"><p>Loading your reading…</p></div>');
    return;
  }
  if (view === 'reader' && (!reading() || reading().kind === 'book')) {
    view = 'library'; readerID = null;
    if (location.hash !== '#/library') history.replaceState(null, '', '#/library');
  }
  const sameReader = view === 'reader' && lastRenderedReader === readerID && Boolean($('#reading-paper')) && !$('#reading-paper .article-body[aria-busy=true]');
  const previousScroll = sameReader ? captureReaderPosition(readerScroller()) : null;
  const activeEditor = sameReader && document.activeElement?.id === 'passage-note-text' ? {
    start:document.activeElement.selectionStart, end:document.activeElement.selectionEnd
  } : null;
  const item = reading();
  if (view === 'reader' && !item?.trashedAt && ['ready', 'needsReview'].includes(item?.status) && item.snapshotStored && !item.blocks && !snapshotErrors.has(item.id) && !loadingSnapshots.has(item.id)) {
    const cached=searchSnapshots.get(item.id);
    if(cached){item.paragraphs=cached.paragraphs;item.blocks=cached.blocks || [];item.images=cached.images || [];}
    hydrateReading(item.id);
  }
  document.body.dataset.arrive = String(forceArrive || lastRenderedView !== view);forceArrive = false;
  // Keep the notebook page across re-renders of the same reading, so only what changed moves.
  const keptRail = sameReader ? $('#reading-paper > .margin-rail') : null;
  keptRail?.remove();
  if (view === 'reader') $('#app').innerHTML = readerView();
  else if (view === 'inbox') $('#app').innerHTML = inboxView();
  else if (view === 'marks') $('#app').innerHTML = marksView();
  else $('#app').innerHTML = libraryView();
  if (keptRail && view === 'reader') $('#reading-paper')?.append(keptRail);
  document.body.dataset.reader = String(Boolean(readerScroller()));
  syncReaderUI();
  if (restoreNotebookPosition && view === 'marks') { restoreNotebookPosition = false;requestAnimationFrame(() => window.scrollTo({top:notebookPosition.y,behavior:'instant'})); }
  positionMarkers();
  const markerPaper = $('#reading-paper');
  if (markerPaper && document.fonts) document.fonts.ready.then(() => {
    if (view === 'reader' && $('#reading-paper') === markerPaper) positionMarkers();
  });
  if (view === 'reader' && item?.kind === 'book' && item.status === 'ready') mountBookReader(item.id, token);
  if (view === 'reader' && item?.kind !== 'book') {
    if (sameReader) restoreReaderPosition(readerScroller(),previousScroll);
    else restorePosition();
  }
  if (activeEditor) requestAnimationFrame(() => {
    const field = $('#passage-note-text');
    field?.focus({preventScroll:true});
    field?.setSelectionRange(activeEditor.start, activeEditor.end);
  });
  emphasizeMarks();
  if(view==='library' && lastRenderedView!=='library' && libraryJourney) {
    const generation=accountGeneration,journey=libraryJourney;
    requestAnimationFrame(()=>{
      if(view!=='library' || accountGeneration!==generation || bookMountToken!==token)return;
      const origin=[...document.querySelectorAll('[data-open],[data-search-open]')].find(button=>(button.dataset.open || button.dataset.searchOpen)===journey.id);
      origin?.focus({preventScroll:true});window.scrollTo({top:journey.y,behavior:'instant'});
    });
  }
  if (view === 'reader') { layoutMargin();scheduleMargin();document.fonts?.ready.then(scheduleMargin); }
  else $('#spread-resizer')?.setAttribute('hidden', '');
  lastRenderedView=view;
  lastRenderedReader = view === 'reader' ? readerID : null;
}

function restorePosition() {
  const item = reading(), scroller = readerScroller();if (!item?.paragraphs || !scroller) return;
  if(applySearchHit())return;
  const pending = sessionStorage.getItem('kornu.jump');
  if (pending) { sessionStorage.removeItem('kornu.jump');requestAnimationFrame(() => jumpTo(pending));return; }
  let position = readerPositions.get(item.id);
  if (!position) { try { position = JSON.parse(sessionStorage.getItem(readerPositionKey(item.id))); } catch {} }
  requestAnimationFrame(() => {
    if (readerScroller() !== scroller) return;
    if (position) restoreReaderPosition(scroller,position);
    else scroller.scrollTo({top:Math.max(0,(store.progress[item.id] || 0)/100*(scroller.scrollHeight-scroller.clientHeight)),behavior:'instant'});
    updateReaderOutline();
  });
}

function jumpTo(id) {
  const mark = store.marks.find((entry) => entry.id === id);
  if (!mark) return;
  if (view !== 'reader' || readerID !== mark.readingID) { sessionStorage.setItem('kornu.jump', id); route('reader', mark.readingID); return; }
  document.querySelectorAll('.is-current-passage').forEach(element => element.classList.remove('is-current-passage'));
  const fragment = [...document.querySelectorAll('#reading-paper [data-mark-ids]')]
    .find(element => element.dataset.markIds.split(' ').includes(id));
  const paragraph = $(`[data-paragraph="${mark.paragraphIndex}"] .article-paragraph`);
  const target = fragment || paragraph;
  if (target) {
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.focus({preventScroll:true});
    target.scrollIntoView({behavior:'instant',block:'center'});
    target.classList.add('is-current-passage');
  }
}

let modalOrigin=null;
function showModal(html) {
  closeDefinition();
  modalOrigin=document.activeElement;
  $('#modal-root').innerHTML = `<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" tabindex="-1">${html}</div></div>`;
  $('#app').inert=true;
  const heading=$('.modal h2');if(heading){heading.id='modal-title';$('.modal').setAttribute('aria-labelledby','modal-title');}
  ($('.modal input, .modal textarea') || $('.modal button') || $('.modal'))?.focus({preventScroll:true});
}
function closeModal() { $('#modal-root').innerHTML = '';$('#app').inert=false;pendingRestore=null;if(modalOrigin?.isConnected)modalOrigin.focus({preventScroll:true});modalOrigin=null; }

function addModal() {
  showModal(`<div class="modal-overline">ADD TO KORNU</div><button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Bring a reading in.</h2><p>Save an article to read and mark up later.</p><form id="add-form"><label for="article-url">Article URL</label><input id="article-url" type="url" placeholder="https://example.com/article" required autofocus><div class="modal-actions"><button class="primary-button" type="submit">Save link ${icon('arrow', 16)}</button></div></form>`);
}

function openPassageNote(mark) {
  if (view !== 'reader' || mark.readingID !== readerID) { jumpTo(mark.id); return; }
  if (openNoteID && openNoteID !== mark.id) closePassageNote(false);
  const position = captureReaderPosition(readerScroller());
  if (focusReading) { focusReading = false;$('.product-reader')?.classList.remove('is-focus-reading'); }
  activePassageID = mark.id;
  openNoteID = mark.id;
  annotationKind = 'note';
  showReaderMarks = true;
  refreshParagraph(mark.paragraphIndex);
  refreshReaderNotes();
  positionMarkers();
  const field = $('#passage-note-text');
  field?.focus({preventScroll:true});
  field?.setSelectionRange(field.value.length, field.value.length);
  restoreReaderPosition(readerScroller(),position);
}

function closePassageNote(resume = true) {
  const position = captureReaderPosition(readerScroller());
  const mark = store.marks.find(entry => entry.id === openNoteID);
  if (!mark) { openNoteID = null; return; }
  if (convertedMark?.id === mark.id && !mark.note?.trim()) Object.assign(mark,convertedMark);
  convertedMark=null;
  if (mark.id === draftNoteID && !mark.note?.trim()) {
    store.marks = store.marks.filter(entry => entry.id !== mark.id);
    save(mark.readingID);
  }
  draftNoteID = null;
  openNoteID = null;
  if (mark.note?.trim()) settledNoteID = mark.id;
  if (matchMedia('(max-width: 820px)').matches) showReaderMarks = false;
  refreshParagraph(mark.paragraphIndex);
  refreshReaderNotes();
  restoreReaderPosition(readerScroller(),position);
  if (resume) {
    const anchor = $(`.text-segment[data-edit-note="${mark.id}"]`) || $(`[data-paragraph="${mark.paragraphIndex}"] .article-paragraph`);
    if (anchor) { if (!anchor.hasAttribute('tabindex')) anchor.tabIndex = -1; anchor.focus({preventScroll:true}); }
  }
}

function articleNoteModal() {
  const item = reading(); if (!item) return;
  showModal(`<div class="modal-overline">READING NOTE</div><button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Why this reading?</h2><p>A place for the thought you want to keep about the whole article.</p><form id="article-note-form"><label for="article-note-text">Your thought</label><textarea id="article-note-text" rows="7" placeholder="What made you save it?">${esc(store.articleNotes[item.id] || '')}</textarea><div class="modal-actions"><button type="button" class="outline-button" data-action="close-modal">Cancel</button><button class="primary-button" type="submit">Save note ${icon('check', 16)}</button></div></form>`);
}

function hideSelection() { delete document.body.dataset.selectionTool; selection = null; $('#selection-menu').hidden = true; window.getSelection()?.removeAllRanges(); }

function defineButton(text) {
  const word = dictionaryWord(text);
  return word ? `<button data-define-word="${esc(word)}" aria-haspopup="dialog">${icon('book',16)}<span>Define</span></button>` : '';
}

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
  closeDefinition();hideSelection();definitionCurrentWord=word;
  const request = new AbortController();definitionRequest=request;
  const bubble = $('#word-definition');
  bubble.innerHTML = `<header><div><span class="definition-label">ENGLISH DICTIONARY</span><h2 id="definition-word">${esc(word)}</h2></div><button data-close-definition aria-label="Close definition">${icon('close',18)}</button></header><div class="definition-body" aria-live="polite" aria-busy="true"><p role="status">Looking up this word…</p></div><footer>Via <a href="https://dictionaryapi.dev/" target="_blank" rel="noopener noreferrer">Free Dictionary API</a><span>Only this word is sent for lookup.</span></footer>`;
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

function inspectSelection() {
  if (view !== 'reader' || $('#modal-root').children.length || $('.reader-dialog[open]')) return;
  if (document.activeElement?.closest('#word-definition')) return;
  const selected = window.getSelection();
  if (!selected || selected.isCollapsed || !selected.rangeCount) return;
  const range = selected.getRangeAt(0);
  const startParagraph = range.startContainer.parentElement?.closest('[data-paragraph]');
  const endParagraph = range.endContainer.parentElement?.closest('[data-paragraph]');
  if (!startParagraph || startParagraph !== endParagraph) return;
  closeDefinition();
  const para = $('.article-paragraph', startParagraph);
  const measure = range.cloneRange(); measure.selectNodeContents(para); measure.setEnd(range.startContainer, range.startOffset);
  const start = measure.toString().length;
  const quote = range.toString();
  if (!quote.trim() || quote.length > 600) return;
  selection = { paragraphIndex: Number(startParagraph.dataset.paragraph), start, end: start + quote.length, quote };
  selectionOrigin = para;
  definitionAnchor = {range:range.cloneRange(),element:para};
  const rect = range.getBoundingClientRect();
  const menu = $('#selection-menu');
  menu.dataset.mode = 'actions';
  menu.innerHTML = `<button data-mark-kind="highlight"><span class="selection-tool-icon">${icon("highlighter",17)}</span><span>Highlight</span></button><button data-mark-kind="underline"><span class="selection-tool-icon">${icon("underline",17)}</span><span>Underline</span></button><button data-mark-kind="note"><span class="selection-tool-icon">${icon("message-square-text",17)}</span><span>Add note</span></button>${defineButton(quote)}`;
  menu.hidden = false;
  const {width,height} = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(innerWidth - width - 8, rect.left + (rect.width - width)/2)) + 'px';
  menu.style.top = Math.max(8,Math.min(innerHeight-height-8,rect.top > height + 12 ? rect.top-height-8 : rect.bottom+8)) + 'px';
}

function addMark(kind) {
  if (!selection || !reading()) return;
  if (openNoteID) closePassageNote(false);
  const mark = { id: uid(), readingID: readerID, kind, ...selection, note: '', createdAt: new Date().toISOString() };
  store.marks.push(mark); activePassageID = mark.id;hideSelection();
  if (kind === 'note') { draftNoteID = mark.id; openPassageNote(mark); }
  else { save(readerID); render(); sweepMark(mark.id); notify(`${markNames[kind]} saved.`); }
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
  item.status = 'preparing'; item.issue = ''; save(item.id); route('reader', item.id);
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
    notify(item.status === 'ready' ? `Reading saved${pictures.length ? ` with ${pictures.length - failed} images` : ''}.` : 'Only a preview was found.');
  } catch (error) { if(generation!==accountGeneration)return;item.status = 'needsReview'; item.issue = error.message || 'Import failed.'; notify('This link needs review.'); }
  if (fromClip && item.status === 'ready') arrivingClipID = item.id;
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
  if (location.hash.startsWith('#/clip?')) history.replaceState(null, '', '#/library');
  let url;
  try {
    url = new URL(rawURL);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid article link.');
  } catch { document.documentElement.dataset.kornuClipState = 'invalid'; notify('This clip does not contain a valid article link.'); return; }
  const existing = store.readings.find((item) => item.url === url.href && !item.id.startsWith('sample-'));
  if (existing) {
    if(existing.trashedAt){document.documentElement.dataset.kornuClipState='review';document.documentElement.dataset.kornuClipReadingId=existing.id;document.documentElement.dataset.kornuClipIssue='This reading is in Trash. Restore it in Kornu.';readingOptions(existing.id);return;}
    route('reader', existing.id);
    document.documentElement.dataset.kornuClipReadingId = existing.id;
    document.documentElement.dataset.kornuClipIssue = existing.issue || '';
    document.documentElement.dataset.kornuClipState = existing.status === 'ready' ? 'saved' : 'review';
    notify('Already in your library.');
    return;
  }
  importLink(url.href, null, true);
}

async function importBookFile(file) {
  if (!file) return;
  const generation = accountGeneration;
  closeModal();
  notify('Preparing your book…');
  try {
    const result = await inspectBook(file);
    if (generation !== accountGeneration) return;
    const id = uid();
    const coverAssetKey = result.cover ? `${id}:image:0` : null;
    await writeBook(id, result.file);
    if(generation!==accountGeneration)return;
    if (coverAssetKey) {
      await writeAsset(coverAssetKey, result.cover);
      if(generation!==accountGeneration)return;
      assetURLs.set(coverAssetKey, URL.createObjectURL(result.cover));
    }
    if (generation !== accountGeneration) return;
    const item = {
      id, kind: 'book', title: result.title, source: result.format,
      subtitle: result.author || 'A book from your files', byline: result.author,
      format: result.format, filename: result.file.name, fileType: result.file.type,
      coverAssetKey, status: 'ready', savedAt: new Date().toISOString(), bookLocation: null
    };
    store.readings.unshift(item);
    save(id);
    route('reader', id);
    notify(`${result.format} added to your library.`);
  } catch (error) {
    if(generation!==accountGeneration)return;
    showModal(`<div class="modal-overline">BOOK IMPORT</div><button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Could not open this file.</h2><p>${esc(error.message || 'This book could not be read.')}</p><div class="modal-actions"><button class="primary-button" data-action="add">Choose another reading</button></div>`);
  }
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
function exportNotes(id=null) {
  const items=id?visibleReadings().filter(item=>item.id===id):visibleReadings();
  const ids=new Set(items.map(item=>item.id));
  const marks=persistedMarks().filter(mark=>ids.has(mark.readingID) && (id || ((notebookKind==='all' || mark.kind===notebookKind) && matchesSearch(`${mark.quote} ${mark.note || ''} ${items.find(item=>item.id===mark.readingID)?.title || ''}`,search))));
  const selected=id?items:items.filter(item=>marks.some(mark=>mark.readingID===item.id));
  if(!selected.length){notify('There are no notes to export.');return;}
  downloadText(id?'kornu-reading-notes.md':'kornu-notebook.md',notesMarkdown(selected,marks,store.articleNotes),'text/markdown');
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
    showModal(`<div class="modal-overline">RESTORE BACKUP</div><button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Bring your readings back.</h2><p>Your existing readings and notes will stay intact.</p><dl class="restore-summary"><div><dt>New readings</dt><dd>${added}</dd></div><div><dt>Changed versions kept separately</dt><dd>${changed}</dd></div><div><dt>Identical readings skipped</dt><dd>${identical}</dd></div></dl><p>Restored readings will be saved to this profile. Archive and Trash states are preserved.</p><div class="modal-actions"><button class="outline-button" data-action="close-modal">Cancel</button><button class="primary-button" data-action="confirm-restore" ${plan.entries.length?'':'disabled'}>Restore ${plan.entries.length} reading${plan.entries.length===1?'':'s'}</button></div>`);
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
    const next={...store,readings:[...entries.map(entry=>entry.item),...store.readings],marks:[...persistedMarks(),...entries.flatMap(entry=>entry.marks)],articleNotes:{...store.articleNotes},progress:{...store.progress}};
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
    closeModal();collection='active';view='library';readerID=null;history.replaceState(null,'','#/library');render();scheduleCloudSync(0);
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
  if(view==='reader' && readerID===id){openNoteID=draftNoteID=null;readerID=copy.item.id;history.replaceState(null,'',`#/reader/${readerID}`);lastRenderedReader=null;render();}
  if(remote?.item?.id===id) {
    if(remote.snapshot){await putSnapshot(`account:${account.id}:snapshot:${id}`,remote.snapshot);guard();searchSnapshots.set(id,remote.snapshot);}
    if((changeVersions.get(id) || 0)===editVersion){
      const at=store.readings.findIndex(item=>item.id===id);store.readings[at]=remote.item;
      store.marks=store.marks.filter(mark=>mark.readingID!==id).concat(remote.marks || []);
      store.progress[id]=remote.progress || 0;store.articleNotes[id]=remote.articleNote || '';dirtyReadings.delete(id);
      revisions.set(id,result.revision);
    }
  } else {dirtyReadings.delete(id);revisions.delete(id);}
  persistStore();persistPending();render();
  notify('Another device changed this reading. Both versions have been kept.');
}

async function preloadCovers() {
  const generation = accountGeneration;
  const keys = [...new Set(store.readings.map((item) => item.coverAssetKey).filter(Boolean))];
  if (!keys.length) return;
  await Promise.all(keys.map(async (key) => {
    if (assetURLs.has(key)) return;
    const blob = await savedAsset(key).catch(() => null);
    if (blob && generation === accountGeneration) assetURLs.set(key, URL.createObjectURL(blob));
  }));
  if (generation === accountGeneration && (view === 'library' || view === 'reader') && !openNoteID && !$('#article-note-text')) render();
}

// Link every fragment of a mark, including ranges split by rich text or overlaps.
function emphasizeMarks() {
  const focusedMark = document.activeElement?.closest('[data-mark-ids]');
  const source = hoveredMark?.isConnected ? hoveredMark : focusedMark;
  const ids = new Set(source?.dataset.markIds.split(' ') || []);
  document.querySelectorAll('#reading-paper [data-mark-ids], .reader-aside [data-mark-ids]').forEach(element => {
    const matches = element.dataset.markIds.split(' ').some(id => ids.has(id));
    element.classList.toggle('is-mark-linked', matches);
  });
}

document.addEventListener('pointerover', event => {
  if (event.pointerType === 'touch') return;
  const mark = event.target.closest('[data-mark-ids]');
  if (mark === hoveredMark) return;
  hoveredMark = mark;
  emphasizeMarks();
});
document.addEventListener('pointerout', event => {
  if (event.pointerType === 'touch') return;
  const next = event.relatedTarget?.closest?.('[data-mark-ids]') || null;
  if (next === hoveredMark) return;
  hoveredMark = next;
  emphasizeMarks();
});
document.addEventListener('focusin', emphasizeMarks);
document.addEventListener('focusout', () => queueMicrotask(emphasizeMarks));

document.addEventListener('click', (event) => {
  const target = event.target.closest('[data-collection],[data-search-open],[data-reading-options],[data-lifecycle],[data-export-reading],[data-copy-mark],[data-define-word],[data-close-definition],[data-retry-definition],[data-reader-filter],[data-add-paragraph],[data-reader-section],[data-inspect-marks],[data-pick-mark],[data-notebook-kind],[data-browse-mark],[data-annotation-kind],[data-route],[data-open],[data-action],[data-filter],[data-mark-kind],[data-edit-note],[data-close-note],[data-delete-mark],[data-jump],[data-retry],[data-book-href]');
  if (!target) {
    if (event.target.classList.contains('modal-backdrop')) closeModal();
    return;
  }
  if(target.dataset.readingOptions){readingOptions(target.dataset.readingOptions);return;}
  if(target.dataset.lifecycle){moveReading(target.dataset.readingId,target.dataset.lifecycle);return;}
  if(target.dataset.searchOpen){openSearchReading(target.dataset.searchOpen);return;}
  if(target.dataset.exportReading){exportNotes(target.dataset.exportReading);return;}
  if(target.dataset.copyMark){copyMark(target.dataset.copyMark);return;}
  if (target.hasAttribute('data-define-word')) { showDefinition(target.dataset.defineWord);return; }
  if (target.hasAttribute('data-close-definition')) { closeDefinition(true);return; }
  if (target.hasAttribute('data-retry-definition')) { showDefinition(definitionCurrentWord);return; }
  if (target.hasAttribute('data-inspect-marks') && window.getSelection()?.isCollapsed) {
    const ids = target.dataset.inspectMarks.split(' ');
    if (openNoteID) closePassageNote(false);
    showMarkActions(ids,target.isConnected ? target : document.querySelector(`[data-mark-ids~="${ids.find(id => store.marks.some(mark => mark.id === id))}"]`));return;
  }
  if (target.dataset.pickMark) { const mark = store.marks.find(mark => mark.id === target.dataset.pickMark);hideSelection();if (mark) showMarkActions([mark.id],document.querySelector(`#reading-paper [data-mark-ids~="${mark.id}"]`));return; }
  if (target.dataset.readerFilter) { readerNotesFilter = target.dataset.readerFilter;refreshReaderNotes();document.querySelector(`[data-reader-filter="${readerNotesFilter}"]`)?.focus({preventScroll:true});return; }
  if (target.hasAttribute('data-add-paragraph')) { addParagraphNote(Number(target.dataset.addParagraph));return; }
  if (target.hasAttribute('data-reader-section')) {
    rememberReadingPlace();
    if (openNoteID) closePassageNote(false);
    $('#reader-contents').close();
    const section = document.querySelector(`#reading-paper [data-paragraph="${Number(target.dataset.readerSection)}"]`);
    const scroller = readerScroller();
    if (section && scroller) { scroller.scrollBy({top:section.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24,behavior:'instant'});const heading = section.querySelector('.article-paragraph');heading.tabIndex=-1;heading.focus({preventScroll:true}); }
    syncReaderUI();return;
  }
  if (target.dataset.notebookKind) { notebookKind = target.dataset.notebookKind; forceArrive = true; render(); document.querySelector(`[data-notebook-kind="${notebookKind}"]`)?.focus({preventScroll:true}); return; }
  if (target.dataset.browseMark) { browseMark(Number(target.dataset.browseMark)); return; }
  if (target.dataset.annotationKind) { openAnnotationCategory(target.dataset.annotationKind); return; }
  if (target.dataset.route) { if (openNoteID) closePassageNote(false); hideSelection(); route(target.dataset.route); return; }
  if (target.dataset.open) { if (openNoteID) closePassageNote(false); hideSelection(); route('reader', target.dataset.open); return; }
  if (target.dataset.bookHref) { activeBookView?.goTo(target.dataset.bookHref); $('#book-toc').hidden = true; return; }
  if (target.dataset.filter) { filter = target.dataset.filter; render(); return; }
  if (target.dataset.markKind) { addMark(target.dataset.markKind); return; }
  if (target.dataset.editNote) { if (target.closest('.reader-aside')) { rememberReadingPlace();jumpTo(target.dataset.editNote); } event.preventDefault(); const mark = store.marks.find(entry => entry.id === target.dataset.editNote); if (mark) { if (mark.kind !== 'note') { convertedMark={...mark};mark.kind='note'; }hideSelection();openPassageNote(mark); } return; }
  if (target.hasAttribute('data-close-note')) { closePassageNote(); return; }
  if (target.dataset.deleteMark) {
    const mark = store.marks.find(entry => entry.id === target.dataset.deleteMark);
    if (!mark) return;
    removedMark = {mark:{...mark},index:store.marks.indexOf(mark)};
    store.marks = store.marks.filter(entry => entry.id !== mark.id);openNoteID=draftNoteID=null;
    save(mark.readingID);closeModal();hideSelection();render();
    notify('Passage removed.');$('#toast').insertAdjacentHTML('beforeend',' <button data-action="undo-mark">Undo</button>');return;
  }

  if (target.dataset.jump) {
    if (target.closest('.reader-aside')) { rememberReadingPlace(); activePassageID = target.dataset.jump; }
    jumpTo(target.dataset.jump);
    refreshReaderNotes();
    return;
  }
  if (target.dataset.retry) { const item = store.readings.find((entry) => entry.id === target.dataset.retry); if (item) importLink(item.url, item.id); return; }
  const action = target.dataset.action;
  if (action === 'reader-settings') settingsDialog();
  else if (action === 'reader-contents') openReaderContents();
  else if (action === 'add-paragraph-note') { const top = readerScroller()?.getBoundingClientRect().top || 0;const paragraph = [...document.querySelectorAll('#reading-paper [data-paragraph]:not(.body-heading)')].find(element => element.getBoundingClientRect().bottom > top + 20);if (paragraph) addParagraphNote(Number(paragraph.dataset.paragraph)); }
  else if (action === 'dismiss-reader-pane') { if (openNoteID) closePassageNote();else { showReaderMarks=false;refreshReaderNotes();$('[data-action=toggle-marks]')?.focus({preventScroll:true}); } }
  else if (action === 'undo-mark' && removedMark) { store.marks.splice(removedMark.index,0,removedMark.mark);save(removedMark.mark.readingID);removedMark=null;render();notify('Passage restored.'); }
  else if (action === 'add') addModal();
  else if (action === 'account') accountModal();
  else if (action === 'sign-in-google') cloud.signIn().catch((error) => notify(error.message || 'Google sign-in could not start.'));
  else if (action === 'sign-out') cloud.signOut().then(() => { closeModal(); switchAccount(null); }).catch((error) => notify(error.message || 'Sign out failed.'));
  else if (action === 'copy-browser-library') copyBrowserLibrary();
  else if (action === 'close-modal') closeModal();
  else if (action === 'close-reader') { hideSelection(); location.hash = '#/library'; }
  else if (action === 'focus-search') { if (view === 'reader') route('library'); requestAnimationFrame(() => $('#library-search')?.focus()); }
  else if (action === 'toggle-marks') { const position = captureReaderPosition(readerScroller());const wasOpen = showReaderMarks && !focusReading;if (openNoteID) closePassageNote(false);focusReading=false;$('.product-reader')?.classList.remove('is-focus-reading');showReaderMarks = !wasOpen;refreshReaderNotes();restoreReaderPosition(readerScroller(),position);if (!showReaderMarks) $('[data-action=toggle-marks]')?.focus({preventScroll:true});positionMarkers(); }
  else if (action === 'focus-reading') toggleReadingFocus();
  else if (action === 'resume-reading' && returnToReading?.readingID === readerID) {
    const position = returnToReading.position;returnToReading = null;
    if (openNoteID) closePassageNote(false);
    refreshReaderNotes();restoreReaderPosition(readerScroller(),position);
    const block = Number.isInteger(position?.index) && document.querySelector(`#reading-paper [data-paragraph="${position.index}"] .article-paragraph`);
    if (block) { block.tabIndex=-1;block.focus({preventScroll:true}); }else readerScroller()?.focus({preventScroll:true});
    updateReaderOutline();
  }
  else if (action === 'article-note') articleNoteModal();
  else if (action === 'book-toc') { const toc = $('#book-toc'); if (toc) toc.hidden = !toc.hidden; }
  else if (action === 'book-prev') activeBookView?.prev();
  else if (action === 'book-next') activeBookView?.next();
  else if (action === 'finish') { store.progress[readerID] = 100; save(readerID); target.classList.add('is-done');target.innerHTML = `Finished ${icon('check',15)}`;updateSpine(); notify('Marked as finished.'); }
  else if (action === 'backup') backup();
  else if(action==='restore-backup'){closeModal();$('#backup-file').value='';$('#backup-file').click();}
  else if(action==='confirm-restore')confirmRestore();
  else if(action==='retry-reading'){snapshotErrors.delete(readerID);hydrateReading(readerID);render();}
  else if(action==='retry-sync'){retryDelay=2000;flushCloudSync();}
  else if(action==='retry-search'){indexingErrors.clear();refreshProfile().then(()=>{indexLibrary();renderKeepingSearch();});}
  else if(action==='export-notebook')exportNotes();
  else if(action==='undo-collection' && collectionUndo?.generation===accountGeneration){const previous=collectionUndo;collectionUndo=null;const item=store.readings.find(item=>item.id===previous.id);if(item){item.archivedAt=previous.archivedAt;item.trashedAt=previous.trashedAt;save(item.id);returningID=item.id;render();returningID=null;notify('Library change undone.');}}
});

document.addEventListener('submit', (event) => {
  if (event.target.closest('.reader-dialog')) return;
  event.preventDefault();
  if (event.target.id === 'add-form') {
    const url = $('#article-url').value.trim();
    const existing = store.readings.find((item) => item.url === url && !item.id.startsWith('sample-'));
    if (existing) { closeModal();if(existing.trashedAt)readingOptions(existing.id);else route('reader',existing.id);return; }
    closeModal(); importLink(url);
  } else if (event.target.id === 'article-note-form') {
    store.articleNotes[readerID] = $('#article-note-text').value.trim(); save(readerID); closeModal(); render(); notify('Reading note saved.');
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'passage-note-text') {
    const mark = store.marks.find((entry) => entry.id === event.target.closest('[data-note-id]')?.dataset.noteId);
    if (mark) { mark.note = event.target.value; scheduleMargin(); const tick = $('.note-save-indicator');if (tick) { tick.classList.remove('is-saved');clearTimeout(tick.timer);tick.timer = setTimeout(() => tick.classList.add('is-saved'), 550); } const stored = save(mark.readingID); $('.passage-note-status').setAttribute('data-cloud-status',''); $('.passage-note-status').textContent = stored ? cloudStatus : 'Couldn’t save on this device · keep this tab open';const count=$('.desk-total');if(count) count.textContent=marksFor(readerID).length; }
  }
  if (event.target.id === 'library-search') {
    search = event.target.value;
    if(view==='library' && search.trim())indexLibrary();
    const caret = event.target.selectionStart;
    render();
    const input = $('#library-search'); input?.focus(); input?.setSelectionRange(caret, caret);
  }
});
document.addEventListener('change', (event) => {
  if(event.target.id==='library-collection'){collection=event.target.value;filter='all';search='';render();$('#library-collection')?.focus({preventScroll:true});}
  if (event.target.id === 'status-filter') { filter = event.target.value; render(); }
  if(event.target.id==='backup-file')prepareRestore(event.target.files?.[0]);
  if (event.target.id === 'book-file') importBookFile(event.target.files?.[0]);
});

$('#selection-menu').addEventListener('pointerover', event => {
  const tool = event.target.closest('[data-mark-kind]');
  if (tool && event.pointerType !== 'touch') document.body.dataset.selectionTool = tool.dataset.markKind;
});
$('#selection-menu').addEventListener('pointerleave', () => { delete document.body.dataset.selectionTool; });
$('#selection-menu').addEventListener('focusin', event => {
  const tool = event.target.closest('[data-mark-kind]');
  if (tool) document.body.dataset.selectionTool = tool.dataset.markKind;
});
$('#selection-menu').addEventListener('focusout', () => { delete document.body.dataset.selectionTool; });
$('#selection-menu').addEventListener('pointerdown', event => { if (event.target.closest('button')) event.preventDefault(); });
window.visualViewport?.addEventListener('resize', positionMarkers);
window.visualViewport?.addEventListener('scroll', positionMarkers);
document.addEventListener('mouseup', () => setTimeout(inspectSelection, 0));
document.addEventListener('touchend', () => setTimeout(inspectSelection, 180), { passive: true });
let readerEscapeHandled = false;
document.addEventListener('keyup', event => {
  if (event.key === 'Escape') { if (readerEscapeHandled) { readerEscapeHandled=false;return; }if ($('.reader-dialog[open]')) return;return; }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Shift') setTimeout(inspectSelection,0);
});
document.addEventListener('pointerdown', event => {
  document.body.dataset.input = 'pointer';
  if (!event.target.closest('#word-definition')) closeDefinition();
}, {capture:true});
document.addEventListener('focusin', event => {
  if (!event.target.closest('#word-definition')) closeDefinition();
});
document.addEventListener('keydown', (event) => {
  document.body.dataset.input = 'keyboard';
  if (event.isComposing || $('.reader-dialog[open]')) return;
  if (event.key === 'Escape') {
    readerEscapeHandled=true;event.preventDefault();
    if (!$('#word-definition').hidden) { closeDefinition(true);return; }
    if ($('#modal-root').children.length) { closeModal();return; }
    if (!$('#selection-menu').hidden) { const origin=selectionOrigin;hideSelection();origin?.focus({preventScroll:true});return; }
    if (openNoteID) { closePassageNote();return; }
    if (showReaderMarks) { showReaderMarks=false;refreshReaderNotes();$('[data-action=toggle-marks]')?.focus({preventScroll:true});return; }
    const details=$('.product-reader :is(.reader-more,.reader-type-menu)[open]');if(details) { details.open=false;details.querySelector('summary').focus(); }return;
  }
  if($('.modal')) {
    if(event.key==='Tab'){const modal=$('.modal'),controls=[...modal.querySelectorAll('button,input,textarea,select,a[href]')].filter(control=>!control.disabled && !control.hidden),first=controls[0],last=controls.at(-1);if(!modal.contains(document.activeElement) || (event.shiftKey && document.activeElement===first) || (!event.shiftKey && document.activeElement===last)){event.preventDefault();(event.shiftKey?last:first)?.focus();}}
    return;
  }
  if (event.key === 'Tab' && $('.product-reader .reader-aside[aria-modal=true]')) {
    const pane=$('.reader-aside');const controls=[...pane.querySelectorAll('button,input,textarea,select')].filter(e=>!e.disabled&&e.getClientRects().length);const first=controls[0],last=controls.at(-1);
    if (!pane.contains(document.activeElement) || (event.shiftKey&&document.activeElement===first) || (!event.shiftKey&&document.activeElement===last)) {event.preventDefault();(event.shiftKey?last:first)?.focus();}return;
  }
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.text-segment[data-inspect-marks]')) {
    event.preventDefault(); event.target.click(); return;
  }
  if (event.target.id === 'passage-note-text' && (event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); closePassageNote(); return; }
  if (!['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName) && !event.metaKey && !event.ctrlKey && event.key.toLowerCase() === 'n' && selection) { event.preventDefault(); addMark('note'); return; }
  if (activeBookView && !$('#modal-root').children.length && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); activeBookView.goLeft(); }
    if (event.key === 'ArrowRight') { event.preventDefault(); activeBookView.goRight(); }
  }
});
window.addEventListener('online',()=>{retryDelay=2000;refreshProfile();});
window.addEventListener('focus',refreshProfile);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshProfile();});
window.addEventListener('resize', () => {positionMarkers();syncReaderUI();positionDefinition();});
window.visualViewport?.addEventListener('resize',positionDefinition);
window.visualViewport?.addEventListener('scroll',positionDefinition);
document.addEventListener('scroll', event => {
  if (event.target !== readerScroller()) return;
  closeDefinition();
  const menu=$('#selection-menu');menu.hidden=true;selection=null;
  rememberPosition();updateReaderOutline();
  const scroller=readerScroller(), activeID=readerID;
  clearTimeout(progressTimer);
  progressTimer=setTimeout(()=>{
    if(readerID!==activeID||!scroller)return;
    const max=scroller.scrollHeight-scroller.clientHeight;
    if(max>0){const progress=Math.max(store.progress[activeID]||0,Math.min(99,Math.round(scroller.scrollTop/max*100)));if(progress!==store.progress[activeID]){store.progress[activeID]=progress;save(activeID);}}
  },400);
},{passive:true,capture:true});
window.addEventListener('hashchange', () => {
  rememberPosition();
  if(view==='library' && !routedFromLibrary && location.hash!=='#/library')libraryJourney={y:scrollY,id:document.activeElement?.dataset.open || document.activeElement?.dataset.searchOpen || null};
  routedFromLibrary=false;
  if (openNoteID) closePassageNote(false);
  pendingClipURL = clipFromHash() || pendingClipURL;
  if (pendingClipURL) sessionStorage.setItem('kornu.pendingClip', pendingClipURL);
  const parts = location.hash.split('/');
  const fromView = view, fromID = readerID;
  view = ['inbox', 'library', 'marks', 'reader'].includes(parts[1]) ? parts[1] : 'library';
  readerID = view === 'reader' ? parts[2] : null;
  selection = null; $('#selection-menu').hidden = true;
  openNoteID = null;
  annotationKind = null;
  returnToReading = null;
  activePassageID = null;
  showReaderMarks = false;
  transitionView(() => { window.scrollTo({ top: 0, behavior: 'instant' }); render(); }, fromView, view, fromID, readerID); importPendingClip();
});

$('#appearance-dark').addEventListener('click', () => {
  appearance = appearance === 'dark' ? 'light' : 'dark';
  const apply = () => { document.documentElement.dataset.theme = appearance; };
  if (typeof document.startViewTransition === 'function' && !reducedMotion()) { document.documentElement.dataset.vt = 'theme';document.startViewTransition(apply).finished.finally(() => delete document.documentElement.dataset.vt); } else apply();
  $('#appearance-dark').setAttribute('aria-checked',String(appearance === 'dark'));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',appearance === 'dark' ? '#0f0e0d' : '#e9e5dc');
  try { localStorage.setItem('kornu.appearance.v1',appearance); } catch { notify('Appearance changed for this visit only.'); }
});
for (const dialog of document.querySelectorAll('.reader-dialog')) {
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect=dialog.getBoundingClientRect();
    if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();
  });
}

/* ---- Keyboard layer: command bar, library cursor, reading shortcuts ---- */
function saveFromCommand(raw) {
  let url;try { url = new URL(raw.trim()); } catch { return; }
  if (!/^https?:$/.test(url.protocol)) return;
  const existing = store.readings.find(item => item.url === url.href && !item.id.startsWith('sample-'));
  if (existing) { if (existing.trashedAt) readingOptions(existing.id);else route('reader', existing.id);return; }
  importLink(url.href);
}
function commandCandidates(query) {
  const q = query.trim(), out = [];
  if (/^https?:\/\/\S+\.\S+/i.test(q)) {
    const shown = q.replace(/^https?:\/\/(www\.)?/i, '');
    out.push({group:'Save', always:true, icon:icon('plus',14), title:q, html:`Save <mark>${esc(shown.length > 52 ? shown.slice(0, 52) + '…' : shown)}</mark> to Kornu`, preview:{kicker:'New link', title:'Kornu fetches a clean reading copy and adds it to your library.', body:'Keep reading while it prepares. It will be ready on your iPad too.'}, run:() => saveFromCommand(q)});
  }
  const live = store.readings.filter(item => !item.trashedAt);
  const byID = new Map(live.map(item => [item.id, item]));
  for (const item of live) {
    const progress = store.progress[item.id] || 0, count = marksFor(item.id).length;
    out.push({group:'Readings', icon:icon('book',14), title:item.title, body:item.subtitle, meta:item.source,
      preview:{kicker:`${item.source} · ${minutes(item)} min read${item.archivedAt ? ' · Archived' : ''}`, title:item.title, body:item.subtitle || '', progress, extra:count ? `${count} mark${count === 1 ? '' : 's'}` : ''},
      run:() => route('reader', item.id)});
  }
  for (const mark of store.marks) {
    const item = byID.get(mark.readingID);if (!item) continue;
    const text = mark.note?.trim() || mark.quote;
    out.push({group:'Passages and notes', icon:icon(mark.kind === 'note' ? 'message-square-text' : mark.kind === 'underline' ? 'underline' : 'highlighter',14), title:text, body:`${mark.quote} ${mark.note || ''}`, meta:item.title,
      preview:{kicker:`${markNames[mark.kind] || 'Mark'} · ${item.title}`, quote:mark.quote, body:mark.note || ''},
      run:() => { jumpTo(mark.id);if (mark.kind === 'note' && view === 'reader' && readerID === mark.readingID) requestAnimationFrame(() => openPassageNote(mark)); }});
  }
  if (q.length > 2) {
    let found = 0;
    for (const item of live) {
      const paragraphs = item.paragraphs?.length ? item.paragraphs : searchSnapshots.get(item.id)?.paragraphs || [];
      for (let index = 0; index < paragraphs.length && found < 6; index++) {
        if (!paragraphs[index].toLowerCase().includes(q.toLowerCase())) continue;
        found++;
        out.push({group:'Passages and notes', icon:icon('quote',14), title:snippet(paragraphs[index], q, 40), meta:item.title,
          preview:{kicker:`Passage · ${item.title}`, quote:snippet(paragraphs[index], q, 160)},
          run:() => { pendingSearchHit = {readingID:item.id, type:'paragraph', paragraphIndex:index};if (view === 'reader' && readerID === item.id) applySearchHit();else route('reader', item.id); }});
        break;
      }
    }
  }
  const inReader = view === 'reader' && reading() && reading().kind !== 'book';
  const actions = [
    ['Add a link', 'plus', () => addModal(), ['A']],
    inReader && ['Write a note here', 'message-square-text', () => quickNote(), ['N']],
    inReader && ['Note about this whole reading', 'notebook-pen', () => articleNoteModal()],
    inReader && ['Next section', 'chevron-right', () => jumpSection(1), [']']],
    inReader && ['Focus reading', 'book', () => toggleReadingFocus(), ['F']],
    inReader && ['Export this reading’s notes', 'download', () => exportNotes(readerID)],
    ['Go to library', 'book', () => route('library'), ['G', 'L']],
    ['Go to inbox', 'inbox', () => route('inbox'), ['G', 'I']],
    ['Go to notebook', 'notebook-pen', () => route('marks'), ['G', 'N']],
    [appearance === 'dark' ? 'Switch to light appearance' : 'Switch to dark appearance', 'settings', () => $('#appearance-dark').click()],
    ['Keyboard shortcuts', 'settings', () => showShortcuts(), ['?']]
  ].filter(Boolean);
  for (const [title, symbol, run, keys] of actions) out.push({group:'Actions', icon:icon(symbol,14), title, keys, run});
  return out;
}
const commandBar = createCommandBar({candidates:commandCandidates, app:$('#app')});
document.addEventListener('click', event => { if (event.target.closest?.('[data-command-open]')) { event.preventDefault();commandBar.open(); } });

const shortcutSheet = document.createElement('div');
shortcutSheet.className = 'shortcut-sheet';shortcutSheet.hidden = true;
const key = (...keys) => `<span>${keys.map(k => `<kbd>${k}</kbd>`).join('')}</span>`;
shortcutSheet.innerHTML = `<div class="shortcut-card" role="dialog" aria-modal="true" aria-labelledby="shortcut-title" tabindex="-1"><h2 id="shortcut-title">Keyboard shortcuts</h2>
  <h3>Everywhere</h3><div class="shortcut-row"><span>Search and commands</span>${key('⌘','K')}</div><div class="shortcut-row"><span>Add a link</span>${key('A')}</div>
  <div class="shortcut-row"><span>Library, inbox, notebook</span>${key('G','L')}</div><div class="shortcut-row"><span>Show this sheet</span>${key('?')}</div>
  <h3>Library</h3><div class="shortcut-row"><span>Move</span>${key('J','K')}</div><div class="shortcut-row"><span>Open</span>${key('↵')}</div>
  <div class="shortcut-row"><span>Archive</span>${key('E')}</div><div class="shortcut-row"><span>Search the library</span>${key('/')}</div>
  <h3>Reading</h3><div class="shortcut-row"><span>Highlight selection</span>${key('H')}</div><div class="shortcut-row"><span>Underline selection</span>${key('U')}</div>
  <div class="shortcut-row"><span>Note on selection, or here</span>${key('N')}</div><div class="shortcut-row"><span>Save note</span>${key('⌘','↵')}</div>
  <div class="shortcut-row"><span>Next or previous section</span>${key(']','[')}</div><div class="shortcut-row"><span>Back to where you were</span>${key('B')}</div>
  <div class="shortcut-row"><span>Focus reading</span>${key('F')}</div><div class="shortcut-row"><span>Back to library</span>${key('G','L')}</div></div>`;
document.body.append(shortcutSheet);
let shortcutOrigin = null;
function showShortcuts() { shortcutOrigin = document.activeElement;shortcutSheet.hidden = false;$('#app').inert = true;shortcutSheet.querySelector('.shortcut-card').focus(); }
function hideShortcuts() { shortcutSheet.hidden = true;$('#app').inert = false;shortcutOrigin?.focus?.({preventScroll:true});shortcutOrigin = null; }
shortcutSheet.addEventListener('pointerdown', event => { if (event.target === shortcutSheet) hideShortcuts(); });

/* Library cursor: a single surface glides to the focused or hovered row. */
function moveRowCursor(row, instant = false) {
  const list = row?.closest('.reading-list');if (!list) return;
  let cursor = list.querySelector(':scope > .row-cursor');
  if (!cursor) { cursor = document.createElement('div');cursor.className = 'row-cursor';cursor.setAttribute('aria-hidden', 'true');list.prepend(cursor);instant = true; }
  list.classList.add('has-cursor');
  const wrap = row.closest('.reading-row-wrap') || row;
  if (instant) cursor.style.transition = 'none';
  cursor.style.transform = `translateY(${wrap.offsetTop}px)`;
  cursor.style.height = `${wrap.offsetHeight}px`;
  cursor.classList.add('visible');
  if (instant) requestAnimationFrame(() => { cursor.style.transition = ''; });
}
function libraryRows() { return [...document.querySelectorAll('.reading-list .reading-row')]; }
document.addEventListener('focusin', event => { const row = event.target.closest?.('.reading-list .reading-row');if (row) moveRowCursor(row); });
document.addEventListener('pointerover', event => { if (event.pointerType === 'touch') return;const row = event.target.closest?.('.reading-list .reading-row');if (row) moveRowCursor(row); });
document.addEventListener('pointerleave', event => {
  if (!event.target.matches?.('.reading-list')) return;
  const focused = document.activeElement?.closest?.('.reading-list .reading-row');
  if (focused) moveRowCursor(focused);else event.target.querySelector('.row-cursor')?.classList.remove('visible');
}, true);
function stepLibrary(direction) {
  const rows = libraryRows();if (!rows.length) return;
  const current = rows.indexOf(document.activeElement);
  const next = rows[current < 0 ? (direction > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, current + direction))];
  next.focus({preventScroll:true});next.scrollIntoView({block:'nearest'});
}
function archiveFocusedRow() {
  const row = document.activeElement?.closest?.('.reading-list .reading-row');if (!row) return;
  const id = row.dataset.open || row.dataset.searchOpen, rows = libraryRows(), index = rows.indexOf(row);
  const wrap = row.closest('.reading-row-wrap');
  const finish = () => {
    moveReading(id, collection === 'archive' ? 'unarchive' : 'archive');
    const after = libraryRows();
    (after[Math.min(index, after.length - 1)])?.focus({preventScroll:true});
  };
  if (wrap && !matchMedia('(prefers-reduced-motion: reduce)').matches) { wrap.classList.add('leaving');setTimeout(finish, 200); } else finish();
}

/* Reading: write where you are, jump between sections, and return. */
function paragraphInView() {
  const scroller = readerScroller();if (!scroller) return null;
  const edge = scroller.getBoundingClientRect().top + 48;
  const paragraphs = [...scroller.querySelectorAll('[data-paragraph]')].filter(element => element.querySelector('.article-paragraph'));
  const visible = paragraphs.find(element => element.getBoundingClientRect().bottom > edge);
  return visible ? Number(visible.dataset.paragraph) : null;
}
function quickNote() {
  const index = paragraphInView();
  if (index === null || Number.isNaN(index)) { articleNoteModal();return; }
  addParagraphNote(index);
}
let returnSpot = null, returnTimer = 0;
const returnChip = document.createElement('div');
returnChip.className = 'return-chip';returnChip.hidden = true;returnChip.setAttribute('role', 'status');
returnChip.innerHTML = '<span>Jumped ahead.</span><button type="button">Back to where you were <kbd>B</kbd></button>';
document.body.append(returnChip);
returnChip.querySelector('button').addEventListener('click', () => returnToSpot());
function rememberSpot() {
  const scroller = readerScroller();if (!scroller) return;
  if (!returnSpot) returnSpot = {id:readerID, position:captureReaderPosition(scroller)};
  returnChip.hidden = false;clearTimeout(returnTimer);returnTimer = setTimeout(() => { returnChip.hidden = true; }, 8000);
}
function returnToSpot() {
  const scroller = readerScroller();returnChip.hidden = true;
  if (!returnSpot || !scroller || returnSpot.id !== readerID) { returnSpot = null;return; }
  restoreReaderPosition(scroller, returnSpot.position);returnSpot = null;
}
window.addEventListener('hashchange', () => { returnSpot = null;returnChip.hidden = true; });
function jumpSection(direction) {
  const scroller = readerScroller();if (!scroller) return;
  const headings = [...scroller.querySelectorAll('.body-heading')];if (!headings.length) return;
  const edge = scroller.getBoundingClientRect().top + 72;
  const current = headings.filter(element => element.getBoundingClientRect().top <= edge).length - 1;
  const target = headings[Math.max(0, Math.min(headings.length - 1, current + direction))];
  if (!target || (direction < 0 && current < 0)) return;
  rememberSpot();
  target.tabIndex = -1;target.focus({preventScroll:true});
  target.scrollIntoView({block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
}
function sweepMark(id) {
  requestAnimationFrame(() => document.querySelectorAll('#reading-paper [data-mark-ids]').forEach(element => {
    if (!element.dataset.markIds.split(' ').includes(id)) return;
    element.classList.remove('mark-arriving');void element.offsetWidth;element.classList.add('mark-arriving');
    element.addEventListener('animationend', () => element.classList.remove('mark-arriving'), {once:true});
  }));
}

let goPending = 0;
document.addEventListener('keydown', event => {
  if (event.isComposing || event.defaultPrevented) return;
  const k = event.key, mod = event.metaKey || event.ctrlKey;
  if (mod && k.toLowerCase() === 'k') { event.preventDefault();event.stopImmediatePropagation();commandBar.open();return; }
  if (!shortcutSheet.hidden) { if (k === 'Escape' || k === '?') { event.preventDefault();event.stopImmediatePropagation();hideShortcuts(); }return; }
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if (typing || mod || event.altKey || commandBar.isOpen() || $('#modal-root').children.length || $('.reader-dialog[open]') || !account) return;
  if (goPending) {
    clearTimeout(goPending);goPending = 0;
    const target = {l:'library', i:'inbox', n:'marks'}[k.toLowerCase()];
    if (target) { event.preventDefault();event.stopImmediatePropagation();route(target); }
    return;
  }
  const handled = () => { event.preventDefault();event.stopImmediatePropagation(); };
  if (k === '?') { handled();showShortcuts();return; }
  if (k === 'g') { handled();goPending = setTimeout(() => { goPending = 0; }, 900);return; }
  if (k === 'a') { handled();addModal();return; }
  if (view === 'library') {
    if (k === 'j' || k === 'ArrowDown' && document.activeElement?.closest?.('.reading-list')) { handled();stepLibrary(1); }
    else if (k === 'k' || k === 'ArrowUp' && document.activeElement?.closest?.('.reading-list')) { handled();stepLibrary(-1); }
    else if (k === 'e' && collection !== 'trash') { handled();archiveFocusedRow(); }
    else if (k === '/') { handled();$('#library-search')?.focus(); }
    return;
  }
  if (view !== 'reader' || !reading() || reading().kind === 'book') return;
  if (selection && (k === 'h' || k === 'u')) { handled();const kind = k === 'h' ? 'highlight' : 'underline';addMark(kind);return; }
  if (k === 'n' && !selection && !openNoteID) { handled();quickNote();return; }
  if (k === ']') { handled();jumpSection(1);return; }
  if (k === '[') { handled();jumpSection(-1);return; }
  if (k === 'b' && returnSpot) { handled();returnToSpot();return; }
  if (k === 'f') { handled();toggleReadingFocus(); }
}, true);


/* The spread: the article on the left page, your notebook on the facing page.
   Notes and marks sit level with the passage they belong to, on the notebook's ruled lines,
   and the note you are writing is written right there, not in a side panel. */
const NOTEBOOK_LINE = 32;
let marginObserver = null, marginFrame = 0;
function spreadMode() { return typeof matchMedia === 'function' && matchMedia('(min-width:1180px)').matches && !focusReading; }
function scheduleMargin() { if (typeof requestAnimationFrame !== 'function') return;cancelAnimationFrame?.(marginFrame);marginFrame = requestAnimationFrame(layoutMargin); }
function notebookParagraphAt(paper, y) {
  let found = null;
  for (const wrap of paper.querySelectorAll('.article-body [data-paragraph]:not(.body-heading)')) { if (wrap.getBoundingClientRect().top - 8 <= y) found = wrap;else break; }
  return found || paper.querySelector('.article-body [data-paragraph]:not(.body-heading)');
}
function layoutMargin() {
  const paper = $('#reading-paper'), item = reading();
  if (!paper || view !== 'reader' || !item || item.kind === 'book' || !item.paragraphs) return;
  let rail = paper.querySelector(':scope > .margin-rail'), spine = paper.querySelector(':scope > .reading-spine');
  if (!spine) {
    spine = document.createElement('div');spine.className = 'reading-spine';spine.setAttribute('aria-hidden', 'true');
    spine.innerHTML = '<div class="spine-track"><div class="spine-fill"></div></div>';paper.prepend(spine);
  }
  if (!rail) {
    rail = document.createElement('aside');rail.className = 'margin-rail';rail.setAttribute('aria-label', 'Your notebook for this reading');
    rail.innerHTML = '<div class="notebook-head"><span>Your notebook</span></div><div class="notebook-entries"></div><button type="button" class="notebook-ghost" tabindex="-1" aria-hidden="true" hidden>Write a note here</button>';
    paper.append(rail);
  }
  if (typeof ResizeObserver === 'function' && (!marginObserver || marginObserver.paper !== paper)) {
    marginObserver?.disconnect();
    marginObserver = new ResizeObserver(scheduleMargin);marginObserver.paper = paper;
    for (const part of paper.querySelectorAll(':scope > .article-head, :scope > .article-body')) marginObserver.observe(part);
  }
  updateSpine();
  const list = rail.querySelector('.notebook-entries'), docked = spreadMode() && rail.getClientRects().length;
  // The open note's editor lives in the notes pane; on the spread it is lifted into the notebook.
  const editor = docked && openNoteID ? $('#reader-annotations .passage-note') || list.querySelector('.passage-note') : null;
  const editing = editor && document.activeElement?.id === 'passage-note-text' ? {start:document.activeElement.selectionStart, end:document.activeElement.selectionEnd} : null;
  if (!rail.getClientRects().length) { list.innerHTML = '';list.dataset.markup = '';return; }
  const groups = new Map();
  for (const mark of marksFor(item.id)) {
    if (!groups.has(mark.paragraphIndex)) groups.set(mark.paragraphIndex, []);
    groups.get(mark.paragraphIndex).push(mark);
  }
  const listTop = list.getBoundingClientRect().top, entries = [];
  for (const [index, marks] of [...groups].sort((a, b) => a[0] - b[0])) {
    const paragraph = paper.querySelector(`[data-paragraph="${index}"]`);if (!paragraph) continue;
    const top = paragraph.getBoundingClientRect().top - listTop;
    for (const mark of marks.slice().sort((a, b) => a.start - b.start)) {
      if (mark.kind === 'note') {
        if (mark.id === openNoteID && editor) { entries.push({top, html:`<div class="margin-editor" data-mark-ids="${esc(mark.id)}"></div>`});continue; }
        if (!mark.note?.trim() && mark.id !== openNoteID) continue;
        entries.push({top, html:`<button type="button" class="margin-note ${mark.id === openNoteID ? 'is-open' : ''}" data-edit-note="${esc(mark.id)}" data-mark-ids="${esc(mark.id)}" aria-label="Open note: ${esc((mark.note || '').slice(0, 80))}">${mark.start === 0 && mark.end >= (item.paragraphs[index] || '').length ? '' : `<span class="margin-note-quote">${esc(mark.quote)}</span>`}<span class="margin-note-text">${mark.note?.trim() ? esc(mark.note) : '<em>Writing…</em>'}</span></button>`});
      } else {
        entries.push({top, html:`<button type="button" class="margin-clip" data-kind="${esc(mark.kind)}" data-jump="${esc(mark.id)}" data-mark-ids="${esc(mark.id)}" aria-label="${esc(markNames[mark.kind] || 'Mark')}: ${esc(mark.quote.slice(0, 80))}"><span>${esc(mark.quote)}</span></button>`});
      }
    }
  }
  const markup = entries.map(entry => entry.html).join('');
  const fresh = list.dataset.markup !== markup;
  if (fresh) {
    const first = list.dataset.markup === undefined, seen = new Set((list.dataset.seen || '').split(' '));
    list.innerHTML = markup;list.dataset.markup = markup;
    [...list.children].forEach((element, i) => {
      const id = element.dataset.markIds;
      if (first) { element.classList.add('is-first');element.style.animationDelay = `${Math.min(i, 8) * 45 + 120}ms`; }
      else if (id && !seen.has(id)) element.classList.add('is-new');
    });
    list.dataset.seen = [...list.children].map(element => element.dataset.markIds).join(' ');
  }
  if (settledNoteID) { const settled = list.querySelector(`.margin-note[data-mark-ids="${cssEscape(settledNoteID)}"]`);if (settled) { settled.classList.remove('is-settled');void settled.offsetWidth;settled.classList.add('is-settled'); }settledNoteID = null; }
  if (editor) {
    const slot = list.querySelector('.margin-editor');
    if (slot && slot.firstElementChild !== editor) {
      slot.replaceChildren(editor);
      const field = editor.querySelector('#passage-note-text');
      if (editing && field) { field.focus({preventScroll:true});field.setSelectionRange(editing.start, editing.end); }
    }
  }
  const snap = value => docked ? Math.round(value / NOTEBOOK_LINE) * NOTEBOOK_LINE : Math.round(value);
  let floor = 0;
  [...list.children].forEach((element, i) => {
    const top = Math.max(snap(entries[i].top), floor);
    if (fresh) element.style.transition = 'none';
    element.style.transform = `translateY(${top}px)`;
    floor = top + (docked ? Math.ceil((element.offsetHeight + 8) / NOTEBOOK_LINE) * NOTEBOOK_LINE : element.offsetHeight + 10);
  });
  list.style.minHeight = `${floor}px`;
  if (fresh) requestAnimationFrame(() => [...list.children].forEach(element => { element.style.transition = ''; }));
  emphasizeMarks();
}
function updateSpine() {
  const paper = $('#reading-paper'), spine = paper?.querySelector(':scope > .reading-spine');if (!spine) return;
  const max = paper.scrollHeight - paper.clientHeight, progress = max > 0 ? Math.min(1, Math.max(0, paper.scrollTop / max)) : 0;
  spine.style.setProperty('--read', progress.toFixed(4));
  paper.style.setProperty('--read', progress.toFixed(4));
  paper.dataset.scrolled = String(paper.scrollTop > 240);
  const track = spine.querySelector('.spine-track');
  const headings = [...paper.querySelectorAll('.body-heading')];
  if (track.dataset.count !== String(headings.length) && max > 0) {
    track.dataset.count = String(headings.length);
    track.querySelectorAll('.spine-stop').forEach(stop => stop.remove());
    for (const heading of headings) {
      const stop = document.createElement('span');stop.className = 'spine-stop';
      stop.style.top = `${Math.min(100, Math.max(0, (heading.offsetTop - paper.clientHeight * .2) / max * 100))}%`;
      track.append(stop);
    }
  }
  track.querySelectorAll('.spine-stop').forEach(stop => stop.classList.toggle('passed', parseFloat(stop.style.top) / 100 <= progress + .005));
}
// Writing in the notebook: point at a blank line beside a passage and a ghost line offers to start a note there.
document.addEventListener('pointermove', event => {
  const rail = event.target.closest?.('.margin-rail'), ghost = $('.margin-rail .notebook-ghost');
  if (!ghost) return;
  const blank = rail && spreadMode() && !event.target.closest('.margin-note,.margin-clip,.margin-editor,.notebook-head,.notebook-ghost');
  if (!blank) { if (!event.target.closest?.('.notebook-ghost')) ghost.hidden = true;return; }
  const paper = $('#reading-paper'), wrap = notebookParagraphAt(paper, event.clientY);if (!wrap) { ghost.hidden = true;return; }
  const list = rail.querySelector('.notebook-entries'), listTop = list.getBoundingClientRect().top;
  const top = Math.max(0, Math.floor((event.clientY - listTop) / NOTEBOOK_LINE) * NOTEBOOK_LINE);
  const taken = [...list.children].some(child => { const r = child.getBoundingClientRect();return event.clientY >= r.top - 4 && event.clientY <= r.bottom + 4; });
  ghost.hidden = taken;
  ghost.dataset.paragraph = wrap.dataset.paragraph;
  ghost.style.transform = `translateY(${top + list.offsetTop}px)`;
}, {passive:true});
document.addEventListener('click', event => {
  const ghost = event.target.closest?.('.notebook-ghost');
  if (!ghost || ghost.hidden) return;
  event.stopPropagation();ghost.hidden = true;
  addParagraphNote(Number(ghost.dataset.paragraph));
}, true);
document.addEventListener('scroll', event => { if (event.target === readerScroller()) updateSpine(); }, {passive:true, capture:true});
window.addEventListener('resize', scheduleMargin);

// The fold between the article and the notebook can be dragged, nudged with the arrow keys,
// or double-clicked back to the default. The chosen width is remembered on this device.
const SPLIT_DEFAULT = 58, SPLIT_MIN = 45, SPLIT_MAX = 75;
let readerSplit = SPLIT_DEFAULT;
try { const kept = Number(localStorage.getItem('kornu.reader-split.v1')); if (kept >= SPLIT_MIN && kept <= SPLIT_MAX) readerSplit = kept; } catch {}
function splitHandle() {
  let handle = $('#spread-resizer');
  if (!handle) {
    handle = document.createElement('div');handle.id = 'spread-resizer';handle.className = 'spread-resizer';handle.hidden = true;
    handle.setAttribute('role', 'separator');handle.setAttribute('aria-orientation', 'vertical');handle.setAttribute('aria-label', 'Resize the article and notebook');
    handle.setAttribute('aria-valuemin', SPLIT_MIN);handle.setAttribute('aria-valuemax', SPLIT_MAX);handle.tabIndex = 0;
    handle.title = 'Drag to resize · double-click to reset';
    document.body.append(handle);
  }
  return handle;
}
function placeSplitHandle() {
  const handle = splitHandle(), paper = $('#reading-paper');
  const show = view === 'reader' && paper && spreadMode() && paper.querySelector(':scope > .margin-rail')?.getClientRects().length;
  if (!show) { handle.hidden = true;return; }
  paper.style.setProperty('--split', `${readerSplit}%`);
  const box = paper.getBoundingClientRect();
  handle.hidden = false;
  handle.style.left = `${box.left + box.width * readerSplit / 100}px`;handle.style.top = `${box.top}px`;handle.style.height = `${box.height}px`;
  handle.setAttribute('aria-valuenow', Math.round(readerSplit));handle.setAttribute('aria-valuetext', `Article ${Math.round(readerSplit)}% of the spread`);
}
function setReaderSplit(value, keep = true) {
  readerSplit = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Math.round(value * 10) / 10));
  placeSplitHandle();scheduleMargin();
  if (keep) try { localStorage.setItem('kornu.reader-split.v1', String(readerSplit)); } catch {}
}
const layoutMarginBase = layoutMargin;
// The text size control sits just left of the reading actions. Those actions change width (Focus adds
// "Notes", the label becomes "Exit focus"), so measure them instead of trusting a fixed offset.
let toolbarObserver = null;
function fitReaderToolbar() {
  const nav = $('.product-reader .workspace-top-actions'), bar = $('.product-reader .desk-reading-toolbar');
  if (!nav || !bar || typeof ResizeObserver !== 'function') return;
  if (toolbarObserver?.nav !== nav) { toolbarObserver?.disconnect();toolbarObserver = new ResizeObserver(fitReaderToolbar);toolbarObserver.nav = nav;toolbarObserver.observe(nav); }
  bar.style.right = `${Math.max(0, document.documentElement.clientWidth - nav.getBoundingClientRect().left + 20)}px`;
}
layoutMargin = function () { layoutMarginBase();placeSplitHandle();fitReaderToolbar(); };
document.addEventListener('pointerdown', event => {
  const handle = event.target.closest?.('#spread-resizer');if (!handle || event.button !== 0) return;
  event.preventDefault();handle.setPointerCapture(event.pointerId);document.body.classList.add('is-resizing-spread');
  const paper = $('#reading-paper'), box = paper.getBoundingClientRect();
  const anchor = $('#reading-paper .article-body [data-paragraph]'), before = anchor?.getBoundingClientRect().top;
  const move = moveEvent => {
    setReaderSplit((moveEvent.clientX - box.left) / box.width * 100, false);
    // Keep the passage you were reading in place while the column reflows.
    if (anchor) { const shift = anchor.getBoundingClientRect().top - before;if (Math.abs(shift) > 1) paper.scrollTop += shift; }
  };
  const end = () => { handle.removeEventListener('pointermove', move);document.body.classList.remove('is-resizing-spread');setReaderSplit(readerSplit); };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('lostpointercapture', end, {once:true});
});
document.addEventListener('dblclick', event => { if (event.target.closest?.('#spread-resizer')) setReaderSplit(SPLIT_DEFAULT); });
document.addEventListener('keydown', event => {
  if (event.target.id !== 'spread-resizer') return;
  const step = event.shiftKey ? 5 : 2, next = {ArrowLeft:readerSplit - step, ArrowRight:readerSplit + step, Home:SPLIT_MIN, End:SPLIT_MAX, Enter:SPLIT_DEFAULT}[event.key];
  if (next === undefined) return;
  event.preventDefault();event.stopPropagation();setReaderSplit(next);
}, true);
document.addEventListener('scroll', () => { if (!$('#spread-resizer')?.hidden) placeSplitHandle(); }, {passive:true, capture:true});

render();
preloadCovers();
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
