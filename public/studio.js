// Kornu's interface: the list, the page and the notebook share one sliding surface.
// This module draws and handles input. app.js owns the library, saving and syncing, and is reached through `host`.
import {sentencesOf, textChunks, markFitsParagraph, markStyle, wholeParagraphNote, readingOutline} from './reader-model.js';
import {dictionaryWord} from './dictionary.js';
import {outline,centreline,inkBox,marginPlace,locateInk,onWords} from './ink.js';
import {matchesSearch,normalizeSearch,searchTerms} from './library.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = v => v.toFixed(1);
const ic = d => `<svg class="i" viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
const IC = {
  inbox: ic('M3 11.500 5 4.500h10l2 7v4H3zM3 11.500h4a3 3 0 0 0 6 0h4'),
  now: ic('M10 5.500C8 4 5.500 3.800 3 4.200v11c2.500-.4 5-.2 7 1.300 2-1.500 4.500-1.700 7-1.300v-11c-2.500-.4-5-.2-7 1.300zM10 5.500v11'),
  library: ic('M4 4v12M8 4v12M11.500 4.500l3.800 11.300'),
  notebook: ic('M4 16l.8-3.300L13.200 4.300a1.700 1.700 0 0 1 2.500 2.500L7.300 15.200zM11 16h5'),
  arch: ic('M3 4h14v3.500H3zM4.500 7.500V16h11V7.500M8 11h4'),
  plus: ic('M10 4.500v11M4.500 10h11'),
  back: ic('M12 4.500 6.500 10l5.500 5.500'),
  dots: '<svg class="i" viewBox="0 0 20 20" aria-hidden="true"><path d="M4.500 10h.01M10 10h.01M15.500 10h.01" style="stroke-width:2.600"/></svg>'
};
const HLS = {y:['var(--hy)','var(--ty)','yellow'], r:['var(--hr)','var(--tr)','coral'], g:['var(--hg)','var(--tg)','green']};
const TITLES = {inbox:'Inbox', now:'Reading now', library:'Library', notebook:'Notebook', archive:'Archive', trash:'Trash'};
const HASH = {inbox:'#/inbox', now:'#/now', library:'#/library', notebook:'#/marks', archive:'#/archive', trash:'#/trash'};
const FILTERS = {
  all: ['All', () => true],
  hl: ['Highlights', m => markStyle(m) === 'hl'],
  ul: ['Underlines', m => markStyle(m) === 'ul'],
  note: ['Notes', m => Boolean(m.note?.trim())],
  q: ['Questions', m => /\?\s*$/.test(m.note || '')]
};
const SCALE = {H2:1.32, H3:1.12, PRE:.76};
const ARTICLE_NOTE = '@note';
const EMPTY = {paragraphs:[], blocks:[], images:[]};
const URLRE = /^(https?:\/\/\S+|([\w-]+\.)+[a-z]{2,}(:\d+)?([\/?#]\S*)?)$/i;

const SHELL = `<div id="world">
  <nav id="side" aria-label="Sidebar">
    <div class="brand"><span class="wordmark" role="img" aria-label="Kornu"></span></div>
    <div class="seek"><button class="find" id="openCmd" type="button" aria-label="Find"><svg class="i" viewBox="0 0 20 20" style="width:16px;height:16px" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 3.3 3.3"/></svg>Find <kbd class="mod"></kbd></button><button class="add" id="addB" type="button" aria-label="Add an article link" title="Add an article link" aria-haspopup="dialog">${IC.plus}</button></div>
    <div id="nav"></div>
    <button class="nav" id="acct" type="button" aria-expanded="false" aria-haspopup="true"></button>
  </nav>
  <div id="card"></div>
  <section id="mid" aria-label="Readings"><div class="hd" id="midH"></div><div class="rows" id="rows" role="listbox" aria-label="Readings"></div></section>
  <main id="page" aria-label="Article">
    <div id="sc"><div id="hold"><div id="sheet"><div id="beam" aria-hidden="true">${'<i></i>'.repeat(24)}</div><svg id="under" width="1" height="1" aria-hidden="true"></svg><article id="art"></article><svg id="over" width="1" height="1" aria-hidden="true"></svg><div id="notes" aria-label="Your notes"></div></div></div></div>
    <div class="bar" id="barL"></div>
    <div class="bar" id="barR"><button class="gb" id="back" type="button">${IC.back}<span id="backTo"></span></button><span id="crumb"></span><span class="sp"></span><span id="syncBad" data-cloud-status></span><span id="left"></span><button class="gb" id="shelfB" type="button" hidden></button><button class="gb" id="aaB" type="button" aria-expanded="false" aria-label="Text size, font and theme"><span class="aa">Aa</span></button><button class="gb" data-a="more" type="button" aria-label="More for this reading" aria-expanded="false">${IC.dots}</button></div>
    <div id="map" role="slider" tabindex="0" aria-label="Place in the article" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100"></div><div id="tip" aria-hidden="true"></div>
    <div id="meas" role="separator" tabindex="0" aria-orientation="vertical" aria-label="Text width"></div>
    <div id="popHost"></div><div id="aaH"></div>
    <div id="keys" role="toolbar" aria-label="Mark this sentence"></div>
    <div id="peek" aria-label="Other readings"><div class="hd" id="peekH"></div><div class="rows" id="peekR"></div></div>
  </main>
  <section id="nb" aria-label="Notebook"><div class="hd" id="nbH"><h1>Notebook</h1><span id="nbN"></span><input id="nq" type="search" placeholder="Search your marks" aria-label="Search your marks" autocomplete="off" spellcheck="false"><div class="chips" role="group" aria-label="Filter your marks"></div><button class="gb" type="button" id="nbX">Export</button></div><div id="wall"></div></section>
