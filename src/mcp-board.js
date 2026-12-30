import { applyDefaults, cardLimit, color, connectionStyle, uid, validDate, taskLimit, fieldLimit, webUrl } from './model.js';
import { cardContent } from './board-plan.js';
import { positionChanges } from './board-edit.js';
import { columnLimit, questionLimit } from './data-cards.js';

function check(ok, message) {
  if (!ok) throw Error(message);
}

function text(value, limit, empty = false) {
  check(typeof value === 'string' && value.length <= limit && (empty || value.trim()), 'Texto vacío o demasiado largo. Máximo ' + limit + '.');
  return value;
}

function list(value, limit) {
  check(Array.isArray(value) && value.length <= limit,'Lista inválida. Máximo ' + limit + ' elementos.');
  return value;
}

function integer(n, min, max) {
  check(Number.isInteger(n) && n >= min && n <= max,'Número fuera de rango (' + min + ' a ' + max + ').');
  return n;
}

function paint(value) {
  check(color(value),'Usá un color #RRGGBB.');
  return color(value);
}

// Only user-visible text and layout. Never include local paths, HTML, response data or media.
export function describeCard(card) {
  const {id,type,title,x,y,width,frameHeight,background,topLine,body,tasks,rows,fields,questions,date,done,colors,language} = card;
  const task = t => ({text:t.text, done:t.done});
  return {id,type,title,x,y,width,frameHeight,background,topLine,body,date,done,colors,language,
    tasks:tasks?.map(t => ({...task(t),subtasks:t.subtasks?.map(task)})),
    rows,fields,questions:questions?.map(q => ({label:q.label,kind:q.kind})),
    url:type === 'link' ? card.url : undefined, color:type === 'heading' ? card.color : undefined,
  };
}

export function readPage(board, revision, args) {
  const offset = integer(args.offset ?? 0,0,board.cards.length);
  check((!offset && !args.revision) || args.revision === revision,'El tablero cambió. Volvé a leer desde el inicio.');
  const cards = [];
  let length = 0;
  for (const raw of board.cards.slice(offset,offset+40)) {
    const card = describeCard(raw);
    length += JSON.stringify(card).length;
    if (length > 25000 && cards.length) break;
    cards.push(card);
  }
  const end = offset + cards.length;
  return {revision, title:board.title, description:board.description, total:board.cards.length,
    cards, nextOffset:end < board.cards.length ? end : null,
    frames:(board.frames || []).filter(f => f.members.some(id => cards.some(c => c.id === id))),
    arrows:board.connections.filter(edge => cards.some(c => c.id === edge.from))};
}

const kinds = {note:'nota', tasks:'tareas', sheet:'ficha', deadline:'fecha', table:'tabla',
  form:'formulario', palette:'paleta', link:'enlace', audio:'audio'};

