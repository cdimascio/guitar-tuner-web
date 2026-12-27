import { detectPitch, identifyNote, nearestMidi } from './tuning.js';

// A session runs from microphone start to stop. Count each target only after
// a sustained, fresh reading. Neither held notes nor chromatic mode qualify.
export function createProgress() {
  const completed = new Set();
  let done = false;
  let current;
  let since;
  let previous;
  let frames;
  function reset() {
    current = null;
    completed.clear();
  }
  function observe(result, strings, a4, now) {
    if (done || !strings.length) return false;
    const note = result.frequency && result.confidence >= 0.85
      ? identifyNote(result.frequency, strings, a4) : null;
    if (!note?.string || Math.abs(note.cents) > 2) {
      current = null;
      return false;
    }
    if (current !== note.string || now - previous > 300) {
      current = note.string;
      since = now;
      frames = 0;
    }
    previous = now;
    frames++;
    if (frames < 3 || now - since < 350) return false;
    completed.add(current);
    done = completed.size === strings.length;
    return done;
  }
  return { observe, reset };
}

export function createFilter() {
  let lastPitch = null;
  let lastDetectedAt = 0;
  let history = [];
  let pendingMidi = null;
  let pendingFrames = 0;
  return (result, now, a4) => {
    let frequency = result.frequency;
    if (frequency && lastPitch) {
      const cents = Math.abs(1200 * Math.log2(frequency / lastPitch.frequency));
      // A fading string can produce spurious neighbors. Require several
      // frames on a weak transition, while allowing a fresh attack through.
      if (cents > 90 && result.rms < 0.0045) {
        const candidate = nearestMidi(frequency, a4);
        pendingFrames = pendingMidi === candidate ? pendingFrames + 1 : 1;
        pendingMidi = candidate;
        if (pendingFrames < 3 || result.confidence < 0.84) return lastPitch;
      } else {
        pendingMidi = null;
        pendingFrames = 0;
      }
    }
    if (frequency) {
      history.push(frequency);
      if (history.length > 3) history.shift();
      // Median rejects isolated octave slips.
      frequency = [...history].sort((a, b) => a - b)[Math.floor(history.length / 2)];
      lastDetectedAt = now;
      lastPitch = { ...result, frequency, held: false };
    } else if (lastPitch && !lastPitch.held && now - lastDetectedAt >= 300) {
      history = [];
      pendingMidi = null;
      pendingFrames = 0;
      lastPitch = { ...lastPitch, held: true };
    }
    return lastPitch;
  };
}

// Only the analysis graph depends on buffer size. Hot-swap that graph when
// moving to or from bass, retaining the input stream and live AudioContext.
export function connectDetector(session, size, onSample) {
  // YIN needs two full periods. At high sample rates the ordinary
  // chromatic window cannot fit even E1. Enlarge only that window,
  // without changing the callback cadence.
  const minimum = 2 * Math.ceil(session.context.sampleRate / session.target.range[0]);
  const windowSize = Math.max(size, 2 ** Math.ceil(Math.log2(minimum)));
  if (session.size === size && session.windowSize === windowSize) return;
  session.disconnect?.();
  const { context, source } = session;
  const processor = context.createScriptProcessor(size, 1, 1);
  const analyser = context.createAnalyser();
  analyser.fftSize = windowSize;
  const samples = new Float32Array(windowSize);
  processor.onaudioprocess = () => {
    const target = session.target;
    if (session.muted || performance.now() < session.resumeAfter) return;
    analyser.getFloatTimeDomainData(samples);
    const result = detectPitch(samples, context.sampleRate, target.range);
    const now = performance.now();
    onSample(session.filter(result, now, target.a4));
    if (session.progress.observe(result, target.strings, target.a4, now)) {
      // Keep analytics out of the audio callback.
      setTimeout(() => target.track('tuning_session_completed', { tuning: target.slug }), 0);
    }
  };
  session.disconnect = () => {
    processor.onaudioprocess = null;
    processor.disconnect();
    analyser.disconnect();
    source.disconnect();
  };
  source.connect(analyser);
  analyser.connect(processor);
  processor.connect(context.destination);
  session.size = size;
  session.windowSize = windowSize;
}

// A short attack and decaying harmonics give a plucked reference. Use the
// exact target as oscillator frequency, avoiding integer sample-period
// rounding (several cents on high strings). Upper partials help on phones.
export function pluck(context, string, onEnded) {
  const now = context.currentTime;
  const duration = string.octave <= 2 ? 2.8 : 2.2;
  const sound = context.createOscillator();
  sound.frequency.setValueAtTime(string.frequency, now);
  sound.setPeriodicWave(context.createPeriodicWave(
    new Float32Array(7), Float32Array.of(0, 1, 0.55, 0.32, 0.2, 0.14, 0.08)
  ));
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0, now);
  envelope.gain.linearRampToValueAtTime(0.24, now + 0.015);
  envelope.gain.exponentialRampToValueAtTime(0.06, now + duration * 0.7);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  sound.connect(envelope);
  envelope.connect(context.destination);
  sound.onended = () => {
    sound.disconnect();
    envelope.disconnect();
    onEnded();
  };
  sound.start(now);
  sound.stop(now + duration);
  return { stop() { sound.onended = null; sound.stop(); sound.disconnect(); envelope.disconnect(); } };
}
