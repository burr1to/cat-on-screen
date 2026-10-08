// Keep a stable average cadence on displays whose refresh rate is not a
// multiple of the animation rate, without rendering catch-up frames.
export function createFrameGate(fps) {
  const interval = 1000 / fps;
  let next = null;
  const gate = (now) => {
    if (next !== null && now + 0.001 < next) return false;
    next = next === null || now - next > interval ? now + interval : next + interval;
    return true;
  };
  // The earliest time the gate will let another frame through.
  gate.nextFrameAt = () => next ?? -Infinity;
  return gate;
}
