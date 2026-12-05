export const normalizeSearch = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
export const searchTerms = query => normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
export const matchesSearch = (text, query) => searchTerms(query).every(term => normalizeSearch(text).includes(term));
export const collectionOf = item => item.trashedAt ? 'trash' : item.archivedAt ? 'archive' : 'active';

function snippet(text, terms) {
  const normalized = normalizeSearch(text);
  const at = Math.max(0, ...terms.map(term => normalized.indexOf(term)).filter(index => index >= 0).slice(0, 1));
  const start = Math.max(0, at - 65), end = Math.min(text.length, start + 200);
  return `${start ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

// Return locations, never rewritten article text: annotation offsets stay untouched.
export function findReading(item, marks, articleNote, snapshot, query) {
  const terms = searchTerms(query);
  if (!terms.length) return {score:0, text:item.subtitle || '', type:'title'};
  const paragraphs = snapshot?.paragraphs || item.paragraphs || [];
  const title = `${item.title} ${item.source} ${item.subtitle || ''}`;
  const fields = [
    {type:'title', text:title, score:30},
    {type:'reading-note', text:articleNote || '', score:20},
    ...marks.map(mark => ({type:'mark', text:`${mark.note || ''} ${mark.quote}`, markID:mark.id, paragraphIndex:mark.paragraphIndex, score:20})),
    ...paragraphs.map((text, paragraphIndex) => ({type:'passage', text, paragraphIndex, score:10}))
  ];
  const combined = normalizeSearch(fields.map(field => field.text).join(' '));
  if (!terms.every(term => combined.includes(term))) return null;
  const match = fields.find(field => terms.every(term => normalizeSearch(field.text).includes(term)))
    || fields.find(field => terms.some(term => normalizeSearch(field.text).includes(term)));
  return {...match, text:snippet(match.text, terms)};
}

const md = text => String(text || '').replace(/([\\`*_{}\[\]<>#|])/g, '\\$1');
export function notesMarkdown(readings, marks, articleNotes = {}) {
  return readings.map(item => {
    const passages = marks.filter(mark => mark.readingID === item.id).sort((a,b) => a.paragraphIndex-b.paragraphIndex || a.start-b.start);
    const source = /^https?:\/\//i.test(item.url || '') ? `\n\nSource: <${item.url.replace(/[<>\r\n]/g, '')}>` : '';
    const note = articleNotes[item.id] ? `\n\n${md(articleNotes[item.id])}` : '';
    return `# ${md(item.title)}${source}${note}${passages.map(mark => `\n\n> ${md(mark.quote).replace(/\n/g, '\n> ')}${mark.note ? `\n\n${md(mark.note)}` : ''}`).join('')}`;
  }).join('\n\n---\n\n') + '\n';
}

export function sanitizeReadingHTML(html, document) {
  const template = document.createElement('template');
  template.innerHTML = String(html || '');
  const escape = value => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const visit = node => {
    if (node.nodeType === 3) return escape(node.textContent);
    if (node.nodeType !== 1) return '';
    if (['script','style','iframe','svg','math','object','img','video','audio','template'].includes(node.localName)) return '';
    const children = [...node.childNodes].map(visit).join('');
    if (node.localName === 'a') {
      const href = node.getAttribute('href') || '';
      return /^https?:\/\//i.test(href) ? `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${children}</a>` : children;
    }
    return ['strong','em','code','sub','sup','s'].includes(node.localName) ? `<${node.localName}>${children}</${node.localName}>` : children;
  };
  return [...template.content.childNodes].map(visit).join('');
}
