import assert from 'node:assert/strict';
import test from 'node:test';
import { localWarningLevels } from '../public/warning-audio.js';

test('each paired speaker replaces only its own iPad warning', () => {
  const hunters = [{ warning: 2 }, { warning: 1 }, { warning: 2 }, { warning: 0 }];

  assert.deepEqual(localWarningLevels(hunters, []), [2, 1, 2, 0]);
  assert.deepEqual(localWarningLevels(hunters, [true, false, false, true]), [0, 1, 2, 0]);
  assert.deepEqual(localWarningLevels(hunters, [true, false, true, true]), [0, 1, 0, 0]);
});
