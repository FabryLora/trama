import { referencesIn } from './references.js';
import { grid, normalizeForm, validAudio } from './data-cards.js';
import { localImage } from './media.js';
import { spriteSettings } from './sprite-cuts.js';
import { sanitizeNoteHTML, titleFonts } from './note-text.js';

export const boardIconNames = {
  folder: 'Carpeta', coast: 'Costa', leaf: 'Hoja', spark: 'Destello',
  star: 'Estrella', heart: 'Corazón', gamepad: 'Videojuegos', cube: 'Modelo 3D',
  rocket: 'Cohete', bulb: 'Idea', music: 'Música', book: 'Libro',
  palette: 'Paleta', image: 'Imagen', video: 'Video', spritesheet: 'Sprites',
  layers: 'Capas', code: 'Código', calendar: 'Calendario', tasks: 'Tareas',
  note: 'Nota', layout: 'Panel', grid: 'Cuadrícula', moon: 'Luna', sun: 'Sol',
  link: 'Enlace', eye: 'Ojo', carousel: 'Galería',
};
export const boardIcons = Object.keys(boardIconNames);
export const noteTones = ['sand', 'clay', 'olive', 'white'];
export const cardLabels = {
  spritesheet: 'Spritesheet', note: 'Nota', tasks: 'Lista de tareas', image: 'Imagen', carousel: 'Carrusel', video: 'Video', link: 'Enlace',
  palette: 'Paleta de colores', heading: 'Encabezado', board: 'Subtablero',
  table: 'Tabla', form: 'Formulario', audio: 'Audio',
  'ai-image': 'Imagen con IA', sheet: 'Ficha', deadline: 'Fecha de entrega', code: 'Código',
};

const imageData = /^data:image\/(?:png|jpeg|webp|gif|avif|bmp);base64,[a-z0-9+/=]+$/i;
const videoData = /^data:video\/(?:mp4|webm);base64,[a-z0-9+/]+={0,2}$/i;
const localVideo = /^media\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\.(mp4|webm)$/;
const bundledImages = ['assets/costa.webp', 'assets/materiales.webp'];
const cardTypes = Object.keys(cardLabels);
const seedBoards = [
  {
    id: 'refugio', parentId: null, title: 'Refugio costero', icon: 'coast',
    description: 'Dirección creativa y referencias para una casa junto al mar.',
    cards: [
      { id: 'section-concept', type: 'heading', title: 'Concepto', color: '#b45c44', x: 0, y: 0, width: 311 },
      { id: 'section-reference', type: 'heading', title: 'Referencias visuales', color: '#8b926f', x: 334, y: 0, width: 402 },
      { id: 'section-plan', type: 'heading', title: 'Plan de trabajo', color: '#bd9154', x: 759, y: 0, width: 328 },
      { id: 'direction', type: 'note', title: '', tone: 'sand', x: 0, y: 41, width: 311,
        body: 'Entre la tierra y el mar\n\nUna casa que invite a bajar el ritmo. Luz filtrada, materiales honestos y una paleta inspirada en la arena, las rocas y el paisaje mediterráneo.' },
      { id: 'palette', type: 'palette', title: 'Paleta del proyecto', x: 0, y: 247, width: 311,
        colors: ['#E8D9C4', '#C5AA88', '#B16D52', '#85896C', '#4F5E5A'] },
      { id: 'coast-photo', type: 'image', title: 'Luz y arquitectura mediterránea', src: bundledImages[0], height: 224,
        x: 334, y: 41, width: 402 },
      { id: 'material-photo', type: 'image', title: 'Travertino, lino y terracota', src: bundledImages[1], height: 156,
        x: 334, y: 326, width: 402 },
      { id: 'next-steps', type: 'tasks', title: 'Próximos pasos', x: 759, y: 41, width: 328,
        tasks: [
          { text: 'Definir el concepto creativo', done: true },
          { text: 'Seleccionar la paleta base', done: true },
          { text: 'Buscar referencias de mobiliario', done: false },
          { text: 'Preparar la presentación', done: false },
        ] },
      { id: 'resources', type: 'link', title: 'Biblioteca de materiales', url: 'https://materialdistrict.com/', x: 759, y: 311, width: 328 },
      { id: 'open-materials', type: 'board', boardId: 'materiales', x: 759, y: 390, width: 328 },
    ],
  },
  {
    id: 'materiales', parentId: 'refugio', title: 'Materiales y acabados', icon: 'folder',
    description: 'Muestras y texturas para Refugio costero.',
    cards: [
      { id: 'material-sample', type: 'image', title: 'Travertino, lino y terracota', src: bundledImages[1], height: 232, x: 0, y: 0, width: 385 },
      { id: 'material-note', type: 'note', title: '', body: 'Piedra y textiles\n\nBuscar una piedra porosa con acabado mate y un lino natural de trama abierta.', tone: 'sand', x: 409, y: 0, width: 292 },
    ],
  },
  {
    id: 'botanico', parentId: null, title: 'Estudio botánico', icon: 'leaf',
    description: 'Referencias para una serie de ilustraciones de plantas.',
    cards: [
      { id: 'bocetos', type: 'note', title: '', body: 'Cuaderno de campo\n\nRegistrar formas de hojas, nervaduras y tonos antes de pasar al papel.', tone: 'olive', x: 0, y: 0, width: 294 },
    ],
  },
  {
    id: 'ideas', parentId: null, title: 'Ideas sueltas', icon: 'spark',
    description: 'Un lugar para guardar ideas y referencias rápidas.', cards: [],
  },
];

