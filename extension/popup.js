const DEFAULT_SITE = 'https://kornu.netlify.app/';
const $ = (selector) => document.querySelector(selector);
const clipper = $('#clipper');
const title = $('#page-title');
const host = $('#page-host');
const length = $('#length');
const strip = $('#strip');
const place = $('#place');
const foot = $('#foot');
const stateLine = $('#state');
const message = $('#message');
const saveButton = $('#save');
const saveLabel = $('.save-label');
const settings = $('.site-settings');
const siteInput = $('#site-url');
const siteHint = $('#site-hint');

const PROGRESS = { opening: 10, capturing: 40, images: 70, syncing: 92 };

let articleURL = null;
let phase = 'ready';
let clipTabID = null;
let readingURL = null;

const setText = (element, text) => { if (element.textContent !== text) element.textContent = text; };

function setTitle(text) {
  setText(title, text);
  title.classList.toggle('is-long', text.length > 72);
}

// One short line beside the button, or a longer explanation above it.
function say(detail = '', heading = '') {
  setText(stateLine, heading);
  setText(message, detail);
  foot.classList.toggle('is-long', heading.length + detail.length > 84);
}

function action(label, enabled = true) {
  setText(saveLabel, label);
  saveButton.disabled = !enabled;
}

// Tabs are often titled "Article | Site name". The site is already shown above the title.
function articleTitle(tabTitle, hostname) {
  const plain = (text) => text.toLowerCase().replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]/gu, '');
  const match = tabTitle.match(/^(.{8,}\S)\s+[|\-–—·]\s+([^|–—·]+)$/u);
  const site = match && plain(match[2]);
  return site && hostname.split('.').some((part) => plain(part) === site) ? match[1] : tabTitle;
}

function progress(step) {
  if (!strip.classList.contains('is-on')) {
    const bar = document.createElement('i');
    bar.style.flex = '1';
    bar.append(document.createElement('u'));
    strip.replaceChildren(bar);
    strip.classList.add('is-on');
    void strip.offsetWidth;
  }
  strip.querySelector('u').style.width = `${PROGRESS[step] || 10}%`;
}

function clearStrip() {
  strip.classList.remove('is-on', 'is-article');
  strip.replaceChildren();
}

// The solid line breaks into the article's paragraphs, then empties to what has been read.
function articleStrip(row) {
  const bars = row.parts.map(({ size, read }) => {
    const bar = document.createElement('i');
    const fill = document.createElement('u');
    bar.style.flex = `${size} 1 0`;
    fill.style.width = '100%';
    bar.append(fill);
    return { bar, fill, read };
  });
  strip.replaceChildren(...bars.map(({ bar }) => bar));
  strip.classList.add('is-on', 'is-article');
  strip.style.width = `${row.width}%`;
  setTimeout(() => bars.forEach(({ fill, read }, index) => {
    fill.style.transitionDelay = `${(bars.length - index) * 35}ms`;
    fill.style.width = `${read}%`;
  }), 420);
}

// The page recedes into the library. The popup keeps its height so Chrome does not resize it midway.
function shelve(update) {
  const settle = () => { clipper.dataset.view = 'row'; update(); };
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion:reduce)').matches) { settle(); return; }
  clipper.style.minHeight = `${clipper.offsetHeight}px`;
  const transition = document.startViewTransition(settle);
  transition.ready.catch(() => {});
  transition.finished.catch(() => {});
}

function requiresActiveTab(error) {
  return /extension-created tabs must be active/i.test(error?.message || '');
}

