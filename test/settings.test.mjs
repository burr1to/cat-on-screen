import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createStore, normalise, DEFAULTS, LIMITS, SAVE_DELAY_MS } from "../src/settings.cjs";

test("garbage in the settings file falls back to defaults instead of throwing", () => {
  for (const input of [null, undefined, 42, "nope", [], { scale: "big" }]) {
    const settings = normalise(input);
    assert.equal(settings.scale, DEFAULTS.scale);
    assert.ok(settings.phrases.length > 0);
  }
});

test("numeric settings are clamped to their limits", () => {
  assert.equal(normalise({ scale: 99 }).scale, LIMITS.scale.max);
  assert.equal(normalise({ scale: -5 }).scale, LIMITS.scale.min);
  assert.equal(
    normalise({ speechGapSeconds: 100000 }).speechGapSeconds,
    LIMITS.speechGapSeconds.max
  );
  assert.equal(normalise({ floorOffset: 9999 }).floorOffset, LIMITS.floorOffset.max);
});

test("a null floor offset means auto, and a number is kept", () => {
  assert.equal(normalise({}).floorOffset, null);
  assert.equal(normalise({ floorOffset: null }).floorOffset, null);
  assert.equal(normalise({ floorOffset: 64 }).floorOffset, 64);
});

test("phrases are trimmed, blanks dropped, and an empty list restores defaults", () => {
  const settings = normalise({ phrases: ["  Meow  ", "", "   ", "Hello", 7, null] });
  assert.deepEqual(settings.phrases, ["Meow", "Hello"]);

  assert.deepEqual(normalise({ phrases: [] }).phrases, [...DEFAULTS.phrases]);
  assert.deepEqual(normalise({ phrases: ["", "  "] }).phrases, [...DEFAULTS.phrases]);
});

test("phrase count and length are bounded", () => {
  const many = Array.from({ length: 500 }, (_, index) => `line ${index}`);
  assert.equal(normalise({ phrases: many }).phrases.length, LIMITS.phrases.max);

  const long = normalise({ phrases: ["x".repeat(400)] }).phrases[0];
  assert.equal(long.length, LIMITS.phrases.length);
});

test("automatic updates are on by default and can be turned off", () => {
  assert.equal(DEFAULTS.autoUpdate, true);
  assert.equal(normalise({}).autoUpdate, true);
  assert.equal(normalise({ autoUpdate: false }).autoUpdate, false);
  // Junk should not silently disable updates.
  assert.equal(normalise({ autoUpdate: "no" }).autoUpdate, true);
});

test("a burst of changes is saved once, and a pending save is not lost on quit", (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "kairo-settings-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  t.mock.timers.enable({ apis: ["setTimeout"] });

  const writes = [];
  const write = fs.writeFileSync;
  t.mock.method(fs, "writeFileSync", (file, ...rest) => {
    writes.push(file);
    return write(file, ...rest);
  });

  const store = createStore(directory, { timers: globalThis });
  const saved = () => JSON.parse(fs.readFileSync(store.file, "utf8"));

  // Dragging a slider through twenty steps.
  for (let seconds = 60; seconds < 160; seconds += 5) store.update({ speechGapSeconds: seconds });
  assert.equal(store.get().speechGapSeconds, 155, "reads see a change straight away");
  assert.equal(writes.length, 0);

  t.mock.timers.tick(SAVE_DELAY_MS);
  assert.equal(writes.length, 1);
  assert.equal(saved().speechGapSeconds, 155);

  // Setting a value it already has is not worth a write.
  store.update({ speechGapSeconds: 155 });
  t.mock.timers.tick(SAVE_DELAY_MS);
  assert.equal(writes.length, 1);

  store.update({ scale: 7 });
  store.flush();
  assert.equal(writes.length, 2);
  assert.equal(saved().scale, 7);

  store.flush();
  assert.equal(writes.length, 2, "nothing left to flush");
});
