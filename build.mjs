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

// The release number people see ("Fitness Coach 1.7"). Bump version.txt for
// every release; the Android build reads it too.
const RELEASE = readFileSync(join(here, 'version.txt'), 'utf8').trim();
if (!/^\d+\.\d+$/.test(RELEASE)) throw new Error(`version.txt must look like 1.7, got "${RELEASE}"`);

// Every UI module in app/, found rather than listed. A hand-kept list here is
// how the PC app lost ffe-view.js and block-view.js and sat on "Loading…".
// The two API adapters are copied as api.js per target; sw.js is web-only.
const ADAPTERS = ['local-api.js', 'net-api.js'];
const UI_MODULES = readdirSync(APP).filter((f) => f.endsWith('.js') && !ADAPTERS.includes(f) && f !== 'sw.js');
const PAGE_FILES = ['index.html', 'styles.css', 'manifest.webmanifest'];
// Files that describe the build rather than make up the app.
const NOT_APP = new Set(['sw.js', '.nojekyll', 'build-info.js', 'version.json']);

// ---------------------------------------------------------------- dist (phone)

const DIST = join(here, 'dist');
fresh(DIST);
for (const f of [...PAGE_FILES, ...UI_MODULES, 'sw.js']) {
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

// Which build this is. BUILD.hash is a fingerprint of every shipped file, so
// the running app can compare itself with version.json on the server and say
// "a new version is ready" — and a person can read BUILD.release on screen.
const BUILD_HASH = contentHash(DIST);
writeBuildInfo(DIST, BUILD_HASH);
// Read by the web app's update check, always from the network; never cached.
writeFileSync(join(DIST, 'version.json'), JSON.stringify({ release: RELEASE, hash: BUILD_HASH }) + '\n');

// The service worker's precache list is generated from what actually landed in
// dist/, so a new module can never be left out of the offline bundle.
const nAssets = writeServiceWorkerAssets(DIST, BUILD_HASH);
checkImports(DIST, 'dist/');

log(`dist/   phone app — offline PWA, ${nCore} core modules, ${nAssets} precached files — release ${RELEASE}, build ${BUILD_HASH}`);

function listFiles(dir, prefix = '') {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full, `${prefix}${name}/`));
    else out.push(prefix + name);
  }
  return out;
}

function contentHash(dir) {
  const hash = createHash('sha256');
  for (const a of listFiles(dir).filter((f) => !NOT_APP.has(f))) hash.update(a).update(readFileSync(join(dir, a)));
  return hash.digest('hex').slice(0, 12);
}

function writeBuildInfo(dir, hash) {
  writeFileSync(join(dir, 'build-info.js'),
    `// Written by build.mjs. Which build this is, for the version line and the update check.\n`
    + `export const BUILD = ${JSON.stringify({ release: RELEASE, hash })};\n`);
}

// Every relative import in every shipped module must resolve to a file that
// shipped. Run on each target, so a missing module fails the build here
// instead of leaving an app stuck on "Loading…" on somebody's phone or PC.
// `also` maps a path prefix to another folder the server serves it from.
function checkImports(dir, label, also = {}) {
  const missing = [];
  const scan = (folder, rel) => {
    for (const name of readdirSync(folder)) {
      const full = join(folder, name);
      if (statSync(full).isDirectory()) { scan(full, `${rel}${name}/`); continue; }
      if (!/\.(m?js)$/.test(name)) continue;
      const src = readFileSync(full, 'utf8');
      for (const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
        const target = join(dirname(full), m[1]);
        const relTarget = target.slice(dir.length + 1).replace(/\\/g, '/');
        const prefix = Object.keys(also).find((p) => relTarget.startsWith(p));
        const exists = existsSync(target) || (prefix && existsSync(join(also[prefix], relTarget.slice(prefix.length))));
        if (!exists) missing.push(`${label}${rel}${name} imports ${m[1]}`);
      }
    }
  };
  scan(dir, '');
  if (missing.length) throw new Error('Build would ship a broken app — missing modules:\n  ' + missing.join('\n  '));
}

function writeServiceWorkerAssets(dir, version) {
  const swPath = join(dir, 'sw.js');
  // Not itself (a worker caching itself defeats updates), not the Pages marker,
  // and not version.json — that one must always come from the network.
  const assets = listFiles(dir).filter((f) => !['sw.js', '.nojekyll', 'version.json'].includes(f));
  const src = readFileSync(swPath, 'utf8');
  const marker = '/* __BUILD_ASSETS__ */';
  if (!src.includes(marker)) {
    throw new Error('app/sw.js lost its __BUILD_ASSETS__ marker — the offline precache list would be empty.');
  }
  // Stamp the cache name with the build's content hash. Before this, the name
  // was a hand-kept 'v2' that never changed, so a deploy that edited files
  // without renaming any left sw.js byte-identical: the browser saw no new
  // worker and kept serving the old app from cache. Tony opened the app after
  // the Full, Fast, Extended release and got the previous version.
  // A content hash makes every real change a new worker and a fresh cache.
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
  for (const f of ['sw.js', 'manifest.webmanifest', '.nojekyll', 'version.json']) {
    const p = join(ANDROID_WEB, f);
    if (existsSync(p)) rmSync(p);
  }
  checkImports(ANDROID_WEB, 'android assets/web/');
  const icons = writeAndroidIcons();
  log(`android/ shell assets — dist/ bundled into the APK, ${icons} launcher icons`);
}

// ---------------------------------------------------------------- public (PC)

const PUBLIC = join(here, 'public');
fresh(PUBLIC);
for (const f of [...PAGE_FILES, ...UI_MODULES]) {
  copy(APP, PUBLIC, f);
}
copy(APP, PUBLIC, 'net-api.js', 'api.js');
writeBuildInfo(PUBLIC, BUILD_HASH);
icons(PUBLIC);
// server.mjs serves /core/* straight from core/, so imports of ./core/ resolve there.
checkImports(PUBLIC, 'public/', { 'core/': CORE });
log('public/ PC app    — same UI over HTTP to server.mjs');

console.log('\nBuilt. Phone: host dist/ on HTTPS, or open it from the PC server.');
console.log('PC: node server.mjs\n');
