import test from 'node:test';
import assert from 'node:assert/strict';
import { bySlug, pages, pageAt, selectPage, slugFor } from '../src/pages.js';
import { readPreferences, validA4 } from '../src/useNavigation.js';

test('home defaults to Standard and retains a deliberately saved DADGAD choice', () => {
  assert.equal(readPreferences().tunings.guitar, 'Standard');
  const saved = { accent: 'Rose', instrument: 'guitar', tunings: { guitar: 'DADGAD' }, a4: 442, isDark: false };
  global.window = { localStorage: { getItem: () => JSON.stringify(saved) } };
  try {
    assert.deepEqual(selectPage(readPreferences(), bySlug['']), saved);
    window.localStorage.getItem = () => 'invalid';
    assert.equal(readPreferences().tunings.guitar, 'Standard');
    window.localStorage.getItem = () => JSON.stringify({tunings:{guitar:'unknown'}, accent:'invalid', instrument:'bogus', a4:900});
    assert.deepEqual(readPreferences(), {instrument:'guitar', tunings:{guitar:'Standard'}, a4:440, isDark:true, accent:'Mint'});
  } finally { delete global.window; }
});

test('explicit links override saved tuning without clearing theme, calibration or other instruments', () => {
  const saved = { instrument:'bass', tunings:{guitar:'Drop C',bass:'Standard'}, a4:432, isDark:false };
  for (const page of pages.slice(1)) {
    assert.equal(pageAt(page.path), page);
    const next = selectPage(saved, page);
    assert.equal(next.instrument, page.slug === 'chromatic' ? 'bass' : page.instrument);
    assert.equal(next.tunings[next.instrument], page.tuning.name);
    assert.equal(slugFor(next.instrument, page.tuning), page.slug);
    assert.equal(next.a4, 432);
    assert.equal(next.isDark, false);
    if (next.instrument !== 'guitar') assert.equal(next.tunings.guitar, 'Drop C');
  }
  assert.equal(pageAt('/tuner/invalid/'), undefined);
});

test('reject out of range, fractional and non-numeric calibration preferences', () => {
  for (const hz of [415,432,440,442,466]) assert(validA4(hz));
  for (const hz of [414,467,432.5,NaN,null,'440']) assert(!validA4(hz));
});
