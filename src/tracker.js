import { pluckGlide } from './glide.js';

// Mirror native src/music.js, including the adaptive YIN tracking defaults.
const MAX_TRACKING_GAP_MS = 180;

export function tracker(legacy = false, reference = 440) {
  const read = pitchFilter(legacy, reference);
  // A string's upper partials can outlast its fundamental. Avoid handing
  // the dial to a harmonic during decay. Never infer a pitch by dividing it.
  let anchor = 0, since = 0, peak = -Infinity, trough = Infinity, lastFrame = -Infinity;
  let priorLevel = NaN;
  return (hz, now, confidence = -1, level = NaN) => {
    if (legacy || confidence < 0 || !Number.isFinite(level)) return read(hz, now, confidence, level);
    // Release on a new attack, a sudden mute, or a break in the stream.
    if (now - lastFrame > 750 || now < lastFrame || level - trough >= 4 ||
        priorLevel - level > 6) anchor = 0;
    priorLevel = level;
    // Quiet frames still carry level information. A period without a
    // reliable frequency is not itself a new attack (e.g. steady hum).
    lastFrame = now;
    if (anchor) {
      trough = Math.min(trough, level);
      const ratio = hz / anchor;
      // Late in a gradual decay, room noise can produce a strong but
      // unrelated period. A continuous peg turn still follows the anchor.
      if (now - since >= 500 && level < peak - 24 && Math.abs(ratio - 1) > .03 && hz > 0)
        return null;
      const partial = Math.round(ratio);
      if (now - since >= 180 && level < peak - 12 && partial >= 2 &&
          Math.abs(ratio / partial - 1) < .012) return null;
    }
    const result = read(hz, now, confidence, level);
    if (result) {
      if (!anchor || Math.abs(result / anchor - 1) > .03) {
        since = now;
        peak = trough = level;
      }
      anchor = result;
      peak = Math.max(peak, level);
    }
    return result;
  };
}

