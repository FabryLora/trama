export const frameLimit = 4096;

export function spriteSettings(raw = {}) {
  const number = (key, fallback, min = 0, max = 32768) =>
    Number.isFinite(raw?.[key]) ? Math.max(min, Math.min(max, Math.round(raw[key]))) : fallback;
  return {
    mode: ['size','auto'].includes(raw?.mode) ? raw.mode : 'count',
    columns: number('columns', 1, 1), rows: number('rows', 1, 1),
    width: number('width', 32, 1), height: number('height', 32, 1),
    offsetX: number('offsetX', 0), offsetY: number('offsetY', 0),
    gapX: number('gapX', 0), gapY: number('gapY', 0),
    skip: raw?.skip === true, vertical: raw?.vertical === true,
    fps: number('fps', 12, 1, 60),
    start: number('start', 1, 1, frameLimit), end: number('end', 0, 0, frameLimit),
    playback: ['once','bounce'].includes(raw?.playback) ? raw.playback : 'loop',
    pivot: raw?.pivot === 'bottom' ? 'bottom' : 'center',
    smooth: raw?.smooth === true,
  };
}

export function initialSettings(w, h) {
  const side = Math.min(w, h);
  const strip = w % side === 0 && h % side === 0 && Math.max(w, h) / side <= frameLimit;
  return spriteSettings({ columns: strip ? w / side : 1, rows: strip ? h / side : 1,
    width: strip ? side : w, height: strip ? side : h });
}

// Read alpha only for automatic cuts and the optional empty-cell filter.
export function sourcePixels(image) {
  const w = image.naturalWidth ?? image.width, h = image.naturalHeight ?? image.height;
  if (w * h > 16777216) throw new Error('Para esta resolución usá la grilla sin omitir celdas vacías.');
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[i * 4 + 3];
  canvas.width = canvas.height = 0;
  return alpha;
}

function hasPixels(alpha, stride, frame) {
  const { x, y, w, h } = frame;
  for (let row = y; row < y + h; row++) {
    const start = row * stride + x;
    for (let i = start; i < start + w; i++) if (alpha[i]) return true;
  }
  return false;
}

function automatic(w, h, alpha, vertical) {
  // Find connected opaque regions, including pixels that touch diagonally.
  const mask = alpha.slice();
  const stack = new Uint32Array(mask.length);
  const frames = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    mask[i] = 0;
    stack[0] = i;
    let count = 1, left = w, right = 0, top = h, bottom = 0;
    while (count) {
      const pos = stack[--count], x = pos % w, y = Math.floor(pos / w);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (let row = Math.max(0, y - 1); row <= Math.min(h - 1, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(w - 1, x + 1); col++) {
          const next = row * w + col;
          if (!mask[next]) continue;
          mask[next] = 0;
          stack[count++] = next;
        }
      }
    }
    frames.push({ x: left, y: top, w: right - left + 1, h: bottom - top + 1 });
    if (frames.length > frameLimit) throw new Error('Demasiadas regiones. Probá con la grilla.');
  }
  // Cluster overlapping rows before sorting, so uneven sprite heights do not reorder a walk cycle.
  const [cross, size, along] = vertical ? ['x','w','y'] : ['y','h','x'];
  frames.sort((a, b) => a[cross] - b[cross]);
  const rows = [];
  let boundary = -1;
  for (const frame of frames) {
    if (frame[cross] >= boundary) rows.push([]);
    rows.at(-1).push(frame);
    boundary = Math.max(boundary, frame[cross] + frame[size]);
  }
  return rows.flatMap(row => row.sort((a, b) => a[along] - b[along]));
}

export function cutFrames(w, h, settings, getAlpha) {
  const { mode, offsetX, offsetY, gapX, gapY, vertical, skip } = settings;
  if (mode === 'auto') return automatic(w, h, getAlpha(), vertical);
  const availableX = w - offsetX, availableY = h - offsetY;
  let { width, height, columns, rows } = settings;
  if (mode === 'count') {
    width = Math.floor((availableX + gapX) / columns) - gapX;
    height = Math.floor((availableY + gapY) / rows) - gapY;
  } else {
    columns = Math.floor((availableX + gapX) / (width + gapX));
    rows = Math.floor((availableY + gapY) / (height + gapY));
  }
  if (Math.min(width, height, columns, rows) < 1) throw new Error('La grilla no entra en la imagen. Revisá las medidas.');
  if (columns * rows > frameLimit) throw new Error('La grilla admite hasta ' + frameLimit + ' celdas.');
  const alpha = skip && getAlpha();
  const frames = [];
  for (let index = 0; index < columns * rows; index++) {
    const col = vertical ? Math.floor(index / rows) : index % columns;
    const row = vertical ? index % rows : Math.floor(index / columns);
    const frame = { x: offsetX + col * (width + gapX), y: offsetY + row * (height + gapY), w: width, h: height };
    if (!skip || hasPixels(alpha, w, frame)) frames.push(frame);
  }
  return frames;
}
