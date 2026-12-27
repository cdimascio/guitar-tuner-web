import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'vite';

// Build a readable initial page. The client mounts afresh for browser-specific state.
const temp = await mkdtemp(resolve('.prerender-'));
try {
  await build({ build: {
    ssr: 'src/App.jsx', outDir: temp, copyPublicDir: false,
    rollupOptions: { output: { entryFileNames: 'app.mjs' } },
  } });
  const { default: App } = await import(pathToFileURL(resolve(temp, 'app.mjs')));
  const html = await readFile('dist/index.html', 'utf8');
  const root = '<div id="root"></div>';
  if (!html.includes(root)) throw new Error('Missing application root');
  const content = renderToStaticMarkup(createElement(App));
  await writeFile('dist/index.html', html.replace(root, () => '<div id="root">' + content + '</div>'));
} finally {
  await rm(temp, { recursive: true, force: true });
}
