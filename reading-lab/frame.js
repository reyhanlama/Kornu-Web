import {escapeReadingHTML as escapeHTML} from '/public/reading-components.js';
import {icon} from './icons.js';
import {loadPassages, savePassages} from './passages.js';
import {deskHeader,deskToolbar,deskNotes,deskArticleHeader,deskOutline,readingSections} from './desk.js';

const paragraphs = [
  'There is a kind of attention that asks nothing of us except that we stay a little longer. We look again at the room, the street, the familiar face, and something ordinary begins to acquire its own shape.',
  'A notebook can hold these moments before they disappear. Not because each one is important, but because writing it down gives us permission to notice what we might otherwise pass by.',
  'At first, the record is modest: a line of light across the table, a sentence overheard on the train, a question that arrives while walking home. Over time, the fragments begin to speak to one another.',
  'The page makes a little room between an experience and the next thing we need to do. In that room, thought has time to arrive.'
];
const root = document.querySelector('#preview-root');
const menu = document.querySelector('#selection-menu');
const writer = document.querySelector('#margin-writer');
const field = writer.querySelector('textarea');
const saveState = writer.querySelector('output');
const status = document.querySelector('#lab-status');
const settings = document.querySelector('#reader-settings');
const contents = document.querySelector('#reading-contents');
contents.querySelector('nav').innerHTML = deskOutline();
const requestedDesign = new URLSearchParams(location.search).get('design');
const softDesk = requestedDesign === 'softdesk';
const desk = requestedDesign === 'desk' || softDesk;
document.body.dataset.design = desk ? 'workspace' : new URLSearchParams(location.search).get('design') || 'workspace';
if (desk) document.body.dataset.study = 'desk';
if (softDesk) document.body.dataset.tone = 'soft';
const themeKey = 'kornu.reading-lab.softdesk.theme.v1';
let theme = 'dark';
if (softDesk) {
  const requestedTheme = new URLSearchParams(location.search).get('theme');
  try { theme = localStorage.getItem(themeKey) === 'light' ? 'light' : 'dark'; } catch { /* Dark is also the default without storage. */ }
  if (['light','dark'].includes(requestedTheme)) theme = requestedTheme;
  document.body.dataset.theme = theme;
  document.documentElement.dataset.theme = theme;
}
const workspace = document.body.dataset.design === 'workspace';
const narrow = matchMedia('(max-width:820px)');

let marks = [], pairs = [], serial = 0;
let view = 'reader', rail = false, query = '', linkStart = null;
let editor = null, originalMark = null, selected = null, resumePassage = null;
let expandedNote = null, removed = null, returnLocation = null, statusTimer;
let savedLocally = true;
let noteFilter = 'all', textSize = 'standard', readingFocus = false;
let notesScrollTop = 0;
let activeMarkId = null, menuOrigin = null;
let previousReadingPosition = null;
const viewPositions = {reader:null,collection:null};
const backdrop = document.createElement('div');
backdrop.id = 'desk-backdrop';
backdrop.hidden = true;
backdrop.setAttribute('aria-hidden','true');
document.body.append(backdrop);
const findMark = id => marks.find(mark => mark.id === id);
const fragments = id => root.querySelectorAll('[data-ids~="' + id + '"]');

function seed() {
  serial = 0;
  function mark(paragraphIndex, quote, kind, note = '') {
    const start = paragraphs[paragraphIndex].indexOf(quote);
    return {id:'m' + ++serial, paragraphIndex, start, end:start + quote.length, quote, kind, note};
  }
  marks = [
    mark(0, 'stay a little longer', 'note', 'Try this on tomorrow’s walk: stay for another minute.'),
    mark(0, 'look again', 'note', 'Looking twice changes what I notice.'),
    mark(1, 'writing it down gives us permission to notice', 'highlight')
  ];
  pairs = [];
  expandedNote = resumePassage = selected = removed = returnLocation = linkStart = null;
  query = '';
}

function persist() {
  try {
    savePassages(localStorage, {marks, pairs, serial});
    savedLocally = true;
  } catch {
    savedLocally = false;
  }
  syncCounts();
  return savedLocally;
}

function action(label, attributes = '') {
  return `<button type="button" ${attributes}>${label}</button>`;
}

function selectionActions() {
  if (softDesk) return action(icon('message-square-text') + 'Add note', 'data-mark-kind="note"') +
    action(icon('highlighter') + 'Highlight', 'data-mark-kind="highlight"') +
    action(icon('underline') + 'Underline', 'data-mark-kind="underline"');
  return action(icon('highlighter') + 'Highlight', 'data-mark-kind="highlight"') +
    action(icon('underline') + 'Underline', 'data-mark-kind="underline"') +
    action(icon('message-square-text') + 'Add note', 'data-mark-kind="note"');
}

function workspaceHeader(notebook) {
  if (desk) return deskHeader({notebook,rail:rail && !readingFocus,marks,theme:softDesk ? theme : null});
  return `<aside class="workspace-sidebar">
    <img class="workspace-logo" src="/public/wordmark.svg" alt="Kornu">
    <nav aria-label="Workspace">
      <button data-view="reader" aria-pressed="${!notebook}">${icon('book-open')}<span>Reading</span></button>
      <button data-view="collection" aria-pressed="${notebook}">${icon('notebook-pen')}<span>Notebook</span></button>
      <button data-search-notes>${icon('search')}<span>Find a note</span></button>
    </nav>
    <div class="current-reading"><p>Current reading</p>
      <button data-view="reader">${icon('book-open')}<span>The Practice of Noticing</span></button>
    </div>
  </aside>
  <header class="workspace-topbar">
    <div class="workspace-breadcrumb">${icon(notebook ? 'notebook-pen' : 'book-open')}
      <span>${notebook ? 'Notebook' : 'Reading'}</span>${icon('chevron-right')}
      <span>The Practice of Noticing</span></div>
    <div class="workspace-top-actions">
      ${action(icon(notebook ? 'book-open' : 'notebook-pen'), `class="mobile-view" data-view="${notebook ? 'reader' : 'collection'}" aria-label="${notebook ? 'Open reading' : 'Open notebook'}"`)}
      ${!notebook ? action(icon('panel-right') + '<span>Notes</span>', `data-rail aria-expanded="${rail}"`) : ''}
    </div>
  </header>`;
}

