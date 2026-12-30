import { copyReferences, mapReferences, referenceIndex, referencesIn } from './references.js';
import { audioTypes, rowLimit, columnLimit, question, questionLimit, questionTypes, submitAnswers } from './data-cards.js';
import { alignment, showGuides } from './alignment.js';
import { positionChanges } from './board-edit.js';
import { commonStyle, mixedOption, sharedOptions, changeShared } from './shared-options.js';
import { setupMcp } from './mcp-panel.js';
import { setupBoardChat } from './board-chat.js';
import { openAssistant } from './assistant.js';
import { arrangePlan } from './board-plan.js';
import { canvasMap } from './minimap.js';
import { setupUpdates } from './updates.js';
import { rows, difference, reverseEdit, createWriter } from './workspace-store.js';
import { mediaURL, storeImage, detachImages } from './media.js';
import { editSprite } from './sprite-editor.js';
import { spriteSettings } from './sprite-cuts.js';
import { mountSprites, setSpriteZoom } from './sprite-player.js';
import { startTour } from './tour.js';
import { editShortcuts, shortcut, shortcutName } from './shortcuts.js';
import { icon } from './icons.js';
import { animate, motionEnabled } from './motion.js';
import { openViewer } from './viewer.js';
import { bindIconPicker, iconPickerMarkup } from './board-icons.js';
import { archive, insertTemplate, restore, saveTemplate, tidyFrames, visibleBoard } from './collections.js';
import { editDesign, fontOptions, levelControls, levelMenu } from './board-design.js';
import { applyDefaults, applyDesign, paintKeys, setLevel, syncLevels, textSizes, normalizeFrames, activeImage, ancestors, boardLimit, canvasCoordinate, cardLabels, cardLimit, cardSize, cloneSelection, color, combineImages, replaceGroup, connectionStyle, descendants, fieldLimit, localDay, makeCarousel, normalizePreview, pruneConnections, seed, stateFromJSON, syncTaskCompletion, taskLimit, uid, validDate, webUrl } from './model.js';
import { boardIcon, breadcrumbs, calendarInfo, cardTitle, colorContrast, emptyBoard, escapeHTML as html, linkContent, linkDomain, overview, pendingItems, referenceBadge, renderCard, sidebar, typeLabel } from './views.js';
import { drawConnectionDraft, renderConnectionLayer, updateConnectionAppearance, updateConnectionPaths } from './connections.js';
import { cleanPastedText, titleFonts, hexTextColor, noteSizes, sanitizeNoteHTML } from './note-text.js';
import { colorPalette } from './color-palette.js';

const $ = (id) => document.getElementById(id);
const viewport = $('viewport');
const stage = $('stage');
const world = $('world');
const camera = $('camera');
const dialog = $('dialog');
const dialogContent = $('dialog-content');
const popover = $('popover');
const saveStatus = $('save-status');
const inspector = $('inspector');
const insertionPane = $('insertion-pane');
const workspaceToggle = $('workspace-toggle');
const themeToggle = $('theme-toggle');
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const cardTools = $('card-tools');
const placementPreview = $('placement-preview');
const selectionBox = $('selection-box');
const api = window.trama;

let state = structuredClone(seed);
let snapshot = rows(state);
const writer = createWriter(api.saveRows);
let selection = null;
let groupSelection = new Set();
let selectedConnection = null;
let connectingFrom = null;
let references = new Map();
let referencedCards = new Map();
const referenceHistory = [];
let zoom = 1;
let panX = 0;
let panY = 0;
let fitMode = 'width';
let interaction;
let spaceDown = false;
let toastTimer;
let saveVersion = 0;
let storageReadable = true;
let menuAnchor;
let renderedBoardId;
let lockedCards = new Set();
let draggedTool;
let themePreference = null;
let uiScale = 1;
let noteRange = null;
let editHistoryField = null;
const past = [];
const future = [];
const steps = [0.15, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1, 1.15, 1.35, 1.6, 2];
const themeKey = 'trama.appearance';
const workspaceKey = 'trama.workspace-hidden';
const scaleKey = 'trama.ui-scale';
const motionKey = 'trama.reduce-motion';
let zoomMotion;
const uiScales = [1, 1.15, 1.3, 1.5];
const cardDragType = 'application/x-trama-card';
const linkJobs = new Map();
const aiJobs = new Map();
let pendingTransfers = 0;

async function trackTransfer(promise) {
  pendingTransfers++;
  try { return await promise; }
  finally { pendingTransfers--; }
}
const aiEdits = new Set();
const aiErrors = new Map();
const maxBackupSize = 128 * 1024 * 1024;
const acceptedMedia = {
  image: 'image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp,.gif',
  spritesheet: 'image/png,image/webp,image/jpeg,image/bmp,image/avif',
  audio: '.mp3,.wav,.ogg,.m4a,.flac',
  video: '.mp4,.m4v,.webm',
};
const videoTypes = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm' };
let codexStatus = { status: 'idle', models: [] };
const defaultColors = ['#E8D9C4', '#B16D52', '#85896C'];
const defaultHeadingColor = '#B45C44';
const insertableCards = {
  note: { label: 'Nota', action: 'add-note', icon: 'note', initial: { title: '', body: '', tone: 'sand' } },
  tasks: { label: 'Tareas', action: 'add-tasks', icon: 'tasks', initial: { title: 'Lista de tareas', tasks: [] } },
  table: { label: 'Tabla', action: 'add-table', icon: 'table', width: 390, initial: {
    title: 'Nueva tabla', rows: [['Nombre', 'Cantidad', 'Detalle'], ['', '', ''], ['', '', ''], ['', '', '']],
  } },
  form: { label: 'Formulario', action: 'add-form', icon: 'form', width: 340, initial: {
    title: 'Nuevo formulario', questions: [question('Nombre'), question('Comentarios', 'long')], responses: [],
  } },
  audio: { label: 'Audio', action: 'add-audio', icon: 'audio', width: 320, height: 130 },
  sheet: { label: 'Ficha', action: 'add-sheet', icon: 'sheet', initial: { title: 'Nueva ficha', fields: [
    { name: '', value: '' }, { name: '', value: '' }, { name: '', value: '' },
  ] } },
  deadline: { label: 'Fecha', action: 'add-deadline', icon: 'calendar', initial: { title: 'Entrega', body: '', done: false } },
  code: { label: 'Código', action: 'add-code', icon: 'code', initial: { title: 'Fragmento', body: '', language: '' } },
  image: { label: 'Imagen', action: 'add-image', icon: 'image', width: 300 },
  carousel: { label: 'Carrusel', action: 'add-carousel', icon: 'carousel', width: 300 },
  spritesheet: { label: 'Spritesheet', action: 'add-spritesheet', icon: 'spritesheet',
    initial: { title: '', src: '', slice: spriteSettings() } },
  video: { label: 'Video', action: 'add-video', icon: 'video', width: 300 },
  'ai-image': { label: 'Imagen con IA', action: 'add-ai-image', icon: 'spark', initial: {
    title: '', src: '', height: 220, prompt: '', editPrompt: '', model: '', format: 'square',
  } },
  link: { label: 'Enlace', action: 'add-link', icon: 'link', initial: { title: '', url: '' } },
  palette: { label: 'Paleta', action: 'add-palette', icon: 'palette', initial: { title: 'Paleta de colores', colors: defaultColors } },
  heading: { label: 'Encabezado', action: 'add-heading', icon: 'heading', height: 32, initial: { title: 'Nuevo encabezado', color: defaultHeadingColor } },
  board: { label: 'Subtablero', action: 'add-subboard', icon: 'folder' },
};

const activeBoard = () => state.boards.find((board) => board.id === state.active);
const findCard = (id) => activeBoard()?.cards.find((card) => card.id === id);
const cardElement = (id) => stage.querySelector(`[data-card="${CSS.escape(id)}"]`);

function applyTheme() {
  const theme = themePreference ?? (systemDark.matches ? 'dark' : 'light');
  const dark = theme === 'dark';
  document.documentElement.dataset.theme = theme;
  themeToggle.setAttribute('aria-pressed', String(dark));
  themeToggle.title = dark ? 'Activar tema claro' : 'Activar tema oscuro';
  themeToggle.innerHTML = icon(dark ? 'sun' : 'moon');
  void api.setTheme(themePreference ?? 'system', uiScale).catch(console.error);
}

function applyUiScale() {
  document.documentElement.style.setProperty('--ui-scale', uiScale);
  $('accessibility-toggle').title = `Accesibilidad · Interfaz al ${Math.round(uiScale * 100)} %`;
  applyTheme();
}

function toggleTheme() {
  themePreference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem(themeKey, themePreference);
  } catch (error) {
    console.error(error);
    toast('El tema cambió. No se pudo guardar la preferencia.');
  }
  applyTheme();
}

function showWorkspace(visible) {
  $('workspace-sidebar').hidden = !visible;
  document.querySelector('.window').classList.toggle('workspace-hidden', !visible);
  workspaceToggle.setAttribute('aria-expanded', String(visible));
  const label = visible ? 'Ocultar panel de tableros' : 'Mostrar panel de tableros';
  workspaceToggle.setAttribute('aria-label', label);
  workspaceToggle.title = label;
}

let chatHidSidebar = false;
function chatLayout(open) {
  if (open && !$('workspace-sidebar').hidden && $('board-view').clientWidth < 730 * uiScale) {
    showWorkspace(false);
    chatHidSidebar = true;
  } else if (!open && chatHidSidebar) {
    showWorkspace(true);
    chatHidSidebar = false;
  }
}

function toggleWorkspace() {
  chatHidSidebar = false;
  const visible = $('workspace-sidebar').hidden;
  showWorkspace(visible);
  try {
    localStorage.setItem(workspaceKey, String(!visible));
  } catch (error) {
    console.error(error);
  }
}

function toast(message) {
  const element = $('toast');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.hidden = true; }, 3500);
}

function showSaveStatus(status, message) {
  saveStatus.dataset.status = status;
  saveStatus.querySelector('span').textContent = message;
  saveStatus.disabled = status !== 'error' || !storageReadable;
}

async function save(restore = false) {
  if (!storageReadable) return;
  const version = ++saveVersion;
  showSaveStatus('saving', 'Guardando…');
  try {
    snapshot = rows(state, snapshot);
    await writer.save(snapshot, restore);
    if (version === saveVersion) showSaveStatus('saved', 'Guardado localmente');
  } catch (error) {
    console.error(error);
    if (version === saveVersion) showSaveStatus('error', 'Reintentar guardado');
  }
}

function setGroupSelection(ids = new Set()) {
  for (const id of groupSelection) cardElement(id)?.classList.remove('is-group-selected');
  groupSelection = ids;
  for (const id of ids) cardElement(id)?.classList.add('is-group-selected');
}

function select(id, group) {
  const folded = id && activeBoard()?.frames?.find(f => f.collapsed && f.members.includes(id));
  if (folded) change(() => { folded.collapsed = false; });
  if (lockedCards.has(id) && findCard(id)) {
    centerCard(findCard(id));
    toast('Desbloqueá el marco para editar la tarjeta.');
    return;
  }
  if (selection !== id) {
    commitTaskDrafts();
    setCardSelected(selection, false);
    noteRange = null;
  }
  selection = id;
  setGroupSelection(group);
  selectedConnection = null;
  connectingFrom = null;
  if (id) {
    const el = cardElement(id);
    if (el?.hasAttribute('data-sleeping')) {
      hydrateCard(el);
      mountSprites(stage, activeBoard());
    }
    setCardSelected(id, true);
  }
  updateInspector();
  layoutWorld();
  refreshAiCards();
  if (findCard(id)?.type === 'ai-image') void loadCodexCatalog();
}

function setCardSelected(id, selected) {
  const element = cardElement(id);
  if (!element) return;
  element.classList.toggle('is-selected', selected);
  if (!selected && element.classList.contains('designing')) designForm(element, false);
  if (!selected) element.querySelector('.found-task')?.classList.remove('found-task');
  for (const field of element.querySelectorAll('[data-note-field]')) {
    field.contentEditable = String(selected);
    if (!selected) collapseEmptyTitle(field);
  }
}

function noteField(node) {
  const field = (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement)?.closest('[data-note-field]');
  return field?.isContentEditable && !field.hidden && field.closest('[data-card]')?.dataset.card === selection ? field : null;
}

function rememberNoteRange() {
  const selected = getSelection();
  if (!selected.rangeCount) return;
  const field = noteField(selected.anchorNode);
  if (!field || document.activeElement !== field || !field.contains(selected.focusNode)) return;
  noteRange = selected.getRangeAt(0).cloneRange();
  updateFormatControls();
}

function focusNote(id, key = 'body') {
  const field = cardElement(id)?.querySelector(`[data-note-field="${key}"]`);
  if (!field?.isContentEditable) return;
  if (field.hidden) {
    field.hidden = false;
    layoutWorld();
  }
  field.focus({ preventScroll: true });
  const range = document.createRange();
  range.selectNodeContents(field);
  range.collapse(false);
  const caret = getSelection();
  caret.removeAllRanges();
  caret.addRange(range);
  rememberNoteRange();
  return field;
}

function collapseEmptyTitle(field) {
  if (field.dataset.noteField !== 'title' || field.hidden || findCard(field.closest('[data-card]').dataset.card)?.title) return;
  if (noteRange && field.contains(noteRange.startContainer)) noteRange = null;
  field.hidden = true;
  field.replaceChildren();
  layoutWorld();
  updateFormatControls();
}

function updateFormatControls() {
  const group = inspector.querySelector('.inspector-note-style');
  if (!group) return;
  const anchor = noteRange?.startContainer;
  const rangeField = noteField(anchor);
  const field = rangeField ?? cardElement(selection)?.querySelector('[data-note-field="body"]');
  if (!field) return;
  const element = rangeField ? (anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement) : field;
  const style = getComputedStyle(element);
  const editingTitle = field.dataset.noteField === 'title';
  for (const control of group.querySelectorAll('[data-note-body-only]')) control.disabled = editingTitle;
  const liveSelection = noteField(getSelection().anchorNode);
  for (const button of group.querySelectorAll('[data-note-command][aria-pressed]')) {
    button.setAttribute('aria-pressed', String(Boolean(liveSelection && document.queryCommandState(button.dataset.noteCommand))));
  }
  const size = group.querySelector('[data-note-format="fontSize"]');
  if (document.activeElement !== size) {
    const index = noteSizes.indexOf(Number.parseFloat(style.fontSize));
    size.value = index < 0 ? '' : String(index + 1);
  }
  const textColor = group.querySelector('[data-color-key="text"]');
  setColorButton(textColor, hexTextColor(style.color) || '#28251F');
  const highlight = group.querySelector('[data-color-key="highlight"]');
  const currentHighlight = hexTextColor(style.backgroundColor);
  setColorButton(highlight, currentHighlight || '#F7E7A3', !currentHighlight);
  const paragraph = group.querySelector('[data-note-format="formatBlock"]');
  const block = !editingTitle && element.closest('h2,h3,blockquote');
  if (document.activeElement !== paragraph) paragraph.value = block?.localName || 'p';
}

function commitNote(field) {
  const card = findCard(field.closest('[data-card]')?.dataset.card);
  if (card?.type !== 'note') return;
  const key = field.dataset.noteField;
  const text = field.innerText.replace(/\u00a0/g, ' ');
  const plain = key === 'title' ? text.replace(/[\r\n]+/g, ' ').trim().slice(0, 160) : text.slice(0, 12000);
  field.toggleAttribute('data-empty', !plain.trim());
  const markup = plain.trim() ? sanitizeNoteHTML(field.innerHTML) : '';
  const htmlKey = `${key}Html`;
  if (card[key] === plain && (card[htmlKey] || '') === markup) return;
  const update = () => { card[key] = plain; card[htmlKey] = markup; };
  recordInlineEdit(field, update, () => refreshCardText(card));
}

function recordInlineEdit(field, update, refresh) {
  if (editHistoryField === field) {
    update();
    refresh();
    void save();
  } else {
    change(update, { refresh });
    editHistoryField = field;
  }
}

function formatNote(command, value) {
  const control = inspector.querySelector(`[data-note-command="${command}"],[data-note-format="${command}"]`);
  if (control?.disabled) return;
  rememberNoteRange();
  const savedRange = noteRange?.cloneRange();
  let field = noteField(savedRange?.startContainer);
  if (command === 'fontSize' && (!field || savedRange.collapsed)) {
    setCardTextSize(findCard(selection), noteSizes[Number(value) - 1]);
    return;
  }
  if (field && savedRange.startContainer.isConnected) {
    field.focus({ preventScroll: true });
    const range = getSelection();
    range.removeAllRanges();
    range.addRange(savedRange);
  } else field = focusNote(selection);
  if (!field) return;
  document.execCommand('styleWithCSS', false, command === 'hiliteColor');
  document.execCommand(command, false, value);
  commitNote(field);
  rememberNoteRange();
}

const sameConnection = (edge, other) => edge.from === other?.from && edge.to === other?.to;
const appearanceFields = { background: '--custom-background', topLine: '--top-line' };

function inspectorAction(action, label, svg, attributes = '') {
  return `<button class="inspector-action${action.includes('delete') ? ' danger' : ''}" type="button" data-action="${action}" ${attributes}>${icon(svg)}${label}</button>`;
}

