// Picks which display refreshes to draw on, so that he is drawn at close to
// `fps` and always the same number of refreshes apart. Even spacing is what
// reads as smooth: a rate that is right on average but alternates between short
// and long gaps is a visible stutter.
//
// Refresh timestamps are not exact. Windows stamps each one with the time its
// thread happened to wake, and the browser rounds what it hands to the page to a
// tenth of a millisecond. Waiting for a full interval therefore came down to a
// coin toss whenever a refresh landed right on it, as every one does at 60 Hz.
// So a frame is let through a little early, at a point chosen to sit clear of a
// whole number of refreshes on all the common displays (60, 75, 120, 144, 165
// and 240 Hz). Each gap is measured from the last frame drawn, so one late frame
// is not followed by a short one to catch up.
const EARLIEST_FRACTION = 0.775;

export function createFrameGate(fps) {
  const minimumGap = (1000 / fps) * EARLIEST_FRACTION;
  let next = -Infinity;

  const gate = (now) => {
    if (now < next) return false;
    next = now + minimumGap;
    return true;
  };
  // The earliest time the gate will let another frame through.
  gate.nextFrameAt = () => next;
  return gate;
}