function pitchFilter(legacy, reference) {
  let direction = 0;
  let movingSince = 0;
  let following = false;
  let previousOffset = 0;
  let peakLevel = -Infinity;
  /** @type {number[]} */
  let recent = [];
  let last = 0;
  let filtered = 0;
  let priorConfidence = -1;
  let lastLevel = NaN;
  let acquiringSince = NaN;
  let skipUntil = 0;
  let glide = pluckGlide();
  return (hz, now, confidence = -1, level = NaN) => {
    const adaptive = !legacy && confidence >= 0;
    // A sudden energy rise marks a fresh pluck, including on the same
    // string. Let the analysis window clear the preceding sustain.
    if (confidence >= 0 && level - lastLevel > 6 && now - last < MAX_TRACKING_GAP_MS) {
      recent = [];
      filtered = 0;
      skipUntil = now + (adaptive ? 120 : 65);
    }
    lastLevel = level;
    if (now < skipUntil) return null;
    const dt = now - last;
    if (dt > MAX_TRACKING_GAP_MS) {
      recent = [];
      filtered = 0;
    }
    if (!filtered) {
      direction = 0;
      following = false;
      peakLevel = -Infinity;
    }
    if (!Number.isFinite(hz) || hz <= 0) {
      direction = 0;
      following = false;
      return null;
    }
    if (adaptive && Number.isFinite(level)) {
      // Only gate a fading signal relative to its own attack. Quiet notes
      // and pitches recovered from harmonics can have low confidence.
      peakLevel = Math.max(peakLevel, level);
      if (filtered && level < peakLevel - 24 && confidence < .8 &&
          Math.abs(1200*Math.log2(hz/filtered)) > 3) {
        // Keep the decay guard active while unreliable frames continue.
        // No output refreshes the UI, so the last good note still fades.
        last = now;
        direction = 0;
        following = false;
        return null;
      }
    }
    if (!recent.length || Math.abs(hz / recent[recent.length - 1] - 1) > .03) {
      if (!recent.length) acquiringSince = now;
      glide = pluckGlide();
    }
    const sustained = glide(hz, now, level, confidence);
    last = now;
    const pairConfidence = Math.min(priorConfidence, confidence);
    priorConfidence = confidence;
    recent.push(hz);
    if (recent.length > 3) recent.shift();
    // During acquisition, require convergence of consecutive pitches.
    // A hard pluck can be highly periodic even while falling rapidly.
    // Bound the wait for noisy strings and intentional bends.
    if (confidence >= 0 && !filtered && recent.length >= 2 && now - acquiringSince < 170) {
      const change = Math.abs(1200*Math.log2(hz/recent[recent.length-2]));
      if (change > .55 && change < 55) return null;
    }
    // Two nearby measurements can still be the beginning of a smooth
    // descent. Give a clearly falling attack time to establish its slope.
    if (!filtered && pairConfidence >= .96 && Number.isFinite(level) &&
        recent.length >= 2 && now - acquiringSince < 190 && (!skipUntil || now - skipUntil > 220) && sustained === hz) {
      const drop = 1200 * Math.log2(recent[recent.length-2] / hz);
      if (Math.abs(drop) < 5 && (recent.length === 2 ? Math.abs(drop) > .01 : drop > .04))
        return null;
    }
    if (recent.length < 3) {
      // Two high-confidence, closely matching frames can acquire a note.
      if (recent.length !== 2 || pairConfidence < .96 || Math.abs(hz/recent[0]-1) > .003)
        return null;
      filtered = Math.sqrt(hz*recent[0]);
      return filtered;
    }
    const sorted = [...recent].sort((a, b) => a - b);
    if (Math.min(sorted[1]/sorted[0], sorted[2]/sorted[1]) >= 1.02) return null;
    // A competing pitched sound can have a strong period but drift
    // rapidly across unrelated notes. Require a tight cluster before
    // handing off a lock. Keep quiet frames near the current note.
    if (confidence >= 0 && (!filtered || Math.abs(1200*Math.log2(sorted[1]/filtered)) > 55)) {
      const pair = pairConfidence >= .96 && Math.abs(1200*Math.log2(hz/recent[1])) < 5;
      if (!pair && 1200*Math.log2(sorted[2]/sorted[0]) > 5) return null;
    }
    const converging = !filtered && confidence >= 0 && recent[1] === sorted[1] &&
      Math.abs(1200*Math.log2(hz/recent[1])) <= .55;
    const median = sustained !== hz ? sustained : converging ? hz : sorted[1];
    // Smooth small fluctuations in cents, never drag a new string across
    // the dial. Negative confidence selects the original median-only path.
    const delta = filtered ? Math.abs(1200*Math.log2(median/filtered)) : Infinity;
    if (confidence < 0 || delta > 55) {
      filtered = median;
      direction = 0;
      following = false;
      peakLevel = Number.isFinite(level) ? level : -Infinity;
    } else if (adaptive) {
      // A peg turn persists in one direction. Check the latest observation
      // as well as the median so the last frame of a spike cannot leak in.
      const offset = 1200*Math.log2(sustained/filtered);
      const sign = Math.sign(offset);
      const jump = Math.abs(offset) > 2*Math.abs(previousOffset) + 3;
      previousOffset = offset;
      if (dt > 65 || jump || sign !== direction || Math.abs(offset) < .5) {
        movingSince = now;
        following = false;
        direction = sign;
      }
      if (Math.abs(offset) >= .5 && now - movingSince > 65) following = true;
      if (delta >= 3 && (!following || Math.sign(median-filtered) !== sign ||
          Math.abs(offset) < delta*.5)) return filtered;

      // Damping changes speed only. Never attract a reading to a target.
      const pitch = 12*Math.log2(filtered/reference);
      const distance = Math.abs(pitch - Math.round(pitch))*100;
      const damping = 130 + 110*Math.max(0, 1-distance/5);
      const timeConstant = following ? (delta >= 3 ? 26 : 55) : damping;
      const alpha = 1 - Math.exp(-Math.min(65, Math.max(5, dt))/timeConstant);
      filtered *= (median/filtered)**alpha;
    } else {
      // Dampen a ringing string, then speed up as the peg turns.
      const timeConstant = sustained !== hz ? 45 : Math.max(42, 125 - 5 * delta);
      const alpha = 1 - Math.exp(-Math.min(65, Math.max(5, dt))/timeConstant);
      filtered *= (median/filtered)**alpha;
    }
    return filtered;
  };
}
