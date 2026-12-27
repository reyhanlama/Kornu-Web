import {icon} from './icons.js';
import {escapeReadingHTML as escapeHTML} from '/public/reading-components.js';

export const readingSections = ['A little attention','Keeping a notebook','Collecting fragments','Room for thought'];
export function deskOutline() {
  return readingSections.map((label,index) => `<button type="button" data-section="${index}"><span class="desk-section-number">0${index + 1}</span><span>${label}</span></button>`).join('');
}

export function deskHeader({notebook,rail,marks,theme = null}) {
  return `<header class="workspace-topbar desk-topbar">
    <div class="desk-document-title"><img src="/public/wordmark.svg" alt="Kornu"><span class="desk-header-divider"></span><span>${theme && notebook ? 'Passage notebook' : 'The Practice of Noticing'}</span>${theme ? '' : '<span class="desk-document-kind">Kornu journal</span>'}</div>
    <div class="workspace-top-actions">
      ${theme ? `<button type="button" data-open-settings aria-label="Settings" aria-haspopup="dialog" aria-controls="reader-settings" aria-expanded="false" title="Settings"><svg class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m9 3-.5 2.2-1.4.8L5 5.3 2.5 9.6 4.2 11v2L2.5 14.4 5 18.7l2.1-.7 1.4.8L9 21h6l.5-2.2 1.4-.8 2.1.7 2.5-4.3-1.7-1.4v-2l1.7-1.4L19 5.3l-2.1.7-1.4-.8L15 3Z"/><circle cx="12" cy="12" r="3"/></svg></button>` : ''}
      ${theme ? `<button type="button" class="desk-notebook-link" data-view="${notebook ? 'reader' : 'collection'}" title="${notebook ? 'Back to reading' : 'Open notebook'}">${icon(notebook ? 'arrow-left' : 'notebook-pen')}<span>${notebook ? 'Back to reading' : 'Notebook'}</span></button>` : ''}
      ${!notebook ? `<button type="button" data-reading-focus aria-label="Focus" title="Focus mode" aria-pressed="false">${icon('book-open')}<span>Focus</span></button>` : ''}
      ${!notebook ? `<button type="button" data-rail ${theme ? 'aria-label="Notes and marks"' : ''} aria-expanded="${rail}">${icon('panel-right')}<span>Notes</span><span class="desk-total">${marks.length}</span></button>` : ''}
    </div>
  </header>
  <aside class="workspace-sidebar desk-sidebar"${theme && notebook ? ' hidden' : ''}>
    ${theme ? '' : `<p class="desk-nav-label">YOUR SPACE</p><nav aria-label="Workspace"><button type="button" data-view="reader" aria-pressed="${!notebook}">${icon('book-open')}<span>Reading</span></button><button type="button" data-view="collection" aria-pressed="${notebook}">${icon('notebook-pen')}<span>Notebook</span></button><button type="button" data-search-notes>${icon('search')}<span>Find a note</span></button></nav>`}
    <div class="desk-outline"><p class="desk-nav-label">IN THIS READING</p><strong>The Practice of Noticing</strong><nav aria-label="Article sections">${deskOutline()}</nav></div>
    ${theme ? '' : '<div class="desk-sidebar-foot"><span class="desk-local-dot"></span>Reading lab<span>Local sample</span></div>'}
  </aside>`;
}

export function deskToolbar({refined = false} = {}) {
  if (refined) return `<div class="desk-reading-toolbar"><div class="desk-toolbar-nav"><span class="desk-toolbar-source">${icon('book-open')}Article</span><button type="button" data-open-contents aria-label="In this reading" aria-haspopup="dialog" aria-controls="reading-contents" aria-expanded="false">${icon('book-open')}<span>In this reading</span></button><button type="button" data-return-reading hidden title="Return to where you were before jumping">${icon('arrow-left')}<span>Previous position</span></button></div><label for="desk-type-size"><span>Text size</span><select id="desk-type-size" aria-label="Text size"><option value="standard">Standard</option><option value="large">Large</option><option value="larger">Larger</option></select></label></div>`;
  return `<div class="desk-reading-toolbar"><div><span class="desk-tool-label">Reading view</span><span class="desk-tool-rule"></span>${icon('book-open')}<span class="desk-tool-source">Article</span></div><label for="desk-type-size">Text size <select id="desk-type-size" aria-label="Text size"><option value="standard">Standard</option><option value="large">Large</option><option value="larger">Larger</option></select></label></div>`;
}

export function deskArticleHeader({returnLocation,refined = false}) {
  if (refined) return `<header class="article-head"><div class="desk-publication"><span>Kornu journal</span><span>Essay · 2 min read</span></div><p class="desk-document-section">Reading &amp; reflection</p><h1>The Practice of Noticing</h1><p class="article-deck">A small field guide to paying attention</p><div class="reader-actions">${returnLocation ? `<button type="button" data-back>${icon('arrow-left')}Back to results</button>` : `<span class="reader-tip">${icon('message-square-text')}Select words to highlight or add a note.</span>`}</div></header>`;
  return `<header class="article-head"><div class="desk-publication"><img src="/public/wordmark.svg" alt="Kornu"><span>Journal · 2 min read</span></div><p class="desk-document-section">Reading &amp; reflection</p><h1>The Practice of Noticing</h1><p class="article-deck">A small field guide to paying attention</p><div class="reader-actions">${returnLocation ? `<button type="button" data-back>${icon('arrow-left')}Back to results</button>` : `<span class="reader-tip">${icon('message-square-text')}Select words to highlight a passage or add a note.</span>`}</div></header>`;
}

export function deskNotes({marks,rail,filter,refined = false}) {
  if (refined) return refinedNotes({marks,rail,filter});
  const notes = marks.filter(mark => mark.kind === 'note');
  const highlights = marks.filter(mark => mark.kind !== 'note');
  const visible = filter === 'notes' ? notes : filter === 'highlights' ? highlights : marks;
  return `<aside class="workspace-context desk-notes" aria-label="Notes and marks" ${rail ? '' : 'hidden'}>
    <header><div><strong>Notes &amp; marks</strong><span class="context-count">${marks.length}</span></div><button type="button" data-rail aria-label="Close notes pane" title="Close notes pane">${icon('panel-right-close')}</button></header>
    <div class="desk-note-filters" role="group" aria-label="Filter notes and marks">${[['all','All',marks.length],['notes','Notes',notes.length],['highlights','Highlights',highlights.length]].map(([id,label,count]) => `<button type="button" data-note-filter="${id}" aria-pressed="${filter === id}">${label}<span>${count}</span></button>`).join('')}</div>
    <div class="context-list">${visible.map((mark,index) => `<button type="button" class="context-note" ${mark.kind === 'note' ? 'data-edit-note' : 'data-jump'}="${mark.id}"><span class="desk-note-meta"><span class="context-kind">${icon(mark.kind === 'note' ? 'message-square-text' : mark.kind === 'underline' ? 'underline' : 'highlighter')}${mark.kind === 'note' ? 'Passage note' : mark.kind === 'underline' ? 'Underline' : 'Highlight'}</span><span>0${index + 1}</span></span><blockquote>${escapeHTML(mark.quote)}</blockquote>${mark.note ? `<p>${escapeHTML(mark.note)}</p>` : ''}<span class="context-note-action">${mark.kind === 'note' ? 'Edit note' : 'Read in context'}${icon('arrow-up-right')}</span></button>`).join('') || '<p class="empty-context">No '+ (filter === 'all' ? 'marks' : filter) +' yet. Select words in the article to add one.</p>'}</div>
    <footer class="desk-notes-footer"><span>${icon('notebook-pen')}<strong>Keep a thought beside the words.</strong></span><p>Select a passage, then choose Add note.</p><button type="button" data-choose-passage>${icon('message-square-text')}Choose a passage</button></footer>
  </aside>`;
}

function refinedNotes({marks,rail,filter}) {
  const notes = marks.filter(mark => mark.kind === 'note');
  const otherMarks = marks.filter(mark => mark.kind !== 'note');
  const visible = filter === 'notes' ? notes : filter === 'highlights' ? otherMarks : marks;
  return `<aside class="workspace-context desk-notes" aria-label="Notes and marks" ${rail ? '' : 'hidden'}>
    <header><div><strong>Notes &amp; marks</strong><span class="context-count">${marks.length}</span></div><div class="desk-pane-actions"><button type="button" class="desk-add-note" data-choose-passage title="Add a note to the paragraph you’re reading">${icon('notebook-pen')}<span>Add note</span></button><button type="button" data-rail aria-label="Close notes pane" title="Close notes pane">${icon('x')}</button></div></header>
    <div class="desk-note-filters" role="group" aria-label="Filter notes and marks">${[['all','All',marks.length],['notes','Notes',notes.length],['highlights','Marks',otherMarks.length]].map(([id,label,count]) => `<button type="button" data-note-filter="${id}" aria-pressed="${filter === id}">${label}<span>${count}</span></button>`).join('')}</div>
    <div class="context-list">${visible.map(mark => `<button type="button" class="context-note" data-note-id="${mark.id}" ${mark.kind === 'note' ? 'data-edit-note' : 'data-jump'}="${mark.id}"><span class="desk-note-meta"><span class="context-kind">${icon(mark.kind === 'note' ? 'message-square-text' : mark.kind === 'underline' ? 'underline' : 'highlighter')}${mark.kind === 'note' ? 'Note' : mark.kind === 'underline' ? 'Underline' : 'Highlight'}</span><span>Paragraph ${mark.paragraphIndex + 1}</span></span>${mark.note ? `<p>${escapeHTML(mark.note)}</p>` : ''}<blockquote>${escapeHTML(mark.quote)}</blockquote><span class="context-note-action">${icon(mark.kind === 'note' ? 'notebook-pen' : 'book-open')}${mark.kind === 'note' ? 'Edit note' : 'Show passage'}</span></button>`).join('') || `<div class="empty-context">${icon('notebook-pen')}<strong>${filter === 'all' ? 'Your thoughts belong here' : filter === 'notes' ? 'No notes yet' : 'No marks yet'}</strong><p>${filter === 'highlights' ? 'Select words in the article to highlight or underline them.' : 'Select words in the article, or add a note to a paragraph.'}</p>${filter === 'highlights' ? '' : '<button type="button" data-choose-passage>Add a paragraph note</button>'}</div>`}</div>
    <footer class="desk-notes-footer"><p>Notes save automatically in this browser.</p></footer>
  </aside>`;
}
