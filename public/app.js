import { icon } from './icons.js';
import { putSnapshot, getSnapshot, putAsset, getAsset, putBook, getBook, getAllSnapshotEntries, getAllAssets } from './storage.js';
import { cloud } from './cloud.js';
import { inspectBook, openBook } from './book.js';
import {readingOutline,markFitsParagraph,captureReaderPosition,restoreReaderPosition} from './reader-model.js';
import {dictionaryWord,lookupDefinition} from './dictionary.js';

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
let restoreNotebookPosition = false;
const readerScroller = () => document.querySelector('.product-reader #reading-paper');
const readerPositionKey = id => `kornu.reader-position.v1.${account?.id || 'guest'}.${id}`;

function rememberPosition() {
  const scroller = readerScroller();
  if (!scroller || !readerID) return;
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
const compactStore = () => ({ ...store, marks:persistedMarks(), readings: store.readings.map(compactItem) });
const persistStore = () => {
  try { localStorage.setItem(activeStoreKey, JSON.stringify(compactStore())); return true; }
  catch { notify('Browser storage is full. Export a backup from the menu.'); return false; }
};
const save = (readingID = null) => {
  const stored = persistStore();
  if (account && readingID) {
    dirtyReadings.add(readingID);
    changeVersions.set(readingID, (changeVersions.get(readingID) || 0) + 1);
    persistPending();
    scheduleCloudSync();
  }
  return stored;
};
const uid = () => crypto.randomUUID();
const reading = () => store.readings.find((item) => item.id === readerID);
// Book support is paused in this web preview. Preserve saved books for a later release.
const visibleReadings = () => store.readings.filter((item) => item.kind !== 'book');
const marksFor = (id) => store.marks.filter((mark) => mark.readingID === id).sort((a, b) => a.paragraphIndex - b.paragraphIndex || a.start - b.start);
const wordCount = (item) => item.wordCount || item.paragraphs?.join(' ').trim().split(/\s+/).length || 0;
const minutes = (item) => Math.max(1, Math.ceil(wordCount(item) / 220));
const day = (value) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(value));
const featureSource = (item) => item.coverAssetKey ? assetURLs.get(item.coverAssetKey) || null : item.kind === 'book' ? null : item.images?.[0]?.url || null;
const notify = (message) => {
  const toast = $('#toast'); toast.textContent = message; toast.classList.add('visible');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('visible'), 3200);
};

function route(next, id) {
  rememberPosition();
  if (view === 'marks') { notebookPosition.y = scrollY;restoreNotebookPosition = false; }
  if (next === 'marks' && view === 'reader') { notebookReturnID = readerID;restoreNotebookPosition = true; }
  const destination = next === 'reader' ? `#/reader/${id}` : `#/${next}`;
  if (location.hash === destination) render();
  else location.hash = destination;
}

function navItem(area, label, symbol) {
  return `<button class="nav-item ${view === area || (view === 'reader' && area === 'library') ? 'active' : ''}" data-route="${area}">${icon(symbol)}<span>${label}</span>${area === 'inbox' && visibleReadings().some((item) => item.status !== 'ready') ? '<i class="nav-dot"></i>' : ''}</button>`;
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
  return `<details class="topbar-more account-menu"><summary aria-label="${account ? 'Open profile menu' : 'More options'}">${trigger}</summary><div class="more-panel">${profile}<button data-action="reader-settings">Settings</button><button data-action="backup">${icon('download', 17)} Export backup</button><a href="/privacy.html" target="_blank" rel="noopener noreferrer">Privacy at Kornu</a>${account ? `<div class="menu-divider"></div><button data-action="sign-out">Sign out</button>` : ''}</div></details>`;
}

