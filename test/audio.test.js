import test from 'node:test';
import assert from 'node:assert/strict';
import { calibrated, INSTRUMENTS } from '../src/tuning.js';
import { connectDetector, createProgress, pluck } from '../src/audio.js';
import { tracker } from '../src/tracker.js';
import { createYin } from '../src/yin.js';
import { microphoneError } from '../src/useAudio.js';

function signal(frequency, rate, size) {
  return Float32Array.from({ length: size }, (_, i) => {
    const phase = 2 * Math.PI * i * frequency / rate;
    return 0.3 * Math.sin(phase) + 0.1 * Math.sin(2 * phase);
  });
}

test('all preset targets stay within a cent on synthetic input at common sample rates', () => {
  for (const rate of [44100, 48000, 96000]) {
    for (const instrument of Object.values(INSTRUMENTS)) {
      for (const a4 of [415, 440, 466]) {
        const tested = new Set();
        for (const tuning of instrument.tunings) {
          for (const { frequency } of calibrated(tuning.strings, a4)) {
            if (tested.has(frequency)) continue;
            tested.add(frequency);
            const samples = signal(frequency, rate, rate / 3);
            let measured;
            createYin(rate)(samples, hz => { measured = hz; });
            assert.ok(Math.abs(1200 * Math.log2(measured / frequency)) < 1, frequency);
          }
        }
      }
    }
  }
});

test('adaptive tracker guards a fading string against partials and releases on a new attack', () => {
  const read = tracker(false, 442);
  for (let i = 0; i < 30; i++) read(110, i * 20, 1, -30 - i);
  assert.equal(read(220, 600, 1, -60), null);
  assert.equal(read(220, 620, 1, -61), null);
  assert.equal(read(220, 640, 1, -25), null);
  assert.equal(read(220, 740, 1, -26), null);
  assert.equal(read(220, 760, 1, -27), null);
  assert.equal(read(220, 780, 1, -28), 220);
});

test('completion needs a stable reading per string in a single tuning, at most once per session', () => {
  const progress = createProgress();
  const strings = calibrated(INSTRUMENTS.bass.tunings[0].strings, 442);
  let now = 0;
  let completions = 0;
  function play(target, frames, confidence = 1, cents = 0) {
    for (let frame = 0; frame < frames; frame++) {
      const result = { frequency: target.frequency * 2 ** (cents / 1200), confidence };
      if (progress.observe(result, strings, 442, now += 90)) completions++;
    }
  }
  play(strings[0], 10);
  progress.reset();
  for (const target of strings.slice(1)) play(target, 10);
  play(strings[0], 4);
  play(strings[0], 5, 0.8);
  play(strings[0], 5, 1, 3);
  play(strings[0], 4);
  now += 1000;
  play(strings[0], 4);
  assert.equal(completions, 0);
  play(strings[0], 10);
  assert.equal(completions, 1);
  progress.reset();
  for (const target of strings) play(target, 10);
  assert.equal(completions, 1);
  assert.equal(progress.observe({ frequency: 442, confidence: 1 }, [], 442, now), false);
});

test('every preset and chromatic mode share one continuous mic and suppress references', () => {
  const source = { connect() {}, disconnect() {} };
  let processor;
  const context = {
    sampleRate: 96000,
    createScriptProcessor(size) {
      assert.equal(processor, undefined);
      assert.equal(size, 1024);
      return processor = { ...source };
    },
  };
  const session = { context, source, progress: createProgress(), resumeAfter: 0 };
  let detected;
  function play(hz) {
    const pcm = signal(hz, context.sampleRate, 32768);
    for (let i = 0; i < pcm.length; i += 1024) {
      processor.onaudioprocess({ inputBuffer: { getChannelData: () => pcm.subarray(i, i + 1024) } });
    }
  }
  for (const { tunings } of Object.values(INSTRUMENTS)) {
    for (const tuning of tunings) {
      const strings = calibrated(tuning.strings, 442);
      session.target = { strings, a4: 442 };
      session.progress.reset();
      connectDetector(session, note => { detected = note; });
      detected = null;
      session.muted = true;
      play(110);
      assert.equal(detected, null);
      session.muted = false;
      const frequency = strings[0]?.frequency ?? 1046.5;
      play(frequency);
      assert.ok(Math.abs(detected.frequency - frequency) < 0.05, tuning.name);
    }
  }
  session.disconnect();
});

test('reference tones use exact calibrated frequencies without microphone access', () => {
  const frequencies = [];
  const node = { connect() {}, disconnect() {}, start() {}, stop() {} };
  const context = {
    currentTime: 0,
    createOscillator: () => ({ ...node, frequency: { setValueAtTime(f) { frequencies.push(f); } }, setPeriodicWave() {} }),
    createPeriodicWave() {},
    createGain: () => ({ ...node, gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} } }),
  };
  const strings = calibrated(INSTRUMENTS.mandolin.tunings[0].strings, 442);
  strings.forEach(string => pluck(context, string, () => {}).stop());
  assert.deepEqual(frequencies, strings.map(string => string.frequency));
  assert.equal(frequencies[2], 442);
});

test('capture recovery distinguishes denied permission and missing hardware', () => {
  assert.match(microphoneError('NotAllowedError'), /site settings/);
  assert.match(microphoneError('NotFoundError'), /Connect an input/);
  assert.match(microphoneError('OverconstrainedError'), /default microphone/);
});
