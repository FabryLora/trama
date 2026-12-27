import { rowLimit, columnLimit, questionLimit, questionTypes, responseLimit } from './data-cards.js';
import { titleFonts } from './note-text.js';
import { mediaURL } from './media.js';
import { playerMarkup } from './sprite-player.js';
import { icon } from './icons.js';
import { activeImage, ancestors, cardLabels, cardWidth, fieldLimit, localDay, maxCardHeight } from './model.js';

export function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

const html = escapeHTML;

export function typeLabel(card) {
  return cardLabels[card.type];
}

export function cardTitle(card, boards) {
  if (card.type === 'board') return boards.find((board) => board.id === card.boardId)?.title || 'Subtablero';
  if (card.type === 'carousel') return activeImage(card).title || 'Carrusel';
  if (card.type === 'link') return card.title || card.preview?.title || card.preview?.site || typeLabel(card);
  if (card.type === 'note') return card.title || card.body.split(/\r?\n/).find((line) => line.trim())?.trim().slice(0, 110) || 'Nota';
  return card.title || typeLabel(card);
}

export function colorContrast(background) {
  if (!background) return '';
  const channels = background.slice(1).match(/../g).map((part) => {
    const value = Number.parseInt(part, 16) / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  });
  const [red, green, blue] = channels;
  return .2126 * red + .7152 * green + .0722 * blue > .23 ? 'light' : 'dark';
}

function boardSymbol(board) {
  return board.iconImage ? `<img class="custom-board-icon" src="${html(mediaURL(board.iconImage))}" draggable="false" alt="">` : icon(board.icon);
}

export function boardIcon(board, className = 'nav-board-icon') {
  const main = className === 'board-icon';
  const tag = main ? 'button' : 'span';
  return `<${tag} class="${className} tone-${board.icon}" ${main ? 'type="button" id="board-icon" data-action="edit-board" title="Editar tablero e icono" aria-label="Editar tablero e icono"' : ''}>${boardSymbol(board)}</${tag}>`;
}

function countLabel(board) {
  const total = board.cards.filter((card) => card.type !== 'heading').length;
  return `${total} ${total === 1 ? 'tarjeta' : 'tarjetas'}`;
}

export function sidebar(boards, active) {
  const children = new Map();
  for (const board of boards) {
    const parent = board.parentId || null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(board);
  }
  function branch(parent, path) {
    return (children.get(parent) || []).map(board => {
      const names = [...path, board.title];
      const trail = html(names.join(' › '));
      return `<button class="board-nav-item" data-action="open-board" data-board="${html(board.id)}"
          data-depth="${path.length}" style="--depth:${path.length}"
          ${board.id === active ? 'aria-current="page"' : ''} title="${trail}" aria-label="${trail}">
        ${boardIcon(board)}<span class="nav-name">${html(board.title)}</span>
      </button>${branch(board.id, names)}`;
    }).join('');
  }
  return branch(null, []);
}

export function breadcrumbs(boards, board) {
  if (!board) return `<span>${icon('layout')}<strong aria-current="page">Vista general</strong></span>`;
  return `<button class="breadcrumb-button" data-action="home">Mis tableros</button>` +
    ancestors(boards, board).map((parent) => `
      <span>${icon('chevron')}<button class="breadcrumb-button" data-action="open-board" data-board="${html(parent.id)}">${html(parent.title)}</button></span>`).join('') +
    `<span>${icon('chevron')}<strong aria-current="page">${html(board.title)}</strong></span>`;
}

export function overview(boards) {
  const roots = boards.filter((board) => !board.parentId);
  return roots.length ? roots.map((board) => {
    const image = activeImage(board.cards.find(card => activeImage(card)?.src));
    return `<button class="home-board" data-action="open-board" data-board="${html(board.id)}">
      <span class="home-board-banner tone-${board.icon}">${image ? `<img src="${html(mediaURL(image.src))}" alt="">${board.iconImage ? boardSymbol(board) : ''}` : boardSymbol(board)}</span>
      <strong>${html(board.title)}</strong><small>${countLabel(board)}</small>
    </button>`;
  }).join('') : '<p>Todavía no hay tableros en este espacio.</p>';
}

