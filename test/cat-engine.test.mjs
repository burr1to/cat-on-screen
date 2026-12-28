import assert from "node:assert/strict";
import test from "node:test";

import { CatEngine, createSeededRandom } from "../src/cat-engine.mjs";

test("seeded random produces a repeatable sequence", () => {
  const first = createSeededRandom(42);
  const second = createSeededRandom(42);
  assert.deepEqual(
    [first(), first(), first(), first()],
    [second(), second(), second(), second()]
  );
});

test("walking moves the cat and turns it around at the screen edge", () => {
  const engine = new CatEngine({ width: 500, height: 400, random: () => 0.5 });
  engine.state = "walk";
  engine.nextDecisionAt = 100_000;
  const initialX = engine.x;

  engine.step(0.05, 10);
  assert.ok(engine.x > initialX);

  engine.x = engine.maxX - 1;
  engine.direction = 1;
  engine.step(0.05, 20);
  assert.equal(engine.x, engine.maxX);
  assert.equal(engine.direction, -1);
});

test("jump applies gravity and returns the cat to the floor", () => {
  const engine = new CatEngine({ width: 700, height: 500, random: () => 0.5 });
  assert.equal(engine.jump(0), true);
  assert.equal(engine.onGround, false);

  for (let frame = 0; frame < 240 && !engine.onGround; frame += 1) {
    engine.step(1 / 60, frame * (1000 / 60));
  }

  assert.equal(engine.onGround, true);
  assert.equal(engine.y, engine.groundY);
  assert.equal(engine.state, "idle");
});

test("dragging and throwing carries pointer velocity into a fall", () => {
  const engine = new CatEngine({ width: 800, height: 600, random: () => 0.5 });
  engine.beginDrag(engine.x + 50, engine.y + 40, 0);
  engine.dragTo(engine.x + 170, engine.y - 40, 100);
  const draggedX = engine.x;
  engine.endDrag(110);

  assert.equal(engine.dragging, false);
  assert.ok(engine.vx > 0);
  assert.ok(engine.vy < 0);

  engine.step(0.05, 160);
  assert.ok(engine.x > draggedX);
  assert.equal(engine.state, "jump");
});

test("idle behaviours are reachable and none of them drift the cat", () => {
  const seen = new Set();

  for (let step = 0; step < 1000; step += 1) {
    const engine = new CatEngine({ width: 900, height: 600, random: () => step / 1000 });
    engine.chooseNextBehavior(0);
    seen.add(engine.state);

    if (engine.onGround && engine.state !== "walk" && engine.state !== "run") {
      const startX = engine.x;
      engine.step(0.05, 10);
      assert.equal(engine.x, startX, `state "${engine.state}" moved the cat sideways`);
    }
  }

  for (const state of [
    "idle",
    "sit",
    "loaf",
    "groom",
    "lick",
    "knead",
    "scratch",
    "yawn",
    "drink",
    "perk",
    "blink",
    "crouch",
    "chase",
    "roll",
    "stretch",
    "sleep",
    "walk",
    "run",
    "sneeze",
    "yarn",
    "box",
    "meow",
    "jump"
  ]) {
    assert.ok(seen.has(state), `behaviour "${state}" is never chosen`);
  }
});

test("reset and viewport changes keep the cat on screen", () => {
  const engine = new CatEngine({ width: 1000, height: 700, random: () => 0.9 });
  engine.reset(0);
  assert.equal(engine.state, "happy");
  assert.ok(engine.x >= 0 && engine.x <= engine.maxX);
  assert.equal(engine.y, engine.groundY);

  engine.setViewport(420, 300);
  assert.ok(engine.x >= 0 && engine.x <= engine.maxX);
  assert.equal(engine.y, engine.groundY);
});


test("speech appears on a randomised schedule and expires on its own", () => {
  const engine = new CatEngine({ width: 900, height: 600, random: createSeededRandom(7) });
  engine.configureSpeech({ enabled: true, gapSeconds: 20, phrases: ["Meow", "Hello"] }, 0);

  let firstSpokeAt = null;
  for (let time = 0; time < 60_000 && firstSpokeAt === null; time += 100) {
    engine.step(0.1, time);
    if (engine.speech) firstSpokeAt = time;
  }

  assert.ok(firstSpokeAt !== null, "Kairo never said anything");
  assert.ok(engine.speech.text.length > 0);

  // The bubble must clear itself even if nothing else happens.
  engine.step(0.1, firstSpokeAt + engine.options.speechHoldMs + 1);
  assert.equal(engine.speech, null);
});

