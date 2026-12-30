import test from 'node:test';
import assert from 'node:assert/strict';
import { createYin } from '../src/yin.js';
import { connectDetector, createProgress } from '../src/audio.js';
import { INSTRUMENTS, calibrated } from '../src/tuning.js';

function pluck(hz, rate, length, strength = 0.00015) {
  return Float32Array.from({ length }, (_, i) => {
    const t = i / rate,
      p = 2 * Math.PI * hz * t;
    return (
      strength *
      Math.exp(-0.75 * t) *
      (0.07 * Math.sin(p) + Math.sin(2 * p) + 0.56 * Math.cos(3 * p) + 0.47 * Math.sin(4 * p))
    );
  });
}

test('streaming YIN measures quiet, overtone-dominant guitar strings without snapping to a target', () => {
  for (const rate of [44100, 48000, 96000]) {
    for (const midi of [40, 45, 50, 55, 59, 64]) {
      for (const cents of [-9, 7]) {
        const hz = 440 * 2 ** ((midi - 69 + cents / 100) / 12);
        const sound = pluck(hz, rate, rate);
        const push = createYin(rate);
        let checked = 0;
        for (let i = 0; i < rate; i += 997) {
          push(sound.subarray(i, i + 997), (value, confidence, rms, offset) => {
            if (i + offset < rate / 4) return;
            assert.ok(Math.abs(1200 * Math.log2(value / hz)) < 0.5, [rate, midi, cents, value]);
            assert.ok(confidence > 0.9 && rms > 0);
            checked++;
          });
        }
        assert.ok(checked > 25);
      }
    }
  }
});

test('guitar graph handles mute, reset, silence and a new target on the same mic', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const node = { connect() {}, disconnect() {} };
  let processor;
  const context = {
    sampleRate: 48000,
    createScriptProcessor(size) {
      processor = { ...node, size };
      return processor;
    },
  };
  const guitar = INSTRUMENTS.guitar;
  const session = {
    context,
    source: node,
    progress: createProgress(),
    resumeAfter: 0,
    target: {
      strings: calibrated(guitar.tunings[0].strings, 440),
      a4: 440,
      track() {},
    },
  };
  let note;
  const start = () =>
    connectDetector(session, (value) => {
      note = value;
    });
  function play(data) {
    for (let i = 0; i < data.length; i += 1024) {
      processor.onaudioprocess({ inputBuffer: { getChannelData: () => data.subarray(i, i + 1024) } });
    }
  }
  start();
  const initial = processor;
  play(pluck(82.40689, 48000, 48000));
  assert.ok(Math.abs(note.frequency - 82.40689) < 0.02);
  session.muted = true;
  session.resetStream();
  note = null;
  play(pluck(110, 48000, 48000));
  session.muted = false;
  play(new Float32Array(48000));
  assert.equal(note, null);
  start();
  assert.equal(initial, processor);
  play(pluck(146.832, 48000, 48000));
  assert.ok(Math.abs(note.frequency - 146.832) < 0.02 && !note.held);
  play(new Float32Array(48000));
  t.mock.timers.tick(350);
  assert.equal(note.held, true);
  t.mock.timers.tick(400);
  assert.equal(note, null);
  session.disconnect();
  assert.equal(processor.onaudioprocess, null);
});