function shell(content, title) {
  const item = view === 'reader' ? reading() : null;
  const name = view === 'marks' ? 'Notebook' : view === 'reader' ? 'Reading' : title;
  return `<div class="app-shell workspace-design view-${view} ${focusReading && view === 'reader' ? 'is-focus-reading' : ''}">
    <aside class="sidebar">
      <button class="brand" data-route="library" aria-label="Kornu library"><img src="/wordmark.svg" alt="Kornu"></button>
      <nav class="sidebar-nav" aria-label="Primary">
        ${navItem('library', 'Library', 'book')}${navItem('marks', 'Notebook', 'mark')}${navItem('inbox', 'Inbox', 'tray')}
      </nav>
      <button class="primary-button sidebar-add" data-action="add">${icon('plus',16)}<span>Add a link</span></button>
      ${item ? `<div class="sidebar-current"><p>Current reading</p><button data-open="${esc(item.id)}">${icon('book',15)}<span>${esc(item.title)}</span></button></div>` : ''}
      <div class="sidebar-profile">${accountMenu()}</div>
    </aside>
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

function persistPending() {
  if (account) localStorage.setItem(dirtyStoreKey(account.id), JSON.stringify([...dirtyReadings]));
}

function persistUploaded() {
  if (account) localStorage.setItem(uploadedStoreKey(account.id), JSON.stringify([...uploadedAssets]));
}

function scheduleCloudSync(delay = 1400) {
  if (!account) return;
  setCloudStatus('Saving to your profile…');
  clearTimeout(syncTimer);
  syncTimer = setTimeout(flushCloudSync, delay);
}

async function flushCloudSync() {
  if (!account || syncing) return;
  syncing = true;
  const userID = account.id;
  try {
    while (account?.id === userID && dirtyReadings.size) {
      const readingID = dirtyReadings.values().next().value;
      const item = store.readings.find((entry) => entry.id === readingID);
      if (!item) { dirtyReadings.delete(readingID); persistPending(); continue; }
      if (item.status === 'preparing') break;
      const version = changeVersions.get(readingID) || 0;
      const snapshot = item.snapshotStored ? await localSnapshot(readingID) : null;
      if (account?.id !== userID) return;
      if (item.snapshotStored && !snapshot) throw new Error('A saved article copy is missing on this browser.');
      const keys = [...new Set([...((snapshot?.blocks || []).map((block) => block.assetKey)), item.coverAssetKey].filter(Boolean))];
      for (const key of keys) {
        if (uploadedAssets.has(key)) continue;
        const blob = await localAsset(key);
        if (account?.id !== userID) return;
        if (!blob) continue;
        await cloud.uploadAsset(userID, key, blob);
        uploadedAssets.add(key);
        persistUploaded();
      }
      if (item.kind === 'book' && !uploadedAssets.has(`${readingID}:book`)) {
        const file = await localBook(readingID);
        if (account?.id !== userID) return;
        if (!file) throw new Error('A saved book file is missing on this browser.');
        await cloud.uploadBook(userID, readingID, file);
        uploadedAssets.add(`${readingID}:book`);
        persistUploaded();
      }
      await cloud.saveReading(userID, readingID, {
        item: compactItem(item), snapshot,
        marks: persistedMarks().filter(mark => mark.readingID === readingID), progress: store.progress[readingID] || 0,
        articleNote: store.articleNotes[readingID] || ''
      });
      if (account?.id !== userID) return;
      if ((changeVersions.get(readingID) || 0) === version) {
        dirtyReadings.delete(readingID);
        persistPending();
        if (clipPendingSync?.id === readingID) {
          document.documentElement.dataset.kornuClipState = clipPendingSync.state;
          clipPendingSync = null;
        }
      }
    }
    if (account?.id === userID) setCloudStatus(dirtyReadings.size ? 'Saved here; waiting to sync' : 'Saved to your profile');
  } catch (error) {
    if (account?.id === userID) {
      setCloudStatus('Saved here; cloud sync paused');
      if (clipPendingSync) {
        document.documentElement.dataset.kornuClipState = `${clipPendingSync.state}-local`;
        clipPendingSync = null;
      }
      notify(error.message || 'Cloud sync is unavailable right now.');
    }
  } finally {
    syncing = false;
    if (account?.id !== userID && dirtyReadings.size) scheduleCloudSync(0);
  }
}

async function savedAsset(key) {
  const userID = account?.id;
  let blob = await localAsset(key);
  if (!blob && userID && account?.id === userID) {
    blob = await cloud.downloadAsset(userID, key);
    await putAsset(`account:${userID}:asset:${key}`, blob);
  }
  return blob;
}

async function savedBook(id) {
  const userID = account?.id;
  let file = await localBook(id);
  if (!file && userID && account?.id === userID) {
    file = await cloud.downloadBook(userID, id);
    await putBook(`account:${userID}:book:${id}`, file);
  }
  return file;
}

async function loadProfile(userID, generation) {
  setCloudStatus('Loading your profile…');
  try {
    const rows = await cloud.readings();
    if (account?.id !== userID || generation !== accountGeneration) return;
    const remoteIDs = new Set();
    for (const row of rows) {
      const data = row.data;
      if (!data?.item || data.item.id !== row.reading_id) continue;
      remoteIDs.add(row.reading_id);
      if (dirtyReadings.has(row.reading_id)) continue;
      const position = store.readings.findIndex((item) => item.id === row.reading_id);
      if (position >= 0) store.readings[position] = data.item;
      else store.readings.unshift(data.item);
      store.marks = store.marks.filter((mark) => mark.readingID !== row.reading_id).concat(data.marks || []);
      store.progress[row.reading_id] = data.progress || 0;
      store.articleNotes[row.reading_id] = data.articleNote || '';
      if (data.snapshot) await putSnapshot(`account:${userID}:snapshot:${row.reading_id}`, data.snapshot);
      if (account?.id !== userID || generation !== accountGeneration) return;
    }
    store.readings = store.readings.filter((item) => item.source === 'Kornu sample' || remoteIDs.has(item.id) || dirtyReadings.has(item.id));
    profileLoading = false;
    persistStore();
    render();
    preloadCovers();
    if (dirtyReadings.size) scheduleCloudSync(0);
    else setCloudStatus('Saved to your profile');
  } catch (error) {
    if (account?.id === userID) {
      profileLoading = false;
      setCloudStatus('Saved here; cloud sync paused');
      notify(error.message || 'Your profile could not be loaded.');
      render();
    }
  }
}

function switchAccount(user) {
  if (authReady && account?.id === user?.id) return profileLoadPromise;
  authReady = true;
  const initialAccountLoad = !account;
  const generation = ++accountGeneration;
  clearTimeout(syncTimer);
  for (const url of assetURLs.values()) URL.revokeObjectURL(url);
  assetURLs.clear();
  account = user;
  profileLoading = Boolean(user);
  convertedMark = removedMark = null;
  activeStoreKey = user ? accountStoreKey(user.id) : STORE_KEY;
  store = readStore(activeStoreKey);
  dirtyReadings = user ? loadSet(dirtyStoreKey(user.id)) : new Set();
  uploadedAssets = user ? loadSet(uploadedStoreKey(user.id)) : new Set();
  changeVersions.clear();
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
  showReaderMarks = view === 'reader' && !matchMedia('(max-width:820px)').matches;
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
  const saved = visibleReadings().filter((item) => item.source !== 'Kornu sample').length;
  const marks = store.marks.length;
  showModal(`<div class="modal-overline">KORNU PROFILE</div><button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><div class="profile-identity"><span class="account-avatar profile-avatar" aria-hidden="true">${esc(profileInitials())}</span><div><h2>${esc(profileName())}</h2><p>${esc(account.email || '')}</p></div></div><div class="profile-save-state"><span class="profile-state-dot"></span><span data-cloud-status>${esc(cloudStatus)}</span></div><div class="profile-stats"><div><strong>${saved}</strong><span>Saved article${saved === 1 ? '' : 's'}</span></div><div><strong>${marks}</strong><span>Mark${marks === 1 ? '' : 's'} & notes</span></div></div>${hasGuestLibrary() ? `<button class="profile-import" data-action="copy-browser-library">Copy this browser's library into my profile ${icon('arrow', 16)}</button>` : ''}<div class="profile-footer"><button data-action="sign-out">Sign out</button><button class="primary-button" data-action="close-modal">Done</button></div>`);
}

async function copyBrowserLibrary() {
  if (!account) return;
  const profileID = account.id;
  const guest = readStore(STORE_KEY);
  const changed = new Set();
  const existing = new Set(store.readings.map((item) => item.id));
  for (const item of guest.readings) {
    if (!existing.has(item.id)) { store.readings.push(item); existing.add(item.id); changed.add(item.id); }
  }
  const markIDs = new Set(store.marks.map((mark) => mark.id));
  for (const mark of guest.marks) {
    if (existing.has(mark.readingID) && !markIDs.has(mark.id)) { store.marks.push(mark); markIDs.add(mark.id); changed.add(mark.readingID); }
  }
  for (const [id, note] of Object.entries(guest.articleNotes || {})) {
    if (existing.has(id) && note && !store.articleNotes[id]) { store.articleNotes[id] = note; changed.add(id); }
  }
  for (const [id, progress] of Object.entries(guest.progress || {})) {
    if (existing.has(id) && progress > (store.progress[id] || 0)) { store.progress[id] = progress; changed.add(id); }
  }
  persistStore();
  for (const id of changed) {
    dirtyReadings.add(id);
    changeVersions.set(id, (changeVersions.get(id) || 0) + 1);
  }
  persistPending();
  try {
    for (const id of changed) {
      const guestItem = guest.readings.find((item) => item.id === id);
      if (guestItem?.kind === 'book') {
        const file = await getBook(id);
        if (file) await putBook(`account:${profileID}:book:${id}`, file);
        if (guestItem.coverAssetKey) {
          const cover = await getAsset(guestItem.coverAssetKey);
          if (cover) await putAsset(`account:${profileID}:asset:${guestItem.coverAssetKey}`, cover);
        }
      }
      const snapshot = await getSnapshot(id);
      if (!snapshot) continue;
      await putSnapshot(`account:${profileID}:snapshot:${id}`, snapshot);
      for (const key of [...new Set((snapshot.blocks || []).map((block) => block.assetKey).filter(Boolean))]) {
        const blob = await getAsset(key);
        if (blob) await putAsset(`account:${profileID}:asset:${key}`, blob);
      }
    }
  } catch (error) { notify(error.message || 'This browser copy could not be prepared.'); return; }
  if (account?.id !== profileID) return;
  closeModal(); render();
  if (changed.size) scheduleCloudSync(0);
  notify(changed.size ? 'Copying your browser library to your profile…' : 'Your profile already has these readings.');
}

function searchBar(placeholder = 'Search your readings') {
  return `<label class="search-field">${icon('search', 18)}<input id="library-search" type="search" placeholder="${esc(placeholder)}" value="${esc(search)}" autocomplete="off"></label>`;
}

function readingRow(item, index = 0) {
  const progress = store.progress[item.id] || 0;
  const count = marksFor(item.id).length;
  const status = item.status === 'ready' ? progress >= 100 ? 'Finished' : progress > 0 ? 'In progress' : 'Not started' : item.status === 'preparing' ? 'Preparing…' : 'Needs review';
  return `<button class="reading-row ${item.id === readerID ? 'selected' : ''}" data-open="${esc(item.id)}"><span class="row-thumbnail" aria-hidden="true">${featureSource(item) ? `<img src="${esc(featureSource(item))}" alt="" loading="lazy">` : icon('book',21)}</span><span class="row-main"><strong>${esc(item.title)}</strong><span class="row-source">${esc(item.source)}<span class="row-reading-time">${minutes(item)} min read</span></span><span class="row-detail">${esc(item.subtitle || 'Saved to your reading space')}</span></span><span class="row-meta"><span class="status-pill">${status}</span>${count ? `<small>${count} mark${count === 1 ? '' : 's'}</small>` : ''}</span><span class="row-arrow">${icon('arrow', 19)}</span></button>`;
}

function abstractCover() {
  return `<span class="continue-art" aria-hidden="true">${icon('book',28)}</span>`;
}

function libraryPanel() {
  const ready = visibleReadings().filter((item) => item.status === 'ready');
  const filtered = ready.filter((item) => {
    const matches = `${item.title} ${item.source} ${item.subtitle}`.toLowerCase().includes(search.toLowerCase());
    const progress = store.progress[item.id] || 0;
    return matches && (filter === 'all' || (filter === 'unread' && progress === 0) || (filter === 'reading' && progress > 0 && progress < 100) || (filter === 'finished' && progress >= 100));
  });
  const featured = ready.find((item) => item.id === readerID && store.progress[item.id] > 0 && store.progress[item.id] < 100)
    || ready.find((item) => store.progress[item.id] > 0 && store.progress[item.id] < 100);
  const intro = `<div class="page-heading"><div>${account ? `<div class="library-personal-label">${esc(profileName())}'s reading space</div>` : ''}<h1>Library</h1><p>${ready.length} saved article${ready.length === 1 ? '' : 's'}.</p></div><button class="primary-button library-add" data-action="add">${icon('plus', 17)} Add a link</button></div>`;
  const feature = !search && filter === 'all' && featured ? `<section class="continue-section"><button class="continue-reading ${featured.id === readerID ? 'selected' : ''}" data-open="${esc(featured.id)}">${featureSource(featured) ? `<img class="continue-cover" src="${esc(featureSource(featured))}" alt="" loading="lazy">` : abstractCover()}<span class="continue-copy"><strong>${esc(featured.title)}</strong><span class="continue-source">${esc(featured.source)}</span><span class="continue-progress"><span class="progress-track"><span style="width:${Math.max(0, Math.min(100, store.progress[featured.id] || 0))}%"></span></span><span>${store.progress[featured.id]}% read</span></span></span></button></section>` : '';
  const filters = `<label class="status-filter">Status <select id="status-filter" aria-label="Filter by reading status"><option value="all" ${filter === 'all' ? 'selected' : ''}>All</option><option value="unread" ${filter === 'unread' ? 'selected' : ''}>Not started</option><option value="reading" ${filter === 'reading' ? 'selected' : ''}>In progress</option><option value="finished" ${filter === 'finished' ? 'selected' : ''}>Finished</option></select></label>`;
  const otherReadings = feature ? filtered.filter((item) => item.id !== featured.id) : filtered;
  const list = otherReadings.length ? otherReadings.map(readingRow).join('') : `<div class="empty"><strong>${search ? 'No matches.' : feature ? 'Nothing else saved yet.' : 'Nothing here yet.'}</strong><p>${search ? 'Try another search.' : 'Add an article link, or choose another filter.'}</p></div>`;
  return `<div class="content-wrap">${intro}${feature}${searchBar('Search your library…')}<section class="list-section"><div class="section-heading"><h2>Saved articles</h2>${filters}</div><div class="reading-list">${list}</div></section></div>`;
}

function libraryView() {
  return shell(libraryPanel(), 'Library');
}

function inboxView() {
  const pending = visibleReadings().filter((item) => item.status !== 'ready');
  const recent = visibleReadings().filter((item) => item.status === 'ready').slice(0, 5);
  return shell(`<div class="content-wrap"><div class="page-heading"><div><div class="eyebrow">CAPTURE STATUS</div><h1>Inbox</h1><p>Check readings that are still preparing or need another look.</p></div>${searchBar()}</div>
    ${pending.length ? `<section class="list-section"><div class="section-heading"><h2>Needs attention</h2><span class="count-label">${pending.length}</span></div><div class="reading-list">${pending.map(readingRow).join('')}</div></section>` : '<div class="inbox-clear">'+icon('check', 18)+'<span>All caught up. New readings will appear here.</span></div>'}
    <section class="list-section"><div class="section-heading"><h2>Recently saved</h2></div><div class="reading-list">${recent.filter((item) => `${item.title} ${item.source}`.toLowerCase().includes(search.toLowerCase())).map(readingRow).join('') || '<div class="empty">No readings match your search.</div>'}</div></section></div>`, 'Inbox');
}

function marksView() {
  const matching = store.marks.filter((mark) => {
    const item = visibleReadings().find((entry) => entry.id === mark.readingID);
    if (!item) return false;
    return `${mark.quote} ${mark.note || ''} ${item?.title || ''}`.toLowerCase().includes(search.toLowerCase());
  }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const results = matching.filter(mark => notebookKind === 'all' || mark.kind === notebookKind);
  const readingCount = new Set(matching.map(mark => mark.readingID)).size;
  const categories = [{kind:'all',label:'All passages'}, ...annotationKinds];
  const filters = `<nav class="notebook-filters" aria-label="Filter saved passages">${categories.map(({kind,label}) => `<button type="button" data-notebook-kind="${kind}" aria-pressed="${notebookKind === kind}"><span>${label}</span><span class="notebook-filter-count">${kind === 'all' ? matching.length : matching.filter(mark => mark.kind === kind).length}</span></button>`).join('')}</nav>`;
  return shell(`<div class="content-wrap"><div class="page-heading"><div>${notebookReturnID ? `<button class="notebook-back" data-open="${esc(notebookReturnID)}">${icon('back',14)} Back to reading</button>` : ''}<div class="eyebrow">NOTEBOOK</div><h1>Marks & Notes</h1><p>${matching.length} saved passage${matching.length === 1 ? '' : 's'} across ${readingCount} reading${readingCount === 1 ? '' : 's'}.</p></div></div><div class="notebook-tools">${searchBar('Find a passage or thought')}${filters}</div>
    <div class="marks-layout"><div class="marks-column"><div class="section-heading"><h2>${notebookKind === 'all' ? 'All passages' : annotationKinds.find(entry => entry.kind === notebookKind)?.label || 'Passages'}</h2><span class="count-label">${results.length}</span></div>${results.length ? results.map((mark) => {
      const item = store.readings.find((entry) => entry.id === mark.readingID);
      return `<button class="mark-result" data-mark-style="${esc(mark.kind)}" data-jump="${esc(mark.id)}"><span class="mark-kind"><span class="mark-kind-label">${icon(annotationKinds.find(entry => entry.kind === mark.kind)?.symbol || 'mark',15)}<span>${esc(markNames[mark.kind] || 'Mark')}</span></span><time datetime="${esc(mark.createdAt)}">${day(mark.createdAt)}</time></span><span class="mark-result-main"><span class="mark-source">${esc(item?.title || 'Reading')}<span>${esc(item?.source || '')}</span></span><strong>“${esc(mark.quote)}”</strong>${mark.note ? `<em>${esc(mark.note)}</em>` : ''}</span><span class="mark-result-arrow" aria-hidden="true">${icon('arrow', 18)}</span></button>`;
    }).join('') : `<div class="empty marks-empty">${icon('mark', 24)}<strong>${search || notebookKind !== 'all' ? 'No matching passages.' : 'Your marks will gather here.'}</strong><p>${search || notebookKind !== 'all' ? 'Try another search or passage type.' : 'Open a reading and select a passage to make your first mark.'}</p><button class="outline-button" data-route="library">Browse library ${icon('arrow', 16)}</button></div>`}</div></div></div>`, 'Marks & Notes');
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
  const status = mark.id === draftNoteID && !mark.note?.trim() ? 'Start typing to save this note' : account ? 'Saved here; syncing if connected' : 'Saved in this browser';
  return `<form class="passage-note" data-mark-ids="${esc(mark.id)}" data-note-id="${esc(mark.id)}" aria-label="Passage note">
    <div class="passage-note-top"><div class="editor-title">${icon('message-square-text',16)}<span>Passage note</span></div>
      <button type="button" data-close-note>${icon('check',14)} Done</button></div>
    <section class="note-context" aria-label="Selected passage">
      <div class="note-context-head"><span>In the article</span><button type="button" data-jump="${esc(mark.id)}" aria-label="Find selected passage in article" title="Find in article">${icon('external',14)}</button></div>
      <blockquote>${esc(mark.quote)}</blockquote>
    </section>
    <div class="note-writing-surface"><label for="passage-note-text">Your thought</label>
      <textarea id="passage-note-text" rows="6" placeholder="What does this bring to mind?">${esc(mark.note || '')}</textarea>
      <div class="passage-note-foot"><span class="note-save-indicator">${icon('check',12)}<span class="passage-note-status" aria-live="polite">${status}</span></span>
        <button type="button" data-delete-mark="${esc(mark.id)}" aria-label="Delete note" title="Delete note">${icon('trash-2',14)}</button></div>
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
    ${active ? passageNote(active) : `<div class="desk-note-filters" role="group" aria-label="Filter notes and marks">${[['all','All',marks.length],['notes','Notes',marks.filter(mark => mark.kind === 'note').length],['marks','Marks',marks.filter(mark => mark.kind !== 'note').length]].map(([id,label,count]) => `<button data-reader-filter="${id}" aria-pressed="${readerNotesFilter === id}">${label}<span>${count}</span></button>`).join('')}</div>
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

function integratedReader(item) {
  const sections = readingOutline(item);
  const count = marksFor(item.id).length;
  return `<div class="product-reader ${focusReading ? 'is-focus-reading' : ''}" data-has-outline="${Boolean(sections.length)}" data-notes-open="${showReaderMarks}" data-text-size="${readerTextSize}">
    <header class="workspace-topbar"><div class="desk-document-title"><button class="reader-brand" data-route="library" aria-label="Back to library"><img src="/wordmark.svg" alt="Kornu"></button><span class="desk-header-divider"></span><span>${esc(item.title)}</span></div>
      <nav class="workspace-top-actions" aria-label="Reading actions"><button data-action="reader-settings" aria-label="Settings" title="Settings" aria-haspopup="dialog">${icon('settings',17)}</button><button data-route="marks" class="desk-notebook-link">${icon('notebook-pen',15)}<span>Notebook</span></button><button class="reader-focus" data-action="focus-reading" aria-pressed="${focusReading}">${icon('book',15)}<span>Focus</span></button><button data-action="toggle-marks" aria-label="Notes and marks" aria-expanded="${showReaderMarks}" aria-controls="reader-annotations">${icon('panel-right',16)}<span class="reader-notes-label">Notes</span><span class="desk-total">${count}</span></button><details class="reader-more"><summary aria-label="More reading actions">${icon('dots',18)}</summary><div class="more-panel"><button data-route="library">Library</button><button data-route="inbox">Inbox</button><button data-action="add">Add a link</button><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Open original</a><button data-retry="${esc(item.id)}">Recapture article</button><button data-action="account">Profile and sync</button><button data-action="backup">Export backup</button></div></details></nav>
    </header>
    <aside class="workspace-sidebar" ${sections.length ? '' : 'hidden'}><p class="desk-nav-label">IN THIS READING</p><nav aria-label="Article sections">${outlineButtons(item)}</nav></aside>
    <div class="desk-reading-toolbar"><div class="desk-toolbar-nav">${sections.length ? `<button data-action="reader-contents" aria-label="In this reading" aria-haspopup="dialog" class="reader-contents-button">${icon('book',15)}<span>In this reading</span></button>` : ''}<button data-action="resume-reading" ${returnToReading?.readingID === item.id ? '' : 'hidden'}>${icon('back',14)}<span>Previous position</span></button></div><label for="reader-type-size"><span>Text size</span><select id="reader-type-size" aria-label="Text size"><option value="standard" ${readerTextSize === 'standard' ? 'selected' : ''}>Standard</option><option value="large" ${readerTextSize === 'large' ? 'selected' : ''}>Large</option><option value="larger" ${readerTextSize === 'larger' ? 'selected' : ''}>Larger</option></select></label></div>
    <main class="sheet" id="reading-paper" tabindex="0" aria-label="Article reading area"><header class="article-head"><div class="desk-publication"><span>${esc(item.source)}</span><span>${minutes(item)} min read</span></div><h1>${esc(item.title)}</h1>${item.byline ? `<p class="article-byline">By ${esc(item.byline)}</p>` : ''}${item.subtitle ? `<p class="article-deck">${esc(item.subtitle)}</p>` : ''}<p class="reader-tip">Select words to highlight or add a note.</p></header>
    ${item.issue ? `<div class="capture-notice" role="status"><strong>This copy may be incomplete.</strong><p>${esc(item.issue)}</p><button data-retry="${esc(item.id)}">Retry capture</button></div>` : ''}
    <article class="article-body">${item.blocks ? item.blocks.map(block => articleBlock(item,block)).join('') : item.paragraphs.map((text,index) => articleParagraph(item,text,index)).join('')}</article><div class="article-end"><p>You reached the end of this reading.</p><button data-action="finish">${store.progress[item.id] === 100 ? 'Finished' : 'Mark as finished'} ${icon('check',15)}</button></div></main>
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
    `${defineButton(marks[0].quote)}<button data-edit-note="${esc(marks[0].id)}">${icon('message-square-text',15)} Add note</button><button data-delete-mark="${esc(marks[0].id)}">${icon('trash-2',15)} Remove ${esc(markNames[marks[0].kind].toLowerCase())}</button>`;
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
  const item = reading();
  if (!item) return libraryView();
  if (item.status === 'preparing') {
    return shell(`<div class="reader-layout reader-pending"><div class="reader-main"><div class="reader-toolbar"><button class="back-button" data-route="library">${icon('back', 17)} Library</button><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" class="plain-button">Original ${icon('external', 15)}</a></div><article class="paper pending-paper" aria-busy="true" aria-live="polite"><div class="article-overline">${esc(item.source)}</div><h1>Saving your reading.</h1><p class="pending-description">Preparing the article's text and images. It will open here when ready.</p><div class="pending-lines" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div></article></div></div>`, 'Saving reading', 'Library');
  }
  if (item.status !== 'ready' && !(item.status === 'needsReview' && item.snapshotStored)) {
    return shell(`<div class="content-wrap"><div class="reader-back"><button class="back-button" data-route="inbox">${icon('back', 16)} Back to Inbox</button></div><div class="review-screen"><div class="eyebrow">NEEDS REVIEW</div><h1>${esc(item.title)}</h1><p>${esc(item.issue || 'Kornu could not prepare this link.')}</p><div class="review-actions"><button class="primary-button" data-retry="${esc(item.id)}">Try again</button><a class="outline-button" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Open original ${icon('external', 16)}</a></div></div></div>`, 'Review', 'Inbox');
  }
  if (item.kind === 'book') return bookReaderView(item);
  if (item.snapshotStored && !item.blocks) {
    return shell('<div class="content-wrap"><div class="review-screen"><div class="eyebrow">OPENING READING</div><h1>Preparing your copy.</h1><p>Loading the article and its saved images from this browser.</p></div></div>', item.title, 'Library');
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
  if (loadingSnapshots.has(id)) return;
  loadingSnapshots.add(id);
  const item = store.readings.find((entry) => entry.id === id);
  const generation = accountGeneration;
  try {
    const snapshot = await localSnapshot(id);
    if (generation !== accountGeneration) return;
    if (!snapshot) throw new Error('The saved reading copy is missing from this browser.');
    item.paragraphs = snapshot.paragraphs;
    item.blocks = snapshot.blocks;
    item.images = snapshot.images;
    const keys = [...new Set(snapshot.blocks.map((block) => block.assetKey).filter(Boolean))];
    await Promise.all(keys.map(async (key) => {
      if (assetURLs.has(key)) return;
      const blob = await savedAsset(key);
      if (blob && generation === accountGeneration) assetURLs.set(key, URL.createObjectURL(blob));
    }));
  } catch (error) {
    item.status = 'needsReview';
    item.snapshotStored = false;
    item.issue = error.message || 'The saved copy could not be opened.';
    save();
  } finally {
    loadingSnapshots.delete(id);
    if (generation === accountGeneration && view === 'reader' && readerID === id) render();
  }
}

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
  const sameReader = view === 'reader' && lastRenderedReader === readerID && Boolean($('#reading-paper'));
  const previousScroll = sameReader ? captureReaderPosition(readerScroller()) : null;
  const activeEditor = sameReader && document.activeElement?.id === 'passage-note-text' ? {
    start:document.activeElement.selectionStart, end:document.activeElement.selectionEnd
  } : null;
  const item = reading();
  if (view === 'reader' && ['ready', 'needsReview'].includes(item?.status) && item.snapshotStored && !item.blocks && !loadingSnapshots.has(item.id)) hydrateReading(item.id);
  if (view === 'reader') $('#app').innerHTML = readerView();
  else if (view === 'inbox') $('#app').innerHTML = inboxView();
  else if (view === 'marks') $('#app').innerHTML = marksView();
  else $('#app').innerHTML = libraryView();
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
  lastRenderedReader = view === 'reader' ? readerID : null;
}

function restorePosition() {
  const item = reading(), scroller = readerScroller();if (!item || !scroller) return;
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

function showModal(html) {
  closeDefinition();
  $('#modal-root').innerHTML = `<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  $('.modal input, .modal textarea')?.focus();
}
function closeModal() { $('#modal-root').innerHTML = ''; }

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
  else { save(readerID); render(); notify(`${markNames[kind]} saved.`); }
}

async function importLink(url, existingID = null, fromClip = false) {
  if (existingID && (marksFor(existingID).length || store.articleNotes[existingID])) {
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
    const data = await response.json();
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
          const blob = await assetResponse.blob();
          await writeAsset(key, blob);
          picture.assetKey = key;
          assetURLs.set(key, URL.createObjectURL(blob));
          if (!coverAssetKey) coverAssetKey = key;
        } catch { failed++; }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, pictures.length) }, worker));
    await writeSnapshot(item.id, { id: item.id, paragraphs: data.paragraphs, blocks, images: data.images, wordCount: data.wordCount });
    const issue = [data.warning, failed ? `${failed} image${failed === 1 ? '' : 's'} could not be saved for offline reading.` : ''].filter(Boolean).join(' ');
    Object.assign(item, {
      title: data.title, source: data.source, subtitle: data.subtitle, byline: data.byline,
      url: data.url, paragraphs: data.paragraphs, blocks, images: data.images,
      wordCount: data.wordCount, snapshotStored: true, coverAssetKey,
      status: data.warning?.startsWith('Only an opening preview') ? 'needsReview' : 'ready', issue
    });
    notify(item.status === 'ready' ? `Reading saved${pictures.length ? ` with ${pictures.length - failed} images` : ''}.` : 'Only a preview was found.');
  } catch (error) { item.status = 'needsReview'; item.issue = error.message || 'Import failed.'; notify('This link needs review.'); }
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
    if (coverAssetKey) {
      await writeAsset(coverAssetKey, result.cover);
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
    showModal(`<div class="modal-overline">BOOK IMPORT</div><button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button><h2>Could not open this file.</h2><p>${esc(error.message || 'This book could not be read.')}</p><div class="modal-actions"><button class="primary-button" data-action="add">Choose another reading</button></div>`);
  }
}

async function backup() {
  notify('Preparing your browser backup…');
  try {
    const [allSnapshots, allAssets] = await Promise.all([getAllSnapshotEntries(), getAllAssets()]);
    const readingIDs = new Set(store.readings.map((item) => item.id));
    const snapshots = allSnapshots.filter((entry) => readingIDs.has(entry.snapshot.id) && entry.key === snapshotCacheKey(entry.snapshot.id)).map((entry) => entry.snapshot);
    const assetKeys = new Set(snapshots.flatMap((entry) => entry.blocks || []).map((block) => block.assetKey).filter(Boolean));
    await Promise.all([...assetKeys].map((key) => savedAsset(key)));
    const freshAssets = account ? await getAllAssets() : allAssets;
    const storedAssets = freshAssets.filter((entry) => assetKeys.has(entry.key.replace(`account:${account?.id}:asset:`, '')) && entry.key === assetCacheKey(entry.key.replace(`account:${account?.id}:asset:`, ''))).map((entry) => ({ key: entry.key.replace(`account:${account?.id}:asset:`, ''), blob: entry.blob }));
    const assets = await Promise.all(storedAssets.map(({ key, blob }) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ key, data: reader.result });
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    })));
    const books = await Promise.all(store.readings.filter((item) => item.kind === 'book').map(async (item) => {
      const file = await savedBook(item.id);
      if (!file) throw new Error('A book file is missing.');
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      return { id: item.id, filename: item.filename, data };
    }));
    const archive = { version: 3, exportedAt: new Date().toISOString(), ...compactStore(), snapshots, assets, books };
    const blob = new Blob([JSON.stringify(archive)], { type: 'application/json' });
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob);
    link.download = `kornu-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    notify('Backup downloaded.');
  } catch { notify('The backup could not be prepared.'); }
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
  if (generation === accountGeneration && (view === 'library' || view === 'reader')) render();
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
  const target = event.target.closest('[data-define-word],[data-close-definition],[data-retry-definition],[data-reader-filter],[data-add-paragraph],[data-reader-section],[data-inspect-marks],[data-pick-mark],[data-notebook-kind],[data-browse-mark],[data-annotation-kind],[data-route],[data-open],[data-action],[data-filter],[data-mark-kind],[data-edit-note],[data-close-note],[data-delete-mark],[data-jump],[data-retry],[data-book-href]');
  if (!target) {
    if (event.target.classList.contains('modal-backdrop')) closeModal();
    return;
  }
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
  if (target.dataset.notebookKind) { notebookKind = target.dataset.notebookKind; render(); document.querySelector(`[data-notebook-kind="${notebookKind}"]`)?.focus({preventScroll:true}); return; }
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
  else if (action === 'finish') { store.progress[readerID] = 100; save(readerID); notify('Marked as finished.'); }
  else if (action === 'backup') backup();
});