function workspaceNotes() {
  if (desk) return deskNotes({marks,rail,filter:noteFilter,refined:softDesk});
  return `<aside class="workspace-context" aria-label="Notes and marks" ${rail ? '' : 'hidden'}>
    <header><div><strong>Notes &amp; marks</strong><span class="context-count">${marks.length}</span></div>
      ${action(icon('panel-right-close'), 'data-rail aria-label="Close notes pane" title="Close notes pane"')}</header>
    <div class="context-list">${marks.map(mark => `
      <button class="context-note" ${mark.kind === 'note' ? 'data-edit-note' : 'data-jump'}="${mark.id}">
        <span class="context-kind">${icon(mark.kind === 'note' ? 'message-square-text' : mark.kind === 'underline' ? 'underline' : 'highlighter')}${mark.kind === 'note' ? 'Note' : 'Highlight'}</span>
        <blockquote>${escapeHTML(mark.quote)}</blockquote>
        ${mark.note ? `<p>${escapeHTML(mark.note)}</p>` : ''}
        <span class="context-note-action">${mark.kind === 'note' ? 'Edit note' : 'Go to passage'}${icon('arrow-up-right')}</span>
      </button>`).join('') || '<p class="empty-context">Select a passage to add your first note.</p>'}</div></aside>`;
}

function updateWorkspaceNotes() {
  if (!workspace || view !== 'reader') return;
  const position = captureReadingPosition();
  rememberNotesScroll();
  // The editor belongs to the pane while writing, but survives pane refreshes.
  if (softDesk) moveWriter(document.body);
  root.querySelector('.workspace-context')?.remove();
  root.insertAdjacentHTML('beforeend', workspaceNotes());
  root.querySelector('.workspace-topbar [data-rail]')?.setAttribute('aria-expanded', String(rail && !(desk && readingFocus)));
  if (desk) root.dataset.notesOpen = String(rail);
  restoreNotesScroll();
  restoreReadingPosition(position);
  placeWriter();
  syncReaderState();
}

function paragraphHTML(text, paragraphIndex) {
  const local = marks.filter(mark => mark.paragraphIndex === paragraphIndex && mark.id !== editor?.id);
  if (editor?.paragraphIndex === paragraphIndex) local.push(editor);
  const resume = resumePassage?.paragraphIndex === paragraphIndex ? resumePassage : null;
  const boundaries = [...new Set([0, text.length, ...(resume ? [resume.start, resume.end] : []),
    ...local.flatMap(mark => [mark.start, mark.end])])].sort((a, b) => a - b);
  const content = boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1];
    const active = local.filter(mark => mark.start <= start && mark.end >= end);
    const words = escapeHTML(text.slice(start, end));
    if (!active.length) {
      return resume && start >= resume.start && end <= resume.end
        ? `<span data-resume-point tabindex="-1">${words}</span>` : words;
    }
    const note = active.find(mark => mark.kind === 'note');
    const classes = active.map(mark => mark.kind === 'note' ? 'noted' : 'mark-' + mark.kind);
    if (active.some(mark => mark.id === editor?.id)) classes.push('writing-anchor');
    const label = note ? 'Open note on ' + note.quote : 'Edit mark on ' + active[0].quote;
    return `<span tabindex="0" role="button" class="ink ${classes.join(' ')}"
      data-ids="${active.map(mark => mark.id).join(' ')}" aria-label="${escapeHTML(label)}"
      aria-expanded="${active.some(mark => mark.id === expandedNote || mark.id === editor?.id)}">${words}</span>`;
  }).join('');
  const open = local.find(mark => mark.id === expandedNote);
  const thought = open && !workspace ? `<aside class="inline-thought" aria-label="Passage note">
    <div class="thought-head"><span>Your note</span>${action(icon('x'), 'data-close-note aria-label="Close note"')}</div>
    <p>${escapeHTML(open.note)}</p>${action(icon('message-square-text') + 'Edit note', `data-edit-note="${open.id}"`)}</aside>` : '';
  return `<div class="paragraph-wrap" data-paragraph="${paragraphIndex}">
    <p class="article-paragraph">${content}</p>${thought}${desk ? `<button type="button" class="desk-paragraph-note" data-note-paragraph="${paragraphIndex}" aria-label="Add note on paragraph ${paragraphIndex + 1}" title="Add a note on this paragraph">${icon('message-square-text')}</button>` : ''}</div>`;
}

function updateParagraph(paragraphIndex) {
  root.querySelector(`[data-paragraph="${paragraphIndex}"]`)?.replaceWith(
    document.createRange().createContextualFragment(paragraphHTML(paragraphs[paragraphIndex], paragraphIndex)));
}

function entryHTML(mark) {
  const peers = pairs.filter(pair => pair.includes(mark.id))
    .map(pair => findMark(pair.find(id => id !== mark.id))).filter(Boolean);
  const label = linkStart === mark.id ? 'Selected' : linkStart ? 'Connect here' : 'Connect passages';
  return `<section class="entry" data-entry="${mark.id}">
    <small>${escapeHTML(mark.kind === 'note' ? 'Passage note' : mark.kind)}</small>
    <blockquote>${escapeHTML(mark.quote)}</blockquote>${mark.note ? `<p>${escapeHTML(mark.note)}</p>` : ''}
    ${peers.map(peer => action(icon('link-2') + escapeHTML(peer.quote), `class="peer" data-jump="${peer.id}"`)).join('')}
    <footer>${action('Read in context' + icon('arrow-up-right'), `data-jump="${mark.id}"`)}
    ${action(icon('link-2') + label, `data-link="${mark.id}" ${linkStart === mark.id ? 'disabled' : ''}`)}</footer></section>`;
}

