import { boardFromPlan, cardContent, arrangePlan } from './board-plan.js';
import { applyDefaults, cardLabels, cardLimit, fieldLimit, taskLimit, validDate } from './model.js';
import { columnLimit, rowLimit, questionLimit } from './data-cards.js';

const list = (value, limit) => Array.isArray(value) ? value.slice(0, limit) : [];
const text = (s, limit) => typeof s === 'string' ? s.trim().slice(0, limit) : '';
const types = { note: 'nota', tasks: 'tareas', sheet: 'ficha', deadline: 'fecha', table: 'tabla',
  form: 'formulario', code: 'código', palette: 'paleta', link: 'enlace' };

function describe(card) {
  const detail = {};
  if (card.body) detail.body = card.body;
  if (card.date) Object.assign(detail, { date:card.date, done:card.done });
  if (card.tasks) detail.tasks = card.tasks.map(t => ({ text:t.text, done:t.done,
    subtasks:t.subtasks?.map(sub => ({text:sub.text, done:sub.done})) }));
  if (card.fields) detail.fields = card.fields.map(f => [f.name,f.value]);
  if (card.rows) detail.rows = card.rows;
  if (card.questions) detail.questions = card.questions.map(q => [q.label, q.kind]);
  if (card.colors) detail.colors = card.colors;
  return detail;
}

// Requests use short, temporary ids. Never serialize a card or a whole board to the model.
export function boardContext(board, selection = []) {
  const selected = new Set(selection);
  const frames = new Map();
  for (const frame of board.frames || []) for (const id of frame.members) frames.set(id, frame);
  const targets = board.cards.filter(c => (!selected.size || selected.has(c.id)) && !frames.get(c.id)?.locked);
  const cards = [], refs = new Map();
  let space = 14500;
  const budget = Math.max(80, Math.min(2800, Math.floor(space / targets.length) - 115));
  for (const card of targets.slice(0,80)) {
    const id = cards.length + 1;
    const entry = { id, type: types[card.type] || cardLabels[card.type], title:card.title,
      frame:frames.get(card.id)?.name, x:card.x, y:card.y };
    const detail = describe(card);
    const data = JSON.stringify(detail);
    const partial = data.length > budget;
    const item = partial ? { ...entry, fragmento:data.slice(0,budget) } : { ...entry, ...detail };
    space -= JSON.stringify(item).length + 1;
    if (space < 0) break;
    refs.set(id, {card, partial});
    cards.push(item);
  }
  const context = JSON.stringify({ title:board.title, description:board.description, cards });
  return { context, refs, count: cards.length, total:targets.length, partial: cards.some(c => c.fragmento) };
}

function modifyCard(card, partial, edit) {
  const next = { ...card };
  const title = text(edit.title,160);
  if (title && title !== card.title && !['board','carousel'].includes(card.type)) {
    next.title = title;
    delete next.titleHtml;
  }
  if (edit.action === 'renombrar') return next;
  const append = edit.action === 'agregar';
  if (!append && (partial || !['reemplazar','actualizar'].includes(edit.action))) return;
  const items = list(edit.items,20).map(v => text(v,1000)).filter(Boolean);
  if (!items.length) return;
  if (edit.action === 'actualizar') {
    if (card.type === 'deadline' && validDate(items[0])) {
      next.date = items[0];
      return next;
    }
    if (card.type !== 'tasks') return;
    next.tasks = card.tasks.slice();
    for (const change of items) {
      const [index,status,...parts] = change.split('|').map(v => v.trim());
      const i = Number(index) - 1;
      const task = next.tasks[i];
      const value = parts.join('|');
      if (!['hecha','pendiente','igual'].includes(status) || value.length > 220) return;
      if (i === next.tasks.length && value && i < taskLimit) {
        next.tasks.push({ text:value, done:status === 'hecha' });
        continue;
      }
      if (!task) return;
      const updated = { ...task, text:value || task.text };
      if (status !== 'igual') {
        updated.done = status === 'hecha';
        if (task.subtasks) updated.subtasks = task.subtasks.map(t => ({...t, done:updated.done}));
      }
      next.tasks[i] = updated;
    }
    return next;
  }
  if (['note','deadline','code'].includes(card.type)) {
    const body = items.join(card.type === 'code' ? '\n' : '\n\n');
    next.body = append && card.body ? card.body + '\n\n' + body : body;
    if (next.body.length > ({note:12000,deadline:1000,code:30000})[card.type]) return;
    if (next.body !== card.body) {
      if (append && card.bodyHtml) {
        next.bodyHtml = card.bodyHtml + '<div>' + body.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>') + '</div>';
      } else delete next.bodyHtml;
    }
  } else if (card.type === 'table') {
    const rows = items.map(row => row.split('|').map(c => c.trim()));
    if (append && rows[0].join('|') === card.rows[0].join('|')) rows.shift();
    next.rows = append ? card.rows.concat(rows) : rows;
    const width = next.rows[0]?.length;
    if (!width || width > columnLimit || next.rows.length < 2 || next.rows.length > rowLimit + 1 ||
      next.rows.some(row => row.length !== width || row.some(cell => cell.length > 500))) return;
  } else if (card.type === 'tasks' && append) {
    const seen = new Set(card.tasks.map(t => t.text.toLowerCase()));
    const additions = items.filter(v => !seen.has(v.toLowerCase()) && v.length <= 220);
    next.tasks = card.tasks.concat(additions.map(value => ({ text:value, done:false })));
    if (next.tasks.length > taskLimit) return;
  } else if (card.type === 'sheet') {
    const content = cardContent('ficha',items,'');
    if (!content.fields) return;
    next.fields = append ? card.fields.concat(content.fields) : content.fields;
    if (next.fields.length > fieldLimit) return;
  } else if (card.type === 'form' && append) {
    next.questions = card.questions.concat(cardContent('formulario',items,'').questions);
    if (next.questions.length > questionLimit) return;
  } else return;
  return next;
}