test("speech stays off when disabled or when there is nothing to say", () => {
  const engine = new CatEngine({ width: 900, height: 600, random: () => 0.5 });

  engine.configureSpeech({ enabled: false, gapSeconds: 1, phrases: ["Meow"] }, 0);
  for (let time = 0; time < 30_000; time += 100) engine.step(0.1, time);
  assert.equal(engine.speech, null);

  engine.configureSpeech({ enabled: true, gapSeconds: 1, phrases: [] }, 0);
  for (let time = 0; time < 30_000; time += 100) engine.step(0.1, time);
  assert.equal(engine.speech, null);
});

test("a sleeping or dragged cat does not talk", () => {
  for (const setup of [
    (engine) => {
      engine.state = "sleep";
      engine.nextDecisionAt = Number.POSITIVE_INFINITY;
    },
    (engine) => engine.beginDrag(engine.x + 10, engine.y + 10, 0)
  ]) {
    const engine = new CatEngine({ width: 900, height: 600, random: () => 0.5 });
    engine.configureSpeech({ enabled: true, gapSeconds: 1, phrases: ["Meow"] }, 0);
    setup(engine);

    for (let time = 0; time < 20_000; time += 100) engine.step(0.1, time);
    assert.equal(engine.speech, null);
  }
});

test("petting gets a reply", () => {
  const engine = new CatEngine({ width: 900, height: 600, random: () => 0.5 });
  engine.configureSpeech({ enabled: true, gapSeconds: 600, phrases: ["I love you"] }, 0);

  engine.pet(1000);
  assert.equal(engine.speech.text, "I love you");
  assert.equal(engine.state, "happy");
});

test("even the hardest possible throw keeps him on screen and lands quickly", () => {
  const width = 1920;
  const height = 1040;
  const engine = new CatEngine({ width, height, random: () => 0.5 });

  // Flick far faster than any real mouse gesture, upwards and sideways.
  engine.beginDrag(engine.x + 40, engine.y + 40, 0);
  engine.dragTo(engine.x + 40 + 4000, engine.y + 40 - 4000, 16);
  engine.endDrag(20);

  let airborneMs = 0;
  for (let frame = 0; frame < 600 && !engine.onGround; frame += 1) {
    engine.step(1 / 60, 20 + frame * (1000 / 60));
    airborneMs = frame * (1000 / 60);

    assert.ok(engine.y >= 0, `left the top of the screen (y=${engine.y})`);
    assert.ok(engine.y <= engine.groundY, `fell through the floor (y=${engine.y})`);
    assert.ok(engine.x >= 0 && engine.x <= engine.maxX, `left the side (x=${engine.x})`);
  }

  assert.equal(engine.onGround, true, "never landed");
  assert.ok(airborneMs < 2500, `took ${Math.round(airborneMs)}ms to settle`);
});


test("pausing mid-drag before letting go drops him instead of throwing him", () => {
  const engine = new CatEngine({ width: 1920, height: 1040, random: () => 0.5 });
  let time = 0;

  engine.beginDrag(600, 500, time);
  for (let step = 0; step < 5; step += 1) {
    time += 16;
    engine.dragTo(600 + step * 50, 500 - step * 40, time);
  }

  // Held still for longer than the sampling window.
  for (let step = 0; step < 8; step += 1) {
    time += 30;
    engine.dragTo(850, 340, time);
  }

  engine.endDrag(time);
  assert.ok(
    Math.hypot(engine.vx, engine.vy) < 60,
    `still had ${Math.hypot(engine.vx, engine.vy).toFixed(0)}px/s after holding still`
  );
});

test("landing hard earns a shake-off, landing gently does not", () => {
  function land(dropFrom) {
    const engine = new CatEngine({ width: 1920, height: 1040, random: () => 0.5 });
    engine.y = engine.groundY - dropFrom;
    engine.onGround = false;
    engine.shakeOnLand = true;
    engine.state = "fall";

    for (let frame = 0; frame < 300 && !engine.onGround; frame += 1) {
      engine.step(1 / 60, frame * (1000 / 60));
    }

    return engine.state;
  }

  assert.equal(land(300), "shake", "a real drop should be shaken off");
  assert.equal(land(1), "idle", "stepping off a kerb should not");

  // His own jump is not something he needs to recover from.
  const jumper = new CatEngine({ width: 1920, height: 1040, random: () => 0.5 });
  jumper.jump(0);
  for (let frame = 0; frame < 400 && !jumper.onGround; frame += 1) {
    jumper.step(1 / 60, frame * (1000 / 60));
  }
  assert.equal(jumper.state, "idle", "a plain jump should not end in a shake");
});