function entriesHTML() {
  return marks.filter(mark => (mark.quote + ' ' + mark.note).toLowerCase().includes(query.toLowerCase()))
    .map(entryHTML).join('') || '<p>No matching passages.</p>';
}

function render() {
  const position = root.dataset.view === view ? captureReadingPosition() : null;
  rememberNotesScroll();
  if (softDesk) moveWriter(document.body);
  dismissMenu();
  const notebook = view === 'collection';
  root.dataset.view = view;
  if (desk) {
    root.dataset.notesOpen = String(rail);
    document.body.dataset.readingFocus = String(readingFocus);
    document.body.dataset.textSize = textSize;
  }
  const header = workspace ? workspaceHeader(notebook) : `<header class="lab-topbar"><span class="publication"><span class="old-publication">Field notes</span><span class="new-publication"><img src="/public/wordmark.svg" alt="Kornu"><span>Reading room</span></span></span>
    <nav aria-label="Reading views">
    <button data-view="reader" aria-pressed="${!notebook}">Reading</button>
    <button data-view="collection" aria-pressed="${notebook}">Notebook</button></nav></header>`;
  if (notebook) {
    root.innerHTML = header + `<main class="marks-screen"${softDesk ? ' tabindex="0" aria-label="Passage notebook"' : ''}><h1>Passage notebook</h1>
      <p>The Practice of Noticing</p><label class="search-field">
      <input id="find" type="search" placeholder="Find a passage or thought" aria-label="Find a passage or thought" value="${escapeHTML(query)}"></label>
      ${linkStart ? `<div class="link-prompt">Choose a second passage to connect. ${action('Cancel', 'data-cancel')}</div>` : ''}
      <div id="entries">${entriesHTML()}</div></main>`;
    restoreReadingPosition(position);
    syncReaderState();
    return;
  }
  root.innerHTML = header + (desk ? deskToolbar({refined:softDesk}) : '') + `<main class="sheet"${softDesk ? ' tabindex="0" aria-label="Article reading area"' : ''}>` + (desk ? deskArticleHeader({returnLocation,refined:softDesk}) : `<header class="article-head">
    <div class="article-meta">Kornu journal <i></i> 2 min read</div><h1>The Practice of Noticing</h1>
    <p class="article-deck">A small field guide to paying attention</p>
    <div class="reader-actions">${returnLocation ? action(icon('arrow-left') + 'Back to results', 'data-back') :
      '<span class="reader-tip">Select a passage to highlight or add a note</span>'}
    <button data-rail aria-expanded="${rail}">${icon("panel-right")}<span>All marks (${marks.length})</span></button></div></header>`) + `
    <div class="margin-heading" aria-hidden="true">In the margins</div><article class="article-body">${paragraphs.map((text, index) => (softDesk ? `<h2 class="article-section-heading" id="reading-section-${index}" data-reading-section="${index}" tabindex="-1">${escapeHTML(readingSections[index])}</h2>` : '') + paragraphHTML(text, index) +
      (index === 1 ? '<figure><img src="/public/editorial.png" alt="A vase by a window overlooking the water"></figure>' : '')).join('')}</article></main>
    ${workspace ? workspaceNotes() : rail ? `<aside class="lab-rail" aria-label="All marks"><header><strong>This reading</strong>
      ${action(icon('x'), 'data-rail aria-label="Close marks"')}</header>${marks.map(mark =>
        `<button class="aside-mark" data-jump="${mark.id}"><span class="aside-mark-type">${escapeHTML(mark.kind)}</span>
        <span>“${escapeHTML(mark.quote)}”</span>${mark.note ? `<em>${escapeHTML(mark.note)}</em>` : ''}</button>`).join('')}</aside>` : ''}`;
  if (desk) {
    root.querySelector('#desk-type-size').value = textSize;
    root.querySelector('[data-reading-focus]').setAttribute('aria-pressed', String(readingFocus));
  }
  restoreNotesScroll();
  restoreReadingPosition(position);
  syncReaderState();
}

function syncCounts() {
  if (!softDesk) return;
  for (const element of root.querySelectorAll('.desk-total,.context-count')) element.textContent = marks.length;
  const notes = marks.filter(mark => mark.kind === 'note').length;
  for (const button of root.querySelectorAll('[data-note-filter]')) {
    button.querySelector('span').textContent = button.dataset.noteFilter === 'all' ? marks.length : button.dataset.noteFilter === 'notes' ? notes : marks.length - notes;
  }
  const hint = root.querySelector('.desk-notes-footer p');
  if (hint) hint.textContent = savedLocally ? 'Notes save automatically in this browser.' : 'Notes are kept for this visit only.';
}

function moveWriter(host) {
  if (!host || writer.parentElement === host) return;
  const focused = writer.contains(document.activeElement) ? document.activeElement : null;
  host.append(writer);
  focused?.focus({preventScroll:true});
}

function syncReaderState() {
  if (!softDesk) return;
  syncCounts();
  const active = activeMarkId && (findMark(activeMarkId) || editor?.id === activeMarkId);
  for (const element of root.querySelectorAll('[data-ids]')) element.classList.toggle('is-current',Boolean(active && element.dataset.ids.split(' ').includes(activeMarkId)));
  for (const element of root.querySelectorAll('[data-note-id]')) {
    if (active && element.dataset.noteId === activeMarkId) element.setAttribute('aria-current','true');
    else element.removeAttribute('aria-current');
  }
  const pane = root.querySelector('.workspace-context');
  const mobileWriter = narrow.matches && Boolean(editor);
  const mobileNotes = narrow.matches && rail && !readingFocus && view === 'reader' && !editor;
  const modal = mobileWriter || mobileNotes;
  backdrop.hidden = !modal;
  for (const element of root.children) element.inert = modal && !(mobileNotes && element === pane);
  if (pane) {
    if (mobileNotes) { pane.setAttribute('role','dialog');pane.setAttribute('aria-modal','true'); }
    else { pane.removeAttribute('role');pane.removeAttribute('aria-modal'); }
  }
  writer.setAttribute('role',mobileWriter ? 'dialog' : 'region');
  if (mobileWriter) writer.setAttribute('aria-modal','true');
  else writer.removeAttribute('aria-modal');
  const modalContainer = mobileWriter ? writer : mobileNotes ? pane : null;
  if (modalContainer && !modalContainer.hidden && !modalContainer.contains(document.activeElement)) {
    (mobileWriter ? field : pane.querySelector('[aria-label="Close notes pane"]'))?.focus({preventScroll:true});
  }
  updateOutline();
  syncReadingReturn();
}