export const seed = { version: 1, active: 'refugio', boards: seedBoards.map((board) => ({ ...board, connections: [] })) };
export const uid = () => crypto.randomUUID();

function string(value, limit) {
  return typeof value === 'string' ? value.slice(0, limit) : '';
}

export function color(value) {
  return typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value) ? value.toUpperCase() : '';
}

export function webUrl(value) {
  try {
    const url = new URL(value.includes('://') ? value : `https://${value}`);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return '';
    return url.href;
  } catch {
    return '';
  }
}

function number(value, fallback, min, max) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

export function canvasCoordinate(value) {
  return number(value, 0, -1000000, 1000000);
}

export const cardWidth = { min: 150, imageMin: 100, max: 1200 };
export const maxCardHeight = 1200;

export function cardSize(type, width, height) {
  const minHeight = type === 'spritesheet' ? 178 : ['image', 'ai-image', 'carousel', 'video'].includes(type) ? 95 : type === 'heading' ? 30 : 50;
  return {
    width: number(width, 295, type === 'image' ? cardWidth.imageMin : cardWidth.min, cardWidth.max),
    frameHeight: number(height, minHeight, minHeight, maxCardHeight),
  };
}

export function pruneConnections(board) {
  const ids = new Set(board.cards.map((card) => card.id));
  board.connections = board.connections.filter(({ from, to }) => ids.has(from) && ids.has(to));
}

export function connectionStyle(edge = {}) {
  return {
    color: color(edge.color),
    thickness: number(edge.thickness, 2, 1, 10),
    tipSize: number(edge.tipSize, 9, 0, 28),
    label: string(edge.label, 120).replace(/\s+/g, ' ').trim(),
  };
}

function normalizeConnections(connections, ids) {
  if (!Array.isArray(connections)) return [];
  const seen = new Set();
  const valid = [];
  for (const edge of connections) {
    const from = ids.get(edge?.from);
    const to = ids.get(edge?.to);
    if (!from || !to || from === to) continue;
    const key = JSON.stringify([from, to]);
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push({ from, to, ...connectionStyle(edge) });
  }
  return valid;
}

export const boardLimit = 300;
export const cardLimit = 2000;
export const taskLimit = 150;
export const fieldLimit = 40;

export function validDate(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? value : '';
}

export function localDay() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function syncTaskCompletion(task) {
  if (task.subtasks?.length) task.done = task.subtasks.every((item) => item.done);
}

function normalizeTasks(items, allowSubtasks = true) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, taskLimit)
    .filter((item) => string(item?.text, 220).trim())
    .map((item) => {
      const task = { text: string(item.text, 220), done: item.done === true };
      if (allowSubtasks && item.subtasks?.length) {
        task.subtasks = normalizeTasks(item.subtasks, false);
        syncTaskCompletion(task);
      }
      return task;
    });
}

export function normalizePreview(value, local = false) {
  if (!value || typeof value !== 'object') return null;
  const preview = {
    title: string(value.title, 300).trim(),
    description: string(value.description, 600).trim(),
    site: string(value.site, 100).trim(),
  };
  const image = value.image;
  if (typeof image === 'string' && image.length <= 400000 && /^data:image\/webp;base64,[a-z0-9+/=]+$/i.test(image)) {
    preview.image = image;
  }
  if (local && typeof image === 'string' && localImage.test(image)) preview.image = image;
  return Object.values(preview).some(Boolean) ? preview : null;
}

