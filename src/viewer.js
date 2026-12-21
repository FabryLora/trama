import { mediaURL } from './media.js';
import { shortcut, shortcutName } from './shortcuts.js';
import { animate, fromBounds, motionEnabled } from './motion.js';

const pageSize = 12;
const viewer = document.getElementById('carousel-viewer');
const stage = viewer.querySelector('.viewer-stage');
const pages = viewer.querySelector('.viewer-pages');
const expandButton = viewer.querySelector('[data-viewer="expand"]');
const caption = document.getElementById('viewer-caption');
const buttons = new Map();
let session;

// Small sets flank the main photo. Larger sets also use the top and bottom edges.
function positions(width, height, count) {
  const rows = count > 6;
  const gap = Math.min(26, height * .035);
  const tw = Math.min(220, width * .165, height * .3);
  const th = Math.min(180, height * (rows ? .16 : .25), width * .17);
  const side = width / 2 - tw / 2;
  const edge = height / 2 - th / 2;
  const main = {
    x: 0, y: 0, w: width - (count ? 2 * (tw + gap) : 0),
    h: height - (rows ? 2 * (th + gap) : 0),
  };
  const slots = [];
  function line(n, horizontal, fixed, spread) {
    for (let i = 0; i < n; i++) {
      const offset = n === 1 ? 0 : (2 * i / (n - 1) - 1) * spread;
      slots.push({ x: horizontal ? offset : fixed, y: horizontal ? fixed : offset, w: tw, h: th });
    }
  }
  if (rows) {
    const perSide = count > 10 ? 2 : 1;
    const rest = count - 2 * perSide;
    line(Math.ceil(rest / 2), true, -edge, side);
    line(perSide, false, side, height * .15);
    line(Math.floor(rest / 2), true, edge, side);
    line(perSide, false, -side, height * .15);
  } else {
    const left = Math.floor(count / 2);
    line(count - left, false, side, (count - left - 1) * height * .16);
    line(left, false, -side, (left - 1) * height * .16);
  }
  return [main, ...slots];
}

function fitPhoto(button) {
  const img = button.firstElementChild;
  const { w, h, x, y } = button.slotBox;
  const ratio = img.naturalWidth ? img.naturalWidth / img.naturalHeight : button.slotBox.ratio;
  const width = Math.min(w, h * ratio);
  const height = width / ratio;
  Object.assign(button.style, {
    left: x - width / 2 + 'px', top: y - height / 2 + 'px',
    width: width + 'px', height: height + 'px',
  });
}

function photo(index) {
  const slide = session.card.slides[index];
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'viewer-photo';
  button.dataset.slide = index;
  const img = new Image();
  img.draggable = false;
  img.alt = slide.title || 'Imagen ' + (index + 1);
  img.onload = () => fitPhoto(button);
  img.src = mediaURL(slide.src);
  button.append(img);
  stage.append(button);
  buttons.set(index, button);
  return button;
}

function collapse(button, center) {
  const first = button.getBoundingClientRect();
  const opacity = getComputedStyle(button).opacity;
  button.getAnimations().forEach(animation => animation.cancel());
  const rect = button.getBoundingClientRect();
  button.inert = true;
  const exit = animate(button, [
    { transform: fromBounds(first, rect), opacity },
    { transform: fromBounds(center, rect), opacity: 0 },
  ], 190, { fill: 'forwards' });
  if (exit) exit.onfinish = () => button.remove();
  else button.remove();
}

