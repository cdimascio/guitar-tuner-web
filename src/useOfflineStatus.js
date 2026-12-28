import { useEffect, useState } from 'react';
import { base } from './pages.js';

export function watchOfflineStatus(browser, notify) {
  const { navigator, location } = browser;
  if (!navigator.serviceWorker) return;
  let stopped = false;
  const update = () => notify(navigator.onLine === false ? 'Offline mode' : 'Ready offline');

  // Installation only succeeds after the whole tuner has been cached.
  navigator.serviceWorker.ready.then(registration => {
    if (stopped || registration.scope !== location.origin + base ||
        registration.active?.scriptURL !== location.origin + base + 'sw.js') return;
    browser.addEventListener('online', update);
    browser.addEventListener('offline', update);
    browser.addEventListener('pageshow', update);
    update();
  });

  return () => {
    stopped = true;
    browser.removeEventListener('online', update);
    browser.removeEventListener('offline', update);
    browser.removeEventListener('pageshow', update);
  };
}

export function useOfflineStatus() {
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (import.meta.env.PROD) return watchOfflineStatus(window, setStatus);
  }, []);
  return status;
}