function inlineInput(field, value, label, limit = 160, index) {
  return `<input class="inline-input card-edit-only" type="text" data-inline-field="${field}"
    ${index === undefined ? '' : `data-inline-index="${index}"`} value="${html(value)}" maxlength="${limit}"
    aria-label="${label}" placeholder="${label}" autocomplete="off">`;
}

function inlineTitle(card, title, label = 'Título') {
  return `<h3 class="inline-title"><span class="card-read-only" data-inline-display="title">${html(title)}</span>
    ${inlineInput('title', card.title, label)}</h3>`;
}

export function pendingItems(boards) {
  const deadlines = [], tasks = [];
  const today = localDay();
  for (const board of boards) {
    for (const card of board.cards) {
      if (card.type === 'deadline' && !card.done) {
        const date = card.date ? new Date(card.date).toLocaleDateString('es-AR', {
          timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
        }) : 'Sin fecha';
        deadlines.push({ board, card, date });
      } else if (card.type === 'tasks') {
        card.tasks.forEach((task, index) => {
          if (!task.done) tasks.push({ board, card, task, index });
        });
      }
    }
  }
  deadlines.sort((a, b) => (a.card.date || 'z').localeCompare(b.card.date || 'z'));
  const link = (board, card, title, detail, badge, index = '') =>
    `<button class="search-result" data-action="open-result" data-board="${html(board.id)}"
      data-card-target="${html(card.id)}" data-task-index="${index}">
      ${boardIcon(board)}<span><strong>${html(title)}</strong><small>${html(detail)}</small></span>${badge}
    </button>`;
  const dates = deadlines.map(({ board, card, date }) => {
    const late = card.date && card.date < today;
    const badge = `<span class="pending-date${late ? ' late' : ''}">${late ? 'Venció · ' : ''}${card.date === today ? 'Hoy' : html(date)}</span>`;
    return link(board, card, cardTitle(card, boards), board.title, badge);
  });
  const work = tasks.map(({ board, card, task, index }) => {
    const children = task.subtasks || [];
    const badge = children.length ? `<span class="task-progress">${children.filter(child => child.done).length} / ${children.length}</span>` : '';
    return link(board, card, task.text, `${board.title} · ${cardTitle(card, boards)}`, badge, index);
  });
  return `<div class="pending-list">
    ${dates.length ? `<h3 class="tool-caption">Entregas · ${dates.length}</h3>${dates.join('')}` : ''}
    ${work.length ? `<h3 class="tool-caption">Tareas · ${work.length}</h3>${work.join('')}` : ''}
    ${dates.length || work.length ? '' : '<p>No hay tareas ni entregas pendientes en tus tableros.</p>'}
  </div>`;
}

function taskRow(card, task, index, parentIndex) {
  const nested = parentIndex !== undefined;
  const key = nested ? `${parentIndex}:${index}` : String(index);
  const name = nested ? `subtarea ${parentIndex + 1}.${index + 1}` : `tarea ${index + 1}`;
  const checkbox = `task-${html(card.id)}-${key}`;
  const children = task.subtasks || [];
  const partial = !task.done && children.some((child) => child.done);
  const add = nested ? '' : `<button class="inline-icon card-edit-only task-branch" type="button" data-action="add-subtask"
    data-index="${index}" aria-expanded="false" aria-label="Añadir subtarea a la tarea ${index + 1}" title="Añadir subtarea">${icon('plus')}</button>`;
  return `<li>
    <div class="task-row${nested ? ' subtask-row' : ''}" data-task-row="${key}">
      <input id="${checkbox}" type="checkbox" data-task="${key}" aria-label="${html(task.text)}"
        ${task.done ? 'checked' : ''} ${partial ? 'data-partial' : ''}>
      <label for="${checkbox}" class="task-text card-read-only">${html(task.text)}</label>
      <textarea class="inline-input card-edit-only" rows="1" data-inline-field="task" data-inline-index="${key}" maxlength="220" aria-label="Editar ${name}">${html(task.text)}</textarea>
      ${add}
      <button class="inline-icon card-edit-only" type="button" data-action="remove-task" data-index="${key}"
        aria-label="Eliminar ${name}" title="${nested ? 'Eliminar subtarea' : children.length ? 'Eliminar tarea y sus subtareas' : 'Eliminar tarea'}">${icon('close')}</button>
    </div>
    ${children.length ? `<ul class="task-list subtasks">${children.map((child, i) => taskRow(card, child, i, index)).join('')}</ul>` : ''}
    ${nested ? '' : taskForm(index)}
  </li>`;
}

