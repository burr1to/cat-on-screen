import { createFrameGate } from "./frame-gate.mjs";

// Kairo spends over half his time sitting, napping, loafing or paused, when
// nothing on screen changes for hundreds of milliseconds at a time. A plain
// requestAnimationFrame loop woke the renderer -- and with it the compositor and
// GPU process -- on every display refresh regardless, 60 to 240 times a second.
//
// So each frame says when the next one is needed. While he moves, that is as
// soon as the gate allows, and the loop runs exactly as it always has: a frame
// requested every refresh, the gate picking which to draw, so his walk stays
// locked to the display. Otherwise the loop sleeps on a timer until his next
// pose or decision, then asks for a frame.
//
// A frame requested between refreshes is handed the refresh that has just
// passed, and under some compositors every frame arrives a whole refresh after
// its timestamp. A frame that comes back older than it was due would show
// nothing new, so it is skipped for the next refresh -- and that next frame
// shows how long a refresh is and how stale frames arrive, which is how much
// longer the timer waits from then on. It only ever waits longer: a refresh
// too late is invisible on a cat who is sitting still, while too early costs a
// wake-up.
const TIMER_LATENESS_MS = 1;
const MAX_STALENESS_MS = 50;

// `render(now)` draws a frame and returns when the next one is needed: a time
// (anything already past means "as soon as the gate allows"), or Infinity for
// "not until woken".
export function createFrameLoop({ fps, render, clock = globalThis }) {
  const gate = createFrameGate(fps);
  let frameRequest = 0;
  let wakeTimer = 0;
  let wakeAt = Infinity;
  let staleness = 0;
  let timerDueAt = -Infinity;
  let earlyFrameAt = null;

  function onFrame(now) {
    frameRequest = 0;

    if (now + 0.001 < timerDueAt) {
      earlyFrameAt = now;
      frameRequest = clock.requestAnimationFrame(onFrame);
      return;
    }
    timerDueAt = -Infinity;

    if (earlyFrameAt !== null) {
      const refresh = now - earlyFrameAt;
      const age = clock.performance.now() - now;
      staleness = Math.min(MAX_STALENESS_MS, Math.max(staleness, age + refresh));
      earlyFrameAt = null;
    }

    if (gate(now)) {
      scheduleAt(render(now));
    } else {
      frameRequest = clock.requestAnimationFrame(onFrame);
    }
  }

  function cancelTimer() {
    if (!wakeTimer) return;
    clock.clearTimeout(wakeTimer);
    wakeTimer = 0;
    wakeAt = Infinity;
  }

  function scheduleAt(time) {
    if (frameRequest) return;

    if (time <= Math.max(gate.nextFrameAt(), clock.performance.now())) {
      cancelTimer();
      frameRequest = clock.requestAnimationFrame(onFrame);
      return;
    }

    if (time >= wakeAt) return;
    cancelTimer();
    if (time === Infinity) return;

    wakeAt = time;
    wakeTimer = clock.setTimeout(
      () => {
        wakeTimer = 0;
        wakeAt = Infinity;
        timerDueAt = time;
        frameRequest = clock.requestAnimationFrame(onFrame);
      },
      time - clock.performance.now() + staleness + TIMER_LATENESS_MS
    );
  }

  return {
    // For anything outside the loop that changes what should be on screen.
    wake() {
      scheduleAt(clock.performance.now());
    }
  };
}