</div>
<div id="moreH"></div>
<div id="cmdW"><div id="cmd" role="dialog" aria-modal="true" aria-label="Find or save"><input id="cq" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="cl" placeholder="Find a passage, or paste a link" aria-label="Find a passage, or paste a link"><div id="cl" role="listbox" aria-label="Results"></div></div></div>
<div id="drop">Drop to save</div>
<div id="live" class="sr" aria-live="polite"></div>`;

export function createStudio({win, host}) {
  const doc = win.document, ROOT = doc.documentElement, B = doc.body;
  const $ = id => doc.getElementById(id);
  const raf = callback => win.requestAnimationFrame(callback);
  const media = query => typeof win.matchMedia === 'function' && win.matchMedia(query).matches;
  const reduce = media('(prefers-reduced-motion:reduce)');
  const MOD = /Mac|iP/.test(win.navigator.platform) ? '⌘' : 'Ctrl ';
  const stored = (key, fallback) => { try { return JSON.parse(win.localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const keep = (key, value) => { try { win.localStorage.setItem(key, JSON.stringify(value)); } catch { /* A preference only; the app still works. */ } };

  let on = false, routed = false, sc, sheet, art;
  let S = {section:'now', sel:{}, filter:'all', search:'', nbk:false};
  let places = {};                       // where you stopped in each reading, and when you last opened it, on this device
  let fs = clamp(Number(stored('kornu.text-size.v1', 20)) || 20, 16, 28), hlc = 'y', undoS = [], openId = null, linger = null;
  let W = 1440, H = 900, LIB = 584, CW = 620, cwUser = Number(stored('kornu.text-width.v1', 0)) || 0, MX = 676, OX = 200, MW = 360, nar = false, one = false, solo = false, edge = 0;
  let lefty = stored('kornu.hand.v1', 'right') === 'left', EX = 84;   // left-handed: notes to the left of the text, the strip on the right; EX is the text's distance from the window edge
  let face = stored('kornu.face.v1', 'serif') === 'sans' ? 'sans' : 'serif';
  let S0 = .7, SS = 1, t = 0, tGoal = 0, vel = 0, pv = 0, hot = null, fresh = null, cu = null, menu = null, ed = null;
  let artKey = '', P = [], textNodes = new Map(), geo = new Map(), aim = null, pinned = false, wheeled = false, touch = false;

  /* ---------- the library, as this screen sees it ---------- */
  const item = id => host.item(id);
  const textOf = it => (it && host.text(it)) || EMPTY;
  const paras = () => textOf(item(openId)).paragraphs;
  const readOf = it => { const p = host.progress(it.id);return p >= 99 ? 1 : p / 100; };
  const minutes = it => host.minutes(it);
  const left = it => Math.max(1, Math.round(minutes(it) * (1 - readOf(it))));
  const waiting = it => it.status !== 'ready' && !it.snapshotStored;
  const preparing = it => it.status === 'preparing';
  const readable = it => Boolean(it) && !waiting(it) && !preparing(it) && !it.trashedAt;
  function shelf(it, marked = host.marked()) {
    if (it.trashedAt) return 'trash';
    if (it.archivedAt) return 'archived';
    if (waiting(it) || preparing(it)) return 'inbox';
    return it.keptAt || host.progress(it.id) > 0 || marked.has(it.id) || host.articleNote(it.id) ? 'now' : 'inbox';
  }
  const byDate = (a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0);
  function list(s = S.section) {
    if (s === 'notebook') return entries();
    const marked = host.marked(), all = host.readings(), is = kind => all.filter(it => shelf(it, marked) === kind).sort(byDate);
    if (s === 'inbox') return is('inbox');
    if (s === 'archive') return is('archived');
    if (s === 'trash') return is('trash');
    if (s === 'library') return all.filter(it => !it.trashedAt).sort(byDate);
    return is('now').filter(it => readOf(it) < 1 || it.id === linger).sort((a, b) => (places[b.id]?.at || 0) - (places[a.id]?.at || 0) || byDate(a, b));
  }
  const keyOf = o => o ? (o.m ? o.m.id : o.id) : null;
  const entries = () => {
    const groups = new Map();
    for (const it of host.readings()) if (!it.trashedAt) {
      const L = host.marksFor(it.id).map(m => ({m, it})), note = host.articleNote(it.id);
      if (note) L.unshift({m:articleNoteMark(it.id, note), it});
      const shown = L.filter(({m}) => FILTERS[S.filter][1](m) && (!S.search.trim() || matchesSearch(`${m.quote || ''} ${m.note || ''} ${it.title}`, S.search)));
      if (shown.length) groups.set(it.id, {at:Math.max(...shown.map(({m}) => +new Date(m.createdAt || it.savedAt || 0))), shown});
    }
    return [...groups.values()].sort((a, b) => b.at - a.at).flatMap(group => group.shown);
  };
  const articleNoteMark = (id, note) => ({id:ARTICLE_NOTE + id, readingID:id, article:true, note, kind:'note'});
  const NB = () => S.section === 'notebook', title = () => TITLES[S.section];
  function selIndex(L = list()) {
    const s = S.sel[S.section];if (!L.length) return -1;if (!s) return 0;
    const at = L.findIndex(o => keyOf(o) === s.id);return at >= 0 ? at : clamp(s.i, 0, L.length - 1);
  }
  const setSel = (id, L = list()) => { const i = L.findIndex(o => keyOf(o) === id);if (i >= 0) S.sel[S.section] = {id, i}; };

  /* marks on the open reading, with the one being written even before it is saved */
  function marksOf(id) {
    const L = host.marksFor(id);
    return ed && !ed.m.article && ed.m.readingID === id && !L.some(m => m.id === ed.m.id) ? [...L, ed.m].sort((a, b) => a.paragraphIndex - b.paragraphIndex || a.start - b.start) : L;
  }
  const findMark = id => marksOf(openId).find(m => m.id === id);
  const fits = m => !m.article && markFitsParagraph(m, textOf(item(m.readingID)).paragraphs);
  const segOf = m => ({p:m.paragraphIndex, a:m.start, b:m.end});
  const styleOf = m => m.article || wholeParagraphNote(m, textOf(item(m.readingID)).paragraphs) ? 'memo' : markStyle(m);
  const hlColour = m => HLS[m.color] ? m.color : 'y';
  const tick = m => styleOf(m) === 'hl' ? HLS[hlColour(m)][1] : 'var(--ib)';
  const sums = new WeakMap();
  function lengths(list) {
    let s = sums.get(list);
    if (!s) { let n = 0;s = {at:list.map(x => { const at = n;n += x.length;return at; })};s.total = n || 1;sums.set(list, s); }
    return s;
  }
  const frac = (T, p, a = 0) => { const s = lengths(T.paragraphs);return clamp(((s.at[p] ?? s.total) + a) / s.total, 0, 1); };
  function strip(it, full) {
    const T = textOf(it), s = lengths(T.paragraphs), read = readOf(it), width = full ? 100 : clamp(minutes(it) / 20 * 100, 24, 100);
    const parts = T.paragraphs.length ? textChunks(T, 22).map(c => [s.at[c.from] / s.total, (s.at[c.to] + T.paragraphs[c.to].length) / s.total]) : [[0, 1]];
    const ticks = T.paragraphs.length ? host.marksFor(it.id).map(m => `<em style="left:${frac(T, m.paragraphIndex, m.start) * 100}%;background:${tick(m)}"></em>`).join('') : '';
    return `<span class="strip" aria-hidden="true" style="width:${width}%">${parts.map(([a, b], i) => `<i style="flex:${Math.max(.004, b - a)} 1 0;animation-delay:${i * 60}ms"><u style="width:${clamp((read - a) / ((b - a) || 1), 0, 1) * 100}%"></u></i>`).join('')}${ticks}</span>`;
  }

  /* ---------- lists ---------- */
  function side() {
    const n = Object.fromEntries(['inbox', 'now', 'library', 'archive', 'trash'].map(k => [k, list(k).length]));
    const live = new Set(host.readings().filter(it => !it.trashedAt).map(it => it.id));
    n.notebook = host.marks().filter(m => live.has(m.readingID)).length + [...live].filter(id => host.articleNote(id)).length;
    const nav = (k, small) => `<button type="button" class="nav ${small ? 'c' : ''} ${S.section === k ? 'on' : ''}" data-s="${k}" aria-label="${TITLES[k]}, ${n[k]}" ${S.section === k ? 'aria-current="page"' : ''} title="${TITLES[k]}">${small ? '' : IC[k]}<em>${TITLES[k]}</em><b>${n[k] || ''}</b></button>`;
    $('nav').innerHTML = ['inbox', 'now', 'library', 'notebook'].map(k => nav(k)).join('') + '<div class="gap"></div>' + nav('archive', 1) + nav('trash', 1);
    $('acct').innerHTML = `<span class="ava" aria-hidden="true">${esc(host.profile().initials)}</span><span class="who"><em>${esc(host.profile().name)}</em><small data-cloud-status>${esc(host.status())}</small></span>`;
    $('acct').setAttribute('aria-label', `Your account, ${host.profile().name}`);
  }
  const count = L => S.section === 'inbox' ? (L.length ? 'Keep or archive' : '') : S.section === 'now' ? (L.length ? `${L.filter(it => readOf(it) < 1).reduce((n, it) => n + left(it), 0)} min to go` : '') : `${L.length} ${L.length === 1 ? 'reading' : 'readings'}`;
  function state(it) {
    if (preparing(it)) return 'Saving';
    if (waiting(it)) return 'Needs review';
    if (it.archivedAt && S.section !== 'archive') return 'Archived';
    const read = readOf(it);
    return read >= 1 ? 'Finished' : read ? `${left(it)} min left` : `${minutes(it)} min`;
  }
  function rowH(it, selected, actions) {
    const s = shelf(it), from = it.recoveredFrom ? `${it.source}, recovered version` : it.source;
    const buttons = !actions || preparing(it) ? '' : s === 'trash' ? `<button type="button" data-q="restore">Restore</button>` :
      `${solo && waiting(it) && s !== 'archived' ? '<button type="button" data-q="retry">Try again</button>' : ''}${s === 'inbox' && !waiting(it) ? `<button type="button" data-q="keep" aria-label="Keep" title="Keep  M">${IC.now}</button>` : ''}${s === 'archived' ? '' : `<button type="button" data-q="archive" aria-label="Archive" title="Archive  E">${IC.arch}</button>`}`;
    return `<div class="row ${selected ? 'on' : ''} ${preparing(it) ? 'load' : ''}" role="option" aria-selected="${selected}" tabindex="${selected ? 0 : -1}" data-open="${esc(it.id)}"><span class="t">${esc(it.title)}</span><span class="s"><span>${esc(from)}</span><span>${state(it)}</span></span>${strip(it)}${buttons ? `<span class="qa">${buttons}</span>` : ''}</div>`;
  }
  const NONE = {inbox:'Nothing waiting. Paste a web address anywhere to save something.', now:'Nothing open. Keep a reading from your Inbox, or paste a web address to save one.', library:'Nothing saved yet. Paste a web address anywhere to save your first reading.', archive:'Readings you archive stay here, with your marks.', trash:'Readings you move to Trash stay here until you restore them.'};
  function mid() {
    const nb = NB();$('nb').style.display = nb ? '' : 'none';$('mid').style.display = nb ? 'none' : '';if (nb) return wall();
    const L = list(), j = selIndex(L);
    if (j >= 0) S.sel[S.section] = {id:L[j].id, i:j};
    $('midH').innerHTML = `<h1>${title()}</h1><span>${count(L)}</span>`;
    let c = $('cur');const had = Boolean(c);if (!c) { c = doc.createElement('div');c.id = 'cur';c.setAttribute('aria-hidden', 'true'); }
    const focused = doc.activeElement?.closest?.('#rows .row');
    $('rows').innerHTML = L.map((it, i) => rowH(it, i === j, true)).join('') || `<div class="none">${host.loading() ? 'Opening your library…' : NONE[S.section]}</div>`;
    $('rows').prepend(c);c.style.opacity = L.length ? 1 : 0;place(!had);
    if (focused) $('rows').querySelector('.row.on')?.focus({preventScroll:true});
  }
  /* springs advance in fixed steps, so motion lasts equally long on every screen and never stalls on a slow frame */
  const clock = () => { let last = 0, owed = 0;return now => { owed += last ? Math.min(100, now - last) : 1000 / 60;last = now;const n = Math.floor(owed / (1000 / 120) + .01);owed -= n * 1000 / 120;return Math.max(0, n); }; };
  /* the cursor is a spring, so holding ↓ glides instead of stepping */
  const cy = {y:0, h:90, vy:0, vh:0, ty:0, th:90, on:false};
  function place(jump) {
    const r = $('rows')?.querySelector('.row.on');if (!r) return;cy.ty = r.offsetTop;cy.th = r.offsetHeight;
    if (jump || reduce) { cy.y = cy.ty;cy.h = cy.th;cy.vy = cy.vh = 0; }
    if (!cy.on) { cy.on = true;cy.steps = clock();raf(cstep); }
  }
  function cstep(now) {
    for (let n = cy.steps(now); n > 0; n--) { cy.vy = (cy.vy + (cy.ty - cy.y) * .036) * .812;cy.y += cy.vy;cy.vh = (cy.vh + (cy.th - cy.h) * .036) * .812;cy.h += cy.vh; }
    const done = Math.abs(cy.vy) < .025 && Math.abs(cy.ty - cy.y) < .1 && Math.abs(cy.th - cy.h) < .1;if (done) { cy.y = cy.ty;cy.h = cy.th; }
    const c = $('cur');if (c) { c.style.transform = `translateY(${cy.y}px)`;c.style.height = cy.h + 'px'; }
    if (done || !on) cy.on = false;else raf(cstep);
  }
  function wall() {
    const L = entries(), j = selIndex(L), filtered = S.filter !== 'all' || S.search.trim();
    $('nbN').textContent = `${L.length} ${L.length === 1 ? 'mark' : 'marks'}`;
    $('nbX').disabled = !L.length;
    $('nbH').querySelector('.chips').innerHTML = Object.keys(FILTERS).map(k => `<button type="button" data-f="${k}" class="${S.filter === k ? 'on' : ''}" aria-pressed="${S.filter === k}">${FILTERS[k][0]}</button>`).join('');
    const groups = new Map();for (const o of L) { if (!groups.has(o.it.id)) groups.set(o.it.id, []);groups.get(o.it.id).push(o); }
    $('wall').innerHTML = [...groups.values()].map(M => { const it = M[0].it;return `<section class="art" aria-label="${esc(it.title)}"><aside><b>${esc(it.title)}</b><span>${esc(it.source)}</span>${strip(it, true)}</aside><div class="cards">${M.map(({m}) => {
      const style = styleOf(m), look = style === 'hl' ? `background:${HLS[hlColour(m)][0]}` : 'text-decoration-color:var(--ib)';
      return `<div class="card ${S.nbk && L[j]?.m.id === m.id ? 'on' : ''}" role="button" tabindex="0" data-jump="${esc(m.id)}">${m.article ? '<span class="about">About the whole reading</span>' : `<span class="q ${style}" style="${look}">${esc(m.quote)}</span>`}${m.note?.trim() ? `<span class="n">${esc(m.note)}</span>` : ''}</div>`;
    }).join('')}</div></section>`; }).join('') || `<div class="none">${filtered ? 'No marks match. Try other words, or choose All.' : 'Nothing marked yet. Highlight a line or write a note while you read, and it is collected here.'}</div>`;
  }
  function fromWall(id = S.sel.notebook?.id) {
    const o = entries().find(o => o.m.id === id);if (!o) return;
    setSel(id);show(o.it.id, o.m.article ? {top:true} : o.m);open();
  }
  function render() { side();mid();pick(); }
  function pick() { if (NB()) return;const L = list();show(L[selIndex(L)]?.id || null); }
  function go(s, replace) {
    finishEdit();routed = true;hot = null;linger = null;S.section = s;delete S.sel[s];S.nbk = false;$('rows').scrollTop = 0;
    render();setHash(replace);
  }
  function move(i) {
    const L = list();if (!L.length) return;const j = clamp(i, 0, L.length - 1);
    if (doc.activeElement?.tagName === 'BUTTON') doc.activeElement.blur();
    if (NB()) {
      S.nbk = true;setSel(L[j].m.id, L);const cards = [...$('wall').querySelectorAll('.card')];
      cards.forEach((c, n) => c.classList.toggle('on', n === j));cards[j].scrollIntoView({block:'nearest'});return;
    }
    if (j === selIndex(L)) return;setSel(L[j].id, L);
    $('rows').querySelectorAll('.row').forEach((r, n) => { r.classList.toggle('on', n === j);r.setAttribute('aria-selected', n === j);r.tabIndex = n === j ? 0 : -1; });
    const row = $('rows').querySelector('.row.on');if (doc.activeElement?.closest?.('#rows')) row.focus({preventScroll:true});
    place();row.scrollIntoView({block:'nearest'});pick();
  }

  /* ---------- the page ---------- */
  function figure(src, caption, key) {
    return `<figure ${key ? `data-asset="${esc(key)}"` : ''}>${src ? `<img src="${esc(src)}" alt="${esc(caption || '')}" ${key ? '' : 'loading="lazy" referrerpolicy="no-referrer"'}>` : `<div class="nopic">${key ? 'Loading image…' : 'This image could not be saved.'}</div>`}${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
  }
  // Formatting is rebuilt from a small allowlist, and dropped if it no longer matches the text your marks are anchored to.
  function rich(html, text) { const box = doc.createElement('template');box.innerHTML = host.cleanHTML(html);return box.content.textContent === text ? box.innerHTML : esc(text); }
  function blockHTML(T, block) {
    if (block.kind === 'rule') return '<hr>';
    if (block.kind === 'image') return figure(block.assetKey && host.assetURL(block.assetKey), block.caption, block.assetKey);
    if (block.kind === 'table') return `<div class="table"><table>${block.rows.map(row => `<tr>${row.map(cell => `<${cell.heading ? 'th' : 'td'}>${esc(cell.text)}</${cell.heading ? 'th' : 'td'}>`).join('')}</tr>`).join('')}</table>${block.caption ? `<p class="cap">${esc(block.caption)}</p>` : ''}</div>`;
    const tag = block.kind === 'heading' ? (block.level <= 2 ? 'h2' : 'h3') : block.kind === 'quote' ? 'blockquote' : block.kind === 'code' ? 'pre' : 'p';
    const li = block.kind === 'list-item' ? ` class="li" data-n="${block.ordered ? `${Number(block.number) || 1}.` : '•'}"` : '';
    return `<${tag}${li} data-p="${block.index}">${rich(block.html || esc(T.paragraphs[block.index] || ''), T.paragraphs[block.index] || '')}</${tag}>`;
  }
  function pageHTML(it) {
    const text = host.text(it), error = host.error(it.id), by = (it.byline || '').replace(/^by\s+/i, '');
    // Many pages reuse their opening lines as the description.
    const plain = value => value.replace(/\s+/g, ' ').trim(), opening = plain(it.subtitle || '').replace(/\s*(…|\.{3})$/, ''), dek = opening && !(text?.paragraphs || []).slice(0, 3).some(p => plain(p).startsWith(opening));
    const head = `<header data-p="@"><div class="src">${esc([it.source, by, waiting(it) || preparing(it) ? '' : `${minutes(it)} min`].filter(Boolean).join(', '))}</div><h1>${esc(it.title)}</h1>${dek ? `<div class="dek">${esc(it.subtitle)}</div>` : ''}</header>`;
    const notice = (strong, body, action) => `<div class="notice" role="status"><b>${strong}</b><p>${esc(body)}</p>${action}</div>`;
    if (preparing(it)) return head + `<div class="skeleton" aria-busy="true"><span class="sr">Saving this reading</span>${'<i></i>'.repeat(9)}</div>`;
    if (waiting(it)) return head + notice('Kornu couldn’t save this one.', it.issue || 'The page could not be prepared.', `<button type="button" class="kb" data-a="retry">Try again</button> <a class="gb" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">Open original</a>`);
    if (!text) return head + (error ? notice('This copy couldn’t be opened.', error, '<button type="button" class="kb" data-a="reopen">Try again</button>') : '<p class="opening" role="status">Opening saved text…</p>');
    const body = text.blocks?.length ? text.blocks.map(block => blockHTML(text, block)).join('') :
      text.paragraphs.map((p, i) => `<p data-p="${i}">${esc(p)}</p>${(text.images || []).filter(image => image.afterParagraph === i).map(image => figure(image.url, image.caption)).join('')}`).join('');
    return head + (it.issue ? notice('This copy may be incomplete.', it.issue, '<button type="button" class="gb" data-a="fresh">Save a fresh copy</button>') : '') + body + '<div class="end" id="end"></div>';
  }
  function show(id, at) {
    finishEdit();cursor(null);hideMenu();closeMore();
    const it = id && item(id);
    if (!it) { openId = null;artKey = '';P = [];hot = null;art.innerHTML = '';for (const k of ['notes', 'under', 'over', 'barL', 'map']) $(k).innerHTML = '';return; }
    openId = id;aim = at || null;hot = at?.id || null;pinned = true;
    host.ensure(id);paint(true);
  }
  function paint(placeIt) {
    const it = item(openId);if (!it) return show(null);
    const key = [openId, it.title, it.status, it.issue, Boolean(host.text(it)), textOf(it).paragraphs.length, textOf(it).blocks?.length, host.error(openId) || '', minutes(it)].join('|'), same = key === artKey;
    const at = !same && !pinned && P.length ? fOf(sc.scrollTop + H * .36) : null;
    if (!same) {
      const swapped = !artKey.startsWith(openId + '|');
      artKey = key;if (!host.error(openId)) host.ensure(openId);$('notes').innerHTML = '';textNodes = new Map();geo = new Map();
      art.innerHTML = pageHTML(it);
      P = [];art.querySelectorAll('[data-p]').forEach(el => { if (el.dataset.p !== '@') P[Number(el.dataset.p)] = el; });
      if (!reduce && swapped && sheet.animate) sheet.animate([{opacity:0}, {opacity:1}], {duration:200, easing:'ease-out'});
    }
    sheet.classList.toggle('saving', preparing(it));past();layout();bars();map();
    if (placeIt || pinned) position();else if (at !== null) sc.scrollTop = yOf(at) - H * .36;
    view();chrome();if (tGoal) endCard();
  }
  /* put the page where you left it, or on the passage you asked for */
  function position() {
    const it = item(openId);if (!it) return;
    const f = places[openId]?.f ?? readOf(it), read = readOf(it);
    const y = aim?.top ? 0 : aim ? anchorY(aim) - H * .36 : f > 0 && (f < .985 || read < 1) ? yOf(f) - H * .36 : 0;
    sc.scrollTop = Math.max(0, y);pv = rest(sc.scrollTop - H * .3);wheeled = false;
  }
  function past() {
    const it = item(openId), T = textOf(it), read = readOf(it);
    P.forEach((el, i) => el.classList.toggle('past', read < 1 && frac(T, i, T.paragraphs[i].length) <= read + .001));
  }
  function bars() {
    const it = item(openId);if (!it) return;const s = shelf(it), read = readOf(it);
    const b = (a, l, k) => `<button type="button" class="gb" data-a="${a}">${l}${k ? ` <kbd>${k}</kbd>` : ''}</button>`, main = (a, l, k) => `<button type="button" class="kb" data-a="${a}">${l}${k ? ` <kbd>${k}</kbd>` : ''}</button>`;
    /* without a preview, its Keep and Put back live in the reader */
    const shelve = readable(it) && (s === 'inbox' ? ['keep', 'Keep'] : s === 'archived' ? ['unarchive', 'Put back'] : null);$('shelfB').hidden = !shelve;if (shelve) { $('shelfB').dataset.a = shelve[0];$('shelfB').textContent = shelve[1]; }
    const more = `<button type="button" class="gb" data-a="more" aria-label="More for this reading" aria-expanded="false">${IC.dots}</button>`;
    $('barL').innerHTML = '<span class="sp"></span>' + (preparing(it) ? '' : s === 'trash' ? main('restore', 'Restore') : more + (waiting(it) ? b('archive', IC.arch + 'Archive', 'E') : s === 'inbox' ? b('archive', 'Archive', 'E') + b('open', 'Read', '↵') + main('keep', 'Keep', 'M') : s === 'archived' ? b('unarchive', 'Put back') + main('open', 'Open', '↵') : b('archive', IC.arch + 'Archive', 'E') + main('open', read && read < 1 ? 'Continue' : read ? 'Read again' : 'Start', '↵')));
  }
  const pEl = p => p === '@' ? art.querySelector('[data-p="@"]') : P[p];
  function yOf(f) {
    const T = textOf(item(openId)), s = lengths(T.paragraphs);let last = null;
    for (let i = 0; i < T.paragraphs.length; i++) {
      const el = P[i], l = T.paragraphs[i].length;if (!el) continue;last = el;
      if ((s.at[i] + l) / s.total >= f) return el.offsetTop + clamp((f * s.total - s.at[i]) / (l || 1), 0, 1) * el.offsetHeight;
    }
    return last ? last.offsetTop + last.offsetHeight : 0;
  }
  function fOf(y) {
    const T = textOf(item(openId)), s = lengths(T.paragraphs);
    for (let i = 0; i < T.paragraphs.length; i++) {
      const el = P[i];if (!el) continue;const top = el.offsetTop, h = el.offsetHeight;
      if (y < top) return s.at[i] / s.total;
      if (y < top + h) return (s.at[i] + (y - top) / h * T.paragraphs[i].length) / s.total;
    }
    return 1;
  }
  const loc = r => { const b = sheet.getBoundingClientRect();return {x:(r.left - b.left) / SS, y:(r.top - b.top) / SS, w:r.width / SS, h:r.height / SS}; };
  /* saved offsets count characters across bold, links and other inline formatting */
  function spot(p, offset, end) {
    let nodes = textNodes.get(p);
    if (!nodes) {
      nodes = [];const walker = doc.createTreeWalker(pEl(p), 4);let n = 0;
      while (walker.nextNode()) { nodes.push({node:walker.currentNode, at:n});n += walker.currentNode.length; }
      textNodes.set(p, nodes);
    }
    const hit = nodes.findLast(x => end ? x.at < offset : x.at <= offset) || nodes[0];
    return hit && [hit.node, clamp(offset - hit.at, 0, hit.node.length)];
  }
  function rangeOf(s) {
    if (!pEl(s.p)) return null;const a = spot(s.p, s.a), b = spot(s.p, s.b, true);if (!a || !b) return null;
    const r = doc.createRange();r.setStart(...a);r.setEnd(...b);return r;
  }
  function rects(s) {
    const range = rangeOf(s), out = [];if (!range) return out;
    for (const q of range.getClientRects()) {
      const l = loc(q), z = out[out.length - 1];if (l.w < 1) continue;
      const mid = l.y + l.h / 2, zm = z && z.y + z.h / 2;
      if (z && ((mid > z.y && mid < z.y + z.h) || (zm > l.y && zm < l.y + l.h))) {
        const x = Math.min(z.x, l.x), end = Math.max(z.x + z.w, l.x + l.w);if (l.h > z.h && l.h < z.h * 1.5) { z.y = l.y;z.h = l.h; }
        z.x = x;z.w = end - x;
      } else out.push(l);
    }
    return out;
  }
  const size = p => fs * (SCALE[P[p]?.tagName] || 1);
  const nW = () => Math.min(nar ? CW : 320, MW);
  const noteX = () => lefty ? -56 - nW() : MX, mx = x => lefty ? CW - x : x;   // the page is laid out for the right hand and mirrored for the left
  function anchorY(m) {
    if (m.article) return 0;
    if (P[m.paragraphIndex] && Number.isInteger(m.start) && (m.quote === undefined || fits(m))) { const r = rects(segOf(m))[0];if (r) return r.y; }
    const el = P[m.paragraphIndex] || P.findLast(Boolean);return el ? el.offsetTop : 0;
  }
  const rng = id => { let s = 7;for (const c of String(id)) s = (s * 31 + c.charCodeAt(0)) % 2147483647;return () => { s = (s * 16807) % 2147483647;return s / 2147483647 - .5; }; };
  const underline = (m, R) => { const r = rng(m.id);return R.map(q => { const y = q.y + q.h * .88;return `M${r1(q.x - 1)} ${r1(y + r() * 2)}C${r1(q.x + q.w * .3)} ${r1(y - 1 + r() * 3)} ${r1(q.x + q.w * .65)} ${r1(y + 1 + r() * 3)} ${r1(q.x + q.w + 2)} ${r1(y + r() * 2)}`; }).join(''); };

  /* ---------- handwriting from the iPad ---------- */
  const INK = {b:'var(--ib)', r:'var(--ir)', k:'var(--ik)'}, shapes = new WeakMap();
  const shape = s => { if (!shapes.has(s)) shapes.set(s, outline(s.p));return shapes.get(s); };
  /* a stroke that arrives while you watch is drawn on, and stays in step when the page is laid out again */
  function strokeSVG(s, d, p, key) {
    const age = s.born ? Date.now() - s.born : Infinity;
    if (reduce || age > s.time) return `<path fill="${INK[s.c] || INK.k}" d="${d}"/>`;
    const wide = Math.max(...p.filter((v, i) => i % 3 === 2)) + 3;
    return `<mask id="${key}" maskUnits="userSpaceOnUse" x="-5000" y="-5000" width="10000" height="100000"><path class="pen" pathLength="1" d="${centreline(p)}" stroke-width="${r1(wide)}" style="animation-duration:${Math.round(s.time)}ms;animation-delay:${Math.round(-age)}ms"/></mask><path fill="${INK[s.c] || INK.k}" mask="url(#${key})" d="${d}"/>`;
  }
  /* where a piece of ink belongs on this page */
  function inkSpot(g) {
    const at = locateInk(g.anchor, paras(), pEl('@')?.textContent || '');let el, p = at.p;
    if (p === null) {   /* beside an image, a table or a rule */
      el = art.children[(art.querySelector(':scope > .notice') ? 2 : 1) + g.anchor.block];
      let up = el;while (up && !up.dataset.p) up = up.previousElementSibling;
      p = up ? up.dataset.p : '@';
    } else el = pEl(p) || P.findLast((e, i) => e && i <= p) || P.find(Boolean);
    if (el?.dataset.p && at.p !== null) p = el.dataset.p;
    let lines = [];
    if (at.a !== null) for (let back = 0; back < 4 && !lines.length; back++) lines = rects({p, a:Math.max(0, at.a - back), b:at.b});
    const k = el && lines.length && /Inter|sans-serif|mono/.test(win.getComputedStyle(el).fontFamily.split(',')[0]) ? .8 : .735;   // how far down its box a font's baseline sits
    lines.forEach(l => { l.base = l.y + l.h * k; });
    return {p, el, lines, a:at.a, b:at.b, chars:at.a === null ? 0 : at.b - at.a};
  }

  /* ink on the words was drawn to the width they had in the letters it was written over */
  const widths = new Map();
  function inkStretch(g, el, a, b) {
    const wrote = g.anchor.face === 'sans' ? 'sans' : 'serif', text = el && a !== null ? el.textContent.slice(a, b) : '';
    if (wrote === face || !text.trim() || el.tagName === 'PRE') return 1;
    const key = [el.tagName, face, fs, text].join('|');
    if (!widths.has(key)) {
      const wide = f => { const box = doc.createElement('article'), line = doc.createElement(el.dataset.p === '@' ? 'h1' : el.tagName);box.dataset.face = f;box.style.cssText = `position:absolute;visibility:hidden;width:max-content;padding:0;--fs:${fs}px`;line.style.cssText = 'display:inline-block;white-space:pre';line.textContent = text;box.append(line);art.parentNode.append(box);const w = line.offsetWidth;box.remove();return w; };
      const was = wide(wrote), is = wide(face);widths.set(key, was && is ? clamp(is / was, .75, 1.35) : 1);
    }
    return widths.get(key);
  }

  function layout(live) {
    if (!openId) return;
    sheet.style.width = (nar ? CW : MX + MW) + 'px';art.style.width = CW + 'px';art.style.setProperty('--fs', fs + 'px');art.dataset.face = face;
    const it = item(openId), M = P.length ? marksOf(openId) : [], N = $('notes'), blocks = [];let U = '', O = '';N.classList.toggle('live', Boolean(live));
    const about = ed?.m.article && ed.m.readingID === openId ? ed.m : host.articleNote(openId) && !waiting(it) ? articleNoteMark(openId, host.articleNote(openId)) : null;
    geo = new Map();
    /* 1. everything that lives in the margin, with its height */
    for (const m of about ? [about, ...M] : M) {
      const editing = ed?.m.id === m.id, lost = !m.article && !fits(m);
      if (!m.note?.trim() && !editing && !lost) continue;
      let el = $('n' + m.id);
      if (!el) { el = doc.createElement('div');el.id = 'n' + m.id;el.className = 'note';el.dataset.note = m.id;el.tabIndex = 0;el.setAttribute('role', 'button');N.append(el); }
      el.classList.toggle('lost', lost);el.style.width = nW() + 'px';
      if (editing) {
        if (!el.querySelector('textarea')) { el.removeAttribute('role');el.tabIndex = -1;el.innerHTML = '<textarea rows="1" aria-label="Note" placeholder="Write a note"></textarea>';const ta = el.firstChild;ta.value = m.note || '';wire(ta); }
        const ta = el.firstChild;ta.style.height = 'auto';ta.style.height = ta.scrollHeight + 'px';
      } else {
        const html = (lost ? `<q>${esc(m.quote)}</q>` : '') + esc(m.note || '');
        if (el.dataset.html !== html || el.querySelector('textarea')) { el.innerHTML = html;el.dataset.html = html;el.setAttribute('role', 'button');el.tabIndex = 0; }
        el.setAttribute('aria-label', `Edit note: ${(m.note || m.quote || '').slice(0, 80)}`);
      }
      const p = m.article ? '@' : P[m.paragraphIndex] ? m.paragraphIndex : P.findLastIndex(Boolean);
      blocks.push({m, el, p, lost, h:el.offsetHeight});
    }
    const words = [];
    if (P.length) for (const g of host.ink(openId).sort((a, b) => a.anchor.block - b.anchor.block || a.anchor.offset - b.anchor.offset)) {
      const spot = inkSpot(g);
      if (g.anchor.place === 'text' && spot.lines.length) { words.push({g, ...spot});continue; }
      const box = inkBox(g.strokes), put = nar ? {scale:Math.min(fs / 20, CW / box.w), x:0} : marginPlace(box, {size:fs, width:MW, near:lefty ? -56 : MX, left:lefty}, g.anchor.leftHand);
      let el = $('i' + g.id);if (!el) { N.insertAdjacentHTML('beforeend', `<svg id="i${esc(g.id)}" class="ink" role="img"></svg>`);el = N.lastElementChild; }
      const drawing = g.strokes.some(s => s.born && Date.now() - s.born < s.time), key = g.at + (drawing ? '+' : '');
      if (el.dataset.at !== key) { el.innerHTML = g.strokes.map((s, i) => strokeSVG(s, shape(s), s.p, `k${esc(g.id)}-${i}`)).join('');el.dataset.at = key; }
      el.setAttribute('aria-label', `Handwriting beside “${(g.anchor.quote || '').slice(0, 60).trim()}”`);
      el.setAttribute('viewBox', [box.x0, box.y0, box.w, box.h].map(r1).join(' '));el.style.width = r1(box.w * put.scale) + 'px';el.style.height = r1(box.h * put.scale) + 'px';
      const line = spot.lines[0];
      blocks.push({m:{id:'ink:' + g.id}, ink:true, el, p:spot.p, h:box.h * put.scale, w:box.w * put.scale, x:put.x,
        top:line ? line.base + (box.y0 - (g.anchor.base ?? 20)) * put.scale : (spot.el?.offsetTop || 0) + box.y0 * put.scale});
    }
    const kept = new Set(blocks.map(b => b.el));[...N.children].forEach(c => { if (!kept.has(c)) c.remove(); });
    /* 2. a narrow window has no margin, so notes open a gap under their paragraph */
    const room = {};if (nar) blocks.forEach(b => { room[b.p] = (room[b.p] || 0) + b.h + 14; });
    art.querySelectorAll('[data-p]').forEach(el => { const v = room[el.dataset.p] ? room[el.dataset.p] + 34 + 'px' : '';if (el.style.marginBottom !== v) el.style.marginBottom = v; });
    /* 3. marks on the words */
    for (const m of M) {
      if (!fits(m)) continue;
      const style = styleOf(m), R = rects(segOf(m)), f = fresh === m.id ? ' fresh' : '', an = f ? ' pathLength="1" stroke-dasharray="1"' : '', w = size(m.paragraphIndex);
      geo.set(m.id, {r:R});
      if (style === 'hl') U += `<g data-mark="${esc(m.id)}" class="${hot === m.id ? 'hot' : ''}">${R.map((q, i) => `<path class="${f}"${an} style="animation-delay:${i * .14}s" d="M${r1(q.x - 3)} ${r1(q.y + q.h * .52 + .8)}L${r1(q.x + q.w + 3)} ${r1(q.y + q.h * .52 - .6)}" stroke="${HLS[hlColour(m)][0]}" stroke-width="${r1(w * 1.28)}"/>`).join('')}</g>`;
      else if (style === 'ul') O += `<path data-mark="${esc(m.id)}" class="s${f}"${an} d="${underline(m, R)}" stroke="var(--ib)" stroke-width="${hot === m.id ? 2.8 : 2.1}"/>`;
    }
    for (const {g, p, el, lines, chars, a, b} of words) {
      const box = inkBox(g.strokes), wide = lines.reduce((sum, l) => sum + l.w, 0);
      const scale = p === '@' ? (chars > 2 ? clamp(wide / box.w, .6, 1.8) : 1) : fs / 20 * ({H2:1.32 / 1.4, H3:1.12 / 1.15}[el.tagName] || 1);
      O += `<g class="ink">${onWords(g.strokes, lines, scale, g.anchor.base ?? 20, p === '@' ? 1 : inkStretch(g, el, a, b)).map(([s, at], i) => strokeSVG(s, outline(at), at, `w${esc(g.id)}-${i}`)).join('')}</g>`;
    }
    $('under').innerHTML = U;$('over').innerHTML = O;
    /* 4. place it; nothing in the margin may sit on top of anything else */
    if (nar) { const y = {};blocks.forEach(b => { const el = pEl(b.p);y[b.p] = y[b.p] ?? (el ? el.offsetTop + el.offsetHeight + 14 : 0);b.x = 0;b.fin = y[b.p];y[b.p] += b.h + 14; }); }
    else {
      blocks.forEach(b => { if (b.ink) return;const r = geo.get(b.m.id)?.r?.[0], el = pEl(b.p);b.x = noteX();b.top = b.m.article ? (art.querySelector('h1')?.offsetTop || 0) + 10 : r ? r.y + r.h * .12 : el ? el.offsetTop + 3 : 0; });
      /* typed notes keep clear of everything; pieces of ink that nearly touch were written that way */
      const done = [];blocks.sort((a, b) => a.top - b.top).forEach(b => {
        b.fin = b.top;const w = b.ink ? b.w : nW();
        for (const o of done) { const ink = b.ink && o.ink;if (b.x < o.x + o.wide && o.x < b.x + w && b.fin < o.end + (ink ? -6 : 14) && b.fin + b.h > o.fin) b.fin = o.end + (ink ? 8 : 14); }
        done.push({x:b.x, wide:w, fin:b.fin, end:b.fin + b.h, ink:b.ink});done.sort((p, q) => p.fin - q.fin);
      });
    }
    for (const b of blocks) {
      const born = !b.el.style.transform;if (born) b.el.style.transition = 'none';   /* a new note starts in place, or the browser scrolls to chase its caret */
      b.el.style.transform = `translate(${b.x}px,${r1(b.fin)}px)`;if (born) { b.el.getBoundingClientRect();b.el.style.transition = ''; }
      geo.set(b.m.id, {...geo.get(b.m.id), y:b.fin, h:b.h});
    }
    link();beam();fresh = null;
  }
  function link() {
    $('lk')?.remove();const m = hot && findMark(hot), g = m && geo.get(m.id);
    if (nar || !g?.r?.length || g.y === undefined) return;
    const r = lefty ? g.r[0] : g.r[g.r.length - 1], y = r.y + r.h * 1.12, x = lefty ? CW - r.x : r.x + r.w, ny = g.y + 12, far = CW - x > 40;
    $('over').insertAdjacentHTML('beforeend', `<path id="lk" class="s" d="${far ? `M${r1(mx(x - 2))} ${r1(y)}L${r1(mx(CW))} ${r1(y)}C${r1(mx(MX - 28))} ${r1(y)} ${mx(MX - 32)} ${r1(ny)} ${mx(MX - 9)} ${r1(ny)}` : `M${r1(mx(x + 5))} ${r1(r.y + r.h * .55)}C${r1(mx(x + (MX - x) * .6))} ${r1(r.y + r.h * .55)} ${mx(MX - 34)} ${r1(ny)} ${mx(MX - 9)} ${r1(ny)}`}" stroke="var(--ib)" stroke-width="1.3" opacity=".55"/>`);
  }
  function setHot(id) { if (hot === id) return;hot = id;layout(); }

  /* ---------- the sentence you are on: click one, or step with the arrow keys ---------- */
  const sentenceCache = new WeakMap();
  function sents() {
    const T = textOf(item(openId));let L = sentenceCache.get(T.paragraphs);
    if (!L) { const code = new Set((T.blocks || []).filter(b => b.kind === 'code' || b.kind === 'heading').map(b => b.index));L = T.paragraphs.flatMap((text, p) => (code.has(p) ? [{a:0, b:text.length}] : sentencesOf(text)).filter(s => s.b > s.a).map(s => ({p, ...s})));sentenceCache.set(T.paragraphs, L); }
    return L;
  }
  function cuSegs() {
    const [a, b] = [cu.i, cu.j].sort((x, y) => x - y), out = [];
    sents().slice(a, b + 1).forEach(s => { const z = out[out.length - 1];if (z && z.p === s.p) z.b = s.b;else out.push({...s}); });return out;
  }
  function beam() {
    const R = cu && openId ? cuSegs().flatMap(s => rects(s).map(r => ({...r, k:size(s.p)}))) : [];
    [...$('beam').children].forEach((d, i) => { const r = R[i];if (!r) { d.style.opacity = 0;return; }
      d.style.transform = `translate(${r1(r.x - 7)}px,${r1(r.y + r.h / 2 - r.k * .79)}px)`;d.style.width = r1(r.w + 14) + 'px';d.style.height = r1(r.k * 1.58) + 'px';d.style.opacity = 1; });
  }
  function cursor(c, keys) { cu = c;if (!on) return;beam();$('keys').classList.toggle('on', Boolean(c && keys));B.classList.toggle('k', Boolean(c && keys)); }
  function step(d, extend) {
    const L = sents();hideMenu();if (!L.length) return;
    if (!cu) { const y = sc.scrollTop + H * .22, p = P.findIndex(el => el && el.offsetTop + el.offsetHeight > y);let i = L.findIndex(s => s.p >= p && (rects(s)[0]?.y ?? -1) >= y);if (i < 0) i = L.length - 1;cu = {i, j:i}; }
    else { const j = clamp(cu.j + d, 0, L.length - 1);cu = extend ? {i:cu.i, j} : {i:j, j}; }
    cursor(cu, true);const s = L[cu.j], r = rects(s);
    const own = marksOf(openId).find(m => m.paragraphIndex === s.p && m.start < s.b && m.end > s.a);
    $('live').textContent = paras()[s.p].slice(s.a, s.b) + (own ? `. ${own.note ? `Your note: ${own.note}` : 'Marked'}` : '');
    if (!r.length) return;const y = r[0].y - sc.scrollTop;if (y < H * .2 || y > H * .6) glide(r[0].y - H * .38);
  }
  /* what the next key acts on: a tapped mark, selected words, or the current sentence */
  function target() {
    if (menu?.id) { const m = findMark(menu.id);return m && {m, segs:[segOf(m)]}; }
    const segs = menu?.segs || (cu && cuSegs());if (!segs) return null;
    /* a mark covering most of the sentence is that sentence's mark; a smaller one inside it is left alone */
    const length = segs.reduce((n, s) => n + s.b - s.a, 0), over = m => segs.reduce((n, s) => n + (s.p === m.paragraphIndex ? Math.max(0, Math.min(s.b, m.end) - Math.max(s.a, m.start)) : 0), 0);
    const L = cu ? marksOf(openId).filter(m => fits(m) && over(m)) : [];
    return {m:L.find(m => over(m) > length * .75), any:L[0], segs};
  }

  /* ---------- marks and notes: every change is saved straight away and can be undone ---------- */
  function remember(changes) { undoS.push({readingID:openId, changes});if (undoS.length > 60) undoS.shift(); }
  function undo() {
    finishEdit();const step = undoS.pop();if (!step || !item(step.readingID)) return;
    for (const [id, before] of step.changes) if (id === ARTICLE_NOTE) host.setArticleNote(step.readingID, before);else if (before) host.putMark({...before});else host.dropMark(id);
    hideMenu();hot = null;changed();
  }
  function changed() { layout();map();side();mid();bars();endCard(); }
  const newMark = (s, fields) => ({id:host.uid(), readingID:openId, paragraphIndex:s.p, start:s.a, end:s.b, quote:paras()[s.p].slice(s.a, s.b), kind:'highlight', note:'', createdAt:new Date().toISOString(), ...fields});
  /* a mark with a note is stored as a note and keeps its colour, so older versions of Kornu still show both */
  function applyNote(text) {
    const {m, before, isNew} = ed;
    if (m.article) { m.note = text;host.setArticleNote(m.readingID, text.trim());return; }
    if (text.trim()) {
      if (m.kind !== 'note') { m.color = m.kind === 'underline' ? 'b' : hlColour(m);m.kind = 'note'; }
      m.note = text;host.putMark(m);
    } else if (isNew) { m.note = '';host.dropMark(m.id); }
    else {
      m.note = '';m.kind = before.kind !== 'note' ? before.kind : markStyle(before) === 'hl' ? 'highlight' : 'underline';
      if (before.color === undefined) delete m.color;else m.color = before.color;
      host.putMark(m);
    }
  }
  function wire(ta) {
    ta.oninput = () => { if (!ed) return;applyNote(ta.value);layout(); };
    ta.onkeydown = e => {
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.stopPropagation();e.preventDefault();revertEdit(); }
      else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault();finishEdit(); }
    };
    ta.onblur = () => finishEdit();
  }
  function edit(m, ch, extra = []) {
    finishEdit();hideMenu();const stored = m.article ? host.articleNote(m.readingID) : host.marksFor(openId).some(x => x.id === m.id);
    ed = {m, extra, isNew:!stored, before:m.article ? m.note : {...m}};hot = m.article ? null : m.id;layout();
    const ta = $('n' + m.id)?.firstChild;if (!ta) return;
    if (ch) { ta.value += (ta.value ? ' ' : '') + ch;applyNote(ta.value);layout(); }
    ta.focus({preventScroll:true});ta.setSelectionRange(1e6, 1e6);
    const g = geo.get(m.id);if (g && tGoal && (g.y + g.h > sc.scrollTop + H - 90 || g.y < sc.scrollTop + 60)) glide(g.y - H * .4);
  }
  function revertEdit() {
    const e = ed;if (!e) return;ed = null;
    if (e.m.article) host.setArticleNote(e.m.readingID, e.isNew ? '' : e.before);
    else if (e.isNew) host.dropMark(e.m.id);else { for (const k of Object.keys(e.m)) delete e.m[k];host.putMark(Object.assign(e.m, e.before)); }
    hot = null;changed();settle();
  }
  function finishEdit() {
    const e = ed;if (!e) return;const text = (e.m.note || '').trim();
    if (e.m.article) { ed = null;host.setArticleNote(e.m.readingID, text);if (text !== (e.isNew ? '' : e.before)) remember([[ARTICLE_NOTE, e.isNew ? '' : e.before]]); }
    else {
      if (text && e.m.note !== text) applyNote(text);
      ed = null;
      const was = e.isNew ? '' : e.before.note || '', steps = [[e.m.id, e.isNew ? null : e.before]];
      /* clearing a note that had no other mark removes it */
      if (!text && !e.isNew && was && wholeParagraphNote(e.before, textOf(item(e.m.readingID)).paragraphs)) host.dropMark(e.m.id);
      if (text) for (const s of e.extra) { const m = newMark(s, {color:e.m.color});host.putMark(m);steps.push([m.id, null]); }
      if (text !== was.trim()) { remember(steps);if (/\?$/.test(text)) host.toast('Added to Questions in your Notebook'); }
    }
    changed();settle();
  }
  /* pick up anything that arrived from another device while you were writing */
  function settle() { if (stale) { stale = false;update(); } }
  let stale = false;

  /* ---------- library and page: one surface, one spring ---------- */
  const rest = y => y < 300 ? 0 : y;   // never leave the title cut in half beside the list
  function view() { const y = sc.scrollTop, u = clamp(t, 0, 1.02);SS = S0 + (1 - S0) * u;const Y = pv + (y - pv) * u, x0 = solo ? OX : lefty && !nar ? 36 - noteX() * S0 : 36, clear = edge && !solo ? Math.max(0, 90 - 104 * S0) * (1 - Math.min(u, 1)) : 0;   // keeps a small title below the buttons
    sheet.style.transform = `translate3d(${x0 + (OX - x0) * u}px,${y - SS * Y + clear}px,0) scale(${SS})`; }
  let glideID = 0;
  function glide(y) {
    pinned = false;y = clamp(y, 0, Math.max(0, sc.scrollHeight - H));win.cancelAnimationFrame(glideID);if (reduce) { sc.scrollTop = y;return; }
    let last = 0;const f = now => { if (!on) return;const dt = last ? Math.min(100, now - last) : 1000 / 60;last = now;const d = y - sc.scrollTop, move = d * (1 - Math.pow(.8, dt / (1000 / 60)));if (Math.abs(d) < 1.5) { sc.scrollTop = y;return; }const s = sc.scrollTop;sc.scrollTop += Math.abs(move) < 1 ? Math.sign(d) : move;if (sc.scrollTop !== s) glideID = raf(f); };glideID = raf(f);
  }
  function applyT() {
    $('world').style.transform = `translate3d(${-LIB * (solo ? Math.min(t, 1) : t)}px,0,0)`;view();const c = clamp(t, 0, 1), e = edge * (1 - c), q = 22 * (1 - c);
    /* the page grows out of the card; with no room for a preview it waits off screen */
    $('page').style.visibility = solo && t <= 0 ? 'hidden' : '';$('page').style.clipPath = edge && !solo && c < 1 ? `inset(${e}px ${(LIB + edge) * (1 - c)}px ${e}px -1px round 0 ${q}px ${q}px 0)` : '';$('barL').style.top = e + 'px';
    $('page').style.setProperty('--t', c);
    const vis = (e, o, p) => { e.style.opacity = o;e.style.visibility = o <= 0 ? 'hidden' : '';e.style.pointerEvents = p ? '' : 'none'; };
    $('barL').style.width = W - LIB - edge + 'px';vis($('barL'), clamp(1 - c * 2.5, 0, 1), !tGoal);vis($('barR'), clamp(c * 2.5 - 1.5, 0, 1), tGoal);vis($('map'), clamp(c * 2 - 1, 0, 1), tGoal);vis($('nb'), clamp(1 - c * 3, 0, 1), !tGoal);
    $('meas').style.visibility = c < 1 || nar ? 'hidden' : '';$('side').style.visibility = $('card').style.visibility = $('mid').style.visibility = c > .995 ? 'hidden' : '';
  }
  let springing = false, tsteps = null;
  function goT(goal) { tGoal = goal;B.classList.toggle('reading', goal === 1);if (reduce) { t = goal;vel = 0;applyT();return; }if (!springing) { springing = true;tsteps = clock();raf(tstep); } }
  function tstep(now) {
    if (!on) { springing = false;return; }
    for (let n = tsteps(now); n > 0; n--) { vel = (vel + (tGoal - t) * .0138) * .8426;t += vel; }
    if (Math.abs(vel) < .0002 && Math.abs(tGoal - t) < .0008) { t = tGoal;vel = 0;springing = false;applyT();return; }
    applyT();raf(tstep);
  }
  function open() {
    const it = item(openId);if (!readable(it) || tGoal === 1) return;
    $('backTo').textContent = title();if (wheeled) sc.scrollTop = pv + H * .1;
    places[openId] = {...places[openId], at:Date.now()};savePlaces();
    goT(1);chrome();endCard();setHash();doc.activeElement?.blur?.();
  }
  function close() {
    if (tGoal === 0) return;finishEdit();hideMenu();cursor(null);clearSel();aa(false);closeMore();peek(false);host.leave();
    pv = rest(sc.scrollTop - H * .12);wheeled = false;pinned = false;goT(0);past();if (!NB()) setSel(openId);side();mid();
    if (!NB() && !list().some(it => it.id === openId)) pick();else bars();setHash();
  }
  function act(a) {
    if (a === 'more') return more();closeMore();
    const it = item(openId);if (!it) return;
    if (a === 'open') open();
    else if (a === 'retry') host.save(it.url, it.id);
    else if (a === 'fresh') { close();host.save(it.url, it.id); }
    else if (a === 'reopen') host.reopen(it.id);
    else if (a === 'export') host.exportNotes(it.id);
    else if (a === 'note') writeAbout();
    else if (preparing(it) || NB() && !tGoal) return;
    else if (a === 'keep') { if (shelf(it) === 'inbox' && !waiting(it)) leave(() => host.lifecycle(it.id, 'keep')); }
    else if (a === 'archive') { if (!it.archivedAt && !it.trashedAt) { if (tGoal) close();leave(() => host.lifecycle(it.id, 'archive')); } }
    else if (a === 'unarchive') host.lifecycle(it.id, 'unarchive');
    else if (a === 'trash') { if (tGoal) close();leave(() => host.lifecycle(it.id, 'trash')); }
    else if (a === 'restore') host.lifecycle(it.id, 'restore');
  }
  function leave(then) { const r = S.section === 'library' || NB() ? null : $('rows').querySelector('.row.on');if (!r || reduce) return then();r.classList.add('gone');win.setTimeout(then, 180); }
  function writeAbout() {
    const it = item(openId);if (!readable(it)) return;if (!tGoal) open();
    glide(0);edit(articleNoteMark(openId, host.articleNote(openId)));
  }

  /* every view has an address, so Back, bookmarks and the clipper's links keep working */
  const hashNow = () => tGoal && openId ? `#/reader/${openId}` : HASH[S.section];
  function setHash(replace) { const h = hashNow();if (win.location.hash !== h) win.history[replace ? 'replaceState' : 'pushState'](null, '', h); }
  const landing = () => ['now', 'inbox'].find(s => list(s).length) || 'library';
  function route() {
    if (!on) return true;
    const hash = win.location.hash, id = /^#\/reader\/([^/?]+)/.exec(hash)?.[1];
    if (id) {
      if (!item(id)) { if (host.loading()) return false;go(landing(), true);return true; }
      if (!(tGoal && openId === id)) jump(id, null, true);return true;
    }
    const s = Object.keys(HASH).find(k => HASH[k] === hash);
    if (tGoal) close();
    if (s) { if (S.section !== s || !routed) go(s, true);return true; }
    if (host.loading()) { S.section = landing();return false; }
    go(landing(), true);return true;
  }

  /* ---------- progress, strip, end ---------- */
  function chrome() {
    if (!on) return;
    const it = item(openId);if (!it || !P.length) { $('left').textContent = '';$('crumb').textContent = '';return; }
    const top = sc.scrollTop, max = sc.scrollHeight - H, f = top < 40 ? 0 : top >= max - 4 ? 1 : fOf(top + H * .4);
    if (tGoal === 1 && t > .9 && !pinned) {
      places[openId] = {at:Date.now(), f:top < 60 ? 0 : fOf(top + H * .36)};savePlaces();
      const read = f > .985 ? 100 : Math.round(f * 100);
      if (read > host.progress(openId)) { if (read === 100) linger = openId;host.setProgress(openId, read);map();endCard(); }
    }
    $('left').textContent = f >= .985 ? 'Finished' : `${Math.max(1, Math.round(minutes(it) * (1 - f)))} min left`;$('crumb').textContent = it.title;$('crumb').style.opacity = top > 170 ? 1 : 0;
    thumbAt();$('map').setAttribute('aria-valuenow', Math.round(f * 100));
  }
  let placeTimer = 0;
  function savePlaces() { win.clearTimeout(placeTimer);const key = placeKey(), value = places;placeTimer = win.setTimeout(() => keep(key, value), 300); }
  const placeKey = () => `kornu.places.v1.${host.profile().id}`;
  function thumbAt() { const th = $('thumb');if (!th) return;const h = $('map').clientHeight, T = sc.scrollHeight || 1;th.style.top = sc.scrollTop / T * h - 3 + 'px';th.style.height = H / T * h + 6 + 'px'; }
  function map() {
    const it = item(openId), T = textOf(it);if (!it || !P.length) { $('map').innerHTML = '';return; }
    const total = sc.scrollHeight || 1, h = $('map').clientHeight, s = lengths(T.paragraphs), read = readOf(it);
    $('map').innerHTML = textChunks(T, 40).map(c => {
      const a = P.slice(c.from, c.to + 1).find(Boolean), z = P.slice(c.from, c.to + 1).findLast(Boolean);if (!a) return '';
      const from = s.at[c.from] / s.total, to = (s.at[c.to] + T.paragraphs[c.to].length) / s.total;
      return `<i style="top:${a.offsetTop / total * h}px;height:${Math.max(3, (z.offsetTop + z.offsetHeight - a.offsetTop) / total * h - 1)}px"><u style="height:${clamp((read - from) / ((to - from) || 1), 0, 1) * 100}%"></u></i>`;
    }).join('') + marksOf(openId).map(m => `<em style="top:${anchorY(m) / total * h + 3}px;background:${tick(m)}"></em>`).join('') + '<div id="thumb"></div>';thumbAt();
  }
  let mapDrag = false;
  function mapTo(e) { pinned = false;const r = $('map').getBoundingClientRect();win.cancelAnimationFrame(glideID);sc.scrollTop = (e.clientY - r.top) / r.height * sc.scrollHeight - H / 2; }
  /* hovering the strip reads you the line at that height, or the mark you left there */
  function mapHover(e) {
    if (mapDrag) return mapTo(e);if (!P.length) return;
    const r = $('map').getBoundingClientRect(), k = sc.scrollHeight / r.height, y = (e.clientY - r.top) * k;let h = '';
    const near = marksOf(openId).map(m => ({m, d:Math.abs(anchorY(m) + 3 * k - y)})).sort((a, b) => a.d - b.d)[0];
    const short = x => x.length > 90 ? x.slice(0, 88).replace(/\s\S*$/, '') + ' …' : x;
    if (near && near.d < 9 * k) h = esc(short(near.m.quote)) + (near.m.note ? `<b>${esc(near.m.note)}</b>` : '');
    else { const p = P.findIndex(el => el && el.offsetTop + el.offsetHeight > y), s = sents().find(s => s.p === p);if (s) h = esc(short(paras()[p].slice(s.a, s.b))); }
    $('tip').innerHTML = h;$('tip').style.top = clamp(e.clientY, 110, H - 80) + 'px';$('tip').classList.toggle('on', Boolean(h));
  }
  const nextUp = () => [...list('now'), ...list('inbox')].find(it => it.id !== openId && readable(it) && readOf(it) < 1);
  function endCard() {
    const it = item(openId), el = $('end');if (!it || !el) return;const n = marksOf(it.id).length;
    el.innerHTML = `<span>${n ? `${n} ${n === 1 ? 'mark' : 'marks'} in this one` : 'No marks this time'}</span><span class="sp"></span>${readOf(it) < 1 ? '<button type="button" class="gb" data-e="finish">Mark as finished</button>' : ''}${it.archivedAt ? '' : '<button type="button" class="gb" data-e="archive">Archive</button>'}${nextUp() ? '<button type="button" class="kb" data-e="next">Next up</button>' : ''}`;
  }
  function endAct(a) {
    if (a === 'archive') act('archive');
    else if (a === 'next') { const next = nextUp();if (next) swap(next.id); }
    else if (a === 'finish') { linger = openId;host.setProgress(openId, 100);map();endCard();$('left').textContent = 'Finished'; }
  }
  const home = it => ({now:readOf(it) < 1 || it.id === linger ? 'now' : 'library', inbox:'inbox', archived:'archive', trash:'trash'}[shelf(it)]);
  function swap(id) { finishEdit();if (NB() || !list().some(it => it.id === id)) S.section = home(item(id));setSel(id);side();mid();show(id);$('backTo').textContent = title();places[id] = {...places[id], at:Date.now()};savePlaces();setHash(); }
  function jump(id, at, replace) {
    const it = item(id);if (!it) return;routed = true;finishEdit();const s = home(it);
    if (!(S.section === 'library' && !it.trashedAt)) S.section = s;
    setSel(id);side();mid();show(id, at);$('backTo').textContent = title();
    if (!readable(it)) { if (tGoal) close();setHash(replace); }
    else if (tGoal) setHash(replace);else { if (replace) win.history.replaceState(null, '', `#/reader/${id}`);open(); }
  }

  /* ---------- peek at the library without leaving the page ---------- */
  let peekTimer = 0, peeking = false;
  function peek(v) {
    win.clearTimeout(peekTimer);peekTimer = 0;if (v === peeking) return;peeking = v;$('peek').classList.toggle('on', v);if (!v) return;
    const s = NB() ? 'now' : S.section, L = list(s);$('peekH').innerHTML = `<h1>${TITLES[s]}</h1><span>${L.length}</span>`;$('peekR').innerHTML = L.map(it => rowH(it, it.id === openId)).join('');
  }
  function peekMove(e) {
    if (!on || !tGoal || e.pointerType === 'touch' || e.buttons || mapDrag) return;const near = e.clientX <= 7 && e.clientY > 60 || e.target.closest?.('#back');
    const later = (v, ms) => { if (!peekTimer) peekTimer = win.setTimeout(() => { peekTimer = 0;peek(v); }, ms); }, stop = () => { win.clearTimeout(peekTimer);peekTimer = 0; };
    if (!peeking) { if (near) later(true, e.clientX <= 7 ? 70 : 380);else stop(); }
    else if (!near && (e.clientX > 400 || e.clientY < 44)) later(false, 160);else stop();
  }

  /* ---------- marking ---------- */
  const clearSel = () => { const s = win.getSelection();if (s?.rangeCount) s.removeAllRanges(); };
  function readSel() {
    const s = win.getSelection();if (!s || s.isCollapsed || !s.rangeCount) return null;
    const r = s.getRangeAt(0), out = [];if (!art.contains(r.commonAncestorContainer)) return null;
    P.forEach((el, p) => {
      if (!r.intersectsNode(el)) return;const T = paras()[p], measure = doc.createRange();
      const at = (node, offset, fallback) => { if (node !== el && !el.contains(node)) return fallback;measure.selectNodeContents(el);measure.setEnd(node, offset);return measure.toString().length; };
      let a = at(r.startContainer, r.startOffset, 0), b = at(r.endContainer, r.endOffset, T.length);
      if (b <= a) return;
      while (a > 0 && /[\p{L}\p{N}’']/u.test(T[a - 1]) && /[\p{L}\p{N}]/u.test(T[a])) a--;while (b < T.length && b > 0 && /[\p{L}\p{N}]/u.test(T[b - 1]) && /[\p{L}\p{N}’']/u.test(T[b])) b++;
      while (a < b && /\s/.test(T[a])) a++;while (b > a && /\s/.test(T[b - 1])) b--;if (b > a) out.push({p, a, b});
    });
    return out.length ? out : null;
  }
  function checkSel() { if (!on || tGoal !== 1 || ed || host.blocked()) return;const segs = readSel();if (segs) { cursor(null);menu = {segs};drawMenu(); } }
  const tools = (m, say) => Object.keys(HLS).map((k, i) => `<button type="button" class="d ${m && styleOf(m) === 'hl' && hlColour(m) === k ? 'on' : ''}" data-m="hl:${k}" aria-label="Highlight ${HLS[k][2]}"><i style="background:${HLS[k][1]}"></i><kbd>${i + 1}</kbd></button>`).join('') + `<button type="button" data-m="ul">Underline <kbd>4</kbd></button><s></s>${touch ? '<button type="button" data-m="note">Note</button>' : `<span class="say">${say}</span>`}`;
  const oneWord = segs => segs.length === 1 ? dictionaryWord(paras()[segs[0].p].slice(segs[0].a, segs[0].b)) : null;
  function drawMenu() {
    const T = target();if (!T) return hideMenu();const m = menu.id && T.m;
    $('popHost').innerHTML = `<div class="pop" id="pop" role="toolbar" aria-label="Mark this">${tools(m, m?.note ? 'Type to add to your note' : 'Type to write a note')}${oneWord(T.segs) ? '<button type="button" data-m="define" aria-haspopup="dialog">Define</button>' : ''}<button type="button" data-m="copy">Copy</button>${m ? '<button type="button" data-m="rm">Remove</button>' : ''}</div>`;placeMenu();
  }
  function hideMenu() { menu = null;if (on) $('popHost').innerHTML = ''; }
  function placeMenu() {
    const p = $('pop');if (!p || !menu) return;const T = target(), R = T ? T.segs.flatMap(rects) : [];if (!R.length) return hideMenu();
    const a = R[0], z = R[R.length - 1], x0 = Math.min(...R.map(r => r.x)), x1 = Math.max(...R.map(r => r.x + r.w)), w = p.offsetWidth, top = a.y - sc.scrollTop - 56, below = touch || top < 62;
    p.style.left = clamp((x0 + x1) / 2 + OX - w / 2, 12, Math.max(12, W - w - 12)) + 'px';p.style.top = clamp(below ? z.y + z.h - sc.scrollTop + 12 : top, 62, H - 60) + 'px';
  }
  function doMark(a) {
    const T = target();if (!T) return;let {m, segs} = T;const [k, c] = a.split(':');if (k === 'rm') m = m || T.any;
    if (k === 'define') { const word = oneWord(segs), range = rangeOf(segs[0]);clearSel();hideMenu();host.define(word, range, P[segs[0].p]);return; }
    if (k === 'copy') { if (menu?.id) host.copyMark(m.id);else host.copyText(segs.map(s => paras()[s.p].slice(s.a, s.b)).join('\n'));clearSel();hideMenu();cursor(null);return; }
    if (k === 'note') { noteOn('');return; }
    if (k === 'rm') { if (!m) return;remember([[m.id, {...m}]]);host.dropMark(m.id);host.toast(m.note ? 'Note removed' : 'Mark removed', undo); }
    else {
      const color = k === 'hl' ? c : 'b', kind = k === 'hl' ? 'highlight' : 'underline';if (k === 'hl') hlc = c;
      if (m) { remember([[m.id, {...m}]]);m.color = color;if (m.kind !== 'note') m.kind = kind;host.putMark(m);fresh = m.id; }
      else { const made = segs.map(s => newMark(s, {kind, color}));remember(made.map(x => [x.id, null]));made.forEach(x => host.putMark(x));fresh = made[0].id; }
    }
    const keys = $('keys').classList.contains('on');clearSel();hideMenu();if (!keys) cursor(null);changed();
  }
  function noteOn(ch) {
    const T = target();if (!T) return;const stay = cu && $('keys').classList.contains('on') ? cu : null;clearSel();
    const [first, ...others] = T.segs;cursor(stay);edit(T.m || newMark(first, {color:hlc}), ch, T.m ? [] : others);
  }
  /* where marks overlap, the smallest one under the pointer wins, so every one of them can be reached */
  const hit = (x, y) => marksOf(openId).filter(m => styleOf(m) !== 'memo' && geo.get(m.id)?.r?.some(r => x > r.x - 4 && x < r.x + r.w + 4 && y > r.y && y < r.y + r.h)).sort((a, b) => (a.end - a.start) - (b.end - b.start))[0];
  const pt = e => { const r = loc({left:e.clientX, top:e.clientY, width:0, height:0});return [r.x, r.y]; };
  let downAt = null, wasEditing = false;
  function pageClick(e) {
    const action = e.target.closest('[data-a]');if (action) { act(action.dataset.a);return; }
    if (e.target.closest('.note')) return;const link = e.target.closest('a[href]');
    if (tGoal === 0) {
      if (link && !link.classList.contains('gb')) e.preventDefault();else if (link) return;
      if (readable(item(openId))) { const p = pt(e);wheeled = false;if (P.length) { pinned = false;sc.scrollTop = Math.max(0, p[1] - H * .42); }view();open(); }return;
    }
    if (link) return;
    const x = e.target.closest('[data-e]');if (x) { endAct(x.dataset.e);return; }
    if (e.target.closest('.end,.notice') || !P.length) return;const s = win.getSelection();if (s && !s.isCollapsed) return;
    if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;if (wasEditing) return;
    const p = pt(e), m = hit(p[0], p[1]);if (m) { cursor(null);menu = {id:m.id};hot = m.id;layout();drawMenu();return; }
    const el = e.target.closest('[data-p]'), L = sents(), at = el && el.dataset.p !== '@' ? Number(el.dataset.p) : -1;
    const i = at < 0 ? -1 : L.findIndex(s => s.p === at && rects(s).some(r => p[0] >= r.x - 2 && p[0] <= r.x + r.w + 4 && p[1] >= r.y - 3 && p[1] <= r.y + r.h + 5));
    if (i >= 0) { if (cu && cu.i === i && cu.j === i) { cursor(null);return; }cursor({i, j:i});menu = {segs:[L[i]]};drawMenu();return; }
    if (cu) { cursor(null);return; }
    /* click the empty margin to write beside that paragraph, or beside the title about the whole reading */
    if (!nar && mx(p[0]) > MX - 10) {
      const first = P.find(Boolean), end = $('end');if (!first || p[1] > end.offsetTop) return;
      if (p[1] < first.offsetTop - 20) { edit(articleNoteMark(openId, host.articleNote(openId)));return; }
      let q = -1;P.forEach((el, n) => { if (el.offsetTop <= p[1] && paras()[n]?.trim()) q = n; });if (q < 0) return;
      const existing = marksOf(openId).find(m => m.paragraphIndex === q && styleOf(m) === 'memo');
      edit(existing || newMark({p:q, a:0, b:paras()[q].length}, {kind:'note'}));
    }
  }

  /* ---------- text size, theme, width ---------- */
  let aaOn = false;const isDark = () => ROOT.dataset.theme === 'dark';
  function aa(v = aaOn) {
    aaOn = v;$('aaB').setAttribute('aria-expanded', aaOn);if (!aaOn) { $('aaH').innerHTML = '';return; }const dk = isDark();
    $('aaH').innerHTML = `<div class="sheetp" id="aa"><div class="rowx"><span style="font-size:16px" aria-hidden="true">A</span><input id="fsz" type="range" min="16" max="28" step=".25" value="${fs}" aria-label="Text size"><span style="font-size:27px" aria-hidden="true">A</span></div><div class="seg"><button type="button" class="${dk ? '' : 'on'}" aria-pressed="${!dk}" data-k="light">Light</button><button type="button" class="${dk ? 'on' : ''}" aria-pressed="${dk}" data-k="dark">Dark</button></div><div class="seg" role="group" aria-label="Letters">${[['serif', 'Serif'], ['sans', 'Sans serif']].map(([k, l]) => `<button type="button" class="${face === k ? 'on' : ''}" aria-pressed="${face === k}" data-face="${k}">${l}</button>`).join('')}</div><div class="seg" role="group" aria-label="Writing hand">${[['left', 'Left-handed'], ['right', 'Right-handed']].map(([k, l]) => `<button type="button" class="${lefty === (k === 'left') ? 'on' : ''}" aria-pressed="${lefty === (k === 'left')}" data-hand="${k}">${l}</button>`).join('')}</div></div>`;
    $('fsz').oninput = e => resize(Number(e.target.value));$('fsz').onchange = () => map();
    $('aa').onclick = e => { const h = e.target.closest('[data-hand]');if (h) { setHand(h.dataset.hand === 'left');aa();$('aa').querySelector(`[data-hand="${h.dataset.hand}"]`).focus({preventScroll:true});return; }const f = e.target.closest('[data-face]');if (f) { setFace(f.dataset.face);aa();$('aa').querySelector(`[data-face="${f.dataset.face}"]`).focus({preventScroll:true});return; }const b = e.target.closest('[data-k]');if (b) { host.setTheme(b.dataset.k);aa(); } };
  }
  /* keep the line under your eyes where it is while the text reflows around it */
  function reflow(change) { const eye = H * .36, at = fOf(sc.scrollTop + eye), top = sc.scrollTop < 60;change();layout(true);if (!top) sc.scrollTop = yOf(at) - eye;thumbAt();if (menu) placeMenu(); }
  function resize(v) { v = clamp(v, 16, 28);if (v !== fs) { reflow(() => { fs = v; });keep('kornu.text-size.v1', fs); } }
  function setFace(f) { if (f === face) return;keep('kornu.face.v1', f);reflow(() => { face = f; });map(); }
  function setHand(left) { if (left === lefty) return;keep('kornu.hand.v1', left ? 'left' : 'right');reflow(() => { lefty = left;fit0(); });applyT(); }
  /* which side the text sits on, and the handle that sets its width */
  function sides() { OX = lefty ? W - EX - CW : EX;$('page').classList.toggle('lefty', lefty);$('page').classList.toggle('nleft', lefty && !nar);$('meas').style.left = (lefty ? OX - 40 : OX + CW + 16) + 'px'; }
  const maxCW = () => Math.min(820, W - EX - 56 - 220 - 28);
  function setCW(v) { v = clamp(v, 440, Math.max(440, maxCW()));if (v === CW) return;reflow(() => { cwUser = CW = v;MX = CW + 56;MW = Math.min(420, W - EX - MX - 28);sides(); });keep('kornu.text-width.v1', cwUser); }
  let widthDrag = null;

  /* ---------- menus: this reading, and your account ---------- */
  let moreOn = null;
  function closeMore() { if (!moreOn || !on) return;moreOn = null;$('moreH').innerHTML = '';doc.querySelectorAll('[data-a="more"],#acct').forEach(b => b.setAttribute('aria-expanded', 'false')); }
  function sheet_(kind, html, button) { const again = moreOn === kind;closeMore();if (again) return;moreOn = kind;button?.setAttribute('aria-expanded', 'true');$('moreH').innerHTML = `<div class="sheetp list" id="${kind}">${html}</div>`; }
  function more() {
    const it = item(openId);if (!it) return;const b = (a, l) => `<button type="button" data-a="${a}">${l}</button>`, ok = readable(it);
    sheet_('moreS', `${/^https?:/i.test(it.url || '') ? `<a href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">Open original</a>` : ''}${ok ? b('note', host.articleNote(it.id) ? 'Edit your note about this reading' : 'Write about the whole reading') + b('export', 'Export highlights and notes') + b('fresh', 'Save a fresh copy') : ''}${it.archivedAt ? b('unarchive', 'Move out of Archive') : tGoal ? b('archive', 'Archive') : ''}${b('trash', 'Move to Trash')}`, $(tGoal ? 'barR' : 'barL').querySelector('[data-a="more"]'));
  }
  function accountMenu() {
    const p = host.profile(), dk = isDark();
    sheet_('acctS', `<div class="me"><b>${esc(p.name)}</b><span data-cloud-status>${esc(host.status())}</span></div><button type="button" data-action="account">Your account</button><button type="button" data-action="theme">${dk ? 'Light appearance' : 'Dark appearance'}</button><button type="button" data-action="shortcuts">Keyboard shortcuts</button><button type="button" data-action="retry-sync">Sync now</button><button type="button" data-action="backup">Export a backup</button><button type="button" data-action="restore-backup">Restore a backup</button><a href="/privacy.html" target="_blank" rel="noopener noreferrer">Privacy</a><button type="button" data-action="sign-out">Sign out</button>`, $('acct'));
  }

  /* ---------- find or save ---------- */
  let cI = 0, cL = [], cmdOn = false, cmdFrom = null, adding = false;   // adding: the same box, asking only for a link
  function openCmd(add) { adding = add === true;const ask = adding ? 'Paste a link to an article' : 'Find a passage, or paste a link';$('cq').placeholder = ask;$('cq').setAttribute('aria-label', ask);$('cmd').classList.toggle('adding', adding);$('cq').inputMode = adding ? 'url' : 'text';$('cmd').setAttribute('aria-label', adding ? 'Add a link' : 'Find or save'); finishEdit();closeMore();aa(false);hideMenu();peek(false);cmdFrom = doc.activeElement;cmdOn = true;$('cmdW').classList.add('on');$('cq').value = '';cI = 0;cmd();$('cq').focus(); }
  function closeCmd() { cmdOn = false;$('cmdW').classList.remove('on');$('cq').blur();if (cmdFrom?.isConnected && cmdFrom !== B) cmdFrom.focus({preventScroll:true});cmdFrom = null; }
  const folded = new WeakMap(), fold = list => { if (!folded.has(list)) folded.set(list, list.map(normalizeSearch));return folded.get(list); };
  function cmd() {
    const raw = $('cq').value.trim(), q = raw.toLowerCase(), terms = searchTerms(raw), has = text => terms.every(term => text.includes(term)), inText = text => has(normalizeSearch(text)), o = [], all = host.readings().filter(it => !it.trashedAt);
    const mk = (s, near) => { let i = q ? s.toLowerCase().indexOf(q) : -1;if (near && i > 110) { const cut = i - 70;s = '… ' + s.slice(cut);i = s.toLowerCase().indexOf(q); }return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + q.length)) + '</mark>' + esc(s.slice(i + q.length)); };
    if (URLRE.test(raw)) o.push({g:'Save', h:'to Inbox', x:'Save ' + esc(raw.replace(/^https?:\/\//, '').slice(0, 60)), run:() => save(raw)});
    if (adding) { cL = o;cI = 0;$('cl').innerHTML = o.length ? `<button type="button" role="option" id="cr0" aria-selected="true" tabindex="-1" class="cr on" data-r="0"><span class="x">${o[0].x}</span><span class="h">to Inbox</span></button>` : `<div class="none" style="padding:18px 16px;max-width:none">${raw ? 'That isn’t a web address yet. It should look like example.com/article.' : 'Kornu saves a copy of the article to your Inbox.'}</div>`;$('cq').setAttribute('aria-activedescendant', o.length ? 'cr0' : '');return; }
    all.filter(it => !q || inText(`${it.title} ${it.source} ${it.byline || ''}`)).sort((a, b) => (places[b.id]?.at || 0) - (places[a.id]?.at || 0) || byDate(a, b)).slice(0, q ? 6 : 5).forEach(it => o.push({g:'Readings', x:mk(it.title), h:it.source, run:() => jump(it.id)}));
    if (tGoal && P.length) readingOutline(textOf(item(openId))).filter(s => !q || inText(s.label)).slice(0, q ? 4 : 12).forEach(s => o.push({g:'In this reading', x:mk(s.label), h:'', run:() => glide(P[s.index].offsetTop - 90)}));
    if (q.length > 2) {
      const ids = new Map(all.map(it => [it.id, it])), marks = host.marks().filter(m => ids.has(m.readingID));
      all.filter(it => host.articleNote(it.id) && inText(host.articleNote(it.id))).slice(0, 2).forEach(it => o.push({g:'Your notes', p:1, x:mk(host.articleNote(it.id), 1), h:it.title, run:() => jump(it.id, {top:true})}));
      marks.filter(m => m.note && inText(m.note)).slice(0, 4).forEach(m => o.push({g:'Your notes', p:1, x:mk(m.note, 1), h:ids.get(m.readingID).title, run:() => jump(m.readingID, m)}));
      const found = [];
      for (const it of all) { const T = textOf(it).paragraphs, F = fold(T);for (let p = 0; p < T.length && found.length < 60; p++) if (has(F[p])) { const S = sentencesOf(T[p]), s = S.find(s => inText(T[p].slice(s.a, s.b))) || S.find(s => normalizeSearch(T[p].slice(s.a, s.b)).includes(terms[0])) || {a:0, b:T[p].length};found.push({it, p, s, own:marks.some(m => m.readingID === it.id && m.paragraphIndex === p && m.start < s.b && m.end > s.a), text:T[p].slice(s.a, s.b)}); } }
      found.sort((a, b) => b.own - a.own).slice(0, 6).forEach(f => o.push({g:'Passages', p:1, x:mk(f.text, 1), h:f.own ? 'You marked this' : f.it.title, run:() => { jump(f.it.id, {paragraphIndex:f.p, start:f.s.a, end:f.s.b});const i = sents().findIndex(s => s.p === f.p && s.b > f.s.a);if (i >= 0) cursor({i, j:i}, true); }}));
      /* words scattered through one reading still find it */
      if (!found.length && terms.length > 1) all.filter(it => !inText(`${it.title} ${it.source} ${it.byline || ''}`) && has([normalizeSearch(`${it.title} ${it.source} ${host.articleNote(it.id)} ${host.marksFor(it.id).map(m => m.note).join(' ')}`), ...fold(textOf(it).paragraphs)].join(' '))).slice(0, 4).forEach(it => o.push({g:'Readings that mention all of these', x:esc(it.title), h:it.source, run:() => jump(it.id)}));
      if (host.indexing()) o.push({g:'Passages', x:'Still opening some saved articles…', h:'', run:() => {}});
    }
    [['inbox', 'G I'], ['now', 'G R'], ['library', 'G L'], ['notebook', 'G N'], ['archive', ''], ['trash', '']].filter(x => q ? TITLES[x[0]].toLowerCase().includes(q) : x[1]).forEach(([s, h]) => o.push({g:'Go to', x:mk(TITLES[s]), h, run:() => { close();go(s); }}));
    [[isDark() ? 'Switch to light' : 'Switch to dark', '', () => host.setTheme(isDark() ? 'light' : 'dark')], [lefty ? 'Switch to right-handed reading' : 'Switch to left-handed reading', '', () => setHand(!lefty)], ['Keyboard shortcuts', '?', () => host.shortcuts()]].filter(x => !q || x[0].toLowerCase().includes(q)).forEach(([x, h, run]) => o.push({g:'Kornu', x:mk(x), h, run}));
    cL = o;cI = clamp(cI, 0, Math.max(0, o.length - 1));let g = '';
    $('cl').innerHTML = o.map((r, i) => (r.g !== g ? `<div class="ch" role="presentation">${g = r.g}</div>` : '') + `<button type="button" role="option" id="cr${i}" aria-selected="${i === cI}" tabindex="-1" class="cr ${i === cI ? 'on' : ''}" data-r="${i}"><span class="x ${r.p ? 'p' : ''}">${r.x}</span><span class="h${/^(G .|.)$/.test(r.h) ? ' key' : ''}">${esc(r.h)}</span></button>`).join('') || '<div class="none" style="padding:18px 16px">No match. Paste a web address to save something new.</div>';
    $('cq').setAttribute('aria-activedescendant', o.length ? `cr${cI}` : '');
    if (cI) $('cl').querySelector('.on')?.scrollIntoView({block:'nearest'});
  }
  function runCmd(i) { const run = cL[i]?.run;if (!run) return;cmdFrom = null;closeCmd();run(); }

  /* paste or drop a link anywhere. While reading it saves quietly and leaves you where you are */
  function save(raw) {
    const url = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw, existing = host.find(url);
    if (existing) { if (existing.trashedAt) { if (tGoal) close();go('trash');setSel(existing.id);mid();pick();host.toast('That one is in your Trash. Restore it to read it.'); }else host.toast('Already in your library', () => jump(existing.id), 'Open');return; }
    host.save(url);
  }
  /* app.js calls this when a save starts, and again when it ends */
  function saving(id) { if (!on) return;if (tGoal) { side();mid();return; }S.section = 'inbox';routed = true;S.sel.inbox = {id, i:0};render();setHash(); }
  function dropped(d) { return [...d.types].some(x => x === 'text/uri-list' || x === 'text/plain'); }

  /* ---------- keys ---------- */
  let goAt = 0;
  function keydown(e) {
    if (!on || e.isComposing || host.blocked(e)) return;
    const T = e.target, field = T.closest?.('input:not([type=range]),textarea'), k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey, stop = () => e.preventDefault();
    if (mod && k === 'k') { stop();cmdOn ? closeCmd() : openCmd();return; }
    if (T.id === 'nq' && k === 'escape') { stop();T.value = '';S.search = '';T.blur();wall();return; }
    if (field || cmdOn) return;
    B.classList.add('hw');   // an on-screen keyboard only types into fields, so this is a real one: show its shortcuts
    if (mod && k === 'z' && !e.shiftKey) { stop();if (!host.toastUndo()) undo();return; }
    if (mod && k === 'c' && cu && win.getSelection().isCollapsed) { doMark('copy');return; }if (mod || e.altKey) return;
    if (k === 'escape') { stop();if (moreOn) closeMore();else if (aaOn) aa(false);else if (peeking) peek(false);else if (menu || cu) { hideMenu();clearSel();cursor(null); }else close();return; }
    const control = T.closest?.('button,a,[role=separator],[role=slider],.note,.card'), press = k === 'enter' || k === ' ';
    if (control && press) { if (control.matches('.note,.card')) { stop();control.click(); }return; }
    if (tGoal === 1) {
      if (k === 'arrowdown' || k === 'arrowup') { stop();clearSel();step(k === 'arrowdown' ? 1 : -1, e.shiftKey);return; }
      if (menu || cu) {                                  // something is picked: digits mark it, letters write about it
        const d = {1:'hl:y', 2:'hl:r', 3:'hl:g', 4:'ul', backspace:'rm', delete:'rm'}[k];if (d) { stop();doMark(d);return; }
        if (k === 'enter') { stop();noteOn('');return; }
        if (e.key.length === 1 && k !== ' ') { stop();noteOn(e.key);return; }
      }
      if (k === '/') { stop();openCmd(); }else if (k === '?') { stop();host.shortcuts(); }else if (k === '=' || k === '+') { resize(fs + 1);map(); }else if (k === '-') { resize(fs - 1);map(); }
      else if (k === '[' || k === ']') { const L = NB() ? [] : list().filter(readable), n = L[L.findIndex(it => it.id === openId) + (k === ']' ? 1 : -1)];if (n) swap(n.id); }
      else if (k === ' ') { stop();glide(sc.scrollTop + (e.shiftKey ? -1 : 1) * H * .76); }
      return;
    }
    if (k === '/') { stop();openCmd();return; }if (k === '?') { stop();host.shortcuts();return; }
    if (Date.now() - goAt < 900) { goAt = 0;const g = {i:'inbox', r:'now', l:'library', n:'notebook'}[k];if (g) { stop();go(g);return; } }
    if (k === 'g') { goAt = Date.now();return; }
    if (k === 'arrowdown' || k === 'j') { stop();move(NB() && !S.nbk ? 0 : selIndex() + 1); }else if (k === 'arrowup' || k === 'k') { stop();move(selIndex() - 1); }
    else if (k === 'enter' || k === 'o' || (k === 'arrowright' && !NB())) { stop();if (!NB()) open();else if (S.nbk) fromWall(); }
    else if (k === 'e') act(S.section === 'archive' ? 'unarchive' : 'archive');else if (k === 'm') act('keep');
  }

  /* ---------- fit ---------- */
  function fit0() {
    W = ROOT.clientWidth;H = ROOT.clientHeight;one = W < 760;const tall = !one && W < 1080 && H > W, fold = W < 1080 && !tall;
    solo = one || tall;edge = fold ? 0 : 12;   // upright tablets: the menu stays, and the list takes the preview's place
    B.classList.toggle('fold', fold);B.classList.toggle('one', one);B.classList.toggle('solo', solo);B.classList.toggle('roomy', !fold);
    const SIDE = fold ? 0 : 232;LIB = solo ? W : fold ? 360 : SIDE + (W > 1500 ? 400 : 372);B.style.setProperty('--mid', one ? W + 'px' : tall ? W - SIDE - edge + 'px' : LIB - SIDE + 'px');
    nar = W < 960;
    if (nar) { CW = Math.min(640, W - (one ? 56 : 120));MX = 0;MW = CW;EX = one ? 34 : (W - CW) / 2 + 10; }
    else { CW = cwUser ? clamp(cwUser, 440, 820) : clamp(W * .43, 480, W > 1700 ? 700 : 640);const g = Math.min(380, W - CW - 56 - 100);EX = Math.max(84, (W - CW - 56 - g) / 2);CW = Math.min(CW, maxCW());MX = CW + 56;MW = Math.min(420, W - EX - MX - 28); }
    const w = W - LIB - edge;S0 = solo ? 1 : nar ? clamp((w - 60) / CW, .4, .92) : clamp((w - 60) / (MX + (lefty ? nW() : 300)), .5, .86);
    $('page').style.left = LIB + 'px';$('page').style.width = W + 'px';sides();
  }
  function fit() { if (!on) return;const f = openId && P.length ? fOf(sc.scrollTop + H * .36) : null, top = sc.scrollTop < 60;fit0();if (openId) { layout(true);if (pinned) position();else if (f !== null && !top) sc.scrollTop = yOf(f) - H * .36;map(); }applyT();place(true);if (menu) placeMenu(); }

  /* ---------- listeners ---------- */
  function bind() {
    doc.querySelectorAll('.mod').forEach(e => { e.textContent = MOD + 'K'; });
    $('nav').onclick = e => { const b = e.target.closest('[data-s]');if (b) go(b.dataset.s); };
    $('acct').onclick = accountMenu;$('openCmd').onclick = () => openCmd();$('addB').onclick = () => openCmd(true);$('back').onclick = close;$('aaB').onclick = () => aa(!aaOn);
    $('barL').onclick = $('barR').onclick = $('moreH').onclick = e => { const b = e.target.closest('[data-a]');if (b) act(b.dataset.a);else if (e.target.closest('#moreH a,#moreH button')) closeMore(); };
    $('rows').onclick = e => {
      const r = e.target.closest('.row');if (!r) return;const q = e.target.closest('[data-q]'), id = r.dataset.open, L = list(), i = L.findIndex(it => it.id === id), was = i === selIndex(L);
      if (!was) move(i);if (q) act(q.dataset.q);else if (was || solo) open();
    };
    $('rows').ondblclick = e => { if (e.target.closest('.row') && !e.target.closest('[data-q]')) open(); };
    $('peekR').onclick = e => { const r = e.target.closest('.row');if (!r) return;const it = item(r.dataset.open);peek(false);if (readable(it) && it.id !== openId) swap(it.id); };
    $('nbH').onclick = e => { const b = e.target.closest('[data-f]');if (b) { S.filter = b.dataset.f;delete S.sel.notebook;S.nbk = false;wall();$('nbH').querySelector(`[data-f="${S.filter}"]`).focus({preventScroll:true}); } };
    $('nbX').onclick = () => host.exportMarks(entries());
    $('nq').oninput = e => { S.search = e.target.value;S.nbk = false;wall(); };
    $('wall').onclick = e => { const c = e.target.closest('[data-jump]');if (c) fromWall(c.dataset.jump); };
    $('notes').onclick = e => { if (tGoal !== 1) return;const n = e.target.closest('.note');if (!n) return;e.stopPropagation();const id = n.dataset.note;if (ed?.m.id === id) return;if (id.startsWith(ARTICLE_NOTE)) edit(articleNoteMark(openId, host.articleNote(openId)));else { const m = findMark(id);if (m) edit(m); } };
    $('notes').onpointerover = e => { const n = e.target.closest('.note');if (n && !ed && !n.dataset.note.startsWith(ARTICLE_NOTE)) setHot(n.dataset.note); };
    const M = $('map');
    M.onpointerdown = e => { e.preventDefault();mapDrag = true;M.setPointerCapture?.(e.pointerId);M.classList.add('drag');$('tip').classList.remove('on');mapTo(e); };
    M.onpointermove = mapHover;M.onpointerleave = () => $('tip').classList.remove('on');M.onpointerup = M.onpointercancel = () => { mapDrag = false;M.classList.remove('drag'); };
    M.onkeydown = e => { const d = {ArrowDown:120, ArrowUp:-120, PageDown:500, PageUp:-500}[e.key];if (d) { e.preventDefault();e.stopPropagation();pinned = false;sc.scrollTop += d; } };
    const G = $('meas');
    G.onpointerdown = e => { e.preventDefault();widthDrag = lefty ? e.clientX + CW : e.clientX - CW;G.setPointerCapture?.(e.pointerId);G.classList.add('drag'); };G.onpointermove = e => { if (widthDrag !== null) setCW(lefty ? widthDrag - e.clientX : e.clientX - widthDrag); };
    G.onpointerup = G.onpointercancel = () => { if (widthDrag === null) return;widthDrag = null;G.classList.remove('drag');map(); };
    G.ondblclick = () => { cwUser = 0;keep('kornu.text-width.v1', 0);reflow(fit0);map();view(); };
    G.onkeydown = e => { const d = {ArrowLeft:-20, ArrowRight:20}[e.key];if (d) { e.preventDefault();e.stopPropagation();setCW(CW + (lefty ? -d : d));map(); } };
    $('keys').innerHTML = tools(null, 'Type to write a note');
    for (const h of ['popHost', 'keys']) { $(h).onmousedown = e => e.preventDefault();$(h).onclick = e => { const b = e.target.closest('[data-m]');if (b) doMark(b.dataset.m); }; }
    sc.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || tGoal !== 1 || e.buttons || ed) return;const p = pt(e), m = hit(p[0], p[1]);sc.style.cursor = m ? 'pointer' : '';if (!e.target.closest('.note')) setHot(m ? m.id : menu?.id || null); });
    sc.addEventListener('mousedown', e => { pinned = false;downAt = [e.clientX, e.clientY];wasEditing = Boolean(ed);if (menu) hideMenu(); });
    sc.addEventListener('touchmove', () => { pinned = false; }, {passive:true});
    sc.addEventListener('click', pageClick);
    sc.addEventListener('scroll', () => { if (!on) return;host.closeDefinition();chrome();if (t !== 1) view();if (menu) placeMenu(); }, {passive:true});
    $('page').addEventListener('wheel', e => {
      win.cancelAnimationFrame(glideID);pinned = false;
      if (tGoal === 0 && openId) { e.preventDefault();pv = clamp(pv + e.deltaY / S0, 0, Math.max(0, sc.scrollHeight - H / S0 * .8));wheeled = true;view(); }
    }, {passive:false});
    $('cmdW').onclick = e => { if (e.target === $('cmdW')) closeCmd(); };
    $('cq').oninput = () => { cI = 0;cmd(); };
    $('cq').onkeydown = e => {
      if (e.isComposing) return;const d = {ArrowDown:1, ArrowUp:-1}[e.key];
      if (d) { e.preventDefault();cI = clamp(cI + d, 0, cL.length - 1);cmd(); }else if (e.key === 'Enter') { e.preventDefault();e.stopPropagation();runCmd(cI); }else if (e.key === 'Escape') { e.preventDefault();e.stopPropagation();closeCmd(); }else if (e.key === 'Tab') e.preventDefault();
    };
    $('cl').onmousemove = e => { const r = e.target.closest('[data-r]');if (r && Number(r.dataset.r) !== cI) { cI = Number(r.dataset.r);$('cl').querySelectorAll('.cr').forEach((x, i) => x.classList.toggle('on', i === cI)); } };
    $('cl').onclick = e => { const r = e.target.closest('[data-r]');if (r) runCmd(Number(r.dataset.r)); };
    /* images and fonts change the page's height after it opens */
    observer?.disconnect();if (typeof win.ResizeObserver === 'function') { let last = 0;observer = new win.ResizeObserver(() => { const h = art.offsetHeight;if (!on || !openId || Math.abs(h - last) < 2) return;last = h;layout(true);if (pinned) { position();view(); }map();chrome(); });observer.observe(art); }
  }
  let observer = null, selTimer = 0;
  doc.addEventListener('keydown', keydown);
  doc.addEventListener('pointermove', peekMove);
  doc.addEventListener('pointerdown', e => {
    if (!on) return;const was = touch;touch = e.pointerType === 'touch';if (was !== touch) $('keys').innerHTML = tools(null, 'Type to write a note');
    if (moreOn && !e.target.closest('#moreH,#acct,[data-a="more"]')) closeMore();if (aaOn && !e.target.closest('#aa,#aaB')) aa(false);if (peeking && !e.target.closest('#peek')) peek(false);
  }, true);
  doc.addEventListener('mouseup', () => win.setTimeout(checkSel, 0));
  doc.addEventListener('selectionchange', () => { if (!on || !touch) return;win.clearTimeout(selTimer);selTimer = win.setTimeout(checkSel, 320); });
  win.addEventListener('resize', fit);
  win.addEventListener('paste', e => {
    if (!on || host.blocked() || e.target.closest?.('input,textarea')) return;const s = (e.clipboardData?.getData('text') || '').trim();
    if (URLRE.test(s)) { e.preventDefault();save(s); }else if (s) host.toast('That isn’t a web address');
  });
  win.addEventListener('dragover', e => { if (on && dropped(e.dataTransfer)) { e.preventDefault();$('drop').classList.add('on'); } });
  win.addEventListener('dragleave', e => { if (on && !e.relatedTarget) $('drop').classList.remove('on'); });
  win.addEventListener('drop', e => { if (!on) return;e.preventDefault();$('drop').classList.remove('on');const s = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text') || '').split('\n')[0].trim();if (URLRE.test(s)) save(s); });

  /* ---------- what app.js uses ---------- */
  function mount(root) {
    if (on) unmount();
    root.innerHTML = SHELL;sc = $('sc');sheet = $('sheet');art = $('art');on = true;routed = false;stale = false;
    S = {section:'now', sel:{}, filter:'all', search:'', nbk:false};places = stored(placeKey(), {});
    openId = linger = ed = menu = cu = hot = aim = moreOn = null;artKey = '';P = [];undoS = [];t = tGoal = vel = pv = 0;cmdOn = aaOn = peeking = springing = false;cy.on = false;
    B.classList.remove('reading', 'k');bind();fit0();applyT();
    doc.fonts?.ready?.then(() => { widths.clear();if (on && openId) { layout();map();place(true); } });
  }
  function unmount() { if (!on) return;on = false;ed = null;observer?.disconnect();win.clearTimeout(peekTimer);B.classList.remove('reading', 'k', 'fold', 'one', 'solo', 'roomy'); }
  /* redraw after the library changed underneath, without moving you or interrupting a note */
  function update() {
    if (!on) return;
    if (!routed) { side();const done = route();routed = done;if (!done && !openId) mid();return; }
    if (ed) { stale = true;side();return; }
    if (openId && !item(openId)) { if (tGoal) goT(0);openId = null; }
    side();mid();if (tGoal) paint(false);else { const L = list(), id = NB() ? openId : L[selIndex(L)]?.id || null;if (id !== openId) show(id);else if (id) paint(false);else show(null); }
    if (cmdOn) cmd();
  }
  return {
    mount, unmount, update, route, saving,
    openReading: id => { if (on) jump(id); },
    editing: () => ed ? ed.m.readingID : null,
    reading: () => tGoal ? openId : null,
    finishEdit, undo,
    /* handwriting arrived. A note being typed is not interrupted */
    inked(ids) { if (!on || !routed) return;if (ed) { if (ids.has(openId)) layout();stale = true; } else update(); },
    /* a sync conflict moved your version of the open reading to a new id */
    relocate(from, to) { if (!on || openId !== from) return;ed = null;undoS = [];const at = sc.scrollTop;openId = to;S.sel[S.section] = {id:to, i:0};if (places[from]) places[to] = {...places[from]};host.ensure(to);artKey = '';pinned = false;paint(false);sc.scrollTop = at;setHash(true); },
    imagesReady(id) { if (!on || openId !== id) return;art.querySelectorAll('figure[data-asset]').forEach(f => { const url = host.assetURL(f.dataset.asset), gap = f.querySelector('.nopic');if (!gap) return;if (url) { const img = doc.createElement('img');img.src = url;img.alt = f.querySelector('figcaption')?.textContent || '';gap.replaceWith(img); }else gap.textContent = 'This image could not be saved.'; }); }
  };
}
