'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { applyCommand, parseCommand } = require('../lib/counter');
const { mutate } = require('../lib/store');

const blank = () => ({ count: 0, allowNegative: false, totalOperations: 0, highest: 0, lowest: 0, history: [], undoStack: [], revision: 0 });
const run = (s, action, args = {}) => applyCommand(s, parseCommand({ action, requestId: randomUUID(), ...args }).command, 123);

test('counts and resets preserve extrema, history and global undo', () => {
  const start = blank();
  let s = run(start, 'increment', { step: 10 });
  assert.deepEqual(s.history[0], { kind: 'increment', before: 0, after: 10, at: 123 });
  s = run(s, 'decrement', { step: 5 });
  s = run(s, 'reset');
  s = run(s, 'undo');
  assert.deepEqual([s.count, s.highest, s.lowest, s.totalOperations, s.revision], [5, 10, 0, 4, 4]);
  assert.deepEqual(s.undoStack, [0, 10]);
  assert.deepEqual(start, blank());
  assert.equal(run(run(s, 'undo'), 'undo').count, 0);
});

test('negative clamp is recorded and equivalent undo values are skipped', () => {
  let s = run(blank(), 'allowNegative', { value: true });
  assert.deepEqual([s.totalOperations, s.revision], [0, 1]);
  s = run(s, 'increment');
  s = run(s, 'decrement', { step: 5 });
  s = run(s, 'decrement');
  s = run(s, 'allowNegative', { value: false });
  assert.deepEqual([s.count, s.lowest, s.highest, s.history[0].kind], [0, -5, 1, 'limit']);
  s = run(s, 'undo');
  assert.deepEqual([s.count, s.undoStack, s.lowest], [1, [0], -5]);
});

test('no-ops preserve revision, elapsed history and object identity', () => {
  const s = blank();
  for (const cmd of [{ action: 'decrement', step: 100 }, { action: 'reset' }, { action: 'undo' }, { action: 'allowNegative', value: false }]) {
    assert.equal(applyCommand(s, cmd), s);
  }
});

test('history and undo retain only the latest 100 changes', () => {
  let s = blank();
  for (let i = 0; i < 102; i++) s = run(s, 'increment');
  assert.deepEqual([s.count, s.history.length, s.undoStack.length, s.undoStack[0], s.history.at(-1).before], [102, 100, 100, 2, 2]);
});

test('invalid commands, extra snapshot fields and unsafe integers are rejected', () => {
  for (const x of [{ action: 'saveAll' }, { action: 'undo', count: 40 }, { action: 'decrement', step: '5' }, { action: 'increment', step: null },
    { action: 'allowNegative', value: 'false' }, { action: 'undo', requestId: 'not-a-uuid' }]) {
    assert.throws(() => parseCommand({ requestId: randomUUID(), ...x }), { status: 400 });
  }
  assert.throws(() => run({ ...blank(), count: Number.MAX_SAFE_INTEGER }, 'increment'), { status: 409 });
  assert.throws(() => run({ ...blank(), revision: Number.MAX_SAFE_INTEGER }, 'increment'), { status: 409 });
});

function fakeDB(initial = blank()) {
  let saved = initial;
  let savedIDs = new Map();
  const log = [];
  return { log, connect: async () => {
    let s, ids;
    return { release: () => log.push('release'), query: async (q, p = []) => {
      log.push(q);
      if (q === 'BEGIN') { s = saved; ids = new Map(savedIDs); }
      else if (q.endsWith('FOR UPDATE')) return { rows: [{ snapshot: s }] };
      else if (q.startsWith('INSERT')) {
        if (ids.has(p[0])) return { rowCount: 0 };
        ids.set(p[0], p[1]);
        return { rowCount: 1 };
      } else if (q.startsWith('SELECT command')) return { rows: [{ matches: JSON.stringify(ids.get(p[0])) === JSON.stringify(p[1]) }] };
      else if (q.startsWith('UPDATE')) s = p[0];
      else if (q === 'COMMIT') { saved = s; savedIDs = ids; }
      else if (q !== 'ROLLBACK') throw Error('Unexpected query');
      return {};
    } };
  } };
}

test('transaction locks before deduplication, returns latest on retry, and rejects reused IDs', async () => {
  const db = fakeDB();
  const req = parseCommand({ requestId: randomUUID(), action: 'increment', step: 5 });
  assert.equal((await mutate(req, db)).count, 5);
  const second = { ...req, id: randomUUID() };
  assert.equal((await mutate(second, db)).count, 10);
  assert.equal((await mutate(req, db)).count, 10);
  assert.ok(db.log[1].endsWith('FOR UPDATE'));
  await assert.rejects(mutate({ ...req, command: { action: 'reset' } }, db), { status: 409 });
  assert.deepEqual(db.log.slice(-2), ['ROLLBACK', 'release']);
  assert.equal(db.log.filter(q => q.startsWith('UPDATE')).length, 2);
});

test('a no-op retry stays a no-op after later mutations', async () => {
  const db = fakeDB();
  const req = { id: randomUUID(), command: { action: 'reset' } };
  assert.equal((await mutate(req, db)).revision, 0);
  await mutate({ id: randomUUID(), command: { action: 'increment', step: 1 } }, db);
  assert.equal((await mutate(req, db)).count, 1);
});
