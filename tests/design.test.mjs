import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDefaults, applyDesign, normalizeDesign, setLevel, stateFromJSON, syncLevels } from '../src/model.js';
import { archive, insertTemplate, restore, saveTemplate } from '../src/collections.js';
import { difference, reverseEdit, rows } from '../src/workspace-store.js';

const palette = () => ({
  levels: [
    { id: 'high', name: 'Importante', color: '#D04247' },
    { id: 'low', name: 'Opcional', color: '#888888' },
  ],
  defaults: {
    note: { font: 'Georgia', textSize: 20, topLineLevel: 'high', background: '#F0F1DE' },
    tasks: { backgroundLevel: 'low', textSize: 12 },
  },
});

function workspace() {
  return { version: 1, active: 'a', boards: ['a','b'].map(id => ({
    title: id, id, cards: [], connections: [],
  })) };
}

test('board defaults apply independently by card type and leave existing cards alone', () => {
  const [board, other] = workspace().boards;
  const original = { type: 'note', topLine: '#AABBCC' };
  board.cards.push(original);
  applyDesign(board, palette());
  assert.deepEqual(original, { type: 'note', topLine: '#AABBCC' });
  const note = applyDefaults(board, { type: 'note' });
  assert.deepEqual(note, { type: 'note', font: 'Georgia', textSize: 20, topLineLevel: 'high',
    topLine: '#D04247', background: '#F0F1DE' });
  assert.deepEqual(applyDefaults(board, {type: 'tasks'}), {
    type: 'tasks', textSize: 12, backgroundLevel: 'low', background: '#888888',
  });
  assert.deepEqual(applyDefaults(other, { type: 'note' }), { type: 'note' });
  assert.deepEqual(applyDefaults(board, { type: 'image' }), { type: 'image' });
});

test('stable IDs preserve rank edits, recolor only linked channels, and support undo', () => {
  const state = workspace();
  const [board] = state.boards;
  applyDesign(board, palette());
  const card = applyDefaults(board, { type: 'note', id: 'n' });
  board.cards.push(card);
  setLevel(card, 'background', board.design.levels[1]);
  const before = rows(state);
  const updated = palette();
  updated.levels[0].color = '#DBDBDB';
  updated.levels.reverse();
  updated.defaults.note.font = 'Consolas';
  applyDesign(board, updated);
  assert.equal(card.topLine, '#DBDBDB');
  assert.equal(card.background, '#888888');
  assert.equal(card.font, 'Georgia');
  const undo = reverseEdit(state, difference(rows(state, before), before)).state;
  assert.equal(undo.boards[0].cards[0].topLine, '#D04247');
  setLevel(card, 'topLine', null);
  assert.equal(card.topLine, undefined);
  assert.equal(card.backgroundLevel, 'low');
  applyDesign(board, {});
  assert.equal(card.backgroundLevel, undefined);
  assert.equal(card.background, '#888888');
});

test('board export/import and local reload preserve appearance and ignore untrusted styles', () => {
  const state = workspace();
  const [board] = state.boards;
  applyDesign(board, palette());
  board.cards.push(applyDefaults(board, { type: 'note', id: 'n', title: 'Hola' }));
  for (const local of [true, false]) {
    const loaded = stateFromJSON(JSON.stringify(state), {local}).boards[0];
    assert.deepEqual(loaded.design, board.design);
    assert.equal(loaded.cards[0].font, 'Georgia');
    assert.equal(loaded.cards[0].topLineLevel, 'high');
    assert.equal(loaded.cards[0].textSize, 20);
  }
  const draft = palette();
  draft.levels.push(draft.levels[0], {id:'bad',color:'url(x)',name:'Prueba'}, null);
  draft.defaults.note = {font:'constructor', textSize: 900, background:'red', topLineLevel:'bad'};
  const safe = normalizeDesign(draft);
  assert.equal(safe.levels.length, 2);
  assert.equal(safe.defaults.note, undefined);
});

test('restored cards follow their current level, copies on other boards keep the last resolved color', () => {
  const state = workspace();
  const [board, other] = state.boards;
  applyDesign(board, palette());
  const card = applyDefaults(board, {type: 'note', id: 'a1', x: 1, y: 2});
  board.cards.push(card);
  saveTemplate(state, board, [card], 'Nota roja');
  archive(state, 'Nota', [], [card.id]);
  board.cards.pop();
  const changed = palette();
  changed.levels[0].color = '#FF0000';
  applyDesign(board, changed);
  restore(state, state.trash[0]);
  assert.equal(board.cards[0].topLine, '#FF0000');
  const [copy] = insertTemplate(state, other, state.templates[0], {x: 0, y: 0});
  assert.equal(copy.topLine, '#D04247');
  assert.equal(copy.topLineLevel, undefined);
  syncLevels(card);
  assert.equal(card.topLine, '#FF0000');
  assert.equal(card.topLineLevel, undefined);
});
