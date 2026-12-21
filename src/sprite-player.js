import { mediaURL } from './media.js';
import { icon } from './icons.js';
import { cutFrames, sourcePixels } from './sprite-cuts.js';
import { advanceFrame } from './sprite-preview.js';

// One repaint for all the players that are due. Sleep between frames, and
// advance from elapsed time so a delayed frame never causes a burst of draws.
const running = new Set();
let timer = 0, animation = 0;
function schedule() {
  clearTimeout(timer);
  if (animation || !running.size || document.hidden) return;
  let due = Infinity;
  for (const clock of running) due = Math.min(due, clock.next);
  const delay = due - performance.now();
  if (delay > 12) timer = setTimeout(schedule, delay - 8);
  else animation = requestAnimationFrame(tick);
}
function tick() {
  const now = performance.now();
  for (const clock of running) {
    if (clock.next > now + 1) continue;
    const steps = 1 + Math.floor((now + 1 - clock.next) / clock.period);
    clock.next += steps * clock.period;
    clock.advance(steps);
  }
  animation = 0;
  schedule();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cancelAnimationFrame(animation);
    animation = 0;
  }
  const now = performance.now();
  for (const clock of running) clock.next = now + clock.period;
  schedule();
});

export function playerMarkup() {
  return `<div class="sprite-display checkers"><canvas aria-label="Vista previa de la animación"></canvas></div>
    <div class="sprite-transport">
      <button type="button" data-sprite="prev" aria-label="Cuadro anterior" title="Cuadro anterior">${icon('previous')}</button>
      <button type="button" data-sprite="play" aria-label="Reproducir">${icon('play')}</button>
      <button type="button" data-sprite="next" aria-label="Cuadro siguiente" title="Cuadro siguiente">${icon('chevron')}</button>
      <output></output>
    </div>
    <input type="range" min="1" max="1" value="1" class="sprite-seek" aria-label="Cuadro actual">`;
}

export function createPlayer(root, image, frames, settings, onFrame, previous) {
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const seek = root.querySelector('.sprite-seek');
  const output = root.querySelector('output');
  const play = root.querySelector('[data-sprite=play]');
  const first = Math.min(frames.length, settings.start) - 1;
  const last = Math.max(first, Math.min(frames.length, settings.end || frames.length) - 1);
  const active = frames.slice(first, last + 1);
  const w = Math.max(...active.map(f => f.w));
  const h = Math.max(...active.map(f => f.h));
  const ratio = Math.min(1, 1024 / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * ratio));
  canvas.height = Math.max(1, Math.round(h * ratio));
  ctx.imageSmoothingEnabled = settings.smooth;
  canvas.style.imageRendering = settings.smooth ? 'auto' : 'pixelated';
  seek.min = first + 1;
  seek.max = last + 1;
  let index = Math.max(first, Math.min(last, previous?.index ?? first));
  let playing = false, visible = false, direction = previous?.direction ?? 1;
  function draw() {
    const frame = frames[index];
    const x = Math.round((w - frame.w) * ratio / 2);
    const y = Math.round((h - frame.h) * ratio / (settings.pivot === 'bottom' ? 1 : 2));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, x, y,
      Math.max(1, Math.round(frame.w * ratio)), Math.max(1, Math.round(frame.h * ratio)));
    output.value = (index + 1) + ' / ' + (last + 1);
    seek.value = index + 1;
    onFrame?.(index);
  }
  const clock = {
    period: 1000 / settings.fps,
    advance(steps) {
      const frame = advanceFrame(index, direction, first, last, settings.playback, steps);
      direction = frame.direction;
      if (index !== frame.index) {
        index = frame.index;
        draw();
      }
      if (frame.stopped) setPlaying(false);
    },
  };
  function updateClock() {
    if (visible && playing) {
      clock.next = performance.now() + clock.period;
      // Let looping cards at the same FPS share a layout and paint. One-shot
      // animations and slow playback always get a full initial frame.
      if (settings.playback !== 'once' && settings.fps >= 10) {
        for (const other of running) {
          if (other.period === clock.period) { clock.next = other.next; break; }
        }
      }
      running.add(clock);
    } else running.delete(clock);
    schedule();
  }
  function setPlaying(value, resume = false) {
    playing = value && first !== last;
    if (!resume && playing && index === last && settings.playback === 'once') {
      index = first;
      draw();
    }
    play.title = playing ? 'Pausar' : 'Reproducir';
    play.setAttribute('aria-label', play.title);
    play.innerHTML = icon(playing ? 'pause' : 'play');
    updateClock();
  }
  function jump(next) {
    setPlaying(false);
    index = Math.max(first, Math.min(last, next));
    direction = 1;
    draw();
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateClock();
  });
  observer.observe(canvas);
  const prev = root.querySelector('[data-sprite=prev]');
  const next = root.querySelector('[data-sprite=next]');
  for (const control of [prev, next, play, seek]) control.disabled = first === last;
  prev.onclick = () => jump(index === first ? last : index - 1);
  next.onclick = () => jump(index === last ? first : index + 1);
  play.onclick = () => setPlaying(!playing);
  seek.oninput = () => jump(seek.valueAsNumber - 1);
  draw();
  setPlaying(previous?.playing ?? true, true);
  return {
    jump, toggle: () => play.click(), step: delta => (delta > 0 ? next : prev).click(),
    state: () => ({ index, playing, direction }),
    destroy() {
      playing = false;
      observer.disconnect();
      updateClock();
      prev.onclick = next.onclick = play.onclick = seek.oninput = null;
    },
  };
}

