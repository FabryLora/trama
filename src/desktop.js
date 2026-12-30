// Initialize the native bridge before loading preferences and the workspace.
{
  const { invoke, convertFileSrc } = window.__TAURI__.core;
  const call = (op, data = {}) => invoke('call', { op, data }).catch(error => { throw new Error(String(error)); });
  const { root, prefs, version, updated, profile } = await call('init');
  document.documentElement.classList.add('native-window');
  if (prefs && !localStorage.getItem('trama.settingsImported')) {
    for (const [key, value] of Object.entries(prefs)) {
      if (key.startsWith('trama') && localStorage.getItem(key) === null) localStorage.setItem(key, value);
    }
    localStorage.setItem('trama.settingsImported', 'true');
  }
  const mediaURL = src => convertFileSrc(root + '\\' + src.replaceAll('/', '\\'));
  const copy = text => call('copy', { text });
  const put = src => call('store', { src });
  const updates = {
    version, updated, profile, installing: false,
    check: () => call('updateCheck'),
    download: version => call('updateDownload', { version }),
    install: version => call('updateApply', { version }),
    ready: () => call('updateReady'),
    startFailed: () => call('finish'),
    notes: version => call('releaseNotes', { version }),
  };
  window.trama = {
    updates,
    load: async backup => {
      const value = await call('load', { backup: Boolean(backup) });
      return value ? JSON.stringify(value) : null;
    },
    saveRows: (patch, restore) => call('save', { patch, restore }),
    export: (text, name) => call('export', { text, name }),
    import: () => call('import'),
    onClosing: handler => {
      let closing = false;
      window.tramaClose = async () => {
        if (closing || updates.installing) return;
        closing = true;
        try { await handler(); await call('finish'); }
        catch (error) {
          console.error(error);
          if (confirm('Falló el guardado. ¿Querés cerrar y descartar los cambios pendientes?')) await call('finish');
        } finally { closing = false; }
      };
    },
    mediaURL,
    storeImage: put,
    importMedia: put,
    embed: src => call('embed', { src }),
    async imageSource(file) {
      if (file.tramaSource) return file.tramaSource;
      const host = window.chrome?.webview;
      if (!host?.postMessageWithAdditionalObjects) return null;
      return new Promise(resolve => {
        const id = crypto.randomUUID();
        function receive({ data }) {
          if (data?.tramaFile === id) finish(data.source);
        }
        function finish(source) {
          host.removeEventListener('message', receive);
          clearTimeout(timeout);
          resolve(source || null);
        }
        const timeout = setTimeout(finish, 400);
        host.addEventListener('message', receive);
        try { host.postMessageWithAdditionalObjects('trama-file:' + id, [file]); }
        catch { finish(); }
      });
    },
    saveImage: (src, title) => call('saveImage', { src, title }),
    locateImage: (files, reveal) => call('locate', { files, reveal }),
    chooseFolder: () => call('chooseFolder'),
    openFolder: path => call('openFolder', { path }),
    async chooseMedia(kind, multiple) {
      const selected = await call('pick', { kind, multiple });
      const result = [];
      for (const item of selected) {
        if (item.media) { result.push(item); continue; }
        const response = await fetch(convertFileSrc(item.source.path));
        if (!response.ok) throw new Error('No se pudo abrir la imagen seleccionada.');
        const file = new File([await response.blob()], item.name, { type: item.mime });
        file.tramaSource = item.source;
        result.push(file);
      }
      return result;
    },
    async storeMedia(file) {
      const extension = file.name.split('.').pop().toLowerCase();
      const name = crypto.randomUUID() + '.' + (extension === 'm4v' ? 'mp4' : extension);
      const size = 2 * 1024 * 1024;
      for (let i = 0; i < file.size; i += size) {
        const headers = { 'x-trama-media': name };
        if (i + size >= file.size) headers['x-trama-final'] = '1';
        await invoke('media_chunk', await file.slice(i, i + size).arrayBuffer(), { headers });
      }
      return 'media/' + name;
    },
    async linkPreview(url) {
      const value = await call('preview', { url });
      if (value?.image?.encoded) value.image.bytes = Uint8Array.fromBase64(value.image.encoded);
      return value;
    },
    openLink: url => call('link', { url }),
    copyTasks: copy, copyColor: copy, copyCode: copy,
    setTheme: theme => call('theme', { theme }),
    mcp: (op, data = {}) => call(op, data),
    localModels: () => call('localModels'),
    askBoard: data => call('askBoard', data),
    planBoard: data => call('planBoard', data),
    cancelPlan: id => call('cancelPlan', { id }),
    codexCatalog: () => call('catalog'),
    codexConnect: () => call('connect'),
    codexCancelLogin: () => call('cancelLogin'),
    codexCancelImage: id => call('cancel', { id }),
    codexImage: async args => {
      const response = await call('generate', args);
      response.src = await put(response.src);
      return response;
    },
  };
}
await import('./app.js');
