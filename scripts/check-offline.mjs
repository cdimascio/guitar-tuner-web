// Exercise the generated worker against the actual production files without a server.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { base, origin, pages } from '../src/pages.js';

const source = await readFile('dist/sw.js', 'utf8');
const storage = new Map([['artist-site', new Map()]]);
const caches = {
  keys: async () => [...storage.keys()],
  delete: async key => storage.delete(key),
  async open(key) {
    if (!storage.has(key)) storage.set(key, new Map());
    const entries = storage.get(key);
    return {
      async addAll(requests) {
        const batch = await Promise.all(requests.map(async request => {
          const path = new URL(request.url).pathname;
          assert(path.startsWith(base));
          const data = await readFile('dist/' + path.slice(base.length) + (path.endsWith('/') ? 'index.html' : ''));
          assert.equal(request.integrity, 'sha256-' + createHash('sha256').update(data).digest('base64'));
          return [path, data];
        }));
        for (const [path, data] of batch) entries.set(path, data);
      },
      match: async path => entries.get(path),
    };
  },
};

function load(script) {
  const handlers = {};
  const self = {
    location: new URL(base + 'sw.js', origin),
    clients: { claim() {} },
    addEventListener(type, fn) { handlers[type] = fn; },
  };
  runInNewContext(script, {
    self, caches, URL, Response,
    Request: class extends Request {
      constructor(path, init) { super(new URL(path, origin), init); }
    },
    fetch() { assert.fail('Unexpected network request'); },
  });
  return {
    dispatch(type) {
      let pending;
      handlers[type]({ waitUntil(value) { pending = value; } });
      return pending;
    },
    get(path, method = 'GET') {
      let response;
      handlers.fetch({
        request: { url: new URL(path, origin).href, mode: 'navigate', method },
        respondWith(value) { response = value; },
      });
      return response;
    },
  };
}

const worker = load(source);
await worker.dispatch('install');
await worker.dispatch('activate');
for (const { path } of pages) {
  const html = (await worker.get(path + '?from=share')).toString();
  assert(html.includes('href="' + origin + path + '"'));
  for (const [, asset] of html.matchAll(/(?:src|href)="(\/tuner\/[^"]*)"/g)) {
    assert(await worker.get(asset), asset);
  }
  assert.equal(worker.get(path + 'index.html').headers.get('location'), origin + path);
}
const manifest = JSON.parse(await worker.get(base + 'manifest.webmanifest'));
assert.equal(manifest.scope, base);
assert.equal(manifest.start_url, base);
for (const icon of manifest.icons) {
  const png = await worker.get(base + icon.src);
  assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes);
}
assert.equal(worker.get('/tuner/unknown/'), undefined);
assert.equal(worker.get('https://example.com/tuner/'), undefined);
assert.equal(worker.get(base, 'POST'), undefined);
assert.equal(worker.get('/'), undefined);

// A failed upgrade must leave the last complete download usable.
const previous = [...storage.keys()].find(key => key.startsWith('stringline-tuner-'));
const upgrade = source.replace(previous.slice('stringline-tuner-'.length), 'next');
await assert.rejects(load(upgrade.replace('sha256-', 'invalid-')).dispatch('install'), assert.AssertionError);
assert(await worker.get(base));
const next = load(upgrade);
await next.dispatch('install');
assert(storage.has(previous));
await next.dispatch('activate');
assert(!storage.has(previous));
assert(storage.has('artist-site'));
assert(await next.get(base));
console.log('Verified offline routes, icons, cache isolation and upgrade lifecycle');
