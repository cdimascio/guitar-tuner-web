export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const A4 = 440;

export function frequencyFor(midi, a4 = A4) {
  return a4 * 2 ** ((midi - 69) / 12);
}

export function calibrated(strings, a4 = A4) {
  if (a4 === A4) return strings;
  return strings.map(string => ({ ...string, frequency: frequencyFor(string.midi, a4) }));
}

export function referenceNote(midi, a4) {
  return { midi, note: NOTE_NAMES[midi % 12], octave: Math.floor(midi / 12) - 1,
    label: String(midi), frequency: frequencyFor(midi, a4) };
}

function preset(name, pitches) {
  const strings = pitches.split(' ').map((pitch, index, all) => {
    const note = pitch.slice(0, -1);
    const octave = Number(pitch.at(-1));
    const semitone = NOTE_NAMES.indexOf(note[0]) + (note.endsWith('♯') ? 1 : note.endsWith('♭') ? -1 : 0);
    const midi = (octave + 1) * 12 + semitone;
    return { note, octave, midi, frequency: frequencyFor(midi), label: String(all.length - index) };
  });
  return { name, strings };
}

const chromatic = { name: 'Chromatic', strings: [], range: [30, 1600] };

export const INSTRUMENTS = {
  guitar: {
    tunings: [
      preset('Standard', 'E2 A2 D3 G3 B3 E4'),
      preset('½ step down', 'E♭2 A♭2 D♭3 G♭3 B♭3 E♭4'),
      preset('Drop D', 'D2 A2 D3 G3 B3 E4'),
      preset('Drop C', 'C2 G2 C3 F3 A3 D4'),
      preset('Open D', 'D2 A2 D3 F♯3 A3 D4'),
      preset('DADGAD', 'D2 A2 D3 G3 A3 D4'),
      preset('Open C', 'C2 G2 C3 G3 C4 E4'),
      preset('Open C · CGCEGC', 'C2 G2 C3 E3 G3 C4'),
      chromatic,
    ],
  },
  bass: { tunings: [preset('Standard', 'E1 A1 D2 G2'), chromatic] },
  ukulele: { tunings: [preset('Standard', 'G4 C4 E4 A4'), chromatic] },
  mandolin: { tunings: [preset('Standard', 'G3 D4 A4 E5'), chromatic] },
};

export function nearestMidi(frequency, a4 = A4) {
  return Math.round(69 + 12 * Math.log2(frequency / a4));
}

function centsFrom(frequency, target) {
  return 1200 * Math.log2(frequency / target);
}

export function identifyNote(frequency, strings, a4 = A4) {
  let selected = null;
  let distance = 250;
  for (const string of strings) {
    const delta = Math.abs(centsFrom(frequency, string.frequency));
    if (delta <= distance && (!selected || delta < distance)) {
      distance = delta;
      selected = string;
    }
  }
  const midi = nearestMidi(frequency, a4);
  const target = selected?.frequency ?? frequencyFor(midi, a4);
  return {
    note: selected?.note ?? NOTE_NAMES[midi % 12],
    octave: selected?.octave ?? Math.floor(midi / 12) - 1,
    cents: Math.round(centsFrom(frequency, target) * 10) / 10,
    string: selected,
  };
}
