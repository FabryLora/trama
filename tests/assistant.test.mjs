import test from 'node:test';
import assert from 'node:assert/strict';
import { arrangePlan, boardFromPlan } from '../src/board-plan.js';
import { stateFromJSON } from '../src/model.js';
import { difference, reverseEdit, rows } from '../src/workspace-store.js';

const plan = {
  title: 'Viaje a Japón', description: '10 días',
  sections: [
    { title: 'Plan', cards: [
      { type: 'nota', title: 'Tokio', items: ['Asakusa', 'Shibuya'] },
      { type: 'tareas', title: 'Antes de salir', items: ['Verificar reservas', 'Preparar equipaje'] },
    ] },
    { title: 'Recursos', cards: [
      { type: 'ficha', title: 'Transporte', items: ['Salida: 10:30', 'Llegada: 12:00'] },
      { type: 'fecha', title: 'Vuelo', items: ['2028-06-01', 'Confirmar horario'] },
      { type: 'enlace', title: 'Mapa', items: ['https://example.org/map'] },
      { type: 'paleta', title: 'Colores', items: ['#abcdef', '#999999'] },
    ] },
  ],
};

test('local plan becomes editable native cards, survives save and can be undone as one edit', () => {
  const state = { version: 1, active: null, boards: [] };
  const before = rows(state);
  const board = boardFromPlan(plan, 'Usá https://example.org/map');
  const heights = new Map(board.cards.map(card => [card.id, 130]));
  arrangePlan(board, heights);
  assert.deepEqual(board.cards.map(card => card.type), ['note', 'tasks', 'sheet', 'deadline', 'link', 'palette']);
  assert.equal(board.cards[2].fields[0].value, '10:30');
  assert.equal(board.cards[1].tasks[1].done, false);
  assert.equal(board.cards[1].y, 154);
  assert.equal(board.cards[2].x, 380);
  state.active = board.id;
  state.boards.push(board);
  const reloaded = stateFromJSON(JSON.stringify(state), {local: true});
  assert.deepEqual(reloaded, state);
  const undo = reverseEdit(state, difference(rows(state, before), before));
  assert.deepEqual(undo.state.boards, []);
  assert.deepEqual(reverseEdit(undo.state, undo.inverse).state, state);
});

test('model cannot supply HTML fields, local paths, extra card types or unrequested links', () => {
  const unsafe = { sections: [{ cards: [
    { type: 'nota', id: 'bad', title: 'A', bodyHtml: '<b>test</b>', items: ['<img>'], folderPath: 'C:\\test' },
    { type: 'enlace', items: ['https://example.org/invented'] },
    { type: 'enlace', items: ['file:///data'] },
    { type: 'image', items: ['unexpected'] },
    { type: 'fecha', items: ['Día 1', 'Viajar'] },
  ] }] };
  const { cards } = boardFromPlan(unsafe, '');
  assert.equal(cards.length, 2);
  assert.notEqual(cards[0].id, 'bad');
  assert.equal(cards[0].body, '<img>');
  assert.equal(cards[0].bodyHtml, undefined);
  assert.equal(cards[0].folderPath, undefined);
  assert.equal(cards[1].type, 'note');
  assert.throws(() => boardFromPlan({sections: [{cards: [null]}]}, ''), /tarjetas/);
});

test('layout stacks additional sections below the shortest column with room for frame controls', () => {
  const board = boardFromPlan({sections:Array(8).fill(plan.sections[0])}, '');
  assert.equal(board.frames.length, 6);
  const heights = new Map(board.cards.map(card => [card.id, 100]));
  heights.set(board.cards[0].id, 450);
  arrangePlan(board, heights);
  assert.equal(board.cards[6].x, 380);
  assert.ok(board.cards[6].y > board.cards[3].y + 170);
  assert.equal(new Set(board.frames.flatMap(frame => frame.members)).size, board.cards.length);
});
