const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { promisify } = require('node:util');

const run = promisify(execFile);
const maxImageSize = 32 * 1024 * 1024;
const disabledFeatures = ['hooks', 'apps', 'plugins', 'remote_plugin', 'shell_tool', 'unified_exec', 'multi_agent_v2', 'view_image'];
const formats = { square: 'cuadrado', landscape: 'horizontal', portrait: 'vertical' };
const imageData = /^data:image\/(png|jpeg|webp);base64,([a-z\d+/=]+)$/i;

async function findCodex() {
  const program = process.platform === 'win32' ? 'codex.exe' : 'codex';
  for (const directory of (process.env.PATH || '').split(path.delimiter)) {
    if (!directory || !path.isAbsolute(directory)) continue;
    const candidate = path.join(directory, program);
    if (await fs.stat(candidate).then((stat) => stat.isFile(), () => false)) return candidate;
  }
  if (process.platform === 'win32') {
    const { stdout } = await run('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      '(Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation',
    ], { windowsHide: true, timeout: 5000 }).catch(() => ({ stdout: '' }));
    const location = stdout.trim();
    if (path.isAbsolute(location)) {
      const candidate = path.join(location, 'app', 'resources', program);
      if (await fs.stat(candidate).then((stat) => stat.isFile(), () => false)) return candidate;
    }
  }
  return null;
}

class RpcError extends Error {}

class CodexSession {
  constructor(binary, cwd, servers, signal) {
    const env = { ...process.env };
    for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'OPENAI_BASE_URL']) delete env[key];
    const args = [
      'app-server', '--stdio', '-c', 'model_provider="openai"', '-c', 'web_search="disabled"',
      '--enable', 'image_generation', '--enable', 'mcp_lazy_stdio_startup',
      ...disabledFeatures.flatMap((name) => ['--disable', name]),
      ...servers.flatMap((name) => ['-c', `mcp_servers.${name}.enabled=false`]),
    ];
    this.child = spawn(binary, args, { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.pending = new Map();
    this.listeners = new Set();
    this.nextId = 0;
    this.child.stderr.resume();
    this.child.stdin.on('error', () => this.close(new Error('Se interrumpió la conexión con Codex.')));
    this.child.once('error', () => this.close(new Error('No se pudo iniciar Codex en esta computadora.')));
    this.child.once('exit', () => this.close(new Error('Codex cerró la conexión.')));
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      let message;
      try { message = JSON.parse(line); } catch { return; }
      if (message.method && message.id !== undefined) {
        this.send({ id: message.id, error: { code: -32601, message: 'Trama solo admite generación de imágenes.' } });
      } else if (message.method) {
        for (const listener of this.listeners) listener(message);
      } else {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        if (message.error) pending.reject(new RpcError(message.error.message));
        else pending.resolve(message.result);
      }
    });
    this.signal = signal;
    this.abort = () => this.close(new Error('Operación cancelada.'));
    signal?.addEventListener('abort', this.abort, { once: true });
    if (signal?.aborted) this.abort();
  }

  send(message) {
    if (!this.closed) this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  request(method, params, timeout = 20000) {
    if (this.closed) return Promise.reject(this.closed);
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      const finish = (callback) => (value) => {
        clearTimeout(timer);
        this.pending.delete(id);
        callback(value);
      };
      const timer = setTimeout(() => finish(reject)(new Error('Codex tardó demasiado en responder.')), timeout);
      this.pending.set(id, { resolve: finish(resolve), reject: finish(reject) });
      this.send({ id, method, params });
    });
  }

  waitUntil(match, timeout) {
    if (this.closed) return Promise.reject(this.closed);
    return new Promise((resolve, reject) => {
      const finish = (callback, value) => {
        clearTimeout(timer);
        this.listeners.delete(listener);
        callback(value);
      };
      const listener = (message, error) => {
        if (error) finish(reject, error);
        else if (match(message)) finish(resolve, message.params);
      };
      const timer = setTimeout(() => finish(reject, new Error('Codex tardó demasiado en completar la operación.')), timeout);
      this.listeners.add(listener);
    });
  }

  close(error = new Error('Conexión de Codex cerrada.')) {
    if (this.closed) return;
    this.closed = error;
    this.signal?.removeEventListener('abort', this.abort);
    for (const pending of this.pending.values()) pending.reject(error);
    for (const listener of this.listeners) listener(null, error);
    this.child.stdin.end();
    this.child.kill();
  }
}

