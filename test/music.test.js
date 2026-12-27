import test from 'node:test';
import assert from 'node:assert/strict';
import { calibrated, identifyNote, nearestMidi, referenceNote } from '../src/tuning.js';
import { guides } from '../src/guides.js';
import { bySlug } from '../src/pages.js';

// Independent fixtures for concert pitches, written in hundredths of a hertz.
// Intervals are adjacent semitones in physical order, including reentrant G.
const targets = {
  standard: ['E2 A2 D3 G3 B3 E4', [8241,11000,14683,19600,24694,32963], [5,5,5,4,5], [0,0,0,0,0,0]],
  'half-step-down': ['E♭2 A♭2 D♭3 G♭3 B♭3 E♭4', [7778,10383,13859,18500,23308,31113], [5,5,5,4,5], [-1,-1,-1,-1,-1,-1]],
  'drop-d': ['D2 A2 D3 G3 B3 E4', [7342,11000,14683,19600,24694,32963], [7,5,5,4,5], [-2,0,0,0,0,0]],
  'drop-c': ['C2 G2 C3 F3 A3 D4', [6541,9800,13081,17461,22000,29366], [7,5,5,4,5], [-4,-2,-2,-2,-2,-2]],
  'open-d': ['D2 A2 D3 F♯3 A3 D4', [7342,11000,14683,18500,22000,29366], [7,5,4,3,5], [-2,0,0,-1,-2,-2]],
  'open-c': ['C2 G2 C3 G3 C4 E4', [6541,9800,13081,19600,26163,32963], [7,5,7,5,4], [-4,-2,-2,0,1,0]],
  cgcegc: ['C2 G2 C3 E3 G3 C4', [6541,9800,13081,16481,19600,26163], [7,5,4,3,5], [-4,-2,-2,-3,-4,-4]],
  dadgad: ['D2 A2 D3 G3 A3 D4', [7342,11000,14683,19600,22000,29366], [7,5,5,2,5], [-2,0,0,0,-2,-2]],
  bass: ['E1 A1 D2 G2', [4120,5500,7342,9800], [5,5,5]],
  ukulele: ['G4 C4 E4 A4', [39200,26163,32963,44000], [-7,4,5]],
  mandolin: ['G3 D4 A4 E5', [19600,29366,44000,65926], [7,7,7]],
};

test('every preset is covered by independent fixtures and a guide', () => {
  const all = ['', ...Object.keys(targets), 'chromatic'].sort();
  assert.deepEqual(Object.keys(bySlug).sort(), all);
  assert.deepEqual(Object.keys(guides).sort(), all);
  assert.deepEqual([...guides[''].related].sort(), all.slice(1));
});

for (const [slug, [notes, hundredths, intervals, changes]] of Object.entries(targets)) {
  test(slug + ' string numbers, spellings, intervals, reference frequencies and recalibration', () => {
    const { strings } = bySlug[slug].tuning;
    assert.equal(strings.map(s => s.note + s.octave).join(' '), notes);
    assert.equal(strings.map(s => s.label).join(''), changes ? '654321' : '4321');
    assert.deepEqual(strings.map(s => Math.round(s.frequency * 100)), hundredths);
    assert.deepEqual(strings.slice(1).map((s,i) => s.midi - strings[i].midi), intervals);
    if (changes) assert.deepEqual(strings.map((s,i) => s.midi - bySlug.standard.tuning.strings[i].midi), changes);
    for (const a4 of [415, 432, 440, 442, 466]) {
      const shifted = calibrated(strings, a4);
      shifted.forEach(({ frequency, midi }, i) => {
        assert.ok(Math.abs(frequency - strings[i].frequency * a4 / 440) < 1e-9);
        assert.equal(nearestMidi(frequency, a4), midi);
        assert.equal(referenceNote(midi, a4).frequency, frequency);
        for (const cents of [-16,0,19]) {
          const hz = frequency * 2 ** (cents/1200);
          const result = identifyNote(hz, shifted, a4);
          assert.equal(result.string, shifted[i]);
          assert.equal(result.cents, cents);
          assert.equal(identifyNote(hz, [], a4).cents, cents);
        }
      });
    }
  });
}

