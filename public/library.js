export const normalizeSearch = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
export const searchTerms = query => normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
export const matchesSearch = (text, query) => searchTerms(query).every(term => normalizeSearch(text).includes(term));
export const collectionOf = item => item.trashedAt ? 'trash' : item.archivedAt ? 'archive' : 'active';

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
