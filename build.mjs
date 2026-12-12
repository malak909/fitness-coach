// Assembles the two deployable folders from the one source tree.
//
//   dist/    the phone app — runs entirely in the browser, offline, IndexedDB
//   public/  the PC app    — same UI, talking to server.mjs over HTTP
//
// Both import the same core/ modules, so the training logic can never drift
// between them. Run: node build.mjs

import {
  mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync, cpSync, statSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { barbellIcon, ICON_SVG } from './icons.mjs';
import { writeAndroidIcons } from './android-icons.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const APP = join(here, 'app');
const CORE = join(here, 'core');

const log = (...a) => console.log(' ', ...a);

function fresh(dir) {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

function copy(from, to, name, as = name) {
  copyFileSync(join(from, name), join(to, as));
}

function copyCore(to) {
  const dir = join(to, 'core');
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(CORE)) if (f.endsWith('.mjs')) copyFileSync(join(CORE, f), join(dir, f));
  return readdirSync(dir).length;
}

function icons(to) {
  writeFileSync(join(to, 'icon.svg'), ICON_SVG);
  writeFileSync(join(to, 'icon-192.png'), barbellIcon(192));
  writeFileSync(join(to, 'icon-512.png'), barbellIcon(512));
  writeFileSync(join(to, 'icon-180.png'), barbellIcon(180));
  // Maskable: Android may crop the outer ~20%, so the glyph sits inside the safe area.
  writeFileSync(join(to, 'icon-maskable-512.png'), barbellIcon(512, { inset: 0.14 }));
}

// ---------------------------------------------------------------- dist (phone)

const DIST = join(here, 'dist');
fresh(DIST);
for (const f of [
  'index.html', 'styles.css', 'ui.js', 'session.js', 'ffe-view.js', 'block-view.js', 'plates.js', 'chart.js', 'store.js', 'sw.js', 'manifest.webmanifest',
]) {
  copy(APP, DIST, f);
}
copy(APP, DIST, 'local-api.js', 'api.js');
// The TEMPLATE ships, never your filled-in copy: dist/ is published to the web and
// coach-prompt.txt carries your name, rank and duty station.
copy(here, DIST, 'coach-prompt.template.txt', 'coach-prompt.txt');
const nCore = copyCore(DIST);
icons(DIST);
writeFileSync(
  join(DIST, '.nojekyll'),
  '', // GitHub Pages: serve files starting with _ and skip Jekyll
);

// The service worker's precache list is generated from what actually landed in
// dist/, so a new module can never be left out of the offline bundle.
const nAssets = writeServiceWorkerAssets(DIST);

log(`dist/   phone app — offline PWA, ${nCore} core modules, ${nAssets} precached files`);

function listFiles(dir, prefix = '') {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full, `${prefix}${name}/`));
    else out.push(prefix + name);
  }
  return out;
}

function writeServiceWorkerAssets(dir) {
  const swPath = join(dir, 'sw.js');
  // Not itself (a worker caching itself defeats updates) and not the Pages marker.
  const assets = listFiles(dir).filter((f) => f !== 'sw.js' && f !== '.nojekyll');
  const src = readFileSync(swPath, 'utf8');
  const marker = '/* __BUILD_ASSETS__ */';
  if (!src.includes(marker)) {
    throw new Error('app/sw.js lost its __BUILD_ASSETS__ marker — the offline precache list would be empty.');
  }
  // Stamp the cache name with a hash of every shipped file. Before this, the
  // name was a hand-kept 'v2' that never changed, so a deploy that edited files
  // without renaming any left sw.js byte-identical: the browser saw no new
  // worker and kept serving the old app from cache. Tony opened the app after
  // the Full, Fast, Extended release and got the previous version.
  // A content hash makes every real change a new worker and a fresh cache.
  const hash = createHash('sha256');
  for (const a of assets) hash.update(a).update(readFileSync(join(dir, a)));
  const version = hash.digest('hex').slice(0, 12);
  const versioned = src.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
  if (versioned === src) throw new Error("app/sw.js lost its `const VERSION = '...'` line — updates would never reach phones.");
  writeFileSync(swPath, versioned.replace(marker, assets.map((a) => `\n  '${a}',`).join('')));
  return assets.length;
}

// ------------------------------------------------- android assets (the shell)

// The native shell serves this same build out of the APK, so the Android copy is
// generated here rather than maintained separately.
const ANDROID_WEB = join(here, 'android', 'app', 'src', 'main', 'assets', 'web');
if (existsSync(join(here, 'android'))) {
  fresh(ANDROID_WEB);
  cpSync(DIST, ANDROID_WEB, { recursive: true });
  // sw.js and the manifest are for the browser install path; the shell does not
  // register a service worker and the launcher icon comes from res/.
  for (const f of ['sw.js', 'manifest.webmanifest', '.nojekyll']) {
    const p = join(ANDROID_WEB, f);
    if (existsSync(p)) rmSync(p);
  }
  const icons = writeAndroidIcons();
  log(`android/ shell assets — dist/ bundled into the APK, ${icons} launcher icons`);
}

// ---------------------------------------------------------------- public (PC)

const PUBLIC = join(here, 'public');
fresh(PUBLIC);
for (const f of ['index.html', 'styles.css', 'ui.js', 'session.js', 'plates.js', 'chart.js', 'manifest.webmanifest']) {
  copy(APP, PUBLIC, f);
}
copy(APP, PUBLIC, 'net-api.js', 'api.js');
icons(PUBLIC);
log('public/ PC app    — same UI over HTTP to server.mjs');

console.log('\nBuilt. Phone: host dist/ on HTTPS, or open it from the PC server.');
console.log('PC: node server.mjs\n');