function verifyChord(slug, name, shape) {
  const roots = { C: 0, D: 2, 'E♭': 3, E: 4, F: 5, G: 7, 'A♭': 8, A: 9, 'D♭': 1 };
  const qualities = { '': [0,4,7], m: [0,3,7], '5': [0,7], sus4: [0,5,7], add9: [0,2,4,7] };
  const [, root, quality] = name.match(/^([A-G]♭?)(.*)$/);
  assert.match(shape, /^[0-9x]{6}$/);
  const sounding = [...shape].flatMap((f,i) => f === 'x' ? [] : [bySlug[slug].tuning.strings[i].midi + Number(f)]);
  assert.equal(Math.min(...sounding) % 12, roots[root], name + ' bass');
  const actual = sounding.map(midi => (midi - roots[root]) % 12);
  assert.deepEqual([...new Set(actual)].sort((a,b) => a-b), qualities[quality], name + ' ' + shape);
  const fingers = [...shape].map(Number).filter(Boolean);
  assert.ok(!fingers.length || Math.max(...fingers) - Math.min(...fingers) <= 3);
}

for (const [slug, { chords }] of Object.entries(guides)) {
  if (chords) test(slug + ' diagrams sound the named chords', () => {
    for (const [name, shape] of chords) verifyChord(slug, name, shape);
  });
}

test('CGCEGC movable minor chord, capo examples and string tension claim', () => {
  verifyChord('cgcegc', 'Em', '444344');
  const midi = bySlug.cgcegc.tuning.strings.map(s => s.midi);
  assert.deepEqual(midi.map(note => note + 2), bySlug['open-d'].tuning.strings.map(s => s.midi));
  assert.deepEqual(midi.map(note => note + 3), [39,46,51,55,58,63]);
  assert.deepEqual([2,3,4,5].map(fret => (midi[0]+fret)%12), [2,3,4,5]);
  assert.equal(Math.round(100 * (2 ** (-4/12)) ** 2), 63);
});

test('guide unisons and harmonic checks match the open strings', () => {
  const at = (slug, string, fret = 0) => bySlug[slug].tuning.strings.at(-string).midi + fret;
  for (const [slug, fretChecks] of [
    ['standard', [5,5,5,4,5]], ['mandolin', [7,7,7]],
  ]) {
    fretChecks.forEach((fret,i) => {
      const string = fretChecks.length + 1 - i;
      assert.equal(at(slug, string, fret), at(slug, string - 1));
    });
  }
  for (const [slug, a, fret, b, otherFret] of [
    ['standard', 6,12,4,2], ['drop-d', 6,12,4,0], ['drop-c', 6,12,4,0],
    ['open-d', 1,7,2,12], ['open-c', 4,12,2,0], ['cgcegc', 4,12,1,0],
    ['cgcegc', 6,12,4,0], ['cgcegc', 5,12,2,0], ['dadgad', 5,12,2,0],
    ['dadgad', 4,12,1,0], ['ukulele', 4,2,1,0], ['ukulele', 2,3,4,0],
  ]) assert.equal(at(slug,a,fret), at(slug,b,otherFret), slug);
});

test('chromatic tone picker from C1 through B5 maps back to the same pitch', () => {
  for (const a4 of [415,440,466]) {
    for (let midi = 24; midi < 84; midi++) {
      const { frequency, note, octave } = referenceNote(midi, a4);
      const [lo,hi] = bySlug.chromatic.tuning.range;
      assert.ok(frequency > lo && frequency < hi);
      assert.equal(nearestMidi(frequency,a4), midi);
      assert.deepEqual(identifyNote(frequency, [], a4), { note, octave, string: null, cents: 0 });
    }
  }
});
