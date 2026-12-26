import { grid, question } from './data-cards.js';
import { color, uid, validDate, webUrl } from './model.js';

const accents = ['#E08D68', '#55AD99', '#9D8BDC', '#DBB455', '#609FCE', '#D47D9A'];
const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

export function cardContent(type, items, request) {
  switch (type) {
    case 'tabla':
      return { type: 'table', rows: grid(items.map(row => row.split('|').map(s => s.trim()))) };
    case 'formulario': {
      const kinds = new Map([['texto','text'], ['fecha','date'], ['párrafo','long'], ['parrafo','long'],
        ['número','number'], ['numero','number'], ['casilla','checkbox']]);
      const questions = items.map(item => {
        const [kind,...label] = item.split('|');
        return question(label.join('|').trim() || item, kinds.get(kind.trim().toLowerCase()));
      });
      return { type: 'form', questions, responses: [] };
    }
    case 'audio': return { type: 'audio', src: '' };
    case 'tareas':
      return { type: 'tasks', tasks: items.map(item => ({ text: item.slice(0, 220), done: false })) };
    case 'ficha': {
      const fields = items.map(item => {
        const separator = item.indexOf(':');
        if (separator < 1 || separator > 60) return null;
        return { name: item.slice(0, separator).trim(), value: item.slice(separator + 1).trim().slice(0, 500) };
      });
      if (fields.every(field => field?.value)) return { type: 'sheet', fields };
      break;
    }
    case 'fecha': {
      const date = validDate(items[0]);
      if (date) return { type: 'deadline', date, done: false, body: items.slice(1).join('\n').slice(0, 1000) };
      break;
    }
    case 'paleta': {
      const colors = [...new Set(items.map(color).filter(Boolean))].slice(0, 8);
      if (colors.length) return { type: 'palette', colors };
      break;
    }
    case 'enlace': {
      const url = webUrl(items[0]);
      const supplied = request.match(/https:\/\/[^\s<>"']+/gi) ?? [];
      if (url && supplied.some(source => webUrl(source) === url)) return { type: 'link', url };
      return null;
    }
    case 'nota': break;
    default: return null;
  }
  return { type: 'note', body: items.join('\n\n'), tone: 'sand' };
}

// Only plain text and known card data cross from the model into the workspace.
export function boardFromPlan(plan, request) {
  const board = {
    id: uid(), title: text(plan?.title, 160) || 'Nuevo proyecto', description: text(plan?.description, 400),
    parentId: null, icon: 'spark', cards: [], connections: [], frames: [],
  };
  const sections = Array.isArray(plan?.sections) ? plan.sections.slice(0, 6) : [];
  for (const section of sections) {
    if (!Array.isArray(section?.cards)) continue;
    const members = [];
    const topLine = accents[board.frames.length];
    for (const raw of section.cards.slice(0, 6)) {
      if (!Array.isArray(raw?.items)) continue;
      const items = raw.items.slice(0, 10).map(item => text(item, 800)).filter(Boolean);
      if (!items.length && raw.type !== 'audio') continue;
      const content = cardContent(raw.type, items, request);
      if (!content) continue;
      const card = { id: uid(), title: text(raw.title, 160), width: 320, x: 0, y: 0, topLine, ...content };
      board.cards.push(card);
      members.push(card.id);
    }
    if (members.length) board.frames.push({
      name: text(section.title, 64) || 'Sección ' + (board.frames.length + 1),
      members, locked: false, collapsed: false,
    });
  }
  if (!board.cards.length) throw Error('El modelo no devolvió tarjetas utilizables. Probá con un pedido más específico.');
  return board;
}

export function arrangePlan(board, heights) {
  const cards = new Map(board.cards.map(card => [card.id, card]));
  const columns = Array(Math.min(3, board.frames.length)).fill(0);
  const stride = Math.max(320, ...board.cards.map(c => c.width)) + 60;
  for (const frame of board.frames) {
    const column = columns.indexOf(Math.min(...columns));
    for (const id of frame.members) {
      const card = cards.get(id);
      card.x = column * stride;
      card.y = columns[column];
      columns[column] += Math.ceil(heights.get(id) || 180) + 24;
    }
    columns[column] += 76;
  }
}
