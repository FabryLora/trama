import { animate } from './motion.js';

const steps = [
  ['.primary-nav', 'Tu espacio de trabajo', 'En Vista general encontrás todos tus tableros. Pendientes reúne las tareas abiertas y las fechas. Usá Buscar para saltar a cualquier tarjeta.'],
  ['.board-nav', 'Organizá tus tableros', 'Creá un tablero con el botón +. Para cambiarle el nombre, hacé clic derecho sobre él o tocá el título dentro del tablero.'],
  ['#home-view', 'Empezá un proyecto', 'Elegí Nuevo tablero. Después podés arrastrar notas, tareas y archivos al lienzo desde el panel Añadir.'],
  ['#insert-tools', 'Añadí tarjetas', 'Arrastrá una nota, una lista o una imagen hasta el lugar que quieras. También podés hacer clic para crearla y escribir directamente sobre la tarjeta.'],
  ['#viewport', 'Movete por el lienzo', 'Mantené presionado el botón central y arrastrá para desplazarte. Usá Ctrl y la rueda para acercarte o alejarte.'],
  ['#placement-mode', 'Elegí dónde editar', 'Al seleccionar una tarjeta aparecen sus acciones y colores. Este botón alterna entre las herramientas junto a la tarjeta y el panel lateral.'],
  ['#viewport', 'Conectá y agrupá', 'Arrastrá el punto superior de una tarjeta a otra para unirlas. Dibujá un rectángulo desde un espacio vacío para seleccionar varias y crear un subtablero.'],
  ['#insert-tools', 'Tareas y referencias', 'Usá + en una tarea para añadir subtareas y el botón junto al título para copiar la lista. Hacé doble clic en imágenes, videos y carruseles para ampliarlos.'],
  ['.canvas-controls', 'Volvé a ver todo', 'El último botón encuadra todas tus tarjetas en la ventana. Hacé clic en el porcentaje para volver al tamaño original.'],
  ['.header-actions', 'Adaptá Trama a tu manera', 'En Accesibilidad podés agrandar la interfaz y reducir el movimiento. En el menú de tres puntos podés personalizar los atajos o repetir este recorrido.'],
];

export function startTour(restore) {
  const targets = steps.map(([selector, title, text]) => ({ el: document.querySelector(selector), title, text }))
    .filter(({ el }) => el.getClientRects().length);
  const tour = document.createElement('dialog');
  tour.className = 'tour';
  tour.setAttribute('aria-labelledby', 'tour-title');
  tour.innerHTML = `<div class="tour-light"></div><section class="tour-tip">
    <div class="tour-top"><strong></strong><button class="button button-plain">Omitir</button></div>
    <div aria-live="polite"><h2 id="tour-title"></h2><p></p></div>
    <footer><button class="button button-subtle">Atrás</button><button class="button button-primary" autofocus>Siguiente</button></footer>
    </section>`;
  const tip = tour.querySelector('.tour-tip');
  const light = tour.querySelector('.tour-light');
  const [skip, back, next] = tour.querySelectorAll('button');
  let index = 0;
  function position() {
    const rect = targets[index].el.getBoundingClientRect();
    const x = Math.max(4, rect.left - 3);
    const y = Math.max(4, rect.top - 3);
    const right = Math.min(innerWidth - 4, rect.right + 3);
    const bottom = Math.min(innerHeight - 4, rect.bottom + 3);
    Object.assign(light.style, { left: x + 'px', top: y + 'px', width: right - x + 'px', height: bottom - y + 'px' });
    const { width, height } = tip.getBoundingClientRect();
    const scale = parseFloat(getComputedStyle(tip).zoom) || 1;
    let left = (right + x - width) / 2;
    let top = (bottom + y - height) / 2;
    if (right + width + 32 < innerWidth) left = right + 16;
    else if (x > width + 32) left = x - width - 16;
    else if (bottom + height + 32 < innerHeight) top = bottom + 16;
    else if (y > height + 32) top = y - height - 16;
    tip.style.left = Math.max(12, Math.min(innerWidth - width - 12, left)) / scale + 'px';
    tip.style.top = Math.max(12, Math.min(innerHeight - height - 12, top)) / scale + 'px';
  }
  function show(n) {
    if (n === targets.length) return tour.close();
    index = Math.max(0, n);
    const { title, text } = targets[index];
    tip.querySelector('strong').textContent = 'PASO ' + (index + 1) + ' DE ' + targets.length;
    tip.querySelector('h2').textContent = title;
    tip.querySelector('p').textContent = text;
    back.disabled = !index;
    next.textContent = index === targets.length - 1 ? 'Finalizar' : 'Siguiente';
    position();
    animate(tip, [{ opacity: .4, translate: '0 8px' }, { opacity: 1, translate: 'none' }], 210);
  }
  skip.onclick = () => tour.close();
  next.onclick = () => show(index + 1);
  back.onclick = () => show(index - 1);
  tour.onkeydown = event => {
    event.stopPropagation();
    if (event.key === 'ArrowRight') show(index + 1);
    if (event.key === 'ArrowLeft') show(index - 1);
  };
  tour.onclose = () => {
    window.removeEventListener('resize', position);
    tour.remove();
    restore();
  };
  window.addEventListener('resize', position);
  document.body.append(tour);
  tour.showModal();
  show(0);
}
