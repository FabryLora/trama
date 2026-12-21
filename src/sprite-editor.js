import { icon } from './icons.js';
import { cutFrames, initialSettings, sourcePixels, spriteSettings } from './sprite-cuts.js';
import { createPlayer, playerMarkup } from './sprite-player.js';

const pair = (label, left, right, min = 0) => {
  const field = ([key, name]) => `<label>${name}<input name="${key}" type="number" min="${min}" max="32768" required aria-label="${label} · ${name}"></label>`;
  return `<div class="slice-pair" data-pair="${left[0]}"><b>${label}</b>${field(left)}${field(right)}</div>`;
};

function editorMarkup() {
  return `<form>
    <header><div>${icon('spritesheet')}<h2 id="sprite-heading">Editor de sprites</h2></div>
      <button type="button" class="icon-button" data-cancel aria-label="Cerrar">${icon('close')}</button>
    </header>
    <div class="sprite-layout">
      <div class="sprite-left">
        <div class="slice-head"><strong>Hoja original</strong><span class="sheet-resolution"></span>
          <select aria-label="Zoom de la hoja" class="sheet-zoom"><option value="0">Ajustar</option>${[1,2,4,8,16].map(v => `<option value="${v}">${v * 100} %</option>`).join('')}</select>
        </div>
        <div class="slice-scroll"><div class="sheet-area checkers">
          <canvas tabindex="0" aria-label="Hoja con los cuadros numerados. Usá Espacio para pausar y las flechas para avanzar."></canvas><i></i>
        </div></div>
        <div class="slice-meta"><span></span><small>Hacé clic en un cuadro para verlo</small></div>
        <div class="slice-preview">
          <div class="sprite-player">${playerMarkup()}</div>
          <div class="play-settings">
            <div class="slice-fields">
              <label>FPS<input name="fps" type="number" required min="1" max="60"></label>
              <label>Reproducción<select name="playback"><option value="loop">Bucle</option><option value="bounce">Ida y vuelta</option><option value="once">Una vez</option></select></label>
            </div>
            <div class="slice-fields">
              <label>Desde<input name="start" type="number" required min="1"></label>
              <label>Hasta<input name="end" type="number" required min="1"></label>
            </div>
            <label class="slice-check"><input name="smooth" type="checkbox">Suavizar píxeles</label>
          </div>
        </div>
      </div>
      <section class="slice-settings">
        <h3>Corte</h3>
        <label>Método<select name="mode">
          <option value="count">Columnas y filas</option>
          <option value="size">Tamaño de celda</option>
          <option value="auto">Automático por transparencia</option>
        </select></label>
        <div class="slice-grid">
          ${pair('Grilla', ['columns','Columnas'], ['rows','Filas'], 1)}
          ${pair('Celda en píxeles', ['width','Ancho'], ['height','Alto'], 1)}
          ${pair('Margen inicial (px)', ['offsetX','X'], ['offsetY','Y'])}
          ${pair('Separación (px)', ['gapX','X'], ['gapY','Y'])}
          <label class="slice-check"><input name="skip" type="checkbox">Omitir celdas vacías</label>
        </div>
        <p class="auto-info">Cada región conectada de píxeles visibles forma un cuadro. Si un personaje tiene partes separadas, usá una grilla.</p>
        <label>Orden<select name="order"><option value="rows">Por filas</option><option value="columns">Por columnas</option></select></label>
        <label>Pivote<select name="pivot"><option value="center">Centro</option><option value="bottom">Centro inferior</option></select></label>
      </section>
    </div>
    <footer><span role="status"></span>
      <button class="button button-subtle" type="button" data-cancel>Cancelar</button>
      <button class="button button-primary" type="submit">Aplicar corte</button>
    </footer>
  </form>`;
}

