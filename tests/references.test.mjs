import test from 'node:test';
import assert from 'node:assert/strict';
import { stateFromJSON } from '../src/model.js';
import { copyReferences, mapReferences, referenceIndex, referencesIn } from '../src/references.js';
import { difference, reverseEdit, rows } from '../src/workspace-store.js';

const boards = [
  { id: 'one', title: 'Origen', cards: [{ id: 'a', type: 'note' }, { id: 'b', type: 'note' }] },
  { id: 'two', title: 'Destino', cards: [{ id: 'c', type: 'note' }] },
];

test('references work in both directions, ignoring loops, duplicates and missing cards', () => {
  const data = { version: 1, boards, references: [
    ['a', 'b'], ['c', 'a'], ['b', 'a'], ['b', 'b'], ['b', 'missing'], null, 'bc', ['c'],
  ] };
  const state = stateFromJSON(JSON.stringify(data));
  assert.deepEqual(state.references, [['a', 'b'], ['c', 'a']]);
  const links = referenceIndex(state.references);
  assert.deepEqual([...links.get('a')], ['b','c']);
  assert.deepEqual([...links.get('c')], ['a']);
  assert.deepEqual(referencesIn(state.references, [boards[0]]), [['a','b']]);
  assert.deepEqual(referencesIn(state.references, [boards[1]]), []);
  assert.deepEqual(stateFromJSON(JSON.stringify(state), { local: true }).references, state.references);
});

test('copy and import remap endpoints, retaining only links inside the selection', () => {
  const links = [['a','c'], ['b','a']];
  assert.deepEqual(copyReferences(links, boards[0].cards, [{id:'x'}, {id:'y'}]), [['y','x']]);
  assert.deepEqual(mapReferences(links, new Map([['a','x'], ['b','y'], ['c','z']])), [['x','z'],['y','x']]);
  const grouped = new Map([['a','x'],['b','x'],['c','z']]);
  assert.deepEqual(mapReferences([...links, ['b','c']], grouped), [['x','z']]);
});

test('undo and redo treat a reference as one workspace edit, including older boards', () => {
  const old = stateFromJSON(JSON.stringify({ version: 1, boards, active:'one' }));
  const before = rows(old);
  const linked = { ...old, references: [['a','c']] };
  const after = rows(linked, before);
  const patch = difference(after, before);
  assert.deepEqual(patch.map(([key])=>key), ['root']);
  const undo = reverseEdit(linked, patch);
  assert.deepEqual(undo.state, old);
  assert.deepEqual(reverseEdit(undo.state, undo.inverse).state, linked);
});
