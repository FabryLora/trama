import test from 'node:test';
import assert from 'node:assert/strict';
import { archive, insertTemplate, restore, saveTemplate, tidyFrames, visibleBoard } from '../src/collections.js';
import { normalizeFrames, stateFromJSON } from '../src/model.js';
import { difference, reverseEdit, rows } from '../src/workspace-store.js';

const data = JSON.stringify({ version: 1, active: 'A', boards: [
  { id: 'A', title: 'Mapa', cards: [
    { id: 'a', type: 'heading', title: 'A', x: -400, y: 200 },
    { id: 'b', type: 'heading', title: 'B', x: 0, y: 100 },
    { id: 'c', type: 'board', boardId: 'B' },
  ], connections: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }],
  frames: [{ name: 'Grupo', members: ['a', 'b'], collapsed: true, locked: true }] },
  { id: 'B', title: 'Hijo', parentId: 'A', cards: [{ id: 'd', type: 'heading', title: 'D' }] },
], references: [['a','b'],['a','d']] });

const reload = state => stateFromJSON(JSON.stringify(state), { local: true });

test('collapsed frames filter only the display, imports remap IDs and reject overlapping membership', () => {
  const [board] = stateFromJSON(data).boards;
  assert.deepEqual(visibleBoard(board).cards.map(c => c.id), ['c']);
  assert.equal(visibleBoard(board).connections.length, 0);
  assert.equal(board.connections.length, 2);
  const frames = normalizeFrames([...board.frames, { members: ['a','unknown'] }], new Map([['a','x'],['b','y']]));
  assert.deepEqual(frames, [{ name: 'Grupo', members: ['x','y'], collapsed: true, locked: true }]);
});

test('restore after restart retains position, frame, arrow and external reference, with undo', () => {
  const state = stateFromJSON(data);
  const [board] = state.boards;
  const before = rows(state);
  archive(state, 'A', [], ['a']);
  board.cards.shift();
  board.connections.shift();
  tidyFrames(board);
  state.references = [];
  const after = rows(state, before);
  assert.deepEqual(reverseEdit(state, difference(after, before)).state, stateFromJSON(data));
  const recovered = reload(state);
  assert.equal(restore(recovered, recovered.trash[0]), 'A');
  const [origin] = recovered.boards;
  assert.equal(origin.cards.find(c => c.id === 'a').x, -400);
  assert.equal(origin.frames[0].members.length, 2);
  assert.equal(origin.connections.length, 2);
  assert.equal(recovered.references.length, 2);
  assert.equal(recovered.trash.length, 0);
});

test('restoring a subboard recovers shortcuts and links in other boards', () => {
  const state = stateFromJSON(data);
  const [board, child] = state.boards;
  archive(state, 'Hijo', [child], []);
  state.boards.pop();
  board.cards.pop();
  board.connections.pop();
  state.references.pop();
  const reopened = reload(state);
  assert.equal(restore(reopened, reopened.trash[0]), 'B');
  assert.deepEqual(reopened.boards, stateFromJSON(data).boards);
  assert.equal(reopened.references.length, 2);
});

test('template copies are independent and keep only internal connections, frames and references', () => {
  const state = stateFromJSON(data);
  const [board] = state.boards;
  saveTemplate(state, board, board.cards.slice(0,2), 'Ficha');
  board.cards[0].title = 'Cambio';
  const reopened = reload(state);
  const target = reopened.boards[1];
  const [a,b] = insertTemplate(reopened, target, reopened.templates[0], {x: 10,y: -200});
  assert.equal(a.title, 'A');
  assert.equal(b.x - a.x, 400);
  assert.deepEqual(target.frames[0].members, [a.id,b.id]);
  assert.deepEqual(target.connections.map(e => [e.from,e.to]), [[a.id,b.id]]);
  assert.deepEqual(reopened.references.at(-1), [a.id,b.id]);
  a.title = 'Nuevo';
  assert.equal(reopened.templates[0].cards[0].title, 'A');
  const imported = stateFromJSON(JSON.stringify(reopened));
  assert.equal(imported.templates, undefined);
  assert.equal(imported.boards[1].frames.length, 1);
});