function layout(reason) {
  const { card, others, page, solo, origin } = session;
  const start = page * pageSize;
  const visible = [card.current, ...(solo ? [] : others.slice(start, start + pageSize))];
  const bounds = stage.getBoundingClientRect();
  const center = { left: bounds.left + bounds.width / 2, top: bounds.top + bounds.height / 2, width: 0, height: 0 };
  const previous = new Map();
  for (const [index, button] of buttons) {
    if (!visible.includes(index)) {
      if (reason === 'expand') collapse(button, center);
      else button.remove();
      buttons.delete(index);
    } else {
      previous.set(index, button.getBoundingClientRect());
    }
  }
  session.stageSize = [stage.clientWidth, stage.clientHeight];
  const slots = positions(bounds.width, bounds.height, visible.length - 1);
  const entering = reason === 'open';
  visible.forEach((index, i) => {
    const button = buttons.get(index) || photo(index);
    button.getAnimations().forEach(animation => animation.cancel());
    const source = i === 0 && session.getSource();
    const ratio = source?.naturalWidth ? source.naturalWidth / source.naturalHeight : 1;
    button.slotBox = { ratio, ...slots[i], x: slots[i].x + bounds.width / 2, y: slots[i].y + bounds.height / 2 };
    button.classList.toggle('is-main', i === 0);
    button.setAttribute('aria-pressed', String(i === 0));
    button.disabled = !others.length;
    button.title = i || !others.length ? button.firstElementChild.alt : solo ? 'Ver miniaturas' : 'Solo imagen';
    fitPhoto(button);
  });
  if (reason !== 'resize' && motionEnabled()) {
    visible.forEach((index, i) => {
      const button = buttons.get(index);
      const old = previous.get(index);
      const rect = button.getBoundingClientRect();
      const start = old || (entering && !i ? origin : center);
      const transform = fromBounds(start, rect);
      if (old && Math.abs(old.left - rect.left) < .5 && Math.abs(old.top - rect.top) < .5 &&
          Math.abs(old.width - rect.width) < .5) return;
      animate(button, [
        { transform, opacity: old ? 1 : .15 },
        { transform: 'none', opacity: 1 },
      ], entering ? (i ? 490 : 380) : 350, { delay: entering && i ? 85 + i * 16 : 0, fill: 'backwards' });
    });
  }
  const title = card.slides[card.current].title || 'Imagen ' + (card.current + 1);
  if (caption.textContent !== title) {
    caption.textContent = caption.title = title;
    animate(caption, [{ opacity: .25, translate: '0 5px' }, { opacity: 1, translate: 'none' }], 210);
  }
  document.getElementById('viewer-count').textContent = (card.current + 1) + ' / ' + card.slides.length;
  pages.hidden = solo || others.length <= pageSize;
  document.getElementById('viewer-page').textContent = 'Miniaturas ' + (page + 1) + ' / ' + Math.ceil(others.length / pageSize);
  expandButton.setAttribute('aria-pressed', String(solo));
  expandButton.lastElementChild.textContent = solo ? 'Ver miniaturas' : 'Solo imagen';
  viewer.classList.toggle('is-solo', solo);
  if (!viewer.contains(document.activeElement)) {
    viewer.querySelector('[data-viewer="close"]').focus({ preventScroll: true });
  }
}

function choose(index) {
  const { card, others, onSelect } = session;
  const next = (index + card.slides.length) % card.slides.length;
  if (next === card.current) return;
  // Swap only these two slots so the rest stay put while comparing references.
  const slot = others.indexOf(next);
  others[slot] = card.current;
  session.page = Math.floor(slot / pageSize);
  onSelect(next);
  layout('swap');
}

function turnPage(delta) {
  const count = Math.ceil(session.others.length / pageSize);
  if (session.solo || count < 2) return;
  session.page = (session.page + delta + count) % count;
  layout('page');
}

function expand() {
  if (!session.others.length) return;
  session.solo = !session.solo;
  layout('expand');
}

function closeViewer() {
  if (!session || session.closing) return;
  session.closing = true;
  if (session.video && document.fullscreenElement === session.video) void document.exitFullscreen().catch(() => {});
  const main = buttons.get(session.card.current);
  const target = session.getSource()?.getBoundingClientRect() || session.origin;
  const first = main.getBoundingClientRect();
  main.getAnimations().forEach(animation => animation.cancel());
  const box = main.getBoundingClientRect();
  const center = { left: box.left + box.width / 2, top: box.top + box.height / 2, width: 0, height: 0 };
  for (const button of buttons.values()) {
    if (button !== main) collapse(button, center);
  }
  viewer.classList.add('is-closing');
  const exit = animate(main, [
    { transform: fromBounds(first, box) }, { transform: fromBounds(target, box) },
  ], 280, { fill: 'forwards' });
  const finish = () => {
    const source = session.getSource();
    if (session.video && source) source.moveBefore(session.video, source.firstChild);
    viewer.close();
    viewer.classList.remove('is-closing');
    stage.replaceChildren();
    buttons.clear();
    session = null;
    source?.closest('[data-card]')?.focus({ preventScroll: true });
  };
  if (exit) exit.finished.then(finish, finish);
  else finish();
}