function syncReadingReturn() {
  const button = root.querySelector('[data-return-reading]');
  if (button) button.hidden = !previousReadingPosition;
  root.dataset.hasReadingReturn = String(Boolean(previousReadingPosition));
}

function rememberReadingReturn() {
  if (!softDesk || view !== 'reader') return;
  previousReadingPosition = captureReadingPosition();
  syncReadingReturn();
}

function updateOutline() {
  if (!softDesk || view !== 'reader') return;
  const scroller = readingScroller();
  const edge = scroller.getBoundingClientRect().top + 64;
  const sections = [...root.querySelectorAll('[data-reading-section]')];
  const atEnd = scroller.scrollHeight > scroller.clientHeight && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
  const current = atEnd ? sections.at(-1) : sections.filter(element => element.getBoundingClientRect().top <= edge).at(-1) || sections[0];
  for (const button of document.querySelectorAll('[data-section]')) {
    if (button.dataset.section === current?.dataset.readingSection) button.setAttribute('aria-current','location');
    else button.removeAttribute('aria-current');
  }
}

function switchView(next, search = false) {
  if (softDesk) viewPositions[view] = captureReadingPosition();
  readingFocus = false;
  view = next;
  rail = desk && view === 'reader' && !narrow.matches;
  render();
  if (softDesk) restoreReadingPosition(viewPositions[view] || {scrollTop:0});
  else scrollReadingTo(0);
  (search ? root.querySelector('#find') : softDesk ? readingScroller() : root.querySelector(`[data-view="${view}"]`))?.focus({preventScroll:true});
  updateOutline();
}

function dismissMenu() {
  menu.hidden = true;
  selected = null;
}

function placeMenu(rect, html, mode = 'actions') {
  menuOrigin = document.activeElement;
  menu.dataset.mode = mode;
  menu.setAttribute('aria-label',mode === 'choose' ? 'Choose a saved passage' : 'Passage actions');
  menu.innerHTML = html;
  menu.hidden = false;
  const {width, height} = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(innerWidth - width - 8, rect.left + (rect.width - width) / 2)) + 'px';
  const top = rect.top > height + 12 ? rect.top - height - 8 : rect.bottom + 8;
  menu.style.top = Math.max(8,Math.min(innerHeight - height - 8,top)) + 'px';
}

function inspectSelection(showMenu = true) {
  const selection = getSelection();
  if (!selection.rangeCount || selection.isCollapsed || view !== 'reader') return false;
  const range = selection.getRangeAt(0);
  const paragraph = range.startContainer.parentElement?.closest('.article-paragraph');
  if (!paragraph || !paragraph.contains(range.endContainer) || !selection.toString().trim()) {
    dismissMenu();
    return false;
  }
  const before = range.cloneRange();
  before.selectNodeContents(paragraph);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  selected = {paragraphIndex:Number(paragraph.parentElement.dataset.paragraph), start,
    end:start + range.toString().length, quote:range.toString()};
  if (showMenu) {
    const rects = range.getClientRects();
    placeMenu(rects[rects.length - 1] || range.getBoundingClientRect(), selectionActions());
  }
  return true;
}

function restoreSelection(passage) {
  const paragraph = root.querySelector(`[data-paragraph="${passage.paragraphIndex}"] .article-paragraph`);
  const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let offset = 0, startFound = false, node;
  while ((node = walker.nextNode())) {
    if (!startFound && offset + node.length > passage.start) {
      range.setStart(node, passage.start - offset);
      startFound = true;
    }
    if (offset + node.length >= passage.end) {
      range.setEnd(node, passage.end - offset);
      break;
    }
    offset += node.length;
  }
  getSelection().removeAllRanges();
  getSelection().addRange(range);
}

function readingScroller() {
  return softDesk ? root.querySelector('main') : window;
}

function readingScrollTop() {
  return softDesk ? readingScroller()?.scrollTop || 0 : scrollY;
}

function scrollReadingTo(top) {
  readingScroller()?.scrollTo({top, behavior:'instant'});
}

// Keep a character on the same line of sight when the page reflows. A raw
// scrollTop cannot preserve a passage after its column width or type size changes.
function captureReadingPosition() {
  if (!softDesk) return null;
  const scroller = readingScroller();
  if (!scroller) return null;
  const scrollTop = scroller.scrollTop;
  if (!scrollTop || !scroller.matches('.sheet')) return {scrollTop};
  const edge = scroller.getBoundingClientRect().top + 16;
  const block = [...scroller.querySelectorAll('.article-head,.article-paragraph,.article-body figure')]
    .find(element => element.getBoundingClientRect().bottom > edge);
  if (!block) return {scrollTop};
  const selector = block.matches('.article-paragraph')
    ? `[data-paragraph="${block.parentElement.dataset.paragraph}"] .article-paragraph`
    : block.matches('figure') ? '.article-body figure' : '.article-head';
  let offset = 0;
  if (block.matches('.article-paragraph')) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.length) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (range.getBoundingClientRect().bottom <= edge) { offset += node.length;continue; }
      let low = 0, high = node.length - 1;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        range.setStart(node,middle);range.setEnd(node,middle + 1);
        if (range.getBoundingClientRect().bottom > edge) high = middle;
        else low = middle + 1;
      }
      range.setStart(node,low);range.setEnd(node,low + 1);
      return {selector,offset:offset + low,top:range.getBoundingClientRect().top,scrollTop};
    }
  }
  return {selector,top:block.getBoundingClientRect().top,scrollTop};
}

