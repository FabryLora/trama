// All map geometry uses board coordinates, including negative positions.
export function mapProjection(cards, view, width, height, padding = 9) {
  let left = view.x, top = view.y, right = left + view.width, bottom = top + view.height;
  for (const box of cards) {
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  const scale = Math.min((width - padding * 2) / (right - left), (height - padding * 2) / (bottom - top));
  const dx = (width - (left + right) * scale) / 2;
  const dy = (height - (top + bottom) * scale) / 2;
  return {
    scale,
    project: (x, y) => ({ x: dx + x * scale, y: dy + y * scale }),
    unproject: (x, y) => ({ x: (x - dx) / scale, y: (y - dy) / scale }),
    bounds: { left, top, right, bottom },
  };
}

export function canvasMap(canvas, readView, center, zoomBy) {
  const ctx = canvas.getContext('2d');
  let projection, frame, drag;
  function draw() {
    frame = null;
    if (!canvas.offsetWidth || !canvas.offsetHeight) return;
    const { cards, view, connections } = readView();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpi = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * dpi) || canvas.height !== Math.round(h * dpi)) {
      canvas.width = Math.round(w * dpi);
      canvas.height = Math.round(h * dpi);
    }
    ctx.setTransform(dpi, 0, 0, dpi, 0, 0);
    ctx.clearRect(0, 0, w, h);
    projection = drag?.projection || mapProjection(cards, view, w, h);
    const { project, scale } = projection;
    const style = getComputedStyle(canvas);
    const accent = style.getPropertyValue('--accent');
    const normal = style.color;
    const ends = new Map();
    if (connections.length) {
      for (const item of cards) ends.set(item.id, project(item.x + item.width / 2, item.y + item.height / 2));
      ctx.beginPath();
      for (const { from, to } of connections) {
        const a = ends.get(from), b = ends.get(to);
        if (a && b) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
      }
      ctx.strokeStyle = style.getPropertyValue('--border-strong');
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    for (const item of cards) {
      const p = project(item.x, item.y);
      ctx.fillStyle = item.selected ? accent : item.color || normal;
      ctx.fillRect(p.x, p.y, Math.max(2, item.width * scale), Math.max(2, item.height * scale));
    }
    const visible = project(view.x, view.y);
    const width = Math.max(1, view.width * scale), height = Math.max(1, view.height * scale);
    ctx.fillStyle = ctx.strokeStyle = accent;
    ctx.globalAlpha = .1;
    ctx.fillRect(visible.x, visible.y, width, height);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(visible.x, visible.y, width, height);
  }

  function refresh() {
    if (!frame && !canvas.closest('[hidden]')) frame = requestAnimationFrame(draw);
  }
  function at(event) {
    const rect = canvas.getBoundingClientRect();
    return projection.unproject((event.clientX - rect.left) * canvas.clientWidth / rect.width,
      (event.clientY - rect.top) * canvas.clientHeight / rect.height);
  }
  canvas.onpointerdown = event => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    draw();
    const p = at(event), { view } = readView();
    const x = view.x + view.width / 2, y = view.y + view.height / 2;
    const inside = Math.abs(p.x - x) <= view.width / 2 && Math.abs(p.y - y) <= view.height / 2;
    drag = { id: event.pointerId, projection, dx: inside ? x - p.x : 0, dy: inside ? y - p.y : 0, start: p };
    canvas.setPointerCapture(event.pointerId);
    if (!inside) center(p.x, p.y);
  };
  canvas.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    const p = at(event);
    if (p.x !== drag.start.x || p.y !== drag.start.y) drag.moved = true;
    center(p.x + drag.dx, p.y + drag.dy);
  };
  canvas.onpointerup = event => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved) center(drag.start.x, drag.start.y);
    canvas.releasePointerCapture(event.pointerId);
    drag = null;
    refresh();
  };
  canvas.onlostpointercapture = () => { drag = null; refresh(); };
  canvas.onkeydown = event => {
    const keys = { ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1] };
    if (event.altKey || !Object.hasOwn(keys,event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const { view } = readView(), [dx,dy] = keys[event.key];
    center(view.x + view.width * (.5 + dx / 4), view.y + view.height * (.5 + dy / 4));
  };
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  new ResizeObserver(refresh).observe(canvas);
  return refresh;
}