function taskForm(parentIndex) {
  const nested = parentIndex !== undefined;
  const label = nested ? 'subtarea' : 'tarea';
  return `<form class="task-new card-edit-only" ${nested ? `data-add-subtask="${parentIndex}" hidden` : 'data-add-task'}>
    <textarea rows="1" class="inline-input" name="task" maxlength="220" aria-label="Nueva ${label}" placeholder="Nueva ${label}…" required autocomplete="off"></textarea>
    <button class="inline-icon" type="submit" aria-label="Añadir ${label}" title="Añadir ${label}">${icon('plus')}</button>
  </form>`;
}

function taskCard(card, title) {
  const done = card.tasks.filter((task) => task.done).length;
  const total = card.tasks.length;
  const percent = total ? done / total * 100 : 0;
  const items = card.tasks.map((task, index) => taskRow(card, task, index)).join('');
  return `<div class="card-inner">
    <div class="task-top">${inlineTitle(card, title, 'Título de la lista')}<button type="button" class="inline-icon copy-tasks" data-action="copy-tasks" title="Copiar lista con subtareas" aria-label="Copiar lista">${icon('duplicate')}</button><span class="task-progress">${done} / ${total}</span></div>
    <div class="progress-track" role="progressbar" aria-label="Tareas completadas" aria-valuemin="0" aria-valuemax="${total || 1}" aria-valuenow="${done}" style="--progress:${percent}%"><span></span></div>
    <ul class="task-list${card.hideDone ? ' hide-done' : ''}">${items}</ul>
    ${card.hideDone && done ? `<button class="task-add" data-action="toggle-done">${icon('eye')} Mostrar completadas (${done})</button>` : ''}
    <button class="task-add card-read-only" type="button" data-action="add-task">${icon('plus')} Añadir tarea</button>
    ${taskForm()}
  </div>`;
}

function tableCard(card, title) {
  const width = card.rows[0].length;
  const lines = card.rows.map((row, r) => {
    const tag = r ? 'td' : 'th';
    return `<tr>${row.map((value, c) => `<${tag}>
      <span class="card-read-only">${html(value) || ' '}</span>
      <textarea class="card-edit-only" maxlength="500" rows="1" data-inline-field="cell" data-row="${r}" data-col="${c}"
        aria-label="${r ? 'Fila ' + r : 'Encabezado'}, columna ${c + 1}">${html(value).replace(/^\n/, '\n\n')}</textarea>
      ${!r && width > 1 ? `<button class="inline-icon card-edit-only" data-action="remove-column" data-index="${c}" title="Eliminar columna ${c+1}">${icon('close')}</button>` : ''}
    </${tag}>`).join('')}
    ${card.rows.length > 2 ? `<td class="card-edit-only row-tools">${r ? `<button class="inline-icon" data-action="remove-row" data-index="${r}" title="Eliminar fila ${r}">${icon('close')}</button>` : ''}</td>` : ''}</tr>`;
  }).join('');
  return `<div class="card-inner">${inlineTitle(card, title)}
    <div class="grid-scroll"><table style="min-width:${width * 86}px"><tbody>${lines}</tbody></table></div>
    <div class="data-actions card-edit-only">
      ${card.rows.length <= rowLimit ? `<button class="task-add" data-action="add-row">${icon('plus')} Fila</button>` : ''}
      ${width < columnLimit ? `<button class="task-add" data-action="add-column">${icon('plus')} Columna</button>` : ''}
    </div></div>`;
}