export function activeImage(card) {
  if (card?.type === 'carousel') return card.slides[card.current];
  if (card?.type === 'image' || card?.type === 'ai-image') return card;
}

export function makeCarousel(slides, position) {
  const { x, y, width = 300, frameHeight = width, background, topLine } = position;
  return {
    id: uid(), type: 'carousel', title: '', x, y, background, topLine,
    ...cardSize('carousel', width, frameHeight), slides, current: 0, slideConnections: [],
  };
}

export function cloneSelection(cards, connections, dx, dy) {
  const ids = new Map(cards.map(card => [card.id, uid()]));
  const copies = cards.map(card => ({
    ...structuredClone(card), id: ids.get(card.id),
    x: canvasCoordinate(card.x + dx), y: canvasCoordinate(card.y + dy),
  }));
  const edges = connections.filter(edge => ids.has(edge.from) && ids.has(edge.to))
    .map(edge => ({ ...edge, from: ids.get(edge.from), to: ids.get(edge.to) }));
  return { copies, edges };
}

export function combineImages(board, images) {
  const carousel = makeCarousel(images, images[0]);
  carousel.slideConnections = replaceGroup(board, images, carousel);
  return carousel;
}

export function replaceGroup(board, cards, replacement) {
  const ids = new Set(cards.map(card => card.id));
  const internal = board.connections.filter(edge => ids.has(edge.from) && ids.has(edge.to));
  const destinations = new Map(board.cards.map(card => [card.id, ids.has(card.id) ? replacement.id : card.id]));
  board.connections = normalizeConnections(board.connections, destinations);
  board.cards = board.cards.filter(card => !ids.has(card.id));
  board.cards.push(replacement);
  return internal;
}

function normalizeCard(raw, local) {
  if (!raw || !cardTypes.includes(raw.type)) return null;
  const c = {
    id: string(raw.id, 100) || uid(), type: raw.type, title: string(raw.title, 160),
    x: canvasCoordinate(raw.x), y: canvasCoordinate(raw.y),
    width: cardSize(raw.type, raw.width, raw.frameHeight).width,
  };
  if (Number.isFinite(raw.frameHeight)) c.frameHeight = cardSize(c.type, c.width, raw.frameHeight).frameHeight;
  const background = color(raw.background);
  const topLine = color(raw.topLine);
  if (Number.isFinite(raw.textSize)) c.textSize = number(raw.textSize, 14, 8, 72);
  if (local && typeof raw.folderPath === 'string' && /^[a-z]:\\[^\0]*$/i.test(raw.folderPath)) c.folderPath = raw.folderPath;
  if (typeof raw.font === 'string' && Object.hasOwn(titleFonts, raw.font)) c.font = raw.font;
  for (const field of paintKeys) {
    if (typeof raw[field + 'Level'] === 'string') c[field + 'Level'] = string(raw[field + 'Level'], 100);
  }
  if (background) c.background = background;
  if (topLine) c.topLine = topLine;
  switch (c.type) {
    case 'note':
      c.body = string(raw.body, 12000);
      if (typeof raw.titleFont === 'string' && Object.hasOwn(titleFonts, raw.titleFont)) c.titleFont = raw.titleFont;
      c.tone = noteTones.includes(raw.tone) ? raw.tone : 'sand';
      c.title = c.title.trim();
      if (c.title && raw.titleHtml) c.titleHtml = sanitizeNoteHTML(raw.titleHtml);
      if (raw.bodyHtml) c.bodyHtml = sanitizeNoteHTML(raw.bodyHtml);
      break;
    case 'table':
      c.rows = grid(raw.rows);
      break;
    case 'form':
      Object.assign(c, normalizeForm(raw));
      break;
    case 'audio':
      c.src = validAudio(raw.src, local);
      break;
    case 'sheet':
      c.fields = (Array.isArray(raw.fields) ? raw.fields.slice(0, fieldLimit) : []).map((item) => ({
        name: string(item?.name, 60), value: string(item?.value, 500),
      }));
      break;
    case 'deadline':
      c.date = validDate(raw.date);
      c.done = raw.done === true;
      c.body = string(raw.body, 1000);
      break;
    case 'code':
      c.body = string(raw.body, 30000);
      c.language = string(raw.language, 32);
      break;
    case 'tasks':
      c.tasks = normalizeTasks(raw.tasks);
      if (raw.hideDone === true) c.hideDone = true;
      break;
    case 'carousel':
      if (!Array.isArray(raw.slides)) return null;
      c.slides = raw.slides.filter(slide => slide?.type === 'image' || slide?.type === 'ai-image')
        .map(slide => normalizeCard(slide, local)).filter(slide => slide?.src);
      if (!c.slides.length) return null;
      c.current = number(raw.current, 0, 0, c.slides.length - 1);
      c.slideConnections = normalizeConnections(raw.slideConnections, new Map(c.slides.map(slide => [slide.id, slide.id])));
      c.frameHeight ??= c.width;
      break;
    case 'spritesheet':
      if (raw.src && (typeof raw.src !== 'string' || !(imageData.test(raw.src) || (local && localImage.test(raw.src))))) return null;
      c.src = raw.src || '';
      c.slice = spriteSettings(raw.slice);
      c.frameHeight ??= c.width;
      break;
    case 'image':
    case 'ai-image':
      c.src = typeof raw.src === 'string' && (bundledImages.includes(raw.src) || imageData.test(raw.src) || (local && localImage.test(raw.src))) ? raw.src : '';
      if (!c.src && c.type === 'image') return null;
      if (local && c.src) {
        for (const key of ['sourceFile', 'savedFile']) {
          const file = raw[key];
          if (typeof file?.path === 'string' && Number.isFinite(file.size) && Number.isFinite(file.modified)) {
            c[key] = { path: file.path, size: file.size, modified: file.modified };
          }
        }
      }
      c.height = number(raw.height, 190, 100, 650);
      if (c.type === 'image' && raw.borderless === true) c.borderless = true;
      if (c.type === 'ai-image') {
        c.prompt = string(raw.prompt, 4000);
        c.editPrompt = string(raw.editPrompt, 4000);
        c.model = string(raw.model, 96);
        c.format = ['landscape', 'portrait'].includes(raw.format) ? raw.format : 'square';
      }
      break;
    case 'video':
      if (typeof raw.src !== 'string' || !(localVideo.test(raw.src) || videoData.test(raw.src))) return null;
      c.src = raw.src;
      c.frameHeight ??= c.width;
      break;
    case 'link':
      c.url = webUrl(string(raw.url, 3000));
      if (c.title === 'Enlace') c.title = '';
      if (c.url && raw.preview) c.preview = normalizePreview(raw.preview, local);
      break;
    case 'palette':
      c.colors = (Array.isArray(raw.colors) ? raw.colors.slice(0, 8) : []).map(color).filter(Boolean);
      break;
    case 'heading':
      c.color = color(raw.color) || '#B45C44';
      break;
    case 'board':
      c.boardId = string(raw.boardId, 100);
      break;
  }
  return c;
}

