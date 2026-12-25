import assert from 'node:assert/strict';
import test from 'node:test';
import { localWarningIntervals } from '../public/warning-audio.js';

test('each paired speaker replaces only its own iPad warning', () => {
  const hunters = [{ warningInterval: 350 }, { warningInterval: 1050 }, { warningInterval: 600 }, { warningInterval: 0 }];

  assert.deepEqual(localWarningIntervals(hunters, []), [350, 1050, 600, 0]);
  assert.deepEqual(localWarningIntervals(hunters, [true, false, false, true]), [0, 1050, 600, 0]);
  assert.deepEqual(localWarningIntervals(hunters, [true, false, true, true]), [0, 1050, 0, 0]);
});
