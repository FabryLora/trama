import { icon } from './icons.js';

const preference = 'trama.automaticUpdates';
const checkEvery = 6 * 60 * 60 * 1000;

export function setupUpdates(api, showDialog, saveBeforeRestart, toast) {
  const notice = document.getElementById('update-notice');
  const dialog = document.getElementById('dialog');
  const panel = () => dialog.open && dialog.querySelector('.update-panel');
  let automatic = true;
  try { automatic = localStorage.getItem(preference) !== 'false'; } catch { /* Use the default. */ }
  let phase = 'idle', release, error = '', progress = 0;
  const busy = () => ['checking','downloading','installing'].includes(phase);

  function refresh() {
    notice.hidden = !release;
    if (release) {
      const caption = phase === 'downloading' ? 'Descargando ' + progress + ' %' :
        phase === 'ready' ? 'Reiniciar y actualizar' : 'Actualizar';
      notice.querySelector('.update-caption').textContent = caption;
      notice.title = 'Trama ' + release.version + ' · ' + caption;
      notice.setAttribute('aria-label', notice.title);
    }
    const el = panel();
    if (!el) return;
    const status = el.querySelector('.update-status');
    const message = el.querySelector('.update-description');
    const action = el.querySelector('.update-action');
    const close = dialog.querySelector('[data-action="close-dialog"]');
    const running = phase === 'installing';
    close.disabled = running;
    el.querySelector('.update-later').disabled = running;
    el.querySelector('input').disabled = running;
    el.querySelector('.update-notes').disabled = running;
    action.disabled = busy();
    const bar = el.querySelector('progress');
    bar.hidden = !busy();
    if (phase === 'downloading') bar.value = progress;
    else bar.removeAttribute('value');
    const check = ['idle','checking','current'].includes(phase);
    const size = release && (release.size / 1048576).toLocaleString('es-AR', { maximumFractionDigits: 1 });
    const statuses = {
      idle: 'Buscar una versión nueva',
      checking: 'Buscando actualizaciones…',
      current: 'Tenés la última versión estable.',
      available: 'Trama ' + release?.version + ' está disponible',
      downloading: progress === 100 ? 'Verificando la firma…' : 'Descargando · ' + progress + ' %',
      ready: 'Trama ' + release?.version + ' lista para instalar',
      installing: 'Guardando y verificando el respaldo…',
    };
    status.textContent = statuses[phase];
    message.textContent = check ? 'Trama consulta las versiones públicas de GitHub. Tus tableros se guardan en este equipo.' :
      phase === 'ready' ? 'Al reiniciar se guardan los cambios y se crea un respaldo local. Trama volverá a abrir tu espacio automáticamente.' :
      running ? 'Trama se va a reiniciar. Esperá a que se abra tu espacio.' :
      'Windows · ' + size + ' MB. Podés seguir trabajando mientras Trama descarga y verifica el archivo.';
    el.querySelector('.update-error').textContent = error;
    el.querySelector('.update-notes').hidden = !release;
    el.querySelector('.update-later').textContent = release ? 'Más tarde' : 'Cerrar';
    action.textContent = phase === 'ready' || running ? 'Reiniciar y actualizar' :
      check ? (error ? 'Reintentar' : 'Buscar actualizaciones') : 'Descargar actualización';
  }

  async function check(manual) {
    if (busy() || phase === 'ready') return;
    phase = 'checking';
    error = '';
    refresh();
    try {
      release = await api.check();
      phase = release ? 'available' : 'current';
    } catch (err) {
      phase = release ? 'available' : 'idle';
      if (manual || panel()) error = err.message;
    }
    refresh();
  }

  async function run() {
    if (busy()) return;
    if (!release) return check(true);
    error = '';
    if (phase === 'ready') {
      phase = 'installing';
      api.installing = true;
      refresh();
      try {
        await saveBeforeRestart();
        await api.install(release.version);
      } catch (err) {
        api.installing = false;
        phase = 'ready';
        error = err.message;
        refresh();
      }
      return;
    }
    progress = 0;
    phase = 'downloading';
    refresh();
    try {
      await api.download(release.version);
      phase = 'ready';
    } catch (err) {
      phase = 'available';
      error = err.message;
    }
    refresh();
  }

  function open() {
    if (phase === 'installing') return;
    showDialog('Actualizaciones', `<div class="update-panel">
      <div class="update-summary">
        <span class="update-symbol">${icon('export')}</span>
        <div><small>Versión instalada · Trama ${api.version}</small>
          <strong class="update-status" role="status"></strong></div>
      </div>
      <progress max="100" aria-label="Descarga de Trama" hidden></progress>
      <p class="update-description"></p>
      <button type="button" class="update-notes">Ver novedades en GitHub ${icon('external')}</button>
      <p role="alert" class="dialog-error update-error"></p>
      <label class="update-auto"><input type="checkbox" ${automatic ? 'checked' : ''}>Buscar al abrir Trama y cada 6 horas</label>
      <div class="dialog-actions">
        <button type="button" class="button button-subtle update-later" data-action="close-dialog">Cerrar</button>
        <button type="button" class="button button-primary update-action">Buscar actualizaciones</button>
      </div></div>`);
    const el = panel();
    el.querySelector('.update-action').onclick = run;
    el.querySelector('.update-notes').onclick = () => api.notes(release.version).catch(() => toast('No se pudo abrir GitHub.'));
    el.querySelector('input').onchange = event => {
      automatic = event.target.checked;
      try { localStorage.setItem(preference, String(automatic)); }
      catch { toast('La preferencia se aplicará durante esta sesión.'); }
    };
    if (!release) void check(true);
    refresh();
  }

  dialog.addEventListener('cancel', event => {
    if (phase === 'installing') event.preventDefault();
  });
  dialog.addEventListener('click', event => {
    if (phase === 'installing') event.stopImmediatePropagation();
  }, true);
  window.tramaUpdateProgress = value => {
    if (phase !== 'downloading') return;
    progress = value;
    refresh();
  };
  function autoCheck() {
    if (automatic && !api.profile && !panel()) void check(false);
  }
  setTimeout(autoCheck, 3500);
  setInterval(autoCheck, checkEvery);
  return open;
}
