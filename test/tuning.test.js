import test from 'node:test';
import assert from 'node:assert/strict';
import { createYin } from '../src/yin.js';
import { identifyNote, INSTRUMENTS } from '../src/tuning.js';

const guitar = INSTRUMENTS.guitar;
const chromatic = guitar.tunings.find(t => t.name === 'Chromatic');

function measure(hz, tuning, sampleRate) {
  const samples = Float32Array.from({ length: sampleRate / 3 }, (_, i) => {
    const phase = 2 * Math.PI * hz * i / sampleRate;
    return 0.4 * Math.sin(phase) + 0.2 * Math.sin(2 * phase);
  });
  let frequency;
  createYin(sampleRate)(samples, hz => { frequency = hz; });
  assert.ok(frequency);
  return identifyNote(frequency, tuning.strings);
}

test('CGCEGC and chromatic mode recognize C in all three octaves', () => {
  const variant = guitar.tunings.find(t => t.name.includes('CGCEGC'));
  for (const rate of [44100, 48000]) {
    for (const [hz, octave, label] of [[65.406, 2, '6'], [130.813, 3, '4'], [261.626, 4, '1']]) {
      for (const tuning of [variant, chromatic]) {
        const result = measure(hz, tuning, rate);
        assert.equal(result.note, 'C');
        assert.equal(result.octave, octave);
        assert.equal(result.string?.label, tuning === variant ? label : undefined);
        assert.ok(Math.abs(result.cents) <= 2);
      }
    }
  }
});

test('chromatic mode measures cents against the nearest semitone', () => {
  assert.deepEqual(chromatic.strings, []);
  for (const cents of [-24, 17]) {
    const result = measure(277.183 * 2 ** (cents / 1200), chromatic, 48000);
    assert.equal(result.note, 'C♯');
    assert.equal(result.octave, 4);
    assert.ok(Math.abs(result.cents - cents) < 1);
  }
});

test('all guitar string targets match their expected pitches, low to high', () => {
  const expected = {
    Standard: [40, 45, 50, 55, 59, 64],
    '½ step down': [39, 44, 49, 54, 58, 63],
    'Drop D': [38, 45, 50, 55, 59, 64],
    'Drop C': [36, 43, 48, 53, 57, 62],
    'Open D': [38, 45, 50, 54, 57, 62],
    DADGAD: [38, 45, 50, 55, 57, 62],
    'Open C': [36, 43, 48, 55, 60, 64],
    'Open C · CGCEGC': [36, 43, 48, 52, 55, 60],
  };
  for (const [name, notes] of Object.entries(expected)) {
    const { strings } = guitar.tunings.find(t => t.name === name);
    assert.deepEqual(strings.map(s => Math.round(69 + 12 * Math.log2(s.frequency / 440))), notes);
  }
});
