const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const imageType = /^data:image\/(png|jpeg|webp|gif|avif|bmp);base64,([a-z0-9+/]+={0,2})$/i;
const imageExtension = /\.(png|jpe?g|webp|gif|avif|bmp)$/i;

async function imageFile(filename) {
  if (typeof filename !== 'string' || !path.isAbsolute(filename) || !imageExtension.test(filename)) return null;
  const info = await fs.stat(filename).catch(() => null);
  if (!info?.isFile()) return null;
  return { path: filename, size: info.size, modified: info.mtimeMs };
}

async function findImageFile(files) {
  for (const file of files) {
    const current = await imageFile(file?.path);
    if (current && current.size === file.size && current.modified === file.modified) return current.path;
  }
  return null;
}

async function imageBytes(src) {
  if (src === 'assets/costa.webp' || src === 'assets/materiales.webp') {
    return { type: 'webp', data: await fs.readFile(path.join(__dirname, '..', 'src', src)) };
  }
  const match = typeof src === 'string' && imageType.exec(src);
  if (!match) throw new Error('La imagen no tiene un formato compatible.');
  return { type: match[1].toLowerCase(), data: Buffer.from(match[2], 'base64') };
}

async function saveImage(win, dialog, downloads, src, title) {
  const { type, data } = await imageBytes(src);
  const extensions = type === 'jpeg' ? ['jpg', 'jpeg'] : [type];
  let name = String(title || '').replace(imageExtension, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').slice(0, 100).trim().replace(/[. ]+$/, '');
  if (!name || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) name = 'Imagen de Trama';
  const result = await dialog.showSaveDialog(win, {
    title: 'Guardar imagen',
    defaultPath: path.join(downloads, name + '.' + extensions[0]),
    filters: [{ name: 'Imagen ' + type.toUpperCase(), extensions }],
  });
  if (result.canceled) return null;
  const target = result.filePath;
  if (!extensions.includes(path.extname(target).slice(1).toLowerCase())) {
    throw new Error('La extensión no coincide con el formato de la imagen.');
  }
  const temp = path.join(path.dirname(target), randomUUID() + '.tmp');
  try {
    await fs.writeFile(temp, data, { flag: 'wx' });
    await fs.rename(temp, target);
  } catch (error) {
    await fs.unlink(temp).catch(() => {});
    throw error;
  }
  return imageFile(target);
}

module.exports = { imageFile, findImageFile, saveImage };