document.addEventListener('submit', (event) => {
  if (event.target.closest('.reader-dialog')) return;
  event.preventDefault();
  if (event.target.id === 'add-form') {
    const url = $('#article-url').value.trim();
    const existing = store.readings.find((item) => item.url === url && !item.id.startsWith('sample-'));
    if (existing) { closeModal(); route('reader', existing.id); return; }
    closeModal(); importLink(url);
  } else if (event.target.id === 'article-note-form') {
    store.articleNotes[readerID] = $('#article-note-text').value.trim(); save(readerID); closeModal(); render(); notify('Reading note saved.');
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'passage-note-text') {
    const mark = store.marks.find((entry) => entry.id === event.target.closest('[data-note-id]')?.dataset.noteId);
    if (mark) { mark.note = event.target.value; const stored = save(mark.readingID); $('.passage-note-status').textContent = stored ? (account ? 'Saved here; syncing if connected' : 'Saved in this browser') : 'Kept for this visit; cloud save queued';const count=$('.desk-total');if(count) count.textContent=marksFor(readerID).length; }
  }
  if (event.target.id === 'library-search') {
    search = event.target.value;
    const caret = event.target.selectionStart;
    render();
    const input = $('#library-search'); input?.focus(); input?.setSelectionRange(caret, caret);
  }
});
document.addEventListener('change', (event) => {
  if (event.target.id === 'reader-type-size') { const position=captureReaderPosition(readerScroller());readerTextSize=event.target.value;$('.product-reader').dataset.textSize=readerTextSize;restoreReaderPosition(readerScroller(),position);rememberPosition(); }
  if (event.target.id === 'status-filter') { filter = event.target.value; render(); }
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
    const details=$('.reader-more[open]');if(details) { details.open=false;details.querySelector('summary').focus(); }return;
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
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); if (view === 'reader') route('library'); requestAnimationFrame(() => $('#library-search')?.focus()); }
  if (activeBookView && !$('#modal-root').children.length && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); activeBookView.goLeft(); }
    if (event.key === 'ArrowRight') { event.preventDefault(); activeBookView.goRight(); }
  }
});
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
  if (openNoteID) closePassageNote(false);
  pendingClipURL = clipFromHash() || pendingClipURL;
  if (pendingClipURL) sessionStorage.setItem('kornu.pendingClip', pendingClipURL);
  const parts = location.hash.split('/');
  view = ['inbox', 'library', 'marks', 'reader'].includes(parts[1]) ? parts[1] : 'library';
  readerID = view === 'reader' ? parts[2] : null;
  selection = null; $('#selection-menu').hidden = true;
  openNoteID = null;
  annotationKind = null;
  returnToReading = null;
  activePassageID = null;
  showReaderMarks = view === 'reader' && !matchMedia('(max-width:820px)').matches;
  window.scrollTo({ top: 0, behavior: 'instant' }); render(); importPendingClip();
});

$('#appearance-dark').addEventListener('click', () => {
  appearance = appearance === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = appearance;
  $('#appearance-dark').setAttribute('aria-checked',String(appearance === 'dark'));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',appearance === 'dark' ? '#111113' : '#edf3ef');
  try { localStorage.setItem('kornu.appearance.v1',appearance); } catch { notify('Appearance changed for this visit only.'); }
});
for (const dialog of document.querySelectorAll('.reader-dialog')) {
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect=dialog.getBoundingClientRect();
    if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();
  });
}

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
