import test from 'node:test';
import assert from 'node:assert/strict';
import {outline,inkBox,marginPlace,locateInk,onWords,mergeInk,inkOn} from './public/ink.js';

const line = (x0, x1, y) => { const p = [];for (let x = x0; x <= x1; x += 2) p.push(x, y, 2);return p; };
const row = (id, at, extra = {}) => ({id, reading_id:'r', edited_at:at, deleted:false, anchor:{block:0}, strokes:[{c:'b', p:line(0, 20, 5)}], ...extra});

test('a stroke becomes one closed shape of real numbers', () => {
  for (const p of [line(0, 40, 5), [3, 3, 2], [0, 0, 2, 0, 0, 2], [0, 0, 2, 20, 0, 3, 0, 1, 2]]) { const d = outline(p);assert.match(d, /^M.*z$/);assert.doesNotMatch(d, /NaN|Infinity/); }
  assert.equal(outline([]), '');
});
test('margin ink keeps its distance from the text on either side, and always fits', () => {
  const box = inkBox([{p:line(6, 126, 10)}]);
  assert.equal(marginPlace(box, {size:20, width:400, near:676, left:false}, false).x, 676 + 5);
  const left = marginPlace(box, {size:20, width:400, near:-56, left:true}, false);assert.equal(left.x + box.w, -56 - 5, 'moved across, not flipped');
  const written = inkBox([{p:line(-126, -6, 10)}]);assert.equal(marginPlace(written, {size:20, width:400, near:-56, left:true}, true).x, -56 - 127);
  const wide = inkBox([{p:line(0, 700, 10)}]), put = marginPlace(wide, {size:28, width:220, near:500, left:false}, false);assert.ok(put.x + wide.w * put.scale <= 721);
});
test('ink finds its words, follows them if they moved, and never guesses', () => {
  const text = ['Nothing here.', 'The light comes back. It rhymes with the morning.'], anchor = {block:1, paragraph:1, offset:22, end:31, quote:text[1].slice(22), place:'text'};
  assert.deepEqual(locateInk(anchor, text), {p:1, a:22, b:31});
  assert.deepEqual(locateInk(anchor, ['New opening.', ...text]), {p:2, a:22, b:31});
  assert.deepEqual(locateInk(anchor, ['Rewritten.', 'Rewritten too.']), {p:1, a:null});
  assert.deepEqual(locateInk({block:-1, offset:12, end:17, quote:'Light\nA story'}, text, 'Site, 4 minThe Light'), {p:'@', a:15, b:20});
  assert.deepEqual(locateInk({block:4, offset:0, quote:''}, text), {p:null, a:null});
  assert.equal(locateInk({...anchor, offset:49, end:50, quote:''}, text).b, 49, 'the end of a paragraph is still inside it');
});
test('an underline or ring follows words that wrap here', () => {
  const lines = [{x:500, w:60, base:100}, {x:0, w:40, base:132}], under = onWords([{p:line(0, 100, 24)}], lines, 1, 21);
  assert.equal(under.length, 2);assert.ok(under[0][1][0] >= 500 && under[0][1].at(-3) <= 562);assert.equal(under[1][1][0], 0);assert.equal(under[1][1][1], 135);
  const ring = [];for (let a = 0; a < 6.3; a += .2) ring.push(50 + 55 * Math.cos(a), 14 + 14 * Math.sin(a), 2);
  const rings = onWords([{p:ring}], lines, 1, 21).map(([, p]) => inkBox([{p}]));
  assert.equal(rings.length, 2);assert.ok(rings[0].x0 < 500 && rings[0].x1 > 560);assert.ok(rings[1].x0 < 0 && rings[1].x1 > 40 && rings[1].x1 < 60);
  assert.deepEqual(onWords([{p:[0, 21, 2]}], [lines[0]], 1.4, 21)[0][1], [500, 100, 2.8]);
});
test('ink on the words is as wide as the words in other letters, and no taller', () => {
  const one = [{x:100, w:110, base:100}], [[, p]] = onWords([{p:line(0, 100, 24)}], one, 1, 21, 1.1);
  assert.ok(Math.abs(p.at(-3) - 210) < .001);assert.equal(p[1], 103);assert.equal(p[2], 2);
  const parts = onWords([{p:line(0, 100, 24)}], [{x:500, w:66, base:100}, {x:0, w:44, base:132}], 1, 21, 1.1).map(([, q]) => q);
  assert.ok(Math.abs(parts[1].at(-3) - 44) < .001, 'the underline reaches the end of the last word');
});
test('newer handwriting wins, erased stays erased, and only new strokes are drawn on', () => {
  const all = new Map();mergeInk(all, [row('a', 10)]);assert.equal(inkOn(all, 'r')[0].strokes[0].born, undefined);
  assert.equal(mergeInk(all, [row('a', 9), row('a', 10)], true, 500).size, 0);
  mergeInk(all, [row('a', 20, {strokes:[row('a', 1).strokes[0], {c:'r', p:line(5, 30, 9)}]})], true, 500);
  assert.deepEqual(inkOn(all, 'r')[0].strokes.map(s => s.born), [undefined, 500]);
  mergeInk(all, [row('a', 30, {deleted:true})], true, 600);mergeInk(all, [row('a', 20)], true, 700);assert.equal(inkOn(all, 'r').length, 0);
  mergeInk(all, [row('a', 40)]);assert.equal(inkOn(all, 'r').length, 1, 'undone on the iPad');
  mergeInk(all, [row('b', 1, {strokes:[{c:'b', p:['<', 1, 2]}, null]})]);assert.equal(inkOn(all, 'r').length, 1);
});