export function ancestors(boards, board) {
  const ids = new Set([board.id]);
  const parents = [];
  for (let parentId = board.parentId; parentId && !ids.has(parentId);) {
    const parent = boards.find((candidate) => candidate.id === parentId);
    if (!parent) break;
    parents.unshift(parent);
    ids.add(parentId);
    parentId = parent.parentId;
  }
  return parents;
}

export function normalizeViews(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).flatMap(view => {
    const title = string(view?.title, 60).trim();
    if (!title || !Number.isFinite(view.x) || !Number.isFinite(view.y) ||
        !Number.isFinite(view.zoom) || view.zoom <= 0) return [];
    return [{ title, x: Math.max(-5e6, Math.min(5e6, view.x)), y: Math.max(-5e6, Math.min(5e6, view.y)),
      zoom: Math.min(2, Math.max(.000001, view.zoom)) }];
  });
}

export const paintKeys = ['topLine', 'background'];
export const textSizes = [8, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 56, 64, 72];

export function setLevel(card, field, level) {
  if (level) {
    card[field + 'Level'] = level.id;
    card[field] = level.color;
  } else {
    delete card[field + 'Level'];
    delete card[field];
  }
}

// The resolved color travels with copied cards, even outside their board.
export function syncLevels(card, levels = []) {
  for (const field of paintKeys) {
    const key = field + 'Level';
    if (!card[key]) continue;
    const level = levels.find(item => item.id === card[key]);
    if (level) card[field] = level.color;
    else delete card[key];
  }
}

