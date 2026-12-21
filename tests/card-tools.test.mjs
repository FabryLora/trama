import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPastedText } from '../src/note-text.js';
import { boardIcons, cloneSelection, stateFromJSON } from '../src/model.js';

test('paste strips Word tabs, including indents, and keeps deliberate line breaks', () => {
  assert.equal(cleanPastedText('\tTítulo\r\n\t\tUno\t  Dos\t\r\n\r\n  Tres'), 'Título\nUno Dos\n\n  Tres');
  assert.equal(cleanPastedText('A\u00a0B\u2028C\u200b'), 'A B\nC');
});

test('card copies get new IDs and retain only connections within the group', () => {
  const cards = [{ id: '1', x: 10, y: -20, tasks: [{ text: 'A' }] }, { id: '2', x: -60, y: 0 }];
  const connections = [{ from: '1', to: '2', label: 'Paso 1' }, { from: '2', to: '3' }];
  const { copies, edges } = cloneSelection(cards, connections, 80, 60);
  assert.deepEqual(copies.map(c => [c.x, c.y]), [[90,40],[20,60]]);
  assert.notEqual(cards[0].id, copies[0].id);
  assert.deepEqual(edges, [{ from: copies[0].id, to: copies[1].id, label: 'Paso 1' }]);
  copies[0].tasks[0].text = 'B';
  assert.equal(cards[0].tasks[0].text, 'A');
});

test('board icon, title font and folder persist locally, imported files cannot link local folders', () => {
  const iconImage = 'blobs/' + '5'.repeat(64) + '.png';
  const folderPath = 'C:\\Proyectos\\Diseño';
  const board = { id:'b', title:'Arte', icon:'gamepad', iconImage, cards:[
    { id:'n', type:'note', title:'A', titleFont:'Consolas', folderPath },
    { id:'k', type:'note', titleFont:'arbitrary()' },
  ]};
  const source = JSON.stringify({version:1,active:'b',boards:[board]});
  const [local] = stateFromJSON(source, {local:true}).boards;
  assert.ok(boardIcons.includes(local.icon));
  assert.equal(local.iconImage, iconImage);
  assert.equal(local.cards[0].folderPath, folderPath);
  assert.equal(local.cards[0].titleFont, 'Consolas');
  assert.equal(local.cards[1].titleFont, undefined);
  const [imported] = stateFromJSON(source).boards;
  assert.equal(imported.cards[0].folderPath, undefined);
  assert.equal(imported.iconImage, undefined);
  assert.equal(imported.cards[0].titleFont, 'Consolas');
});
