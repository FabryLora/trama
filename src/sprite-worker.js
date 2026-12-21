import { cutFrames, sourcePixels } from './sprite-cuts.js';
import { previewPlan } from './sprite-preview.js';

self.onmessage = async ({ data: { url, settings, width, height } }) => {
  let image;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error('No se pudo leer la hoja');
    image = await createImageBitmap(await response.blob());
    const frames = cutFrames(image.width, image.height, settings, () => sourcePixels(image));
    if (!frames.length) throw new Error('Sin cuadros');
    const plan = previewPlan(frames, settings, width, height);
    if (plan) {
      const sheet = new OffscreenCanvas(plan.width, plan.height);
      // Do all downscaling once on the worker, without uploading the full sheet to the GPU.
      const ctx = sheet.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = settings.smooth;
      plan.cells.forEach(({ frame, dx, dy, dw, dh }, i) => {
        const index = plan.first + i;
        const src = frames[index];
        ctx.drawImage(image, src.x, src.y, src.w, src.h, dx, dy, dw, dh);
        frames[index] = frame;
      });
      image.close();
      image = sheet.transferToImageBitmap();
    }
    self.postMessage({ image, frames }, [image]);
  } catch (error) {
    image?.close();
    self.postMessage({ error: error.message });
  }
};
