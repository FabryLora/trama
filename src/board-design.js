import { cardLabels, color, normalizeDesign, paintKeys, textSizes, uid } from './model.js';
import { titleFonts } from './note-text.js';
import { colorContrast, escapeHTML as html } from './views.js';
import { colorGroups } from './color-palette.js';
import { icon } from './icons.js';

const labels = { topLine: 'Línea superior', background: 'Fondo' };
const example = [['Importante', '#DB424E'], ['Algo importante', '#E8BA37'], ['Nada importante', '#888B94']];

function option(value, title, current) {
  return `<option value="${html(value)}" ${value === current ? 'selected' : ''}>${html(title)}</option>`;
}

export function fontOptions(current) {
  return option('', 'Predeterminada', current) + Object.keys(titleFonts).map(name => option(name, name, current)).join('');
}

function levelOptions(levels, current) {
  return levels.map((level, i) => option(level.id, (i + 1) + ' · ' + level.name, current)).join('');
}

export function levelControls(board, card) {
  const levels = board.design?.levels ?? [];
  if (!levels.length) return `<button class="level-start" data-action="board-design">${icon('palette')} Definir jerarquía de color</button>`;
  return `<div class="level-tools">
    <button class="level-heading" data-action="board-design" title="Configurar colores y valores iniciales">${icon('palette')} Jerarquía de color ${icon('edit')}</button>
    ${paintKeys.map(field => {
      const id = card?.[field + 'Level'];
      const index = levels.findIndex(l => l.id === id);
      const name = id === null ? 'Varios' : index < 0 ? (card ? 'Sin nivel' : 'Sin cambios') : (index + 1) + ' · ' + levels[index].name;
      return `<label>${labels[field]}<button class="level-choice" data-action="level-menu" data-level="${field}" aria-haspopup="menu">
        <i style="background:${color(card?.[field]) || 'transparent'}"></i><span>${html(name)}</span>${icon('chevron-down')}
      </button></label>`;
    }).join('')}
  </div>`;
}

export function levelMenu(board, field, card) {
  const levels = board.design.levels;
  return [...levels, null].map((level, i) => {
    const selected = Boolean(card && card[field+'Level'] !== null && (card[field+'Level'] || '') === (level?.id || ''));
    return `<button role="menuitemradio" aria-checked="${selected}" class="menu-item level-item"
      data-action="apply-level" data-level="${field}" data-index="${i}">
      <i style="background:${level?.color || 'transparent'}"></i>
      <span>${level ? html((i+1) + ' · ' + level.name) : 'Quitar nivel'}</span>
      ${selected ? icon('check') : ''}
    </button>`;
  }).join('');
}

function presets(level, index) {
  return `<div class="level-presets" id="level-presets-${index}" hidden>
    ${colorGroups.map(([title,colors]) => `<span>${title}</span><div class="swatch-grid">
      ${colors.map(([name,hex]) => `<button class="preset-swatch" type="button" data-hex="${hex}"
        aria-label="${name} ${hex}" title="${name} ${hex}" aria-pressed="${level.color.toUpperCase()===hex}"
        style="--preset:${hex}"></button>`).join('')}
    </div>`).join('')}
    <label>Personalizado <input type="color" value="${level.color}" data-prop="color" aria-label="Color personalizado del nivel ${index+1}"><output>${level.color.toUpperCase()}</output></label>
  </div>`;
}

function levelRow(level, index, count) {
  const button = (op, title, glyph, disabled) => `<button type="button" class="icon-button" title="${title}" aria-label="${title}" data-op="${op}" ${disabled ? 'disabled' : ''}>${glyph}</button>`;
  return `<div class="level-row" data-index="${index}">
    <b>${index + 1}</b>
    <button type="button" class="level-swatch" data-op="colors" aria-label="Color del nivel ${index + 1}"
      aria-expanded="false" aria-controls="level-presets-${index}" title="Elegir color" style="--level:${level.color}"></button>
    <input aria-label="Nombre del nivel ${index + 1}" placeholder="Nombre del nivel" maxlength="48" required value="${html(level.name)}" data-prop="name">
    ${button('up', 'Subir prioridad', '↑', index === 0)}
    ${button('down', 'Bajar prioridad', '↓', index === count - 1)}
    ${button('remove', 'Eliminar nivel', icon('trash'))}
    ${presets(level,index)}
  </div>`;
}

function paintControl(levels, values, key) {
  const current = values[key + 'Level'] || (values[key] ? 'custom' : '');
  return `<label>${labels[key]}<span class="paint-control">
    <select data-choice="${key}">
      ${option('', 'Predeterminado', current)}
      ${option('custom', 'Color propio', current)}
      ${levelOptions(levels, current)}
    </select>
    <input type="color" data-custom="${key}" aria-label="Color de ${labels[key]}" value="${values[key] || '#686868'}" ${current === 'custom' ? '' : 'hidden'}>
  </span></label>`;
}