const players = new Map();
const positions = new WeakMap();
const pending = new Set();
let worker, busy = false, zoom = 1;

function dispose(entry) {
  if (entry.player) positions.set(entry.settings, entry.player.state());
  entry.player?.destroy();
  entry.image?.close?.();
  sizes.unobserve(entry.display);
  clearTimeout(entry.resizeTimer);
  pending.delete(entry);
  players.delete(entry.id);
}

async function prepare(entry, width, height) {
  const { url, settings } = entry;
  try {
    worker ??= new Worker(new URL('./sprite-worker.js', import.meta.url), { type: 'module' });
    return await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data);
      worker.onerror = reject;
      worker.postMessage({ url, settings, width, height });
    });
  } catch (error) {
    worker?.terminate();
    worker = null;
    console.warn('Vista previa de sprites sin worker', error);
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = url;
    await image.decode();
    const frames = cutFrames(image.naturalWidth, image.naturalHeight, settings, () => sourcePixels(image));
    if (!frames.length) throw new Error('Sin cuadros');
    return { image, frames };
  }
}

// Decode one full sheet at a time. Pending resizes coalesce, and detached
// cards never keep an atlas or get reattached by a late worker response.
async function drain() {
  if (busy) return;
  busy = true;
  try {
    for (const entry of pending) {
      pending.delete(entry);
      const { host, settings, width, height } = entry;
      if (!host.isConnected) continue;
      try {
        const { image, frames } = await prepare(entry, width, height);
        if (!host.isConnected || players.get(entry.id) !== entry) {
          image.close?.();
          continue;
        }
        const before = entry.player?.state() ?? positions.get(settings);
        entry.player?.destroy();
        entry.image?.close?.();
        entry.image = image;
        entry.player = createPlayer(host, image, frames, settings, null, before);
      } catch (error) {
        console.error(error);
        if (!entry.player && host.isConnected) {
          dispose(entry);
          host.textContent = 'No se pudo leer la animación. Revisá el corte o cambiá la imagen.';
        }
      }
    }
  } finally {
    busy = false;
    worker?.terminate();
    worker = null;
  }
}

function resize(entry) {
  // The board zoom is a CSS transform, so ResizeObserver alone cannot see it.
  const pixels = devicePixelRatio * zoom;
  const scaled = value => Math.min(1024, Math.max(1, Math.ceil(value * pixels)));
  const width = scaled(entry.display.clientWidth), height = scaled(entry.display.clientHeight);
  clearTimeout(entry.resizeTimer);
  if (entry.width === width && entry.height === height) return;
  const enqueue = () => {
    if (players.get(entry.id) !== entry) return;
    entry.width = width;
    entry.height = height;
    pending.add(entry);
    void drain();
  };
  if (entry.width) entry.resizeTimer = setTimeout(enqueue, 180);
  else enqueue();
}
const sizes = new ResizeObserver(entries => {
  for (const { target } of entries) {
    const entry = players.get(target.closest('[data-card]')?.dataset.card);
    if (entry?.display === target) resize(entry);
  }
});
export function setSpriteZoom(scale) {
  if (scale === zoom) return;
  zoom = scale;
  for (const entry of players.values()) if (entry.width) resize(entry);
}

export function mountSprites(stage, board) {
  const visible = new Set();
  for (const card of board?.cards || []) {
    if (card.type !== 'spritesheet' || !card.src) continue;
    const host = stage.querySelector('[data-card="' + CSS.escape(card.id) + '"] .sprite-player');
    if (!host) continue;
    visible.add(card.id);
    const existing = players.get(card.id);
    const url = mediaURL(card.src);
    if (existing?.settings === card.slice && existing.url === url) {
      if (host !== existing.host) host.replaceWith(existing.host);
      continue;
    }
    if (existing) dispose(existing);
    const display = host.querySelector('.sprite-display');
    players.set(card.id, { id: card.id, settings: card.slice, host, display, url });
    sizes.observe(display);
  }
  for (const entry of players.values()) if (!visible.has(entry.id)) dispose(entry);
}