function formCard(card, title) {
  const lines = card.questions.map(({label, kind, answer}, i) => {
    const attrs = `data-inline-field="answer" data-inline-index="${i}" aria-label="${html(label || 'Respuesta ' + (i+1))}"`;
    const control = kind === 'long'
      ? `<textarea class="inline-input" ${attrs} rows="2" maxlength="1000" placeholder="Tu respuesta">${html(answer).replace(/^\n/, '\n\n')}</textarea>`
      : kind === 'checkbox'
        ? `<input type="checkbox" ${attrs} ${answer ? 'checked' : ''}>`
        : `<input class="inline-input" type="${kind}" ${attrs} value="${html(answer)}" maxlength="1000" step="any" placeholder="Tu respuesta">`;
    return `<div class="question">
      <label><span>${html(label || 'Pregunta ' + (i+1))}</span>${control}</label>
      <div class="question-edit">
        ${inlineInput('label', label, 'Pregunta', 180, i)}
        <select class="inline-input" aria-label="Tipo de respuesta" data-inline-field="kind" data-inline-index="${i}">
        ${Object.entries(questionTypes).map(([id,name]) => `<option value="${id}" ${kind===id?'selected':''}>${name}</option>`).join('')}</select>
        <button class="inline-icon" data-action="remove-question" data-index="${i}" title="Eliminar pregunta">${icon('close')}</button>
      </div></div>`;
  }).join('');
  return `<div class="card-inner">${inlineTitle(card, title)}
    <button class="task-add card-edit-only" data-action="design-form">${icon('edit')}<span>Editar preguntas</span></button>
    <div class="question-list">${lines}</div>
    ${card.questions.length < questionLimit ? `<button class="task-add add-question" data-action="add-question">${icon('plus')} Añadir pregunta</button>` : ''}
    <div class="data-actions">
      ${card.questions.length && card.responses.length < responseLimit ? '<button class="button button-primary" data-action="submit-form">Guardar respuesta</button>' : ''}
      <button class="task-add" data-action="form-results">Respuestas (${card.responses.length})</button>
    </div></div>`;
}

function sheetCard(card, title) {
  const rows = card.fields.map(({ name, value }, index) => `<div class="sheet-row">
    <span class="card-read-only" data-name>${html(name || 'Campo')}</span>
    <strong class="card-read-only" data-value>${html(value || '—')}</strong>
    ${inlineInput('name', name, 'Campo', 60, index)}
    <textarea class="inline-input card-edit-only" data-inline-field="value" data-inline-index="${index}" rows="1"
      aria-label="Valor del campo ${index + 1}" maxlength="500" placeholder="Valor">${html(value).replace(/^\n/, '\n\n')}</textarea>
    <button class="inline-icon card-edit-only" type="button" data-action="remove-field" data-index="${index}"
      title="Eliminar campo" aria-label="Eliminar campo ${index + 1}">${icon('close')}</button>
  </div>`).join('');
  return `<div class="card-inner">${inlineTitle(card, title, 'Título de la ficha')}
    <div class="sheet-fields">${rows}</div>
    ${card.fields.length < fieldLimit ? `<button class="task-add card-edit-only" data-action="add-field">${icon('plus')} Añadir campo</button>` : ''}
  </div>`;
}

export function calendarInfo(card) {
  if (!card.date) return `<span>${icon('calendar')} Elegí una fecha</span>`;
  const date = new Date(card.date);
  const days = (date - Date.parse(localDay())) / 86400000;
  const label = card.done ? 'Completada' : days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : days > 0
    ? `Faltan ${days} días` : days === -1 ? 'Venció ayer' : `Venció hace ${-days} días`;
  const status = card.done ? 'done' : days < 0 ? 'late' : 'open';
  const format = (options) => date.toLocaleDateString('es-AR', { timeZone: 'UTC', ...options });
  return `<time datetime="${card.date}"><b>${date.getUTCDate()}</b>${format({ month: 'short' })}</time>
    <div><strong>${format({weekday:'long'})} · ${format({month:'long',year:'numeric'})}</strong>
    <span class="date-status" data-status="${status}">${label}</span></div>`;
}

function deadlineCard(card, title) {
  return `<div class="card-inner">
    ${inlineTitle(card, title, 'Nombre de la entrega')}
    <div class="calendar-info">${calendarInfo(card)}</div>
    <input class="inline-input card-edit-only" type="date" min="1000-01-01" max="9999-12-31" data-inline-field="date" aria-label="Fecha de entrega" value="${card.date}">
    <textarea class="inline-input card-edit-only" rows="3" data-inline-field="body" maxlength="1000" aria-label="Detalles" placeholder="Detalles de la entrega…">${html(card.body).replace(/^\n/, '\n\n')}</textarea>
    <p class="card-read-only" data-body>${html(card.body)}</p>
    <label class="deadline-check"><input type="checkbox" data-deadline ${card.done ? 'checked' : ''}>Completada</label>
  </div>`;
}

