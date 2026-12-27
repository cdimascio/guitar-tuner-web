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
    range: [55, 380], sampleSize: 4096,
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
  bass: { range: [32, 180], sampleSize: 8192, tunings: [preset('Standard', 'E1 A1 D2 G2'), chromatic] },
  ukulele: { range: [180, 700], sampleSize: 4096, tunings: [preset('Standard', 'G4 C4 E4 A4'), chromatic] },
  mandolin: { range: [170, 720], sampleSize: 4096, tunings: [preset('Standard', 'G3 D4 A4 E5'), chromatic] },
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

// YIN's cumulative mean normalized difference function is less likely to lock
// onto an overtone than a simple correlation peak. Bounds are instrument-specific.
export function detectPitch(buffer, sampleRate, range) {
  const size = buffer.length;
  let mean = 0;
  for (let i = 0; i < size; i++) mean += buffer[i];
  mean /= size;
  const centered = new Float32Array(size);
  let energy = 0;
  for (let i = 0; i < size; i++) { centered[i] = buffer[i] - mean; energy += centered[i] * centered[i]; }
  const rms = Math.sqrt(energy / size);
  // A plucked string loses level quickly. Keep the gate low enough to follow
  // its sustain, while still ignoring the room's near-silence floor.
  if (rms < 0.0018) return { rms, frequency: null };
  const minLag = Math.max(2, Math.floor(sampleRate / range[1]));
  const maxLag = Math.min(size >> 1, Math.ceil(sampleRate / range[0]));
  const difference = new Float32Array(maxLag + 1);
  const normalized = new Float32Array(maxLag + 1);
  const comparisonSize = size - maxLag;
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < comparisonSize; i++) { const delta = centered[i] - centered[i + lag]; sum += delta * delta; }
    difference[lag] = sum;
  }
  normalized[0] = 1;
  let runningSum = 0;
  for (let lag = 1; lag <= maxLag; lag++) {
    runningSum += difference[lag];
    normalized[lag] = runningSum ? difference[lag] * lag / runningSum : 1;
  }
  let bestLag = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (normalized[lag] < 0.16) {
      while (lag < maxLag && normalized[lag + 1] < normalized[lag]) lag++;
      bestLag = lag;
      break;
    }
  }
  if (bestLag < 0) {
    // At the end of a note, a random noise bump can look like a pitch. Keep
    // only a fairly clear CMND valley rather than forcing a weak guess.
    let bestValue = 0.22;
    for (let lag = minLag; lag <= maxLag; lag++) if (normalized[lag] < bestValue) { bestValue = normalized[lag]; bestLag = lag; }
  }
  if (bestLag < 0) return { rms, frequency: null };
  const left = normalized[Math.max(1, bestLag - 1)], center = normalized[bestLag], right = normalized[Math.min(maxLag, bestLag + 1)];
  const confidence = 1 - center;
  if (confidence < 0.78) return { rms, confidence, frequency: null };
  const denominator = left - 2 * center + right;
  const shift = Math.abs(denominator) > 1e-8 ? 0.5 * (left - right) / denominator : 0;
  const frequency = sampleRate / (bestLag + shift);
  return frequency >= range[0] * 0.85 && frequency <= range[1] * 1.15 ? { rms, confidence, frequency } : { rms, confidence, frequency: null };
}
