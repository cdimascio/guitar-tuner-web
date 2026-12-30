// JavaScript port of Stringline Native's Pitch.hpp (YIN path).
// Feed consecutive mono PCM, including across Web Audio buffer boundaries.
import { createHarmonicSearch } from './harmonicSearch.js';
const N = 1024,
  W = 4 * N,
  tau = 2 * Math.PI,
  minHz = 25;
const windowWeights = Float64Array.from({ length: W }, (_, j) => {
  const a = (tau * j) / W;
  return 0.42 - 0.5 * Math.cos(a) + 0.08 * Math.cos(2 * a);
});
function remainder(x, y) {
  return x - y * Math.round(x / y);
}
export function createYin(sampleRate) {
  const stride = Math.max(1, Math.round(sampleRate / 12000)),
    rate = sampleRate / stride;
  const frame = new Float64Array(N),
    score = new Float64Array(N),
    history = new Float64Array(W);
  const angles = new Float64Array(6),
    recentPitch = new Float64Array(8);
  const samples = new Float64Array(7),
    weights = new Float64Array(15);
  const search = createHarmonicSearch();
  let count = 0,
    phase = 0,
    hop = 0,
    sum = 0,
    noise = 1e-11,
    rmsPower = 0,
    clarity = 0,
    raw = 0;
  let write = 0,
    stable = 0,
    phases = 0,
    anchor = 0,
    peakPower = 0,
    floorPower = 0,
    previousHz = 0;
  let previousPower = 0,
    fading = false,
    newNote = 0,
    phaseReference = 0,
    consensus = 0,
    pitchIndex = 0;
  const radius = Math.min(128, 6 * stride),
    length = stride === 1 ? 0 : 2 * radius + 1;
  const taps = new Float64Array(length),
    delay = new Float64Array(length);
  let position = 0,
    warmup = Math.max(0, length - 1);
  hop = Math.floor(warmup / stride);
  if (length) {
    let scale = 0;
    for (let j = -radius; j <= radius; j++) {
      const angle = (tau * 0.39 * j) / stride;
      taps[j + radius] = (j ? Math.sin(angle) / angle : 1) * (0.5 + 0.5 * Math.cos((tau * j) / (2 * radius)));
      scale += taps[j + radius];
    }

    for (let i = 0; i < length; i++) taps[i] /= scale;
  }
  // Center each overlap independently. Decaying low notes may have very
  // different DC offsets in the two windows even after frame centering.
  function correlation(lag) {
    let x = 0,
      y = 0,
      xx = 0,
      yy = 0,
      xy = 0;
    for (let j = lag; j < N; ++j) {
      const a = frame[j - lag],
        b = frame[j];
      x += a;
      y += b;
      xx += a * a;
      yy += b * b;
      xy += a * b;
    }
    const m = N - lag;
    return (xy - (x * y) / m) / Math.sqrt(Math.max(1e-24, (xx - (x * x) / m) * (yy - (y * y) / m)));
  }

  // Only refine the selected peak. Seven samples capture curvature from
  // higher harmonics that biases a three-point parabola.
  function refine(lag) {
    const center = Math.round(lag);
    if (center < 4 || center + 3 >= N) return lag;

    for (let j = -3; j <= 3; j++) samples[j + 3] = correlation(center + j);
    // Newton divided differences on equally spaced samples.
    for (let j = 1; j <= 6; ++j) for (let l = 6; l >= j; --l) samples[l] = (samples[l] - samples[l - 1]) / j;
    let offset = lag - center;
    for (let step = 0; step < 3; ++step) {
      let v = samples[6],
        first = 0,
        second = 0;
      for (let l = 5; l >= 0; --l) {
        const f = offset + 3 - l;
        second = second * f + 2 * first;
        first = first * f + v;
        v = v * f + samples[l];
      }
      // Keep the original estimate if the maximum is ambiguous or moves
      // beyond the neighborhood of the chosen sample.
      if (second >= -1e-12) return lag;
      offset -= first / second;
      if (!(Math.abs(offset) < 0.6)) return lag;
    }
    return center + offset;
  }

  // Compare each partial with itself two hops earlier. Divide its phase
  // advance by the harmonic number so all candidates describe the same note.
  function partial(harmonic, power, anchor) {
    const step = (tau * anchor * harmonic) / rate;
    const cs = Math.cos(step),
      sn = Math.sin(step);
    let x = 0,
      y = 0,
      c = 1,
      s = 0;
    for (let j = 0; j < W; j++) {
      const v = history[(write + j) % W] * windowWeights[j];
      x += v * c;
      y -= v * s;
      const next = c * cs - s * sn;
      s = s * cs + c * sn;
      c = next;
    }
    const angle = Math.atan2(y, x);
    const index = 2 * (harmonic - 1) + (phases % 2);
    const prior = angles[index];
    const delta = angle - prior - step * (N / 2);
    angles[index] = angle;
    if (phases < 2) return 0;
    const tonePower = (2 * (x * x + y * y)) / (0.42 * W * 0.42 * W);
    // In a quiet room the old absolute partial threshold cut off notes
    // even while the short window still reported a clear periodic signal.
    const floor = Math.max(1e-10, Math.min(0.03 * power, 1.5e-9));
    if (tonePower < Math.max(floor, 0.006 * power)) return 0;
    const hz = anchor + (remainder(delta, tau) * rate) / (tau * (N / 2) * harmonic);
    return Math.abs(hz - anchor) < Math.min(5 / harmonic, anchor * 0.018) ? hz : 0;
  }

  function follow(power, anchor) {
    const first = partial(1, power, anchor);
    const second = partial(2, power, anchor);
    const third = partial(3, power, anchor);
    ++phases;
    // Three separately measured partials must agree to within about one cent
    // before overruling a stable short-window estimate.
    consensus =
      first &&
      second &&
      third &&
      Math.max(first, second, third) - Math.min(first, second, third) < anchor * 0.0006
        ? (first + second + third) / 3
        : 0;
    // When two overtones agree within ~3 cents, a conflicting fundamental
    // is likely contaminated by another sound near the string frequency.
    if (second && third && Math.abs(second - third) < anchor * 0.0018) {
      if (first && Math.abs(first - second) < anchor * 0.001) return first;
      return (second + third) / 2;
    }
    if (first && second && Math.abs(first - second) < anchor * 0.002) return first;
    if (first && third && Math.abs(first - third) < anchor * 0.002) return first;
    // A lone component can sustain the current reading, but should not
    // pull it away from the established note as the other partials vanish.
    for (const candidate of [first, second, third]) {
      if (Math.abs(candidate - anchor) < anchor * 0.003) return candidate;
    }
    return 0;
  }

  // A pair of tones at 108 and 162 Hz repeats at 54 Hz even when no
  // 54 Hz string is sounding. Check for energy at the proposed lower
  // fundamental on the short window so a real bass note can take over.
  function hasTone(hz, power) {
    const step = (tau * hz) / rate,
      cs = Math.cos(step),
      sn = Math.sin(step);
    let x = 0,
      y = 0,
      c = 1,
      s = 0;
    for (let j = 0; j < N; j++) {
      const v = frame[j] * windowWeights[4 * j];
      x += v * c;
      y -= v * s;
      const next = c * cs - s * sn;
      s = s * cs + c * sn;
      c = next;
    }
    return 2 * (x * x + y * y) > 0.04 * power * (0.42 * N) * (0.42 * N);
  }

  function supportedByOvertones(hz, power) {
    return hz >= 65 && hz <= 500 && hasTone(2 * hz, power) && hasTone(3 * hz, power);
  }

  function track(hz, power, confidence) {
    const octaveDown = anchor > 0 && Math.abs(2 * hz - anchor) < anchor * 0.04;
    const bass = octaveDown && (!fading || confidence > 0.9995) && hasTone(hz, power);
    // Start spectral tracking earlier when the detector loses confidence. Waiting
    // for an 8 dB decay lets room hum take over on soft plucks.
    const decayThreshold = confidence < 0.99 ? 0.72 : 0.16;
    // Distinguish a sharp attack from gradual beating between close tones.
    // Require a larger rise from the trough when the increase is slow.
    if (!fading && anchor && (power < peakPower * decayThreshold || octaveDown)) {
      fading = true;
      floorPower = power;
      if (phaseReference && consensus && Math.abs(phaseReference - anchor) < anchor * 0.001)
        anchor = phaseReference;
      else phases = 0;
      phaseReference = 0;
    }
    if (fading) floorPower = Math.min(floorPower, power);
    // An abrupt mute followed immediately by a softer string can also
    // produce a downward step, with no intervening rise in total energy.
    const abruptDrop = power < previousPower * 0.65;
    const attack = power > floorPower * 4 || (power > floorPower * 2 && power > previousPower * 1.35);
    previousPower = power;
    // A different string can replace the current one at the same volume.
    // Require two strong independent short-window readings before releasing
    // the old spectral track. Keep octave candidates on their separate path.
    const changed =
      fading &&
      !octaveDown &&
      confidence > 0.99 &&
      hz > 0 &&
      Math.abs(hz - anchor) > anchor * 0.025 &&
      Math.abs(remainder(anchor, hz)) > anchor * 0.025;
    const switched = changed && Math.abs(newNote - hz) < hz * 0.006;
    newNote = changed ? hz : 0;
    if (power < 1e-10 || abruptDrop || bass || switched || (fading && attack)) {
      fading = false;
      stable = 0;
      anchor = peakPower = previousHz = 0;
    }
    if (fading) {
      const tone = follow(power, anchor);
      // Prefer the shorter measurement for tuning adjustments when the
      // estimates agree. Follow a continuous bend beyond the original bin.
      const nearby = hz > 0 && Math.abs(hz - previousHz) < previousHz * 0.012;
      const agreement = confidence > 0.997 ? 0.002 : 0.0005;
      if (nearby && (confidence > 0.9995 || Math.abs(hz - tone) < tone * agreement || phases <= 2)) {
        previousHz = hz;
        if (Math.abs(hz - anchor) > anchor * 0.012) {
          anchor = hz;
          phases = 0;
        }
        return hz;
      }
      // A weak competing period must not replace a decaying string.
      if (tone) previousHz = tone;
      return tone;
    }
    if (hz > 0 && Math.abs(hz - previousHz) < hz * 0.01) {
      if (++stable >= 2) {
        anchor = hz;
        peakPower = Math.max(peakPower, power);
      }
    } else {
      stable = 0;
      if (hz && Math.abs(hz - anchor) > anchor * 0.03) anchor = peakPower = 0;
    }
    previousHz = hz;
    return hz;
  }

  function verifyStablePitch(hz, power) {
    recentPitch[pitchIndex++ % 8] = raw;
    // The long window lags a moving pitch. Leave peg turns, attacks,
    // bass notes and string transitions to the short-window detector.
    if (!hz || !anchor || hz < 60 || hz > 500 || clarity < 0.9) {
      phaseReference = 0;
      return hz;
    }

    if (Math.max(...recentPitch) - Math.min(...recentPitch) > hz * 0.002) {
      phaseReference = 0;
      return hz;
    }
    // Compare the means of the older and newer four estimates.
    let trend = 0;
    for (let i = 0; i < 8; i++) trend += (i < 4 ? -1 : 1) * recentPitch[(pitchIndex + i) % 8];
    if (Math.abs(trend) > 4 * hz * 0.0004) {
      phaseReference = 0;
      return hz;
    }
    if (!fading) {
      if (!phaseReference || Math.abs(phaseReference - hz) > hz * 0.008) {
        phaseReference = hz;
        phases = 0;
      }
      follow(power, phaseReference);
    }
    if (consensus && Math.abs(consensus - hz) < hz * 0.007 && Math.abs(consensus - hz) > hz * 0.0007)
      return consensus;
    return hz;
  }

  function recoverHarmonics() {
    const hz = search(history, write, rate, rmsPower);
    if (!hz) return 0;
    // The long spectrum still contains the previous string after a
    // switch. Require two partials in the most recent 85 ms as well.
    let present = 0;
    for (let h = 1; h <= 6; h++) if (hasTone(h * hz, rmsPower * 0.4) && ++present >= 2) return hz;
    return 0;
  }

  function estimate() {
    let mean = 0,
      power = 0;
    for (let i = 0; i < N; i++) {
      frame[i] = history[(write + W - N + i) % W];
      mean += frame[i] / N;
    }
    for (let i = 0; i < N; i++) {
      frame[i] -= mean;
      power += frame[i] * frame[i];
    }
    rmsPower = power / N;
    clarity = 0;

    const gate = Math.max(1e-10, noise * (anchor ? 1.4 : 2.5));
    raw = rmsPower < 1e-10 ? 0 : periodicPitch(power);
    // A previously loud room must not lock out a clean quiet pluck.
    if (rmsPower < gate && clarity < (anchor ? 0.88 : 0.94)) raw = 0;
    // Learn unpitched background only. Limit upward motion so a failed
    // attack cannot desensitize the detector to the following soft note.
    if (!raw && !fading) {
      noise += (Math.min(rmsPower, 1e-7) - noise) * (rmsPower < noise ? 0.4 : 0.05);
    }
    let continuity = clarity;
    if (raw && fading) {
      const k = Math.round(rate / raw);
      const a = correlation(k - 1),
        b = correlation(k),
        c = correlation(k + 1);
      if (b > a && b >= c) continuity = b - (0.125 * (a - c) * (a - c)) / (a - 2 * b + c);
    }
    // During acquisition, prevent a weak competing period from becoming
    // the anchor. During decay, give the established phase track priority.
    const searchNeeded = rmsPower >= 1e-10 && clarity < 0.96;
    const searchFirst = searchNeeded && !fading;
    const recovered = searchFirst ? recoverHarmonics() : 0;
    const tracked = track(recovered ? recovered : raw, rmsPower, continuity);

    const verified = verifyStablePitch(tracked, rmsPower);
    if (!verified && fading && searchNeeded) return searchFirst ? recovered : recoverHarmonics();
    return verified;
  }

  // At high frequencies one cycle may span only 8–15 samples. Test the
  // fractional delay directly when the parabolic CMND fit is ambiguous.
  function fractionalDifference(lag, offset, last) {
    const radius = 7;
    let sum = 0;
    for (let i = -radius; i <= radius; i++) {
      const x = i + offset,
        a = (tau * x) / 2;
      const w = (a == 0 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos(a / (radius + 1)));
      weights[i + radius] = w;
      sum += w;
    }
    let error = 0,
      energy = 0;
    for (let j = last; j < N; j++) {
      let y = 0;
      for (let i = -radius; i <= radius; i++) y += frame[j - lag + i] * weights[i + radius];
      y /= sum;
      const x = frame[j];
      error += (x - y) * (x - y);
      energy += x * x + y * y;
    }
    return error / Math.max(energy, 1e-24);
  }

  // YIN steps 2–5 (de Cheveigné & Kawahara, 2002). Keep the comparison
  // length fixed for every delay. Compare against the most recent samples.
  function yin(last, power) {
    let total = 0,
      best = 1;
    const first = Math.max(2, Math.trunc(rate / 1500));
    score[0] = 1;
    for (let lag = 1; lag <= last; lag++) {
      let difference = 0;
      for (let j = last; j < N; j++) {
        const d = frame[j] - frame[j - lag];
        difference += d * d;
      }
      total += difference;
      score[lag] = total > 0 ? (difference * lag) / total : 1;
      if (lag >= first) best = Math.min(best, score[lag]);
    }
    // Prefer the first good trough. A substantially deeper later trough
    // distinguishes a weak fundamental from a dominant second harmonic.
    for (let i = first; i < last; i++) {
      const a = score[i - 1],
        b = score[i],
        c = score[i + 1];
      if (b >= a || b > c) continue;
      const offset = (0.5 * (a - c)) / (a - 2 * b + c);
      const minimum = Math.max(0, b - 0.25 * (a - c) * offset);
      const limit = Math.min(0.16, best + 0.026);
      // Hum can make a multiple of the actual period score better. Require
      // both adjacent overtones before accepting a shallower first trough.
      const candidate = rate / (i + offset);
      if (minimum > limit && minimum < 0.18 && supportedByOvertones(candidate, power)) {
        clarity = 1 - minimum;
        return i + offset;
      }
      if (minimum > limit) {
        if (i < 7 || i > 24 || minimum > 0.18 || fractionalDifference(i, offset, last) > limit) continue;
      }
      clarity = 1 - minimum;
      return i < 24 ? refine(i + offset) : i + offset;
    }
    return 0;
  }

  function periodicPitch(power) {
    const last = Math.ceil(rate / minHz) + 2;
    let period = yin(last, power / N);
    if (!period) return 0;
    // Use the same sub-sample refinement for every period selector. YIN's
    // cumulative normalization is for selection only, not final frequency.
    const cycles = Math.max(1, Math.trunc((last - 2) / period));
    let k = Math.round(period * cycles);
    // CMND slopes can shift a trough on a decaying waveform. Recenter
    // on the local maximum before sub-sample interpolation.
    const center = k;
    let best = correlation(k);
    for (let lag = center - 3; lag <= center + 3; lag++) {
      const value = correlation(lag);
      if (value > best) {
        k = lag;
        best = value;
      }
    }
    const a = correlation(k - 1),
      c = correlation(k + 1);
    if (best > a && best >= c && best > 0.78) {
      const offset = (0.5 * (a - c)) / (a - 2 * best + c);
      period = refine(k + offset) / cycles;
    } else period = refine(period);
    const hz = rate / period;
    return hz >= minHz && hz <= 1500 ? hz : 0;
  }
  return function push(data, onFrame) {
    for (let i = 0; i < data.length; i++) {
      if (length) {
        delay[position] = data[i];
        if (++position == length) position = 0;
      } else sum += data[i];
      if (warmup) {
        --warmup;
        continue;
      }
      if (++phase < stride) continue;
      if (length) {
        let j = position;
        for (let n = 0; n < length; n++) {
          sum += delay[j] * taps[n];
          if (++j == length) j = 0;
        }
      }
      history[write] = length ? sum : sum / stride;
      write = (write + 1) % W;
      sum = 0;
      phase = 0;
      const first = count < N && ++count == N;
      if (++hop >= N / 4 || first) {
        if (hop >= N / 4) hop = 0;
        if (count == N) onFrame(estimate(), clarity, Math.sqrt(rmsPower), i + 1);
      }
    }
  };
}