function restoreReadingPosition(position) {
  if (!position) return;
  const block = position.selector && root.querySelector(position.selector);
  if (!block) return scrollReadingTo(position.scrollTop);
  let top = block.getBoundingClientRect().top;
  if (Number.isInteger(position.offset)) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let offset = position.offset, node;
    while ((node = walker.nextNode())) {
      if (offset >= node.length) { offset -= node.length;continue; }
      const range = document.createRange();
      range.setStart(node,offset);range.setEnd(node,offset + 1);
      top = range.getBoundingClientRect().top;
      break;
    }
  }
  readingScroller()?.scrollBy({top:top - position.top,behavior:'instant'});
}

function rememberNotesScroll() {
  const list = root.querySelector('.context-list');
  if (softDesk && list?.clientHeight && !editor) notesScrollTop = list.scrollTop;
}

function restoreNotesScroll() {
  const list = root.querySelector('.context-list');
  if (softDesk && list) list.scrollTop = notesScrollTop;
}

function keepLineAt(anchor, top) {
  if (anchor && Number.isFinite(top)) readingScroller()?.scrollBy({top:anchor.getClientRects()[0].top - top,behavior:'instant'});
}

function placeWriter() {
  if (!editor) return;
  if (softDesk) {
    const pane = root.querySelector('.workspace-context');
    if (pane) {
      pane.dataset.editing = String(!narrow.matches);
      for (const element of pane.querySelectorAll('.desk-note-filters,.context-list,.desk-notes-footer')) element.inert = !narrow.matches;
    }
    const host = narrow.matches ? document.body : pane;
    moveWriter(host);
    writer.style.left = writer.style.width = writer.style.top = '';
    if (!narrow.matches) return;
  }
  if (narrow.matches) {
    const viewport = frameElement ? parent.visualViewport : window.visualViewport;
    const frameBottom = frameElement?.getBoundingClientRect().bottom ?? innerHeight;
    const visibleBottom = viewport ? viewport.offsetTop + viewport.height : frameBottom;
    writer.style.setProperty('--keyboard', Math.max(0, frameBottom - visibleBottom) + 'px');
    return;
  }
  if (workspace) {
    const pane = root.querySelector('.workspace-context').getBoundingClientRect();
    if (desk) {
      writer.style.left = (pane.left + 22) + 'px';
      writer.style.width = (pane.width - 44) + 'px';
      writer.style.top = (pane.top + 106) + 'px';
      return;
    }
    writer.style.left = (pane.left + 20) + 'px';
    writer.style.width = (pane.width - 40) + 'px';
    writer.style.top = (pane.top + 70) + 'px';
    return;
  }
  const anchor = fragments(editor.id)[0];
  if (!anchor) return;
  const paragraph = anchor.closest('.article-paragraph').getBoundingClientRect();
  const wrap = anchor.closest('.paragraph-wrap').getBoundingClientRect();
  const left = paragraph.right + Math.min(32, (wrap.right - paragraph.right) / 5);
  writer.style.left = left + 'px';
  writer.style.width = Math.max(0, wrap.right - left) + 'px';
  const writerOffset = parseFloat(getComputedStyle(writer).paddingTop) || 0;
  writer.style.top = scrollY + Math.max(12, Math.min(anchor.getClientRects()[0].top - writerOffset,
    innerHeight - writer.offsetHeight - 12)) + 'px';
}

function openEditor(passage) {
  if (!passage) return;
  if (editor) closeEditor();
  const position = captureReadingPosition();
  rememberNotesScroll();
  if (desk && readingFocus) {
    readingFocus = false;
    document.body.dataset.readingFocus = 'false';
    root.querySelector('[data-reading-focus]')?.setAttribute('aria-pressed','false');
  }
  const existing = findMark(passage.id) || marks.find(mark => mark.paragraphIndex === passage.paragraphIndex &&
    mark.start === passage.start && mark.end === passage.end);
  const selection = getSelection();
  const top = (!selection.isCollapsed && selection.rangeCount
    ? selection.getRangeAt(0).getClientRects()[0] : fragments(existing?.id)[0]?.getClientRects()[0])?.top;
  originalMark = existing ? {...existing} : null;
  editor = {...(existing || passage), id:existing?.id || 'm' + ++serial, kind:'note'};
  if (softDesk) activeMarkId = editor.id;
  resumePassage = null;
  const previousNote = findMark(expandedNote);
  expandedNote = null;
  if (previousNote && previousNote.paragraphIndex !== editor.paragraphIndex) updateParagraph(previousNote.paragraphIndex);
  dismissMenu();
  selection.removeAllRanges();
  updateParagraph(editor.paragraphIndex);
  keepLineAt(fragments(editor.id)[0], top);
  writer.querySelector('blockquote').textContent = editor.quote;
  field.value = editor.note || '';
  saveState.textContent = existing ? (savedLocally ? 'Saved in this browser' : 'Kept for this visit only') : softDesk ? 'Start typing to save this note' : '';
  writer.querySelector('[data-remove-current]').hidden = !existing;
  if (workspace) rail = !narrow.matches;
  document.body.dataset.writing = 'true';
  updateWorkspaceNotes();
  restoreReadingPosition(position);
  writer.hidden = false;
  resizeField();
  field.focus({preventScroll:true});
  field.setSelectionRange(field.value.length, field.value.length);
  syncReaderState();
}

function resizeField() {
  field.style.height = 'auto';
  field.style.height = field.scrollHeight + 'px';
  placeWriter();
}

function saveThought() {
  if (!editor) return;
  const index = marks.findIndex(mark => mark.id === editor.id);
  const body = field.value;
  editor.note = body;
  if (body.trim() || originalMark?.kind === 'note') {
    const mark = {...editor};
    if (index < 0) marks.push(mark);
    else marks[index] = mark;
  } else if (index >= 0) {
    if (originalMark) marks[index] = {...originalMark};
    else marks.splice(index, 1);
  }
  saveState.textContent = persist() ? 'Saved in this browser' : 'Kept for this visit only';
  writer.querySelector('[data-remove-current]').hidden = !findMark(editor.id);
  resizeField();
}

