// The lab's saved format remains compatible with earlier sample annotations.
export const storageKey = 'kornu.reading-lab.passages.v1';

export function loadPassages(storage, paragraphs) {
  const saved = JSON.parse(storage.getItem(storageKey));
  if (!saved || !Array.isArray(saved.marks) || !Array.isArray(saved.pairs)) return null;
  const ids = new Set();
  const marks = saved.marks.filter(mark => {
    if (!mark || !/^m\d+$/.test(mark.id) || !Number.isSafeInteger(Number(mark.id.slice(1))) || ids.has(mark.id) ||
        !['note', 'highlight', 'underline'].includes(mark.kind) ||
        typeof mark.note !== 'string' || typeof mark.quote !== 'string' || !mark.quote ||
        !Number.isInteger(mark.paragraphIndex) || !Number.isInteger(mark.start) ||
        !Number.isInteger(mark.end) || mark.start < 0 || mark.end <= mark.start ||
        !paragraphs[mark.paragraphIndex] || mark.end > paragraphs[mark.paragraphIndex].length ||
        paragraphs[mark.paragraphIndex].slice(mark.start, mark.end) !== mark.quote) return false;
    ids.add(mark.id);
    return true;
  });
  const pairs = saved.pairs.filter(pair => Array.isArray(pair) && pair.length === 2 &&
    pair[0] !== pair[1] && pair.every(id => ids.has(id)));
  const serial = Math.max(0, Number.isSafeInteger(saved.serial) && saved.serial >= 0 ? saved.serial : 0,
    ...marks.map(mark => Number(mark.id.slice(1))));
  return {marks, pairs, serial};
}

export function savePassages(storage, state) {
  storage.setItem(storageKey, JSON.stringify(state));
}
