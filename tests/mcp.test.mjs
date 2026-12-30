import test from 'node:test';
import assert from 'node:assert/strict';
import {buildProposal, readPage} from '../src/mcp-board.js';
import {stateFromJSON} from '../src/model.js';

function board() {
  return {id:'viaje',title:'Japón',description:'Abril',icon:'folder',parentId:null,connections:[],cards:[
    {id:'a',type:'note',title:'Antes',body:'Viajar',x:0,y:0,width:310,tone:'sand',folderPath:'PRIVATE'},
    {id:'b',type:'tasks',title:'Equipaje',x:0,y:300,width:320,tasks:[{text:'Pasaporte',done:true}]},
    {id:'c',type:'note',title:'Kioto',body:'Templos',x:600,y:300,width:320,tone:'sand'},
  ],frames:[{name:'Privado',members:['c'],locked:true,collapsed:false}]};
}
const measure = cards => new Map(cards.map(c => [c.id,190]));

test('MCP pages contain public content and reject stale reads', () => {
  const source = board();
  source.cards.push({id:'i',type:'image',src:'PRIVATE',sourceFile:{path:'PRIVATE'}},
    {id:'q',type:'form',questions:[{label:'Quién',kind:'text',answer:'PRIVATE'}],responses:['PRIVATE']});
  source.cards.push(...Array.from({length:41},(_,i)=>({id:'n'+i,type:'note',body:'Nota'})));
  const page = readPage(source,'r1',{});
  assert.doesNotMatch(JSON.stringify(page),/PRIVATE/);
  assert.equal(page.nextOffset,40);
  assert.throws(() => readPage(source,'r2',{offset:40,revision:'r1'}));
  assert.equal(readPage(source,'r1',{offset:40,revision:'r1'}).cards.length,6);
});

test('MCP preview never mutates the source and aliases survive frames, arrows and reload', () => {
  const base = board();
  const original = structuredClone(base);
  const patch = {
    summary:'Organizar viaje',
    cards:[{id:'a',title:'Inicio',items:['Museos'],append:true},{id:'b',items:['Tren'],append:true},
      {id:'gastos',type:'table',title:'Presupuesto',items:['Concepto|Yenes','Tren|450']},
      {id:'f',type:'form',title:'Encuesta',items:['texto|Nombre']},
      {id:'t',type:'tasks',title:'Preparación',items:['Pasaporte']},
      {id:'d',type:'deadline',title:'Salida',items:['2028-03-15','Noche']},
      {id:'link',type:'link',title:'Sitio',items:['https://example.org']},
      {id:'p',type:'palette',title:'Colores',items:['#F58F9F']},
      {id:'h',type:'heading',title:'Ruta'},
      {id:'code',type:'code',title:'Código',items:['hola']},
      {id:'s',type:'sheet',title:'Notas',items:['Destino: Kioto']},
      {id:'note',type:'note',title:'Detalle',items:['Inicio']},
      {id:'audio',type:'audio',title:'Entrevista'}],
    frames:[{name:'Inicio',members:['a','gastos']},{name:'Fin',members:['f','b']}],
    arrows:[{from:'gastos',to:'f',label:'Siguiente',thickness:3,tipSize:15,color:'#557799'}]
  };
  const plan = buildProposal(base,patch,measure);
  assert.deepEqual(base,original);
  assert.equal(plan.cards[0].body,'Viajar\n\nMuseos');
  assert.equal(plan.cards[1].tasks[0].done,true);
  assert.equal(plan.cards[1].tasks.length,2);
  assert.equal(plan.connections[0].from,plan.aliases.gastos);
  assert.equal(plan.connections[0].to,plan.aliases.f);
  assert.equal(plan.frames[1].members[1],plan.aliases.gastos);
  assert.equal(plan.added.length,11);
  const updated = {...base,cards:plan.cards,frames:plan.frames,connections:plan.connections};
  const restored = stateFromJSON(JSON.stringify({version:1,active:base.id,boards:[updated]}),{local:true}).boards[0];
  assert.deepEqual(restored.frames,plan.frames);
  assert.deepEqual(restored.connections,plan.connections);
  for (const card of plan.added) assert.deepEqual(restored.cards.find(c=>c.id===card.id),card);
  const arrow = buildProposal(updated,{summary:'Ajuste',arrows:[{from:plan.aliases.gastos,to:plan.aliases.f,label:'Luego'}]},measure);
  assert.equal(arrow.connections.length,1);
  assert.equal(arrow.connections[0].label,'Luego');
  assert.equal(arrow.connections[0].thickness,3);
});

test('invalid MCP operations fail as a unit and protect locked frames',()=>{
  const original = board();
  for (const data of [
    {cards:[{id:'c',title:'No'}]},
    {frames:[{name:'A',members:['a','c']}]},
    {frames:[{name:'A',members:['a','a']}]},
    {arrows:[{from:'a',to:'c'}]},
    {arrows:[{from:'a',to:'a'}]},
    {arrows:[{from:'a',to:'other'}]},
    {cards:[{id:'a',type:'code',items:['No']}]},
    {cards:[{id:'a',background:'url(file://local)'}]},
    {cards:[{id:'z',type:'link',items:['file:///etc']}]},
    {cards:[{id:'z',type:'table',items:['a|b','c']}]},
  ]) {
    const copy = structuredClone(original);
    assert.throws(()=>buildProposal(copy,{summary:'Cambio',...data},measure));
    assert.deepEqual(copy,original);
  }
});
