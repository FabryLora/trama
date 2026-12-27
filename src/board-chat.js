import { boardContext } from './board-edit.js';
import { uid } from './model.js';
import { icon } from './icons.js';
import { escapeHTML as html } from './views.js';

const starters = ['Resumí este tablero', '¿Qué queda pendiente?', '¿Qué podría mejorar?'];

export function chatContext(board, selected) {
  const scope = boardContext(board, selected);
  const data = JSON.parse(scope.context);
  const numbers = new Map();
  for (const entry of data.cards) {
    const { card } = scope.refs.get(entry.id);
    numbers.set(card.id, entry.id);
    for (const key of ['background','topLine']) {
      const level = board.design?.levels.find(l => l.id === card[key + 'Level']);
      if (level) entry[key] = { name:level.name, priority:board.design.levels.indexOf(level) + 1, color:level.color };
      else if (card[key]) entry[key] = card[key];
    }
  }
  data.selection = Boolean(selected.length);
  data.total = scope.total;
  data.partial = scope.partial || scope.count < scope.total;
  data.connections = [];
  for (const edge of board.connections) {
    const from = numbers.get(edge.from), to = numbers.get(edge.to);
    if (!from || !to) continue;
    if (data.connections.length === 40) { data.partial = true; break; }
    data.connections.push({from,to,label:edge.label?.slice(0,80)});
  }
  return { context: JSON.stringify(data), count:scope.count, total:scope.total, partial:data.partial };
}

