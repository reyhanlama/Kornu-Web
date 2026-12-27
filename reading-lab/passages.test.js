import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPassages, savePassages, storageKey} from './passages.js';

const paragraphs = ['Some words to remember.'];
const mark = {id:'m1', kind:'note', note:'A thought', paragraphIndex:0, start:5, end:10, quote:'words'};
const storage = value => ({getItem:() => JSON.stringify(value)});

test('loads prior lab annotations while preserving the next ID after a deleted draft', () => {
  const state = loadPassages(storage({marks:[mark], pairs:[], serial:25}), paragraphs);
  assert.deepEqual(state, {marks:[mark], pairs:[], serial:25});
});

test('recovers valid passages and removes invalid anchors, duplicate IDs and dangling connections', () => {
  const second = {...mark, id:'m2'};
  const state = loadPassages(storage({
    marks:[mark, null, {...mark}, {...mark, id:'m3', start:-1}, {...mark, id:'m4', end:50}, second],
    pairs:[['m1','m2'], ['m1','m3'], ['m1','m1'], null], serial:0
  }), paragraphs);
  assert.deepEqual(state, {marks:[mark,second], pairs:[['m1','m2']], serial:2});
});

test('keeps an intentionally empty library after refresh', () => {
  assert.deepEqual(loadPassages(storage({marks:[],pairs:[],serial:4}), paragraphs), {marks:[],pairs:[],serial:4});
});

test('reports storage failure to the caller and keeps the existing format when saving', () => {
  assert.throws(() => savePassages({setItem:() => {throw new Error('Full');}}, {}), /Full/);
  let written;
  savePassages({setItem:(key,value) => {written={key,value};}}, {marks:[mark],pairs:[],serial:1});
  assert.equal(written.key, storageKey);
  assert.equal(JSON.parse(written.value).marks[0].note, 'A thought');
});
