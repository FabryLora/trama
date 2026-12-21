import test from 'node:test';
import assert from 'node:assert/strict';
import { cutFrames, initialSettings, spriteSettings } from '../src/sprite-cuts.js';

test('horizontal and vertical strips start with square frames', () => {
  assert.equal(initialSettings(256, 32).columns, 8);
  assert.equal(initialSettings(32, 256).rows, 8);
});

test('count and size agree with leading offsets and inter-cell gaps', () => {
  const grid = { columns: 3, rows: 2, width: 4, height: 6, offsetX: 2, offsetY: 1, gapX: 1, gapY: 3 };
  const frames = cutFrames(16, 16, spriteSettings(grid));
  assert.deepEqual(frames, cutFrames(16, 16, spriteSettings({ ...grid, mode: 'size' })));
  assert.equal(frames.length, 6);
  assert.deepEqual(frames.at(-1), { x: 12, y: 10, w: 4, h: 6 });
  assert.deepEqual(cutFrames(16, 16, spriteSettings({ ...grid, vertical: true }))[1], frames[3]);
});

test('automatic mode groups diagonal pixels and sorts uneven rows without mutating alpha', () => {
  const pixels = Uint8Array.from([
    0,0,0,0,1,0,
    1,0,0,0,1,0,
    0,1,0,0,0,0,
    0,0,0,0,0,0,
    0,0,0,0,1,1,
  ]);
  const source = pixels.slice();
  const auto = cutFrames(6, 5, spriteSettings({ mode: 'auto' }), () => pixels);
  assert.deepEqual(auto, [
    { x: 0, y: 1, w: 2, h: 2 }, { x: 4, y: 0, w: 1, h: 2 }, { x: 4, y: 4, w: 2, h: 1 },
  ]);
  assert.deepEqual(pixels, source);
  const filtered = cutFrames(6, 5, spriteSettings({ columns: 2, rows: 5, skip: true }), () => pixels);
  assert.equal(filtered.length, 5);
});

test('invalid or excessively dense grids cannot create partial frames', () => {
  assert.throws(() => cutFrames(20, 20, spriteSettings({ offsetX: 20 })));
  assert.throws(() => cutFrames(100, 100, spriteSettings({ columns: 100, rows: 100 })));
  const size = spriteSettings({ mode: 'size', width: 8, height: 8 });
  assert.equal(cutFrames(17, 17, size).length, 4);
});
