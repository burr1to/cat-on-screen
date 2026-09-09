import assert from 'node:assert/strict';
import test from 'node:test';
import { createFrameGate } from '../src/frame-gate.mjs';

for (const hz of [30, 60, 120, 144, 165, 240]) {
  test(`visual updates stay at 30 FPS on a ${hz} Hz display`, () => {
    const render = createFrameGate(30);
    let frames = 0;
    for (let n = 0; n < hz * 10; n++) frames += Number(render(n * 1000 / hz));
    assert.ok(Math.abs(frames - 300) <= 1, `${frames} frames in ten seconds`);
  });
}

test('resuming after suspension does not burst catch-up frames', () => {
  const render = createFrameGate(30);
  assert.equal(render(0), true);
  assert.equal(render(60000), true);
  assert.equal(render(60001), false);
});