function codeCard(card, title) {
  return `<div class="card-inner">
    ${inlineTitle(card, title, 'Título del fragmento')}
    <div class="code-tools">
      <span class="card-read-only" data-language>${html(card.language || 'Texto plano')}</span>
      ${inlineInput('language', card.language, 'Lenguaje', 32)}
      <button type="button" data-action="copy-code" title="Copiar código">${icon('duplicate')} Copiar</button>
    </div>
    <pre class="card-read-only" data-body>${html(card.body || 'Pegá tu código aquí…')}</pre>
    <textarea class="inline-input card-edit-only" data-inline-field="body" spellcheck="false" rows="7" maxlength="30000"
      aria-label="Código" placeholder="Pegá tu código aquí…">${html(card.body).replace(/^\n/, '\n\n')}</textarea>
  </div>`;
}

export function linkContent(card) {
  const preview = card.preview;
  if (!preview) return '';
  const title = cardTitle(card);
  return `${preview.image ? `<img draggable="false" src="${html(mediaURL(preview.image))}" alt="">` : ''}
    <div class="link-summary">
      ${preview.site ? `<span class="link-site">${html(preview.site)}</span>` : ''}
      <h3 data-inline-display="title" title="${html(title)}">${html(title)}</h3>
      ${preview.description ? `<p title="${html(preview.description)}">${html(preview.description)}</p>` : ''}
    </div>`;
}

export function linkDomain(url) {
  return url ? new URL(url).hostname.replace(/^www\./, '') : 'Sin dirección web';
}

function linkedCard(card, title, boards) {
  const target = boards.find((board) => board.id === card.boardId);
  const detail = target ? countLabel(target) : linkDomain(card.url);
  const editor = target ? `${inlineInput('board-title', target.title, 'Nombre del subtablero')}
    <textarea class="inline-input card-edit-only" data-inline-field="board-description" maxlength="400" rows="2"
      aria-label="Descripción del subtablero" placeholder="Descripción">${html(target.description)}</textarea>` :
    `${inlineInput('title', card.title, 'Título del enlace')}${inlineInput('url', card.url, 'Dirección web', 3000)}
     <span class="inline-error card-edit-only" role="status" hidden>Escribí una dirección web válida.</span>`;
  const action = target ? 'Abrir subtablero' : 'Abrir enlace';
  const fields = `<span class="linked-icon ${target ? `tone-${target.icon}` : ''}">${target ? boardSymbol(target) : icon('link')}</span>
    <div class="linked-fields">
      <span class="card-read-only linked-title" data-inline-display="title">${html(title)}</span>
      <span class="card-read-only linked-detail" data-inline-display="detail">${html(detail)}</span>${editor}
    </div>
    <button class="inline-icon linked-arrow" type="button" data-action="open-card" aria-label="${action}" title="${action}">${icon(target ? 'arrow' : 'external')}</button>`;
  if (target) return fields;
  return `<div class="link-preview" ${card.preview ? '' : 'hidden'}>${linkContent(card)}</div>
    <div class="link-footer">${fields}</div>
    <span class="link-loading" role="status" hidden>Buscando vista previa…</span>`;
}

function paletteCard(card, title) {
  const swatches = card.colors.map((value, index) => `<div class="swatch-item">
    <button class="swatch card-read-only" data-action="copy-color" data-color="${value}" title="Copiar ${value}"><span class="swatch-color" style="--swatch:${value}"></span>${value}</button>
    <button class="swatch card-edit-only" data-action="color-picker" data-color-key="palette-item" data-color-index="${index}" data-value="${value}"
      aria-label="Cambiar color ${index + 1}" title="Cambiar ${value}" aria-haspopup="dialog"><span class="swatch-color" style="--swatch:${value}"></span>${value}</button>
    <button class="inline-icon swatch-remove card-edit-only" type="button" data-action="remove-swatch" data-index="${index}"
      aria-label="Eliminar color ${index + 1}" title="Eliminar ${value}">${icon('close')}</button>
  </div>`).join('');
  return `<div class="card-inner">${inlineTitle(card, title, 'Título de la paleta')}
    <div class="palette-colors">${swatches}</div>
    ${card.colors.length < 8 ? `<button class="task-add card-edit-only" type="button" data-action="color-picker" data-color-key="palette-add"
      data-value="#BFD9FA" aria-haspopup="dialog">${icon('plus')} Añadir color</button>` : ''}
  </div>`;
}