function writeItems(card, values, append) {
  const items = list(values,60).map(v => text(v,30000,true));
  check(items.length && items.some(v => v.trim()),'Falta contenido.');
  if (['note','code'].includes(card.type)) {
    const body = items.join(card.type === 'code' ? '\n' : '\n\n');
    card.body = text(append && card.body ? card.body + '\n\n' + body : body,card.type === 'note' ? 12000 : 30000);
    if (append && card.bodyHtml) {
      const safe = body.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>');
      card.bodyHtml = text(card.bodyHtml + '<div>' + safe + '</div>',100000);
    } else delete card.bodyHtml;
    return;
  }
  if (card.type === 'deadline') {
    check(!append && validDate(items[0]),'Indicá una fecha AAAA-MM-DD válida.');
    card.date = items[0];
    if (items.length > 1) card.body = text(items.slice(1).join('\n'),1000,true);
    return;
  }
  if (card.type === 'table') {
    const rows = items.map(line => line.split('|').map(cell => text(cell.trim(),500,true)));
    const width = append ? card.rows[0].length : rows[0].length;
    check(width <= columnLimit && rows.every(row => row.length === width),'Cada fila debe tener la misma cantidad de columnas (hasta 12).');
    card.rows = append ? card.rows.concat(rows) : rows;
    check(card.rows.length >= 2 && card.rows.length <= 61,'Incluí encabezados y entre 1 y 60 filas.');
    return;
  }
  if (card.type === 'palette') {
    card.colors = list([...(append ? card.colors : []),...items.map(paint)],8);
    return;
  }
  if (card.type === 'link') {
    check(!append && items.length === 1 && /^https:\/\//i.test(items[0]) && items[0].length <= 3000,'Indicá una URL HTTPS.');
    const url = webUrl(items[0]);
    check(url,'Enlace inválido.');
    delete card.preview;
    card.url = text(url,3000);
    return;
  }
  check(['form','sheet','tasks'].includes(card.type),'En esta tarjeta podés editar el título, el estilo y la posición.');
  for (const item of items) text(item,card.type === 'tasks' ? 220 : card.type === 'form' ? 180 : 561);
  if (card.type === 'sheet') {
    check(items.every(item => item.slice(item.indexOf(':')+1).trim().length <= 500),'Cada valor de ficha admite hasta 500 caracteres.');
  }
  const content = cardContent(kinds[card.type],items,'');
  check(content?.type === card.type,'Usá Campo: valor para cada fila de la ficha.');
  if (card.type === 'form') {
    check(!card.questions?.length || append,'Usá append para mantener las preguntas y sus respuestas.');
    card.questions = list([...(card.questions || []),...content.questions],questionLimit);
    card.responses ??= [];
  } else if (card.type === 'sheet') {
    card.fields = list([...(append ? card.fields : []),...content.fields],fieldLimit);
  } else {
    const prior = new Map();
    for (const task of card.tasks || []) {
      if (!prior.has(task.text)) prior.set(task.text,[]);
      prior.get(task.text).push(task);
    }
    card.tasks = append ? card.tasks.concat(content.tasks) :
      content.tasks.map(t => prior.get(t.text)?.shift() || t);
    check(card.tasks.length <= taskLimit,'La lista admite hasta 150 tareas.');
  }
}

export function buildProposal(board, args, measure, newId = uid) {
  const summary = text(args.summary,200);
  const originals = new Map(board.cards.map(c => [c.id,c]));
  const locked = new Set(board.frames?.filter(f => f.locked).flatMap(f => f.members));
  const claimed = new Set(), moved = new Set(), changed = new Set(), aliases = new Map();
  const positioned = new Set();
  const cards = board.cards.map(c => ({...c}));
  const index = new Map(cards.map(c => [c.id,c]));
  const auto = [], added = [], groups = [], arrows = [];
  function resolve(key) {
    const id = aliases.get(key) || key;
    check(index.has(id),'Tarjeta inexistente. Volvé a leer el tablero.');
    check(!locked.has(id),'La propuesta toca un marco bloqueado.');
    return id;
  }
  for (const raw of list(args.cards ?? [],60)) {
    const key = text(raw?.id,100);
    check(!/^\s|\s$/.test(key),'El ID no puede empezar ni terminar con espacios.');
    check(!['__proto__','constructor','prototype'].includes(key),'Identificador reservado.');
    check(!changed.has(key),'ID de tarjeta repetido.');
    changed.add(key);
    let card = index.get(key);
    if (!card) {
      check(Object.hasOwn(kinds,raw.type) || ['code','heading'].includes(raw.type),'Para crear una tarjeta indicá un tipo admitido.');
      const type = raw.type;
      card = {id:newId(), type, title:'', width:320, x:0,y:0};
      if (type === 'note') card.tone = 'sand';
      if (type === 'heading') card.color = '#B45C44';
      if (type === 'deadline') Object.assign(card,{body:'',done:false});
      if (type === 'code') card.language = '';
      if (type === 'audio') card.src = '';
      applyDefaults(board,card);
      cards.push(card);
      aliases.set(key,card.id);
      index.set(card.id,card);
      added.push(card);
      if (raw.x === undefined) auto.push(card);
      if (!['heading','audio'].includes(type)) check(raw.items,'Falta items en una tarjeta nueva.');
    } else {
      resolve(key);
      check(!raw.type || raw.type === card.type,'Para editar conservá el tipo original.');
    }
    if (raw.title !== undefined && raw.title !== card.title) {
      check(!['board','carousel'].includes(card.type),'El título depende de otra tarjeta.');
      card.title = text(raw.title,160,true);
      delete card.titleHtml;
    }
    if (card.type === 'heading') check(card.title.trim(),'El encabezado necesita un título.');
    if (raw.items !== undefined) {
      writeItems(card,raw.items,Boolean(raw.append && originals.has(key)));
    }
    if (raw.width !== undefined) card.width = integer(raw.width,150,1200);
    if (raw.x !== undefined || raw.y !== undefined) {
      positioned.add(card.id);
      card.x = integer(raw.x,-1000000,1000000);
      card.y = integer(raw.y,-1000000,1000000);
    }
    for (const field of ['background','topLine']) if (raw[field] !== undefined) {
      card[field] = paint(raw[field]);
      delete card[field+'Level'];
    }
  }
  check(cards.length <= cardLimit,'El tablero llegó a su límite de tarjetas.');
  for (const raw of list(args.frames ?? [],20)) {
    const members = list(raw?.members,100).map(resolve);
    check(members.length,'El marco necesita tarjetas.');
    for (const id of members) {
      check(!positioned.has(id),'El marco calcula las posiciones. Omití x e y para sus miembros.');
      check(!moved.has(id),'Cada tarjeta puede pertenecer a un solo marco.');
      moved.add(id);
    }
    groups.push({name:text(raw.name,64),members,locked:false,collapsed:false});
  }
  const frames = (board.frames || []).map(f => ({...f,members:f.members.filter(id => !moved.has(id))}))
    .filter(f => f.members.length).concat(groups);
  const connections = [...board.connections];
  for (const raw of list(args.arrows ?? [],100)) {
    const from = resolve(raw?.from), to = resolve(raw?.to);
    const key = JSON.stringify([from,to]);
    check(from !== to && !claimed.has(key),'Flecha circular o repetida.');
    claimed.add(key);
    const i = connections.findIndex(c => c.from === from && c.to === to);
    const edge = { ...connections[i], from, to };
    if (raw.color !== undefined) edge.color = paint(raw.color);
    if (raw.label !== undefined) edge.label = text(raw.label,120,true).replace(/\s+/g,' ').trim();
    if (raw.thickness !== undefined) edge.thickness = integer(raw.thickness,1,10);
    if (raw.tipSize !== undefined) edge.tipSize = integer(raw.tipSize,1,28);
    if (i < 0) connections.push({from,to,...connectionStyle(edge)});
    else connections[i] = edge;
    arrows.push({before:board.connections[i],after:connections[i < 0 ? connections.length-1 : i]});
  }
  const additions = auto.filter(c => !moved.has(c.id));
  const block = [...moved].map(id => index.get(id)).concat(additions);
  const affected = new Set([...moved,...changed,...added.map(c => c.id),...arrows.flatMap(a => [a.after.from,a.after.to])]);
  const heights = measure(cards.filter(c => affected.has(c.id)),board.design);
  if (block.length) {
    positionChanges({cards,additions,moved,groups},heights);
  }
  const edits = cards.filter(c => originals.has(c.id) && (changed.has(c.id) || moved.has(c.id)))
    .map(c => ({before:originals.get(c.id),after:c}))
    .filter(({before,after}) => JSON.stringify(before) !== JSON.stringify(after));
  check(added.length || edits.length || arrows.length || groups.length,'La propuesta no contiene cambios.');
  return {summary, cards, frames, connections, added, edits, arrows, groups, heights, aliases:Object.fromEntries(aliases)};
}
