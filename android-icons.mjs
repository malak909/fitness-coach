// Generates the Android launcher icons from the same barbell drawing the web app
// uses, so the home-screen icon and the browser icon are the same mark.
// Called by build.mjs; also runnable on its own: node android-icons.mjs

import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { barbellIcon } from './icons.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const RES = join(here, 'android', 'app', 'src', 'main', 'res');

// Legacy launcher icon: 48dp at mdpi, scaled per density.
const LEGACY = { 'mipmap-mdpi': 48, 'mipmap-hdpi': 72, 'mipmap-xhdpi': 96, 'mipmap-xxhdpi': 144, 'mipmap-xxxhdpi': 192 };

// Adaptive foreground: 108dp, of which only the middle 72dp is guaranteed
// visible once the launcher applies its mask.
const ADAPTIVE = { 'mipmap-mdpi': 108, 'mipmap-hdpi': 162, 'mipmap-xhdpi': 216, 'mipmap-xxhdpi': 324, 'mipmap-xxxhdpi': 432 };

export function writeAndroidIcons() {
  let count = 0;

  for (const [dir, size] of Object.entries(LEGACY)) {
    const out = join(RES, dir);
    mkdirSync(out, { recursive: true });
    const png = barbellIcon(size);
    writeFileSync(join(out, 'ic_launcher.png'), png);
    writeFileSync(join(out, 'ic_launcher_round.png'), png);
    count += 2;
  }

  for (const [dir, size] of Object.entries(ADAPTIVE)) {
    const out = join(RES, dir);
    mkdirSync(out, { recursive: true });
    // Transparent background (the adaptive icon supplies its own layer), and the
    // glyph pulled well inside the 108dp canvas so the mask cannot clip it.
    writeFileSync(join(out, 'ic_launcher_foreground.png'), barbellIcon(size, { bg: null, inset: 0.30 }));
    count += 1;
  }

  const anydpi = join(RES, 'mipmap-anydpi-v26');
  mkdirSync(anydpi, { recursive: true });
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/icon_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;
  writeFileSync(join(anydpi, 'ic_launcher.xml'), xml);
  writeFileSync(join(anydpi, 'ic_launcher_round.xml'), xml);
  count += 2;

  return count;
}

if (process.argv[1] && process.argv[1].endsWith('android-icons.mjs')) {
  console.log(`wrote ${writeAndroidIcons()} icon files`);
}