export function normalizeDesign(raw) {
  const levels = [];
  const seen = new Set();
  for (const item of Array.isArray(raw?.levels) ? raw.levels : []) {
    const name = string(item?.name, 48).trim();
    const id = string(item?.id, 100);
    const hex = color(item?.color);
    if (!name || !hex || !id || id === 'clear' || id === 'custom' || seen.has(id)) continue;
    seen.add(id);
    levels.push({ id, name, color: hex });
    if (levels.length === 24) break;
  }
  const defaults = {};
  for (const type of Object.keys(cardLabels)) {
    const style = raw?.defaults?.[type];
    if (!style) continue;
    const entry = {};
    if (typeof style.font === 'string' && Object.hasOwn(titleFonts, style.font)) entry.font = style.font;
    if (textSizes.includes(style.textSize)) entry.textSize = style.textSize;
    for (const field of paintKeys) {
      const level = levels.find(item => item.id === style[field + 'Level']);
      if (level) setLevel(entry, field, level);
      else if (color(style[field])) entry[field] = color(style[field]);
    }
    if (Object.keys(entry).length) defaults[type] = entry;
  }
  return { levels, defaults, labels: raw?.labels !== false };
}

export function applyDesign(board, design) {
  board.design = normalizeDesign(design);
  for (const card of board.cards) syncLevels(card, board.design.levels);
}

export function applyDefaults(board, card) {
  const defaults = board?.design?.defaults?.[card.type];
  if (defaults) Object.assign(card, defaults);
  return card;
}

export function normalizeFrames(frames, ids) {
  const used = new Set();
  const result = [];
  if (!Array.isArray(frames)) return result;
  for (const frame of frames) {
    if (!Array.isArray(frame?.members)) continue;
    const members = [];
    for (const key of frame.members) {
      const id = ids.get(key);
      if (id && !used.has(id)) {
        members.push(id);
        used.add(id);
      }
    }
    if (members.length) result.push({
      name: string(frame.name, 64).trim() || 'Marco', members,
      collapsed: Boolean(frame.collapsed), locked: Boolean(frame.locked),
    });
  }
  return result;
}

export function stateFromJSON(json, { local = false } = {}) {
  const raw = JSON.parse(json);
  if (!raw || raw.version !== 1 || !Array.isArray(raw.boards) || raw.boards.length > boardLimit) {
    throw new Error('Elegí un archivo de Trama válido.');
  }
  const boardIds = new Set();
  const cardIds = new Set();
  const boards = raw.boards.map((board) => {
    if (!board || typeof board.title !== 'string' || !Array.isArray(board.cards) || board.cards.length > cardLimit) {
      throw new Error('El archivo contiene un tablero inválido.');
    }
    const id = string(board.id, 100) || uid();
    if (boardIds.has(id)) throw new Error('El archivo contiene tableros repetidos.');
    boardIds.add(id);
    const cards = board.cards.map((card) => normalizeCard(card, local)).filter(Boolean);
    const design = board.design ? normalizeDesign(board.design) : null;
    const originalIds = new Map();
    for (const card of cards) {
      syncLevels(card, design?.levels);
      const originalId = card.id;
      if (cardIds.has(card.id)) card.id = uid();
      cardIds.add(card.id);
      if (!originalIds.has(originalId)) originalIds.set(originalId, card.id);
    }
    return {
      id, parentId: string(board.parentId, 100) || null,
      title: string(board.title, 160).trim() || 'Sin título',
      description: string(board.description, 400),
      ...(typeof board.iconImage === 'string' && ((local && localImage.test(board.iconImage)) ||
        (board.iconImage.length <= 180000 && imageData.test(board.iconImage))) ? { iconImage: board.iconImage } : {}),
      ...(Array.isArray(board.views) ? { views: normalizeViews(board.views) } : {}),
      icon: boardIcons.includes(board.icon) ? board.icon : 'folder', cards,
      connections: normalizeConnections(board.connections, originalIds),
      ...(design ? { design } : {}),
      ...(Array.isArray(board.frames) ? { frames: normalizeFrames(board.frames, originalIds) } : {}),
    };
  });
  for (const board of boards) {
    if (!boardIds.has(board.parentId) || ancestors(boards, board)[0]?.parentId === board.id || board.parentId === board.id) {
      board.parentId = null;
    }
    board.cards = board.cards.filter((card) => card.type !== 'board' || (boardIds.has(card.boardId) && card.boardId !== board.id));
    pruneConnections(board);
  }
  const references = referencesIn(raw.references, boards);
  return { version: 1, active: boardIds.has(raw.active) ? raw.active : null, boards,
    ...(references.length ? { references } : {}),
    ...(local && Array.isArray(raw.trash) ? { trash: raw.trash } : {}),
    ...(local && Array.isArray(raw.templates) ? { templates: raw.templates } : {}) };
}

export function descendants(boards, rootId) {
  return boards.filter((board) => board.id === rootId || ancestors(boards, board).some((parent) => parent.id === rootId));
}
