import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceFrame, previewPlan } from '../src/sprite-preview.js';
import { cutFrames, spriteSettings } from '../src/sprite-cuts.js';

test('previews are sized to the displayed frame, never upscale or mutate the sheet', () => {
  const settings = spriteSettings({ columns: 6, rows: 4 });
  const frames = cutFrames(6144, 4096, settings);
  const plan = previewPlan(frames, settings, 288, 224);
  assert.equal(plan.cells.length, 24);
  assert.deepEqual(plan.cells[0].frame, { x: 0, y: 0, w: 224, h: 224 });
  assert.equal(frames[23].w, 1024);
  assert.equal(plan.cells[23].dx + 224 <= plan.width, true);
  assert.equal(plan.cells[23].dy + 224 <= plan.height, true);
  const pixel = previewPlan([{ w: 16, h: 32 }], settings, 1024, 1024);
  assert.equal(pixel.width, 16);
  assert.equal(pixel.height, 32);
});

test('preview keeps the frame range, bottom pivot and relative size of irregular cuts', () => {
  const frames = [{ w: 800, h: 500 }, { w: 60, h: 40 }, { w: 20, h: 10 }, { w: 200, h: 150 }];
  const settings = spriteSettings({ start: 2, end: 3, pivot: 'bottom' });
  const plan = previewPlan(frames, settings, 30, 20);
  assert.equal(plan.first, 1);
  assert.equal(plan.cells.length, 2);
  const { frame, dx, dy, dw, dh } = plan.cells[1];
  assert.deepEqual([frame.w, frame.h, dx - frame.x, dy - frame.y, dw, dh], [30, 20, 10, 15, 10, 5]);
  assert.equal(previewPlan(Array(40).fill({w: 1024,h: 1024}), spriteSettings(), 1024, 1024), null);
});

test('elapsed time skips redundant draws and preserves loop, bounce and once boundaries', () => {
  assert.equal(advanceFrame(3, 1, 2, 6, 'loop', 13).index, 6);
  assert.equal(advanceFrame(3, 1, 2, 6, 'once', 3).stopped, false);
  assert.equal(advanceFrame(3, 1, 2, 6, 'once', 4).stopped, true);
  assert.equal(advanceFrame(3, 1, 3, 3, 'bounce', 5).index, 3);
  for (const mode of ['bounce','loop','once']) {
    for (let step = 1; step <= 30; step++) {
      let expected = {index: 4, direction: 1};
      for (let i = 0; i < step; i++) expected = advanceFrame(expected.index, expected.direction, 3, 8, mode, 1);
      assert.deepEqual(advanceFrame(4, 1, 3, 8, mode, step), expected);
    }
  }
});
