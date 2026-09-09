import assert from "node:assert/strict";
import test from "node:test";

import { unsupportedReason } from "../src/updater.cjs";

test("an installed build can update itself", () => {
  assert.equal(unsupportedReason({ isPackaged: true, env: {} }), null);
});

test("the portable Windows build reports that it cannot update", () => {
  // It runs from a copy of itself in %TEMP%, so there is nothing to replace.
  const reason = unsupportedReason({
    isPackaged: true,
    env: { PORTABLE_EXECUTABLE_FILE: "D:\\Apps\\Kairo.exe" }
  });

  assert.match(reason, /portable/i);
  assert.match(reason, /installer/i, "should point the user at the build that does update");
});

test("running from source never tries to update", () => {
  const reason = unsupportedReason({ isPackaged: false, env: {} });
  assert.match(reason, /source/i);
});

import { EventEmitter } from 'node:events';
import { createUpdater } from '../src/updater.cjs';

function fixture() {
  const backend = new EventEmitter();
  let checks = 0;
  backend.checkForUpdates = async () => { checks++; };
  backend.quitAndInstall = (...args) => { backend.installArgs = args; };
  let id = 0;
  const pending = new Map();
  const timers = {
    setInterval(fn) { pending.set(++id, { fn, interval: true }); return id; },
    setTimeout(fn) { pending.set(++id, { fn, interval: false }); return id; },
    clearInterval(id) { pending.delete(id); },
    clearTimeout(id) { pending.delete(id); }
  };
  const updater = createUpdater({
    app: { isPackaged: true, getVersion: () => '0.2.2' },
    loadUpdater: () => backend, timers
  });
  return { updater, backend, pending, checks: () => checks };
}

test('settings broadcasts do not accumulate or postpone initial checks', () => {
  const { updater, pending } = fixture();
  updater.setEnabled(true);
  const original = [...pending.keys()];
  updater.setEnabled(true);
  assert.deepEqual([...pending.keys()], original);
  updater.setEnabled(false);
  assert.equal(pending.size, 0);
  updater.setEnabled(true);
  assert.equal(pending.size, 2);
  updater.stop();
  assert.equal(pending.size, 0);
});

test('a downloaded update remains ready across automatic and manual checks', async () => {
  const { updater, backend, checks, pending } = fixture();
  updater.setEnabled(true);
  await updater.checkNow();
  backend.emit('update-downloaded', { version: '0.2.3' });
  for (const { fn } of pending.values()) await fn();
  await updater.checkNow();
  assert.equal(checks(), 1);
  assert.equal(updater.status.state, 'ready');
  assert.equal(updater.installNow(), true);
  assert.deepEqual(backend.installArgs, [false, true]);
  updater.stop();
});

test('checks cannot overlap or interrupt a download', async () => {
  const { updater, backend, checks } = fixture();
  let finish;
  backend.checkForUpdates = () => new Promise(resolve => { finish = resolve; });
  const first = updater.checkNow();
  assert.equal(await updater.checkNow(), false);
  finish();
  assert.equal(await first, true);
  backend.emit('update-available', { version: '0.2.3' });
  assert.equal(await updater.checkNow(), false);
});

test('failed checks recover and manual checking works when disabled', async () => {
  const { updater, backend } = fixture();
  updater.setEnabled(false);
  backend.checkForUpdates = async () => { throw new Error('offline'); };
  assert.equal(await updater.checkNow(), false);
  assert.equal(updater.status.state, 'error');
  backend.checkForUpdates = async () => backend.emit('update-not-available');
  assert.equal(await updater.checkNow(), true);
  assert.equal(updater.status.state, 'current');
  assert.equal(updater.installNow(), false);
});
