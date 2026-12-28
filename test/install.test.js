import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInstaller, installSteps } from '../src/install.js';

function setup(standalone = false) {
  const display = Object.assign(new EventTarget(), { matches: false });
  const browser = Object.assign(new EventTarget(), {
    navigator: { standalone },
    matchMedia: () => display,
  });
  return { browser, display, installer: createInstaller(browser) };
}

test('iPhone Chrome and iPad desktop mode get home screen steps', () => {
  const chrome = installSteps({ userAgent: 'iPhone CriOS/159 Safari' });
  assert.match(chrome[0], /Chrome’s Share icon beside the address bar/);
  assert.match(chrome[1], /Add to Home Screen/);
  assert.match(chrome[2], /Safari.*Edit Actions/);
  assert.match(chrome[3], /Open as Web App/);
  assert.match(installSteps({ userAgent: 'Macintosh Safari', maxTouchPoints: 5 })[1], /Home Screen/);
  assert.match(installSteps({ userAgent: 'Macintosh Safari', maxTouchPoints: 0 })[1], /Add to Dock/);
  assert.match(installSteps({ userAgent: 'Android Chrome Safari' })[1], /Install app/);
});

test('a web install event received before opening the menu is usable once', async () => {
  const { browser, installer } = setup();
  let calls = 0;
  const event = new Event('beforeinstallprompt', { cancelable: true });
  event.prompt = async () => { calls++; return { outcome: 'dismissed' }; };
  browser.dispatchEvent(event);
  assert(event.defaultPrevented);
  assert.equal(installer.snapshot(), 'prompt');
  assert(await installer.prompt());
  assert.equal(installer.snapshot(), 'instructions');
  assert.equal(await installer.prompt(), false);
  assert.equal(calls, 1);
});

test('failed prompts fall back to instructions and installed apps hide the action', async () => {
  const { browser, display, installer } = setup();
  const event = new Event('beforeinstallprompt');
  event.prompt = async () => { throw Error('Unavailable'); };
  browser.dispatchEvent(event);
  assert.equal(await installer.prompt(), false);
  assert.equal(installer.snapshot(), 'instructions');
  display.matches = true;
  display.dispatchEvent(new Event('change'));
  assert.equal(installer.snapshot(), 'hidden');
  display.matches = false;
  display.dispatchEvent(new Event('change'));
  assert.equal(installer.snapshot(), 'instructions');
  browser.dispatchEvent(new Event('appinstalled'));
  assert.equal(installer.snapshot(), 'hidden');
  assert.equal(setup(true).installer.snapshot(), 'hidden');
});
