import test from 'node:test';
import assert from 'node:assert/strict';
import { calibrated, detectPitch, INSTRUMENTS } from '../src/tuning.js';
import { connectDetector, createFilter, createProgress, pluck } from '../src/audio.js';
import { microphoneError } from '../src/useAudio.js';

function signal(frequency, rate, size) {
  return Float32Array.from({ length: size }, (_, i) => {
    const phase = 2 * Math.PI * i * frequency / rate;
    return 0.3 * Math.sin(phase) + 0.1 * Math.sin(2 * phase);
  });
}

test('all preset targets stay within a cent on synthetic input at common sample rates', () => {
  for (const rate of [44100, 48000]) {
    for (const instrument of Object.values(INSTRUMENTS)) {
      for (const a4 of [415, 440, 466]) {
        const tested = new Set();
        for (const tuning of instrument.tunings) {
          for (const { frequency } of calibrated(tuning.strings, a4)) {
            if (tested.has(frequency)) continue;
            tested.add(frequency);
            const samples = signal(frequency, rate, instrument.sampleSize);
            const result = detectPitch(samples, rate, instrument.range);
            assert.ok(Math.abs(1200 * Math.log2(result.frequency / frequency)) < 1, frequency);
          }
        }
      }
    }
  }
});

test('a short dropout, octave outlier and weak neighbor do not move the needle', () => {
  const filter = createFilter();
  const sample = (frequency, time, rms = 0.2) => filter({ frequency, confidence: 1, rms }, time, 440);
  sample(110, 0);
  sample(110, 80);
  assert.equal(sample(220, 160).frequency, 110);
  assert.equal(sample(110, 240).frequency, 110);
  assert.equal(sample(124, 320, 0.003).frequency, 110);
  assert.equal(sample(null, 400).held, false);
  assert.equal(sample(null, 560).held, true);
  assert.equal(sample(220, 640).frequency, 220);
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

test('switching analysis sizes reuses capture and suppresses reference playback', () => {
  let hz = 110;
  const processors = [];
  const source = { connect() {}, disconnect() {} };
  const context = {
    sampleRate: 96000,
    createScriptProcessor(size) {
      const processor = { ...source, size };
      processors.push(processor);
      return processor;
    },
    createAnalyser() {
      return { ...source, getFloatTimeDomainData(samples) {
        samples.set(signal(hz, context.sampleRate, samples.length));
      } };
    },
  };
  const session = { context, source, progress: createProgress() };
  const detected = [];
  function select(range, size) {
    session.target = { strings: [], range, a4: 440 };
    session.filter = createFilter();
    connectDetector(session, size, note => detected.push(note.frequency));
    processors.at(-1).onaudioprocess();
  }
  select([55, 380], 4096);
  session.muted = true;
  select([55, 380], 4096);
  assert.equal(detected.length, 1);
  assert.equal(processors.length, 1);
  session.muted = false;
  hz = 41.2;
  select([32, 180], 8192);
  assert.equal(processors[0].onaudioprocess, null);
  select([30, 1600], 4096);
  assert.equal(processors[1].onaudioprocess, null);
  assert.equal(processors.at(-1).size, 4096);
  assert.deepEqual(detected.map(n => +n.toFixed(1)), [110, 41.2, 41.2]);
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
