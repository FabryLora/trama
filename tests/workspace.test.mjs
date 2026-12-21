import test from 'node:test';
import assert from 'node:assert/strict';
import { rows, difference, reverseEdit, createWriter } from '../src/workspace-store.js';

const sample = () => ({version:1, active:'a',boards:[
  {id:'a',cards:[{id:'n',body:'first'},{id:'img',src:'blobs/a.png'}],connections:[{from:'n',to:'img'}]},
  {id:'b',cards:[],connections:[]},
]});

test('an edit keeps only the changed row and includes the final typing on redo', () => {
  const workspace=sample();
  const before=rows(workspace);
  workspace.boards[0].cards[0].body='s';
  const after=rows(workspace,before);
  const undo=difference(after,before);
  assert.deepEqual(undo.map(([k])=>k),['card:n']);
  workspace.boards[0].cards[0].body='second';
  const result=reverseEdit(workspace,undo);
  assert.deepEqual(result.state,sample());
  assert.deepEqual(reverseEdit(result.state,result.inverse).state,workspace);
});

test('undo and redo preserve moves, new boards, order and connections', () => {
  const workspace=sample();
  const before=rows(workspace);
  const [a]=workspace.boards;
  workspace.boards.push({id:'c',cards:a.cards.splice(0),connections:a.connections.splice(0)});
  a.cards.push({id:'sub',boardId:'c'});
  const {state,inverse}=reverseEdit(workspace,difference(rows(workspace,before),before));
  assert.deepEqual(state,sample());
  assert.deepEqual(reverseEdit(state,inverse).state,workspace);
});

test('queued edits commit in order, skip superseded snapshots and retry failed writes', async () => {
  const data=sample();
  let fail=true, release;
  const writes=[];
  const writer=createWriter(async patch=>{
    writes.push(patch);
    if(fail){fail=false;throw Error('disk');}
    if(writes.length===2) await new Promise(done=>{release=done;});
  });
  let snapshot=rows(data);
  writer.init(snapshot);
  function save(text) {
    data.boards[0].cards[0].body=text;
    snapshot=rows(data,snapshot);
    return writer.save(snapshot);
  }
  await assert.rejects(save('1'));
  const queue=save('1');
  await Promise.resolve();
  save('2');save('3');
  release();
  await queue;
  assert.deepEqual(writes.map(patch=>patch[0][1].body),['1','1','3']);
});
