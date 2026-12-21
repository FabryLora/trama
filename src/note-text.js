export const titleFonts = {
  Manrope: 'Manrope, sans-serif',
  Instrument: 'Instrument, Georgia, serif',
  Georgia: 'Georgia, serif',
  Cambria: 'Cambria, serif',
  Arial: 'Arial, sans-serif',
  'Segoe UI': "'Segoe UI', sans-serif",
  Verdana: 'Verdana, sans-serif',
  Consolas: 'Consolas, monospace',
};

export function cleanPastedText(text) {
  return text.replace(/\r\n?|\u2028|\u2029|\v/g, '\n')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/^ *\t[ \t]*|[ \t]*\t *$/gm, '')
    .replace(/ *\t[ \t]*/g, ' ');
}

export const noteSizes = [10, 13, 16, 18, 24, 32, 48];

const allowedTags = new Set(['a', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'span', 'font', 'div', 'p', 'br', 'ul', 'ol', 'li', 'h2', 'h3', 'blockquote']);
const blockedTags = new Set(['script', 'style', 'template', 'iframe', 'object', 'svg', 'math']);

export function hexTextColor(value) {
  if (/^#[a-f\d]{6}$/i.test(value)) return value.toUpperCase();
  const channels = /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/i.exec(value);
  if (!channels) return '';
  return `#${channels.slice(1).map((channel) => Math.min(255, Number(channel)).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function sanitizeNoteHTML(value) {
  if (typeof value !== 'string' || !value) return '';
  const input = document.createElement('template');
  const output = document.createElement('template');
  input.innerHTML = value.slice(0, 100000);

  function copy(source, destination) {
    for (const child of source.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        destination.append(child.textContent);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE || blockedTags.has(child.localName)) continue;
      if (!allowedTags.has(child.localName)) {
        copy(child, destination);
        continue;
      }
      const element = document.createElement(child.localName);
      if (child.localName === 'a') {
        const href = child.getAttribute('href');
        if (!URL.canParse(href) || !/^https?:\/\//i.test(href)) {
          copy(child, destination);
          continue;
        }
        element.setAttribute('href', href);
        element.title = 'Ctrl + clic para abrir el enlace';
      }
      if (child.localName === 'font') {
        const size = child.getAttribute('size');
        const color = hexTextColor(child.getAttribute('color') || '');
        if (/^[1-7]$/.test(size)) element.setAttribute('size', size);
        if (color) element.setAttribute('color', color);
      }
      if (child.localName === 'ol' || child.localName === 'li') {
        const attribute = child.localName === 'ol' ? 'start' : 'value';
        const number = child.getAttribute(attribute);
        if (/^-?\d{1,4}$/.test(number)) element.setAttribute(attribute, number);
      }
      const { color, backgroundColor, fontSize, fontWeight, fontStyle, textDecorationLine, textAlign, marginLeft } = child.style;
      const foreground = hexTextColor(color);
      const background = hexTextColor(backgroundColor);
      if (foreground) element.style.color = foreground;
      if (background) element.style.backgroundColor = background;
      if (fontSize === '14px' || fontSize === '20px' || noteSizes.some((size) => fontSize === `${size}px`)) element.style.fontSize = fontSize;
      if (/^(20|30)px$/.test(child.style.lineHeight)) element.style.lineHeight = child.style.lineHeight;
      if (/^(normal|bold|[1-9]00)$/.test(fontWeight)) element.style.fontWeight = fontWeight;
      if (/^(normal|italic)$/.test(fontStyle)) element.style.fontStyle = fontStyle;
      if (/^(none|underline|line-through|underline line-through)$/.test(textDecorationLine)) element.style.textDecorationLine = textDecorationLine;
      const align = textAlign || child.getAttribute('align');
      if (/^(left|center|right|justify)$/.test(align)) element.style.textAlign = align;
      if (child.localName === 'blockquote' && /^\d{1,3}px$/.test(marginLeft)) element.style.marginLeft = marginLeft;
      copy(child, element);
      destination.append(element);
    }
  }

  copy(input.content, output.content);
  return output.innerHTML;
}
