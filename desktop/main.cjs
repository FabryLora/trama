const { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, nativeTheme, net, protocol, session, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createCodexImages } = require('./codex-images.cjs');
const { linkPreview } = require('./link-preview.cjs');
const { createVideoMedia } = require('./video-media.cjs');
const { imageFile, findImageFile, saveImage } = require('./image-files.cjs');

const origin = 'trama://app';
const entry = `${origin}/index.html`;
const source = path.join(__dirname, '..', 'src');
const maxBackupSize = 128 * 1024 * 1024;
const videoMedia = createVideoMedia(() => app.getPath('userData'), maxBackupSize);
let win;
let writes = Promise.resolve();
let queuedWrite;
let snapshotPending = true;
let recovering = false;
const codexImages = createCodexImages({ nativeImage, openExternal: (url) => shell.openExternal(url) });

app.setName('Trama');
protocol.registerSchemesAsPrivileged([
  { scheme: 'trama', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

function statePath() {
  return path.join(app.getPath('userData'), 'tableros.json');
}

function titleBarColors(dark, scale = 1) {
  return { color: dark ? '#202023' : '#fffefd', symbolColor: dark ? '#e7dcd0' : '#514a41', height: Math.round(49 * scale) };
}

function handle(channel, run) {
  ipcMain.handle(channel, (event, ...args) => {
    if (event.senderFrame?.url !== entry || event.sender !== win?.webContents) {
      throw new Error('Solicitud fuera de la ventana principal.');
    }
    return run(...args);
  });
}

function registerHandlers() {
  handle('trama:codex-catalog', () => codexImages.catalog());
  handle('trama:codex-connect', () => codexImages.connect());
  handle('trama:codex-cancel-login', () => codexImages.cancelLogin());
  handle('trama:codex-image', (request) => codexImages.generate(request));
  handle('trama:codex-cancel-image', (id) => codexImages.cancel(id));
  handle('trama:store-video', (filename) => videoMedia.copy(filename));
  handle('trama:import-video', (data) => videoMedia.import(data));
  handle('trama:image-source', imageFile);
  handle('trama:save-image', (src, title) => saveImage(win, dialog, app.getPath('downloads'), src, title));
  handle('trama:locate-image', async (files, reveal) => {
    const filename = await findImageFile(files);
    if (filename && reveal) shell.showItemInFolder(filename);
    return Boolean(filename);
  });
  handle('trama:load', async (backup = false) => {
    const filename = statePath();
    try {
      return await fs.readFile(backup ? filename + '.bak' : filename, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  });

  handle('trama:save', (data, restore = false) => {
    // Keep the newest edit while a previous snapshot is still being written.
    if (queuedWrite) {
      queuedWrite.data = data;
      return queuedWrite.promise;
    }
    const job = { data };
    queuedWrite = job;
    const write = async () => {
      queuedWrite = null;
      if (restore) recovering = true;
      const filename = statePath();
      await fs.mkdir(path.dirname(filename), { recursive: true });
      await fs.writeFile(filename + '.tmp', job.data, 'utf8');
      if (snapshotPending) {
        // Preserve the previous session once. Never rotate a damaged file into the backup.
        const destination = recovering ? filename + '.damaged-' + Date.now() : filename + '.bak';
        try {
          await fs.copyFile(filename, destination + '.tmp');
          await fs.rename(destination + '.tmp', destination);
          snapshotPending = false;
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          if (recovering) snapshotPending = false;
        }
      }
      await fs.rename(filename + '.tmp', filename);
    };
    job.promise = writes.then(write);
    writes = job.promise.catch(() => {});
    return job.promise;
  });

  handle('trama:export', async (data, name) => {
    const safeName = name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 72) || 'Trama';
    const result = await dialog.showSaveDialog(win, {
      title: 'Exportar tablero de Trama',
      defaultPath: path.join(app.getPath('documents'), `${safeName}.trama.json`),
      filters: [{ name: 'Tablero de Trama', extensions: ['json'] }],
    });
    if (result.canceled) return false;
    await fs.writeFile(result.filePath, data, 'utf8');
    return true;
  });

  handle('trama:import', async () => {
    const result = await dialog.showOpenDialog(win, {
      title: 'Importar tableros de Trama',
      filters: [{ name: 'Tableros de Trama', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (result.canceled) return null;
    const [filename] = result.filePaths;
    if ((await fs.stat(filename)).size > maxBackupSize) throw new Error('El archivo supera los 128 MB.');
    return fs.readFile(filename, 'utf8');
  });

  handle('trama:link-preview', linkPreview);
  handle('trama:open-link', async (value) => {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error('El enlace debe usar HTTP o HTTPS.');
    await shell.openExternal(url.href);
  });

  handle('trama:copy-tasks', (value) => {
    if (typeof value !== 'string' || value.length > 6000000) throw new Error('Lista inválida.');
    clipboard.writeText(value);
  });

  handle('trama:copy-code', (value) => {
    if (typeof value !== 'string' || value.length > 30000) throw new Error('Texto inválido.');
    clipboard.writeText(value);
  });

  handle('trama:copy-color', (value) => {
    if (!/^#[a-f\d]{6}$/i.test(value)) throw new Error('Código de color inválido.');
    clipboard.writeText(value);
  });

  handle('trama:set-theme', (theme, scale = 1) => {
    if (!['dark', 'light', 'system'].includes(theme) || ![1, 1.15, 1.3, 1.5].includes(scale)) {
      throw new Error('Preferencia de apariencia inválida.');
    }
    nativeTheme.themeSource = theme;
    const dark = nativeTheme.shouldUseDarkColors;
    win.setTitleBarOverlay(titleBarColors(dark, scale));
    win.setBackgroundColor(dark ? '#18181b' : '#f7f6f4');
  });
}

function createWindow() {
  const dark = nativeTheme.shouldUseDarkColors;
  win = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 820,
    minHeight: 600,
    show: false,
    backgroundColor: dark ? '#18181b' : '#f7f6f4',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBarColors(dark),
    icon: path.join(source, 'assets', 'trama.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  win.loadURL(entry);
}

if (!app.isPackaged && process.env.TRAMA_TEST_PROFILE) {
  app.setPath('userData', path.resolve(process.env.TRAMA_TEST_PROFILE));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    protocol.handle('trama', (request) => {
      const url = new URL(request.url);
      if (url.host !== 'app') return new Response(null, { status: 404 });
      if (url.pathname.startsWith('/media/')) return videoMedia.serve(request, url.pathname);
      const filename = path.resolve(source, `.${decodeURIComponent(url.pathname)}`);
      if (!filename.startsWith(`${source}${path.sep}`)) {
        return new Response(null, { status: 404 });
      }
      return net.fetch(pathToFileURL(filename).href);
    });
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setSpellCheckerLanguages(['es']);
    registerHandlers();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
  let shutdownStarted = false;
  let mayQuit = false;
  app.on('before-quit', (event) => {
    if (mayQuit) return;
    event.preventDefault();
    if (shutdownStarted) return;
    shutdownStarted = true;
    codexImages.close();
    writes.finally(() => {
      mayQuit = true;
      app.quit();
    });
  });
}