function carouselCard(card, title) {
  const slide = activeImage(card);
  const count = card.slides.length;
  const disabled = count < 2 ? 'disabled' : '';
  return `<div class="carousel-frame" title="Doble clic para ampliar">
      <img draggable="false" src="${html(mediaURL(slide.src))}" alt="${html(title)}">
      <span class="slide-count" aria-live="polite" aria-atomic="true">${card.current + 1} / ${count}</span>
    </div>
    <div class="carousel-bar">
      <button type="button" class="inline-icon" data-action="prev-slide" title="Imagen anterior (←)" aria-label="Imagen anterior" ${disabled}>${icon('previous')}</button>
      <span class="card-read-only" data-inline-display="title" title="${html(title)}">${html(title)}</span>
      ${inlineInput('slide-title', slide.title, 'Pie de imagen')}
      <button type="button" class="inline-icon" data-action="next-slide" title="Imagen siguiente (→)" aria-label="Imagen siguiente" ${disabled}>${icon('chevron')}</button>
    </div>`;
}

function aiImageCard(card, title) {
  const hasImage = Boolean(card.src);
  const art = hasImage ? `<img draggable="false" src="${html(mediaURL(card.src))}" alt="${html(title)}">`
    : `<div class="ai-placeholder"><span>${icon('spark')}</span><strong>Imagen con IA</strong></div>`;
  return `<div class="ai-art" style="--image-height:${card.height}px">${art}</div>
    ${hasImage ? `<div class="image-caption ai-caption">${icon('image')}
      <span class="card-read-only" data-inline-display="title">${html(title)}</span>${inlineInput('title', card.title, 'Pie de imagen')}
      <button class="inline-icon card-edit-only" type="button" data-action="ai-rotate" aria-label="Girar imagen" title="Girar 90°">${icon('rotate')}</button>
      <button class="inline-icon card-edit-only" type="button" data-action="ai-flip" aria-label="Voltear imagen" title="Voltear horizontalmente">${icon('flip')}</button>
    </div>` : ''}
    <div class="ai-feedback" data-ai-feedback role="status" hidden></div>
    ${hasImage ? `<div class="ai-edit-row card-edit-only">
      <button type="button" class="task-add" data-action="ai-edit" aria-expanded="false">${icon('spark')} Editar con IA</button>
    </div>` : ''}
    <form class="ai-form card-edit-only" data-ai-form ${hasImage ? 'hidden' : ''}>
      <label class="ai-prompt">${hasImage ? 'Cambios' : 'Descripción'}
        <textarea name="prompt" data-ai-field="${hasImage ? 'editPrompt' : 'prompt'}" maxlength="4000" rows="3" required
          placeholder="${hasImage ? 'Por ejemplo, cambiá el fondo a un tono pastel' : 'Describí la imagen que querés crear'}">${html(hasImage ? card.editPrompt : card.prompt)}</textarea>
      </label>
      <div class="ai-settings">
        <label>Modelo de Codex<select name="model" data-ai-field="model" aria-label="Modelo de Codex" disabled required><option value="">Cargando modelos…</option></select></label>
        <label>Formato<select name="format" data-ai-field="format" aria-label="Formato de imagen">
          ${[['square', 'Cuadrado'], ['landscape', 'Horizontal'], ['portrait', 'Vertical']].map(([value, label]) => `<option value="${value}" ${card.format === value ? 'selected' : ''}>${label}</option>`).join('')}
        </select></label>
      </div>
      <div class="ai-actions">
        <button type="button" class="button button-subtle" data-action="ai-connect" hidden>Conectar ChatGPT</button>
        <button type="button" class="button button-subtle" data-action="ai-refresh" hidden>Reintentar</button>
        <button type="button" class="button button-subtle" data-action="ai-cancel-login" hidden>Cancelar inicio</button>
        <button type="submit" class="button button-primary" data-ai-submit disabled>${icon('spark')} ${hasImage ? 'Aplicar cambios' : 'Generar'}</button>
      </div>
    </form>
    <div class="ai-job card-edit-only" data-ai-job hidden><button type="button" class="button button-subtle" data-action="ai-cancel">Cancelar generación</button></div>`;
}