function paintSheet(canvas, image, frames) {
  const ratio = Math.min(8, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const size = Math.min(32, Math.max(13, canvas.width / 52));
  ctx.font = 'bold ' + size + 'px sans-serif';
  ctx.lineWidth = Math.max(1, size / 12);
  ctx.strokeStyle = '#79ddce';
  frames.forEach((frame, i) => {
    const x = frame.x * ratio, y = frame.y * ratio, w = frame.w * ratio, h = frame.h * ratio;
    ctx.strokeRect(x, y, w, h);
    const number = String(i + 1);
    const label = ctx.measureText(number).width + size * .6;
    if (w < label * 1.5 || h < size * 2.4) return;
    ctx.fillStyle = '#142c32dc';
    ctx.fillRect(x, y, label, size * 1.4);
    ctx.fillStyle = '#c2f9eb';
    ctx.fillText(number, x + size * .3, y + size * 1.05);
  });
}

export async function editSprite(src, original, apply) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = src;
  await image.decode();
  const { naturalWidth: w, naturalHeight: h } = image;
  if (!w || !h || w > 32768 || h > 32768 || w * h > 33554432) throw new Error('La hoja supera el límite de 32 megapíxeles o 32768 px por lado.');
  const initial = original || initialSettings(w, h);
  const dialog = document.createElement('dialog');
  dialog.className = 'sprite-editor';
  dialog.setAttribute('aria-labelledby', 'sprite-heading');
  dialog.innerHTML = editorMarkup();
  document.body.append(dialog);
  const $ = selector => dialog.querySelector(selector);
  const form = $('form');
  const fields = form.elements;
  for (const [name, value] of Object.entries(initial)) {
    const field = fields.namedItem(name);
    if (!field) continue;
    if (field.type === 'checkbox') field.checked = value;
    else field.value = value;
  }
  fields.order.value = initial.vertical ? 'columns' : 'rows';
  $('.sheet-resolution').textContent = w + ' × ' + h + ' px';
  const area = $('.sheet-area'), scroll = $('.slice-scroll'), highlight = $('.sheet-area i');
  const status = $('footer span'), confirm = $('button[type=submit]');
  const preview = $('.sprite-player');
  const canvas = $('.sheet-area canvas');
  const summary = $('.slice-meta span');
  const range = [fields.start, fields.end];
  let frames = [], settings, player, alpha, error;
  function sizeSheet() {
    const zoom = Number($('.sheet-zoom').value) || Math.min((scroll.clientWidth - 24) / w, (scroll.clientHeight - 24) / h);
    area.style.width = Math.max(1, w * zoom) + 'px';
    area.style.height = Math.max(1, h * zoom) + 'px';
  }
  function mark(index) {
    const frame = frames[index];
    Object.assign(highlight.style, {
      left: frame.x / w * 100 + '%', top: frame.y / h * 100 + '%',
      width: frame.w / w * 100 + '%', height: frame.h / h * 100 + '%',
    });
    summary.textContent = 'Cuadro ' + (index + 1) + ' · ' + frame.w + ' × ' + frame.h + ' px';
  }
  function update(recut, opening = false) {
    const auto = fields.mode.value === 'auto';
    $('.auto-info').hidden = !auto;
    $('.slice-grid').hidden = auto;
    $('[data-pair=columns]').hidden = fields.mode.value !== 'count';
    $('[data-pair=width]').hidden = fields.mode.value !== 'size';
    const raw = { vertical: fields.order.value === 'columns' };
    for (const input of form.querySelectorAll('[name]')) {
      input.disabled = !!input.closest('[hidden]');
      raw[input.name] = input.type === 'checkbox' ? input.checked : input.type === 'number' ? input.valueAsNumber : input.value;
    }
    const before = player?.state();
    player?.destroy();
    player = null;
    try {
      if (recut) {
        frames = [];
        error = null;
        if ([...$('.slice-settings').querySelectorAll('input')].some(input => !input.validity.valid && !input.disabled)) {
          throw new Error('Completá las medidas con números enteros válidos.');
        }
        frames = cutFrames(w, h, spriteSettings(raw), () => alpha ??= sourcePixels(image));
        if (!frames.length) throw new Error('No se encontraron cuadros visibles.');
        paintSheet(canvas, image, frames);
        for (const field of range) field.max = frames.length;
        fields.start.value = raw.start = opening ? Math.min(initial.start, frames.length) : 1;
        fields.end.value = raw.end = opening && initial.end ? Math.min(initial.end, frames.length) : frames.length;
      }
      if (error) throw error;
      if (!form.checkValidity() || raw.start > raw.end) throw new Error('Revisá el rango de cuadros y los FPS (1 a 60).');
      settings = spriteSettings(raw);
      highlight.hidden = preview.hidden = false;
      player = createPlayer(preview, image, frames, settings, mark, recut ? undefined : before);
      status.textContent = frames.length + (frames.length === 1 ? ' cuadro' : ' cuadros') + ' · ' +
        ((raw.end - raw.start + 1) / raw.fps).toLocaleString('es-AR', {maximumFractionDigits: 2}) + ' s por pasada';
      if (auto && frames.length === 1) status.textContent = 'Un solo cuadro visible. Probá una grilla si los sprites se tocan o el fondo es opaco.';
      confirm.disabled = false;
    } catch (err) {
      if (recut) {
        error = err;
        paintSheet(canvas, image, []);
      }
      summary.textContent = '';
      highlight.hidden = preview.hidden = confirm.disabled = true;
      status.textContent = err.message;
    }
  }
  canvas.onclick = event => {
    if (!player) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * w / rect.width;
    const y = (event.clientY - rect.top) * h / rect.height;
    const index = frames.findIndex(f => f.x <= x && x < f.x + f.w && f.y <= y && y < f.y + f.h);
    if (index < 0) return;
    if (index < settings.start - 1 || index >= settings.end) {
      fields.start.value = 1;
      fields.end.value = frames.length;
      update(false);
    }
    player.jump(index);
  };
  form.oninput = event => {
    const input = event.target;
    if (input === $('.sheet-zoom')) return sizeSheet();
    if (!input.name) return;
    if (input === fields.mode && frames.length && settings?.mode !== 'auto' && input.value === 'size') {
      fields.width.value = frames[0].w;
      fields.height.value = frames[0].h;
    }
    update(Boolean(input.closest('.slice-settings')) && input !== fields.pivot);
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (!confirm.disabled) {
      dialog.close();
      apply(settings);
    }
  };
  dialog.onkeydown = event => {
    event.stopPropagation();
    if (!player || event.target.matches('input,select') || (event.target.matches('button') && event.key === ' ')) return;
    if (event.key === ' ') player.toggle();
    else if (event.key === 'ArrowLeft') player.step(-1);
    else if (event.key === 'ArrowRight') player.step(1);
    else return;
    event.preventDefault();
  };
  const resize = new ResizeObserver(sizeSheet);
  dialog.onclose = () => {
    player?.destroy();
    resize.disconnect();
    dialog.remove();
  };
  for (const button of dialog.querySelectorAll('[data-cancel]')) button.onclick = () => dialog.close();
  dialog.showModal();
  canvas.focus({ preventScroll: true });
  resize.observe(scroll);
  sizeSheet();
  update(true, true);
}
