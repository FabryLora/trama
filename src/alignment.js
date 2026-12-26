// Use the bounding box of the selection so snapping never changes distances inside a group.
export function alignment(moving, targets) {
  const left = Math.min(...moving.map(r => r.x));
  const top = Math.min(...moving.map(r => r.y));
  const width = Math.max(...moving.map(r => r.x + r.width)) - left;
  const height = Math.max(...moving.map(r => r.y + r.height)) - top;
  function axis(start, size, cross, extent, key, dim, other, span) {
    const options = targets.flatMap(t => [0, .5, 1].map(ratio => ({
      point: t[key] + t[dim] * ratio, center: ratio === .5,
      from: t[other], to: t[other] + t[span],
    })));
    return (delta, tolerance) => {
      let best;
      for (const ratio of [0, .5, 1]) {
        const position = start + delta + size * ratio;
        for (const target of options) {
          if (target.center !== (ratio === .5)) continue;
          const diff = target.point - position;
          const distance = Math.abs(diff);
          if (distance > tolerance || (best && best.distance <= distance)) continue;
          best = { ...target, distance, delta: Math.round(delta + diff), cross, extent };
        }
      }
      return best;
    };
  }
  const horizontal = axis(left,width,top,height,'x','width','y','height');
  const vertical = axis(top,height,left,width,'y','height','x','width');
  return (dx,dy,zoom) => {
    const x = horizontal(dx,6/zoom), y = vertical(dy,6/zoom);
    return { dx:x?.delta ?? dx, dy:y?.delta ?? dy, x, y };
  };
}

export function showGuides(stage, result, zoom) {
  for (const key of ['x','y']) {
    const guide = result?.[key];
    let el = stage.querySelector('.alignment-' + key);
    if (!guide) { el?.remove(); continue; }
    if (!el) {
      el = document.createElement('i');
      el.className = 'alignment-guide alignment-' + key;
      stage.append(el);
    }
    const vertical = key === 'x';
    const cross = guide.cross + (vertical ? result.dy : result.dx);
    const from = Math.min(cross,guide.from) - 10/zoom;
    const to = Math.max(cross + guide.extent,guide.to) + 10/zoom;
    Object.assign(el.style, {
      left: (vertical ? guide.point : from) + 'px',
      top: (vertical ? from : guide.point) + 'px',
      width: (vertical ? 1.4/zoom : to-from) + 'px',
      height: (vertical ? to-from : 1.4/zoom) + 'px',
    });
  }
}
