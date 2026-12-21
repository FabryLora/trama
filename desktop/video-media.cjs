const { randomUUID } = require('node:crypto');
const { createReadStream } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');

const extensions = { '.mp4': 'mp4', '.m4v': 'mp4', '.webm': 'webm' };
const contentTypes = { mp4: 'video/mp4', webm: 'video/webm' };

function byteRange(header, size) {
  if (!header) return { start: 0, end: size - 1 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const [, from, to] = match;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(size - 1, Number(to)) : size - 1;
  return start <= end ? { start, end } : null;
}

function createVideoMedia(profile, maxBackupSize) {
  const directory = () => path.join(profile(), 'media');

  async function store(format, write) {
    const root = directory();
    await fs.mkdir(root, { recursive: true });
    const name = `${randomUUID()}.${format}`;
    await write(path.join(root, name));
    return `media/${name}`;
  }

  return {
    async copy(source) {
      if (typeof source !== 'string' || !path.isAbsolute(source)) throw new Error('Elegí un video de tu equipo.');
      const format = extensions[path.extname(source).toLowerCase()];
      if (!format || !(await fs.stat(source)).isFile()) throw new Error('Usá un video MP4 o WebM.');
      return store(format, (target) => fs.copyFile(source, target, fs.constants.COPYFILE_EXCL));
    },

    async import(data) {
      if (typeof data !== 'string' || data.length > maxBackupSize) throw new Error('El video del respaldo es inválido.');
      const match = /^data:video\/(mp4|webm);base64,([a-z0-9+/]+={0,2})$/i.exec(data);
      if (!match) throw new Error('El video del respaldo es inválido.');
      return store(match[1].toLowerCase(), (target) => fs.writeFile(target, Buffer.from(match[2], 'base64'), { flag: 'wx' }));
    },

    async serve(request, pathname) {
      const match = /^\/media\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\.(mp4|webm))$/.exec(pathname);
      if (!match) return new Response(null, { status: 404 });
      if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
      const filename = path.join(directory(), match[1]);
      const info = await fs.lstat(filename).catch(() => null);
      if (!info?.isFile() || !info.size) return new Response(null, { status: 404 });

      const range = request.headers.get('range');
      const bounds = byteRange(range, info.size);
      const headers = { 'Content-Type': contentTypes[match[2]], 'Accept-Ranges': 'bytes' };
      if (!bounds) {
        headers['Content-Range'] = `bytes */${info.size}`;
        return new Response(null, { status: 416, headers });
      }
      const { start, end } = bounds;
      headers['Content-Length'] = String(end - start + 1);
      if (range) headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
      const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(filename, { start, end, signal: request.signal }));
      return new Response(body, { status: range ? 206 : 200, headers });
    },
  };
}

module.exports = { createVideoMedia };