function webURL(value) {
  let url;
  try { url = new URL(value); }
  catch { throw new Error('Enter a valid web address.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Use an http or https web address.');
  return url;
}

function sitePermission(site) {
  const origin = `${site.protocol}//${site.hostname}/*`;
  const manifest = chrome.runtime.getManifest();
  const declared = [
    ...(manifest.host_permissions || []),
    ...(manifest.optional_host_permissions || [])
  ];
  const schemePattern = `${site.protocol}//*/*`;
  if (!declared.includes(origin) && !declared.includes(schemePattern) && !declared.includes('*://*/*') && !declared.includes('<all_urls>')) {
    throw new Error('Chrome has an older Kornu Clipper manifest. Open chrome://extensions, reload Kornu Clipper, then try again.');
  }
  return origin;
}

async function ensureSiteAccess(site) {
  const permission = sitePermission(site);
  if (await chrome.permissions.contains({ origins: [permission] })) return true;
  showPermissionNeeded(true);
  try {
    return await chrome.permissions.request({ origins: [permission] });
  } catch (error) {
    if (/Only permissions specified in the manifest may be requested/i.test(error.message || '')) {
      throw new Error('Chrome is using an older Kornu Clipper manifest. Reload the extension at chrome://extensions, then try again.');
    }
    throw error;
  }
}

function showSaving(detail, step = 'opening') {
  phase = 'saving';
  settings.open = false;
  siteInput.disabled = true;
  action('Saving', false);
  say(detail);
  progress(step);
}

function showResult(result, clip = {}) {
  phase = result;
  siteInput.disabled = false;
  if (result === 'timeout') {
    action('Open Kornu');
    say('Open Kornu to check on it.', 'Still saving.');
    return;
  }
  const row = clip.row;
  const local = result.endsWith('-local');
  const review = result.startsWith('review');
  const later = 'Your profile will catch up later.';
  shelve(() => {
    place.hidden = false;
    setText($('#place-name'), row?.list || (review ? 'Needs a quick check' : local ? 'Saved on this browser' : 'Saved to your library'));
    setText($('#place-note'), !row?.list ? '' : local ? 'Saved on this browser' : review ? '' : 'Saved');
    if (row) {
      setTitle(row.title);
      setText(host, row.source);
      setText(length, row.length);
    }
    if (row?.parts.length) articleStrip(row); else clearStrip();
    if (review) {
      const reason = typeof clip.issue === 'string' && clip.issue.trim() ? clip.issue.trim().slice(0, 180) : 'The link is saved, but the reading copy is incomplete.';
      action('Review');
      say(local ? `${reason} ${later}` : reason, row?.list ? 'Needs a quick check.' : '');
    } else {
      action('Open');
      say(local ? later : '');
    }
  });
}

function showPermissionNeeded(requesting = false) {
  phase = requesting ? 'saving' : 'permission';
  siteInput.disabled = false;
  clearStrip();
  action(requesting ? 'Waiting' : 'Allow and save', !requesting);
  say(requesting ? 'Approve your browser’s prompt to continue.' : 'Your browser needs access to your Kornu site to save there.', requesting ? '' : 'Allow Kornu access.');
}

function showHandoff() {
  phase = 'handoff';
  clearStrip();
  action('Opening', false);
  say('This browser finishes saving in an active Kornu tab.');
}

function showAuthRequired() {
  phase = 'auth-required';
  siteInput.disabled = false;
  clearStrip();
  action('Sign in');
  say('Your article is waiting in Kornu.', 'Sign in to save.');
}

function showError(error, siteError = false) {
  phase = 'error';
  siteInput.disabled = false;
  clearStrip();
  action('Try again', Boolean(articleURL));
  say(error.message || 'Could not save this page.');
  if (siteError) {
    settings.open = true;
    siteHint.textContent = error.message;
    siteHint.classList.add('is-error');
    siteInput.focus();
  }
}

// Reads the save's progress from the Kornu tab and, once saved, how Kornu lists the reading.
// This runs inside the Kornu page, so it cannot use anything defined in this file.
function readKornuTab() {
  const { kornuClipState: state = '', kornuClipReadingId: readingID = '', kornuClipIssue: issue = '' } = document.documentElement.dataset;
  const element = readingID && document.querySelector(`#rows [data-open="${CSS.escape(readingID)}"]`);
  const text = (node) => node?.textContent.trim().slice(0, 300) || '';
  const line = element && element.querySelector('.strip');
  return {
    state, readingID, issue,
    row: element ? {
      list: text(document.querySelector('#midH h1')),
      title: text(element.querySelector('.t')),
      source: text(element.querySelector('.s span:first-child')),
      length: text(element.querySelector('.s span:last-child')),
      width: parseFloat(line?.style.width) || 100,
      parts: [...(line?.querySelectorAll('i') || [])].slice(0, 80).map((bar) => ({
        size: parseFloat(bar.style.flexGrow) || .004,
        read: parseFloat(bar.querySelector('u')?.style.width) || 0
      }))
    } : null
  };
}

async function readClipState(tabID) {
  const [result] = await chrome.scripting.executeScript({ target: { tabId: tabID }, func: readKornuTab });
  return result?.result || {};
}

async function waitForCapture(tabID) {
  const started = Date.now();
  let sawKornu = false;
  while (Date.now() - started < 45000) {
    try {
      const result = await readClipState(tabID);
      if (result.state) sawKornu = true;
      if (['saved', 'review', 'saved-local', 'review-local', 'invalid', 'auth-required', 'setup-required'].includes(result.state)) return result;
      if (result.state === 'capturing') showSaving('Saving the text', 'capturing');
      else if (result.state === 'images') showSaving('Saving the pictures', 'images');
      else if (result.state === 'initializing') showSaving('Opening your library');
      else if (result.state === 'syncing') showSaving('Adding it to your profile', 'syncing');
    } catch { /* The background tab may still be navigating. */ }
    if (!sawKornu && Date.now() - started > 8000) return { state: 'unreachable' };
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return { state: 'timeout' };
}

async function showShortcut() {
  const command = (await chrome.commands?.getAll())?.find(({ name }) => name === '_execute_action');
  if (!command?.shortcut) return;
  $('#shortcut kbd').textContent = command.shortcut;
  $('#shortcut').hidden = false;
}

async function initialize() {
  const stored = await chrome.storage.local.get('kornuSiteURL');
  siteInput.value = stored.kornuSiteURL || DEFAULT_SITE;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    const url = webURL(tab?.url);
    articleURL = url.href;
    const hostname = url.hostname.replace(/^www\./, '');
    setTitle(articleTitle(tab.title || 'Untitled page', hostname));
    setText(host, hostname);
    say('Goes to your library');
    action('Save');
  } catch {
    setTitle('Nothing to save here');
    say('Open an article, then try again.');
    saveButton.hidden = true;
  }
  showShortcut().catch(() => {});
}

siteInput.addEventListener('input', () => {
  siteHint.textContent = 'Choose where your saves go.';
  siteHint.classList.remove('is-error');
  if (phase === 'ready' || phase === 'error') say();
});
siteInput.addEventListener('change', async () => {
  try {
    const site = webURL(siteInput.value.trim());
    if (site.username || site.password) throw new Error('Remove the username and password from the Kornu address.');
    await chrome.storage.local.set({ kornuSiteURL: site.origin + site.pathname });
    siteHint.textContent = 'Set for your next save.';
    siteHint.classList.remove('is-error');
  } catch (error) {
    siteHint.textContent = error.message;
    siteHint.classList.add('is-error');
  }
});

saveButton.addEventListener('click', async () => {
  if (phase === 'auth-required') {
    if (clipTabID) await chrome.tabs.update(clipTabID, { active: true });
    window.close();
    return;
  }
  if (['saved', 'review', 'saved-local', 'review-local'].includes(phase)) {
    await chrome.tabs.create({ url: readingURL.href, active: true });
    window.close();
    return;
  }
  if (phase === 'timeout') {
    if (clipTabID) await chrome.tabs.update(clipTabID, { active: true });
    window.close();
    return;
  }
  if (!articleURL || phase === 'saving') return;

  let site;
  try {
    site = webURL(siteInput.value.trim());
    if (site.username || site.password) throw new Error('Remove the username and password from the Kornu address.');
  } catch (error) { showError(error, true); return; }

  try {
    const allowed = await ensureSiteAccess(site);
    if (!allowed) { showPermissionNeeded(); return; }

    site.search = '';
    site.hash = `/clip?url=${encodeURIComponent(articleURL)}`;
    readingURL = new URL(site.href);
    readingURL.hash = '#/library';
    showSaving('Opening your library');
    await chrome.storage.local.set({ kornuSiteURL: site.origin + site.pathname });
    let tab;
    try {
      tab = await chrome.tabs.create({ url: site.href, active: false });
    } catch (error) {
      if (!requiresActiveTab(error)) throw error;
      showHandoff();
      await new Promise((resolve) => setTimeout(resolve, 320));
      await chrome.tabs.create({ url: site.href, active: true });
      window.close();
      return;
    }
    clipTabID = tab.id;
    const result = await waitForCapture(clipTabID);
    if (['saved', 'review', 'saved-local', 'review-local'].includes(result.state)) {
      if (result.readingID) readingURL.hash = `#/reader/${encodeURIComponent(result.readingID)}`;
      await chrome.tabs.remove(clipTabID).catch(() => {});
      clipTabID = null;
      showResult(result.state, result);
    } else if (result.state === 'auth-required') {
      showAuthRequired();
    } else if (result.state === 'setup-required') {
      await chrome.tabs.remove(clipTabID).catch(() => {});
      clipTabID = null;
      showError(new Error('This Kornu site needs account storage set up before it can save readings.'), true);
    } else if (result.state === 'invalid') {
      await chrome.tabs.remove(clipTabID).catch(() => {});
      clipTabID = null;
      showError(new Error('This page does not have a valid article link.'));
    } else if (result.state === 'unreachable') {
      await chrome.tabs.remove(clipTabID).catch(() => {});
      clipTabID = null;
      showError(new Error('Could not reach Kornu. Check its web address.'), true);
    } else showResult('timeout');
  } catch (error) { showError(error); }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && settings.open) {
    event.preventDefault();
    settings.open = false;
  } else if (event.key === 'Enter' && !event.repeat && !event.isComposing && !event.target.closest?.('button, input, summary, a')) {
    event.preventDefault();
    saveButton.click();
  }
});
document.addEventListener('pointerdown', (event) => {
  if (settings.open && !settings.contains(event.target)) settings.open = false;
});

initialize().catch(() => {
  setTitle('Could not read this tab');
  say('Close the clipper and open it again.');
});
