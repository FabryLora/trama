// Immutable rows are shared by consecutive edits. A journal entry contains only
// the old values of the keys that changed, including card/board ordering.
function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && same(a[k], b[k]));
}

export function rows(state, base = new Map()) {
  const result = new Map();
  function put(key, item) {
    const old = base.get(key);
    result.set(key, same(item, old) ? old : structuredClone(item));
  }
  put('root', { ...state, boards: state.boards.map(b => b.id) });
  for (const board of state.boards) {
    put('board:' + board.id, { ...board, cards: board.cards.map(c => c.id) });
    for (const card of board.cards) put('card:' + card.id, card);
  }
  return result;
}

export function difference(before, after) {
  const patch = [];
  for (const [key, value] of after) if (before.get(key) !== value) patch.push([key, value]);
  for (const key of before.keys()) if (!after.has(key)) patch.push([key, null]);
  return patch;
}

export function reverseEdit(state, patch) {
  const current = rows(state);
  const inverse = patch.map(([key]) => [key, current.get(key) ?? null]);
  for (const [key, value] of patch) {
    if (value === null) current.delete(key);
    else current.set(key, value);
  }
  const root = current.get('root');
  const boards = root.boards.map(id => {
    const board = current.get('board:' + id);
    return { ...board, cards: board.cards.map(key => current.get('card:' + key)) };
  });
  return { state: structuredClone({ ...root, boards }), inverse };
}

// Serialize commits so a slower write can never overwrite a newer revision.
// Concurrent edits collapse into the newest pending set of rows.
export function createWriter(write) {
  let committed = new Map(), pending, running;
  async function drain() {
    try {
      while (pending) {
        const { next, restore } = pending;
        pending = null;
        const patch = restore ? [...next] : difference(committed, next);
        if (patch.length) await write(patch, restore);
        committed = next;
      }
    } finally { running = null; }
  }
  return {
    init(initial) { committed = initial; },
    save(next, restore) {
      pending = { next, restore: restore || pending?.restore || false };
      return running ||= Promise.resolve().then(drain);
    },
  };
}
