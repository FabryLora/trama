export const colorGroups = [
  ['Colores comunes', [
    ['Blanco', '#FFFFFF'], ['Gris', '#667085'], ['Negro', '#202124'], ['Marrón', '#855436'],
    ['Rojo', '#D8393D'], ['Naranja', '#E66A1F'], ['Amarillo', '#EABC26'], ['Verde', '#2D8D56'],
    ['Turquesa', '#149C98'], ['Azul', '#2D67D2'], ['Violeta', '#7B4FC9'], ['Rosa', '#D34C89'],
  ]],
  ['Colores pastel', [
    ['Marfil', '#F7EFDF'], ['Gris perla', '#E0E4EC'], ['Arena', '#E9D4BF'], ['Melocotón', '#FFD3B4'],
    ['Coral suave', '#F6B9B3'], ['Naranja suave', '#F9CEAA'], ['Amarillo manteca', '#F7E7A3'], ['Verde menta', '#C5E7BD'],
    ['Agua marina', '#BDE9E3'], ['Celeste', '#BFD9FA'], ['Lavanda', '#D9C9F4'], ['Rosa suave', '#F4C6DE'],
  ]],
];

export function colorPalette(key, value) {
  return `${colorGroups.map(([title, colors]) => `<section class="swatch-group"><h3>${title}</h3><div class="swatch-grid">
    ${colors.map(([name, hex]) => `<button type="button" class="preset-swatch" data-action="pick-color" data-color-key="${key}"
      data-value="${hex}" style="--preset:${hex}" title="${name} ${hex}" aria-label="${name} ${hex}" aria-pressed="${value === hex}"></button>`).join('')}
  </div></section>`).join('')}
  <form class="custom-color" data-custom-color="${key}">
    <label for="custom-hex">Color personalizado</label>
    <div><input type="color" value="${value}" aria-label="Selector de color personalizado" data-native-color="${key}">
      <input id="custom-hex" name="hex" value="${value}" maxlength="7" pattern="#[0-9A-Fa-f]{6}" title="Formato #RRGGBB" required>
      <button class="button button-primary" type="submit">Usar</button></div>
  </form>`;
}
