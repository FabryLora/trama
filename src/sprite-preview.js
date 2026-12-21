// Fit each frame to the displayed area. Pack only the selected playback range.
// Keep original coordinates for cutting so padding and irregular auto cuts survive.
export function previewPlan(frames, settings, width, height) {
  const first = Math.min(settings.start, frames.length) - 1;
  const last = Math.max(first, Math.min(settings.end || frames.length, frames.length) - 1);
  const active = frames.slice(first, last + 1);
  const w = Math.max(...active.map(f => f.w)), h = Math.max(...active.map(f => f.h));
  const scale = Math.min(1, 1024 / Math.max(w, h), width / w, height / h);
  const cellW = Math.max(1, Math.round(w * scale));
  const cellH = Math.max(1, Math.round(h * scale));
  // Avoid large padded atlases for sparse sheets. Those can use the source directly.
  const columns = Math.min(Math.floor(4096 / cellW), Math.ceil(Math.sqrt(active.length * cellH / cellW)), active.length);
  const rows = Math.ceil(active.length / columns);
  if (rows * cellH > 4096 || columns * cellW * rows * cellH > 8 * 1024 * 1024) return null;
  const cells = active.map((f, i) => {
    const x = (i % columns) * cellW, y = Math.floor(i / columns) * cellH;
    const dw = Math.max(1, Math.round(f.w * scale)), dh = Math.max(1, Math.round(f.h * scale));
    return {
      frame: { x, y, w: cellW, h: cellH },
      dx: x + Math.round((cellW - dw) / 2),
      dy: y + (settings.pivot === 'bottom' ? cellH - dh : Math.round((cellH - dh) / 2)),
      dw, dh,
    };
  });
  return { first, cells, width: columns * cellW, height: rows * cellH };
}

export function advanceFrame(index, direction, first, last, playback, steps) {
  const span = last - first;
  if (!span) return { index: first, direction: 1, stopped: true };
  if (playback === 'once') {
    return { index: Math.min(last, index + steps), direction: 1, stopped: index + steps > last };
  }
  if (playback === 'bounce') {
    const phase = ((direction < 0 ? 2 * span - (index - first) : index - first) + steps) % (2 * span);
    return { index: first + Math.min(phase, 2 * span - phase), direction: phase >= span ? -1 : 1 };
  }
  return { index: first + (index - first + steps) % (span + 1), direction: 1 };
}
