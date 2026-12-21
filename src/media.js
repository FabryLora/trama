export const localImage = /^blobs\/[a-f0-9]{64}\.(png|webp|jpeg|gif|avif|bmp)$/;
export function mediaURL(src) {
  return /^(blobs|media)\//.test(src) ? window.trama.mediaURL(src) : src;
}
export function storeImage(src) {
  return src?.startsWith('data:image/') ? window.trama.storeImage(src) : src;
}
export async function detachImages(card) {
  if (card.src?.startsWith('data:image/')) card.src = await storeImage(card.src);
  if (card.preview?.image) card.preview.image = await storeImage(card.preview.image);
  for (const slide of card.slides || []) await detachImages(slide);
}
