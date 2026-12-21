import { boardIconNames, boardIcons } from './model.js';
import { icon } from './icons.js';
import { mediaURL, storeImage } from './media.js';

export function iconPickerMarkup() {
  return `<div class="icon-picker">
    <header>Icono<button type="button" class="button button-subtle" data-upload-icon>${icon('import')} Subir imagen</button></header>
    <div class="icon-choices" role="group" aria-label="Iconos de tablero">
      ${boardIcons.map(name => `<button class="icon-choice tone-${name}" type="button" title="${boardIconNames[name]}"
        aria-label="${boardIconNames[name]}" data-icon-key="${name}">${icon(name)}</button>`).join('')}
    </div>
    <div class="icon-uploads" role="group" aria-label="Iconos propios"></div>
  </div>`;
}

async function resizeIcon(file) {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Imagen vacía');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ratio = 128 / Math.max(image.width, image.height);
    const w = image.width * ratio, h = image.height * ratio;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, (128 - w) / 2, (128 - h) / 2, w, h);
    return await storeImage(canvas.toDataURL('image/png'));
  } finally { URL.revokeObjectURL(url); }
}

export function bindIconPicker(form, boards, existing, api) {
  const picker = form.querySelector('.icon-picker');
  const uploads = picker.querySelector('.icon-uploads');
  const upload = picker.querySelector('[data-upload-icon]');
  const custom = new Map();
  let selected;
  function select(button) {
    selected?.setAttribute('aria-pressed', 'false');
    selected = button;
    selected.setAttribute('aria-pressed', 'true');
  }
  function add(src, label) {
    if (custom.has(src)) return custom.get(src);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-choice';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.dataset.image = src;
    const img = new Image();
    img.src = mediaURL(src);
    img.alt = '';
    button.append(img);
    uploads.append(button);
    custom.set(src, button);
    return button;
  }
  for (const board of boards) if (board.iconImage) add(board.iconImage, 'Icono de ' + board.title);
  for (const button of picker.querySelectorAll('.icon-choice')) button.setAttribute('aria-pressed', 'false');
  select(custom.get(existing?.iconImage) || picker.querySelector('[data-icon-key="' + (existing?.icon || 'folder') + '"]'));
  picker.addEventListener('click', event => {
    const choice = event.target.closest('.icon-choice');
    if (choice) select(choice);
  });
  upload.onclick = async () => {
    const submit = form.querySelector('[type=submit]');
    const error = form.querySelector('.dialog-error');
    error.textContent = '';
    upload.disabled = submit.disabled = true;
    try {
      const [file] = await api.chooseMedia('icon', false);
      if (!file || !form.isConnected) return;
      const src = await resizeIcon(file);
      select(add(src, 'Icono propio'));
    } catch {
      error.textContent = 'No se pudo cargar el icono. Probá con una imagen PNG, JPG o WebP.';
    } finally { upload.disabled = submit.disabled = false; }
  };
  return () => ({ icon: selected.dataset.iconKey || 'folder', iconImage: selected.dataset.image });
}
