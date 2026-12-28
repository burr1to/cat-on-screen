import assert from "node:assert/strict";
import test from "node:test";

import { createFrameLoop } from "../src/frame-loop.mjs";

// A display refreshing at `hz`, with timers and requestAnimationFrame behaving
// the way Chromium's do: a frame requested between refreshes is handed the
// refresh that has just passed, straight away, while one requested from inside
// a frame waits for the next refresh. With `stale`, every frame is also handed
// over that much after its refresh, as under Xvfb's software compositor.
function simulatedDisplay(hz, { stale = 0 } = {}) {
  const period = 1000 / hz;
  const queue = [];
  let time = 0;
  let nextId = 1;
  let lastDelivered = -Infinity; // as a refresh number
  const counts = { animationFrames: 0, timers: 0 };

  const at = (when, run) => {
    const id = nextId++;
    queue.push({ id, when, run });
    return id;
  };

  const clock = {
    performance: { now: () => time },
    setTimeout(run, delay) {
      counts.timers += 1;
      return at(time + Math.max(0, delay), run);
    },
    clearTimeout(id) {
      const index = queue.findIndex((entry) => entry.id === id);
      if (index !== -1) queue.splice(index, 1);
    },
    requestAnimationFrame(callback) {
      const passed = Math.floor((time - stale) / period + 1e-9);
      const refresh = passed > lastDelivered ? passed : passed + 1;
      lastDelivered = refresh;
      return at(Math.max(time, refresh * period + stale), () => {
        counts.animationFrames += 1;
        callback(refresh * period);
      });
    }
  };

  return {
    clock,
    counts,
    get now() {
      return time;
    },
    runUntil(end, everyMs = Infinity, onTick = () => {}) {
      let nextTick = everyMs;
      while (true) {
        queue.sort((a, b) => a.when - b.when || a.id - b.id);
        const due = queue[0]?.when ?? Infinity;
        if (nextTick <= due && nextTick <= end) {
          time = nextTick;
          nextTick += everyMs;
          onTick();
          continue;
        }
        if (due > end) break;
        const entry = queue.shift();
        time = entry.when;
        entry.run();
      }
      time = end;
    }
  };
}

const DISPLAYS = [[60, 0], [144, 0], [240, 0], [60, 17], [144, 7]];
const describe = (hz, stale) => `${hz} Hz${stale ? ` with frames ${stale} ms stale` : ""}`;

for (const [hz, stale] of DISPLAYS) {
  test(`a moving cat is drawn evenly at about 60 FPS on ${describe(hz, stale)}`, () => {
    const display = simulatedDisplay(hz, { stale });
    const drawn = [];
    const loop = createFrameLoop({
      fps: 60,
      clock: display.clock,
      render(now) {
        drawn.push(now);
        return now;
      }
    });

    loop.wake();
    display.runUntil(10_000);

    const fps = drawn.length / 10;
    assert.ok(fps >= 55 && fps <= 77, `${fps} FPS`);

    // Every frame is exactly as far apart as the last. An uneven gap is a
    // visible stutter in his walk.
    const expected = drawn[2] - drawn[1];
    for (let index = 2; index < drawn.length; index += 1) {
      const gap = drawn[index] - drawn[index - 1];
      assert.ok(Math.abs(gap - expected) < 0.01, `frame ${index} came after ${gap} ms`);
    }
  });

  test(`a still cat is drawn only when his picture changes on ${describe(hz, stale)}`, () => {
    const display = simulatedDisplay(hz, { stale });
    const due = [];
    const drawn = [];
    const loop = createFrameLoop({
      fps: 60,
      clock: display.clock,
      render(now) {
        drawn.push(now);
        // His idle animation: a new pose every 625 ms.
        const next = (Math.floor(now / 625) + 1) * 625;
        due.push(next);
        return next;
      }
    });

    // Under way first: a stale frame at time zero would predate the page itself.
    display.runUntil(100);
    loop.wake();
    display.runUntil(2_000);
    const settled = { drawn: drawn.length, requests: display.counts.animationFrames };
    display.runUntil(12_000);

    const frames = drawn.length - settled.drawn;
    assert.ok(frames >= 15 && frames <= 17, `${frames} frames in ten seconds`);
    // Every frame shows the pose it woke for, rather than repeating the last.
    for (let index = 1; index < drawn.length; index += 1) {
      assert.ok(drawn[index] >= due[index - 1], `frame ${index} was drawn before its pose`);
    }
    // Once it has learned how stale frames arrive, nothing is requested that is
    // not drawn.
    assert.equal(display.counts.animationFrames - settled.requests, frames);
  });
}

test("nothing is drawn until woken when nothing is due", () => {
  const display = simulatedDisplay(60);
  let draws = 0;
  const loop = createFrameLoop({
    fps: 60,
    clock: display.clock,
    render() {
      draws += 1;
      return Infinity;
    }
  });

  loop.wake();
  display.runUntil(5_000);
  assert.equal(draws, 1);

  loop.wake();
  display.runUntil(10_000);
  assert.equal(draws, 2);
  assert.equal(display.counts.animationFrames, 2);
});

test("a stream of input while he moves does not raise the frame rate", () => {
  const display = simulatedDisplay(144);
  let draws = 0;
  const loop = createFrameLoop({
    fps: 60,
    clock: display.clock,
    render(now) {
      draws += 1;
      return now;
    }
  });

  loop.wake();
  // A 1000 Hz mouse.
  display.runUntil(10_000, 1, () => loop.wake());

  assert.ok(draws <= 722, `${draws} frames in ten seconds`);
  assert.ok(
    display.counts.animationFrames <= 144 * 10 + 1,
    `${display.counts.animationFrames} animation frames: more than one per refresh`
  );
});

test("waking a sleeping cat draws him promptly instead of at his next pose", () => {
  const display = simulatedDisplay(60);
  const drawn = [];
  const loop = createFrameLoop({
    fps: 60,
    clock: display.clock,
    render(now) {
      drawn.push(now);
      return now + 2000;
    }
  });

  loop.wake();
  display.runUntil(500);
  loop.wake();
  display.runUntil(600);

  assert.equal(drawn.length, 2);
  assert.ok(drawn[1] >= 450 && drawn[1] <= 520, `drawn at ${drawn[1]}`);
});
