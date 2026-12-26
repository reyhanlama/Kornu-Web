// Handwriting from the iPad. Points are in page units: the size they had beside 20-point text. No page or network here.

const n = v => +v.toFixed(1);

/** A pen stroke as a filled shape, so pressure shows. `p` is x, y, width, x, y, width… */
export function outline(p) {
  const at = [];
  for (let i = 0; i + 2 < p.length; i += 3) {
    const last = at[at.length - 1];
    if (!last || Math.hypot(p[i] - last[0], p[i + 1] - last[1]) > .3) at.push([p[i], p[i + 1], p[i + 2] / 2]);
  }
  const dot = ([x, y, r]) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`;
  if (!at.length) return '';
  if (at.length === 1) return dot(at[0]);
  const left = [], right = [];let turns = '';
  at.forEach((c, i) => {
    const a = at[Math.max(0, i - 1)], b = at[Math.min(at.length - 1, i + 1)], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / long * c[2], ny = (b[0] - a[0]) / long * c[2];
    left.push([c[0] + nx, c[1] + ny]);right.unshift([c[0] - nx, c[1] - ny]);
    if (i && i < at.length - 1) {   // a sharp corner would pinch
      const ux = c[0] - a[0], uy = c[1] - a[1], vx = b[0] - c[0], vy = b[1] - c[1];
      if (ux * vx + uy * vy < .5 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) turns += dot(c);
    }
  });
  const side = s => { let d = '';for (let i = 1; i < s.length - 1; i++) d += `Q${n(s[i][0])} ${n(s[i][1])} ${n((s[i][0] + s[i + 1][0]) / 2)} ${n((s[i][1] + s[i + 1][1]) / 2)}`;const z = s[s.length - 1];return d + `L${n(z[0])} ${n(z[1])}`; };
  const cap = (r, to) => `A${n(r)} ${n(r)} 0 0 0 ${n(to[0])} ${n(to[1])}`;
  return `M${n(left[0][0])} ${n(left[0][1])}${side(left)}${cap(at[at.length - 1][2], right[0])}${side(right)}${cap(at[0][2], left[0])}z${turns}`;
}

export function centreline(p) { let d = '';for (let i = 0; i + 2 < p.length; i += 3) d += `${i ? 'L' : 'M'}${n(p[i])} ${n(p[i + 1])}`;return p.length === 3 ? d + 'h.1' : d; }

export function inkBox(strokes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const {p} of strokes) for (let i = 0; i + 2 < p.length; i += 3) { const r = p[i + 2] / 2;x0 = Math.min(x0, p[i] - r);x1 = Math.max(x1, p[i] + r);y0 = Math.min(y0, p[i + 1] - r);y1 = Math.max(y1, p[i + 1] + r); }
  return {x0, y0, x1, y1, w:x1 - x0, h:y1 - y0};
}

/** Margin ink keeps its distance from the text. Written for the other hand, it is moved across, never flipped. */
export function marginPlace(box, {size, width, near, left}, wroteLeft) {
  const scale = Math.min(size / 20 * Math.min(1, width / 300), width / Math.max(Math.abs(box.x0), Math.abs(box.x1), 1));
  return {scale, x:near + (Boolean(wroteLeft) === left ? box.x0 : -box.x1) * scale};
}

/** The words this ink belongs to: {p, a, b}. `a` is null when only the paragraph is known. `p` is '@' for the title. */
export function locateInk(anchor, paragraphs, header = '') {
  const quote = anchor.quote || '', length = Math.max(1, (anchor.end ?? anchor.offset + 1) - anchor.offset);
  const span = (p, a, text) => { const from = Math.max(0, Math.min(a, text.length - 1));return {p, a:from, b:Math.max(from + 1, Math.min(text.length, a + length))}; };
  if (anchor.block === -1) {
    const line = quote.split('\n')[0], a = line.trim() ? header.indexOf(line) : -1;
    return a < 0 ? {p:'@', a:null} : {p:'@', a, b:Math.min(a + length, a + line.length)};
  }
  if (!Number.isInteger(anchor.paragraph)) return {p:null, a:null};
  const text = paragraphs[anchor.paragraph];
  if (text && (!quote || text.startsWith(quote, anchor.offset))) return span(anchor.paragraph, anchor.offset, text);
  // The article was saved again and its text moved. Follow the words.
  if (quote.trim().length > 7) {
    const near = paragraphs.map((t, p) => [p, t.indexOf(quote)]).filter(([, a]) => a >= 0).sort((a, b) => Math.abs(a[0] - anchor.paragraph) - Math.abs(b[0] - anchor.paragraph))[0];
    if (near) return span(near[0], near[1], paragraphs[near[0]]);
  }
  return {p:anchor.paragraph, a:null};
}

/** Ink on the words, in screen units. `lines` are the pieces of the words here, which may wrap where the iPad did not.
    `stretch` is how much wider the words are here than in the letters they were marked in. */
export function onWords(strokes, lines, scale, base, stretch = 1) {
  const box = inkBox(strokes), move = (p, x, y) => p.map((v, i) => i % 3 === 0 ? x + v * scale * stretch : i % 3 === 1 ? y(v) : v * scale);
  const yOn = line => v => line.base + (v - base) * scale;
  if (lines.length < 2 || box.h > 46) return strokes.map(s => [s, move(s.p, lines[0].x, yOn(lines[0]))]);
  const out = [];
  for (const s of strokes) {
    const own = inkBox([s]);
    if (own.h < 14 && own.w > 30) {   // an underline carries on along the next line
      let start = 0;
      lines.forEach((line, i) => {
        const last = i === lines.length - 1, part = [];
        for (let k = 0; k + 2 < s.p.length; k += 3) { const x = s.p[k] * scale * stretch;if ((x >= start || !i) && (x < start + line.w || last)) part.push(line.x + x - start, yOn(line)(s.p[k + 1]), s.p[k + 2] * scale); }
        if (part.length > 3) out.push([s, part]);
        start += line.w;
      });
    } else if (own.w > 40) {   // a ring goes around each piece
      const pad = Math.max(2, Math.min(10, -own.x0 * scale));
      for (const line of lines) { const k = (line.w + 2 * pad) / own.w;out.push([s, s.p.map((v, i) => i % 3 === 0 ? line.x - pad + (v - own.x0) * k : i % 3 === 1 ? yOn(line)(v) : v * scale)]); }
    } else out.push([s, move(s.p, lines[0].x, yOn(lines[0]))]);
  }
  return out;
}

/** Adds rows from the account to `all` (reading id to groups). Strokes that arrive while you watch remember when, so they can be drawn on. */
export function mergeInk(all, rows, live = false, now = 0) {
  const changed = new Set();
  for (const row of rows) {
    const list = all.get(row.reading_id) || [], old = list.find(g => g.id === row.id);
    if (old && old.at >= row.edited_at) continue;
    const rest = list.filter(g => g !== old);
    if (!row.deleted && row.anchor && Array.isArray(row.strokes)) {
      const seen = new Map((old?.strokes || []).map(s => [JSON.stringify(s.p), s]));let wait = 0;
      const strokes = row.strokes.filter(s => Array.isArray(s?.p) && s.p.length > 2 && s.p.every(Number.isFinite)).map(s => {
        const known = seen.get(JSON.stringify(s.p));if (known) return known;
        const born = live ? {born:now + wait, time:Math.max(140, Math.min(520, s.p.length * 2.2))} : {};
        if (live) wait = Math.min(2200, wait + born.time * .8);
        return {c:s.c, p:s.p, ...born};
      });
      if (strokes.length) rest.push({id:row.id, at:row.edited_at, anchor:row.anchor, strokes});
    } else rest.push({id:row.id, at:row.edited_at, gone:true, strokes:[]});   // an older copy arriving late must not bring it back
    all.set(row.reading_id, rest);changed.add(row.reading_id);
  }
  return changed;
}
export const inkOn = (all, id) => (all.get(id) || []).filter(g => !g.gone);
