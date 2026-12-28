import test from 'node:test';
import assert from 'node:assert/strict';
import { watchOfflineStatus } from '../src/useOfflineStatus.js';

function fixture() {
  const origin = 'https://ravello.rocks';
  const registration = { scope: origin + '/tuner/', active: { scriptURL: origin + '/tuner/sw.js' } };
  const browser = Object.assign(new EventTarget(), { location: { origin }, navigator: { onLine: true } });
  const states = [];
  const notify = status => states.push(status);
  let activate;
  const ready = new Promise(resolve => { activate = resolve; });
  browser.navigator.serviceWorker = { ready };
  return { browser, registration, activate, ready, states, notify };
}

test('status waits for the tuner download, follows connectivity and refreshes on page restore', async () => {
  const { browser, registration, activate, ready, states, notify } = fixture();
  const stop = watchOfflineStatus(browser, notify);
  browser.dispatchEvent(new Event('online'));
  assert.deepEqual(states, []);
  activate(registration);
  await ready;
  browser.navigator.onLine = false;
  browser.dispatchEvent(new Event('offline'));
  browser.navigator.onLine = true;
  browser.dispatchEvent(new Event('online'));
  browser.navigator.onLine = false;
  browser.dispatchEvent(new Event('pageshow'));
  stop();
  browser.dispatchEvent(new Event('offline'));
  assert.deepEqual(states, ['Ready offline', 'Offline mode', 'Ready offline', 'Offline mode']);
});

test('a cached tuner opened without a connection starts in offline mode', async () => {
  const { browser, registration, activate, ready, states, notify } = fixture();
  browser.navigator.onLine = false;
  const stop = watchOfflineStatus(browser, notify);
  activate(registration);
  await ready;
  assert.deepEqual(states, ['Offline mode']);
  stop();
});

test('no readiness claim for unsupported browsers, other workers or cancelled effects', async () => {
  for (const scenario of ['unsupported', 'scope', 'script', 'cancelled']) {
    const { browser, registration, activate, ready, states, notify } = fixture();
    if (scenario === 'unsupported') delete browser.navigator.serviceWorker;
    if (scenario === 'scope') registration.scope = browser.location.origin + '/';
    if (scenario === 'script') registration.active.scriptURL = browser.location.origin + '/other.js';
    const stop = watchOfflineStatus(browser, notify);
    if (scenario === 'cancelled') stop();
    activate(registration);
    await ready;
    browser.dispatchEvent(new Event('offline'));
    assert.deepEqual(states, [], scenario);
    stop?.();
  }
});