function closeEditor(resume = false) {
  if (!editor) return;
  const passage = editor;
  const top = fragments(passage.id)[0]?.getClientRects()[0]?.top;
  resumePassage = resume && !findMark(passage.id) ? passage : null;
  editor = originalMark = null;
  writer.hidden = true;
  document.body.dataset.writing = 'false';
  updateWorkspaceNotes();
  updateParagraph(passage.paragraphIndex);
  const anchor = fragments(passage.id)[0] || root.querySelector('[data-resume-point]');
  keepLineAt(anchor, top);
  if (resume) anchor?.focus({preventScroll:true});
  syncReaderState();
  const count = root.querySelector('.reader-actions [data-rail]');
  if (count) count.innerHTML = icon('panel-right') + '<span>All marks (' + marks.length + ')</span>';
}

function toggleThought(id, focus = true) {
  const mark = findMark(id);
  if (!mark) return;
  expandedNote = expandedNote === id ? null : id;
  updateParagraph(mark.paragraphIndex);
  if (focus) fragments(id)[0]?.focus({preventScroll:true});
}

function announce(message, undo = false) {
  clearTimeout(statusTimer);
  status.textContent = message;
  if (undo) status.insertAdjacentHTML('beforeend', action('Undo', 'data-undo'));
  statusTimer = setTimeout(() => status.replaceChildren(), undo ? 9000 : 3000);
}

function reveal(id) {
  const anchor = fragments(id)[0];
  anchor?.focus({preventScroll:true});
  anchor?.scrollIntoView({block:'center', behavior:'instant'});
}

function showMark(id) {
  const mark = findMark(id);
  if (!mark) return;
  if (softDesk) { activeMarkId = id;syncReaderState(); }
  if (mark.kind === 'note') return openEditor(mark);
  selected = mark;
  const next = mark.kind === 'highlight' ? 'underline' : 'highlight';
  placeMenu(fragments(id)[0].getBoundingClientRect(),
    action(icon(next === 'highlight' ? 'highlighter' : 'underline') + (next === 'highlight' ? 'Highlight' : 'Underline'), `data-mark-kind="${next}"`) +
    action(icon('message-square-text') + 'Add note', 'data-mark-kind="note"') + action(icon('trash-2') + 'Remove', `data-remove="${id}"`));
}

function applyMark(kind) {
  if (!selected) return;
  const existing = findMark(selected.id) || marks.find(mark => mark.paragraphIndex === selected.paragraphIndex &&
    mark.start === selected.start && mark.end === selected.end);
  const passage = existing || selected;
  if (kind === 'note' || passage.kind === 'note') return openEditor(passage);
  const mark = {...passage, id:passage.id || 'm' + ++serial, kind, note:''};
  if (existing) Object.assign(existing, mark);
  else marks.push(mark);
  const saved = persist();
  getSelection().removeAllRanges();
  if (softDesk) activeMarkId = mark.id;
  render();
  reveal(mark.id);
  if (!saved) announce('Kept for this visit only. Browser storage is unavailable.');
}

function jumpToMark(id, origin) {
  rememberReadingReturn();
  if (softDesk) activeMarkId = id;
  if (view === 'collection') {
    if (softDesk) viewPositions.collection = captureReadingPosition();
    returnLocation = {entry:origin.closest('[data-entry]').dataset.entry, id, scrollY:readingScrollTop()};
  }
  expandedNote = null;
  view = 'reader';
  rail = desk && !narrow.matches;
  render();
  reveal(id);
}

function removeMark(id) {
  const mark = findMark(id);
  if (!mark) return;
  closeEditor();
  removed = {mark, index:marks.indexOf(mark), links:pairs.filter(pair => pair.includes(id))};
  marks = marks.filter(mark => mark.id !== id);
  pairs = pairs.filter(pair => !pair.includes(id));
  if (linkStart === id) linkStart = null;
  if (expandedNote === id) expandedNote = null;
  const saved = persist();
  render();
  announce(saved ? 'Mark removed.' : 'Removed for this visit. Browser storage is unavailable.', true);
  root.querySelector(`[data-paragraph="${mark.paragraphIndex}"] .article-paragraph`)?.setAttribute('tabindex', '-1');
  root.querySelector(`[data-paragraph="${mark.paragraphIndex}"] .article-paragraph`)?.focus({preventScroll:true});
}

function undoRemoval() {
  if (!removed) return;
  const id = removed.mark.id;
  marks.splice(removed.index, 0, removed.mark);
  pairs.push(...removed.links);
  removed = null;
  const saved = persist();
  render();
  announce(saved ? 'Mark restored.' : 'Restored for this visit only.');
  if (view === 'reader') fragments(id)[0]?.focus({preventScroll:true});
}

function connectPassage(id) {
  if (!linkStart) {
    linkStart = id;
  } else if (linkStart !== id) {
    if (!pairs.some(pair => pair.includes(linkStart) && pair.includes(id))) pairs.push([linkStart, id]);
    linkStart = null;
    announce(persist() ? 'Passages connected.' : 'Connected for this visit only.');
  }
  render();
  root.querySelector(`[data-entry="${id}"] [data-link]`)?.focus({preventScroll:true});
}

