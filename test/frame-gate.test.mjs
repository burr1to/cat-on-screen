import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeededRandom } from '../src/cat-engine.mjs';
import { createFrameGate } from '../src/frame-gate.mjs';

// Refreshes between one drawn frame and the next, over ten seconds. Timestamps
// wander by up to `jitter` either way and are rounded to a tenth of a
// millisecond, as the ones a page is given are.
function gapsOn(hz, jitter) {
  const random = createSeededRandom(7);
  const render = createFrameGate(60);
  const drawn = [];
  for (let n = 0; n < hz * 10; n++) {
    const now = n * 1000 / hz + (random() * 2 - 1) * jitter;
    if (render(Math.round(now * 10) / 10)) drawn.push(n);
  }
  return drawn.slice(1).map((n, index) => n - drawn[index]);
}

for (const [hz, refreshes] of [[60, 1], [75, 1], [120, 2], [144, 2], [165, 3], [240, 4]]) {
  test(`frames are evenly spaced on a ${hz} Hz display with imprecise timestamps`, () => {
    assert.deepEqual([...new Set(gapsOn(hz, 0.1))], [refreshes]);
  });
}

test('resuming after suspension does not burst catch-up frames', () => {
  const render = createFrameGate(60);
  assert.equal(render(0), true);
  assert.equal(render(60000), true);
  assert.equal(render(60001), false);
});
