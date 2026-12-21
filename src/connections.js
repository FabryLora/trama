import { cardTitle, escapeHTML as html } from './views.js';
import { connectionStyle } from './model.js';

export function renderConnectionLayer(board, boards) {
  const cards = new Map(board.cards.map((card) => [card.id, card]));
  const wires = board.connections.map((edge) => {
    const { from, to } = edge;
    const { color, thickness, tipSize, label: text } = connectionStyle(edge);
    const label = `Flecha de ${cardTitle(cards.get(from), boards)} a ${cardTitle(cards.get(to), boards)}`;
    return `<g class="connection" data-action="select-connection" data-from="${html(from)}" data-to="${html(to)}"
      data-tip-size="${tipSize}" style="--wire-width:${thickness}px;${color ? `--wire-custom:${color}` : ''}"
      role="button" tabindex="0" aria-label="${html(label)}" aria-pressed="false">
      <path class="connection-halo"/><path class="connection-stroke"/><path class="connection-tip"/><path class="connection-hit"/>
      <text class="connection-text" text-anchor="middle">${html(text)}</text>
    </g>`;
  }).join('');
  return `<svg class="connection-layer" aria-label="Conexiones del tablero">
    <defs>
      <marker id="wire-arrow-active" markerWidth="10" markerHeight="10" refX="9" refY="4" orient="auto" markerUnits="userSpaceOnUse">
        <path class="wire-arrow-active" d="M0 0 9 4 0 8Z"/>
      </marker>
    </defs>${wires}<path class="connection-draft" aria-hidden="true"/>
  </svg>`;
}

export function updateConnectionAppearance(wire, edge) {
  const { color, thickness, tipSize, label } = connectionStyle(edge);
  wire.style.setProperty('--wire-custom', color);
  wire.style.setProperty('--wire-width', `${thickness}px`);
  wire.dataset.tipSize = String(tipSize);
  wire.querySelector('.connection-text').textContent = label;
}

function bounds(element) {
  const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = element;
  return { left, top, right: left + width, bottom: top + height, cx: left + width / 2, cy: top + height / 2, width, height };
}

function borderPoint(rect, x, y) {
  const distance = 1 / Math.max(2 * Math.abs(x) / rect.width, 2 * Math.abs(y) / rect.height);
  return `${rect.cx + x * distance} ${rect.cy + y * distance}`;
}

function wirePath(from, to) {
  const overlap = from.left <= to.right && from.right >= to.left && from.top <= to.bottom && from.bottom >= to.top;
  if (overlap) {
    const outer = Math.max(from.right, to.right) + 38;
    const start = from.cy - from.height * .22;
    const end = to.cy + to.height * .22;
    return `M${from.right} ${start}C${outer} ${start} ${outer} ${end} ${to.right} ${end}`;
  }
  const dx = to.cx - from.cx;
  const dy = to.cy - from.cy;
  return `M${borderPoint(from, dx, dy)}L${borderPoint(to, -dx, -dy)}`;
}

export function updateConnectionPaths(stage, elementForCard) {
  const rects = new Map();
  const rect = (id) => {
    if (!rects.has(id)) rects.set(id, bounds(elementForCard(id)));
    return rects.get(id);
  };
  for (const wire of stage.querySelectorAll('.connection')) {
    const path = wirePath(rect(wire.dataset.from), rect(wire.dataset.to));
    for (const line of wire.querySelectorAll('.connection-stroke,.connection-halo,.connection-hit')) line.setAttribute('d', path);
    const line = wire.querySelector('.connection-stroke');
    const length = line.getTotalLength();
    const tip = wire.querySelector('.connection-tip');
    if (length < .1) {
      tip.removeAttribute('d');
      continue;
    }
    const end = line.getPointAtLength(length);
    const previous = line.getPointAtLength(Math.max(0, length - 1));
    const distance = Math.hypot(end.x - previous.x, end.y - previous.y);
    if (distance) {
      const dx = (end.x - previous.x) / distance;
      const dy = (end.y - previous.y) / distance;
      const size = Math.min(length, Number(wire.dataset.tipSize));
      const x = end.x - dx * size;
      const y = end.y - dy * size;
      const half = size * .46;
      tip.setAttribute('d', `M${end.x} ${end.y}L${x - dy * half} ${y + dx * half}L${x + dy * half} ${y - dx * half}Z`);
    }
    const middle = line.getPointAtLength(length / 2);
    const text = wire.querySelector('.connection-text');
    text.setAttribute('x', middle.x);
    text.setAttribute('y', middle.y - 8 - (Number.parseFloat(wire.style.getPropertyValue('--wire-width')) || 2) / 2);
  }
}

export function drawConnectionDraft(stage, source, point) {
  const draft = stage.querySelector('.connection-draft');
  if (!draft) return;
  if (!source || !point) {
    draft.removeAttribute('d');
    return;
  }
  const { right, top } = bounds(source);
  draft.setAttribute('d', `M${right} ${top}L${point.x} ${point.y}`);
}
