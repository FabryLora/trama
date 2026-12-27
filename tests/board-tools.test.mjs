import test from 'node:test';
import assert from 'node:assert/strict';
import { colorGroups } from '../src/color-palette.js';
import { rows, difference, reverseEdit } from '../src/workspace-store.js';

// The renderer registers sprite observers at import time, even for text-only boards.
globalThis.document = new EventTarget();
globalThis.ResizeObserver = class {};
const { sidebar } = await import('../src/views.js');
const { chatContext } = await import('../src/board-chat.js');
const { commonStyle, changeShared, sharedOptions } = await import('../src/shared-options.js');

test('nested boards are traversed in parent order with a distinct depth and escaped path', () => {
  const boards = [
    ['root',null],['a','root'],['b','root'],['deep','nested'],['nested','a'],['other',null],
  ].map(([id,parentId]) => ({ id, parentId, icon:'folder', title:id + '<' }));
  const markup = sidebar(boards,'deep');
  assert.deepEqual(Array.from(markup.matchAll(/data-board="(\w+)"\s+data-depth="(\d+)"/g), m => m.slice(1)), [
    ['root','0'],['a','1'],['nested','2'],['deep','3'],['b','1'],['other','0'],
  ]);
  assert.match(markup,/aria-current="page" title="root&lt; › a&lt; › nested&lt; › deep&lt;"/);
  assert.equal((markup.match(/aria-current=/g) || []).length,1);
});

test('chat refreshes its limited read-only context without leaking files, answers or locked cards', () => {
  const board = {
    title:'Viaje', design:{ levels:[{id:'urgent',name:'Urgente',color:'#DB424E'}] },
    cards:[
      {id:'a', title:'Plan', type:'note', body:'Tokio', topLineLevel:'urgent', folderPath:'SECRET'},
      {id:'b', title:'Billetes', type:'image', src:'SECRET',sourceFile:{path:'SECRET'}},
      {id:'c', title:'Encuesta',type:'form',questions:[{label:'Destino',kind:'text',answer:'SECRET'}], responses:['SECRET']},
      {id:'d', type:'note',body:'SECRET'},
    ],
    frames:[{name:'SECRET',locked:true,members:['d']}],
    connections:[{from:'a',to:'b',label:'Ver'}, {from:'a',to:'d',label:'SECRET'}],
  };
  const before = structuredClone(board);
  const first = chatContext(board,[]);
  assert.deepEqual(board,before);
  assert.doesNotMatch(first.context,/SECRET/);
  assert.equal(first.count,3);
  const data = JSON.parse(first.context);
  assert.equal(data.cards[0].topLine.name,'Urgente');
  assert.deepEqual(data.connections,[{from:1,to:2,label:'Ver'}]);
  board.cards[0].body = 'Kioto';
  const selected = chatContext(board,['a']);
  assert.equal(selected.count,1);
  assert.match(selected.context,/Kioto/);
  assert.doesNotMatch(selected.context,/Tokio|Billetes|Encuesta/);
  assert.equal(JSON.parse(selected.context).selection,true);
  board.cards[0].body = 'a'.repeat(10000);
  assert.ok(chatContext(board,[]).partial);
});

test('common fields distinguish mixed and default styles, keep individual heights and undo together', () => {
  const cards = [{id:'a', type:'image',width:250,frameHeight:205,font:'Arial'}, {id:'b',type:'note',width:300}];
  const state = {version:1, active:'one', boards:[{id:'one', cards}]};
  const initial = structuredClone(state);
  const snapshot = rows(state);
  assert.equal(commonStyle(cards).font,null);
  assert.equal(commonStyle(cards).background,undefined);
  assert.doesNotMatch(sharedOptions(cards), /titleFont|hideDone|playback/);
  changeShared(cards,'width','400');
  assert.deepEqual(cards.map(c => c.width), [400,400]);
  assert.deepEqual(cards.map(c => c.frameHeight), [205,undefined]);
  changeShared(cards,'titleFont','Georgia');
  assert.ok(cards.every(card => !card.titleFont));
  const patch = difference(rows(state,snapshot),snapshot);
  assert.deepEqual(reverseEdit(state,patch).state,initial);
});

test('type-specific controls only change the shared setting and preserve per-card fields', () => {
  const tasks = [{type:'tasks',tasks:[]},{type:'tasks',hideDone:true,tasks:[{done:true,text:'Ir'}]}];
  assert.match(sharedOptions(tasks),/data-shared="hideDone"/);
  changeShared(tasks,'hideDone','true');
  assert.ok(tasks.every(c => c.hideDone));
  assert.equal(tasks[1].tasks[0].text,'Ir');
  const sprites = [2,4].map(columns => ({type:'spritesheet',slice:{columns, fps:10}}));
  changeShared(sprites,'fps','25');
  changeShared(sprites,'playback','bounce');
  assert.deepEqual(sprites.map(c => c.slice),[2,4].map(columns => ({columns,fps:25,playback:'bounce'})));
  const deadlines = [true,false].map(done => ({type:'deadline',done}));
  changeShared(deadlines,'date','2028-01-09');
  assert.deepEqual(deadlines.map(c => c.date),['2028-01-09','2028-01-09']);
  assert.deepEqual(deadlines.map(c => c.done),[true,false]);
});

test('both palette groups expose 24 distinct named preset colors', () => {
  const colors = colorGroups.flatMap(([,items]) => items.map(([,hex]) => hex));
  assert.equal(new Set(colors).size,24);
  assert.ok(colors.every(hex => /^#[A-F0-9]{6}$/.test(hex)));
});