function computedBackground(card) {
  const getBackground = (element) => getComputedStyle(element).backgroundColor;
  const channels = getBackground(cardElement(card.id)).match(/[\d.]+/g)?.map(Number);
  const values = channels?.length === 3 || channels?.[3] > 0 ? channels : getBackground(viewport.closest('.workarea')).match(/\d+/g).map(Number);
  return `#${values.slice(0, 3).map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

function colorField(key, label, custom, fallback, resetLabel) {
  const value = color(custom) || color(fallback) || '#28251F';
  return `<div class="inspector-color"><span class="color-label">${label}</span>
    <button type="button" class="color-button" data-action="color-picker" data-color-key="${key}" data-value="${value}"
      style="--swatch-value:${value}" aria-label="${label}" aria-haspopup="dialog" ${custom === null ? 'data-mixed title="Varios colores"' : custom || key !== 'topLine' ? '' : 'data-unset'}></button>
    ${resetLabel ? `<button type="button" class="icon-button inspector-reset" data-action="reset-appearance" data-field="${key}" aria-label="${resetLabel}" title="${resetLabel}" ${custom || custom === null ? '' : 'hidden'}>${icon('close')}</button>` : ''}
  </div>`;
}

function setColorButton(button, value, unset = false) {
  if (!button) return;
  button.dataset.value = value;
  button.style.setProperty('--swatch-value', value);
  button.toggleAttribute('data-unset', unset);
}

function connectionInspector(edge) {
  const { color: custom, thickness, tipSize, label } = connectionStyle(edge);
  return `${colorField('wire', 'Color de flecha', custom, defaultWireColor(), 'Restaurar color de flecha')}
    <div class="connection-options">
      <label>Grosor<input type="number" data-wire-field="thickness" min="1" max="10" step="1" value="${thickness}"></label>
      <label>Punta<input type="number" data-wire-field="tipSize" min="0" max="28" step="1" value="${tipSize}" title="Usá 0 para una línea sin punta"></label>
    </div>
    <label class="connection-label">Texto (opcional)<input data-wire-field="label" value="${html(label)}" maxlength="120" placeholder="Texto de la flecha"></label>
    <div class="inspector-actions">${inspectorAction('delete-connection', 'Eliminar flecha', 'trash')}</div>`;
}

function textSizeTools(card) {
  return `<label class="card-type-size">Texto de toda la tarjeta
    <select data-card-size aria-label="Tamaño de todo el texto">
      ${mixedOption(card.textSize)}<option value="">Predeterminado</option>
      ${textSizes.map(px => `<option value="${px}" ${px === card.textSize ? 'selected' : ''}>${px} px</option>`).join('')}
    </select></label>`;
}

function setCardTextSize(card, size) {
  const cards = groupSelection.size ? selectedCards() : [card].filter(Boolean);
  if (!cards.length || (size && !textSizes.includes(size))) return;
  change(() => cards.forEach(card => {
    if (size) card.textSize = size;
    else delete card.textSize;
    // Clear local sizes while keeping lists, emphasis, colors and links editable.
    if (card.type !== 'note') return;
    for (const key of ['titleHtml', 'bodyHtml']) {
      if (!card[key]) continue;
      const fragment = document.createElement('template');
      fragment.innerHTML = card[key];
      for (const el of fragment.content.querySelectorAll('font[size], [style]')) {
        el.removeAttribute('size');
        el.style.removeProperty('font-size');
        el.style.removeProperty('line-height');
      }
      card[key] = sanitizeNoteHTML(fragment.innerHTML);
    }
  }));
}

function setNotePaint(card, field, value) {
  for (const key of ['title','body']) {
    if (!card[key]) continue;
    const template = document.createElement('template');
    template.innerHTML = card[key + 'Html'] || html(card[key]);
    for (const node of template.content.querySelectorAll('[style],font[color]')) {
      node.style[field] = '';
      if (field === 'color') node.removeAttribute('color');
    }
    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    for (const text of texts) {
      if (!value || !text.data.trim()) continue;
      let span = text.parentElement;
      if (span?.localName !== 'span' || span.childNodes.length > 1) {
        span = document.createElement('span');
        text.replaceWith(span);
        span.append(text);
      }
      span.style[field] = value;
    }
    if (template.innerHTML.length <= 100000) card[key + 'Html'] = sanitizeNoteHTML(template.innerHTML);
    else toast('Un texto con demasiado formato conservó su color anterior.');
  }
}

function noteStyleControls(card) {
  const groups = [
    [['bold', 'Negrita', true], ['italic', 'Cursiva', true], ['underline', 'Subrayado', true], ['strikeThrough', 'Tachado', true]],
    [['insertUnorderedList', 'Lista con viñetas', true], ['insertOrderedList', 'Lista numerada', true], ['outdent', 'Reducir sangría'], ['indent', 'Aumentar sangría']],
    [['justifyLeft', 'Alinear a la izquierda', true], ['justifyCenter', 'Centrar', true], ['justifyRight', 'Alinear a la derecha', true], ['justifyFull', 'Justificar', true]],
  ];
  return `<div class="inspector-note-style" aria-label="Estilo del texto">
    <div class="note-title-actions">
      ${inspectorAction('add-note-title', 'Añadir título', 'plus', card.title ? 'hidden' : '')}
      ${inspectorAction('remove-note-title', 'Quitar título', 'minus', card.title ? '' : 'hidden')}
    </div>
    <div class="text-options title-font-control">
      ${selectField('Fuente del título', 'titleFont', Object.fromEntries(Object.keys(titleFonts).map(font => [font, (card.font || 'Manrope') === font ? font + ' · igual al texto' : font])), card.titleFont || card.font || 'Manrope')}
    </div>
    ${groups.map((buttons, index) => `<div class="text-styles">${buttons.map(([command, label, toggle]) => `<button type="button" class="icon-button text-style"
      data-note-command="${command}" aria-label="${label}" title="${label}" ${index ? 'data-note-body-only' : ''} ${toggle ? 'aria-pressed="false"' : ''}>${icon(command)}</button>`).join('')}</div>`).join('')}
    <div class="text-options paragraph-options">
      <label>Párrafo<select data-note-format="formatBlock" aria-label="Estilo de párrafo" data-note-body-only>
        <option value="p">Normal</option><option value="h2">Encabezado</option><option value="h3">Subtítulo</option><option value="blockquote">Cita</option>
      </select></label>
      <label>Selección<select data-note-format="fontSize" aria-label="Tamaño de la selección" title="Con texto seleccionado cambia solo ese fragmento"><option value="" disabled selected>—</option>${noteSizes.map((size, index) => `<option value="${index + 1}">${size} px</option>`).join('')}</select></label>
    </div>
    <div class="text-options">
      ${colorField('text', 'Color de texto', '', '#28251F')}
      ${colorField('highlight', 'Resaltado', '', '#F7E7A3')}
    </div>
    <button class="inspector-action clear-text-format" type="button" data-note-command="removeFormat">${icon('removeFormat')} Quitar formato de texto</button>
  </div>`;
}

function imageActions(card) {
  if (!activeImage(card)?.src) return '';
  return inspectorAction('show-image', 'Mostrar en carpeta', 'folder', 'hidden')
    + inspectorAction('save-image', 'Guardar imagen…', 'export');
}

function imageLocations(card) {
  return [card.savedFile, card.sourceFile].filter(Boolean);
}

async function refreshImageLocation(card) {
  const button = inspector.querySelector('[data-action="show-image"]');
  if (!button) return;
  const files = imageLocations(activeImage(card));
  if (files.length) {
    button.hidden = !await api.locateImage(files, false).catch(() => false);
    positionTools();
  }
}

function selectedImages() {
  return Array.from(groupSelection, findCard).filter(card =>
    card && card.type !== 'carousel' && activeImage(card)?.src && !aiJobs.has(card.id));
}

function createCarousel() {
  const images = selectedImages();
  if (images.length < 2) return;
  change(() => {
    const board = activeBoard();
    const carousel = applyDefaults(board, combineImages(board, images));
    selection = carousel.id;
    if (state.references?.length) {
      const ids = new Map();
      for (const board of state.boards) for (const card of board.cards) ids.set(card.id, card.id);
      for (const image of images) ids.set(image.id, selection);
      state.references = mapReferences(state.references, ids);
    }
  });
  toast(`Carrusel creado con ${images.length} imágenes. Deshacé con ${shortcutName('undo')}.`);
}

function canEnlarge(card) {
  return card?.type === 'video' || Boolean(activeImage(card)?.src);
}

function viewMedia(card) {
  if (card.type === 'carousel') return viewCarousel(card);
  closeMenu();
  const video = card.type === 'video';
  const source = () => cardElement(card.id)?.querySelector(video ? '.video-player' : 'img');
  if (source()) openViewer({ slides: [card], current: 0 }, source, null, video ? 'Video' : 'Imagen');
}

function viewCarousel(card) {
  closeMenu();
  openViewer(card, () => cardElement(card.id)?.querySelector('.carousel-frame img'),
    index => showSlide(card, index, false));
}

function showSlide(card, index, transition = true) {
  const count = card.slides.length;
  const next = (index + count) % count;
  if (next === card.current) return;
  editHistoryField = null;
  const direction = index > card.current ? 1 : -1;
  card.current = next;
  const slide = activeImage(card);
  const element = cardElement(card.id);
  const picture = element.querySelector('.carousel-frame img');
  picture.src = mediaURL(slide.src);
  if (transition) animate(picture, [
    { opacity: .25, transform: 'translateX(' + direction * 8 + '%)' },
    { opacity: 1, transform: 'translateX(0)' },
  ], 245);
  element.querySelector('.slide-count').textContent = `${next + 1} / ${count}`;
  element.querySelector('[data-inline-field="slide-title"]').value = slide.title;
  refreshCardText(card);
  if (selection === card.id) updateInspector();
  void save();
}

function moveSlide(card, offset) {
  const index = card.current + offset;
  if (!card.slides[index]) return;
  change(() => {
    const [slide] = card.slides.splice(card.current, 1);
    card.slides.splice(index, 0, slide);
    card.current = index;
  });
}

function separateCarousel(card) {
  const board = activeBoard();
  if (board.cards.length - 1 + card.slides.length > cardLimit) return toast('El tablero admite hasta 2000 tarjetas.');
  change(() => {
    const images = card.slides.map((slide, index) => ({
      ...slide, id: index === 0 ? card.id : uid(), x: card.x, y: card.y,
    }));
    const ids = new Map(card.slides.map((slide, index) => [slide.id, images[index].id]));
    for (const edge of card.slideConnections) {
      board.connections.push({ ...edge, from: ids.get(edge.from), to: ids.get(edge.to) });
    }
    board.cards.splice(board.cards.indexOf(card), 1, ...images);
    selection = images.length === 1 ? images[0].id : null;
    groupSelection = selection ? new Set() : new Set(images.map(image => image.id));
    // Measure captions and variable image heights before arranging the rows.
    const measure = document.createElement('div');
    measure.style.visibility = 'hidden';
    measure.innerHTML = images.map(cardMarkup).join('');
    stage.append(measure);
    const sizes = [...measure.children].map(el => ({ width: el.offsetWidth, height: el.offsetHeight }));
    measure.remove();
    const widths = [0, 0, 0];
    sizes.forEach(({ width }, i) => { widths[i % 3] = Math.max(widths[i % 3], width); });
    let y = card.y;
    images.forEach((image, i) => {
      image.x = canvasCoordinate(widths.slice(0, i % 3).reduce((x, width) => x + width + 24, card.x));
      image.y = canvasCoordinate(y);
      if (i % 3 === 2) y += Math.max(...sizes.slice(i - 2, i + 1).map(size => size.height)) + 24;
    });
  });
}

function carouselActions(card) {
  const last = card.slides.length - 1;
  return `<div class="inspector-actions carousel-actions">
    ${inspectorAction('open-carousel', 'Ampliar carrusel', 'fit')}
    ${inspectorAction('append-slides', 'Añadir imágenes', 'plus')}
    ${last ? `<span class="slide-order-label">Reordenar imagen</span><div class="slide-order">
      <button class="icon-button" type="button" data-action="move-slide-left" aria-label="Mover antes" title="Mover antes" ${card.current === 0 ? 'disabled' : ''}>${icon('previous')}</button>
      <span>${card.current + 1} de ${last + 1}</span>
      <button class="icon-button" type="button" data-action="move-slide-right" aria-label="Mover después" title="Mover después" ${card.current === last ? 'disabled' : ''}>${icon('chevron')}</button>
    </div>
    ${inspectorAction('remove-slide', 'Quitar esta imagen', 'minus')}` : ''}
    ${inspectorAction('split-carousel', 'Separar imágenes', 'grid')}
  </div>`;
}

function appearanceTools(cards) {
  const shared = cards.length > 1;
  const style = shared ? commonStyle(cards) : cards[0];
  return `<div class="inspector-colors">
      ${colorField('background', 'Fondo', style.background, computedBackground(cards[0]), 'Restaurar fondo')}
      ${colorField('topLine', 'Línea superior', style.topLine, '#B45C44', 'Quitar línea superior')}
    </div>
    ${levelControls(activeBoard(), style)}
    <label class="card-type-size">${shared ? 'Fuente' : 'Fuente de la tarjeta'}<select data-card-font>${mixedOption(style.font)}${fontOptions(style.font)}</select></label>
    ${textSizeTools(style)}`;
}

function groupTools(count) {
  const cards = selectedCards();
  const images = selectedImages().length;
  const alignments = [
    ['left', 'Izquierda', 'alignLeft'], ['center', 'Centro horizontal', 'alignCenter'], ['right', 'Derecha', 'alignLeft'],
    ['top', 'Arriba', 'alignTop'], ['middle', 'Centro vertical', 'alignMiddle'], ['bottom', 'Abajo', 'alignTop'],
  ];
  return `${appearanceTools(cards)}
    ${sharedOptions(cards,colorField)}
    <div class="inspector-actions">
      ${cards.some(c => c.frameHeight) && cards.every(c => canFitContent(c)) ? inspectorAction('fit-content','Ajustar al contenido','fit') : ''}
      ${inspectorAction('link-folder','Vincular carpeta','folder')}
      ${cards.some(c => c.folderPath) ? inspectorAction('unlink-folder','Quitar vínculo','minus') : ''}
    </div>
    <h3 class="tool-caption">Organizar</h3>
    ${inspectorAction('create-frame', 'Crear marco', 'grid')}
    ${inspectorAction('save-group', 'Guardar plantilla', 'layers')}
    ${inspectorAction('group-board', 'Crear subtablero', 'folder')}
    ${images >= 2 ? inspectorAction('make-carousel', `Crear carrusel (${images})`, 'carousel') : ''}
    <h3 class="tool-caption">Alinear</h3>
    <div class="align-tools">${alignments.map(([mode, label, glyph]) =>
      `<button class="icon-button" data-action="align" data-mode="${mode}" aria-label="${label}" title="${label}">${icon(glyph)}</button>`).join('')}</div>
    <div class="inspector-actions">
      ${inspectorAction('align', 'Ordenar en fila', 'arrow', 'data-mode="row"')}
      ${inspectorAction('align', 'Ordenar en columna', 'arrow', 'data-mode="column"')}
      ${inspectorAction('duplicate-group', 'Duplicar grupo', 'duplicate')}
      ${inspectorAction('delete-group', `Eliminar ${count} tarjetas`, 'trash')}
    </div>`;
}

function canFitContent(card) {
  return !['image','carousel','video','spritesheet','heading'].includes(card.type);
}

function editingCards(card) {
  return groupSelection.size ? selectedCards() : [card].filter(Boolean);
}

function selectedCards() {
  return activeBoard().cards.filter((card) => groupSelection.has(card.id));
}

function alignGroup(mode) {
  const items = selectedCards().map(card => ({ card, w: card.width, h: cardElement(card.id).offsetHeight }));
  if (!items.length) return;
  const left = Math.min(...items.map(({card}) => card.x));
  const top = Math.min(...items.map(({card}) => card.y));
  const right = Math.max(...items.map(({card, w}) => card.x + w));
  const bottom = Math.max(...items.map(({card, h}) => card.y + h));
  const row = mode === 'row';
  if (row || mode === 'column') {
    const first = row ? 'x' : 'y', second = row ? 'y' : 'x';
    items.sort((a, b) => a.card[first] - b.card[first] || a.card[second] - b.card[second]);
  }
  const origins = new Map(items.map(({card}) => [card.id, { x: card.x, y: card.y }]));
  let x = left, y = top;
  change(() => {
    for (const { card, w, h } of items) {
      switch (mode) {
        case 'left': card.x = left; break;
        case 'right': card.x = canvasCoordinate(right - w); break;
        case 'center': card.x = canvasCoordinate((left + right - w) / 2); break;
        case 'top': card.y = top; break;
        case 'bottom': card.y = canvasCoordinate(bottom - h); break;
        case 'middle': card.y = canvasCoordinate((top + bottom - h) / 2); break;
        case 'row':
        case 'column':
          card.x = canvasCoordinate(x);
          card.y = canvasCoordinate(y);
          if (row) x += w + 24;
          else y += h + 24;
          break;
      }
    }
  });
  if (!motionEnabled() || items.length > 80) return;
  const moving = [];
  for (const { card } of items) {
    const start = origins.get(card.id);
    if (start.x === card.x && start.y === card.y) continue;
    moving.push(animate(cardElement(card.id), [
      { left: start.x + 'px', top: start.y + 'px' },
      { left: card.x + 'px', top: card.y + 'px' },
    ], 260));
  }
  if (moving.length && activeBoard().connections.length) {
    const follow = () => {
      if (!moving[0].effect.target.isConnected) return;
      updateConnectionPaths(stage, cardElement);
      if (moving[0].playState === 'running') requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
  }
}

function duplicateGroup() {
  const board = activeBoard();
  const originals = selectedCards();
  if (!originals.length) return;
  if (board.cards.length + originals.length > cardLimit) return toast('El tablero admite hasta 2000 tarjetas.');
  const { copies, edges } = cloneSelection(originals, board.connections, 32, 32);
  change(() => {
    board.cards.push(...copies);
    board.connections.push(...edges);
    addReferences(copyReferences(state.references, originals, copies));
    groupSelection = new Set(copies.map(card => card.id));
  });
}

function deleteGroup() {
  const board = activeBoard();
  const count = groupSelection.size;
  if (!count) return;
  selectedCards().forEach(cancelAiImage);
  change(() => {
    archive(state, count + ' tarjetas · ' + board.title, [], groupSelection);
    board.cards = board.cards.filter(card => !groupSelection.has(card.id));
    groupSelection.clear();
    pruneConnections(board);
    pruneReferences();
  });
  toast(`${count} tarjetas en la papelera. Deshacé con ${shortcutName('undo')}.`);
}

let floatingTools = true;
let floatingCard = null;
function placementButton() {
  const button = $('placement-mode');
  button.title = floatingTools ? 'Mover opciones a la barra lateral' : 'Mostrar opciones junto a la tarjeta';
  button.setAttribute('aria-pressed', String(floatingTools));
  button.innerHTML = icon(floatingTools ? 'layers' : 'sidebar');
}

function positionTools() {
  if (!floatingCard || inspector.hidden || interaction?.moved) return;
  const anchor = cardElement(floatingCard);
  if (!anchor) return;
  const rect = anchor.getBoundingClientRect();
  const view = viewport.getBoundingClientRect();
  const offscreen = rect.right < view.left || rect.left > view.right || rect.bottom < view.top || rect.top > view.bottom;
  inspector.style.visibility = offscreen ? 'hidden' : '';
  if (offscreen) return;

  const bar = inspector.querySelector('.quick-tools');
  const panel = inspector.querySelector('.side-tools');
  const gap = 16;
  const clamp = (v, min, max) => Math.max(min, Math.min(v, max));
  const place = (el, x, y) => {
    el.style.left = x / uiScale + 'px';
    el.style.top = y / uiScale + 'px';
  };
  const barWidth = bar.offsetWidth * uiScale;
  const barHeight = bar.offsetHeight * uiScale;
  const top = document.querySelector('.window-header').getBoundingClientRect().bottom + 4;
  const barLeft = clamp((rect.left + rect.right - barWidth) / 2, Math.min(view.left + 6, view.right - barWidth - 12), view.right - barWidth - 12);
  let barTop = clamp(rect.top - barHeight - gap, top, innerHeight - barHeight - 12);
  const headerBottom = Math.max(...[$('board-title'), $('board-name'), $('placement-mode').parentElement]
    .map(item => item.getBoundingClientRect())
    .filter(box => box.left < barLeft + barWidth && box.right > barLeft)
    .map(box => box.bottom + 6), top);
  if (barTop < headerBottom) {
    barTop = rect.bottom + gap + barHeight < innerHeight - 12 ? rect.bottom + gap : headerBottom;
  }
  place(bar, barLeft, barTop);

  // Prefer clear space next to the card, then below it or over the insert rail.
  const width = panel.offsetWidth * uiScale;
  const height = Math.min((panel.scrollHeight + 2) * uiScale, innerHeight - view.top - 15);
  const neighbors = Array.from(stage.querySelectorAll('.card:not(.is-selected)'), el => el.getBoundingClientRect());
  const candidates = [];
  function candidate(x, y, limit = innerHeight - 10) {
    if (x < 6 || x + width > view.right - 10 || y < view.top || limit - y < 60) return;
    const bottom = Math.min(y + height, limit);
    if (x < barLeft + barWidth && x + width > barLeft && y < barTop + barHeight && bottom > barTop) return;
    let cost = (height - (bottom - y)) * width * .5;
    if (x < view.left) cost += height * width * .28;
    for (const box of neighbors) {
      const overlapX = Math.min(box.right, x + width) - Math.max(box.left, x);
      const overlapY = Math.min(box.bottom, bottom) - Math.max(box.top, y);
      if (overlapX > 0 && overlapY > 0) cost += overlapX * overlapY;
    }
    candidates.push({ x, y, limit, cost });
  }
  const sideY = clamp(rect.top, view.top + 5, innerHeight - height - 10);
  const center = clamp((rect.left + rect.right - width) / 2, view.left + 5, view.right - width - 12);
  candidate(rect.right + gap, sideY);
  candidate(rect.left - width - gap, sideY);
  candidate(center, Math.max(rect.bottom + gap, barTop + barHeight + 6), innerHeight - 65 * uiScale);
  if (barTop < rect.top) candidate(center, barTop - gap - height, barTop - gap);
  const best = candidates.sort((a, b) => a.cost - b.cost)[0];
  const { x, y, limit } = best || { x: Math.max(6, view.left - width), y: Math.max(view.top + 5, Math.min(innerHeight - 120, barTop + barHeight + 6)), limit: innerHeight - 10 };
  panel.style.maxHeight = Math.max(55, (limit - y) / uiScale) + 'px';
  place(panel, x, y);
}

viewport.addEventListener('scroll', positionTools);
function floatInspector(entering) {
  const bar = document.createElement('div');
  bar.className = 'quick-tools';
  const panel = document.createElement('div');
  panel.className = 'side-tools';
  const actions = inspector.lastElementChild;
  for (const button of actions.querySelectorAll('button')) {
    button.title = button.textContent.trim();
    button.setAttribute('aria-label', button.title);
    bar.append(button);
  }
  bar.append(inspector.querySelector('[data-action="clear-selection"]'));
  panel.append(...inspector.children);
  inspector.append(bar, panel);
  positionTools();
  if (entering) {
    animate(bar, [{ opacity: 0, translate: '0 12px', scale: .92 }, { opacity: 1, translate: 'none', scale: 1 }], 215);
    animate(panel, [{ opacity: 0, translate: '0 10px', scale: .94 }, { opacity: 1, translate: 'none', scale: 1 }], 260,
      { delay: 45, fill: 'backwards' });
  }
}

function updateInspector() {
  boardChat.selectionChanged();
  const card = findCard(selection);
  const edge = activeConnection();
  const count = groupSelection.size;
  const elements = stage.querySelectorAll('.connection');
  for (const element of elements) element.setAttribute('aria-pressed', String(sameConnection(element.dataset, edge)));
  viewport.classList.toggle('is-connecting', Boolean(connectingFrom || interaction?.mode === 'connect'));
  const wasHidden = inspector.hidden;
  inspector.hidden = !card && !edge && !count;
  const entering = floatingCard !== card?.id;
  floatingCard = card && floatingTools ? card.id : null;
  const host = floatingCard ? document.body : $('insert-tools');
  if (inspector.parentElement !== host) host.append(inspector);
  inspector.classList.toggle('floating', Boolean(floatingCard));
  inspector.style.visibility = '';
  insertionPane.hidden = !inspector.hidden && !floatingCard;
  if (!floatingCard && wasHidden !== inspector.hidden) {
    animate(inspector.hidden ? insertionPane : inspector, [
      { opacity: .3, translate: '-8px 0' }, { opacity: 1, translate: 'none' },
    ], 175);
  }
  if (inspector.hidden) return;
  const title = count ? 'Selección' : card?.type === 'carousel' ? 'Carrusel' : card ? 'Editar tarjeta' : 'Editar flecha';
  const caption = count ? `${count} tarjetas seleccionadas` : card ? cardTitle(card, state.boards)
    : `${cardTitle(findCard(edge.from), state.boards)} → ${cardTitle(findCard(edge.to), state.boards)}`;
  const connecting = Boolean(connectingFrom);
  const controls = count ? groupTools(count) : card ? `
    ${appearanceTools([card])}
    ${card.type === 'note' ? noteStyleControls(card) : ''}
    ${card.type === 'carousel' ? carouselActions(card) : ''}
    ${card.type === 'spritesheet' ? `<div class="inspector-actions">
      ${card.src ? inspectorAction('edit-sprite', 'Editar corte y FPS', 'grid') : ''}
      ${inspectorAction('load-sprite', card.src ? 'Cambiar imagen' : 'Cargar imagen', 'import')}
    </div>` : ''}
    ${card.folderPath ? `<div class="folder-tools">
      <span class="folder-name" title="${html(card.folderPath)}">${html(card.folderPath)}</span>
      ${inspectorAction('link-folder', 'Cambiar carpeta', 'folder')}
      ${inspectorAction('unlink-folder', 'Quitar vínculo', 'minus')}
    </div>` : ''}
    <div class="inspector-actions">
      ${card.folderPath ? inspectorAction('open-folder', 'Abrir carpeta', 'folder') : inspectorAction('link-folder', 'Vincular carpeta', 'folder')}
      ${card.type === 'tasks' ? inspectorAction('toggle-done', card.hideDone ? 'Ver completadas' : 'Ocultar completadas', 'eye') +
        `<p class="inspector-hint task-keys">${html(taskHint())}</p>` : ''}
      ${card.type === 'link' ? inspectorAction('refresh-link', 'Actualizar vista previa', 'rotate') : ''}
      ${card.type !== 'carousel' && canEnlarge(card) ? inspectorAction('open-media', 'Ampliar', 'fit') : ''}
      ${imageActions(card)}
      ${inspectorAction('center-card', 'Centrar al 100 %', 'center')}
      ${inspectorAction('card-references', references.has(card.id) ? 'Referencias (' + references.get(card.id).size + ')' : 'Vincular por referencia', 'link')}
      ${inspectorAction('connect-card', 'Conectar', 'connect', `aria-pressed="${connecting}"`)}
      ${connecting ? '<p class="inspector-hint" role="status">Elegí la tarjeta de destino.</p>' : ''}
      ${card.frameHeight && canFitContent(card) ? inspectorAction('fit-content', 'Ajustar al contenido', 'fit') : ''}
      ${inspectorAction('duplicate-card', 'Duplicar', 'duplicate')}
      ${inspectorAction('delete-card', 'Eliminar', 'trash')}
    </div>` : connectionInspector(edge);
  inspector.innerHTML = `<header class="inspector-head"><div><h2 id="inspector-title">${title}</h2><p>${html(caption)}</p></div>
    <button type="button" class="icon-button" data-action="clear-selection" aria-label="Cerrar opciones" title="Cerrar opciones">${icon('close')}</button></header>${controls}`;
  if (floatingCard) floatInspector(entering);
  if (card) {
    inspector.querySelector('[data-action="center-card"]').title = 'Centrar al 100 % (' + shortcutName('center') + ')';
    void refreshImageLocation(card);
  }
  updateFormatControls();
}

function activeConnection() {
  return activeBoard()?.connections.find((edge) => sameConnection(edge, selectedConnection));
}

function defaultWireColor() {
  return document.documentElement.dataset.theme === 'dark' ? '#D9CBBE' : '#786D60';
}

function previewConnection(edge) {
  const wire = [...stage.querySelectorAll('.connection')].find((element) => sameConnection(element.dataset, edge));
  if (!wire) return;
  updateConnectionAppearance(wire, edge);
  updateConnectionPaths(stage, cardElement);
}

function applyCardColor(field, value) {
  const el = cardElement(selection);
  el.style.setProperty(appearanceFields[field], value);
  if (field === 'background') el.dataset.contrast = colorContrast(value);
}

function selectConnection(element) {
  const { from, to } = element.dataset;
  if (!activeBoard()?.connections.some((edge) => sameConnection(edge, { from, to }))) return;
  commitTaskDrafts();
  setCardSelected(selection, false);
  setGroupSelection();
  noteRange = null;
  selection = null;
  connectingFrom = null;
  selectedConnection = { from, to };
  updateInspector();
}

function deleteConnection() {
  if (!selectedConnection) return;
  const board = activeBoard();
  change(() => {
    board.connections = board.connections.filter((edge) => !sameConnection(edge, selectedConnection));
    selectedConnection = null;
  });
}

function addConnection(from, to) {
  const board = activeBoard();
  connectingFrom = null;
  if (!from || !to || from === to || board.connections.some((edge) => sameConnection(edge, { from, to }))) {
    updateInspector();
    return;
  }
  change(() => board.connections.push({ from, to, ...connectionStyle() }));
  if (motionEnabled()) {
    const wire = stage.querySelector('.connection:last-of-type');
    const line = wire.querySelector('.connection-stroke');
    const length = line.getTotalLength();
    animate(line, [
      { strokeDasharray: String(length), strokeDashoffset: String(length) },
      { strokeDasharray: String(length), strokeDashoffset: '0' },
    ], 270);
    animate(wire.querySelector('.connection-tip'), [{ opacity: 0 }, { opacity: 1 }], 135, { delay: 145, fill: 'backwards' });
  }
}

function toggleConnectionMode(card) {
  if (!card) return;
  const wasActive = connectingFrom === card.id;
  select(card.id);
  if (wasActive) return;
  connectingFrom = card.id;
  updateInspector();
  cardElement(card.id)?.focus({ preventScroll: true });
}

function cameraRect() {
  return { x: (viewport.scrollLeft - stage.offsetLeft - panX) / zoom,
    y: (viewport.scrollTop - stage.offsetTop - panY) / zoom,
    width: viewport.clientWidth / zoom, height: viewport.clientHeight / zoom };
}

function captureCamera() {
  const view = cameraRect();
  return { x: view.x + view.width / 2, y: view.y + view.height / 2, zoom };
}

function moveCamera(x, y) {
  zoomMotion?.cancel();
  fitMode = null;
  panCanvas(viewport.clientWidth / 2 + viewport.scrollLeft - stage.offsetLeft - x * zoom,
    viewport.clientHeight / 2 + viewport.scrollTop - stage.offsetTop - y * zoom);
}

function restoreCamera(view) {
  zoomMotion?.cancel();
  zoom = view.zoom;
  fitMode = null;
  layoutWorld();
  viewport.scrollTo(0, 0);
  moveCamera(view.x, view.y);
}

const boardCameras = new Map();
const mapPanel = $('canvas-map');
const refreshMap = canvasMap($('map-preview'), () => {
  const board = activeBoard();
  const cards = [];
  for (const el of stage.querySelectorAll('.card,.canvas-frame')) {
    if (el.hasAttribute('data-frame') && !board?.frames?.[el.dataset.frame]?.collapsed) continue;
    cards.push({ id: el.dataset.card ?? board.frames[el.dataset.frame].members[0], x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth,
      height: el.offsetHeight, selected: el.dataset.card === selection || groupSelection.has(el.dataset.card),
      color: el.style.getPropertyValue('--top-line') });
  }
  $('map-count').textContent = cards.length + (cards.length === 1 ? ' tarjeta' : ' tarjetas');
  return { cards, view: cameraRect(), connections: board?.connections || [] };
}, moveCamera, stepZoom);

function showMap(visible) {
  mapPanel.hidden = !visible;
  $('toggle-map').setAttribute('aria-pressed', String(visible));
  if (visible) refreshMap();
  else if (mapPanel.contains(document.activeElement)) $('toggle-map').focus({ preventScroll: true });
  try { localStorage.setItem('trama.minimap', String(visible)); } catch { /* Session only */ }
}

function editView(board, existing) {
  const current = captureCamera();
  const name = existing?.title || 'Vista ' + ((board.views?.length || 0) + 1);
  formDialog(existing ? 'Cambiar nombre de la vista' : 'Guardar vista',
    textField('Nombre de la vista', 'title', name, 60, true), data => {
      const title = data.get('title').trim();
      if (!title) throw new Error('Escribí un nombre para la vista.');
      if (board.views?.some(view => view !== existing && normalizeSearch(view.title) === normalizeSearch(title))) {
        throw new Error('Ya hay una vista con ese nombre.');
      }
      if (existing) change(() => { existing.title = title; });
      else change(() => (board.views ??= []).push({ title, ...current }));
      toast('Vista guardada.');
    });
  dialogContent.querySelector('input').select();
}

function openViews() {
  const board = activeBoard();
  if (!board) return;
  const views = board.views || [];
  showDialog('Vistas guardadas', `<div class="saved-views">
    ${views.map((view, i) => `<div class="saved-view">
      <button class="saved-target" data-view-index="${i}" title="${html(view.title)}">
        ${icon('bookmark')}<strong>${html(view.title)}</strong><small>${Number((view.zoom * 100).toPrecision(3))} %</small>
      </button>
      <button type="button" class="icon-button" title="Cambiar nombre" aria-label="Cambiar nombre de ${html(view.title)}" data-view-edit="${i}">${icon('edit')}</button>
      <button type="button" class="icon-button" title="Eliminar vista" aria-label="Eliminar vista ${html(view.title)}" data-view-remove="${i}">${icon('trash')}</button>
    </div>`).join('') || '<p>Guardá esta parte del lienzo para volver a la misma posición y al mismo zoom.</p>'}
    </div>
    <div class="dialog-actions"><button type="button" id="save-view" class="button button-primary">${icon('plus')} Guardar vista actual</button></div>`);
  $('save-view').onclick = () => {
    if (views.length === 50) return toast('El tablero admite 50 vistas. Quitá una para poder añadir otra.');
    editView(board);
  };
  dialogContent.querySelector('.saved-views').onclick = event => {
    const button = event.target.closest('button');
    if (!button || board !== activeBoard()) return;
    const { viewIndex, viewEdit, viewRemove } = button.dataset;
    if (viewEdit !== undefined) return editView(board, views[viewEdit]);
    if (viewRemove !== undefined) {
      change(() => { views.splice(Number(viewRemove),1); });
      openViews();
      return;
    }
    const view = views[viewIndex];
    if (!view) return;
    dialog.close();
    rememberJump();
    select(null);
    restoreCamera(view);
    updateReferenceBack();
    viewport.focus({ preventScroll: true });
  };
  dialogContent.querySelector('.saved-target')?.focus();
}

function cardBounds() {
  const cards = stage.querySelectorAll('.card,.canvas-frame');
  if (!cards.length) return null;
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const card of cards) {
    const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = card;
    bounds.left = Math.min(bounds.left, left);
    bounds.top = Math.min(bounds.top, top);
    bounds.right = Math.max(bounds.right, left + width);
    bounds.bottom = Math.max(bounds.bottom, top + height);
  }
  return bounds;
}

function layoutWorld() {
  layoutFrames();
  if (!activeBoard()) return;
  refreshMap();
  queueVisibility();
  const bounds = cardBounds();
  const gutter = stage.offsetLeft;
  stage.style.width = bounds ? '0' : `${Math.max(0, viewport.clientWidth - gutter * 2) / zoom}px`;
  const width = bounds ? Math.max(0, bounds.right) - Math.min(0, bounds.left) : 0;
  const height = bounds ? Math.max(370, bounds.bottom) - Math.min(0, bounds.top) : 370;
  world.style.width = `${Math.ceil(gutter * 2 + width * zoom)}px`;
  world.style.height = `${Math.ceil(stage.offsetTop + height * zoom + 84)}px`;
  stage.style.transform = `scale(${zoom})`;
  setSpriteZoom(zoom);
  stage.style.setProperty('--handle-scale', 1 / zoom);
  world.style.backgroundSize = `${Math.max(9, 19 * zoom)}px ${Math.max(9, 19 * zoom)}px`;
  const percent = zoom * 100;
  $('zoom-label').textContent = `${percent < 15 ? Number(percent.toPrecision(2)) : Math.round(percent)}%`;
  updateConnectionPaths(stage, cardElement);
  positionTools();
}

function panCanvas(x, y) {
  refreshMap();
  queueVisibility();
  panX = x;
  panY = y;
  camera.style.transform = `translate(${x}px, ${y}px)`;
  world.style.backgroundPosition = `${x}px ${y}px`;
  positionTools();
}

function fit(mode = 'width') {
  const bounds = cardBounds();
  const availableWidth = Math.max(1, viewport.clientWidth - stage.offsetLeft * 2 - 2);
  const availableHeight = Math.max(1, viewport.clientHeight - stage.offsetTop - 67);
  const widthScale = bounds ? availableWidth / (bounds.right - bounds.left) : 1;
  const heightScale = mode === 'all' && bounds ? availableHeight / (bounds.bottom - bounds.top) : 1;
  const scale = Math.min(1, widthScale, heightScale);
  zoom = scale < steps[0] ? scale : Math.floor(scale * 100) / 100;
  fitMode = mode;
  panCanvas(bounds ? -bounds.left * zoom : 0, bounds ? -bounds.top * zoom : 0);
  layoutWorld();
  viewport.scrollTo(0, 0);
}

function setZoom(value, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
  const next = Math.min(2, Math.max(Math.min(steps[0], zoom), value));
  if (next === zoom) return;
  const contentX = (x + viewport.scrollLeft - stage.offsetLeft - panX) / zoom;
  const contentY = (y + viewport.scrollTop - stage.offsetTop - panY) / zoom;
  zoom = next;
  fitMode = null;
  layoutWorld();
  const left = contentX * zoom + stage.offsetLeft - x;
  const top = contentY * zoom + stage.offsetTop - y;
  viewport.scrollTo(left + panX, top + panY);
  panCanvas(viewport.scrollLeft - left, viewport.scrollTop - top);
}

function smoothZoom(update) {
  if (!motionEnabled()) return update();
  const start = stage.getBoundingClientRect();
  const scale = new DOMMatrix(getComputedStyle(stage).transform).a;
  zoomMotion?.cancel();
  update();
  const end = stage.getBoundingClientRect();
  zoomMotion = animate(stage, [
    { transform: `translate(${start.left - end.left}px, ${start.top - end.top}px) scale(${scale})` },
    { transform: `scale(${zoom})` },
  ], 210);
}

function centerCard(card) {
  const el = card && cardElement(card.id);
  if (!el) return;
  smoothZoom(() => {
    fitMode = null;
    zoom = 1;
    layoutWorld();
    viewport.scrollTo(0, 0);
    panCanvas((viewport.clientWidth - el.offsetWidth) / 2 - stage.offsetLeft - el.offsetLeft,
      (viewport.clientHeight - el.offsetHeight) / 2 - stage.offsetTop - el.offsetTop);
  });
  if (zoomMotion) zoomMotion.finished.then(positionTools, () => {});
}

function stepZoom(direction) {
  const options = direction > 0 ? steps : [...steps].reverse();
  const next = options.find((value) => (value - zoom) * direction > .001);
  if (next !== undefined) smoothZoom(() => setZoom(next));
}

// Empty shells keep geometry for wires, marquee and zoom without retaining
// offscreen editors, decoded images, video decoders or canvas backing stores.
const measured = new Map();
const pausedPlayers = new Map();
let visibilityFrame;
function visibleArea() {
  const x = viewport.scrollLeft - stage.offsetLeft - panX;
  const y = viewport.scrollTop - stage.offsetTop - panY;
  return { left: (x - 180) / zoom, top: (y - 180) / zoom,
    right: (x + viewport.clientWidth + 180) / zoom, bottom: (y + viewport.clientHeight + 180) / zoom };
}
function cardHeight(card) {
  return measured.get(card.id) || card.frameHeight || card.height || (card.type === 'heading' ? 30 : 130);
}
function inView(card, area) {
  return card.id === selection || aiJobs.has(card.id) ||
    (card.x <= area.right && card.y <= area.bottom && card.x + card.width >= area.left && card.y + cardHeight(card) >= area.top);
}
function shell(card) {
  return `<article class="card${groupSelection.has(card.id) ? ' is-group-selected' : ''}" ${lockedCards.has(card.id) ? 'inert' : ''} data-sleeping data-card="${html(card.id)}"
    style="left:${card.x}px;top:${card.y}px;width:${card.width}px;height:${cardHeight(card)}px;visibility:hidden"></article>`;
}
function hydrateCard(el) {
  const card = findCard(el.dataset.card);
  if (!card) return;
  el.outerHTML = cardMarkup(card);
  const live = cardElement(card.id);
  for (const input of live.querySelectorAll('[data-partial]')) input.indeterminate = true;
  const loading = live.querySelector('.link-loading');
  if (loading && linkJobs.has(card.id)) loading.hidden = false;
  const video = live.querySelector('video,audio');
  const resume = pausedPlayers.get(card.id);
  if (video && resume) {
    video.currentTime = resume.time;
    video.muted = resume.muted;
    video.volume = resume.volume;
    if (resume.playing) video.play().catch(() => {});
    pausedPlayers.delete(card.id);
  }
}
function queueVisibility() {
  if (visibilityFrame) return;
  visibilityFrame = requestAnimationFrame(() => {
    visibilityFrame = 0;
    const board = activeBoard();
    if (!board || (interaction && interaction.mode !== 'pan')) return;
    const area = visibleArea();
    let changed = false;
    const nodes = stage.querySelectorAll('.card');
    visibleBoard(board).cards.forEach((card, i) => {
      const el = nodes[i];
      if (!el || el.dataset.card !== card.id) return;
      if (inView(card, area)) {
        if (el.hasAttribute('data-sleeping')) { hydrateCard(el); changed = true; }
      } else if (el.childElementCount && !el.contains(document.activeElement)) {
        measured.set(card.id, el.offsetHeight);
        if (inView(card, area)) return;
        const video = el.querySelector('video,audio');
        if (video) {
          pausedPlayers.set(card.id, { time: video.currentTime, volume: video.volume, muted: video.muted, playing: !video.paused });
          video.pause();
        }
        el.outerHTML = shell(card);
        changed = true;
      }
    });
    if (changed) {
      mountSprites(stage, board);
      refreshAiCards();
      layoutWorld();
    }
  });
}
viewport.addEventListener('scroll', queueVisibility);
viewport.addEventListener('scroll', refreshMap);

function renderStage(boardId, markup) {
  const previous = [...stage.children];
  const players = [...stage.querySelectorAll('video,audio')];
  const byCard = new Map(players.map((player) => [player.closest('[data-card]').dataset.card, player]));
  const template = document.createElement('template');
  template.innerHTML = markup;
  const reused = new Set();
  const replacements = [];
  if (boardId === renderedBoardId) {
    for (const player of template.content.querySelectorAll('video,audio')) {
      const existing = byCard.get(player.closest('[data-card]').dataset.card);
      if (!existing || existing.getAttribute('src') !== player.getAttribute('src')) continue;
      existing.setAttribute('aria-label', player.getAttribute('aria-label'));
      player.removeAttribute('src');
      replacements.push([player, existing]);
      reused.add(existing);
    }
  }
  const added = [];
  if (boardId && boardId === renderedBoardId && motionEnabled()) {
    const existing = new Set(previous.map(element => element.dataset.card));
    for (const card of template.content.querySelectorAll('.card')) {
      if (!existing.has(card.dataset.card)) added.push(card);
    }
  }
  stage.append(template.content);
  for (const [placeholder, existing] of replacements) {
    placeholder.parentElement.moveBefore(existing, placeholder);
    placeholder.remove();
    existing.nextElementSibling.hidden = !existing.error;
  }
  for (const player of players) if (!reused.has(player)) player.pause();
  for (const child of previous) child.remove();
  if (added.length <= 24) {
    added.forEach((element, i) => {
      const motion = animate(element, [
        { opacity: .2, scale: .955, translate: '0 6px' }, { opacity: 1, scale: 1, translate: 'none' },
      ], 200, { delay: Math.min(i, 5) * 19, fill: 'backwards' });
      if (element.dataset.card === selection) motion?.finished.then(positionTools, () => {});
    });
  }
  if (renderedBoardId !== boardId) {
    zoomMotion?.cancel();
    animate(boardId ? viewport : $('home-view'), [{ opacity: .35 }, { opacity: 1 }], 220);
  }
  renderedBoardId = boardId;
  mountSprites(stage, activeBoard());
}

function render(resetView = false) {
  mcp.sync();
  const board = activeBoard();
  references = referenceIndex(state.references);
  referencedCards = new Map();
  if (references.size) {
    for (const item of state.boards) {
      for (const card of item.cards) {
        if (references.has(card.id)) referencedCards.set(card.id, { card, board: item });
      }
    }
  }
  updateReferenceBack();
  $('saved-views').classList.toggle('has-views', Boolean(board?.views?.length));
  if (interaction && interaction.mode !== 'pan') {
    endInteraction({ pointerId: interaction.id, type: 'pointercancel' }, false);
  }
  if (state.active !== renderedBoardId || selection) groupSelection.clear();
  $('boards').innerHTML = sidebar(state.boards, state.active);
  const homeButton = document.querySelector('.nav-item[data-action="home"]');
  if (board) homeButton.removeAttribute('aria-current');
  else homeButton.setAttribute('aria-current', 'page');
  $('breadcrumbs').innerHTML = breadcrumbs(state.boards, board);
  $('board-view').hidden = !board;
  boardChat.sync();
  $('focus-mode').hidden = !board;
  if (!board && document.querySelector('.window.focus-mode')) actions.focus();
  $('home-view').hidden = Boolean(board);
  $('board-menu').title = board ? 'Opciones del tablero' : 'Opciones del espacio';
  $('board-menu').setAttribute('aria-label', $('board-menu').title);
  $('export').title = board ? 'Exportar este tablero' : 'Exportar todos los tableros';
  $('export').disabled = !state.boards.length;
  updateHistoryButtons();
  document.title = board ? `${board.title} · Trama` : 'Trama';
  if (!board) {
    renderStage(null, '');
    inspector.hidden = true;
    insertionPane.hidden = false;
    $('home-grid').innerHTML = overview(state.boards);
    return;
  }
  $('board-title').textContent = board.title;
  $('board-description').textContent = board.description;
  $('board-description').title = board.description;
  $('board-title').title = board.title + ' · Clic para cambiar el nombre';
  $('board-icon').outerHTML = boardIcon(board, 'board-icon');
  if (selection || !board.connections.some((edge) => sameConnection(edge, selectedConnection))) selectedConnection = null;
  if (connectingFrom !== selection) connectingFrom = null;
  noteRange = null;
  const area = visibleArea();
  const visible = visibleBoard(board);
  lockedCards = new Set(board.frames?.filter(f => f.locked).flatMap(f => f.members));
  if (groupSelection.size) {
    const available = new Set(visible.cards.map(card => card.id));
    groupSelection = new Set([...groupSelection].filter(id => !lockedCards.has(id) && available.has(id)));
  }
  const cards = visible.cards.map(card => inView(card, area) || (!card.frameHeight && !measured.has(card.id) && card.type !== 'image')
    ? cardMarkup(card) : shell(card));
  renderStage(board.id, board.cards.length ? (board.frames ?? []).map(frameMarkup).join('') + renderConnectionLayer(visible, state.boards) + cards.join('') : emptyBoard);

  for (const [id, job] of linkJobs) {
    const loading = cardElement(id)?.querySelector('.link-loading');
    if (loading && findCard(id)?.url === job.url) loading.hidden = false;
  }
  for (const checkbox of stage.querySelectorAll('input[data-partial]')) checkbox.indeterminate = true;
  updateInspector();
  refreshAiCards();
  if (resetView) fit();
  else layoutWorld();
}

function cardMarkup(card) {
  return renderCard(card, state.boards, card.id === selection, groupSelection.has(card.id),
    referenceSummary(card.id), lockedCards.has(card.id), activeBoard()?.design);
}

function updateHistoryButtons() {
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
}

function change(update, options = {}) {
  if (!options.refresh) commitTaskDrafts();
  editHistoryField = null;
  const before = rows(state, snapshot);
  update();
  if (!options.refresh) {
    for (const board of state.boards) {
      if (board.frames?.length) tidyFrames(board);
    }
  }
  snapshot = rows(state, before);
  const patch = difference(snapshot, before);
  if (patch.length) {
    past.push({ patch, active: before.get('root').active });
    if (past.length > 30) past.shift();
    future.length = 0;
  }
  if (options.refresh) {
    options.refresh();
    updateHistoryButtons();
  } else render(options.resetView);
  void save();
  if (options.reveal) revealSelection();
}

function traverse(from, to) {
  commitTaskDrafts();
  if (!from.length) return;
  const oldBoard = state.active;
  const { patch, active } = from.pop();
  const result = reverseEdit(state, patch);
  to.push({ patch: result.inverse, active: state.active });
  state = result.state;
  state.active = active;
  editHistoryField = null;
  selection = null;
  groupSelection.clear();
  selectedConnection = null;
  connectingFrom = null;
  render(oldBoard !== state.active);
  void save();
}

function navigate(id) {
  if (id && !state.boards.some((board) => board.id === id)) return;
  if (id === state.active) return;
  commitTaskDrafts();
  if (activeBoard()) boardCameras.set(state.active, fitMode ? { fitMode } : captureCamera());
  state.active = id;
  selection = null;
  selectedConnection = null;
  connectingFrom = null;
  render(true);
  const previous = boardCameras.get(id);
  if (previous?.zoom) restoreCamera(previous);
  else if (previous?.fitMode === 'all') fit('all');
  void save();
}

function revealSelection() {
  revealElement(cardElement(selection));
}

function revealElement(card) {
  if (!card) return;
  const bounds = viewport.getBoundingClientRect();
  const box = card.getBoundingClientRect();
  const margin = 16;
  function offset(start, end, min, size) {
    const first = min + margin;
    const last = min + size - margin;
    if (start < first || end - start > last - first) return first - start;
    return Math.min(0, last - end);
  }
  const dx = offset(box.left, box.right, bounds.left, viewport.clientWidth);
  const dy = offset(box.top, box.bottom, bounds.top, viewport.clientHeight);
  if (!dx && !dy) return;
  fitMode = null;
  const { scrollLeft, scrollTop } = viewport;
  viewport.scrollTo(scrollLeft - dx, scrollTop - dy);
  panCanvas(panX + dx + viewport.scrollLeft - scrollLeft, panY + dy + viewport.scrollTop - scrollTop);
}

function nextPosition() {
  const bounds = cardBounds();
  if (!bounds) return { x: 0, y: 0 };
  const visibleWidth = Math.max(300, (viewport.clientWidth - stage.offsetLeft * 2) / zoom);
  return bounds.right - bounds.left + 320 <= visibleWidth
    ? { x: canvasCoordinate(bounds.right + 21), y: bounds.top }
    : { x: bounds.left, y: canvasCoordinate(bounds.bottom + 21) };
}

function openPopover(anchor, markup, { palette = false } = {}) {
  if (menuAnchor === anchor && !popover.hidden) { closeMenu(true); return; }
  closeMenu();
  menuAnchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  popover.classList.toggle('palette-popover', palette);
  popover.setAttribute('role', palette ? 'dialog' : 'menu');
  if (palette) popover.setAttribute('aria-label', 'Elegir color');
  else popover.removeAttribute('aria-label');
  popover.innerHTML = markup;
  popover.hidden = false;
  const box = anchor.getBoundingClientRect();
  const { width, height } = popover.getBoundingClientRect();
  const desiredLeft = palette && box.right + width + 14 < innerWidth ? box.right + 7 : box.left;
  const left = Math.max(8, Math.min(desiredLeft, innerWidth - width - 8));
  const desiredTop = palette ? box.top : box.bottom + height + 10 < innerHeight ? box.bottom + 5 : box.top - height - 5;
  const top = Math.max(8, Math.min(desiredTop, innerHeight - height - 8));
  Object.assign(popover.style, { left: `${left / uiScale}px`, top: `${top / uiScale}px` });
  popover.querySelector('button[aria-pressed="true"],button[aria-checked="true"]')?.focus({ preventScroll: true });
  if (!popover.contains(document.activeElement)) popover.querySelector('button')?.focus({ preventScroll: true });
}

function openMenu(anchor, entries) {
  openPopover(anchor, entries.map((entry) => entry ?
    `<button class="menu-item${entry.danger ? ' danger' : ''}" role="menuitem" data-action="${entry.action}"
       ${entry.card ? `data-card-target="${html(entry.card)}"` : ''}>${icon(entry.icon)}${entry.label}</button>` :
    '<div class="menu-separator" role="separator"></div>').join(''));
}

function closeMenu(returnFocus = false) {
  popover.hidden = true;
  menuAnchor?.setAttribute('aria-expanded', 'false');
  if (returnFocus) menuAnchor?.focus();
  menuAnchor = null;
}

function openAccessibility(anchor) {
  openPopover(anchor, `<div class="menu-heading" role="presentation">Tamaño de la interfaz</div>${uiScales.map((scale) => `
    <button type="button" class="menu-item" role="menuitemradio" aria-checked="${scale === uiScale}" data-action="ui-scale" data-scale="${scale}">
      <span class="scale-check">${scale === uiScale ? icon('check') : ''}</span>Interfaz al ${Math.round(scale * 100)} %
    </button>`).join('')}
    <div class="menu-separator" role="separator"></div>
    <button type="button" class="menu-item" role="menuitemcheckbox" aria-checked="${!motionEnabled()}" data-action="reduce-motion">
      <span class="scale-check">${motionEnabled() ? '' : icon('check')}</span>Reducir movimiento
    </button>`);
}

function setUiScale(button) {
  const scale = Number(button.dataset.scale);
  closeMenu(true);
  if (!uiScales.includes(scale) || uiScale === scale) return;
  uiScale = scale;
  if (activeBoard()) fitMode = null;
  applyUiScale();
  try {
    localStorage.setItem(scaleKey, String(scale));
  } catch (error) {
    console.error(error);
  }
}

function chooseColor(key, value) {
  const selected = color(value);
  if (!selected) return;
  const index = Number(menuAnchor?.dataset.colorIndex);
  closeMenu(true);
  if (key === 'text' || key === 'highlight') {
    formatNote(key === 'text' ? 'foreColor' : 'hiliteColor', selected);
    setColorButton(inspector.querySelector(`[data-color-key="${key}"]`), selected);
    return;
  }
  if (key === 'wire') {
    const edge = activeConnection();
    if (!edge || edge.color === selected) return;
    change(() => { edge.color = selected; }, { refresh: () => {
      previewConnection(edge);
      refreshColorField(key, selected);
    } });
    return;
  }
  if (groupSelection.size) {
    const cards = selectedCards();
    if (paintKeys.includes(key)) change(() => {
      for (const card of cards) {
        delete card[key + 'Level'];
        card[key] = selected;
      }
    });
    if (key === 'heading' && cards.every(c => c.type === 'heading')) {
      change(() => cards.forEach(card => { card.color = selected; }));
    }
    if (['allText','allHighlight'].includes(key) && cards.every(c => c.type === 'note')) {
      change(() => cards.forEach(card => setNotePaint(card,key === 'allText' ? 'color' : 'backgroundColor',selected)));
    }
    return;
  }
  const card = findCard(selection);
  if (!card) return;
  if (key === 'heading' && card.type === 'heading') {
    if (card.color !== selected) change(() => { card.color = selected; });
    return;
  }
  if (card.type === 'palette' && key === 'palette-add') {
    if (card.colors.length < 8 && !card.colors.includes(selected)) change(() => card.colors.push(selected));
    return;
  }
  if (card.type === 'palette' && key === 'palette-item') {
    if (card.colors[index] && card.colors[index] !== selected) change(() => { card.colors[index] = selected; });
    return;
  }
  if (!Object.hasOwn(appearanceFields, key)) return;
  if (card[key + 'Level']) {
    change(() => {
      delete card[key + 'Level'];
      card[key] = selected;
    });
    return;
  }
  if (card[key] === selected) return;
  change(() => { card[key] = selected; }, { refresh: () => {
    applyCardColor(key, selected);
    refreshColorField(key, selected);
  } });
}

function refreshColorField(key, selected) {
  const button = inspector.querySelector(`[data-color-key="${key}"]`);
  if (!button) return;
  setColorButton(button, selected);
  const reset = button.closest('.inspector-color').querySelector('.inspector-reset');
  if (reset) reset.hidden = false;
}

const entry = (action, label, svg, card, danger) => ({ action, label, icon: svg, card, danger });

function showDialog(title, content) {
  closeMenu();
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialogContent.innerHTML = `<section class="dialog-inner"><header class="dialog-heading"><h2 id="dialog-title">${html(title)}</h2>
    <button type="button" class="icon-button" data-action="close-dialog" aria-label="Cerrar">${icon('close')}</button></header>${content}</section>`;
  if (!dialog.open) dialog.showModal();
  dialogContent.querySelector('input, textarea, .dialog-actions button')?.focus();
}

function formDialog(title, fields, handle, label = 'Guardar') {
  showDialog(title, `<form>${fields}<p class="dialog-error" role="alert"></p>
    <div class="dialog-actions"><button type="button" class="button button-subtle" data-action="close-dialog">Cancelar</button>
    <button type="submit" class="button button-primary">${label}</button></div></form>`);
  const form = dialogContent.querySelector('form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      handle(new FormData(form));
      dialog.close();
    } catch (error) {
      form.querySelector('.dialog-error').textContent = error.message;
    }
  });
}

function textField(label, name, value = '', limit = 160, required = false) {
  return `<label>${label}<input name="${name}" value="${html(value)}" maxlength="${limit}" ${required ? 'required' : ''}></label>`;
}

function textArea(label, name, value = '', limit = 12000) {
  return `<label>${label}<textarea name="${name}" maxlength="${limit}">${html(value)}</textarea></label>`;
}

function selectField(label, name, choices, selected) {
  return `<label>${label}<select name="${name}">${Object.entries(choices).map(([value, title]) => `
    <option value="${value}" ${value === selected ? 'selected' : ''}>${title}</option>`).join('')}</select></label>`;
}

function renameBoard(board, name) {
  if (name && board.title !== name) change(() => { board.title = name; });
}

const boardName = $('board-name');
function editBoardName() {
  $('board-title').hidden = true;
  boardName.hidden = false;
  boardName.value = activeBoard().title;
  boardName.select();
}

$('board-title').addEventListener('keydown', event => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    event.stopPropagation();
    editBoardName();
  }
});
boardName.addEventListener('keydown', event => {
  if (event.key === 'Escape') boardName.value = activeBoard().title;
  if (['Escape', 'Enter'].includes(event.key) && !event.isComposing) boardName.blur();
});
boardName.addEventListener('blur', () => {
  boardName.hidden = true;
  $('board-title').hidden = false;
  renameBoard(activeBoard(), boardName.value.trim());
});
$('boards').addEventListener('contextmenu', event => {
  const item = event.target.closest('[data-board]');
  if (!item) return;
  event.preventDefault();
  openMenu(item, [entry('rename-board', 'Cambiar nombre', 'edit', item.dataset.board),
    entry('edit-board-icon', 'Cambiar icono', 'image', item.dataset.board)]);
});

function boardEditor(existing, parentId = null, placement, cards) {
  let readIcon;
  const title = existing ? 'Editar tablero' : parentId ? 'Nuevo subtablero' : 'Nuevo tablero';
  formDialog(title, textField('Nombre', 'title', existing?.title, 160, true) +
    textArea('Descripción', 'description', existing?.description, 400) + iconPickerMarkup(), (data) => {
    const name = data.get('title').trim();
    if (!name) throw new Error('Escribí un nombre para el tablero.');
    const values = { title: name, description: data.get('description').trim(), ...readIcon() };
    if (existing) {
      change(() => Object.assign(existing, values));
      return;
    }
    if (state.boards.length >= boardLimit) throw new Error('El espacio admite hasta 300 tableros.');
    if (!cards && state.boards.find(board => board.id === parentId)?.cards.length >= cardLimit) throw new Error('El tablero admite hasta 2000 tarjetas.');
    const board = { ...values, id: uid(), parentId, cards: [], connections: [] };
    const card = { id: uid(), type: 'board', boardId: board.id, title: '', width: 295, ...squareFrame('board', 295), ...(placement ?? nextPosition()) };
    change(() => {
      const parent = state.boards.find((candidate) => candidate.id === parentId);
      applyDefaults(parent, card);
      if (cards) {
        board.cards = cards;
        for (const item of cards) syncLevels(item);
        board.connections = replaceGroup(parent, cards, card);
        const children = new Set(cards.filter(item => item.type === 'board').map(item => item.boardId));
        for (const child of state.boards) {
          if (child.parentId === parent.id && children.has(child.id) &&
              !parent.cards.some(item => item.boardId === child.id)) child.parentId = board.id;
        }
      } else parent?.cards.push(card);
      state.boards.push(board);
      if (placement) selection = card.id;
      else {
        state.active = board.id;
        selection = null;
      }
    }, { resetView: !placement });
  }, existing ? 'Guardar' : 'Crear tablero');
  readIcon = bindIconPicker(dialogContent.querySelector('form'), state.boards, existing, api);
}

async function previewThumbnail(image) {
  if (!image?.bytes?.length) return '';
  const blob = new Blob([image.bytes], { type: image.mime });
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, 720 / bitmap.width, 480 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', .82);
  } finally {
    bitmap.close();
  }
}

function refreshLink(card) {
  const element = cardElement(card.id);
  if (!element || element.hasAttribute('data-sleeping')) return;
  const preview = element.querySelector('.link-preview');
  preview.hidden = !card.preview;
  preview.innerHTML = linkContent(card);
  element.querySelector('[data-inline-display="detail"]').textContent = linkDomain(card.url);
  element.querySelector('.link-loading').hidden = linkJobs.get(card.id)?.url !== card.url;
  refreshCardText(card);
}

async function fetchLinkPreview(card, manual = false) {
  const { id, url } = card;
  if (!url) return openInlineEditor(card, 'url');
  if (linkJobs.get(id)?.url === url) return;
  const job = { url, boardId: state.active };
  linkJobs.set(id, job);
  refreshLink(card);
  let preview;
  try {
    const result = await api.linkPreview(url);
    if (result && linkJobs.get(id) === job) {
      const image = await previewThumbnail(result.image).catch(() => '');
      preview = normalizePreview({ ...result, image });
      if (preview) await detachImages({ preview });
    }
  } catch { /* Keep the link usable when the website cannot be reached. */ }
  if (linkJobs.get(id) !== job) return;
  linkJobs.delete(id);
  const board = state.boards.find(item => item.id === job.boardId);
  const current = board?.cards.find(item => item.id === id);
  if (current?.url !== url) return;
  if (preview) {
    current.preview = preview;
    void save();
  }
  if (board === activeBoard()) {
    refreshLink(current);
    if (manual && !preview) toast('No se encontró una vista previa disponible.');
  }
}

function refreshCardText(card) {
  const element = cardElement(card.id);
  if (!element) return;
  const title = cardTitle(card, state.boards);
  element.setAttribute('aria-label', title);
  if (references.has(card.id)) {
    for (const id of references.get(card.id)) {
      const badge = cardElement(id)?.querySelector('.reference-badge');
      if (badge && references.get(id)?.size === 1) badge.outerHTML = referenceBadge(referenceSummary(id));
    }
  }
  for (const field of element.querySelectorAll('[data-inline-display="title"]')) {
    field.textContent = title;
    if (field.hasAttribute('title')) field.title = title;
  }
  const image = element.querySelector('img');
  if (image && card.type !== 'link') image.alt = title;
  element.querySelector('video,audio')?.setAttribute('aria-label', title);
  if (card.id === selection) {
    const caption = inspector.querySelector('.inspector-head p');
    if (caption) caption.textContent = title;
    if (card.type === 'note') {
      inspector.querySelector('[data-action="add-note-title"]')?.toggleAttribute('hidden', Boolean(card.title));
      inspector.querySelector('[data-action="remove-note-title"]')?.toggleAttribute('hidden', !card.title);
    }
  }
  layoutWorld();
}

function designForm(element, designing) {
  element.classList.toggle('designing', designing);
  element.querySelector('[data-action="design-form"] span').textContent = designing ? 'Responder' : 'Editar preguntas';
  layoutWorld();
}

function changeQuestions(card, update) {
  change(update);
  designForm(cardElement(card.id), true);
}

function commitCardField(input, final = false) {
  const field = input.dataset.inlineField;
  const card = findCard(input.closest('[data-card]')?.dataset.card);
  if (!card || !field) return;
  const value = input.value.trim();
  const element = cardElement(card.id);
  if (card.type === 'table' && field === 'cell') {
    const row = card.rows[input.dataset.row], col = input.dataset.col;
    if (row[col] !== input.value) recordInlineEdit(input, () => { row[col] = input.value; }, () => {
      input.previousElementSibling.textContent = input.value || ' ';
      layoutWorld();
    });
    return;
  }
  if (card.type === 'form' && ['label','kind','answer'].includes(field)) {
    const q = card.questions[input.dataset.inlineIndex];
    const next = input.type === 'checkbox' ? input.checked : input.value.slice(0, 1000);
    if (!q || q[field] === next) return;
    if (field === 'kind') {
      if (Object.hasOwn(questionTypes, next)) changeQuestions(card, () => Object.assign(q, question(q.label, next)));
      return;
    }
    recordInlineEdit(input, () => { q[field] = next; }, () => {
      if (field === 'label') {
        const label = input.closest('.question').querySelector('label');
        label.firstElementChild.textContent = value || 'Pregunta ' + (Number(input.dataset.inlineIndex) + 1);
        label.lastElementChild.setAttribute('aria-label', label.firstElementChild.textContent);
      }
      layoutWorld();
    });
    return;
  }
  if (card.type === 'sheet' && ['name', 'value'].includes(field)) {
    const item = card.fields[input.dataset.inlineIndex];
    if (!item || item[field] === input.value) return;
    recordInlineEdit(input, () => { item[field] = input.value; }, () => {
      input.closest('.sheet-row').querySelector(`[data-${field}]`).textContent = value || (field === 'name' ? 'Campo' : '—');
      layoutWorld();
    });
    return;
  }
  if (card.type === 'deadline' && field === 'date') {
    if (!input.validity.valid || card.date === input.value) return;
    recordInlineEdit(input, () => { card.date = validDate(input.value); }, () => {
      element.querySelector('.calendar-info').innerHTML = calendarInfo(card);
      layoutWorld();
    });
    return;
  }
  if ((card.type === 'code' && ['body', 'language'].includes(field)) || (card.type === 'deadline' && field === 'body')) {
    if (card[field] === input.value) return;
    recordInlineEdit(input, () => { card[field] = input.value; }, () => {
      const fallback = field === 'language' ? 'Texto plano' : card.type === 'code' ? 'Pegá tu código aquí…' : '';
      element.querySelector(`[data-${field}]`).textContent = input.value || fallback;
      layoutWorld();
    });
    return;
  }
  if (field === 'task') {
    const { task } = taskAt(card, input.dataset.inlineIndex);
    if (!task || value === task.text) return;
    if (!value) {
      if (final) input.value = task.text;
      return;
    }
    recordInlineEdit(input, () => { task.text = value; }, () => {
      const row = input.closest('.task-row');
      row.querySelector('label').textContent = value;
      row.querySelector('[data-task]').setAttribute('aria-label', value);
      layoutWorld();
    });
    return;
  }
  if (field === 'url') {
    if (!final) return;
    const url = value ? webUrl(value) : '';
    const invalid = Boolean(value && !url);
    if (invalid) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    element.querySelector('.inline-error').hidden = !invalid;
    layoutWorld();
    if (invalid) return;
    input.value = url;
    if (url !== card.url) {
      linkJobs.delete(card.id);
      recordInlineEdit(input, () => {
        card.url = url;
        delete card.preview;
      }, () => {
        if (url) void fetchLinkPreview(card);
        else refreshLink(card);
      });
    }
    return;
  }
  if (field === 'board-title' || field === 'board-description') {
    const target = state.boards.find((board) => board.id === card.boardId);
    if (!target) return;
    const key = field === 'board-title' ? 'title' : 'description';
    const text = key === 'title' ? value || 'Subtablero' : value;
    if (target[key] === text) return;
    recordInlineEdit(input, () => { target[key] = text; }, () => {
      if (key === 'title') $('boards').innerHTML = sidebar(state.boards, state.active);
      for (const shortcut of activeBoard().cards.filter((item) => item.boardId === target.id)) {
        const editor = cardElement(shortcut.id)?.querySelector(`[data-inline-field="${field}"]`);
        if (editor && editor !== input) editor.value = text;
        refreshCardText(shortcut);
      }
    });
    return;
  }
  if (field === 'slide-title' && card.type === 'carousel') {
    const slide = activeImage(card);
    if (value !== slide.title) recordInlineEdit(input, () => { slide.title = value; }, () => refreshCardText(card));
    return;
  }
  if (field === 'title' && value !== card.title) {
    recordInlineEdit(input, () => { card.title = value; }, () => refreshCardText(card));
  }
}

function openInlineEditor(card, field) {
  if (!card) return;
  if (selection !== card.id) select(card.id);
  if (card.type === 'note') {
    focusNote(card.id);
    return;
  }
  const selector = field ? `[data-inline-field="${field}"]` : '[data-inline-field]';
  cardElement(card.id)?.querySelector(selector)?.focus({ preventScroll: true });
}

function commitImageSize(input) {
  const element = input.closest('[data-card]');
  const card = findCard(element?.dataset.card);
  if (card?.type !== 'image') return;
  const field = input.dataset.imageSize;
  const previous = { width: element.offsetWidth, frameHeight: element.offsetHeight };
  if (!input.validity.valid) { input.value = previous[field]; return; }
  const requested = { ...previous, [field]: input.valueAsNumber };
  const size = cardSize('image', requested.width, requested.frameHeight);
  if (previous[field] === size[field]) return;
  fitMode = null;
  change(() => Object.assign(card, size), { refresh: () => {
    element.classList.add('is-sized');
    element.style.width = `${size.width}px`;
    element.style.setProperty('--frame-height', `${size.frameHeight}px`);
    layoutWorld();
  } });
}

function insertCard(board, type, values, placement) {
  const width = insertableCards[type]?.width || 295;
  const card = { id: uid(), type, width, ...squareFrame(type, width), ...(placement ?? nextPosition()), ...values };
  applyDefaults(board, card);
  change(() => { board.cards.push(card); selection = card.id; }, { reveal: !placement });
  if (type === 'note') focusNote(card.id);
  return card;
}

function squareFrame(type, width) {
  return type === 'heading' ? {} : { frameHeight: width };
}

function createFromTool(type, placement) {
  const board = activeBoard();
  if (!board) return;
  if (board.cards.length >= cardLimit) return toast('El tablero admite hasta 2000 tarjetas.');
  if (type === 'board' && state.boards.length >= boardLimit) return toast('El espacio admite hasta 300 tableros.');
  if (type === 'carousel') { pickMedia('image', placement, { carousel: true }); return; }
  if (type === 'image' || type === 'video' || type === 'audio') { pickMedia(type, placement); return; }
  if (type === 'ai-image') {
    const card = insertCard(board, type, structuredClone(insertableCards[type].initial), placement);
    cardElement(card.id)?.querySelector('textarea[name="prompt"]')?.focus({ preventScroll: true });
    void loadCodexCatalog();
    return;
  }
  if (type === 'board') {
    const child = { id: uid(), parentId: board.id, title: 'Nuevo subtablero', description: '', icon: 'folder', cards: [], connections: [] };
    const position = placement ?? nextPosition();
    const card = { id: uid(), type, title: '', boardId: child.id, width: 295, ...squareFrame(type, 295), ...position };
    change(() => {
      applyDefaults(board, card);
      state.boards.push(child);
      board.cards.push(card);
      selection = card.id;
    }, { reveal: !placement });
    openInlineEditor(card);
    return;
  }
  const values = structuredClone(insertableCards[type].initial);
  if (type === 'deadline') values.date = localDay();
  const card = insertCard(board, type, values, placement);
  if (type === 'form') designForm(cardElement(card.id), true);
  if (['table','form','sheet','deadline'].includes(type)) {
    openInlineEditor(card, 'title');
    cardElement(card.id).querySelector('[data-inline-field="title"]').select();
  }
  if (type === 'code') openInlineEditor(card, 'body');
  if (type === 'link') openInlineEditor(card, 'url');
  if (type === 'tasks') addTask(card);
}

function commitTaskDrafts() {
  const card = findCard(selection);
  if (card?.type !== 'tasks') return false;
  const element = cardElement(card.id);
  const drafts = [];
  for (const form of element.querySelectorAll('.task-new:not([hidden])')) {
    const text = form.elements.task.value.trim();
    if (!text) continue;
    const parent = card.tasks[form.dataset.addSubtask];
    const list = parent ? parent.subtasks || [] : card.tasks;
    if (list.length >= taskLimit) {
      toast(parent ? `La tarea ya tiene ${taskLimit} subtareas.` : `La lista ya tiene ${taskLimit} tareas.`);
      continue;
    }
    drafts.push({ parent, list, text });
  }
  if (!drafts.length) return false;
  change(() => {
    for (const { parent, list, text } of drafts) {
      list.push({ text, done: false });
      if (parent) {
        parent.subtasks = list;
        syncTaskCompletion(parent);
      }
    }
  }, { refresh() {
    element.outerHTML = cardMarkup(card);
    for (const input of cardElement(card.id).querySelectorAll('[data-partial]')) input.indeterminate = true;
    layoutWorld();
  } });
  return true;
}

async function copyTasks(card) {
  commitTaskDrafts();
  const lines = [cardTitle(card, state.boards), ''];
  const item = task => `- [${task.done ? 'x' : ' '}] ${task.text}`;
  for (const task of card.tasks) {
    lines.push(item(task));
    for (const child of task.subtasks || []) lines.push('  ' + item(child));
  }
  try {
    await api.copyTasks(lines.join('\n'));
    toast('Lista copiada al portapapeles.');
  } catch {
    toast('No se pudo copiar la lista.');
  }
}

function taskAt(card, key) {
  const [main, child] = key.split(':').map(Number);
  const parent = child === undefined ? null : card?.tasks?.[main];
  const list = child === undefined ? card?.tasks : parent?.subtasks;
  const index = child ?? main;
  return { task: list?.[index], list, index, parent, main };
}

function toggleSubtaskForm(card, index) {
  const element = cardElement(card.id);
  const form = element.querySelector(`[data-add-subtask="${index}"]`);
  const button = element.querySelector(`[data-action="add-subtask"][data-index="${index}"]`);
  form.hidden = !form.hidden;
  button.setAttribute('aria-expanded', String(!form.hidden));
  layoutWorld();
  const target = form.hidden ? button : form.elements.task;
  target.focus({ preventScroll: true });
}

function addTask(card) {
  if (card.type !== 'tasks') return;
  if (selection !== card.id) select(card.id);
  cardElement(card.id)?.querySelector('[data-add-task] textarea')?.focus({ preventScroll: true });
}

function deleteCard(card) {
  const board = activeBoard();
  cancelAiImage(card);
  change(() => {
    archive(state, cardTitle(card, state.boards) + ' · ' + board.title, [], [card.id]);
    board.cards = board.cards.filter((item) => item.id !== card.id);
    pruneConnections(board);
    pruneReferences();
    selection = null;
  });
  toast('Tarjeta enviada a la papelera. Deshacé con ' + shortcutName('undo') + '.');
}

function codexMessage(error) {
  return String(error?.message || 'No se pudo completar la operación con Codex.')
    .replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
}

function refreshAiCards() {
  for (const element of stage.querySelectorAll('.card-ai-image')) {
    const card = findCard(element.dataset.card);
    if (!card) continue;
    const job = aiJobs.get(card.id);
    const open = !card.src || aiEdits.has(card.id);
    const form = element.querySelector('[data-ai-form]');
    const selectModel = form.elements.model;
    const models = codexStatus.models.filter((model) => !card.src || model.imageInput);
    const signature = JSON.stringify(models);
    if (selectModel.dataset.catalog !== signature) {
      selectModel.replaceChildren(...(models.length ? models.map((model) => new Option(model.name, model.id)) : [new Option('Modelo de Codex', '')]));
      selectModel.dataset.catalog = signature;
    }
    selectModel.value = models.some((model) => model.id === card.model) ? card.model : models.find((model) => model.isDefault)?.id || models[0]?.id || '';
    const ready = codexStatus.status === 'connected' && Boolean(selectModel.value);
    form.hidden = !open || Boolean(job);
    selectModel.disabled = !ready || Boolean(job);
    form.querySelector('[data-ai-submit]').disabled = !ready || Boolean(job);
    form.querySelector('[data-action="ai-connect"]').hidden = codexStatus.status !== 'sign-in';
    form.querySelector('[data-action="ai-refresh"]').hidden = !['missing', 'error', 'unavailable'].includes(codexStatus.status);
    form.querySelector('[data-action="ai-cancel-login"]').hidden = codexStatus.status !== 'connecting';
    element.querySelector('[data-ai-job]').hidden = !job;
    element.querySelector('[data-action="ai-edit"]')?.setAttribute('aria-expanded', String(open));
    for (const button of element.querySelectorAll('[data-action="ai-rotate"],[data-action="ai-flip"]')) button.disabled = Boolean(job);
    const messages = {
      idle: 'Conectando con Codex…', checking: 'Conectando con Codex…', connecting: 'Completá el inicio de sesión en tu navegador.',
      missing: 'Instalá Codex para usar tu cuenta de ChatGPT.', 'sign-in': 'Conectá tu cuenta de ChatGPT para generar imágenes.',
      connected: models.length ? '' : 'Codex no devolvió modelos para esta operación.',
    };
    const message = job ? (job.editing ? 'Codex está editando la imagen…' : 'Codex está generando la imagen…')
      : aiErrors.get(card.id) || (open && card.id === selection ? codexStatus.message || messages[codexStatus.status] || '' : '');
    const feedback = element.querySelector('[data-ai-feedback]');
    feedback.hidden = !message;
    feedback.textContent = message;
    feedback.classList.toggle('ai-error', !job && aiErrors.has(card.id));
  }
}

function setCodexStatus(status) {
  codexStatus = status;
  refreshAiCards();
  layoutWorld();
}

async function loadCodexCatalog(force = false) {
  if (['checking', 'connecting'].includes(codexStatus.status) || (!force && codexStatus.status !== 'idle')) return;
  setCodexStatus({ status: 'checking', models: [] });
  try { setCodexStatus(await api.codexCatalog()); }
  catch (error) { setCodexStatus({ status: 'error', models: [], message: codexMessage(error) }); }
}

async function connectCodex() {
  if (codexStatus.status === 'connecting') return;
  setCodexStatus({ status: 'connecting', models: [] });
  try { setCodexStatus(await api.codexConnect()); }
  catch (error) { setCodexStatus({ status: 'sign-in', models: [], message: codexMessage(error) }); }
}

function replaceAiView(boardId, card) {
  if (state.active !== boardId) return;
  const element = cardElement(card.id);
  if (element) element.outerHTML = cardMarkup(card);
  if (selection === card.id) updateInspector();
  refreshAiCards();
  layoutWorld();
}

function cancelAiImage(card) {
  const job = card && aiJobs.get(card.id);
  if (job) {
    job.cancelled = true;
    void api.codexCancelImage(job.id).catch(() => {});
  }
}

async function generateAiImage(card, form) {
  if (card?.type !== 'ai-image' || aiJobs.has(card.id) || codexStatus.status !== 'connected') return;
  const data = new FormData(form);
  const prompt = String(data.get('prompt') || '').trim();
  const model = String(data.get('model') || '');
  const format = String(data.get('format') || '');
  if (!prompt || !codexStatus.models.some((item) => item.id === model) || !['square', 'landscape', 'portrait'].includes(format)) return;
  const boardId = state.active;
  const job = { id: uid(), editing: Boolean(card.src), boardId };
  if (job.editing) card.editPrompt = prompt;
  else card.prompt = prompt;
  card.model = model;
  card.format = format;
  const source = card.src || undefined;
  aiJobs.set(card.id, job);
  aiErrors.delete(card.id);
  refreshAiCards();
  layoutWorld();
  void save();
  try {
    const reference = source ? await codexReference(source) : undefined;
    if (job.cancelled) throw new Error('Operación cancelada.');
    const result = await api.codexImage({ id: job.id, prompt, model, format, source: reference });
    if (job.cancelled) throw new Error('Operación cancelada.');
    const current = state.boards.find((board) => board.id === boardId)?.cards.find((item) => item.id === card.id && item.type === 'ai-image');
    if (!current || (current.src || undefined) !== source) return;
    aiJobs.delete(card.id);
    aiEdits.delete(card.id);
    change(() => {
      current.src = result.src;
      current.sourceFile = result.sourceFile;
      delete current.savedFile;
      current.height = Math.max(100, Math.min(650, Math.round(current.width * result.height / result.width)));
      if (job.editing) current.editPrompt = '';
    }, { refresh: () => replaceAiView(boardId, current) });
    toast(job.editing ? 'Imagen editada en el tablero.' : 'Imagen guardada en el tablero.');
  } catch (error) {
    const message = codexMessage(error);
    aiErrors.set(card.id, message);
    if (/conectá tu cuenta|volver a conectar la cuenta/i.test(message)) setCodexStatus({ status: 'sign-in', models: [], message });
    if (state.active !== boardId || card.id !== selection) toast(message);
  } finally {
    aiJobs.delete(card.id);
    refreshAiCards();
    layoutWorld();
  }
}

async function decodedImage(source) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = mediaURL(source);
  await image.decode();
  return image;
}

async function codexReference(source) {
  if (/^data:image\/(png|jpeg);base64,/i.test(source)) return source;
  const image = await decodedImage(source);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

async function adjustAiImage(card, rotate) {
  if (card?.type !== 'ai-image' || !card.src || aiJobs.has(card.id)) return;
  const boardId = state.active;
  const source = card.src;
  try {
    const picture = await decodedImage(source);
    const canvas = document.createElement('canvas');
    canvas.width = rotate ? picture.naturalHeight : picture.naturalWidth;
    canvas.height = rotate ? picture.naturalWidth : picture.naturalHeight;
    const context = canvas.getContext('2d');
    if (rotate) { context.translate(canvas.width, 0); context.rotate(Math.PI / 2); }
    else { context.translate(canvas.width, 0); context.scale(-1, 1); }
    context.drawImage(picture, 0, 0);
    const edited = await storeImage(canvas.toDataURL('image/png'));
    const current = state.boards.find((board) => board.id === boardId)?.cards.find((item) => item.id === card.id);
    if (current?.src !== source) return;
    change(() => {
      current.src = edited;
      delete current.sourceFile;
      delete current.savedFile;
      current.height = Math.max(100, Math.min(650, Math.round(current.width * canvas.height / canvas.width)));
    }, { refresh: () => replaceAiView(boardId, current) });
  } catch {
    toast('No se pudo ajustar la imagen.');
  }
}

function deleteBoard() {
  const board = activeBoard();
  if (!board) return;
  const ids = new Set(descendants(state.boards, board.id).map((item) => item.id));
  const subboards = ids.size > 1 ? ' Se incluirán sus subtableros.' : '';
  showDialog('Eliminar tablero', `<p>Se moverá «${html(board.title)}» a la papelera junto con sus tarjetas.${subboards}</p>
    <div class="dialog-actions"><button class="button button-subtle" data-action="close-dialog">Cancelar</button>
    <button class="button button-danger" id="confirm-delete">Eliminar</button></div>`);
  $('confirm-delete').addEventListener('click', () => {
    dialog.close();
    for (const job of aiJobs.values()) if (ids.has(job.boardId)) void api.codexCancelImage(job.id).catch(() => {});
    change(() => {
      archive(state, 'Tablero · ' + board.title, state.boards.filter(b => ids.has(b.id)), []);
      state.boards = state.boards.filter((item) => !ids.has(item.id));
      for (const item of state.boards) {
        item.cards = item.cards.filter((card) => !ids.has(card.boardId));
        pruneConnections(item);
      }
      pruneReferences();
      state.active = board.parentId;
      selection = null;
      selectedConnection = null;
    }, { resetView: true });
    toast('Tablero enviado a la papelera. Deshacé con ' + shortcutName('undo') + '.');
  });
}

function addReferences(pairs) {
  if (pairs.length) (state.references ??= []).push(...pairs);
}

function pruneReferences() {
  if (state.references?.length) state.references = referencesIn(state.references, state.boards);
}

function referenceSummary(id) {
  const targets = references.get(id);
  if (!targets) return;
  if (targets.size > 1) return { count: targets.size };
  const target = referencedCards.get(targets.values().next().value);
  if (target) return { count: 1, title: cardTitle(target.card, state.boards) };
}

function connectionMenu(card) {
  const anchor = cardElement(card.id)?.querySelector('.connect-handle');
  if (!anchor) return;
  openMenu(anchor, [
    entry('connect-card', 'Conectar con flecha', 'connect', card.id),
    entry('add-reference', 'Vincular por referencia', 'link', card.id),
    ...(references.has(card.id) ? [entry('card-references', 'Ver referencias', 'layers', card.id)] : []),
  ]);
}

function normalizeSearch(value) {
  return String(value).toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '');
}

function searchableCardText(card, title) {
  const tasks = card.tasks?.flatMap(task => [task.text, ...(task.subtasks || []).map(child => child.text)]) || [];
  const fields = card.fields?.flatMap(({ name, value }) => [name, value]) || [];
  const slides = card.slides?.map(slide => slide.title) || [];
  return [title, card.body, card.url, card.preview?.title, card.preview?.site, card.preview?.description,
    card.date, card.language, ...fields, ...tasks, ...slides, ...(card.rows?.flat() || []),
    ...(card.questions?.map(q => q.label) || []), ...(card.colors || [])].join(' ');
}

function referenceRow({ board, card }, action) {
  const name = cardTitle(card, state.boards);
  const path = [...ancestors(state.boards, board), board].map(item => item.title).join(' › ');
  const detail = typeLabel(card) + ' · ' + path;
  return `<button type="button" class="search-result" data-reference="${html(card.id)}" title="${html(action + ' · ' + name)}">
    ${boardIcon(board)}<span><strong>${html(name)}</strong><small>${html(detail)}</small></span>
    ${icon(action === 'Ir' ? 'arrow' : 'plus')}</button>`;
}

function chooseReference(source) {
  if (!source) return;
  showDialog('Vincular por referencia', `<p class="reference-source">Desde <strong>${html(cardTitle(source, state.boards))}</strong></p>
    <label class="search-field">${icon('search')}<input id="reference-query" aria-label="Buscar destino"
      placeholder="Buscá por tarjeta, contenido o tablero" autocomplete="off"></label>
    <div class="search-results reference-results" id="reference-results"></div>`);
  const input = $('reference-query');
  const results = $('reference-results');
  const linked = references.get(source.id);
  const candidates = [];
  for (const board of [activeBoard(), ...state.boards.filter(item => item.id !== state.active)]) {
    for (const card of board.cards) {
      if (card.id === source.id || linked?.has(card.id)) continue;
      candidates.push({ card, board });
    }
  }
  function update() {
    const query = normalizeSearch(input.value.trim());
    const matches = query ? candidates.filter(row => {
      row.text ??= normalizeSearch(row.board.title + ' ' + searchableCardText(row.card, cardTitle(row.card, state.boards)));
      return row.text.includes(query);
    }) : candidates;
    // Render in batches so identical titles and large boards stay reachable.
    let shown = 0;
    results.replaceChildren();
    function more() {
      const next = matches.slice(shown, shown + 40);
      results.insertAdjacentHTML('beforeend', next.map(row => referenceRow(row, 'Vincular')).join(''));
      shown += next.length;
      if (shown < matches.length) {
        const button = document.createElement('button');
        button.className = 'button button-subtle';
        button.textContent = 'Ver más resultados';
        button.onclick = () => { button.remove(); more(); };
        results.append(button);
      }
    }
    more();
    if (!matches.length) results.innerHTML = candidates.length ? '<p>Sin coincidencias.</p>' : '<p>Ya vinculaste todas las tarjetas disponibles.</p>';
    results.scrollTop = 0;
  }
  input.oninput = update;
  input.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === 'Enter') results.querySelector('[data-reference]')?.click();
    if (event.key === 'ArrowDown') results.querySelector('[data-reference]')?.focus();
  };
  results.onclick = event => {
    const target = event.target.closest('[data-reference]')?.dataset.reference;
    if (!target || findCard(source.id) !== source || references.get(source.id)?.has(target)) return;
    dialog.close();
    change(() => addReferences([[source.id, target]]));
    toast('Referencia creada en ambas tarjetas.');
  };
  update();
}

function showReferences(source) {
  if (!source) return;
  const links = references.get(source.id);
  if (!links?.size) return chooseReference(source);
  showDialog('Referencias', `<p class="reference-source">${html(cardTitle(source, state.boards))}</p>
    <div class="search-results reference-results" id="reference-list">
      ${Array.from(links, id => `<div class="reference-row">
        ${referenceRow(referencedCards.get(id), 'Ir')}
        <button class="icon-button" type="button" data-unlink="${html(id)}" title="Quitar referencia de ambas tarjetas"
          aria-label="Quitar referencia a ${html(cardTitle(referencedCards.get(id).card, state.boards))}">${icon('minus')}</button></div>`).join('')}
    </div>
    <div class="dialog-actions"><button class="button button-primary" id="reference-add">${icon('plus')} Vincular otra tarjeta</button></div>`);
  $('reference-add').onclick = () => chooseReference(source);
  $('reference-list').onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.reference) return followReference(button.dataset.reference);
    const target = button.dataset.unlink;
    if (!target) return;
    dialog.close();
    change(() => {
      state.references = state.references.filter(pair => !(pair.includes(source.id) && pair.includes(target)));
    });
    if (references.has(source.id)) showReferences(source);
    else toast('Referencia eliminada. Podés deshacer con ' + shortcutName('undo') + '.');
  };
  $('reference-list').querySelector('button')?.focus();
}

function updateReferenceBack() {
  const back = $('reference-back');
  const previous = referenceHistory.at(-1);
  back.hidden = !previous || !activeBoard();
  const board = previous && state.boards.find(item => item.id === previous.board);
  back.title = board ? 'Volver a ' + board.title + ' (' + shortcutName('referenceBack') + ')' : '';
}

function rememberJump() {
  commitTaskDrafts();
  zoomMotion?.cancel();
  referenceHistory.push({
    board: state.active, zoom, panX, panY, fitMode,
    left: viewport.scrollLeft, top: viewport.scrollTop, selection, group: [...groupSelection],
  });
  if (referenceHistory.length > 100) referenceHistory.shift();
}

function followReference(id) {
  const target = referencedCards.get(id);
  if (!target) return toast('La tarjeta de destino ya no está disponible.');
  if (dialog.open) dialog.close();
  rememberJump();
  navigate(target.board.id);
  select(id);
  updateReferenceBack();
  centerCard(target.card);
  viewport.focus({ preventScroll: true });
  const el = cardElement(id);
  el.classList.add('reference-arrival');
  setTimeout(() => el.classList.remove('reference-arrival'), 1250);
}

function returnFromReference() {
  let previous;
  while ((previous = referenceHistory.pop())) {
    if (state.boards.some(board => board.id === previous.board)) break;
  }
  if (!previous) {
    updateReferenceBack();
    return toast('Ya no existe el tablero de origen.');
  }
  closeMenu();
  commitTaskDrafts();
  zoomMotion?.cancel();
  navigate(previous.board);
  fitMode = previous.fitMode;
  zoom = previous.zoom;
  select(findCard(previous.selection)?.id || null, new Set(previous.group.filter(id => findCard(id))));
  viewport.scrollTo(previous.left, previous.top);
  // The scroll range may have shrunk since the jump. Preserve the world origin.
  panCanvas(previous.panX + viewport.scrollLeft - previous.left,
    previous.panY + viewport.scrollTop - previous.top);
  updateReferenceBack();
  viewport.focus({ preventScroll: true });
}

function search() {
  showDialog('Buscar en Trama', `<label class="search-field">${icon('search')}
    <input id="search-input" placeholder="Tableros, tarjetas o tareas" aria-label="Buscar en Trama"></label>
    <div class="search-results" id="search-results"></div>`);
  const input = $('search-input');
  const results = $('search-results');
  function update() {
    const query = normalizeSearch(input.value.trim());
    const matches = (text) => normalizeSearch(text).includes(query);
    const rows = [];
    for (const board of state.boards) {
      if (matches(`${board.title} ${board.description}`)) rows.push({ title: board.title, detail: 'Tablero', board });
      if (!query) continue;
      for (const card of board.cards) {
        const title = cardTitle(card, state.boards);
        if (card.type === 'carousel') {
          card.slides.forEach((slide, index) => {
            if (matches(slide.title)) rows.push({ title: slide.title, detail: `Carrusel · ${index + 1} de ${card.slides.length} · ${board.title}`, board, card, slideIndex: index });
          });
          continue;
        }
        if (matches(searchableCardText(card, title))) {
          const index = card.tasks?.findIndex(task => matches(task.text) || task.subtasks?.some(child => matches(child.text)));
          const taskIndex = index >= 0 ? index : '';
          const detail = [typeLabel(card), board.title, taskIndex === '' ? '' : card.tasks[index].text].filter(Boolean).join(' · ');
          rows.push({ title, detail, board, card, taskIndex });
        }
      }
    }
    results.innerHTML = rows.slice(0, 30).map(({ title, detail, board, card, taskIndex, slideIndex }) => `<button class="search-result" data-action="open-result" data-slide-index="${slideIndex ?? ''}" data-task-index="${taskIndex ?? ''}"
      data-board="${html(board.id)}" data-card-target="${html(card?.id)}">${boardIcon(board)}
      <span><strong>${html(title)}</strong><small>${html(detail)}</small></span></button>`).join('') || '<p>No se encontraron resultados.</p>';
  }
  input.addEventListener('input', update);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') results.querySelector('button')?.click();
    if (event.key === 'ArrowDown') results.querySelector('button')?.focus();
  });
  update();
}

function refreshShortcutLabels() {
  $('toggle-map').title = 'Minimapa (' + shortcutName('minimap') + ')';
  $('saved-views').title = 'Vistas guardadas (' + shortcutName('views') + ')';
  $('reference-back').querySelector('kbd').textContent = shortcutName('referenceBack');
  document.querySelector('[data-action="search"] kbd').textContent = shortcutName('search');
  document.querySelector('.canvas-hint kbd').textContent = shortcutName('pan');
  updateReferenceBack();
  const focus = $('focus-mode');
  focus.title = (focus.getAttribute('aria-pressed') === 'true' ? 'Salir del modo foco' : 'Modo foco') + ' (' + shortcutName('focus') + ')';
  $('undo').title = 'Deshacer (' + shortcutName('undo') + ')';
  $('redo').title = 'Rehacer (' + shortcutName('redo') + ')';
  const center = inspector.querySelector('[data-action="center-card"]');
  if (center) center.title = 'Centrar al 100 % (' + shortcutName('center') + ')';
  const hint = inspector.querySelector('.task-keys');
  if (hint) hint.textContent = taskHint();
}

function taskHint() {
  return `Para mover una tarea al editarla, usá ${shortcutName('up')} o ${shortcutName('down')}.`;
}

function showHelp() {
  const rows = [
    ['Añadir una tarjeta', 'Arrastrar desde la barra'],
    ['Seleccionar varias tarjetas', 'Arrastrar sobre el lienzo'],
    ['Sumar o quitar tarjetas', 'Ctrl o Mayús + clic'],
    ['Copiar y pegar tarjetas', 'Ctrl + C / Ctrl + V'],
    ['Centrar la tarjeta al 100 %', shortcutName('center')],
    ['Ampliar imagen, carrusel o video', 'Doble clic'],
    ['Conectar tarjetas', 'Arrastrar el punto superior'],
    ['Vincular por referencia', 'Clic en el punto superior'],
    ['Volver de una referencia', shortcutName('referenceBack')],
    ['Cambiar el tamaño', 'Arrastrar la esquina inferior'],
    ['Mostrar u ocultar el minimapa', shortcutName('minimap')],
    ['Vistas guardadas', shortcutName('views')],
    ['Mover el lienzo', 'Botón central o ' + shortcutName('pan')],
    ['Acercar o alejar', 'Ctrl + rueda'],
  ];
  showDialog('Ayuda y atajos', `<div class="help-tools">
    <button class="button button-primary" data-action="tour">Recorrido guiado</button>
    <button class="button button-subtle" data-action="shortcuts">Personalizar atajos</button></div>
    <ul class="help-list">${rows.map(([text, key]) => `<li>${text}<kbd>${html(key)}</kbd></li>`).join('')}</ul>`);
}

function pickMedia(type, placement, options = {}) {
  if (!activeBoard()) return;
  const request = { type, boardId: state.active, ...(placement ?? nextPosition()), placed: Boolean(placement), ...options };
  api.chooseMedia(type, !options.replaceId).then(files => trackTransfer(addMedia(files, request)))
    .catch(error => toast(error.message || 'No se pudo importar el archivo.'));
}

function readDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function prepareImage(file, mime) {
  if (file.size > 30 * 1024 * 1024) throw new Error('Imagen demasiado grande.');
  const image = mime === file.type ? file : file.slice(0, file.size, mime);
  const sourceFile = await api.imageSource(file).catch(() => null);
  const picture = await createImageBitmap(image);
  try {
    const height = Math.min(330, Math.max(120, Math.round(300 * picture.height / picture.width)));
    if (mime === 'image/gif') return { src: await readDataURL(image), height, sourceFile };

    const ratio = Math.min(1, 1600 / Math.max(picture.width, picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(picture.width * ratio));
    canvas.height = Math.max(1, Math.round(picture.height * ratio));
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
    return { src: canvas.toDataURL('image/webp', .9), height, sourceFile };
  } finally {
    picture.close();
  }
}

async function preparePlayer(file, mime, type) {
  const player = document.createElement(type);
  player.preload = 'metadata';
  const preview = file.media ? mediaURL(file.media) : URL.createObjectURL(file.type === mime ? file : file.slice(0, file.size, mime));
  let timeout;
  try {
    await new Promise((resolve, reject) => {
      const invalidMedia = () => reject(new Error('No se pudo leer el archivo multimedia.'));
      player.addEventListener('error', invalidMedia, { once: true });
      player.addEventListener('loadedmetadata', () => type === 'audio' || player.videoWidth ? resolve() : invalidMedia(), { once: true });
      timeout = setTimeout(invalidMedia, 10000);
      player.src = preview;
    });
  } finally {
    clearTimeout(timeout);
    player.removeAttribute('src');
    player.load();
    if (!file.media) URL.revokeObjectURL(preview);
  }
  return { src: file.media || await api.storeMedia(file) };
}

async function spriteEditor(card, file) {
  if (!card || card.type !== 'spritesheet') return;
  try {
    const ext = file?.name.split('.').pop().toLowerCase();
    const type = file?.type || (ext === 'jpg' ? 'image/jpeg' : 'image/' + ext);
    if (file && !acceptedMedia.spritesheet.split(',').includes(type)) {
      return toast('Usá una hoja PNG, WebP, JPEG, BMP o AVIF.');
    }
    if (file && file.size > 30 * 1024 * 1024) return toast('La hoja debe pesar hasta 30 MB.');
    const src = file ? await storeImage(await readDataURL(file.type ? file : file.slice(0, file.size, type))) : card.src;
    if (!src || findCard(card.id) !== card) return;
    await editSprite(mediaURL(src), file ? null : card.slice, settings => {
      if (findCard(card.id) !== card) return;
      change(() => {
        if (file && !card.title) card.title = file.name.replace(/\.[^.]+$/, '').slice(0, 160);
        card.src = src;
        card.slice = settings;
        selection = card.id;
      });
    });
  } catch (err) {
    toast(err.name === 'Error' ? err.message : 'No se pudo leer la hoja de sprites.');
  }
}

async function addMedia(files, request) {
  if (!request || !files.length) return;
  if (request.type === 'spritesheet') {
    if (request.boardId === state.active) await spriteEditor(findCard(request.replaceId), files[0]);
    return;
  }
  const results = [];
  let rejected = 0;
  for (const file of request.replaceId ? files.slice(0, 1) : files) {
    const extension = file.name.split('.').pop().toLowerCase();
    const type = Object.hasOwn(audioTypes, extension) ? 'audio' : Object.hasOwn(videoTypes, extension) ? 'video' : 'image';
    const mime = type === 'audio' ? audioTypes[extension] : type === 'video' ? videoTypes[extension] : extension === 'gif' ? 'image/gif' : file.type;
    if ((request.type && request.type !== type) || (type === 'image' && !acceptedMedia.image.split(',').includes(mime))) {
      rejected++;
      continue;
    }
    try {
      const media = type === 'image' ? await prepareImage(file, mime) : await preparePlayer(file, mime, type);
      if (type === 'image') await detachImages(media);
      results.push({
        id: uid(), type, title: file.name.replace(/\.[^.]+$/, '').slice(0, 160) || cardLabels[type],
        ...media, ...(type === 'audio' ? { width: 320, frameHeight: 130 } : { width: 300, frameHeight: 300 }),
      });
    } catch (error) {
      console.warn('No se pudo añadir el archivo multimedia.', error);
      rejected++;
    }
  }
  const board = state.boards.find((item) => item.id === request.boardId);
  if (!board) return;
  if (results.length && request.appendId) {
    const target = board.cards.find(card => card.id === request.appendId && card.type === 'carousel');
    if (!target) return toast('El carrusel ya no está en el tablero.');
    change(() => {
      target.current = target.slides.length;
      target.slides.push(...results);
      if (board.id === state.active) selection = target.id;
    });
  } else if (results.length && request.carousel) {
    if (board.cards.length >= cardLimit) return toast('El tablero admite hasta 2000 tarjetas.');
    const card = applyDefaults(board, makeCarousel(results, request));
    change(() => {
      board.cards.push(card);
      if (board.id === state.active) selection = card.id;
    }, { reveal: board.id === state.active && !request.placed });
  } else if (results.length && request.replaceId) {
    const original = board.cards.find((card) => card.id === request.replaceId && card.type === results[0].type);
    if (original) change(() => {
      original.src = results[0].src;
      original.sourceFile = results[0].sourceFile;
      delete original.savedFile;
    });
  } else if (results.length) {
    if (board.cards.length + results.length > cardLimit) return toast('El tablero admite hasta 2000 tarjetas.');
    let y = request.y;
    for (const card of results) {
      applyDefaults(board, card);
      Object.assign(card, { x: request.x, y: canvasCoordinate(y) });
      y += card.frameHeight + 21;
    }
    change(() => {
      board.cards.push(...results);
      if (board.id === state.active) selection = results[0].id;
    }, { reveal: board.id === state.active && !request.placed });
  }
  if (rejected) {
    const formats = request.type === 'image' ? 'imágenes compatibles de hasta 30 MB'
      : request.type === 'audio' ? 'audio MP3, WAV, M4A, OGG o FLAC compatible'
      : request.type === 'video' ? 'videos MP4 o WebM compatibles' : 'imágenes de hasta 30 MB, audio o videos MP4 y WebM compatibles';
    toast(`${rejected} ${rejected === 1 ? 'archivo omitido' : 'archivos omitidos'}. Usá ${formats}.`);
  }
}

async function saveCardImage(button, card) {
  const image = activeImage(card);
  if (!image?.src) return;
  const boardId = state.active;
  const src = image.src;
  button.disabled = true;
  try {
    const file = await api.saveImage(src, image.title || `Imagen de Trama ${card.id.slice(0, 8)}`);
    if (!file) return;
    const current = state.boards.find((board) => board.id === boardId)?.cards.find((item) => item.id === card.id);
    const saved = current?.type === 'carousel' ? current.slides.find(slide => slide.id === image.id) : current;
    if (saved?.src === src) {
      saved.savedFile = file;
      void save();
      if (selection === current.id) updateInspector();
    }
    toast('Imagen guardada en tu equipo.');
  } catch {
    toast('No se pudo guardar la imagen. Revisá la carpeta y la extensión del archivo.');
  } finally {
    button.disabled = false;
  }
}

async function showCardImage(button, card) {
  if (!card?.src) return;
  try {
    if (await api.locateImage(imageLocations(card), true)) return;
    button.hidden = true;
    toast('El archivo cambió de ubicación o de contenido. Podés guardar otra copia.');
  } catch {
    toast('No se pudo abrir la carpeta de la imagen.');
  }
}

async function exportBoards(all) {
  commitTaskDrafts();
  const board = activeBoard();
  const boards = structuredClone(all || !board ? state.boards : descendants(state.boards, board.id));
  if (!boards.length) return;
  if (!all && board) boards.find((item) => item.id === board.id).parentId = null;
  const embedded = new Map();
  let mediaSize = 0;
  try {
    for (const item of boards) {
      if (item.iconImage?.startsWith('blobs/')) item.iconImage = await api.embed(item.iconImage);
      for (const card of item.cards.flatMap(entry => [entry, ...entry.slides || []])) {
        delete card.folderPath;
        delete card.sourceFile;
        delete card.savedFile;
        if (card.preview?.image?.startsWith('blobs/')) card.preview.image = await api.embed(card.preview.image);
        if (card.src?.startsWith('blobs/') || card.src?.startsWith('media/')) {
          if (!embedded.has(card.src)) embedded.set(card.src, await api.embed(card.src));
          card.src = embedded.get(card.src);
        } else if (card.src?.startsWith('assets/')) {
          if (!embedded.has(card.src)) {
            const response = await fetch(card.src);
            if (!response.ok) throw new Error(`Falta el archivo de «${cardTitle(card, boards)}».`);
            if (mediaSize + Math.ceil(Number(response.headers.get('content-length')) / 3) * 4 > maxBackupSize) {
              await response.body?.cancel();
              throw new Error('La exportación supera los 128 MB.');
            }
            embedded.set(card.src, await readDataURL(await response.blob()));
          }
          card.src = embedded.get(card.src);
        }
        mediaSize += card.src?.length ?? 0;
        if (mediaSize > maxBackupSize) throw new Error('La exportación supera los 128 MB.');
      }
    }
    const name = all || !board ? 'Espacio de Trama' : board.title;
    const links = referencesIn(state.references, boards);
    const data = JSON.stringify({ version: 1, active: state.active, boards, ...(links.length ? { references: links } : {}) });
    if (new Blob([data]).size > maxBackupSize) throw new Error('La exportación supera los 128 MB.');
    if (await api.export(data, name)) toast('Archivo de Trama exportado.');
  } catch (error) {
    console.error(error);
    toast(`No se pudo exportar. ${error.message}`);
  }
}

async function importBoards() {
  try {
    const data = await api.import();
    if (!data) return;
    const imported = stateFromJSON(data);
    if (!imported.boards.length) throw new Error('El archivo no contiene tableros.');
    if (imported.boards.length + state.boards.length > boardLimit) throw new Error('El espacio admite hasta 300 tableros.');
    const ids = new Map(imported.boards.map((board) => [board.id, uid()]));
    const cardIds = new Map();
    for (const board of imported.boards) for (const card of board.cards) cardIds.set(card.id, uid());
    const importedMedia = new Map();
    for (const board of imported.boards) {
      if (board.iconImage) board.iconImage = await storeImage(board.iconImage);
      board.id = ids.get(board.id);
      if (board.frames) board.frames = normalizeFrames(board.frames, cardIds);
      board.parentId = ids.get(board.parentId) || null;
      for (const card of board.cards) {
        card.id = cardIds.get(card.id);
        if (card.type === 'board') card.boardId = ids.get(card.boardId);
        await detachImages(card);
        if (['video', 'audio'].includes(card.type) && card.src.startsWith('data:')) {
          if (!importedMedia.has(card.src)) importedMedia.set(card.src, await api.importMedia(card.src));
          card.src = importedMedia.get(card.src);
        }
      }
      board.connections = board.connections.map((edge) => ({ ...edge, from: cardIds.get(edge.from), to: cardIds.get(edge.to) }));
    }
    if (imported.boards.length + state.boards.length > boardLimit) throw new Error('El espacio admite hasta 300 tableros.');
    change(() => {
      state.boards.push(...imported.boards);
      addReferences(mapReferences(imported.references, cardIds));
      state.active = ids.get(imported.active) || imported.boards.find((board) => !board.parentId).id;
      selection = null;
      selectedConnection = null;
    }, { resetView: true });
    toast('Tableros importados.');
  } catch (error) {
    toast(`No se pudo importar. ${error.message}`);
  }
}

function namedGroup(title, initial, saveName) {
  formDialog(title, textField('Nombre', 'name', initial, 64, true), data => {
    const name = data.get('name').trim();
    if (!name) throw Error('Escribí un nombre.');
    saveName(name);
  });
}

function saveGroup() {
  const board = activeBoard();
  const cards = selectedCards();
  if (!cards.length) return;
  if (cards.some(card => aiJobs.has(card.id))) return toast('Esperá a que termine la generación de imágenes.');
  commitTaskDrafts();
  namedGroup('Guardar plantilla', '', name => {
    change(() => saveTemplate(state, board, cards, name));
    toast('Plantilla guardada en este espacio.');
  });
}

function library(kind) {
  const trash = kind === 'trash';
  commitTaskDrafts();
  const title = trash ? 'Papelera' : 'Plantillas';
  const items = state[kind] ?? [];
  const hint = trash ? 'Las tarjetas vuelven a su posición original. Los elementos se conservan hasta que los quites.'
    : 'Seleccioná varias tarjetas y elegí «Guardar plantilla». Los accesos a subtableros apuntan al original.';
  showDialog(title, `<p>${hint}</p><div class="collection-list">${items.map((item, index) => {
    const detail = trash ? new Date(item.date).toLocaleString('es-AR') : item.cards.length + ' tarjetas';
    return `<div class="collection-item"><div><strong>${html(item.title)}</strong><small>${html(detail)}</small></div>
      <button class="button button-subtle" data-use="${index}" ${!trash && !activeBoard() ? 'disabled title="Abrí un tablero para insertar"' : ''}>${trash ? 'Restaurar' : 'Insertar'}</button>
      <button class="icon-button" data-remove="${index}" aria-label="Eliminar" title="Eliminar">${icon('trash')}</button></div>`;
  }).join('') || '<p>Todavía no hay elementos.</p>'}</div>`);
  for (const button of dialogContent.querySelectorAll('[data-use]')) {
    button.onclick = () => {
      const item = items[button.dataset.use];
      try {
        if (trash) {
          change(() => {
            state.active = restore(state, item);
            selection = selectedConnection = null;
            groupSelection.clear();
          }, { resetView: true });
        } else {
          const view = cameraRect();
          const point = { x: view.x + view.width / 2 - (Math.max(...item.cards.map(c => c.x + c.width)) - Math.min(...item.cards.map(c => c.x))) / 2,
            y: view.y + view.height / 2 - (Math.max(...item.cards.map(c => c.y + cardHeight(c))) - Math.min(...item.cards.map(c => c.y))) / 2 };
          change(() => {
            const copies = insertTemplate(state, activeBoard(), item, point);
            selection = selectedConnection = null;
            groupSelection = new Set(copies.map(c => c.id));
          });
        }
        dialog.close();
        toast(trash ? 'Contenido restaurado.' : 'Plantilla insertada.');
      } catch (error) {
        errorMessage(error.message);
      }
    };
  }
  function errorMessage(message) {
    let error = dialogContent.querySelector('.dialog-error');
    if (!error) {
      error = document.createElement('p');
      error.className = 'dialog-error';
      dialogContent.querySelector('.collection-list').before(error);
    }
    error.textContent = message;
  }
  for (const button of dialogContent.querySelectorAll('[data-remove]')) {
    button.onclick = () => {
      const index = Number(button.dataset.remove);
      showDialog('Eliminar de ' + title, `<p>¿Quitar «${html(items[index].title)}» de ${title}?</p>
        <div class="dialog-actions"><button class="button button-subtle" id="keep-item">Cancelar</button>
        <button class="button button-danger" id="remove-item">Eliminar</button></div>`);
      $('keep-item').onclick = () => library(kind);
      $('remove-item').onclick = () => {
        change(() => items.splice(index, 1));
        library(kind);
      };
    };
  }
}

function createFrame() {
  const board = activeBoard();
  const members = selectedCards().map(c => c.id);
  if (members.length < 2) return;
  if (board.frames?.some(frame => frame.members.some(id => groupSelection.has(id)))) {
    return toast('Quitá el marco anterior antes de reagrupar esas tarjetas.');
  }
  namedGroup('Crear marco', '', name => {
    change(() => {
      (board.frames ??= []).push({ name, members, locked: false, collapsed: false });
      groupSelection.clear();
    });
    revealElement(stage.querySelector(`[data-frame="${board.frames.length - 1}"] .frame-bar`));
  });
}

function frameMarkup(frame, index) {
  const button = (action, label, glyph) => `<button class="icon-button" data-action="${action}" title="${label}" aria-label="${label}">${icon(glyph)}</button>`;
  return `<section class="canvas-frame" data-frame="${index}">
    <div class="frame-bar">
      ${button('fold-frame', frame.collapsed ? 'Desplegar' : 'Plegar', frame.collapsed ? 'plus' : 'minus')}
      <strong title="${html(frame.name)}">${html(frame.name)}</strong><button class="frame-count" title="Seleccionar tarjetas" data-action="select-frame">${frame.members.length}</button>
      <button class="frame-lock" data-action="lock-frame" aria-pressed="${frame.locked}" title="${frame.locked ? 'Desbloquear' : 'Bloquear'}">${frame.locked ? 'Bloqueado' : 'Bloquear'}</button>
      ${button('rename-frame', 'Renombrar', 'edit')}
      ${button('remove-frame', 'Quitar marco y conservar tarjetas', 'close')}
    </div></section>`;
}

function layoutFrames() {
  const board = activeBoard();
  if (!board?.frames?.length) return;
  const nodes = new Map(Array.from(stage.querySelectorAll('.card'), node => [node.dataset.card, node]));
  const cards = new Map(board.cards.map(card => [card.id, card]));
  for (const element of stage.querySelectorAll('.canvas-frame')) {
    const frame = board?.frames?.[element.dataset.frame];
    if (!frame) continue;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const id of frame.members) {
      const el = nodes.get(id);
      const card = cards.get(id);
      if (!card) continue;
      const x = el?.offsetLeft ?? card.x, y = el?.offsetTop ?? card.y;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + (el?.offsetWidth || card.width));
      bottom = Math.max(bottom, y + (el?.offsetHeight || cardHeight(card)));
    }
    Object.assign(element.style, { left: (left - 16) + 'px', top: (top - 52) + 'px',
      width: (frame.collapsed ? 310 : Math.max(310, right - left + 32)) + 'px',
      height: (frame.collapsed ? 36 : bottom - top + 68) + 'px' });
  }
}

function editFrame(button) {
  const frames = activeBoard().frames;
  const index = Number(button.closest('[data-frame]').dataset.frame);
  const frame = frames[index];
  if (button.dataset.action === 'select-frame') {
    if (frame.locked) return toast('Desbloqueá el marco para seleccionar sus tarjetas.');
    if (frame.collapsed) change(() => { frame.collapsed = false; });
    if (frame.members.length === 1) select(frame.members[0]);
    else select(null, new Set(frame.members));
    return;
  }
  if (button.dataset.action === 'rename-frame') {
    namedGroup('Renombrar marco', frame.name, name => change(() => { frame.name = name; }));
    return;
  }
  select(null);
  change(() => {
    if (button.dataset.action === 'remove-frame') frames.splice(index, 1);
    else if (button.dataset.action === 'lock-frame') frame.locked = !frame.locked;
    else frame.collapsed = !frame.collapsed;
  });
}

function measurePlan(cards, design) {
  const measure = document.createElement('div');
  measure.style.visibility = 'hidden';
  measure.innerHTML = cards.map(card => renderCard(card, state.boards, false, false, referenceSummary(card.id), false, design)).join('');
  document.body.append(measure);
  try {
    return new Map([...measure.children].map(el => [el.dataset.card, el.offsetHeight]));
  } finally {
    measure.remove();
  }
}

function createPlannedBoard(board) {
  if (!storageReadable) throw Error('Recuperá el espacio antes de crear un tablero.');
  if (state.boards.length >= boardLimit) throw Error('El espacio admite hasta 300 tableros.');
  arrangePlan(board, measurePlan(board.cards));
  if (activeBoard()) boardCameras.set(state.active, fitMode ? { fitMode } : captureCamera());
  change(() => {
    state.boards.push(board);
    state.active = board.id;
    selection = selectedConnection = connectingFrom = null;
    groupSelection.clear();
  }, { resetView: true });
  fit('all');
  toast('Tablero creado con ' + board.cards.length + ' tarjetas. Deshacé con ' + shortcutName('undo') + '.');
}

const actions = {
  'mcp-board': () => {
    commitTaskDrafts();
    mcp.settings();
  },
  'mcp-stop': () => mcp.stop(),
  'toggle-chat': () => boardChat.toggle(),
  'ai-board': () => {
    commitTaskDrafts();
    const current = activeBoard();
    const saved = snapshot;
    const selected = selection ? [selection] : [...groupSelection];
    openAssistant(api, showDialog, createPlannedBoard, current, selected, proposal => {
      if (!storageReadable || !current || current !== activeBoard() || saved !== snapshot) {
        throw Error('El tablero cambió. Volvé a abrir el asistente para actualizarlo.');
      }
      const moved = proposal.cards.filter(c => proposal.moved.has(c.id));
      positionChanges(proposal, measurePlan([...moved,...proposal.additions],current.design));
      change(() => {
        current.cards = proposal.cards;
        current.frames = proposal.frames;
        groupSelection.clear();
        selection = selectedConnection = connectingFrom = null;
      });
      if (moved.length || proposal.additions.length) fit('all');
      toast('Cambios aplicados. Deshacé con ' + shortcutName('undo') + '.');
    }, prompt => boardChat.open(prompt));
  },
  'select-frame': editFrame,
  'create-frame': createFrame,
  'save-group': saveGroup,
  'open-trash': () => library('trash'),
  'open-templates': () => library('templates'),
  'fold-frame': editFrame,
  'lock-frame': editFrame,
  'rename-frame': editFrame,
  'remove-frame': editFrame,
  'placement-mode': () => {
    floatingTools = !floatingTools;
    placementButton();
    updateInspector();
    try { localStorage.setItem('trama-floating-tools', String(floatingTools)); }
    catch { toast('El cambio solo se aplicará en esta sesión.'); }
  },
  'link-folder': async (_button, card) => {
    const cards = editingCards(card);
    if (!cards.length) return;
    try {
      const path = await api.chooseFolder();
      if (path && cards.every(c => findCard(c.id) === c && !lockedCards.has(c.id))) {
        change(() => cards.forEach(c => { c.folderPath = path; }));
      }
    } catch (error) { toast(error.message || 'No se pudo vincular esa carpeta.'); }
  },
  'open-folder': (_button, card) => {
    if (card?.folderPath) api.openFolder(card.folderPath).catch(() => toast('No se encontró la carpeta. Podés cambiar el vínculo desde la tarjeta.'));
  },
  'unlink-folder': (_button, card) => change(() => editingCards(card).forEach(c => { delete c.folderPath; })),
  'open-media': (_button, card) => viewMedia(card),
  theme: toggleTheme,
  focus: () => {
    const on = document.querySelector('.window').classList.toggle('focus-mode');
    $('focus-mode').setAttribute('aria-pressed', String(on));
    refreshShortcutLabels();
    if (!on && selection) revealSelection();
  },
  accessibility: openAccessibility,
  'ui-scale': setUiScale,
  'reduce-motion': () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      toast('Windows tiene activada la reducción de movimiento.');
      return;
    }
    const reduced = document.documentElement.toggleAttribute('data-reduce-motion');
    try { localStorage.setItem(motionKey, String(reduced)); }
    catch { toast('El cambio de movimiento solo se aplicará en esta sesión.'); }
  },
  'color-picker': (button) => openPopover(button, colorPalette(button.dataset.colorKey, button.dataset.value), { palette: true }),
  'pick-color': (button) => chooseColor(button.dataset.colorKey, button.dataset.value),
  'toggle-workspace': toggleWorkspace,
  home: () => navigate(null),
  'open-board': (button) => navigate(button.dataset.board),
  'new-board': () => boardEditor(),
  'new-subboard': () => boardEditor(null, state.active),
  'edit-board': () => boardEditor(activeBoard()),
  'edit-board-icon': button => boardEditor(state.boards.find(b => b.id === button.dataset.cardTarget)),
  'delete-board': deleteBoard,
  search,
  pending: () => showDialog('Pendientes', pendingItems(state.boards)),
  help: showHelp,
  tour: () => {
    dialog.close();
    const home = !activeBoard();
    const hidden = $('workspace-sidebar').hidden;
    const focus = document.querySelector('.window.focus-mode');
    if (focus) actions.focus();
    if (hidden) showWorkspace(true);
    if (home && state.boards.length) navigate(state.boards[0].id);
    select(null);
    startTour(() => {
      if (home) navigate(null);
      if (hidden) showWorkspace(false);
      if (focus) actions.focus();
    });
  },
  shortcuts: () => editShortcuts(showDialog, refreshShortcutLabels),
  'close-dialog': () => dialog.close(),
  'retry-save': () => void save(),
  updates: () => openUpdates(),
  undo: () => traverse(past, future),
  redo: () => traverse(future, past),
  export: () => void exportBoards(false),
  'backup-workspace': () => void exportBoards(true),
  import: () => void trackTransfer(importBoards()),
  'center-card': (_button, card) => centerCard(card),
  'zoom-in': () => stepZoom(1),
  'zoom-out': () => stepZoom(-1),
  'level-menu': button => openPopover(button, levelMenu(activeBoard(), button.dataset.level, groupSelection.size ? commonStyle(selectedCards()) : findCard(selection))),
  'apply-level': button => {
    const cards = groupSelection.size ? selectedCards() : [findCard(selection)].filter(Boolean);
    const level = activeBoard().design.levels[Number(button.dataset.index)];
    change(() => {
      for (const card of cards) setLevel(card, button.dataset.level, level);
    });
  },
  'toggle-snap': () => {
    const enabled = $('toggle-snap').getAttribute('aria-pressed') !== 'true';
    $('toggle-snap').setAttribute('aria-pressed',String(enabled));
    try { localStorage.setItem('trama.snap',String(enabled)); } catch {}
    toast(enabled ? 'Magnetismo activado. Mantené Alt para mover libremente.' : 'Magnetismo desactivado.');
  },
  'toggle-map': () => showMap(mapPanel.hidden),
  'saved-views': openViews,
  'zoom-reset': () => smoothZoom(() => setZoom(1)),
  fit: () => smoothZoom(() => fit('all')),
  'add-note': () => createFromTool('note'),
  'add-table': () => createFromTool('table'),
  'add-form': () => createFromTool('form'),
  'add-audio': () => pickMedia('audio'),
  'replace-audio': (_, card) => pickMedia('audio', null, { replaceId: card.id }),
  'add-row': (_, card) => {
    if (card.rows.length > rowLimit) return;
    change(() => card.rows.push(Array(card.rows[0].length).fill('')));
    cardElement(card.id).querySelector('tr:last-child textarea').focus();
  },
  'add-column': (_, card) => {
    if (card.rows[0].length >= columnLimit) return;
    change(() => card.rows.forEach(row => row.push('')));
    cardElement(card.id).querySelector('th:last-of-type textarea').focus();
  },
  'remove-row': (button, card) => {
    if (card.rows.length > 2) change(() => card.rows.splice(Number(button.dataset.index), 1));
  },
  'remove-column': (button, card) => {
    if (card.rows[0].length > 1) change(() => card.rows.forEach(row => row.splice(Number(button.dataset.index), 1)));
  },
  'design-form': (button, card) => {
    const el = cardElement(card.id);
    designForm(el, !el.classList.contains('designing'));
  },
  'add-question': (_, card) => {
    if (card.questions.length >= questionLimit) return;
    changeQuestions(card, () => card.questions.push(question()));
    cardElement(card.id).querySelector('.question:last-child input[data-inline-field="label"]').focus();
  },
  'remove-question': (button, card) => {
    changeQuestions(card, () => card.questions.splice(Number(button.dataset.index), 1));
  },
  'submit-form': (_, card) => {
    const invalid = cardElement(card.id).querySelector('input:invalid');
    if (invalid) return invalid.reportValidity();
    let saved;
    change(() => { saved = submitAnswers(card); });
    toast(saved ? 'Respuesta guardada en la tarjeta.' : 'Completá al menos una respuesta.');
  },
  'form-results': (_, card) => {
    showDialog('Respuestas · ' + card.title, card.responses.length ? card.responses.map((row, i) =>
      `<details class="response" ${i === card.responses.length - 1 ? 'open' : ''}><summary>Respuesta ${i+1}</summary>
        ${row.map(q => `<p><b>${html(q.label)}</b><br>${html(q.value) || '—'}</p>`).join('')}</details>`).reverse().join('')
      : '<p>Todavía no hay respuestas guardadas en esta tarjeta.</p>');
  },
  'add-sheet': () => createFromTool('sheet'),
  'add-deadline': () => createFromTool('deadline'),
  'add-code': () => createFromTool('code'),
  'add-field': (_button, card) => {
    if (card?.type !== 'sheet' || card.fields.length >= fieldLimit) return;
    change(() => card.fields.push({ name: '', value: '' }));
    cardElement(card.id).querySelector('.sheet-row:last-child input').focus();
  },
  'remove-field': (button, card) => {
    if (card?.type === 'sheet') change(() => card.fields.splice(Number(button.dataset.index), 1));
  },
  'copy-code': async (_button, card) => {
    if (!card?.body) return openInlineEditor(card, 'body');
    try {
      await api.copyCode(card.body);
      toast('Código copiado.');
    } catch {
      toast('No se pudo copiar el código.');
    }
  },
  'toggle-done': (_button, card) => {
    if (card?.type === 'tasks') change(() => { card.hideDone = !card.hideDone; });
  },
  'add-ai-image': () => createFromTool('ai-image'),
  'add-note-title': (_button, card) => { if (card?.type === 'note') focusNote(card.id, 'title'); },
  'remove-note-title': (_button, card) => {
    if (card?.type !== 'note' || !card.title) return;
    change(() => { card.title = ''; delete card.titleHtml; });
    focusNote(card.id);
  },
  'add-tasks': () => createFromTool('tasks'),
  'add-link': () => createFromTool('link'),
  'refresh-link': (_button, card) => {
    if (card?.type === 'link') void fetchLinkPreview(card, true);
  },
  'add-palette': () => createFromTool('palette'),
  'add-heading': () => createFromTool('heading'),
  'add-subboard': () => createFromTool('board'),
  'copy-tasks': (_button, card) => copyTasks(card),
  'add-task': (_button, card) => { if (card) addTask(card); },
  'add-subtask': (button, card) => toggleSubtaskForm(card, button.dataset.index),
  'remove-task': (button, card) => {
    const key = button.dataset.index;
    const { task, list, index, parent, main } = taskAt(card, key);
    if (!task) return;
    change(() => {
      list.splice(index, 1);
      if (parent) syncTaskCompletion(parent);
    });
    const element = cardElement(card.id);
    const next = element.querySelector(`[data-inline-field="task"][data-inline-index="${key}"]`);
    const fallback = parent ? `[data-action="add-subtask"][data-index="${main}"]` : '[data-add-task] textarea';
    (next || element.querySelector(fallback))?.focus({ preventScroll: true });
  },
  'remove-swatch': (button, card) => {
    const index = Number(button.dataset.index);
    if (card?.colors?.[index]) change(() => { card.colors.splice(index, 1); });
  },
  'add-spritesheet': () => createFromTool('spritesheet'),
  'load-sprite': (_button, card) => pickMedia('spritesheet', null, { replaceId: card.id }),
  'edit-sprite': (_button, card) => void spriteEditor(card),
  'add-image': () => pickMedia('image'),
  'add-carousel': () => createFromTool('carousel'),
  'make-carousel': createCarousel,
  'open-carousel': (_button, card) => viewCarousel(card),
  'append-slides': (_button, card) => pickMedia('image', null, { appendId: card.id }),
  'prev-slide': (_button, card) => showSlide(card, card.current - 1),
  'next-slide': (_button, card) => showSlide(card, card.current + 1),
  'move-slide-left': (_button, card) => moveSlide(card, -1),
  'move-slide-right': (_button, card) => moveSlide(card, 1),
  'remove-slide': (_button, card) => {
    if (card.slides.length < 2) return;
    change(() => {
      const [removed] = card.slides.splice(card.current, 1);
      card.slideConnections = card.slideConnections.filter(edge => edge.from !== removed.id && edge.to !== removed.id);
      card.current = Math.min(card.current, card.slides.length - 1);
    });
  },
  'split-carousel': (_button, card) => separateCarousel(card),
  'save-image': (button, card) => void saveCardImage(button, card),
  'show-image': (button, card) => void showCardImage(button, activeImage(card)),
  'add-video': () => pickMedia('video'),
  'replace-image': (_button, card) => { if (card?.type === 'image') pickMedia('image', null, { replaceId: card.id }); },
  'replace-video': (_button, card) => { if (card?.type === 'video') pickMedia('video', null, { replaceId: card.id }); },
  'ai-connect': () => void connectCodex(),
  'ai-refresh': () => void loadCodexCatalog(true),
  'ai-cancel-login': () => void api.codexCancelLogin().catch(() => {}),
  'ai-cancel': (_button, card) => cancelAiImage(card),
  'ai-edit': (_button, card) => {
    if (card?.type !== 'ai-image' || aiJobs.has(card.id)) return;
    if (aiEdits.has(card.id)) aiEdits.delete(card.id);
    else aiEdits.add(card.id);
    aiErrors.delete(card.id);
    refreshAiCards();
    layoutWorld();
    if (aiEdits.has(card.id)) cardElement(card.id)?.querySelector('textarea[name="prompt"]')?.focus({ preventScroll: true });
    void loadCodexCatalog();
  },
  'ai-rotate': (_button, card) => void trackTransfer(adjustAiImage(card, true)),
  'ai-flip': (_button, card) => void trackTransfer(adjustAiImage(card, false)),
  'add-menu': (button) => openMenu(button, [
    ...Object.entries(insertableCards).map(([type, tool]) => entry(tool.action, cardLabels[type], tool.icon)),
  ]),
  'board-design': () => {
    const board = activeBoard();
    if (!board) return;
    commitTaskDrafts();
    editDesign(board, formDialog, design => {
      change(() => applyDesign(board, design));
      toast('Estilo guardado en ' + board.title + '.');
    });
  },
  'board-menu': (button) => openMenu(button, [
    ...(activeBoard() ? [entry('toggle-chat', 'Conversar sobre el tablero', 'chat')] : []),
    entry('ai-board', 'Crear o editar con IA', 'spark'),
    ...(activeBoard() ? [entry('mcp-board', $('mcp-indicator').hidden ? 'Compartir por MCP' : 'Detener MCP', 'connect')] : []),
    ...(activeBoard() ? [entry('board-design', 'Estilo del tablero', 'palette')] : []),
    ...(activeBoard() ? [entry('edit-board', 'Editar tablero', 'edit'), entry('new-subboard', 'Nuevo subtablero', 'folder'), null] : []),
    ...(activeBoard() ? [entry('saved-views', 'Vistas guardadas', 'bookmark')] : []),
    ...(activeBoard() ? [entry('placement-mode', $('placement-mode').title, floatingTools ? 'sidebar' : 'layers')] : []),
    entry('tour', 'Recorrido guiado', 'help'), entry('shortcuts', 'Personalizar atajos', 'edit'),
    entry('pending', 'Ver pendientes', 'calendar'),
    entry('updates', 'Buscar actualizaciones', 'import'),
    entry('import', 'Importar archivo', 'import'), entry('backup-workspace', 'Respaldar espacio', 'export'),
    ...(activeBoard() ? [null, entry('delete-board', 'Eliminar tablero', 'trash', null, true)] : []),
  ]),
  'clear-selection': () => { select(null); viewport.focus({ preventScroll: true }); },
  'select-connection': selectConnection,
  'delete-connection': deleteConnection,
  'connect-card': (_button, card) => toggleConnectionMode(card),
  'add-reference': (_button, card) => chooseReference(card),
  'card-references': (_button, card) => showReferences(card),
  'follow-reference': (_button, card) => {
    const targets = references.get(card?.id);
    if (targets?.size === 1) followReference(targets.values().next().value);
    else showReferences(card);
  },
  'reference-back': returnFromReference,
  'reset-appearance': (button, card) => {
    const field = button.dataset.field;
    const edge = activeConnection();
    if (edge && field === 'wire') change(() => { edge.color = ''; });
    if (paintKeys.includes(field)) change(() => editingCards(card).forEach(c => setLevel(c, field, null)));
    if (['allText','allHighlight'].includes(field) && groupSelection.size) {
      change(() => selectedCards().filter(c => c.type === 'note').forEach(c =>
        setNotePaint(c,field === 'allText' ? 'color' : 'backgroundColor','')));
    }
  },
  'fit-content': (_button, card) => {
    change(() => editingCards(card).filter(canFitContent).forEach(c => { delete c.frameHeight; }));
  },
  'group-board': () => {
    const cards = selectedCards();
    if (cards.length < 2) return;
    if (cards.some(card => aiJobs.has(card.id))) return toast('Esperá a que termine la generación de imágenes.');
    boardEditor(null, state.active, {
      x: Math.min(...cards.map(card => card.x)), y: Math.min(...cards.map(card => card.y)),
    }, cards);
  },
  'rename-current': editBoardName,
  'rename-board': button => {
    const board = state.boards.find(item => item.id === button.dataset.cardTarget);
    if (!board) return;
    formDialog('Cambiar nombre', textField('Nombre', 'title', board.title, 160, true), data => {
      const name = data.get('title').trim();
      if (!name) throw new Error('Escribí un nombre para el tablero.');
      renameBoard(board, name);
    });
    dialogContent.querySelector('input').select();
  },
  align: button => alignGroup(button.dataset.mode),
  'duplicate-group': duplicateGroup,
  'delete-group': deleteGroup,
  'delete-card': (_button, card) => { if (card) deleteCard(card); },
  'duplicate-card': (_button, card) => {
    if (!card) return;
    if (activeBoard().cards.length >= cardLimit) return toast('El tablero admite hasta 2000 tarjetas.');
    const copy = { ...structuredClone(card), id: uid(), x: canvasCoordinate(card.x + 19), y: canvasCoordinate(card.y + 19) };
    change(() => { activeBoard().cards.push(copy); selection = copy.id; }, { reveal: true });
  },
  'open-card': (_button, card) => {
    if (card?.type === 'board') navigate(card.boardId);
    if (card?.type === 'link') {
      const editor = cardElement(card.id)?.querySelector('[data-inline-field="url"]');
      if (!card.url || editor?.getAttribute('aria-invalid') === 'true') openInlineEditor(card, 'url');
      else api.openLink(card.url).catch(() => toast('No se pudo abrir el enlace.'));
    }
  },
  'open-result': (button) => {
    const { board, cardTarget } = button.dataset;
    dialog.close();
    navigate(board);
    if (cardTarget) {
      select(cardTarget);
      revealSelection();
      const element = cardElement(cardTarget);
      if (button.dataset.slideIndex) showSlide(findCard(cardTarget), Number(button.dataset.slideIndex));
      const taskIndex = button.dataset.taskIndex;
      if (taskIndex) {
        const input = element.querySelector(`[data-inline-field="task"][data-inline-index="${taskIndex}"]`);
        input?.closest('li').classList.add('found-task');
        layoutWorld();
        input?.focus({ preventScroll: true });
        input?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else element?.focus({ preventScroll: true });
    }
  },
  'copy-color': async (button) => {
    try {
      await api.copyColor(button.dataset.color);
      toast(`${button.dataset.color} copiado al portapapeles.`);
    } catch {
      toast('No se pudo copiar el color.');
    }
  },
};

for (const item of document.querySelectorAll('[data-icon]')) item.innerHTML = icon(item.dataset.icon);
const toolSections = [
  ['Organizar', ['note', 'tasks', 'table', 'form', 'sheet', 'deadline']],
  ['Referencias', ['image', 'carousel', 'video', 'audio', 'spritesheet', 'ai-image', 'link']],
  ['Recursos', ['palette', 'code', 'heading', 'board']],
];
cardTools.innerHTML = toolSections.map(([section, types]) => `
  <section><h3 class="tool-caption">${section}</h3>${types.map(type => {
    const tool = insertableCards[type];
    return `
  <button class="card-tool tone-${tool.icon}" type="button" draggable="true" data-insert="${type}" data-action="${tool.action}"
    title="${tool.label}. Arrastrá al lienzo o hacé clic.">
    <span class="card-tool-icon">${icon(tool.icon)}</span><span>${tool.label}</span><span class="tool-grip">${icon('grip')}</span>
  </button>`;
  }).join('')}</section>`).join('');

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) {
    if (!popover.contains(event.target)) closeMenu();
    return;
  }
  const action = button.dataset.action;
  const id = button.dataset.cardTarget || button.closest('[data-card]')?.dataset.card || (inspector.contains(button) ? selection : null);
  if (!['board-menu', 'level-menu', 'add-menu', 'accessibility', 'ui-scale', 'color-picker', 'pick-color'].includes(action)) closeMenu();
  actions[action]?.(button, findCard(id));
});

function editConnectionField(input, commit) {
  const field = input.dataset.wireField;
  const edge = activeConnection();
  if (!edge || !['label', 'thickness', 'tipSize'].includes(field)) return;
  if (field !== 'label' && !input.validity.valid) {
    if (commit) {
      input.value = edge[field];
      previewConnection(edge);
    }
    return;
  }
  const value = field === 'label' ? input.value : input.valueAsNumber;
  const next = { ...edge, ...connectionStyle({ ...edge, [field]: value }) };
  if (!commit) { previewConnection(next); return; }
  input.value = next[field];
  if (next[field] === edge[field]) { previewConnection(edge); return; }
  change(() => Object.assign(edge, next), { refresh: () => previewConnection(edge) });
}

inspector.addEventListener('input', (event) => editConnectionField(event.target, false));

inspector.addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target.matches('input[data-shared]')) event.target.blur();
});

inspector.addEventListener('change', (event) => {
  const input = event.target;
  if (input.dataset.shared && groupSelection.size) {
    if (!input.reportValidity()) return;
    change(() => changeShared(selectedCards(),input.dataset.shared,input.value));
    return;
  }
  if (input.hasAttribute('data-card-font')) {
    const cards = editingCards(findCard(selection));
    change(() => cards.forEach(card => {
      if (Object.hasOwn(titleFonts, input.value)) card.font = input.value;
      else delete card.font;
      if (card.type === 'note' && cards.length === 1) delete card.titleFont;
    }));
    return;
  }
  if (input.name === 'titleFont' && Object.hasOwn(titleFonts, input.value)) {
    const card = findCard(selection);
    if (card?.type !== 'note') return;
    change(() => { card.titleFont = input.value; }, { refresh: () => {
      cardElement(card.id).querySelector('.note-title').style.fontFamily = titleFonts[card.titleFont];
      layoutWorld();
    } });
    return;
  }
  if (input.hasAttribute('data-card-size')) {
    setCardTextSize(findCard(selection), Number(input.value));
    return;
  }
  if (input.dataset.noteFormat) {
    formatNote(input.dataset.noteFormat, input.value);
    return;
  }
  editConnectionField(input, true);
});

popover.addEventListener('change', (event) => {
  const key = event.target.dataset.nativeColor;
  if (key) chooseColor(key, event.target.value);
});

popover.addEventListener('submit', (event) => {
  const key = event.target.dataset.customColor;
  if (!key) return;
  event.preventDefault();
  chooseColor(key, new FormData(event.target).get('hex'));
});

inspector.addEventListener('pointerdown', (event) => {
  rememberNoteRange();
  if (event.target.closest('[data-note-command]')) event.preventDefault();
});

inspector.addEventListener('click', (event) => {
  const command = event.target.closest('[data-note-command]')?.dataset.noteCommand;
  if (command) formatNote(command);
});

document.addEventListener('selectionchange', rememberNoteRange);

stage.addEventListener('input', (event) => {
  if (event.target.matches('.task-new textarea')) layoutWorld();
  const field = noteField(event.target);
  if (field) {
    commitNote(field);
    rememberNoteRange();
  }
  else if (event.target.dataset.inlineField) {
    const pastedURL = event.target.dataset.inlineField === 'url' && event.inputType === 'insertFromPaste';
    commitCardField(event.target, pastedURL);
  }
  else if (event.target.dataset.aiField) {
    const input = event.target;
    const key = input.dataset.aiField;
    const card = findCard(input.closest('[data-card]')?.dataset.card);
    if (card?.type === 'ai-image' && ['prompt', 'editPrompt', 'model', 'format'].includes(key) && card[key] !== input.value) {
      recordInlineEdit(input, () => { card[key] = input.value; }, () => {});
    }
  }
});

stage.addEventListener('beforeinput', (event) => {
  const field = noteField(event.target);
  if (field?.dataset.noteField !== 'title') return;
  if (['insertParagraph', 'insertLineBreak'].includes(event.inputType)) {
    event.preventDefault();
    focusNote(selection);
  } else if (event.data && field.textContent.length - getSelection().toString().length + event.data.length > 160) {
    event.preventDefault();
  }
});

stage.addEventListener('focusout', (event) => {
  const field = event.target.closest('[data-note-field="title"]');
  if (field) collapseEmptyTitle(field);
});

// Only a token goes into the private clipboard format. Media and local paths
// stay in this process, and a normal copy from another app supersedes it.
const cardFormat = 'application/x-trama-cards';
let copiedCards;
let pastePointer;

function rememberPastePointer(event) {
  if (event.pointerType === 'mouse') {
    pastePointer = { clientX: event.clientX, clientY: event.clientY };
  }
}

document.addEventListener('pointermove', rememberPastePointer, { passive: true });
document.addEventListener('pointerdown', rememberPastePointer, { passive: true });
document.documentElement.addEventListener('pointerleave', event => {
  if (event.pointerType === 'mouse') pastePointer = null;
});
window.addEventListener('blur', () => { pastePointer = null; });

function cardClipboardAllowed(event) {
  if (!activeBoard() || document.querySelector('dialog[open]') || event.defaultPrevented ||
      event.target.closest?.('input,textarea,select,video,audio') || !getSelection().isCollapsed) return false;
  return !event.target.isContentEditable || Boolean(noteField(event.target));
}
document.addEventListener('copy', event => {
  if (!event.clipboardData || !cardClipboardAllowed(event)) return;
  const cards = groupSelection.size ? selectedCards() : [findCard(selection)].filter(Boolean);
  if (!cards.length) return;
  commitTaskDrafts();
  const board = activeBoard();
  const ids = new Set(cards.map(c => c.id));
  const connections = board.connections.filter(edge => ids.has(edge.from) && ids.has(edge.to));
  copiedCards = { ...structuredClone({ cards, connections }), token: uid(),
    references: referencesIn(state.references, [{ cards }]) };
  event.clipboardData.setData('text/plain', cards.map(c => cardTitle(c, state.boards)).join('\n'));
  event.clipboardData.setData(cardFormat, copiedCards.token);
  event.preventDefault();
  toast(cards.length === 1 ? 'Tarjeta copiada' : cards.length + ' tarjetas copiadas');
});
document.addEventListener('paste', event => {
  if (!copiedCards || event.clipboardData?.getData(cardFormat) !== copiedCards.token || !cardClipboardAllowed(event)) return;
  event.preventDefault();
  event.stopPropagation();
  const board = activeBoard();
  const { cards, connections } = copiedCards;
  if (board.cards.length + cards.length > cardLimit) return toast('El tablero admite hasta 2000 tarjetas.');
  if (cards.some(c => c.type === 'board' && (c.boardId === board.id || !state.boards.some(b => b.id === c.boardId)))) {
    return toast('El acceso no se puede pegar dentro de su propio tablero o si el destino ya no existe.');
  }
  zoomMotion?.cancel();
  const underPointer = pastePointer && document.elementFromPoint(pastePointer.clientX, pastePointer.clientY);
  const atPointer = Boolean(underPointer && viewport.contains(underPointer));
  const left = Math.min(...cards.map(card => card.x));
  const top = Math.min(...cards.map(card => card.y));
  let dx, dy;
  if (atPointer) {
    const point = pointInStage(pastePointer);
    dx = point.x - left;
    dy = point.y - top;
  } else {
    const view = viewport.getBoundingClientRect();
    const center = pointInStage({ clientX: view.left + view.width / 2, clientY: view.top + view.height / 2 });
    const right = Math.max(...cards.map(card => card.x + card.width));
    const bottom = Math.max(...cards.map(card => card.y + cardHeight(card)));
    dx = center.x - (left + right) / 2;
    dy = center.y - (top + bottom) / 2;
  }
  const { copies, edges } = cloneSelection(cards, connections, dx, dy);
  viewport.focus({ preventScroll: true });
  fitMode = null;
  change(() => {
    for (const copy of copies) syncLevels(copy, board.design?.levels);
    board.cards.push(...copies);
    board.connections.push(...edges);
    addReferences(copyReferences(copiedCards.references, cards, copies));
    selection = copies.length === 1 ? copies[0].id : null;
    groupSelection = new Set(selection ? [] : copies.map(card => card.id));
    selectedConnection = connectingFrom = null;
  }, { reveal: !atPointer && copies.length === 1 });
}, true);

stage.addEventListener('paste', (event) => {
  const field = noteField(event.target);
  if (!field) return;
  event.preventDefault();
  const title = field.dataset.noteField === 'title';
  const text = cleanPastedText(event.clipboardData.getData('text/plain'));
  const available = Math.max(0, (title ? 160 : 12000) - field.innerText.length + getSelection().toString().length);
  const clean = title ? text.replace(/\n+/g, ' ') : text;
  if (clean && available) document.execCommand('insertText', false, clean.slice(0, available));
});

dialog.addEventListener('click', (event) => {
  if (event.target === dialog) dialog.close();
});

stage.addEventListener('change', (event) => {
  if (event.target.dataset.inlineField) { commitCardField(event.target, true); return; }
  if (event.target.dataset.imageSize) { commitImageSize(event.target); return; }
  if (event.target.matches('[data-deadline]')) {
    const card = findCard(event.target.closest('[data-card]').dataset.card);
    change(() => { card.done = event.target.checked; });
    cardElement(card.id).querySelector('[data-deadline]').focus({ preventScroll: true });
    return;
  }
  const input = event.target.closest('input[data-task]');
  if (!input) return;
  const id = input.closest('[data-card]').dataset.card;
  const key = input.dataset.task;
  const card = findCard(id);
  const { task, parent } = taskAt(card, key);
  if (!task) return;
  const oldProgress = cardElement(id).querySelector('.progress-track').style.getPropertyValue('--progress');
  change(() => {
    task.done = input.checked;
    if (parent) {
      syncTaskCompletion(parent);
    } else {
      for (const child of task.subtasks || []) child.done = task.done;
    }
  });
  const element = cardElement(id);
  const checkbox = element.querySelector(`[data-task="${key}"]`);
  checkbox?.focus({ preventScroll: true });
  animate(checkbox, [{ scale: .8 }, { scale: 1.17, offset: .5 }, { scale: 1 }], 240);
  const bar = element.querySelector('.progress-track');
  animate(bar.firstElementChild, [{ width: oldProgress }, { width: bar.style.getPropertyValue('--progress') }], 290);
});

stage.addEventListener('submit', (event) => {
  const aiForm = event.target.closest('[data-ai-form]');
  if (aiForm) {
    event.preventDefault();
    void generateAiImage(findCard(aiForm.closest('[data-card]').dataset.card), aiForm);
    return;
  }
  const form = event.target.closest('[data-add-task],[data-add-subtask]');
  if (!form) return;
  event.preventDefault();
  const card = findCard(form.closest('[data-card]').dataset.card);
  const index = form.dataset.addSubtask;
  if (!form.elements.task.value.trim() || !commitTaskDrafts()) return;
  if (index !== undefined) toggleSubtaskForm(card, index);
  else addTask(card);
});

stage.addEventListener('keydown', (event) => {
  if (event.isComposing) return;
  if (event.key === 'Enter' && event.target.matches('.task-new textarea,.task-row textarea')) {
    event.preventDefault();
    if (event.target.form) event.target.form.requestSubmit();
    else event.target.blur();
    return;
  }
  const taskKey = shortcut(event);
  if (['up','down'].includes(taskKey) && event.target.matches('[data-inline-field="task"]')) {
    event.preventDefault();
    const card = findCard(event.target.closest('[data-card]').dataset.card);
    const { task, parent, list, index, main } = taskAt(card, event.target.dataset.inlineIndex);
    const next = index + (taskKey === 'up' ? -1 : 1);
    if (!task || !list[next]) return;
    change(() => {
      list.splice(index, 1);
      list.splice(next, 0, task);
    });
    const key = parent ? `${main}:${next}` : next;
    cardElement(card.id).querySelector(`[data-inline-index="${key}"]`).focus();
    return;
  }
  const subtaskForm = event.target.closest('[data-add-subtask]');
  if (event.key === 'Escape' && subtaskForm) {
    event.preventDefault();
    event.stopPropagation();
    toggleSubtaskForm(findCard(subtaskForm.closest('[data-card]').dataset.card), subtaskForm.dataset.addSubtask);
    return;
  }
  if (event.key !== 'Enter' || !event.target.matches('input[data-inline-field],input[data-image-size]')) return;
  event.preventDefault();
  if (event.target.dataset.imageSize) commitImageSize(event.target);
  else commitCardField(event.target, true);
  if (event.target.getAttribute('aria-invalid') !== 'true') event.target.blur();
});

stage.addEventListener('toggle', (event) => {
  const details = event.target;
  if (!details.matches('.image-dimensions[open]')) return;
  const image = details.closest('[data-card]');
  details.querySelector('[data-image-size="width"]').value = image.offsetWidth;
  details.querySelector('[data-image-size="frameHeight"]').value = image.offsetHeight;
}, true);

stage.addEventListener('focusin', (event) => {
  const id = event.target.dataset.card;
  if (id && id !== selection && !connectingFrom && !interaction) select(id);
});

stage.addEventListener('dblclick', (event) => {
  if (event.target.closest('button,input,textarea,label,select,audio')) return;
  const card = findCard(event.target.closest('[data-card]')?.dataset.card);
  if (card?.type === 'spritesheet' && card.src) void spriteEditor(card);
  else if (canEnlarge(card)) { event.preventDefault(); viewMedia(card); }
  else if (card?.type === 'board' || card?.type === 'link') actions['open-card'](null, card);
  else if (card && card.type !== 'note') openInlineEditor(card);
});

stage.addEventListener('error', (event) => {
  if (event.target instanceof HTMLMediaElement) event.target.nextElementSibling.hidden = false;
}, true);

stage.addEventListener('contextmenu', (event) => {
  const el = event.target.closest('[data-card]');
  if (!el || noteField(event.target)) return;
  event.preventDefault();
  select(el.dataset.card);
});

function pointInStage(event) {
  const box = stage.getBoundingClientRect();
  return {
    x: canvasCoordinate((event.clientX - box.left) / zoom),
    y: canvasCoordinate((event.clientY - box.top) / zoom),
  };
}

function connectionTarget(event, sourceId) {
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-card]');
  return stage.contains(target) && target.dataset.card !== sourceId ? target : null;
}

function resizePreview(current, position) {
  const width = current.width + position.x - current.point.x;
  const height = current.height + position.y - current.point.y;
  current.end = cardSize(current.card.type, width, height);
  current.el.classList.add('is-sized');
  current.el.style.width = `${current.end.width}px`;
  current.el.style.setProperty('--frame-height', `${current.end.frameHeight}px`);
  layoutWorld();
}

function marqueePreview(current, position) {
  const left = Math.min(current.point.x, position.x);
  const top = Math.min(current.point.y, position.y);
  const right = Math.max(current.point.x, position.x);
  const bottom = Math.max(current.point.y, position.y);
  const targets = new Set();
  for (const el of stage.querySelectorAll('.card:not([inert])')) {
    if (el.offsetLeft < right && el.offsetLeft + el.offsetWidth > left
      && el.offsetTop < bottom && el.offsetTop + el.offsetHeight > top) targets.add(el);
  }
  for (const el of current.targets) if (!targets.has(el)) el.classList.remove('is-marquee-target');
  for (const el of targets) if (!current.targets.has(el)) el.classList.add('is-marquee-target');
  current.targets = targets;
  Object.assign(selectionBox.style, {
    left: `${stage.offsetLeft + left * zoom}px`,
    top: `${stage.offsetTop + top * zoom}px`,
    width: `${(right - left) * zoom}px`,
    height: `${(bottom - top) * zoom}px`,
  });
}

function dragAlignment(current, placement) {
  const moving = new Set(current?.members.map(m => m.card.id));
  const rect = el => ({ x:el.offsetLeft, y:el.offsetTop, width:el.offsetWidth, height:el.offsetHeight });
  const targets = [...stage.querySelectorAll('.card:not([data-sleeping])')]
    .filter(el => !moving.has(el.dataset.card)).map(rect);
  const boxes = placement ? [placement] : current.frameElement ? [rect(current.frameElement)] : current.members.map(m => rect(m.el));
  return alignment(boxes,targets);
}

function movePreview(current, position, free) {
  let dx = position.x - current.point.x;
  let dy = position.y - current.point.y;
  if ($('toggle-snap').getAttribute('aria-pressed') === 'true') current.align ??= dragAlignment(current);
  if (!free && current.align) {
    const result = current.align(dx,dy,zoom);
    showGuides(stage,result,zoom);
    ({ dx, dy } = result);
  } else showGuides(stage);
  const edgeX = dx < 0 ? current.minX : current.maxX;
  const edgeY = dy < 0 ? current.minY : current.maxY;
  current.end = { dx: canvasCoordinate(edgeX + dx) - edgeX, dy: canvasCoordinate(edgeY + dy) - edgeY };
  for (const { card, el } of current.members) {
    if (!el) continue;
    el.style.left = `${card.x + current.end.dx}px`;
    el.style.top = `${card.y + current.end.dy}px`;
    el.classList.add('is-dragging');
  }
  if (current.frameElement && !current.members[0].el) {
    current.frameElement.style.translate = current.end.dx + 'px ' + current.end.dy + 'px';
  }
  layoutWorld();
}

viewport.addEventListener('pointerdown', (event) => {
  zoomMotion?.cancel();
  const pan = event.button === 1 || (event.button === 0 && spaceDown);
  if (interaction || (!pan && event.button !== 0)) return;
  closeMenu();
  const el = event.target.closest('[data-card]');
  const card = findCard(el?.dataset.card);
  if (pan) {
    event.preventDefault();
    interaction = { mode: 'pan', id: event.pointerId, x: event.clientX, y: event.clientY, panX, panY };
    viewport.classList.add('panning');
    viewport.setPointerCapture(event.pointerId);
    return;
  }
  if (el?.inert) return;
  if (card && (event.ctrlKey || event.shiftKey) && !connectingFrom &&
      !event.target.closest('input,textarea,button,label,select,video,audio,a') &&
      (event.ctrlKey || !noteField(event.target))) {
    event.preventDefault();
    const ids = new Set(selection ? [selection] : groupSelection);
    if (ids.has(card.id)) ids.delete(card.id);
    else ids.add(card.id);
    viewport.focus({ preventScroll: true });
    if (ids.size > 1) select(null, ids);
    else select(ids.values().next().value ?? null);
    return;
  }
  const handle = event.target.closest('[data-handle]');
  const start = { id: event.pointerId, el, card, x: event.clientX, y: event.clientY, point: pointInStage(event), moved: false };
  const bar = event.target.closest('.frame-bar');
  if (bar && !event.target.closest('button')) {
    event.preventDefault();
    const frame = activeBoard().frames[bar.parentElement.dataset.frame];
    if (frame.locked) return toast('Desbloqueá el marco para moverlo.');
    select(null);
    const members = frame.members.map(id => ({ card: findCard(id), el: cardElement(id) }));
    const xs = members.map(m => m.card.x), ys = members.map(m => m.card.y);
    interaction = { ...start, mode: 'card', members, frameElement: bar.parentElement,
      minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    return;
  }
  if (handle && card) {
    event.preventDefault();
    select(card.id);
    interaction = { ...start, mode: handle.dataset.handle, width: el.offsetWidth, height: el.offsetHeight };
    viewport.classList.add(interaction.mode === 'connect' ? 'is-connecting' : 'is-resizing');
    viewport.setPointerCapture(event.pointerId);
  } else if (event.target.closest('.connection,button,input,textarea,select,label,summary,video,audio') || (connectingFrom && card)
    || (card?.id === selection && noteField(event.target))) {
    return;
  } else if (card) {
    const grouped = groupSelection.has(card.id);
    if (!grouped) select(card.id);
    const members = grouped ? activeBoard().cards.filter(({ id }) => groupSelection.has(id))
      .map((member) => ({ card: member, el: cardElement(member.id) })) : [{ card, el }];
    const xs = members.map(({ card }) => card.x);
    const ys = members.map(({ card }) => card.y);
    interaction = { ...start, mode: 'card', members, grouped,
      minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  } else if (world.contains(event.target)) {
    event.preventDefault();
    viewport.focus({ preventScroll: true });
    interaction = { ...start, mode: 'marquee', targets: new Set() };
  }
});

viewport.addEventListener('auxclick', (event) => {
  if (event.button === 1) event.preventDefault();
});

viewport.addEventListener('click', (event) => {
  if (event.target === viewport && menuAnchor?.dataset.handle === 'connect') {
    event.stopPropagation();
    return;
  }
  const link = event.target.closest('.note-field a[href]');
  if (link) {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      api.openLink(link.href).catch(() => toast('No se pudo abrir el enlace.'));
      return;
    }
  }
  const target = event.target.closest('[data-card]')?.dataset.card;
  if (!connectingFrom) {
    if (target && event.target.closest('video,audio,[data-inline-field="answer"]') && target !== selection) select(target);
    if (target && target === selection && findCard(target)?.type === 'note' && !event.target.closest('button')) {
      const field = noteField(event.target);
      if (!field && !noteField(document.activeElement)) focusNote(target);
      if (field && document.activeElement !== field) {
        const clicked = document.caretRangeFromPoint(event.clientX, event.clientY);
        focusNote(target, field.dataset.noteField);
        if (clicked && field.contains(clicked.startContainer)) {
          getSelection().removeAllRanges();
          getSelection().addRange(clicked);
          rememberNoteRange();
        }
      }
    }
    return;
  }
  if (!target || target === connectingFrom) return;
  event.preventDefault();
  event.stopPropagation();
  addConnection(connectingFrom, target);
});

document.addEventListener('pointermove', (event) => {
  if (!interaction || interaction.id !== event.pointerId) return;
  const current = interaction;
  const dx = event.clientX - current.x;
  const dy = event.clientY - current.y;
  if (current.mode === 'pan') {
    if (!dx && !dy && !current.moved) return;
    current.moved = true;
    fitMode = null;
    panCanvas(current.panX + dx, current.panY + dy);
    return;
  }
  if (!current.moved && Math.hypot(dx, dy) < 4) return;
  if (!current.moved) {
    if (!viewport.hasPointerCapture(event.pointerId)) viewport.setPointerCapture(event.pointerId);
    if (current.mode === 'marquee') {
      viewport.classList.add('is-selecting');
      selectionBox.hidden = false;
    }
  }
  current.moved = true;
  const position = pointInStage(event);
  if (current.mode === 'marquee') {
    marqueePreview(current, position);
    return;
  }
  if (current.mode === 'connect') {
    const target = connectionTarget(event, current.card.id);
    current.target?.classList.remove('is-connection-target');
    current.target = target;
    target?.classList.add('is-connection-target');
    drawConnectionDraft(stage, current.el, position);
    return;
  }
  fitMode = null;
  if (current.mode === 'resize') {
    resizePreview(current, position);
    return;
  }
  if (!current.frameElement && !current.grouped && current.members.length === 1 && activeImage(current.card)?.src) {
    current.sheetTarget = document.elementsFromPoint(event.clientX, event.clientY)
      .find(el => el.classList.contains('card-spritesheet') && stage.contains(el));
    highlightSheet(current.sheetTarget);
  }
  movePreview(current, position, event.altKey || current.sheetTarget);
});

function endInteraction(event, redraw = true) {
  if (!interaction || interaction.id !== event.pointerId) return;
  const current = interaction;
  interaction = null;
  if (current.align) showGuides(stage);
  if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
  viewport.classList.remove('panning', 'is-resizing', 'is-connecting', 'is-selecting');
  if (connectingFrom) viewport.classList.add('is-connecting');
  if (current.mode === 'marquee') {
    if (current.moved && event.type === 'pointerup') marqueePreview(current, pointInStage(event));
    for (const el of current.targets) el.classList.remove('is-marquee-target');
    selectionBox.hidden = true;
    if (event.type === 'pointerup') {
      const ids = new Set([...current.targets].map((el) => el.dataset.card));
      if (ids.size > 1) select(null, ids);
      else select(ids.values().next().value ?? null);
    }
    return;
  }
  if (current.mode === 'connect') {
    current.target?.classList.remove('is-connection-target');
    drawConnectionDraft(stage);
    if (event.type === 'pointerup') {
      if (current.moved) addConnection(current.card.id, connectionTarget(event, current.card.id)?.dataset.card);
      else connectionMenu(current.card);
    }
    return;
  }
  if (!current.moved) {
    if (current.grouped && event.type === 'pointerup') select(current.card.id);
    return;
  }
  if (current.mode === 'pan') return positionTools();
  if (current.frameElement && event.type !== 'pointerup') {
    if (redraw) render();
    return;
  }
  if (current.sheetTarget) {
    highlightSheet(null);
    const sheet = findCard(current.sheetTarget.dataset.card);
    if (sheet && event.type === 'pointerup') {
      render();
      void loadBoardSheet(sheet, activeImage(current.card));
      return;
    }
  }
  if (event.type === 'pointerup') {
    if (current.mode === 'resize') {
      change(() => Object.assign(current.card, current.end));
      return;
    }
    const { dx, dy } = current.end;
    if (dx || dy) {
      change(() => {
        for (const { card } of current.members) {
          card.x += dx;
          card.y += dy;
        }
      });
      return;
    }
  }
  if (redraw) render();
}

document.addEventListener('pointerup', endInteraction);
document.addEventListener('pointercancel', endInteraction);
viewport.addEventListener('lostpointercapture', endInteraction);

viewport.addEventListener('wheel', (event) => {
  zoomMotion?.cancel();
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  if (interaction) return;
  const box = viewport.getBoundingClientRect();
  setZoom(zoom * (event.deltaY > 0 ? .9 : 1.1), event.clientX - box.left, event.clientY - box.top);
}, { passive: false });

function isFileDrop(event) {
  return event.dataTransfer?.types.includes('Files');
}

async function loadBoardSheet(sheet, source) {
  try {
    const response = await fetch(mediaURL(source.src));
    if (!response.ok) throw new Error();
    const blob = await response.blob();
    if (findCard(sheet.id) !== sheet) return;
    const ext = source.src.split('.').pop();
    const file = new File([blob], (source.title || 'Animación') + '.' + ext, { type: 'image/' + ext });
    await spriteEditor(sheet, file);
  } catch { toast('No se pudo leer la imagen de la tarjeta.'); }
}

const dropIndicator = $('drop-indicator');
let sheetHighlight;
function highlightSheet(sheet) {
  if (sheetHighlight === sheet) return;
  sheetHighlight?.classList.remove('is-sheet-target');
  sheetHighlight = sheet;
  sheet?.classList.add('is-sheet-target');
  dropIndicator.classList.toggle('over-sheet', Boolean(sheet));
}
function sheetAt(event) {
  return event.target.closest('.card-spritesheet') ||
    document.elementFromPoint(event.clientX, event.clientY)?.closest('.card-spritesheet');
}
cardTools.addEventListener('dragstart', (event) => {
  const button = event.target.closest('[data-insert]');
  if (!button || !activeBoard()) return;
  closeMenu();
  draggedTool = button;
  button.classList.add('is-drag-source');
  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData(cardDragType, button.dataset.insert);
});

let toolAlignment;
function finishToolDrag() {
  toolAlignment = null;
  showGuides(stage);
  draggedTool?.classList.remove('is-drag-source');
  draggedTool = null;
  placementPreview.hidden = true;
}

function toolPosition(event, tool) {
  const position = pointInStage(event);
  if ($('toggle-snap').getAttribute('aria-pressed') !== 'true' || event.altKey) {
    showGuides(stage);
    return position;
  }
  const width = tool.width ?? 295;
  toolAlignment ??= dragAlignment(null, {x:0, y:0, width, height:tool.height ?? width});
  const result = toolAlignment(position.x,position.y,zoom);
  showGuides(stage,result,zoom);
  return { x:canvasCoordinate(result.dx), y:canvasCoordinate(result.dy) };
}

function showPlacement(event) {
  const type = draggedTool.dataset.insert;
  const tool = insertableCards[type];
  const position = toolPosition(event,tool);
  if (placementPreview.dataset.type !== type) {
    placementPreview.innerHTML = `${icon(tool.icon)}<span>${tool.label}</span>`;
    placementPreview.dataset.type = type;
  }
  Object.assign(placementPreview.style, {
    left: `${stage.offsetLeft + position.x * zoom}px`,
    top: `${stage.offsetTop + position.y * zoom}px`,
    width: `${(tool.width ?? 295) * zoom}px`,
    height: `${(tool.height ?? tool.width ?? 295) * zoom}px`,
  });
  placementPreview.hidden = false;
}

cardTools.addEventListener('dragend', finishToolDrag);

viewport.addEventListener('dragover', (event) => {
  if (draggedTool && event.dataTransfer?.types.includes(cardDragType)) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    showPlacement(event);
    return;
  }
  if (!isFileDrop(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  const carousel = event.target.closest('.card-carousel') && ![...event.dataTransfer.items].some(item => /^(video|audio)\//.test(item.type));
  const sheet = sheetAt(event);
  highlightSheet(sheet);
  dropIndicator.querySelector('.drop-message').textContent = sheet
    ? 'Soltá una hoja para editar el corte' : carousel
    ? 'Soltá las imágenes para añadirlas al carrusel' : 'Soltá imágenes, videos o audios para añadirlos';
  dropIndicator.hidden = false;
});

viewport.addEventListener('dragleave', (event) => {
  if (viewport.contains(event.relatedTarget)) return;
  highlightSheet(null);
  dropIndicator.hidden = true;
  showGuides(stage);
  placementPreview.hidden = true;
});

viewport.addEventListener('drop', (event) => {
  const board = activeBoard();
  if (!board) return;
  if (draggedTool && event.dataTransfer?.types.includes(cardDragType)) {
    event.preventDefault();
    const type = draggedTool.dataset.insert;
    const position = toolPosition(event,insertableCards[type]);
    finishToolDrag();
    fitMode = null;
    createFromTool(type, position);
    return;
  }
  if (!isFileDrop(event)) return;
  event.preventDefault();
  dropIndicator.hidden = true;
  fitMode = null;
  const files = [...event.dataTransfer.files];
  const sprite = sheetAt(event);
  highlightSheet(null);
  if (sprite) {
    if (files.length !== 1) return toast('Soltá una sola imagen sobre la tarjeta de spritesheet.');
    void trackTransfer(spriteEditor(findCard(sprite.dataset.card), files[0]));
    return;
  }
  const carousel = event.target.closest('.card-carousel');
  const append = carousel && files.every(file => !/^(video|audio)\//.test(file.type) && !Object.hasOwn(audioTypes, file.name.split('.').pop().toLowerCase()));
  void trackTransfer(addMedia(files, { boardId: board.id, ...pointInStage(event), placed: true,
    ...(append ? { type: 'image', appendId: carousel.dataset.card } : {}) }));
});

document.addEventListener('dragover', (event) => { if (isFileDrop(event)) event.preventDefault(); });
document.addEventListener('drop', (event) => { if (isFileDrop(event)) event.preventDefault(); });

document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  const command = shortcut(event);
  if (['Shift','Control'].includes(event.key) && !event.target.closest('input,textarea,[contenteditable="true"]')) {
    inspector.classList.add('extend-selection');
  }
  if (!popover.hidden) {
    if (key === 'escape') { event.preventDefault(); closeMenu(true); return; }
    if (popover.getAttribute('role') === 'menu' && (key === 'arrowdown' || key === 'arrowup')) {
      event.preventDefault();
      const entries = [...popover.querySelectorAll('button')];
      const current = entries.indexOf(document.activeElement);
      entries[(current + (key === 'arrowdown' ? 1 : entries.length - 1)) % entries.length]?.focus();
      return;
    }
    if (key === 'tab' && popover.getAttribute('role') === 'menu') closeMenu(true);
  }
  if (document.querySelector('dialog[open]')) return;
  const editing = event.target.closest('input, textarea, select, video, audio, [contenteditable="true"]');
  if (editing && !(event.ctrlKey || event.metaKey || event.altKey || /^f\d+$/.test(key))) return;
  if (command === 'referenceBack' && referenceHistory.length) {
    event.preventDefault();
    if (!event.repeat) returnFromReference();
    return;
  }
  if (command === 'search') { event.preventDefault(); search(); return; }
  if (command === 'focus' && activeBoard()) {
    event.preventDefault();
    actions.focus();
    return;
  }
  if (activeBoard() && ['minimap','views'].includes(command)) {
    event.preventDefault();
    if (!event.repeat) actions[command === 'views' ? 'saved-views' : 'toggle-map']();
    return;
  }
  if (command === 'center' && selection) {
    event.preventDefault();
    if (!event.repeat) centerCard(findCard(selection));
    return;
  }
  if (editing) return;
  const card = findCard(event.target.closest('[data-card]')?.dataset.card || selection);
  if (card?.type === 'carousel' && !groupSelection.size &&
      !event.target.closest('[data-handle],[data-action^="move-slide"]') && ['previous', 'next'].includes(command)) {
    event.preventDefault();
    showSlide(card, card.current + (command === 'previous' ? -1 : 1));
    return;
  }
  if (command === 'all' && activeBoard()?.cards.length) {
    event.preventDefault();
    const ids = Array.from(stage.querySelectorAll('.card:not([inert])'), el => el.dataset.card);
    if (!ids.length) return;
    if (ids.length > 1) select(null, new Set(ids));
    else select(ids[0]);
    return;
  }
  if (command === 'remove' && groupSelection.size) {
    event.preventDefault();
    if (!event.repeat) deleteGroup();
    return;
  }
  if (command === 'duplicate' && (groupSelection.size || selection)) {
    event.preventDefault();
    if (groupSelection.size) duplicateGroup();
    else actions['duplicate-card'](null, findCard(selection));
    return;
  }
  const wire = event.target.closest('.connection');
  if (wire && (key === 'enter' || key === ' ')) {
    event.preventDefault();
    selectConnection(wire);
    return;
  }
  if (command === 'remove' && (wire || selectedConnection)) {
    event.preventDefault();
    if (wire) selectConnection(wire);
    deleteConnection();
    return;
  }
  const handle = event.target.closest('[data-handle]');
  if (card && handle?.dataset.handle === 'connect' && (key === 'enter' || key === ' ')) {
    event.preventDefault();
    connectionMenu(card);
    return;
  }
  if (card && handle?.dataset.handle === 'resize' && key.startsWith('arrow')) {
    event.preventDefault();
    const el = cardElement(card.id);
    const dx = key === 'arrowright' ? 12 : key === 'arrowleft' ? -12 : 0;
    const dy = key === 'arrowdown' ? 12 : key === 'arrowup' ? -12 : 0;
    fitMode = null;
    change(() => Object.assign(card, cardSize(card.type, el.offsetWidth + dx, el.offsetHeight + dy)));
    cardElement(card.id)?.querySelector('[data-handle="resize"]').focus({ preventScroll: true });
    return;
  }
  if (key === 'enter' && connectingFrom && card?.id && connectingFrom !== card.id) {
    event.preventDefault();
    addConnection(connectingFrom, card.id);
    return;
  }
  if (command === 'pan' && !(key === ' ' && event.target.closest('button')) && activeBoard()) {
    event.preventDefault();
    spaceDown = event.code || event.key;
    viewport.classList.add('pan-ready');
  }
  if (['undo','redo','redoAlt'].includes(command)) {
    event.preventDefault();
    if (command !== 'undo') traverse(future, past);
    else traverse(past, future);
  }
  if (command === 'remove' && card) { event.preventDefault(); deleteCard(card); }
  if (key === 'enter' && card && event.target.matches('[data-card]')) {
    event.preventDefault();
    if (card.type === 'spritesheet' && card.src) void spriteEditor(card);
    else if (canEnlarge(card)) viewMedia(card);
    else if (['board', 'link'].includes(card.type)) actions['open-card'](null, card);
    else openInlineEditor(card);
  }
  if (key === 'escape') {
    if (!interaction && !selection && !groupSelection.size && !selectedConnection && document.querySelector('.window.focus-mode')) actions.focus();
    if (interaction) endInteraction({ pointerId: interaction.id, type: 'pointercancel' });
    select(null);
  }
});

function releaseSpace() {
  spaceDown = false;
  viewport.classList.remove('pan-ready');
}

document.addEventListener('keyup', (event) => {
  if (['Shift','Control'].includes(event.key)) inspector.classList.remove('extend-selection');
  if (spaceDown === (event.code || event.key)) releaseSpace();
}, true);
window.addEventListener('blur', () => {
  inspector.classList.remove('extend-selection');
  releaseSpace();
  if (interaction) endInteraction({ pointerId: interaction.id, type: 'pointercancel' });
});
window.addEventListener('resize', () => closeMenu());
const mcp = setupMcp(api, activeBoard, showDialog, measurePlan, (board, plan) => {
  if (!storageReadable || interaction || commitTaskDrafts()) throw Error('El tablero cambió. Solicitá otra propuesta.');
  change(() => {
    board.cards = plan.cards;
    board.frames = plan.frames;
    board.connections = plan.connections;
    groupSelection.clear();
    selection = selectedConnection = connectingFrom = null;
  });
  if (plan.added.length || plan.groups.length || plan.edits.some(({before,after}) => before.x !== after.x || before.y !== after.y)) fit('all');
  toast('Propuesta aplicada. Deshacé con ' + shortcutName('undo') + '.');
},toast);
const boardChat = setupBoardChat(api, activeBoard, () => selection ? [selection] : [...groupSelection], chatLayout);
let resizeFrame;
new ResizeObserver(() => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => {
    if (!activeBoard()) return;
    if (fitMode) fit(fitMode);
    else layoutWorld();
  });
}).observe(viewport);

try {
  document.documentElement.toggleAttribute('data-reduce-motion', localStorage.getItem(motionKey) === 'true');
  floatingTools = localStorage.getItem('trama-floating-tools') !== 'false';
  placementButton();
  $('toggle-snap').setAttribute('aria-pressed', String(localStorage.getItem('trama.snap') === 'true'));
  if (localStorage.getItem('trama.minimap') === 'true') showMap(true);
  const storedTheme = localStorage.getItem(themeKey);
  if (storedTheme === 'dark' || storedTheme === 'light') themePreference = storedTheme;
  showWorkspace(localStorage.getItem(workspaceKey) !== 'true');
  const storedScale = Number(localStorage.getItem(scaleKey));
  if (uiScales.includes(storedScale)) uiScale = storedScale;
} catch (error) {
  console.error(error);
}
refreshShortcutLabels();
applyUiScale();
systemDark.addEventListener('change', () => { if (!themePreference) applyTheme(); });

async function loadWorkspace() {
  let stored;
  try {
    stored = await api.load();
    if (stored !== null) {
      state = stateFromJSON(stored, { local: true });
      snapshot = rows(state);
      writer.init(snapshot);
      return;
    }
  } catch (error) {
    console.error(error);
  }
  try {
    const previous = await api.load(true);
    if (previous === null && stored === null && !api.updates.updated) {
      void save();
      return;
    }
    if (previous !== null) {
      state = stateFromJSON(previous, { local: true });
      storageReadable = false;
      showSaveStatus('error', 'Copia sin restaurar');
      formDialog('Recuperar tableros', '<p>El archivo principal falta o está dañado. Se abrió la copia local anterior. Podés restaurarla para volver a guardar cambios. Si existe el archivo original, se conservará por separado.</p><p>Si cancelás, podés exportar la copia sin modificar los archivos locales.</p>', () => {
        storageReadable = true;
        void save(true);
      }, 'Restaurar copia');
      return;
    }
  } catch (error) {
    console.error(error);
  }
  storageReadable = false;
  showSaveStatus('error', 'Datos locales inaccesibles');
  showDialog('No se pudo abrir el espacio', '<p>Se conserva el archivo original. Los cambios en esta sesión no se guardarán. Podés importar un respaldo y exportar los cambios a otro archivo.</p>');
}

async function flushWorkspace() {
  commitTaskDrafts();
  snapshot = rows(state, snapshot);
  await writer.save(snapshot, false);
}

const openUpdates = setupUpdates(api.updates, showDialog, async () => {
  if (!storageReadable) throw new Error('Recuperá el espacio local antes de actualizar.');
  if (aiJobs.size) throw new Error('Esperá a que termine la generación de imágenes antes de reiniciar.');
  if (pendingTransfers || linkJobs.size) throw new Error('Hay archivos o vistas previas en proceso. Esperá a que terminen y volvé a intentar.');
  try { await flushWorkspace(); }
  catch {
    showSaveStatus('error', 'Reintentar guardado');
    throw new Error('No se pudieron guardar los cambios. Revisá el espacio en disco y volvé a intentar.');
  }
}, toast);

await loadWorkspace();
// A failed first load lets the waiting helper restore the previous executable before editing.
if (api.updates.updated && !storageReadable) await api.updates.startFailed();
api.onClosing(async () => {
  mcp.stop();
  if (storageReadable) await flushWorkspace();
});
render(true);
if (api.updates.updated && storageReadable) {
  await api.updates.ready();
  toast('Trama se actualizó a la versión ' + api.updates.version + '.');
}
void document.fonts.ready.then(layoutWorld);

// Recalculate relative dates after midnight or when the computer wakes up.
let today = localDay();
function refreshDay() {
  const next = localDay();
  if (today === next) return;
  today = next;
  for (const element of stage.querySelectorAll('.calendar-info')) {
    element.innerHTML = calendarInfo(findCard(element.closest('[data-card]').dataset.card));
  }
  layoutWorld();
}
setInterval(refreshDay, 60000);
window.addEventListener('focus', refreshDay);