function handleClick(event) {
  if (writer.contains(event.target)) return;
  const target = event.target.closest('button,[data-ids]');
  const triggerRect = target && ([...target.getClientRects()].find(rect => event.clientY >= rect.top && event.clientY <= rect.bottom) || target.getBoundingClientRect());
  // Resolve the action before updating an editor's paragraph can detach its trigger.
  const data = target?.dataset;
  if (softDesk && data && 'openContents' in data) {
    dismissMenu();
    updateOutline();
    contents.showModal();
    target.setAttribute('aria-expanded','true');
    return;
  }
  if (softDesk && data && 'returnReading' in data) {
    if (editor) closeEditor();
    const anchor = previousReadingPosition?.selector && root.querySelector(previousReadingPosition.selector);
    restoreReadingPosition(previousReadingPosition);
    previousReadingPosition = null;
    syncReadingReturn();
    if (anchor) { anchor.tabIndex = -1;anchor.focus({preventScroll:true}); }
    else readingScroller()?.focus({preventScroll:true});
    updateOutline();
    return;
  }
  if (softDesk && data && 'openSettings' in data) {
    dismissMenu();
    settings.querySelector('[data-toggle-theme]').setAttribute('aria-checked',String(theme === 'dark'));
    settings.showModal();
    target.setAttribute('aria-expanded','true');
    return;
  }
  if (softDesk && data && 'toggleTheme' in data) {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.body.dataset.theme = theme;
    document.documentElement.dataset.theme = theme;
    target.setAttribute('aria-checked',String(theme === 'dark'));
    const url = new URL(location);
    url.searchParams.set('theme',theme);
    history.replaceState(null,'',url);
    try { localStorage.setItem(themeKey,theme); } catch { /* Keep this visit's selection. */ }
    return;
  }
  if (settings.contains(event.target)) return;
  if (contents.contains(event.target) && !data?.section) return;
  if (editor) {
    const passage = inspectSelection(false) ? {...selected} : null;
    closeEditor(!target && !passage);
    if (passage) {
      restoreSelection(passage);
      inspectSelection();
      return;
    }
    if (!target) return;
  }
  if (!target) {
    if (getSelection().isCollapsed) dismissMenu();
    return;
  }
  if (desk && 'noteParagraph' in data) {
    const paragraphIndex = Number(data.noteParagraph);
    const quote = paragraphs[paragraphIndex];
    if (quote) openEditor({paragraphIndex,start:0,end:quote.length,quote});
    return;
  }
  if (desk && 'section' in data) {
    if (softDesk) {
      rememberReadingReturn();
      if (contents.open) contents.close();
      const heading = root.querySelector(`[data-reading-section="${Number(data.section)}"]`);
      if (heading) {
        const scroller = readingScroller();
        scroller.scrollBy({top:heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24,behavior:'instant'});
        heading.focus({preventScroll:true});
        updateOutline();
      }
      return;
    }
    const paragraph = root.querySelector(`[data-paragraph="${Number(data.section)}"] .article-paragraph`);
    if (paragraph) { paragraph.tabIndex = -1;paragraph.focus({preventScroll:true});paragraph.scrollIntoView({block:'center',behavior:'instant'}); }
    return;
  }
  if (desk && 'choosePassage' in data) {
    if (softDesk && inspectSelection(false)) return openEditor(selected);
    const edge = softDesk ? readingScroller().getBoundingClientRect().top + 16 : 100;
    const paragraph = [...root.querySelectorAll('.article-paragraph')].find(element => element.getBoundingClientRect().bottom > edge);
    if (softDesk) {
      const paragraphIndex = Number(paragraph?.parentElement.dataset.paragraph || 0);
      const quote = paragraphs[paragraphIndex];
      return openEditor({paragraphIndex,start:0,end:quote.length,quote});
    }
    if (paragraph) { paragraph.tabIndex = -1;paragraph.focus({preventScroll:true});paragraph.scrollIntoView({block:'center',behavior:'instant'}); }
    announce('Select words to add a note, or use the note button beside a paragraph.');
    return;
  }
  if (desk && data.noteFilter) {
    noteFilter = data.noteFilter;
    updateWorkspaceNotes();
    root.querySelector(`[data-note-filter="${noteFilter}"]`)?.focus({preventScroll:true});
    return;
  }
  if (desk && 'readingFocus' in data) {
    const position = captureReadingPosition();
    readingFocus = !readingFocus;
    document.body.dataset.readingFocus = String(readingFocus);
    target.setAttribute('aria-pressed',String(readingFocus));
    root.querySelector('.workspace-topbar [data-rail]')?.setAttribute('aria-expanded',String(rail && !readingFocus));
    restoreReadingPosition(position);
    syncReaderState();
    return;
  }
  if (data.markKind) return applyMark(data.markKind);
  if (data.ids && getSelection().isCollapsed) {
    const ids = data.ids.split(' ').filter(id => findMark(id));
    if (!ids.length) return;
    if (ids.length === 1) return showMark(ids[0]);
    placeMenu(triggerRect, ids.map(id => action(softDesk ? `<span class="choice-kind">${escapeHTML(findMark(id).kind)}</span><span class="choice-quote">${escapeHTML(findMark(id).quote)}</span>` : escapeHTML(findMark(id).kind + ' · ' + findMark(id).quote), `data-pick="${id}"`)).join(''),'choose');
  } else if (data.pick) showMark(data.pick);
  else if (data.editNote) {
    const anchor = fragments(data.editNote)[0];
    const rect = anchor?.getBoundingClientRect();
    const bounds = softDesk ? readingScroller().getBoundingClientRect() : {top:56,bottom:innerHeight};
    if (workspace && rect && (rect.top < bounds.top + 12 || rect.bottom > bounds.bottom - 12)) { rememberReadingReturn();reveal(data.editNote); }
    openEditor(findMark(data.editNote));
  }
  else if ('closeNote' in data) toggleThought(expandedNote);
  else if (data.jump) jumpToMark(data.jump, target);
  else if (data.remove) removeMark(data.remove);
  else if ('undo' in data) undoRemoval();
  else if ('searchNotes' in data) {
    switchView('collection',true);
  }
  else if ('rail' in data) {
    const position = captureReadingPosition();
    const wasFocused = desk && readingFocus;
    if (desk && readingFocus) {
      readingFocus = false;
      document.body.dataset.readingFocus = 'false';
    }
    rail = wasFocused || !rail;
    render();
    restoreReadingPosition(position);
    root.querySelector(rail ? (workspace ? '[aria-label="Close notes pane"]' : '[aria-label="Close marks"]') : '[data-rail]')?.focus({preventScroll:true});
  } else if ('back' in data && returnLocation) {
    const location = returnLocation;
    returnLocation = null;
    view = 'collection';
    render();
    scrollReadingTo(location.scrollY);
    root.querySelector(`[data-entry="${location.entry}"] [data-jump="${location.id}"]`)?.focus({preventScroll:true});
  } else if (data.view) {
    switchView(data.view);
  } else if (data.link) connectPassage(data.link);
  else if ('cancel' in data) {
    linkStart = null;
    render();
  }
}

