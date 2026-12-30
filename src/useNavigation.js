import { useCallback, useEffect, useState, useRef } from 'react';
import { A4, INSTRUMENTS } from './tuning.js';
import { bySlug, pageAt, selectPage, slugFor } from './pages.js';
import { updateHead } from './metadata.js';

export function track(name, params) {
  window.gtag?.('event', name, { ...params, page_location: location.origin + location.pathname });
}

export const accents = ['Mint', 'Ocean', 'Violet', 'Rose'];
const key = 'stringline.preferences';
export function validA4(n) {
  return Number.isInteger(n) && n >= 415 && n <= 466;
}

export function readPreferences() {
  let saved;
  try { saved = JSON.parse(window.localStorage.getItem(key)); } catch {}
  const tunings = { guitar: bySlug.standard.tuning.name };
  for (const [id, config] of Object.entries(INSTRUMENTS)) {
    const name = saved?.tunings?.[id];
    if (config.tunings.some(tuning => tuning.name === name)) tunings[id] = name;
  }
  return {
    instrument: Object.hasOwn(INSTRUMENTS, saved?.instrument) ? saved.instrument : 'guitar',
    accent: accents.includes(saved?.accent) ? saved.accent : accents[0],
    isDark: saved?.isDark !== false,
    a4: validA4(saved?.a4) ? saved.a4 : A4,
    tunings,
  };
}

function selected({ instrument, tunings }) {
  const config = INSTRUMENTS[instrument];
  return config.tunings.find(t => t.name === tunings[instrument]) ?? config.tunings[0];
}

export function useNavigation(path) {
  const [state, setState] = useState(() => {
    const page = pageAt(path);
    return { page, preferences: selectPage(readPreferences(), page) };
  });
  const { page, preferences } = state;
  const { instrument, a4, isDark } = preferences;
  const tuning = selected(preferences);
  const slug = slugFor(instrument, tuning);
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(preferences)); } catch {}
    history.replaceState({ slug, instrument }, '', location.href);
  }, [preferences, slug, instrument]);
  useEffect(() => {
    updateHead(page);
  }, [page]);
  useEffect(() => {
    function back(event) {
      const page = pageAt(location.pathname);
      if (!page) return;
      const snapshot = event.state;
      setState(({ preferences }) => {
        const preset = page.slug ? page : bySlug[snapshot?.slug] ?? page;
        const tab = snapshot?.instrument;
        return { page, preferences: selectPage(preferences, preset,
          Object.hasOwn(INSTRUMENTS, tab) && (tab === preset.instrument || preset.slug === 'chromatic') ? tab : undefined) };
      });
    }
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);

  const navigate = useCallback((next, tab) => {
    const prefs = selectPage(preferences, next, tab);
    if (next.path !== page.path || prefs.instrument !== instrument) {
      history.pushState({ slug: next.slug || slug, instrument: prefs.instrument }, '', next.path);
      setState({ page: next, preferences: prefs });
      if (next.slug) track('tuning_selected', { tuning: next.slug, instrument: prefs.instrument });
    }
  }, [page, preferences, instrument, slug]);

  const follow = useCallback((event, next) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(next);
    window.scrollTo(0, 0);
    document.querySelector('.tuning-picker select').focus({ preventScroll: true });
  }, [navigate]);

  function chooseTab(id) {
    const preset = selected({ ...preferences, instrument: id });
    navigate(bySlug[slugFor(id, preset)], id);
  }
  function chooseTuning(name) {
    navigate(bySlug[slugFor(instrument, { name })], instrument);
  }
  const calibrationTimer = useRef();
  useEffect(() => () => clearTimeout(calibrationTimer.current), []);
  function calibrate(value) {
    if (!validA4(value) || value === a4) return;
    setState({ page, preferences: { ...preferences, a4: value } });
    clearTimeout(calibrationTimer.current);
    calibrationTimer.current = setTimeout(() => track('calibration_changed', { a4_hz: value }), 500);
  }
  function chooseAccent(accent) {
    setState(current => ({ ...current, preferences: { ...current.preferences, accent } }));
  }
  function toggleTheme() {
    setState({ page, preferences: { ...preferences, isDark: !isDark } });
  }
  return { accent: preferences.accent, chooseAccent, page, slug, instrument, tuning, a4, isDark, chooseTab, chooseTuning, follow, calibrate, toggleTheme };
}
