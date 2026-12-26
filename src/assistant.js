import { boardFromPlan } from './board-plan.js';
import { cardLabels, uid } from './model.js';
import { escapeHTML as html } from './views.js';
import { icon } from './icons.js';

const examples = [
  ['Viaje a Japón', 'Armá un viaje de 10 días a Japón con itinerario por ciudad, presupuesto estimado en yenes y tareas antes de salir.'],
  ['Videojuego', 'Organizá un prototipo de plataformas 2D con mecánicas, sprites, una paleta de colores y tareas para la primera demo.'],
  ['Proyecto personal', 'Prepará un plan de cuatro semanas para crear mi portfolio, con objetivos, entregables y tareas por etapa.'],
];

function previewCard(card) {
  const glyph = card.type === 'deadline' ? 'calendar' : card.type;
  let content;
  switch (card.type) {
    case 'tasks':
      content = '<ul>' + card.tasks.map(task => `<li>${html(task.text)}</li>`).join('') + '</ul>';
      break;
    case 'sheet':
      content = card.fields.map(field => `<p><b>${html(field.name)}</b> · ${html(field.value)}</p>`).join('');
      break;
    case 'palette':
      content = `<div class="plan-colors">${card.colors.map(hex => `<i style="background:${hex}" title="${hex}"></i>`).join('')}</div>`;
      break;
    case 'link': content = `<p>${html(card.url)}</p>`; break;
    default: content = `<p>${html([card.date, card.body].filter(Boolean).join('\n'))}</p>`;
  }
  return `<article><small>${icon(glyph)}${cardLabels[card.type]}</small><strong>${html(card.title)}</strong>${content}</article>`;
}

function previewBoard(board) {
  const cards = new Map(board.cards.map(card => [card.id, card]));
  return `<header><h3>${html(board.title)}</h3><span>${board.cards.length} tarjetas</span></header>
    <p>${html(board.description)}</p>
    <div class="plan-columns">${board.frames.map(frame => `
      <section style="--section-color:${cards.get(frame.members[0]).topLine}">
        <h4>${html(frame.name)}</h4>
        ${frame.members.map(id => previewCard(cards.get(id))).join('')}
      </section>`).join('')}</div>`;
}

