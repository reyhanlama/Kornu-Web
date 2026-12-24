// Two devices changed the same reading. `base` is what both started from.
const plain = v => v === null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(plain) : Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, plain(v[k])]));
export const same = (a, b) => JSON.stringify(plain(a ?? null)) === JSON.stringify(plain(b ?? null));

const pick = (base, mine, theirs) => same(mine, base) ? theirs : mine;
function fields(base, mine, theirs) {
  const out = {};
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) { const v = pick(base?.[key], mine[key], theirs[key]);if (v !== undefined) out[key] = v; }
  return out;
}
const clash = (base, mine, theirs) => !same(mine, base) && !same(theirs, base) && !same(mine, theirs);

/** The combined reading, or null when the same words were changed on both sides and a person has to choose. */
export function mergeReading(base, mine, theirs) {
  if (!base || !mine?.item || !theirs?.item || clash(base.articleNote || '', mine.articleNote || '', theirs.articleNote || '')) return null;
  const by = list => new Map((list || []).map(mark => [mark.id, mark])), was = by(base.marks), here = by(mine.marks), there = by(theirs.marks), marks = [];
  for (const id of new Set([...there.keys(), ...here.keys()])) {
    const b = was.get(id), m = here.get(id), t = there.get(id);
    if (m && t) { if (clash(b?.note || '', m.note || '', t.note || '')) return null;marks.push(fields(b, m, t)); }
    else { const left = m || t;if (!b || !same(left, b)) marks.push(left); }   // removed on one side, unless the other side changed it
  }
  return {item:fields(base.item, mine.item, theirs.item), marks, progress:pick(base.progress || 0, mine.progress || 0, theirs.progress || 0),
    articleNote:pick(base.articleNote || '', mine.articleNote || '', theirs.articleNote || '')};
}
