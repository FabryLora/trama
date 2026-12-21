const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function motionEnabled() {
  return !reducedMotion.matches && !document.documentElement.hasAttribute('data-reduce-motion');
}

export function animate(element, frames, duration, options = {}) {
  if (!element || !motionEnabled()) return;
  return element.animate(frames, {
    duration, easing: 'cubic-bezier(.22,.8,.25,1)', ...options,
  });
}

// Keep the layout at its final coordinates and animate only the visual offset.
export function fromBounds(from, to) {
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  const scale = Math.min(from.width / to.width, from.height / to.height);
  return 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
}
