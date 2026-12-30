// Port of HarmonicSearch.hpp. Look for adjacent partials when the fundamental
// is weak. All FFT and peak storage is allocated outside the audio callback.
const size = 4096,
  tau = 2 * Math.PI;
const cos = new Float32Array(size / 2),
  sin = new Float32Array(size / 2);
const taper = new Float32Array(size),
  reversed = new Uint16Array(size);
for (let j = 0; j < size; j++) {
  taper[j] = 0.5 - 0.5 * Math.cos((tau * j) / size);
  reversed[j] = (reversed[j >> 1] >> 1) | (((j & 1) * size) / 2);
  if (j < size / 2) {
    cos[j] = Math.cos((-tau * j) / size);
    sin[j] = Math.sin((-tau * j) / size);
  }
}

export function createHarmonicSearch() {
  const re = new Float32Array(size),
    im = new Float32Array(size);
  const frequencies = new Float64Array(32),
    powers = new Float64Array(32);
  function norm(k) {
    return re[k] * re[k] + im[k] * im[k];
  }
  return function find(history, write, rate, power) {
    for (let j = 0; j < size; j++) re[reversed[j]] = history[(write + j) % size] * taper[j];
    im.fill(0);
    for (let half = 1; half < size; half *= 2) {
      const step = size / (2 * half);
      for (let i = 0; i < size; i += 2 * half) {
        for (let j = 0; j < half; j++) {
          const a = i + j,
            b = a + half,
            k = j * step;
          const x = re[b] * cos[k] - im[b] * sin[k],
            y = re[b] * sin[k] + im[b] * cos[k];
          re[b] = re[a] - x;
          im[b] = im[a] - y;
          re[a] += x;
          im[a] += y;
        }
      }
    }
    let count = 0;
    const floor = Math.max(1e-12, power * 0.009);
    for (let k = 2; k < size / 2 - 1 && (k * rate) / size < 2500 && count < 32; k++) {
      const b = norm(k);
      if (b < (floor * size * size) / 8) continue;
      const a = norm(k - 1),
        c = norm(k + 1);
      if (b <= a || b <= c) continue;
      const l = Math.log(Math.max(a / b, 1e-12)),
        r = Math.log(Math.max(c / b, 1e-12));
      frequencies[count] = ((k + (0.5 * (l - r)) / (l + r)) * rate) / size;
      powers[count++] = (8 * b) / (size * size);
    }
    let best = 0,
      frequency = 0;
    for (let i = 0; i < count; i++) {
      for (let start = 1; start <= 2; start++) {
        const candidate = frequencies[i] / start;
        if (candidate < 55 || candidate > 400) continue;
        let matches = 0,
          previous = 0,
          consecutive = false,
          weight = 0,
          sum = 0,
          total = 0;
        for (let j = i; j < count; j++) {
          const h = Math.round(frequencies[j] / candidate);
          if (h > 6) break;
          if (
            h <= previous ||
            Math.abs(frequencies[j] - h * candidate) > Math.max(0.8, h * candidate * 0.0025)
          )
            continue;
          consecutive ||= previous > 0 && h === previous + 1;
          previous = h;
          matches++;
          total += powers[j];
          const w = powers[j] * h * h;
          weight += w;
          sum += (w * frequencies[j]) / h;
        }
        if (matches >= 3 && consecutive && total > power * 0.06 && total > best) {
          best = total;
          frequency = sum / weight;
        }
      }
    }
    return frequency;
  };
}