export function setupBoardChat(api, activeBoard, selectedIds, layout) {
  const root = document.getElementById('board-chat');
  const toggle = document.getElementById('toggle-chat');
  root.innerHTML = `
    <header><span>${icon('chat')}</span><h2>Chat del tablero</h2>
      <button class="icon-button" data-clear aria-label="Borrar conversación" title="Borrar conversación">${icon('trash')}</button>
      <button class="icon-button" data-close aria-label="Cerrar chat" title="Cerrar chat">${icon('close')}</button>
    </header>
    <div class="chat-source"><strong></strong><span>Solo lectura</span></div>
    <div class="chat-log" role="log" aria-label="Conversación" tabindex="0"></div>
    <div class="chat-footer">
      <div class="chat-status" role="status"></div>
      <div class="chat-engine">
        <select aria-label="Modelo de chat"></select>
        <button class="icon-button" data-refresh-chat title="Buscar modelos en Ollama" aria-label="Buscar modelos en Ollama">${icon('rotate')}</button>
        <button class="chat-plan" data-action="ai-board" title="Abrir el asistente de edición">${icon('spark')} Crear o editar con IA</button>
      </div>
      <form><textarea rows="2" maxlength="3000" placeholder="Preguntá sobre el tablero…" aria-label="Pregunta" title="Enter para enviar · Mayús + Enter para otra línea"></textarea>
        <div class="chat-tools">
          <label><input type="checkbox"><span>Solo selección</span></label>
          <button type="button" data-stop-chat hidden>Detener</button>
          <button type="submit" aria-label="Enviar pregunta" title="Enviar (Enter)">${icon('arrow')}</button>
        </div>
      </form>
    </div>`;
  const get = selector => root.querySelector(selector);
  const input = get('textarea'), model = get('select'), log = get('.chat-log');
  const selection = get('input'), status = get('.chat-status');
  const sessions = new Map();
  let current, job, loading = false, modelError = '';
  const busy = () => job && job.session === current;

  function selectionChanged() {
    if (root.hidden || !current) return;
    const count = selectedIds().length;
    selection.disabled = !count && !selection.checked;
    selection.nextElementSibling.textContent = 'Solo selección (' + count + ')';
    get('[type=submit]').disabled = Boolean(job) || loading || !model.value || !input.value.trim() || (selection.checked && !count);
  }

  function controls() {
    if (!current) return;
    model.disabled = loading || Boolean(job) || !model.value;
    get('[data-refresh-chat]').disabled = loading || Boolean(job);
    get('[data-clear]').disabled = !current.turns.length && !current.error || Boolean(busy());
    get('[data-stop-chat]').hidden = !job;
    get('[type=submit]').hidden = Boolean(job);
    get('.chat-plan').disabled = Boolean(job);
    status.textContent = modelError || current.error || (job && !busy() ? 'Hay una consulta en curso en otro tablero.' : '');
    status.hidden = !status.textContent;
    selectionChanged();
  }

  function show() {
    const turns = current.turns;
    const pending = busy() ? `<p class="chat-question">${html(job.question)}</p><p class="chat-wait">Consultando a ${html(job.model)}…</p>` : '';
    log.innerHTML = turns.map(turn => `<article>
      <p class="chat-question">${html(turn.question)}</p>
      <small>${icon('spark')} ${html(turn.model)} · ${html(turn.scope)}</small>
      <p>${html(turn.answer)}</p>
    </article>`).join('') + pending;
    if (!log.childElementCount) {
      log.innerHTML = `<section class="chat-intro"><h3>¿Qué querés saber?</h3>
        <p>Consultá tus tarjetas sin cambiar el tablero. La conversación queda en esta PC hasta que cierres Trama.</p>
        ${starters.map((text,i) => `<button data-starter="${i}">${text} ${icon('arrow')}</button>`).join('')}
        <p>Se consultan hasta 80 tarjetas por mensaje. Se excluyen los archivos, las respuestas de formularios y los marcos bloqueados.</p></section>`;
    }
    controls();
    log.scrollTop = turns.length || pending ? log.scrollHeight : 0;
  }

  function sync() {
    const board = activeBoard();
    toggle.hidden = !board;
    if (!board) { current = undefined; if (!root.hidden) close(); return; }
    if (root.hidden) return;
    get('.chat-source strong').textContent = board.title;
    if (current?.id === board.id) { selectionChanged(); return; }
    if (!sessions.has(board.id)) sessions.set(board.id, {id:board.id, turns:[], draft:'', error:'', only:false});
    current = sessions.get(board.id);
    input.value = current.draft;
    selection.checked = current.only;
    show();
  }

  async function listModels() {
    if (loading || job) return;
    loading = true;
    modelError = '';
    model.replaceChildren(new Option('Buscando modelos…', ''));
    controls();
    try {
      const names = await api.localModels();
      if (!names.length) throw Error('Instalá un modelo de texto en Ollama y volvé a buscar.');
      model.replaceChildren(...names.map(name => new Option(name,name)));
      let preferred;
      try { preferred = localStorage.getItem('trama.planner.model'); } catch {}
      model.value = names.includes(preferred) ? preferred : names.find(n => n.startsWith('gemma4:')) || names[0];
    } catch (error) {
      model.replaceChildren(new Option('Sin modelos', ''));
      modelError = error.message;
    } finally {
      loading = false;
      controls();
    }
  }

  async function send() {
    const question = input.value.trim();
    if (job || !question || !model.value || loading || current?.id !== activeBoard()?.id) return;
    const ids = selection.checked ? selectedIds() : [];
    if (selection.checked && !ids.length) return;
    const { context, count, total, partial } = chatContext(activeBoard(),ids);
    const session = current;
    const request = { id:uid(), model:model.value, session, question };
    const scope = (ids.length ? 'Selección ' : '') + count + '/' + total + ' tarjetas' + (partial ? ' · parcial' : '');
    const history = session.turns.slice(-6).map(({ question, answer }) => ({question,answer}));
    job = request;
    session.error = session.draft = input.value = '';
    show();
    input.focus();
    try {
      const answer = await api.askBoard({id:request.id, model:request.model, prompt:question, history, context});
      if (job !== request) return;
      session.turns.push({question, answer, scope, model:request.model});
      if (session.turns.length > 60) session.turns.shift();
      try { localStorage.setItem('trama.planner.model', request.model); } catch {}
    } catch (error) {
      if (job === request) restore(request, error.message);
    } finally {
      if (job === request) { job = null; if (current) show(); }
    }
  }

  function restore(request, message) {
    request.session.error = message;
    request.session.draft ||= request.question;
    if (current === request.session) input.value = current.draft;
  }

  function open(prompt = '') {
    if (!activeBoard()) return;
    if (root.hidden) layout(true);
    root.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    sync();
    if (prompt.trim()) current.draft = input.value = prompt;
    if (!model.value) void listModels();
    else controls();
    log.scrollTop = current.turns.length || busy() ? log.scrollHeight : 0;
    input.focus();
  }

  function close() {
    root.hidden = true;
    layout(false);
    toggle.setAttribute('aria-expanded','false');
    toggle.focus({preventScroll:true});
  }

  get('[data-clear]').onclick = () => {
    current.turns = [];
    current.error = '';
    show();
  };
  get('[data-close]').onclick = close;
  get('[data-refresh-chat]').onclick = listModels;
  get('[data-stop-chat]').onclick = () => {
    if (!job) return;
    void api.cancelPlan(job.id).catch(console.error);
    restore(job,'Consulta detenida.');
    job = null;
    show();
  };
  log.onclick = event => {
    const button = event.target.closest('[data-starter]');
    if (button) {
      current.draft = input.value = starters[button.dataset.starter];
      input.focus();
      controls();
    }
  };
  input.oninput = () => { current.draft = input.value; selectionChanged(); };
  selection.onchange = () => { current.only = selection.checked; selectionChanged(); };
  get('form').onsubmit = event => { event.preventDefault(); void send(); };
  root.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.isComposing) return;
    if (event.key === 'Escape') close();
    if (event.target === input && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  });
  return { sync, selectionChanged, open, toggle: () => root.hidden ? open() : close() };
}
