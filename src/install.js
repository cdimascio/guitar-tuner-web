export function installSteps({ userAgent, maxTouchPoints }) {
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    return [
      /CriOS/.test(userAgent) ? 'Tap Chrome’s Share icon beside the address bar.' : 'Open the browser’s Share menu.',
      'Scroll down and tap Add to Home Screen.',
      'If it’s missing, open this page in Safari. Tap Share, scroll to Edit Actions and enable “Add to Home Screen”.',
      'If shown, turn on Open as Web App. Tap Add.',
    ];
  }
  if (/Android/.test(userAgent)) {
    return ['Tap the browser menu (⋮).', 'Choose Install app or Add to Home screen, then confirm.'];
  }
  if (/Macintosh/.test(userAgent) && /Safari/.test(userAgent) && !/Chrome|Chromium/.test(userAgent)) {
    return ['Open Stringline in Safari.', 'Choose File → Add to Dock, then click Add.'];
  }
  return ['Open Stringline in Chrome or Edge.', 'Click the install icon in the address bar, then choose Install.'];
}

// Listen before React renders, even when the menu is closed.
export function createInstaller(browser) {
  const display = browser.matchMedia('(display-mode: standalone)');
  const listeners = new Set();
  let installed = false;
  let pending;
  let state;
  function update() {
    state = installed || display.matches || browser.navigator.standalone
      ? 'hidden' : pending ? 'prompt' : 'instructions';
    listeners.forEach(listener => listener());
  }
  browser.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    pending = event;
    update();
  });
  browser.addEventListener('appinstalled', () => {
    installed = true;
    pending = undefined;
    update();
  });
  display.addEventListener('change', update);
  update();

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => state,
    async prompt() {
      const event = pending;
      if (!event) return false;
      pending = undefined;
      try {
        await event.prompt();
        return true;
      } catch {
        return false;
      } finally {
        update();
      }
    },
  };
}