export function openAssistant(api, showDialog, createBoard) {
  showDialog('Asistente local', `<div class="planner">
    <div class="plan-engine">${icon('spark')}<span>Ollama · En esta PC</span>
      <select aria-label="Modelo local" disabled><option>Buscando modelos…</option></select>
      <button class="icon-button" data-refresh title="Volver a buscar modelos" aria-label="Volver a buscar modelos">${icon('rotate')}</button>
    </div>
    <div class="plan-preview" tabindex="0" aria-label="Vista previa del tablero" hidden></div>
    <label><span data-label>¿Qué tablero querés armar?</span>
      <textarea rows="3" maxlength="3000" placeholder="Por ejemplo, un viaje a Japón de 10 días con presupuesto e itinerario…"></textarea>
    </label>
    <div class="plan-examples">${examples.map(([name], index) =>
      `<button class="button button-subtle" data-example="${index}">${name}</button>`).join('')}</div>
    <div class="plan-status" role="status" aria-live="polite"></div>
    <div class="plan-actions">
      <button class="button button-subtle" data-reset hidden>Empezar de nuevo</button>
      <button class="button button-subtle" data-stop hidden>Detener</button>
      <button class="button button-primary" data-generate disabled>Generar propuesta</button>
      <button class="button button-primary" data-create hidden>Crear tablero</button>
    </div>
  </div>`);
  const dialog = document.querySelector('dialog[open]#dialog');
  const root = dialog.querySelector('.planner');
  const get = selector => root.querySelector(selector);
  const input = get('textarea');
  const models = get('select');
  const status = get('.plan-status');
  const preview = get('.plan-preview');
  const generate = get('[data-generate]');
  const create = get('[data-create]');
  const refresh = get('[data-refresh]');
  const stop = get('[data-stop]');
  let board, draft, job;
  let sources = '';
  let loading = false;
  const active = () => dialog.open && root.isConnected;

  function update() {
    const busy = Boolean(job);
    root.classList.toggle('generating', busy);
    preview.hidden = !board;
    get('.plan-examples').hidden = Boolean(board);
    get('[data-label]').textContent = board ? '¿Qué querés ajustar?' : '¿Qué tablero querés armar?';
    get('[data-reset]').hidden = !board || busy;
    input.disabled = busy;
    models.disabled = loading || busy || !models.value;
    refresh.disabled = loading || busy;
    stop.hidden = !busy;
    create.hidden = !board || busy;
    generate.hidden = busy;
    generate.disabled = models.disabled || !input.value.trim();
    generate.textContent = board ? 'Ajustar propuesta' : 'Generar propuesta';
    generate.classList.toggle('button-primary', !board);
    generate.classList.toggle('button-subtle', Boolean(board));
  }

  function message(value, error = false) {
    status.classList.toggle('failed', error);
    status.textContent = value;
  }

  async function listModels() {
    loading = true;
    update();
    message('Buscando modelos instalados…');
    try {
      const names = await api.localModels();
      if (!active()) return;
      models.replaceChildren(...names.map(name => new Option(name, name)));
      if (!names.length) {
        message('Instalá un modelo de texto en Ollama y volvé a buscar modelos.', true);
        return;
      }
      let preferred;
      try { preferred = localStorage.getItem('trama.planner.model'); } catch {}
      const initial = names.find(name => name.startsWith('gemma4:')) || names[0];
      models.value = names.includes(preferred) ? preferred : initial;
      message('Se usa solo tu pedido y la propuesta actual. Ctrl + Enter para generar.');
    } catch (error) {
      models.replaceChildren();
      message(error.message, true);
    } finally {
      loading = false;
      if (!models.value) models.replaceChildren(new Option('Sin modelos locales', ''));
      update();
    }
  }

  function cancel() {
    if (!job) return;
    const id = job;
    job = null;
    void api.cancelPlan(id).catch(console.error);
    message('Generación detenida.');
    update();
  }

  async function request() {
    if (generate.disabled || job || !active()) return;
    const id = uid();
    job = id;
    const prompt = input.value.trim();
    const model = models.value;
    update();
    message('Preparando tarjetas con ' + model + '… La primera carga puede tardar.');
    try {
      const plan = await api.planBoard({ id, model, prompt, draft });
      if (!active() || id !== job) return;
      const urls = [sources, ...(prompt.match(/https:\/\/[^\s<>"']+/gi) ?? [])].join(' ');
      const next = boardFromPlan(plan, urls);
      preview.innerHTML = previewBoard(next);
      preview.scrollTop = 0;
      sources = urls;
      board = next;
      draft = JSON.stringify(plan);
      input.value = '';
      input.placeholder = 'Por ejemplo, agregá una sección de transporte…';
      message('Revisá fechas, importes y sumas antes de crear el tablero. El modelo trabaja sin consultar la web.');
      try { localStorage.setItem('trama.planner.model', model); } catch {}
    } catch (error) {
      if (id === job) message(error.message, true);
    } finally {
      if (job === id) {
        job = null;
        update();
        if (active()) input.focus({ preventScroll: true });
      }
    }
  }

  for (const button of root.querySelectorAll('[data-example]')) {
    button.onclick = () => {
      input.value = examples[button.dataset.example][1];
      input.focus();
      update();
    };
  }
  input.oninput = update;
  input.onkeydown = event => {
    if (event.key === 'Enter' && event.ctrlKey && !event.isComposing) {
      event.preventDefault();
      void request();
    }
  };
  get('[data-reset]').onclick = () => {
    board = draft = undefined;
    sources = '';
    input.value = '';
    preview.replaceChildren();
    input.placeholder = 'Describí el tablero…';
    message('Escribí un nuevo pedido o elegí un ejemplo.');
    update();
    input.focus();
  };
  create.onclick = () => {
    if (!board || job || !active()) return;
    try {
      createBoard(board);
      dialog.close();
    } catch (error) { message(error.message, true); }
  };
  generate.onclick = request;
  refresh.onclick = listModels;
  stop.onclick = cancel;
  dialog.addEventListener('close', () => {
    cancel();
    root.remove();
  }, { once: true });
  void listModels();
}
