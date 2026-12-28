import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { OFFLINE_SCAN_MESSAGE, OFFLINE_PHOTO_KEPT, OFFLINE_SAVED_OK, isOffline } from '../js/offline.js';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('offline: plain message and offline check', () => {
  assert.equal(OFFLINE_SCAN_MESSAGE, 'No internet. Connect to Wi-Fi or data to read the photo.');
  assert.match(OFFLINE_SCAN_MESSAGE, /Wi-Fi or data/);
  assert.match(OFFLINE_PHOTO_KEPT, /photo is kept/i);
  assert.match(OFFLINE_SAVED_OK, /saved days still work/i);
  assert.equal(isOffline({ onLine: false }), true);
  assert.equal(isOffline({ onLine: true }), false);
  assert.equal(isOffline(undefined), false);
  assert.equal(isOffline({}), false);
});

test('install: manifest has name, start, standalone display, colors and icons', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.name, 'Tindahan Sales');
  assert.equal(manifest.short_name, 'Tindahan');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#c2410c');
  assert.equal(manifest.background_color, '#fff7ec');
  const icons = manifest.icons || [];
  const has = (sizes, purpose) => icons.some((i) => (
    i.sizes === sizes && i.purpose === purpose && i.type === 'image/png'
    && existsSync(new URL(String(i.src).replace('./', ''), root))
  ));
  assert.ok(has('192x192', 'any'), '192 icon is in the manifest and on disk');
  assert.ok(has('512x512', 'any'), '512 icon is in the manifest and on disk');
  assert.ok(has('512x512', 'maskable'), 'maskable 512 icon is in the manifest and on disk');

  const html = read('index.html');
  assert.ok(html.includes('<link rel="manifest" href="./manifest.webmanifest">'), 'manifest is linked');
  assert.ok(html.includes('<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png">'), 'apple-touch-icon is linked');
  assert.ok(existsSync(new URL('icons/apple-touch-icon.png', root)), 'apple-touch-icon.png exists');
  assert.ok(html.includes('<meta name="theme-color" content="#c2410c">'), 'theme-color meta');
  assert.ok(html.includes('viewport-fit=cover'), 'viewport covers the safe areas');
  for (const css of ['styles.css', 'data.css', 'help.css', 'report.css', 'undo.css', 'install.css']) {
    assert.ok(html.includes(`href="./css/${css}"`), `${css} is loaded`);
    assert.ok(html.indexOf(`css/${css}`) < html.indexOf('js/app.js'), `${css} loads before the app script`);
  }
  assert.ok(html.indexOf('css/help.css') < html.indexOf('css/report.css'), 'report.css is loaded after help.css');
  assert.ok(html.indexOf('css/report.css') < html.indexOf('css/undo.css'), 'undo.css is loaded after report.css');
  assert.ok(html.indexOf('css/undo.css') < html.indexOf('css/install.css'), 'install.css is loaded last');
});

test('install: safe-area rules cover the header, main area, floating tab bar and toast', () => {
  const css = read('css/install.css');
  const block = (selector) => {
    const start = css.indexOf(`${selector} {`);
    assert.ok(start >= 0, `${selector} rule exists in install.css`);
    return css.slice(start, css.indexOf('}', start));
  };
  const header = block('.app-header');
  assert.ok(header.includes('env(safe-area-inset-top)'));
  assert.ok(header.includes('env(safe-area-inset-left)'));
  assert.ok(header.includes('env(safe-area-inset-right)'));
  const main = block('.app-main');
  assert.ok(main.includes('env(safe-area-inset-left)'));
  assert.ok(main.includes('env(safe-area-inset-right)'));
  assert.ok(main.includes('env(safe-area-inset-bottom)'));
  const tabbar = block('.tabbar');
  assert.ok(tabbar.includes('env(safe-area-inset-left)'));
  assert.ok(tabbar.includes('env(safe-area-inset-right)'));
  assert.ok(tabbar.includes('env(safe-area-inset-bottom)'));
  const toast = block('.toast');
  assert.ok(toast.includes('env(safe-area-inset-left)'));
  assert.ok(toast.includes('env(safe-area-inset-right)'));
});

test('install: service worker caches every app file, and the cache version is v10', () => {
  const sw = read('sw.js');
  const version = /const CACHE_VERSION = '([^']+)';/.exec(sw);
  assert.ok(version, 'CACHE_VERSION is set');
  assert.equal(version[1], 'tindahan-sales-v10');
  // entries are the './...' strings in the APP_SHELL list
  const shell = sw.split('\n').map((line) => line.trim()).filter((line) => line.startsWith("'./")).map((line) => {
    const text = line.slice(3);
    if (text.endsWith("',")) return text.slice(0, -2);
    if (text.endsWith("'")) return text.slice(0, -1);
    return text;
  }).filter((p) => p !== '');
  assert.ok(shell.includes('index.html'), 'index.html is cached');
  for (const file of readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js'))) {
    assert.ok(shell.includes(`js/${file}`), `sw.js caches js/${file}`);
  }
  for (const file of readdirSync(new URL('css/', root)).filter((f) => f.endsWith('.css'))) {
    assert.ok(shell.includes(`css/${file}`), `sw.js caches css/${file}`);
  }
  for (const file of [
    'manifest.webmanifest',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/icon-maskable-512.png',
    'icons/apple-touch-icon.png',
  ]) {
    assert.ok(shell.includes(file), `sw.js caches ${file}`);
  }
  for (const file of shell) {
    assert.ok(existsSync(new URL(file, root)), `cached file exists: ${file}`);
  }
});
