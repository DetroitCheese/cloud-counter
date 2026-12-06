'use strict';

const LIMIT = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class CounterError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function parseCommand(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      typeof body.requestId !== 'string' || !UUID.test(body.requestId)) {
    throw new CounterError(400, 'A valid request ID is required.');
  }
  const { action } = body;
  let command;
  if (action === 'increment' || action === 'decrement') {
    const step = body.step === undefined ? 1 : body.step;
    if (![1, 5, 10, 100].includes(step)) throw new CounterError(400, 'Invalid step.');
    command = { action, step };
  } else if (action === 'allowNegative') {
    if (typeof body.value !== 'boolean') throw new CounterError(400, 'A Boolean value is required.');
    command = { action, value: body.value };
  } else if (action === 'reset' || action === 'undo') {
    command = { action };
  } else {
    throw new CounterError(400, 'Unknown counter action.');
  }
  if (Object.keys(body).some(k => k !== 'requestId' && !Object.hasOwn(command, k))) {
    throw new CounterError(400, 'Unexpected command field.');
  }
  return { id: body.requestId.toLowerCase(), command };
}

// The caller holds the shared row lock until the resulting state and request ID commit.
function applyCommand(previous, command, at = Date.now()) {
  const s = { ...previous };
  const before = s.count;
  const allowed = n => s.allowNegative ? n : Math.max(0, n);
  let kind = command.action;
  let next = before;

  switch (kind) {
    case 'increment': next = before + command.step; break;
    case 'decrement': next = allowed(before - command.step); break;
    case 'reset': next = 0; break;
    case 'allowNegative':
      s.allowNegative = command.value;
      next = allowed(before);
      kind = 'limit';
      break;
    case 'undo': {
      const i = s.undoStack.findLastIndex(n => allowed(n) !== before);
      if (i < 0) return previous;
      next = allowed(s.undoStack[i]);
      s.undoStack = s.undoStack.slice(0, i);
      break;
    }
    default: throw new CounterError(400, 'Unknown counter action.');
  }
  if (!Number.isSafeInteger(next)) throw new CounterError(409, 'Counter limit reached.');
  if (before !== next) {
    if (kind !== 'undo') s.undoStack = [...s.undoStack, before].slice(-LIMIT);
    s.count = next;
    s.totalOperations++;
    s.highest = Math.max(s.highest, next);
    s.lowest = Math.min(s.lowest, next);
    s.history = [{ kind, before, after: next, at }, ...s.history].slice(0, LIMIT);
  } else if (s.allowNegative === previous.allowNegative) {
    return previous;
  }
  s.revision++;
  if (!Number.isSafeInteger(s.totalOperations) || !Number.isSafeInteger(s.revision)) {
    throw new CounterError(409, 'Counter limit reached.');
  }
  return s;
}

module.exports = { CounterError, parseCommand, applyCommand };
