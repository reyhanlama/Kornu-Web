// Kornu command bar: one keyboard surface for readings, passages, notes and actions.
// The app supplies the candidates; this module owns matching, the sliding cursor and the preview.

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Returns {score, html} or null. Contiguous matches beat scattered ones; earlier beats later.
export function matchText(query, text) {
  const q = query.trim().toLowerCase(), t = String(text ?? '');
  if (!q) return {score:1, html:esc(t)};
  const lower = t.toLowerCase(), at = lower.indexOf(q);
  if (at >= 0) {
    const wordStart = at === 0 || /\W/.test(lower[at - 1]);
    return {score:200 - Math.min(at, 150) + (wordStart ? 60 : 0), html:esc(t.slice(0, at)) + '<mark>' + esc(t.slice(at, at + q.length)) + '</mark>' + esc(t.slice(at + q.length))};
  }
  if (q.length > 12) return null;
  let j = 0, html = '';
  for (const c of t) {
    if (j < q.length && c.toLowerCase() === q[j]) { html += '<mark>' + esc(c) + '</mark>'; j++; }
    else html += esc(c);
  }
  return j === q.length ? {score:20, html} : null;
}

// A short window of text around the first match, so a passage hit shows its context.
export function snippet(text, query, radius = 48) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim(), q = query.trim().toLowerCase();
  const at = q ? t.toLowerCase().indexOf(q) : -1;
  if (at < 0) return t.length > radius * 2 ? t.slice(0, radius * 2) + '…' : t;
  const start = Math.max(0, at - radius), end = Math.min(t.length, at + q.length + radius);
  return (start ? '…' : '') + t.slice(start, end) + (end < t.length ? '…' : '');
}

const GROUP_ORDER = ['Save', 'Readings', 'Passages and notes', 'Actions'];

