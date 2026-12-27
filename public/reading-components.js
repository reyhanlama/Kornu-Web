// Small reader pieces shared by the product and the interaction playground.
export function escapeReadingHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

export function selectionActions() {
  return '<button data-mark-kind="highlight">Highlight</button><button data-mark-kind="underline">Underline</button><button data-mark-kind="note">Add note</button>';
}

export function noteMarker(mark, number) {
  return `<button class="note-marker" data-edit-note="${escapeReadingHTML(mark.id)}" aria-label="Open note ${number}">${number}</button>`;
}

export function passageNoteEditor(mark, number, closeIcon) {
  return `<form class="passage-note" data-note-id="${escapeReadingHTML(mark.id)}" aria-label="Note ${number}"><div class="passage-note-top"><span>NOTE ${number}</span><button type="button" class="passage-note-close" data-close-note aria-label="Close note">${closeIcon}</button></div><blockquote>“${escapeReadingHTML(mark.quote)}”</blockquote><label for="passage-note-text">Your thought</label><textarea id="passage-note-text" rows="5" placeholder="Write beside this passage…">${escapeReadingHTML(mark.note || '')}</textarea><div class="passage-note-foot"><span class="passage-note-status" aria-live="polite">Saved in this browser</span><button type="button" class="passage-note-delete" data-delete-mark="${escapeReadingHTML(mark.id)}">Delete</button></div></form>`;
}

export function asideMark(mark, number) {
  const type = mark.kind === 'note' ? `NOTE ${number}` : ({ highlight: 'HIGHLIGHT', underline: 'UNDERLINE' }[mark.kind] || 'MARK');
  return `<button class="aside-mark" data-jump="${escapeReadingHTML(mark.id)}"><span class="aside-mark-type">${type}</span><span>“${escapeReadingHTML(mark.quote)}”</span>${mark.note ? `<em>${escapeReadingHTML(mark.note)}</em>` : ''}</button>`;
}

export function markResult(mark, number, item, arrowIcon) {
  const kind = mark.kind === 'note' ? `<i class="mark-number">${number}</i>` : escapeReadingHTML(({ highlight: 'Highlight', underline: 'Underline' }[mark.kind] || 'Mark'));
  return `<button class="mark-result" data-jump="${escapeReadingHTML(mark.id)}"><span class="mark-kind">${kind}</span><span class="mark-result-main"><span class="mark-source">${escapeReadingHTML(item?.title || 'Reading')} · ${escapeReadingHTML(item?.source || '')}</span><strong>“${escapeReadingHTML(mark.quote)}”</strong>${mark.note ? `<em>${escapeReadingHTML(mark.note)}</em>` : ''}</span><span class="mark-result-arrow">${arrowIcon}</span></button>`;
}
