import test from 'node:test';
import assert from 'node:assert/strict';
import { meterZone } from '../src/meter.js';

test('mobile meter colors honor the tuner lock and mute held readings', () => {
  assert.equal(meterZone(null, false, false), null);
  assert.equal(meterZone(0, true, true), null);
  assert.equal(meterZone(2, false, true), 'accent');
  assert.equal(meterZone(-5, false, false), 'close');
  assert.equal(meterZone(5.1, false, false), 'off');
  assert.equal(meterZone(-5.2, false, false, 'close'), 'close');
  assert.equal(meterZone(4.8, false, false, 'off'), 'off');
});