export function referenceBadge({ count, title }) {
  const many = count > 1;
  const label = many ? count + ' referencias' : title;
  const hint = many ? 'Ver ' + label : 'Ir a ' + label;
  return `<button type="button" class="reference-badge" data-action="follow-reference"
    title="${html(hint)}" aria-label="${html(hint)}" ${many ? 'aria-haspopup="dialog"' : ''}>
    ${icon('link')}<span>${html(label)}</span></button>`;
}

function levelBadges(card, design) {
  if (!design?.labels || (!card.topLineLevel && !card.backgroundLevel)) return '';
  const matches = design.levels.filter(level => level.id === card.topLineLevel || level.id === card.backgroundLevel);
  if (!matches.length) return '';
  return `<span class="level-badges">${matches.map(level => {
    const label = (design.levels.indexOf(level) + 1) + ' · ' + level.name;
    return `<span title="${html(label)}" data-contrast="${colorContrast(level.color)}" style="background:${level.color}">${html(label)}</span>`;
  }).join('')}</span>`;
}

export function renderCard(card, boards, selected, grouped, reference, locked = false, design) {
  const title = cardTitle(card, boards);
  const linked = ['link', 'board'].includes(card.type);
  const selectionClass = selected ? ' is-selected' : grouped ? ' is-group-selected' : '';
  const classes = `card card-${card.type}${linked ? ' linked-card' : ''}${selectionClass}${card.type === 'note' ? ` note-${card.tone}` : ''}`;
  let body;
  switch (card.type) {
    case 'heading':
      body = `<span class="section-dot card-read-only" style="--section-color:${card.color}"></span>
        <button class="section-dot card-edit-only" type="button" style="--section-color:${card.color}" data-action="color-picker"
          data-color-key="heading" data-value="${card.color}" aria-haspopup="dialog" aria-label="Color del encabezado"></button>
        <h2 class="card-read-only" data-inline-display="title">${html(title)}</h2>${inlineInput('title', card.title, 'Texto del encabezado')}`;
      break;
    case 'note':
      body = `<div class="card-inner note-content">
        <h3 class="note-field note-title" style="font-family:${html(titleFonts[card.titleFont] || titleFonts[card.font] || titleFonts.Manrope)}" data-note-field="title" contenteditable="${selected}" role="textbox" aria-label="Título de la nota"
          data-placeholder="Título" ${card.title ? '' : 'hidden data-empty'}>${card.titleHtml || html(card.title)}</h3>
        <div class="note-field note-body" data-note-field="body" contenteditable="${selected}" role="textbox" aria-multiline="true" aria-label="Texto de la nota" data-placeholder="Escribí una nota…" ${card.body ? '' : 'data-empty'}>${card.bodyHtml || html(card.body)}</div>
      </div>`;
      break;
    case 'spritesheet':
      body = card.src ? `<div class="sprite-player" title="Doble clic para editar el corte">${playerMarkup()}</div>` :
        `<button type="button" data-action="load-sprite" class="sprite-empty">${icon('spritesheet')}
          <strong>Cargar spritesheet</strong><span>O soltá la imagen acá</span></button>`;
      body += `<div class="sprite-caption">
        <span class="sprite-name card-read-only" data-inline-display="title" title="${html(title)}">${html(title)}</span>
        ${inlineInput('title', card.title, 'Nombre de la animación')}
        ${card.src ? `<button type="button" data-action="edit-sprite" title="Editar corte y reproducción">${icon('grid')}${card.slice.fps} FPS</button>` : ''}
      </div>`;
      break;
    case 'palette':
      body = paletteCard(card, title);
      break;
    case 'carousel':
      body = carouselCard(card, title);
      break;
    case 'image':
      body = `<img draggable="false" src="${html(mediaURL(card.src))}" alt="${html(title)}" style="--image-height:${card.height}px">
        <div class="image-caption">${icon('image')}<span class="card-read-only" data-inline-display="title">${html(title)}</span>
          ${inlineInput('title', card.title, 'Pie de imagen')}
          <button class="inline-icon card-edit-only" type="button" data-action="replace-image" aria-label="Cambiar imagen" title="Cambiar imagen">${icon('import')}</button>
          <details class="image-dimensions card-edit-only"><summary class="inline-icon" aria-label="Dimensiones de la imagen" title="Dimensiones de la imagen">${icon('fit')}</summary>
            <div class="image-dimensions-panel">
              <label>Ancho<input class="inline-input" type="number" data-image-size="width" min="${cardWidth.imageMin}" max="${cardWidth.max}" required></label>
              <label>Alto<input class="inline-input" type="number" data-image-size="frameHeight" min="95" max="${maxCardHeight}" required></label>
            </div>
          </details>
        </div>`;
      break;
    case 'ai-image':
      body = aiImageCard(card, title);
      break;
    case 'table':
      body = tableCard(card, title);
      break;
    case 'form':
      body = formCard(card, title);
      break;
    case 'audio':
      body = `<div class="card-inner">${inlineTitle(card, title)}
        ${card.src ? `<audio controls preload="metadata" src="${html(mediaURL(card.src))}" aria-label="${html(title)}"></audio>
        <p class="audio-error" hidden>No se pudo reproducir el archivo.</p>` : ''}
        <button class="task-add ${card.src ? 'card-edit-only' : ''}" data-action="replace-audio">${icon('audio')} ${card.src ? 'Cambiar audio' : 'Adjuntar audio'}</button>
      </div>`;
      break;
    case 'video':
      body = `<div class="video-player">
        <video controls playsinline preload="metadata" src="${html(mediaURL(card.src))}" aria-label="${html(title)}"></video>
        <p class="video-error" role="status" hidden>No se pudo reproducir. Seleccioná la tarjeta para cambiar el video.</p>
      </div>
      <div class="image-caption">${icon('video')}<span class="card-read-only" data-inline-display="title">${html(title)}</span>
        ${inlineInput('title', card.title, 'Título del video')}
        <button class="inline-icon card-edit-only" type="button" data-action="replace-video" aria-label="Cambiar video" title="Cambiar video">${icon('import')}</button>
      </div>`;
      break;
    case 'sheet':
      body = sheetCard(card, title);
      break;
    case 'deadline':
      body = deadlineCard(card, title);
      break;
    case 'code':
      body = codeCard(card, title);
      break;
    case 'tasks':
      body = taskCard(card, title);
      break;
    default:
      body = linkedCard(card, title, boards);
  }
  const appearance = [
    card.font && `--card-font:${html(titleFonts[card.font])}`,
    card.textSize && `--text-size:${card.textSize}px`,
    card.background && `--custom-background:${card.background}`,
    card.topLine && `--top-line:${card.topLine}`,
    card.frameHeight && `--frame-height:${card.frameHeight}px`,
  ].filter(Boolean).join(';');
  return `<article${locked ? ' inert' : ''} class="${classes}${card.frameHeight ? ' is-sized' : ''}" data-card="${html(card.id)}" aria-label="${html(title)}" tabindex="0"
    ${card.font ? 'data-card-font' : ''} ${card.textSize ? 'data-text-size' : ''}
    ${card.borderless ? 'data-borderless' : ''}
    ${card.background ? `data-contrast="${colorContrast(card.background)}"` : ''}
    style="left:${card.x}px;top:${card.y}px;width:${card.width}px;${appearance}">${levelBadges(card, design)}${body}
    ${card.folderPath ? `<button type="button" class="card-folder-link" data-action="open-folder" title="Abrir carpeta · ${html(card.folderPath)}" aria-label="Abrir carpeta vinculada">${icon('folder')}</button>` : ''}
    ${reference ? referenceBadge(reference) : ''}
    <button class="selection-handle connect-handle" type="button" data-handle="connect" aria-label="Conectar tarjeta" aria-haspopup="menu" title="Clic para elegir conexión · Arrastrá para crear una flecha"></button>
    <button class="selection-handle resize-handle" type="button" data-handle="resize" aria-label="Redimensionar tarjeta" title="Arrastrá para cambiar el tamaño">${icon('resize')}</button>
  </article>`;
}

export const emptyBoard = `<div class="empty-board"><span class="empty-board-icon">${icon('layout')}</span>
  <h2>El lienzo está listo</h2><p>Arrastrá una tarjeta desde la barra lateral, o una imagen o un video desde tu equipo.</p>
  <button class="button button-primary" data-action="add-menu" aria-haspopup="menu">${icon('plus')}Añadir tarjeta</button>
</div>`;
