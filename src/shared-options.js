import { cardSize, validDate } from './model.js';
import { fontOptions } from './board-design.js';
import { hexTextColor, titleFonts } from './note-text.js';
import { escapeHTML as html } from './views.js';

// null is reserved for fields whose values differ. Missing fields use the default.
export function commonValue(cards, read) {
  const first = read(cards[0]);
  return cards.every(card => read(card) === first) ? first : null;
}

export function commonStyle(cards) {
  const fields = ['font', 'textSize', 'background', 'backgroundLevel', 'topLine', 'topLineLevel'];
  return Object.fromEntries(fields.map(key => [key, commonValue(cards, card => card[key])]));
}

export function mixedOption(value) {
  return value === null ? '<option value="mixed" selected disabled>Varios</option>' : '';
}

function field(label, key, value, options) {
  return `<label class="card-type-size">${label}<select data-shared="${key}">
    ${mixedOption(value)}${options}</select></label>`;
}

function choices(label, key, value, options) {
  return field(label,key,value,Object.entries(options).map(([k,v]) =>
    `<option value="${k}" ${String(value) === k ? 'selected' : ''}>${v}</option>`).join(''));
}

function numberField(label, key, value, min, max) {
  return `<label>${label}<input data-shared="${key}" type="number" value="${value ?? ''}"
    min="${min}" max="${max}" placeholder="${value === null ? 'Varios' : 'Auto'}" required></label>`;
}

function sharedNoteColors(cards) {
  const paints = [];
  const temp = document.createElement('template');
  for (const card of cards) {
    for (const field of ['title','body']) {
      if (!card[field]) continue;
      const markup = card[field + 'Html'];
      if (!markup || !/color/i.test(markup)) {
        paints.push({});
        continue;
      }
      temp.innerHTML = markup;
      const walker = document.createTreeWalker(temp.content, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const text = walker.currentNode;
        if (!text.data.trim()) continue;
        const paint = {};
        for (let parent = text.parentElement; parent; parent = parent.parentElement) {
          paint.text ||= hexTextColor(parent.style.color || parent.getAttribute('color') || '') || undefined;
          paint.highlight ||= hexTextColor(parent.style.backgroundColor) || undefined;
        }
        paints.push(paint);
      }
    }
  }
  return {text:commonValue(paints,p => p?.text),highlight:commonValue(paints,p => p?.highlight)};
}

export function sharedOptions(cards, colorField) {
  const type = commonValue(cards, card => card.type);
  const value = key => commonValue(cards, card => card[key]);
  const width = Math.max(...cards.map(c => cardSize(c.type,0,0).width));
  const height = Math.max(...cards.map(c => cardSize(c.type,0,0).frameHeight));
  let special = '';
  switch (type) {
    case 'note': {
      const font = value('titleFont');
      const paints = sharedNoteColors(cards);
      special = field('Fuente del título','titleFont',font,fontOptions(font)) +
        `<div class="inspector-colors shared-note-colors">${colorField('allText','Texto',paints.text,'#28251F','Quitar color del texto')}${colorField('allHighlight','Resaltado',paints.highlight,'#F7E7A3','Quitar resaltado')}</div>`;
      break;
    }
    case 'tasks':
      special = choices('Tareas completadas','hideDone',commonValue(cards,c => Boolean(c.hideDone)),{false:'Mostrar',true:'Ocultar'});
      break;
    case 'heading':
      special = colorField('heading','Indicador',value('color'),'#B45C44');
      break;
    case 'deadline':
      special = `<label class="card-type-size">Fecha de entrega<input type="date" min="1000-01-01" max="9999-12-31" data-shared="date" value="${value('date') || ''}"></label>` +
        choices('Estado','done',value('done'),{false:'Pendiente',true:'Completada'});
      break;
    case 'code':
      special = `<label class="card-type-size">Lenguaje<input maxlength="32" data-shared="language"
        value="${html(value('language') || '')}" placeholder="${value('language') === null ? 'Varios' : 'Texto plano'}"></label>`;
      break;
    case 'spritesheet': {
      const read = key => commonValue(cards,c => c.slice[key]);
      special = choices('Reproducción','playback',read('playback'),{loop:'Bucle',bounce:'Ida y vuelta',once:'Una vez'}) +
        `<div class="card-type-size">${numberField('FPS','fps',read('fps'),1,60)}</div>`;
      break;
    }
  }
  return `<section class="shared-options">${special}
    <div class="shared-size">${numberField('Ancho','width',value('width'),width,1200)}
      ${numberField('Alto mín.','frameHeight',value('frameHeight'),height,1200)}</div>
  </section>`;
}

// Only the requested property is changed. In particular a width change must
// not introduce a fixed height on a card that was sized to its content.
export function changeShared(cards, key, value) {
  const type = commonValue(cards,c => c.type);
  const n = Number(value);
  for (const card of cards) {
    if (key === 'width' || key === 'frameHeight') {
      if (Number.isFinite(n) && n > 0) card[key] = cardSize(card.type,n,n)[key];
    } else if (key === 'titleFont' && type === 'note') {
      if (Object.hasOwn(titleFonts,value)) card.titleFont = value;
      else if (!value) delete card.titleFont;
    } else if (key === 'hideDone' && type === 'tasks') {
      if (value === 'true') card.hideDone = true;
      else if (value === 'false') delete card.hideDone;
    } else if (key === 'done' && type === 'deadline') card.done = value === 'true';
    else if (key === 'date' && type === 'deadline') card.date = validDate(value);
    else if (key === 'language' && type === 'code') card.language = value.slice(0,32);
    else if (key === 'fps' && type === 'spritesheet' && Number.isInteger(n) && n >= 1 && n <= 60) card.slice = {...card.slice, fps:n};
    else if (key === 'playback' && type === 'spritesheet' && ['loop','once','bounce'].includes(value)) card.slice = {...card.slice, playback:value};
  }
}