export function createCommandBar({candidates, app}) {
  const doc = app.ownerDocument, win = doc.defaultView, raf = callback => win.requestAnimationFrame(callback);
  const root = doc.createElement('div');
  root.className = 'command-scrim';
  root.hidden = true;
  root.innerHTML = `<div class="command" role="dialog" aria-modal="true" aria-label="Command bar">
    <div class="command-input"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/></svg>
      <input id="command-query" type="text" autocomplete="off" spellcheck="false" placeholder="Search readings and passages, paste a link, or run a command" role="combobox" aria-expanded="true" aria-controls="command-results" aria-autocomplete="list">
      <kbd>Esc</kbd></div>
    <div class="command-body"><div class="command-results" id="command-results" role="listbox"><div class="command-cursor" aria-hidden="true"></div></div><aside class="command-preview" aria-live="polite"></aside></div>
    <div class="command-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span>Paste a link to save it</span><span class="command-foot-end"><kbd>?</kbd> all shortcuts</span></div>
  </div>`;
  doc.body.append(root);
  const input = root.querySelector('input'), results = root.querySelector('.command-results'), preview = root.querySelector('.command-preview');
  let items = [], active = 0, origin = null, closing = 0;

  function render() {
    const query = input.value;
    items = [];
    for (const candidate of candidates(query)) {
      const hit = candidate.always ? {score:candidate.score ?? 1000, html:candidate.html ?? esc(candidate.title)} : matchText(query, candidate.title) || (candidate.body && query.trim().length > 2 ? (() => { const s = snippet(candidate.body, query), h = matchText(query, s); return h && {score:h.score - 40, html:h.html}; })() : null);
      if (hit) items.push({...candidate, hit});
    }
    const limits = {Readings:6, 'Passages and notes':6};
    const grouped = GROUP_ORDER.map(group => items.filter(item => item.group === group).sort((a, b) => b.hit.score - a.hit.score).slice(0, limits[group] || 8));
    items = grouped.flat();
    let html = '<div class="command-cursor" aria-hidden="true"></div>', index = 0;
    grouped.forEach((list, g) => {
      if (!list.length) return;
      html += `<div class="command-group" role="presentation">${GROUP_ORDER[g]}</div>`;
      for (const item of list) {
        html += `<button type="button" class="command-item" role="option" id="command-item-${index}" data-index="${index}"><span class="command-icon" aria-hidden="true">${item.icon || ''}</span><span class="command-text">${item.hit.html}${item.meta ? `<small>${esc(item.meta)}</small>` : ''}</span>${item.keys ? `<span class="command-keys">${item.keys.map(k => `<kbd>${esc(k)}</kbd>`).join('')}</span>` : ''}</button>`;
        index++;
      }
    });
    if (!items.length) html += `<div class="command-empty">Nothing matches “${esc(query.trim())}”.<br>Paste a link to save it to Kornu.</div>`;
    results.innerHTML = html;
    active = Math.min(active, Math.max(0, items.length - 1));
    move(active, true);
  }

  function move(index, instant = false) {
    active = index;
    const cursor = results.querySelector('.command-cursor'), button = results.querySelector(`[data-index="${index}"]`);
    results.querySelectorAll('[aria-selected]').forEach(b => b.removeAttribute('aria-selected'));
    if (!button) { cursor.style.opacity = '0'; preview.innerHTML = ''; input.removeAttribute('aria-activedescendant'); return; }
    button.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', button.id);
    cursor.style.opacity = '1';
    if (instant) cursor.style.transition = 'none';
    cursor.style.transform = `translateY(${button.offsetTop}px)`;
    cursor.style.height = `${button.offsetHeight}px`;
    if (instant) raf(() => { cursor.style.transition = ''; });
    button.scrollIntoView({block:'nearest'});
    const p = items[index].preview;
    preview.innerHTML = p ? `${p.kicker ? `<div class="command-kicker">${esc(p.kicker)}</div>` : ''}${p.title ? `<h3>${esc(p.title)}</h3>` : ''}${p.quote ? `<blockquote>${matchText(input.value, p.quote)?.html || esc(p.quote)}</blockquote>` : ''}${p.body ? `<p>${esc(p.body)}</p>` : ''}${Number.isFinite(p.progress) ? `<div class="command-progress"><span style="width:${Math.max(0, Math.min(100, p.progress))}%"></span></div><div class="command-progress-label"><span>${p.progress}% read</span>${p.extra ? `<span>${esc(p.extra)}</span>` : ''}</div>` : ''}` : '';
  }

  function run(index) {
    const item = items[index];
    if (!item) return;
    close(false);
    item.run();
  }

  function open(initial = '') {
    if (!root.hidden) { input.select(); return; }
    clearTimeout(closing);
    origin = doc.activeElement;
    root.hidden = false;
    app.inert = true;
    input.value = initial;
    active = 0;
    render();
    input.focus();
    raf(() => root.classList.add('open'));
  }

  function close(restoreFocus = true) {
    if (root.hidden) return;
    root.classList.remove('open');
    app.inert = false;
    closing = setTimeout(() => { root.hidden = true; }, 160);
    if (restoreFocus && origin?.isConnected) origin.focus({preventScroll:true});
    origin = null;
  }

  input.addEventListener('input', () => { active = 0; render(); });
  input.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.isComposing) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    else if (event.key === 'ArrowDown' || (event.ctrlKey && event.key === 'n')) { event.preventDefault(); if (items.length) move((active + 1) % items.length); }
    else if (event.key === 'ArrowUp' || (event.ctrlKey && event.key === 'p')) { event.preventDefault(); if (items.length) move((active - 1 + items.length) % items.length); }
    else if (event.key === 'Enter') { event.preventDefault(); run(active); }
    else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); close(); }
    else if (event.key === 'Tab') event.preventDefault();
  });
  results.addEventListener('pointermove', event => { const b = event.target.closest('.command-item'); if (b && +b.dataset.index !== active) move(+b.dataset.index); });
  results.addEventListener('click', event => { const b = event.target.closest('.command-item'); if (b) run(+b.dataset.index); });
  root.addEventListener('pointerdown', event => { if (event.target === root) close(); });

  return {open, close, isOpen: () => !root.hidden};
}
