import test from 'node:test';
import assert from 'node:assert/strict';
import { alignment } from '../src/alignment.js';
import { boardContext, positionChanges, proposeChanges } from '../src/board-edit.js';
import { boardFromPlan } from '../src/board-plan.js';
import { grid, question, submitAnswers, validAudio } from '../src/data-cards.js';
import { stateFromJSON } from '../src/model.js';
import { difference, reverseEdit, rows } from '../src/workspace-store.js';

const board = {
  id:'trip', title:'Japón', cards:[
    { id:'tokyo', type:'note', title:'Tokio', body:'Parques', bodyHtml:'<b>Parques</b>', x:0, y:0, width:300 },
    { id:'list', type:'tasks', title:'Equipaje', tasks:[{ text:'Ropa',done:false,subtasks:[{text:'Medias',done:false}] }], x:360,y:0,width:300 },
    { id:'locked', type:'note', title:'Secreto', body:'Privado', x:760,y:0,width:300 },
  ], frames:[{ name:'Reservas', locked:true, members:['locked'] }, { name:'Viejo', members:['tokyo'] }],
  connections:[{from:'tokyo',to:'list'}], design:{ defaults:{table:{topLine:'#FF0000'}} },
};
const additions = [
  { type:'tabla', title:'Costo', items:['Lugar|Importe','Tokio|0'] },
  { type:'formulario', title:'Opinión', items:['texto|Nombre','casilla|¿Volverías?'] },
  { type:'audio',title:'Grabación',items:['audio'],src:'file:///secret' },
];

test('only scoped plain text and temporary identifiers reach Ollama', () => {
  const source = { ...board, cards:[...board.cards, {
    type:'form',id:'hidden-id',questions:[question('Nombre','text','PERSONAL')],
    responses:[[{label:'name',value:'PRIOR'}]],folderPath:'PATH',src:'FILE',title:'Viajeros',
  }] };
  const scope = boardContext(source);
  assert.equal(scope.count,3);
  assert.doesNotMatch(scope.context,/Secreto|Privado|hidden-id|PERSONAL|PRIOR|PATH|FILE|<b>/);
  const selected = boardContext(source,['list']);
  assert.equal(selected.count,1);
  assert.equal(selected.refs.get(1).card.id,'list');
  assert.doesNotMatch(selected.context,/Tokio/);
  assert.throws(() => proposeChanges(source,selected,{groups:[{ids:[2,99]}]},''),/cambios aplicables/);
});

test('preview, regroup, apply and undo preserve originals, frame locks, tasks and connections', () => {
  const original = structuredClone(board);
  const proposal = proposeChanges(board,boardContext(board),{
    additions, edits:[
      {id:1,action:'agregar',items:['<img>']},
      {id:2,action:'actualizar',items:['1|hecha|Equipaje']},
      {id:2,action:'agregar',items:['Cargador']},
      {id:3,action:'renombrar',title:'Ignorar'},
    ], groups:[{title:'Salidas',ids:[2,1,3,1]},{title:'Omitido',ids:[2]}],
  },'');
  positionChanges(proposal,new Map([['list',330]]));
  assert.deepEqual(board,original);
  assert.deepEqual(proposal.frames[1].members,['list','tokyo']);
  assert.equal(proposal.frames.length,2);
  assert.deepEqual(proposal.frames[0],board.frames[0]);
  assert.equal(proposal.cards[0].y,354);
  assert.ok(proposal.cards[0].x>1060);
  assert.match(proposal.cards[0].bodyHtml,/&lt;img&gt;/);
  assert.equal(proposal.cards[1].tasks[0].subtasks[0].done,true);
  assert.equal(proposal.cards[1].tasks[1].text,'Cargador');
  assert.equal(proposal.cards[2].title,'Secreto');
  assert.equal(proposal.cards[3].topLine,'#FF0000');
  assert.equal(proposal.cards[5].src,'');
  const state = {version:1,active:board.id,boards:[{...board,cards:proposal.cards,frames:proposal.frames}]};
  const before = rows({...state,boards:[board]});
  const undone = reverseEdit(state,difference(rows(state,before),before));
  assert.deepEqual(undone.state.boards[0],original);
  assert.deepEqual(reverseEdit(undone.state,undone.inverse).state,state);
});

test('partial notes cannot be overwritten and identifiers cannot escape the context', () => {
  const long = {...board,cards:[{...board.cards[0],body:'a'.repeat(5000)}]};
  const scope = boardContext(long);
  assert.ok(scope.partial);
  assert.throws(() => proposeChanges(long,scope,{edits:[{id:1,action:'reemplazar',items:['Truncado']}]},''),/cambios aplicables/);
  assert.throws(() => proposeChanges(board,boardContext(board),{edits:[{id:'list',action:'renombrar',title:'Falso'}]},''),/cambios aplicables/);
});

test('tables, form drafts and saved answers, and local audio survive reload', () => {
  const b = boardFromPlan({sections:[{cards:additions}]},'');
  const [table,form,audio] = b.cards;
  assert.deepEqual(table.rows,[['Lugar','Importe'],['Tokio','0']]);
  assert.deepEqual(grid([['A','B'],['1']]),[['A','B'],['1','']]);
  form.questions[0].answer='Lucía';
  form.questions[1].answer=true;
  assert.ok(submitAnswers(form));
  form.questions[0].label='Otro nombre';
  form.questions[0].answer='Pendiente';
  assert.equal(form.responses[0][0].label,'Nombre');
  assert.equal(form.responses[0][1].value,'Sí');
  audio.src='media/12345678-abcd-1234-5678-123456789012.wav';
  const json=JSON.stringify({version:1,active:b.id,boards:[b]});
  assert.deepEqual(stateFromJSON(json,{local:true}).boards[0],b);
  assert.equal(stateFromJSON(json).boards[0].cards[2].src,'');
  assert.equal(validAudio('media/../local.wav',true),'');
  assert.equal(validAudio('data:audio/mpeg;base64,YWJj',false),'data:audio/mpeg;base64,YWJj');
  const updated = proposeChanges(b,boardContext(b),{edits:[
    {id:1,action:'agregar',items:['Osaka|1']},
    {id:2,action:'agregar',items:['fecha|Inicio']},
  ]},'');
  assert.equal(updated.cards[0].rows.length,3);
  assert.equal(updated.cards[1].questions[2].kind,'date');
  assert.equal(updated.cards[1].questions[0].answer,'Pendiente');
  assert.deepEqual(updated.cards[1].responses,form.responses);
});

test('alignment uses edges and centers, scales tolerance with zoom and moves a group as one box', () => {
  const a={x:0,y:0,width:100,height:70};
  const snap=alignment([a],[{x:200,y:100,width:120,height:80}]);
  assert.equal(snap(99,97,1).dx,100);
  assert.equal(snap(99,97,1).dy,100);
  assert.equal(snap(206,105,1).dx,210);
  assert.equal(snap(206,105,2).dx,206);
  assert.equal(snap(95,0,.5).dx,100);
  const group=alignment([a,{...a,x:200}],[{...a,x:500}]);
  assert.equal(group(198,0,1).dx,200);
  assert.equal(group(150,0,1).x,undefined);
});