test("a jump arcs the same however rarely frames are drawn", () => {
  function apex(fps) {
    const engine = new CatEngine({ width: 1920, height: 1040, random: () => 0.5 });
    engine.jump(0);
    let highest = engine.y;
    for (let frame = 1; frame < fps * 3 && !engine.onGround; frame += 1) {
      engine.advance(1 / fps, frame * (1000 / fps));
      highest = Math.min(highest, engine.y);
    }
    return engine.groundY - highest;
  }

  const smooth = apex(240);
  assert.ok(Math.abs(apex(30) - smooth) < 1.5, `${apex(30)}px at 30 FPS, ${smooth}px at 240`);
  assert.ok(Math.abs(apex(60) - smooth) < 1.5, `${apex(60)}px at 60 FPS, ${smooth}px at 240`);
});

test("only walking, running, falling and being dragged count as moving", () => {
  const engine = new CatEngine({ width: 900, height: 600, random: () => 0.5 });

  for (const state of ["idle", "sit", "sleep", "loaf", "happy", "shake"]) {
    engine.state = state;
    assert.equal(engine.isMoving, false, `${state} should not need a steady frame rate`);
  }
  for (const state of ["walk", "run"]) {
    engine.state = state;
    assert.equal(engine.isMoving, true, `${state} should`);
  }

  engine.state = "idle";
  engine.jump(0);
  assert.equal(engine.isMoving, true, "in the air");

  engine.pause();
  assert.equal(engine.isMoving, false, "paused, even in the air");

  engine.resume(0);
  engine.beginDrag(engine.x, engine.y, 0);
  assert.equal(engine.isMoving, true, "being dragged");
});

test("a still cat's next event is his next decision or speech, whichever is first", () => {
  const engine = new CatEngine({ width: 900, height: 600, random: () => 0.5 });
  engine.state = "sit";
  engine.nextDecisionAt = 5000;
  assert.equal(engine.nextEventAt(), 5000);

  engine.configureSpeech({ enabled: true, gapSeconds: 60, phrases: ["Meow"] }, 0);
  assert.equal(engine.nextEventAt(), 4000);

  engine.say("Meow", 4000);
  assert.equal(engine.nextEventAt(), 5000);
  engine.nextDecisionAt = 9000;
  assert.equal(engine.nextEventAt(), engine.speech.until);

  // A next line due mid-sentence (a longer hold, or a setting changed while he
  // talks) waits for this one to finish, so it is not an event before then.
  engine.nextSpeechAt = engine.speech.until - 1000;
  assert.equal(engine.nextEventAt(), engine.speech.until);

  // Paused, he decides nothing, but a bubble still has to go away.
  engine.pause();
  assert.equal(engine.nextEventAt(), engine.speech.until);

  // Happiness holds off a decision that is already due.
  const happy = new CatEngine({ width: 900, height: 600, random: () => 0.5 });
  happy.pet(1000);
  happy.nextDecisionAt = 0;
  assert.equal(happy.nextEventAt(), happy.happyUntil);
});

test("a crouch ends in a pounce", () => {
  const engine = new CatEngine({ width: 1920, height: 1040, random: () => 0.5 });
  engine.perform("crouch", 0);
  engine.step(1 / 60, engine.nextDecisionAt);

  assert.equal(engine.state, "jump");
  assert.equal(engine.onGround, false);
});

test("he does what he is asked, unless he is paused or in the air", () => {
  const engine = new CatEngine({ width: 900, height: 600, random: () => 0.5 });
  assert.equal(engine.perform("box", 1000), true);
  assert.equal(engine.state, "box");
  assert.ok(engine.nextDecisionAt > 1000);
  assert.equal(engine.perform("fly", 1000), false);

  engine.pause();
  assert.equal(engine.perform("yarn", 2000), false);
  assert.equal(engine.state, "idle");
});

test("a third quick pet rolls him over, and slow pets never do", () => {
  const engine = new CatEngine({ width: 900, height: 600, random: () => 0.5 });
  for (const now of [0, 3000, 6000]) engine.pet(now);
  assert.equal(engine.state, "happy");

  engine.pet(6500);
  engine.pet(7000);
  assert.equal(engine.state, "roll");
});
