import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeReading,same} from './public/merge.js';
const m = (id, x = {}) => ({id, kind:'highlight', color:'y', note:'', ...x}), r = (marks, x = {}) => ({item:{id:'r', title:'T'}, marks, progress:0, articleNote:'', ...x});
test('each side keeps its own changes', () => {
  const base = r([m('a'), m('b'), m('c')]);
  const out = mergeReading(base, r([m('a', {color:'g'}), m('c'), m('new')], {progress:40, item:{id:'r', title:'T', keptAt:'x'}}), r([m('a', {note:'hi', kind:'note'}), m('b')], {articleNote:'n', item:{title:'T', id:'r', archivedAt:'y'}}));
  assert.deepEqual(out.marks.map(x => x.id).sort(), ['a', 'new'], 'removed on either side stays removed');
  assert.deepEqual(out.marks.find(x => x.id === 'a'), m('a', {color:'g', note:'hi', kind:'note'}));
  assert.deepEqual([out.progress, out.articleNote, out.item.keptAt, out.item.archivedAt], [40, 'n', 'x', 'y']);
});
test('writing is never lost: removed here but written on there comes back, and clashing words are left to a person', () => {
  const base = r([m('a')]), wrote = r([m('a', {note:'thought'})]);
  assert.equal(mergeReading(base, r([]), wrote).marks[0].note, 'thought');assert.equal(mergeReading(base, wrote, r([])).marks[0].note, 'thought');
  assert.equal(mergeReading(base, wrote, r([m('a', {note:'other'})])), null);
  assert.equal(mergeReading(base, r([], {articleNote:'x'}), r([], {articleNote:'y'})), null);assert.equal(mergeReading(undefined, wrote, base), null);
});
test('the order of fields does not matter', () => { assert.ok(same({a:1, b:[{c:2, d:3}]}, {b:[{d:3, c:2}], a:1}));assert.ok(!same([1, 2], [2, 1])); });
