import { INSTRUMENTS } from './tuning.js';

export const base = '/tuner/';
export const origin = 'https://ravello.rocks';
const guitarSlugs = {
  Standard: 'standard', '½ step down': 'half-step-down', 'Drop D': 'drop-d',
  'Drop C': 'drop-c', 'Open D': 'open-d', DADGAD: 'dadgad',
  'Open C': 'open-c', 'Open C · CGCEGC': 'cgcegc',
};

export function slugFor(instrument, tuning) {
  if (tuning.name === 'Chromatic') return 'chromatic';
  return instrument === 'guitar' ? guitarSlugs[tuning.name] : instrument;
}

export const pages = [{ slug: '', path: base, label: 'Stringline' }];
for (const [instrument, { tunings }] of Object.entries(INSTRUMENTS)) {
  for (const tuning of tunings) {
    const slug = slugFor(instrument, tuning);
    if (slug === 'chromatic' && instrument !== 'guitar') continue;
    if (!slug || pages.some(page => page.slug === slug)) throw Error('Missing or duplicate preset route');
    const label = instrument === 'guitar' ? tuning.name : instrument[0].toUpperCase() + instrument.slice(1);
    pages.push({ slug, instrument, tuning, label, path: base + slug + '/' });
  }
}

export const bySlug = Object.fromEntries(pages.map(page => [page.slug, page]));
export function pageAt(path) {
  return pages.find(page => page.path === path);
}

export function selectPage(saved, page, instrument = page.slug === 'chromatic' ? saved.instrument : page.instrument) {
  if (!page.slug) return saved;
  return { ...saved, instrument, tunings: { ...saved.tunings, [instrument]: page.tuning.name } };
}
