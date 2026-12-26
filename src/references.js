// Each undirected link is stored once. Card IDs are unique across the workspace.
export function referenceIndex(links = []) {
  const index = new Map();
  for (const [a, b] of links) {
    if (!index.has(a)) index.set(a, new Set());
    if (!index.has(b)) index.set(b, new Set());
    index.get(a).add(b);
    index.get(b).add(a);
  }
  return index;
}

// Used for import, deletion, selection copies and merging images into a carousel.
export function mapReferences(links, ids) {
  if (!Array.isArray(links)) return [];
  const seen = new Map();
  const valid = [];
  for (const pair of links) {
    if (!Array.isArray(pair) || pair.length !== 2) continue;
    const a = ids.get(pair[0]), b = ids.get(pair[1]);
    if (!a || !b || a === b) continue;
    const first = a < b ? a : b, last = a < b ? b : a;
    if (!seen.has(first)) seen.set(first, new Set());
    if (seen.get(first).has(last)) continue;
    seen.get(first).add(last);
    valid.push([a, b]);
  }
  return valid;
}

export function referencesIn(links, boards) {
  if (!links?.length) return [];
  const ids = new Map();
  for (const board of boards) for (const card of board.cards) ids.set(card.id, card.id);
  return mapReferences(links, ids);
}

export function copyReferences(links, originals, copies) {
  const ids = new Map(originals.map((card, i) => [card.id, copies[i].id]));
  return mapReferences(links, ids);
}
