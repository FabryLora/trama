const commands = {
  minimap: ['Mostrar u ocultar minimapa', 'm'],
  views: ['Vistas guardadas', 'ctrl+shift+m'],
  search: ['Buscar', 'ctrl+k'],
  referenceBack: ['Volver de una referencia', 'alt+arrowleft'],
  focus: ['Modo foco', 'f8'],
  center: ['Centrar tarjeta al 100 %', 'f'],
  undo: ['Deshacer', 'ctrl+z'],
  redo: ['Rehacer', 'ctrl+shift+z'],
  redoAlt: ['Rehacer (alternativo)', 'ctrl+y'],
  all: ['Seleccionar todo', 'ctrl+a'],
  duplicate: ['Duplicar selección', 'ctrl+d'],
  remove: ['Eliminar selección', 'delete'],
  pan: ['Mover lienzo al arrastrar', 'space'],
  previous: ['Imagen anterior', 'arrowleft'],
  next: ['Imagen siguiente', 'arrowright'],
  up: ['Subir tarea', 'alt+arrowup'],
  down: ['Bajar tarea', 'alt+arrowdown'],
};
const labels = { ctrl: 'Ctrl', alt: 'Alt', shift: 'Mayús', space: 'Espacio', delete: 'Supr',
  arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓', backspace: 'Retroceso' };
const defaults = Object.fromEntries(Object.entries(commands).map(([id, [, key]]) => [id, key]));
const key = 'trama.shortcuts';
let keys = { ...defaults };
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (saved) for (const id of Object.keys(keys)) {
    if (typeof saved[id] === 'string' && saved[id]) keys[id] = saved[id];
  }
} catch { /* Use defaults if preferences are unavailable. */ }

function combination(event) {
  const main = event.key === ' ' ? 'space' : event.key.toLowerCase();
  return [event.ctrlKey || event.metaKey ? 'ctrl' : '', event.altKey ? 'alt' : '',
    event.shiftKey ? 'shift' : '', main].filter(Boolean).join('+');
}

export function shortcut(event) {
  if (event.isComposing) return;
  const value = combination(event);
  return Object.keys(keys).find(id => keys[id] === value);
}

export function shortcutName(id) {
  return keys[id].split('+').map(part => labels[part] || part.toUpperCase()).join(' + ');
}

export function editShortcuts(showDialog, refresh) {
  showDialog('Personalizar atajos', `
    <p class="keys-tip">Elegí un atajo y presioná la nueva combinación. Esc cancela la captura.</p>
    <div class="key-settings"></div>
    <div class="keys-status" role="status"></div>
    <div class="dialog-actions"><button type="button" class="button button-subtle" id="reset-keys">Restaurar originales</button>
    <button type="button" class="button button-primary" data-action="close-dialog">Listo</button></div>`);
  const list = document.querySelector('.key-settings');
  const status = document.querySelector('.keys-status');
  function display() {
    for (const button of list.querySelectorAll('button')) {
      button.textContent = shortcutName(button.dataset.command);
      button.setAttribute('aria-pressed', 'false');
    }
  }
  function save() {
    display();
    refresh();
    status.textContent = 'Atajos guardados';
    try { localStorage.setItem(key, JSON.stringify(keys)); }
    catch { status.textContent = 'Los cambios solo se aplican en esta sesión.'; }
  }
  for (const [id, [label]] of Object.entries(commands)) {
    const row = document.createElement('div');
    row.textContent = label;
    const button = document.createElement('button');
    button.dataset.command = id;
    button.setAttribute('aria-label', label);
    button.onclick = () => {
      display();
      status.textContent = '';
      button.setAttribute('aria-pressed', 'true');
      button.textContent = 'Pulsá las teclas…';
    };
    button.onblur = display;
    button.onkeydown = event => {
      if (button.getAttribute('aria-pressed') !== 'true' || event.key === 'Tab') return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') return display();
      if (['Control', 'Meta', 'Alt', 'Shift'].includes(event.key)) return;
      const value = combination(event);
      const other = shortcut(event);
      if (other && other !== id) {
        status.textContent = 'Ya se usa para «' + commands[other][0] + '». Elegí otra combinación.';
        return;
      }
      if (!/^(?:ctrl\+)?(?:alt\+)?(?:shift\+)?(?:[a-z0-9ñ]|f[1-9]|f1[0-2]|arrow(up|down|left|right)|space|delete|backspace)$/.test(value)
          || value === 'alt+f4' || event.getModifierState('AltGraph')) {
        status.textContent = 'Probá con otra tecla, por ejemplo Ctrl + una letra.';
        return;
      }
      if (['up', 'down'].includes(id) && !event.ctrlKey && !event.altKey && !/^f\d+$/.test(value)) {
        status.textContent = 'Para mover tareas usá Ctrl, Alt o una tecla de función.';
        return;
      }
      keys[id] = value;
      save();
    };
    row.append(button);
    list.append(row);
  }
  display();
  document.getElementById('reset-keys').onclick = () => { keys = { ...defaults }; save(); };
}
