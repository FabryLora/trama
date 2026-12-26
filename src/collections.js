import { syncLevels, boardLimit, cardLimit, cloneSelection, normalizeFrames } from './model.js';
import { copyReferences, referencesIn } from './references.js';

export function tidyFrames(board) {
  if (!board.frames) return;
  board.frames = normalizeFrames(board.frames, new Map(board.cards.map(c => [c.id, c.id])));
  if (!board.frames.length) delete board.frames;
}

export function visibleBoard(board) {
  const hidden = new Set(board.frames?.filter(f => f.collapsed).flatMap(f => f.members));
  if (!hidden.size) return board;
  return { ...board, cards: board.cards.filter(c => !hidden.has(c.id)),
    connections: board.connections.filter(e => !hidden.has(e.from) && !hidden.has(e.to)) };
}

// Whole boards stay intact. For surviving boards retain only the removed
// shortcuts/cards and the wires touching them, including external endpoints.
export function archive(state, title, boards, cardIds) {
  const ids = new Set(boards.map(b => b.id));
  const removed = new Set(cardIds);
  const fragments = [];
  for (const board of state.boards) {
    if (ids.has(board.id)) {
      for (const card of board.cards) removed.add(card.id);
      continue;
    }
    const cards = board.cards.filter(c => removed.has(c.id) || ids.has(c.boardId));
    if (!cards.length) continue;
    const members = new Set(cards.map(c => c.id));
    for (const id of members) removed.add(id);
    fragments.push({ id: board.id, cards,
      connections: board.connections.filter(e => members.has(e.from) || members.has(e.to)),
      frames: board.frames?.filter(f => f.members.some(id => members.has(id))) ?? [] });
  }
  const references = state.references?.filter(([a,b]) => removed.has(a) || removed.has(b)) ?? [];
  (state.trash ??= []).unshift({ title, date: Date.now(), boards, fragments, references });
}

export function restore(state, entry) {
  const { boards, fragments, references } = entry;
  if (state.boards.length + boards.length > boardLimit) throw Error('No hay espacio para los tableros eliminados.');
  const targets = new Map([...state.boards, ...boards].map(b => [b.id, b]));
  for (const part of fragments) {
    const board = targets.get(part.id);
    if (!board) throw Error('Restaurá primero el tablero de origen.');
    if (board.cards.length + part.cards.length > cardLimit) throw Error('El tablero de origen está lleno.');
  }
  if (boards.some(b => b.parentId && !targets.has(b.parentId))) throw Error('Restaurá primero el tablero padre.');
  const known = new Set([...targets.values()].flatMap(b => b.cards.map(c => c.id)));
  for (const part of fragments) for (const c of part.cards) {
    if (known.has(c.id)) throw Error('Ya existe una tarjeta con ese identificador.');
    if (c.type === 'board' && !targets.has(c.boardId)) throw Error('Restaurá primero el subtablero vinculado.');
    known.add(c.id);
  }
  state.boards.push(...boards);
  for (const part of fragments) {
    const board = targets.get(part.id);
    for (const card of part.cards) syncLevels(card, board.design?.levels);
    board.cards.push(...part.cards);
    const ids = new Map(board.cards.map(c => [c.id, c.id]));
    board.connections.push(...part.connections.filter(e => ids.has(e.from) && ids.has(e.to)));
    for (const frame of part.frames) {
      const existing = board.frames?.find(f => f.members.some(id => frame.members.includes(id)));
      const restored = frame.members.filter(id => part.cards.some(c => c.id === id));
      if (existing) existing.members.push(...restored);
      else (board.frames ??= []).push({ ...frame, members: restored });
    }
    tidyFrames(board);
  }
  state.references = referencesIn([...(state.references ?? []), ...references], state.boards);
  state.trash.splice(state.trash.indexOf(entry), 1);
  return boards[0]?.id ?? fragments[0].id;
}

export function saveTemplate(state, board, cards, title) {
  const ids = new Set(cards.map(c => c.id));
  const connections = board.connections.filter(e => ids.has(e.from) && ids.has(e.to));
  const frames = board.frames?.filter(f => f.members.every(id => ids.has(id))) ?? [];
  const references = referencesIn(state.references, [{ cards }]);
  (state.templates ??= []).unshift(structuredClone({ title, cards, connections, frames, references }));
}

export function insertTemplate(state, board, template, point) {
  const { cards, connections, references, frames } = template;
  if (cards.length + board.cards.length > cardLimit) throw Error('El tablero admite hasta 2000 tarjetas.');
  if (cards.some(c => c.type === 'board' && (c.boardId === board.id || !state.boards.some(b => b.id === c.boardId)))) {
    throw Error('La plantilla contiene un acceso al tablero actual o a un tablero que falta.');
  }
  const { copies, edges } = cloneSelection(cards, connections,
    point.x - Math.min(...cards.map(c => c.x)), point.y - Math.min(...cards.map(c => c.y)));
  const ids = new Map(cards.map((c,i) => [c.id, copies[i].id]));
  for (const card of copies) syncLevels(card, board.design?.levels);
  board.cards.push(...copies);
  board.connections.push(...edges);
  const links = copyReferences(references, cards, copies);
  if (links.length) (state.references ??= []).push(...links);
  if (frames.length) (board.frames ??= []).push(...normalizeFrames(frames, ids));
  return copies;
}