export function proposeChanges(board, scope, plan, sources) {
  const modified = new Map(), moved = new Set(), groups = [];
  let skipped = 0;
  for (const edit of list(plan?.edits,25)) {
    const ref = scope.refs.get(edit?.id);
    if (!ref) { skipped++; continue; }
    const current = modified.get(ref.card.id)?.after ?? ref.card;
    const after = modifyCard(current,ref.partial,edit);
    if (!after) { skipped++; continue; }
    if (JSON.stringify(after) !== JSON.stringify(current)) modified.set(after.id, { before:ref.card, after });
  }
  for (const group of list(plan?.groups,12)) {
    const members = [];
    for (const n of list(group?.ids,80)) {
      const card = scope.refs.get(n)?.card;
      if (!card || moved.has(card.id)) { skipped++; continue; }
      moved.add(card.id);
      members.push(card.id);
    }
    if (members.length) groups.push({ name:text(group.title,64) || 'Grupo', members, locked:false, collapsed:false });
  }
  const additions = [];
  for (const raw of list(plan?.additions,12)) {
    try {
      const newCard = boardFromPlan({sections:[{cards:[raw]}]},sources).cards[0];
      delete newCard.topLine;
      additions.push(applyDefaults(board,newCard));
    } catch { skipped++; }
  }
  if (board.cards.length + additions.length > cardLimit) throw Error('No hay lugar para tantas tarjetas.');
  if (!modified.size && !moved.size && !additions.length) throw Error('No hubo cambios aplicables. Probá con otra indicación o seleccioná menos tarjetas.');
  const cards = board.cards.map(c => {
    const after = modified.get(c.id)?.after ?? c;
    return moved.has(c.id) ? {...after} : after;
  }).concat(additions);
  const frames = (board.frames || []).map(f => ({...f, members:f.members.filter(id => !moved.has(id))}))
    .filter(f => f.members.length).concat(groups);
  return { cards, frames, additions, modified:[...modified.values()], moved, groups, skipped };
}

// Reposition only approved cards. Place new columns beyond the right edge of untouched cards.
export function positionChanges(proposal, heights) {
  const { cards, additions, moved, groups } = proposal;
  const ids = new Set([...moved, ...additions.map(c => c.id)]);
  if (!ids.size) return;
  const block = cards.filter(c => ids.has(c.id));
  const fixed = cards.filter(c => !ids.has(c.id));
  const existing = cards.filter(c => !additions.includes(c));
  const left = fixed.length ? Math.max(...fixed.map(c => c.x + Math.max(310,c.width))) + 90
    : existing.length ? Math.min(...existing.map(c => c.x)) : 0;
  const top = existing.length ? Math.min(...existing.map(c => c.y)) : 0;
  const frames = groups.concat(additions.map(c => ({members:[c.id]})));
  arrangePlan({cards:block,frames},heights);
  for (const card of block) {
    card.x += left;
    card.y += top;
    if (card.x > 1000000 || card.y > 1000000) throw Error('No hay espacio en el borde del lienzo.');
  }
}