export function openViewer(card, getSource, onSelect, kind = 'Carrusel') {
  if (session) return;
  const others = card.slides.map((_, i) => i).filter(i => i !== card.current);
  session = { card, getSource, onSelect, origin: getSource().getBoundingClientRect(), others, page: 0, solo: false };
  for (const button of viewer.querySelectorAll('[data-viewer="previous"],[data-viewer="next"],[data-viewer="expand"]')) {
    button.hidden = !others.length;
  }
  for (const id of ['previous', 'next']) {
    const button = viewer.querySelector('[data-viewer="' + id + '"]');
    button.title = button.getAttribute('aria-label') + ' (' + shortcutName(id) + ')';
  }
  const single = kind !== 'Carrusel';
  document.getElementById('viewer-kind').textContent = kind;
  viewer.setAttribute('aria-label', 'Visor · ' + kind);
  document.getElementById('viewer-count').hidden = single;
  viewer.querySelector('.viewer-label [data-icon]').hidden = single;
  pages.hidden = true;
  viewer.showModal();
  if (kind === 'Video') {
    const player = getSource().querySelector('video');
    const frame = document.createElement('div');
    frame.className = 'viewer-video';
    stage.append(frame);
    // Keep the decoder, playback position, volume and pause state intact.
    frame.moveBefore(player, null);
    session.video = player;
    // WebView2 can promote a native video on the same double click that opens
    // our viewer, even when that click's default action was cancelled.
    const releaseNativeZoom = () => {
      if (document.fullscreenElement === player) void document.exitFullscreen().catch(() => {});
    };
    releaseNativeZoom();
    document.addEventListener('fullscreenchange', releaseNativeZoom, { once: true });
    setTimeout(() => document.removeEventListener('fullscreenchange', releaseNativeZoom), 450);
    buttons.set(0, frame);
    caption.textContent = caption.title = card.slides[0].title || 'Video';
    animate(frame, [{ transform: fromBounds(session.origin, frame.getBoundingClientRect()) }, { transform: 'none' }], 380);
  } else layout('open');
}

viewer.addEventListener('cancel', event => {
  event.preventDefault();
  closeViewer();
});
viewer.addEventListener('click', event => {
  if (!session || session.closing) return;
  const button = event.target.closest('button');
  if (!button) {
    if (event.target === stage || event.target === viewer) closeViewer();
    return;
  }
  const { card } = session;
  switch (button.dataset.viewer) {
    case 'close': closeViewer(); break;
    case 'expand': expand(); break;
    case 'previous': choose(card.current - 1); break;
    case 'next': choose(card.current + 1); break;
    case 'page-back': turnPage(-1); break;
    case 'page-next': turnPage(1); break;
    default: {
      const index = Number(button.dataset.slide);
      if (index === card.current) expand();
      else choose(index);
    }
  }
});
viewer.addEventListener('keydown', event => {
  event.stopPropagation();
  if (!session || session.closing) return;
  if (session.video) return;
  const command = shortcut(event);
  if (command === 'previous' || command === 'next') {
    event.preventDefault();
    choose(session.card.current + (command === 'previous' ? -1 : 1));
    return;
  }
  switch (event.key) {
    case 'PageUp': turnPage(-1); break;
    case 'PageDown': turnPage(1); break;
    case 'Home': choose(0); break;
    case 'End': choose(session.card.slides.length - 1); break;
    case ' ': expand(); break;
    default: return;
  }
  event.preventDefault();
});
new ResizeObserver(() => {
  if (!session || session.video || session.closing || !stage.clientWidth) return;
  if (session.stageSize[0] !== stage.clientWidth || session.stageSize[1] !== stage.clientHeight) layout('resize');
}).observe(stage);
