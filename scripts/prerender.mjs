import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, mkdtemp, rm, access, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'vite';
import assert from 'node:assert/strict';
import { pages, origin, base } from '../src/pages.js';
import { metadata } from '../src/metadata.js';

const escape = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const root = '<div id="root"></div>';
const template = await readFile('dist/index.html', 'utf8');
const titles = new Set(), descriptions = new Set(), headings = new Set();
function render(page, App) {
  const { title, description, url, schema } = metadata(page);
  const content = renderToStaticMarkup(createElement(App, { path: page.path }));
  const html = template
    .replace(/<title>.*?<\/title>/, () => '<title>' + escape(title) + '</title>')
    .replace(/(<link rel="canonical" href=")[^"]*/, (_, prefix) => prefix + url)
    .replace(/(<meta (?:name|property)="(?:og:|twitter:)?(description|title|url)" content=")[^"]*/g,
      (_, prefix, key) => prefix + escape({ title, description, url }[key]))
    .replace(/(<script type="application\/ld\+json">)[\s\S]*?<\/script>/,
      (_, prefix) => prefix + JSON.stringify(schema).replaceAll('<', '\\u003c') + '</script>')
    .replace(root, () => '<div id="root">' + content + '</div>');
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  const heading = html.match(/<h1[^>]*>(.*?)<\/h1>/)[1];
  for (const [set, value] of [[titles,title],[descriptions,description],[headings,heading]]) {
    assert(value && !set.has(value), 'Duplicate or missing value in ' + url);
    set.add(value);
  }
  for (const fragment of [`rel="canonical" href="${url}"`, `property="og:url" content="${url}"`,
    `<title>${escape(title)}</title>`, `name="description" content="${escape(description)}"`,
    '<article', 'aria-label="Explore tunings"', '<div id="root"><main']) assert(html.includes(fragment), fragment);
  assert.equal(JSON.parse(html.match(/application\/ld\+json">(.*?)<\/script>/s)[1]).url, url);
  if (!page.slug) assert(html.includes('<option selected="">Standard</option>'));
  if (page.tuning) {
    assert(html.includes('<option selected="">' + escape(page.tuning.name) + '</option>'), url);
    for (const s of page.tuning.strings) assert(html.includes('>' + s.frequency.toFixed(2) + '</td>'), url);
  }
  return html;
}

const temp = await mkdtemp(resolve('.prerender-'));
try {
  await build({ configFile: false, esbuild: { jsx: 'automatic' }, build: {
    ssr: 'src/App.jsx', outDir: temp, copyPublicDir: false,
    rollupOptions: { output: { entryFileNames: 'app.mjs' } },
  } });
  const { default: App } = await import(pathToFileURL(resolve(temp, 'app.mjs')));
  const links = new Set();
  for (const page of pages) {
    const html = render(page, App);
    const dir = resolve('dist', page.slug);
    await mkdir(dir, { recursive: true });
    await writeFile(resolve(dir, 'index.html'), html);
    for (const [,path] of html.matchAll(/(?:href|src)="(\/tuner\/[^"]*)"/g)) links.add(path);
    if (!page.slug) for (const other of pages) assert(links.has(other.path), other.path);
  }
  const entries = pages.map(({path}) => `  <url><loc>${origin + path}</loc></url>`);
  entries.push(`  <url><loc>${origin}/tuner/stringline/</loc></url>`);
  links.add('/tuner/stringline/');
  await writeFile('dist/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + entries.join('\n') + '\n</urlset>\n');
  for (const path of links) await access('dist/' + path.slice(base.length) + (path.endsWith('/') ? 'index.html' : ''));
  for (const file of await readdir('dist', {recursive:true})) {
    if (/\.(js|css|html)$/.test(file)) assert.doesNotMatch(await readFile('dist/' + file, 'utf8'), /adsbygoogle|googlesyndication|doubleclick\.net|ca-pub-|side-ad|ad-placeholder/i);
  }
  console.log('Validated', pages.length, 'pages and', links.size, 'internal paths');
} finally {
  await rm(temp, { recursive: true, force: true });
}

// Include every preset, even if the first visit is a deep link.
const files = {};
const manifest = JSON.parse(await readFile('dist/manifest.webmanifest', 'utf8'));
const paths = [
  ...pages.map(page => page.path),
  ...['privacy.html', 'favicon.svg', 'manifest.webmanifest', 'stringline-180.png',
    ...manifest.icons.map(icon => icon.src)].map(file => base + file),
  // Keep the iPhone gallery out of the offline tuner download.
  ...(await readdir('dist/assets')).filter(file => !file.startsWith('iphone-')).sort().map(file => base + 'assets/' + file),
];
for (const path of paths) {
  const file = path.slice(base.length) + (path.endsWith('/') ? 'index.html' : '');
  const hash = createHash('sha256').update(await readFile('dist/' + file)).digest('base64');
  files[path] = 'sha256-' + hash;
}
const worker = (await readFile('src/sw.js', 'utf8')).replace('__PRECACHE__', JSON.stringify(files));
const version = createHash('sha256').update(worker).digest('hex').slice(0, 20);
await writeFile('dist/sw.js', worker.replace('__VERSION__', version));