function handleKeydown(event) {
  if (event.isComposing) return;
  if (settings.open || contents.open) return;
  if (softDesk && narrow.matches && !backdrop.hidden && event.key === 'Tab') {
    const container = editor ? writer : root.querySelector('.workspace-context');
    const controls = [...container.querySelectorAll('button,input,textarea,select,[tabindex]')]
      .filter(element => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length && !element.closest('[inert]'));
    const first = controls[0], last = controls.at(-1);
    if (!container.contains(document.activeElement) || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus({preventScroll:true});
    }
    return;
  }
  if (editor && (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey)))) {
    event.preventDefault();
    closeEditor(true);
    return;
  }
  if (event.target.closest('input,textarea,[contenteditable="true"]')) return;
  if (!editor && event.key.toLowerCase() === 'n' && !event.ctrlKey && !event.metaKey && !event.altKey && inspectSelection(false)) {
    event.preventDefault();
    openEditor(selected);
    return;
  }
  if (event.key === 'Escape') {
    const menuWasOpen = !menu.hidden;
    const menuPassage = selected;
    dismissMenu();
    if (menuWasOpen && menuOrigin?.isConnected && menuOrigin !== document.body) menuOrigin.focus({preventScroll:true});
    else if (menuWasOpen && menuPassage) {
      const paragraph = root.querySelector(`[data-paragraph="${menuPassage.paragraphIndex}"] .article-paragraph`);
      if (paragraph) { paragraph.tabIndex = -1;paragraph.focus({preventScroll:true}); }
    }
    if (menuWasOpen) { event.preventDefault();return; }
    if (expandedNote) toggleThought(expandedNote);
    else if (rail) {
      rail = false;
      render();
      root.querySelector('[data-rail]')?.focus({preventScroll:true});
    }
  }
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-ids]')) {
    event.preventDefault();
    event.target.click();
  }
  if (event.key === 'Tab' && !menu.hidden && !menu.contains(document.activeElement)) {
    event.preventDefault();
    menu.querySelector('button')?.focus();
  }
}

function scenario(name, initial = false) {
  closeEditor();
  expandedNote = null;
  view = name === 'collection' ? 'collection' : 'reader';
  rail = name === 'rail' || (workspace && !narrow.matches);
  returnLocation = null;
  render();
  const mark = marks.find(mark => mark.kind === (name === 'note' ? 'note' : 'highlight'));
  if (name === 'note' && mark && !workspace) toggleThought(mark.id, !initial);
  if (!initial && (name === 'note' || name === 'highlight') && mark) reveal(mark.id);
  else scrollReadingTo(0);
}

field.addEventListener('input', saveThought);
writer.querySelector('[data-resume]').innerHTML = icon('check') + '<span>Done</span>';
writer.querySelector('[data-remove-current]').innerHTML = icon('trash-2') + '<span>Delete</span>';
writer.querySelector('[data-resume]').onclick = () => closeEditor(true);
writer.querySelector('[data-remove-current]').onclick = () => removeMark(editor.id);
document.addEventListener('click', handleClick);
document.addEventListener('keydown', handleKeydown);
settings.addEventListener('close', () => {
  root.querySelector('[data-open-settings]')?.setAttribute('aria-expanded','false');
});
contents.addEventListener('close', () => {
  root.querySelector('[data-open-contents]')?.setAttribute('aria-expanded','false');
});
settings.addEventListener('click', event => {
  if (event.target !== settings) return;
  const rect = settings.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) settings.close();
});
document.addEventListener('input', event => {
  if (event.target.id !== 'find') return;
  query = event.target.value;
  root.querySelector('#entries').innerHTML = entriesHTML();
});
document.addEventListener('change', event => {
  if (!desk || event.target.id !== 'desk-type-size') return;
  const position = captureReadingPosition();
  textSize = event.target.value;
  document.body.dataset.textSize = textSize;
  restoreReadingPosition(position);
  placeWriter();
});
menu.addEventListener('pointerdown', event => {
  // Retain the native text selection until a toolbar action consumes it.
  if (event.target.closest('button')) event.preventDefault();
});
document.addEventListener('pointerup', event => {
  if (!menu.contains(event.target) && !writer.contains(event.target)) setTimeout(() => { if (!editor) inspectSelection(); }, 0);
});
document.addEventListener('keyup', event => {
  if (event.shiftKey || event.key === 'Shift') inspectSelection();
});
document.addEventListener('scroll', dismissMenu, {passive:true,capture:true});
root.addEventListener('scroll', event => {
  if (event.target.matches('.sheet')) updateOutline();
}, {passive:true,capture:true});
backdrop.addEventListener('click', () => {
  if (editor) closeEditor(true);
  else if (rail) {
    rail = false;
    render();
    root.querySelector('.workspace-topbar [data-rail]')?.focus({preventScroll:true});
  }
});
window.addEventListener('resize', () => {
  dismissMenu();
  placeWriter();
  syncReaderState();
});
narrow.addEventListener('change', () => {
  if (!softDesk || !editor) return;
  rail = !narrow.matches;
  updateWorkspaceNotes();
});
const keyboardViewport = frameElement ? parent.visualViewport : window.visualViewport;
keyboardViewport?.addEventListener('resize', placeWriter);
keyboardViewport?.addEventListener('scroll', placeWriter);
new ResizeObserver(placeWriter).observe(writer);
window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== parent || event.data?.type !== 'kornu-reading-lab') return;
  if (event.data.reset) {
    closeEditor();
    seed();
    persist();
    status.replaceChildren();
  }
  if (event.data.scenario) scenario(event.data.scenario, event.data.initial);
});

seed();
try {
  const saved = loadPassages(localStorage, paragraphs);
  if (saved) ({marks, pairs, serial} = saved);
} catch { savedLocally = false; }
scenario('note', true);
