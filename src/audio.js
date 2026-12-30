import { createYin } from './yin.js';
import { tracker } from './tracker.js';
import { identifyNote } from './tuning.js';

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

// Use consecutive PCM blocks for the native-style YIN detector. Analyser
// snapshots can overlap or skip samples, invalidating phase measurements.
export function connectDetector(session, onSample) {
  if (session.resetStream) return session.resetStream();
  const { context, source } = session;
  const rate = context.sampleRate;
  const processor = context.createScriptProcessor(1024, 1, 1);
  let push, read, consumed, timer;
  session.resetStream = () => {
    clearTimeout(timer);
    push = createYin(rate);
    read = tracker(false, session.target.a4);
    consumed = 0;
  };
  session.resetStream();
  function frame(hz, confidence, rms, offset) {
    const { strings, a4, track, slug } = session.target;
    const now = (consumed + offset) * 1000 / rate;
    const frequency = read(hz, now, confidence, 20 * Math.log10(Math.max(1e-7, rms)));
    const result = { frequency, confidence, rms, held: false };
    if (frequency) {
      onSample(result);
      // Match native pitchLifetime even if the browser stops delivering PCM.
      clearTimeout(timer);
      timer = setTimeout(() => {
        onSample({ ...result, held: true });
        timer = setTimeout(() => onSample(null), 400);
      }, 350);
    }
    if (session.progress.observe(result, strings, a4, now)) {
      setTimeout(() => track('tuning_session_completed', { tuning: slug }), 0);
    }
  }
  processor.onaudioprocess = ({ inputBuffer }) => {
    if (session.muted || performance.now() < session.resumeAfter) return;
    const samples = inputBuffer.getChannelData(0);
    push(samples, frame);
    consumed += samples.length;
  };
  session.disconnect = () => {
    processor.onaudioprocess = null;
    processor.disconnect();
    source.disconnect();
    session.resetStream = null;
    clearTimeout(timer);
  };
  source.connect(processor);
  processor.connect(context.destination);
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