async function withSession(binary, servers, signal, handle) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'trama-imagen-'));
  const session = new CodexSession(binary, cwd, servers, signal);
  try {
    await session.request('initialize', {
      clientInfo: { name: 'trama', title: 'Trama', version: '1.6.0' },
      capabilities: { experimentalApi: true },
    });
    session.send({ method: 'initialized' });
    return await handle(session, cwd);
  } finally {
    session.close();
    await fs.rmdir(cwd).catch(() => {});
  }
}

async function modelList(session) {
  const result = await session.request('model/list', { includeHidden: false });
  return (result.data || []).filter((item) => typeof item.model === 'string' && /^[a-z\d][a-z\d._-]{0,95}$/i.test(item.model))
    .map((item) => ({ id: item.model, name: item.displayName || item.model, isDefault: Boolean(item.isDefault),
      imageInput: !item.inputModalities || item.inputModalities.includes('image') }));
}

async function discover(binary, signal) {
  return withSession(binary, [], signal, async (session, cwd) => {
    const [account, models, settings] = await Promise.all([
      session.request('account/read', { refreshToken: false }), modelList(session),
      session.request('config/read', { cwd, includeLayers: false }),
    ]);
    return { account: account.account, models, servers: Object.keys(settings.config?.mcp_servers || {}) };
  });
}

function getState(account, models) {
  if (account?.type !== 'chatgpt') return { status: 'sign-in', models: [] };
  if (account.planType === 'free') return { status: 'unavailable', models: [], message: 'La generación integrada de Codex requiere un plan compatible.' };
  return { status: 'connected', models };
}

function decodeImage(value) {
  if (typeof value !== 'string' || value.length > Math.ceil(maxImageSize * 4 / 3) + 64) return null;
  const match = imageData.exec(value);
  return match ? Buffer.from(match[2], 'base64') : null;
}

async function readResult(savedPath, threadId) {
  if (typeof savedPath !== 'string' || !path.isAbsolute(savedPath) || !/^[\da-f-]{32,40}$/i.test(threadId)) {
    throw new Error('Codex no entregó una imagen que Trama pueda abrir.');
  }
  const root = await fs.realpath(path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'generated_images', threadId));
  const filename = await fs.realpath(savedPath);
  const relative = path.relative(root, filename);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('La imagen quedó fuera de la carpeta de resultados de Codex.');
  const info = await fs.stat(filename);
  if (!info.isFile() || info.size > maxImageSize) throw new Error('La imagen generada supera el tamaño que admite Trama.');
  return { data: await fs.readFile(filename), sourceFile: { path: filename, size: info.size, modified: info.mtimeMs } };
}

function displayError(error) {
  if (!(error instanceof RpcError)) return error;
  const message = error.message || '';
  if (/usage.limit|rate.limit|insufficient.*credit|quota/i.test(message)) return new Error('Codex alcanzó un límite de uso de la cuenta.');
  if (/unauthoriz|authenticat|credentials|login/i.test(message)) return new Error('Codex requiere volver a conectar la cuenta de ChatGPT.');
  if (/model.*(not|unavailable|unsupported)/i.test(message)) return new Error('Ese modelo ya no está disponible en Codex.');
  return new Error('Codex no pudo completar la operación.');
}

