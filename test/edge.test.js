import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import config from '../vite.config.js';
import { pages, origin } from '../src/pages.js';

// Exercise the actual function carried by the companion Ravello patch.
const patch = await readFile(new URL('../infra/ravello-routing.patch', import.meta.url), 'utf8');
const source = patch.split('+++ b/infra/tuner-request.js\n')[1].split('\ndiff --git')[0]
  .split('\n').filter(line => line.startsWith('+')).map(line => line.slice(1)).join('\n');
const handler = runInNewContext(source + '\nhandler');
const assetPaths = ['sw.js', 'manifest.webmanifest', 'stringline-180.png', 'stringline-192.png', 'stringline-512.png', 'assets/index-2M_2.js', 'assets/index-8.css', 'favicon.svg', 'social-card.png', 'privacy.html', 'sitemap.xml'];
const invalid = ['support/extra/', 'unknown', 'unknown/', 'unknown/index.html', 'drop-d/extra/', 'BASS/', 'bass//', 'bass.html', 'privacy', '%62ass/', 'assets/missing/'];
const aliases = path => [path.slice(0, -1), path + 'index.html'];

function request(uri, host = 'ravello.rocks') {
  return handler({ request: { uri, headers: { host: { value: host } },
    querystring: { x: { multiValue: [{ value: 'a%20b' }, { value: 'c' }] }, foo: { value: 'bar' } },
  } });
}

test('CloudFront redirects known aliases once and maps canonical paths to distinct S3 keys', () => {
  for (const { path } of pages) {
    assert.equal(request(path).uri, path + 'index.html');
    for (const response of [request(path, 'www.ravello.rocks'), ...aliases(path).map(uri => request(uri))]) {
      assert.equal(response.statusCode, 301);
      assert.equal(response.headers.location.value, origin + path + '?x=a%20b&x=c&foo=bar');
    }
  }
  assert.equal(request('/tuner/stringline/').uri, '/tuner/stringline/index.html');
  assert.equal(request('/tuner/stringline').headers.location.value, origin + '/tuner/stringline/?x=a%20b&x=c&foo=bar');
  assert.equal(request('/tuner/support/').uri, '/tuner/support/index.html');
  for (const uri of aliases('/tuner/support/')) {
    const response = request(uri);
    assert.equal(response.statusCode, 301);
    assert.equal(response.headers.location.value, origin + '/tuner/support/?x=a%20b&x=c&foo=bar');
  }
  assert.match(patch, /^\+Sitemap: https:\/\/ravello\.rocks\/tuner\/sitemap\.xml$/m);
});

test('CloudFront preserves assets and rejects unknown routes without a fallback', () => {
  for (const file of assetPaths) assert.equal(request('/tuner/' + file).uri, '/tuner/' + file);
  for (const path of invalid) assert.equal(request('/tuner/' + path).statusCode, 404, path);
});

for (const hook of ['configureServer', 'configurePreviewServer']) {
  test(`Vite ${hook} rewrites documents and preserves assets, redirects and errors`, () => {
    assert.equal(config.appType, 'mpa');
    let handler;
    config.plugins.find(p => p.name === 'stringline-routes')[hook]({
      middlewares: { use: fn => { handler = fn; } },
    });
    function get(url) {
      let response;
      const req = { url };
      handler(req, {
        writeHead: (status, headers) => { response = { status, headers }; },
        end() {},
      }, () => { response = { url: req.url }; });
      return response;
    }
    for (const { path } of pages) {
      const expected = hook === 'configureServer' ? '/tuner/' : path;
      assert.equal(get(path + '?x=1').url, expected + 'index.html?x=1');
      for (const uri of aliases(path)) {
        const response = get(uri + '?x=1');
        assert.equal(response.status, 301);
        assert.equal(response.headers.Location, path + '?x=1');
      }
    }
    assert.equal(get('/tuner/stringline/').url, '/tuner/stringline/index.html');
    assert.equal(get('/tuner/stringline').headers.Location, '/tuner/stringline/');
    assert.equal(get('/tuner/support/').url, '/tuner/support/index.html');
    assert.equal(get('/tuner/support').headers.Location, '/tuner/support/');
    for (const file of assetPaths) assert.equal(get('/tuner/' + file).url, '/tuner/' + file);
    for (const path of invalid) assert.equal(get('/tuner/' + path).status, 404, path);
  });
}
