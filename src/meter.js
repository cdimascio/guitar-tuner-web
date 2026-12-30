// Display only. The tuner owns confirmation and the in-tune threshold.
/**
 * @param {number | null} cents
 * @param {boolean} held
 * @param {boolean} inTune
 * @param {'off' | 'close' | 'accent' | null} [previous]
 * @returns {'off' | 'close' | 'accent' | null}
 */
export function meterZone(cents, held, inTune, previous = null) {
  if (held || cents === null) return null;
  if (inTune) return 'accent';
  // Keep the current color through small fluctuations around five cents.
  const threshold = previous === 'off' ? 4.75 : previous === 'close' ? 5.25 : 5;
  return Math.abs(cents) <= threshold ? 'close' : 'off';
}