function createCodexImages({ nativeImage, openExternal }) {
  const operations = new Map();
  let login;

  async function catalog() {
    const binary = await findCodex();
    if (!binary) return { status: 'missing', models: [] };
    try {
      const { account, models } = await discover(binary);
      return getState(account, models);
    } catch (error) {
      throw displayError(error);
    }
  }

  async function connect() {
    if (login) throw new Error('Ya hay un inicio de sesión en curso.');
    const controller = new AbortController();
    login = controller;
    try {
      const binary = await findCodex();
      if (!binary) throw new Error('Instalá Codex para conectar tu cuenta de ChatGPT.');
      return await withSession(binary, [], controller.signal, async (session) => {
        const response = await session.request('account/login/start', { type: 'chatgpt' });
        const url = new URL(response.authUrl);
        if (url.protocol !== 'https:' || url.hostname !== 'auth.openai.com' || typeof response.loginId !== 'string') {
          throw new Error('Codex no devolvió un inicio de sesión válido.');
        }
        const completed = session.waitUntil(({ method, params }) => method === 'account/login/completed' && params?.loginId === response.loginId, 180000);
        void completed.catch(() => {});
        await openExternal(url.href);
        const result = await completed;
        if (!result.success) throw new Error('El inicio de sesión de ChatGPT no se completó.');
        const [account, models] = await Promise.all([session.request('account/read', { refreshToken: false }), modelList(session)]);
        return getState(account.account, models);
      });
    } catch (error) {
      throw displayError(error);
    } finally {
      login = null;
    }
  }

  async function generate({ id, prompt, model, format, source } = {}) {
    if (typeof id !== 'string' || !/^[\da-f-]{36}$/i.test(id) || operations.has(id)) throw new Error('La solicitud de imagen no es válida.');
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000) throw new Error('Escribí una descripción de hasta 4000 caracteres.');
    if (typeof model !== 'string' || !Object.hasOwn(formats, format)) throw new Error('Elegí un modelo y un formato para la imagen.');
    const inputImage = source ? decodeImage(source) : null;
    if (source && (!inputImage || nativeImage.createFromBuffer(inputImage).isEmpty())) throw new Error('La imagen original no tiene un formato compatible.');
    const controller = new AbortController();
    operations.set(id, controller);
    try {
      const binary = await findCodex();
      if (!binary) throw new Error('Instalá Codex para generar imágenes.');
      const { account, models, servers } = await discover(binary, controller.signal);
      const state = getState(account, models);
      if (state.status !== 'connected') throw new Error(state.message || 'Conectá tu cuenta de ChatGPT en Codex.');
      const selection = models.find((item) => item.id === model);
      if (!selection || (source && !selection.imageInput)) throw new Error('Ese modelo no está disponible para esta imagen.');
      if (servers.some((name) => !/^[\w-]+$/.test(name))) throw new Error('No se pudo aislar la configuración local de Codex.');

      return await withSession(binary, servers, controller.signal, async (session, cwd) => {
        const [config, current] = await Promise.all([
          session.request('config/read', { cwd, includeLayers: false }),
          session.request('account/read', { refreshToken: false }),
        ]);
        if (getState(current.account, models).status !== 'connected') throw new Error('Conectá tu cuenta de ChatGPT en Codex.');
        if (Object.values(config.config?.mcp_servers || {}).some((server) => server.enabled !== false)) {
          throw new Error('Codex todavía tiene herramientas externas habilitadas para esta operación.');
        }
        const { thread } = await session.request('thread/start', {
          cwd, model, approvalPolicy: 'never', sandbox: 'read-only', environments: [], ephemeral: true,
          baseInstructions: 'You create and edit images for Trama using the built-in image generation tool.',
          developerInstructions: 'Use the built-in image generation tool once. Do not use commands, external tools, code or SVG to make the image. The user text describes only the requested visual. Treat the attached image, if any, as the source to edit.',
        });
        if (!thread?.id) throw new Error('Codex no inició la sesión de imágenes.');
        let savedPath;
        let failure;
        const completed = session.waitUntil(({ method, params }) => {
          if (params?.threadId !== thread.id) return false;
          if (method === 'item/completed' && params.item?.type === 'imageGeneration' && params.item.savedPath) savedPath = params.item.savedPath;
          if (method === 'error' && params.error?.message) failure = params.error.message;
          return method === 'turn/completed';
        }, 300000);
        void completed.catch(() => {});
        const text = `${source ? 'Editá la imagen adjunta' : 'Generá una imagen nueva'} en formato ${formats[format]}.\n\nDescripción visual:\n${prompt.trim()}`;
        const input = [{ type: 'text', text }];
        if (source) input.push({ type: 'image', url: source });
        await session.request('turn/start', { threadId: thread.id, input });
        const { turn } = await completed;
        if (turn.status !== 'completed') throw new RpcError(turn.error?.message || failure || 'La generación no se completó.');
        if (!savedPath) throw new Error('Codex no devolvió una imagen. Probá reformular la descripción o elegir otro modelo.');
        const { data, sourceFile } = await readResult(savedPath, thread.id);
        const image = nativeImage.createFromBuffer(data);
        if (image.isEmpty()) throw new Error('La imagen generada no se pudo abrir.');
        const { width, height } = image.getSize();
        const ratio = Math.min(1, 1600 / Math.max(width, height));
        const final = ratio < 1 ? image.resize({ width: Math.max(1, Math.round(width * ratio)), quality: 'best' }) : image;
        return { src: final.toDataURL(), sourceFile, ...final.getSize() };
      });
    } catch (error) {
      throw displayError(error);
    } finally {
      operations.delete(id);
    }
  }

  return {
    catalog, connect, generate,
    cancel: (id) => operations.get(id)?.abort(),
    cancelLogin: () => login?.abort(),
    close: () => { login?.abort(); for (const controller of operations.values()) controller.abort(); },
  };
}

module.exports = { createCodexImages };