export function editDesign(board, formDialog, save) {
  const draft = normalizeDesign(board.design);
  const { levels, defaults } = draft;
  let type = 'note';
  formDialog('Estilo del tablero', `<div class="board-design">
    <h3>Jerarquía de color</h3>
    <p>Ordená los niveles de mayor a menor prioridad. Los cambios de color se reflejan en las tarjetas vinculadas.</p>
    <div class="level-rows"></div>
    <div class="level-commands">
      <button type="button" class="button button-subtle" data-op="add">${icon('plus')} Agregar nivel</button>
      <button type="button" class="button button-subtle" data-op="example">Usar ejemplo</button>
    </div>
    <label class="design-check"><input type="checkbox" name="labels" ${draft.labels ? 'checked' : ''}> Mostrar nombre y posición en las tarjetas</label>
    <h3>Tarjetas nuevas</h3>
    <p>Elegí un tipo de tarjeta para personalizarlo. Podés configurar varios antes de guardar.</p>
    <label>Tipo de tarjeta<select name="cardType">${Object.entries(cardLabels).map(([id, title]) => option(id, title, type)).join('')}</select></label>
    <div class="default-fields"></div>
    <div class="design-example"><div></div></div>
  </div>`, () => {
    if (levels.some(level => !level.name.trim())) throw Error('Poné un nombre a cada nivel.');
    const names = levels.map(level => level.name.trim().toLocaleLowerCase('es'));
    if (new Set(names).size !== levels.length) throw Error('Elegí un nombre diferente para cada nivel.');
    save(draft);
  });
  const root = document.querySelector('dialog[open] .board-design');
  const fields = root.querySelector('.default-fields');

  function preview() {
    const style = defaults[type] ?? {};
    const sample = root.querySelector('.design-example div');
    sample.textContent = cardLabels[type] + ' · Texto de ejemplo';
    const chosen = key => levels.find(level => level.id === style[key + 'Level'])?.color || style[key];
    const background = chosen('background');
    sample.style.background = background || '';
    sample.style.borderTopColor = chosen('topLine') || 'transparent';
    sample.style.fontFamily = titleFonts[style.font] || '';
    sample.style.fontSize = (style.textSize || 14) + 'px';
    sample.style.color = !background ? '' : colorContrast(background) === 'light' ? '#202124' : '#FFFFFF';
  }

  function renderFields() {
    const current = defaults[type] ?? {};
    fields.innerHTML = paintKeys.map(key => paintControl(levels, current, key)).join('') +
      `<label>Fuente<select data-style="font">${fontOptions(current.font)}</select></label>
       <label>Tamaño<select data-style="textSize">${option('', 'Predeterminado', current.textSize)}
         ${textSizes.map(px => option(String(px), px + ' px', String(current.textSize))).join('')}</select></label>`;
    preview();
  }

  function renderLevels() {
    root.querySelector('.level-rows').innerHTML = levels.map((level, index) => levelRow(level, index, levels.length)).join('');
    root.querySelector('[data-op="example"]').hidden = levels.length > 0;
    root.querySelector('[data-op="add"]').disabled = levels.length >= 24;
    renderFields();
  }

  function chooseLevelColor(row, value) {
    const hex = value.toUpperCase();
    levels[row.dataset.index].color = hex;
    row.querySelector('.level-swatch').style.setProperty('--level',hex);
    row.querySelector('output').textContent = hex;
    row.querySelector('[data-prop=color]').value = hex;
    for (const swatch of row.querySelectorAll('[data-hex]')) swatch.setAttribute('aria-pressed', String(swatch.dataset.hex === hex));
    renderFields();
  }

  root.onclick = event => {
    const row = event.target.closest('.level-row');
    if (event.target.dataset.hex) {
      chooseLevelColor(row, event.target.dataset.hex);
      return;
    }
    const op = event.target.closest('[data-op]')?.dataset.op;
    if (!op) return;
    const index = Number(event.target.closest('[data-index]')?.dataset.index);
    if (op === 'colors') {
      const panel = row.querySelector('.level-presets');
      const opening = panel.hidden;
      for (const el of root.querySelectorAll('.level-presets')) {
        el.hidden = !opening || el !== panel;
        el.closest('.level-row').querySelector('.level-swatch').setAttribute('aria-expanded', String(!el.hidden));
      }
      return;
    }
    if (op === 'example') {
      for (const [name, hex] of example) levels.push({ id: uid(), name, color: hex });
    } else if (op === 'add') {
      levels.push({ id: uid(), name: '', color: '#5794DB' });
    } else if (op === 'remove') {
      const [removed] = levels.splice(index, 1);
      for (const style of Object.values(defaults)) for (const key of paintKeys) {
        if (style[key + 'Level'] === removed.id) {
          delete style[key + 'Level'];
          delete style[key];
        }
      }
    } else {
      const target = index + (op === 'up' ? -1 : 1);
      [levels[index], levels[target]] = [levels[target], levels[index]];
    }
    renderLevels();
    if (op === 'add') root.querySelector('.level-row:last-child [data-prop="name"]').focus();
  };

  root.oninput = ({ target }) => {
    const { prop, choice, custom, style } = target.dataset;
    if (prop === 'color') return chooseLevelColor(target.closest('.level-row'),target.value);
    if (prop) {
      levels[target.closest('[data-index]').dataset.index][prop] = target.value;
      renderFields();
      return;
    }
    if (target.name === 'cardType') {
      type = target.value;
      renderFields();
      return;
    }
    if (target.name === 'labels') {
      draft.labels = target.checked;
      return;
    }
    const values = defaults[type] ??= {};
    if (style) values[style] = style === 'font' ? target.value : Number(target.value);
    if (custom) values[custom] = target.value;
    if (choice) {
      const picker = fields.querySelector('[data-custom="' + choice + '"]');
      picker.hidden = target.value !== 'custom';
      delete values[choice];
      delete values[choice + 'Level'];
      if (!picker.hidden) values[choice] = picker.value;
      else if (target.value) values[choice + 'Level'] = target.value;
    }
    preview();
  };
  renderLevels();
}
