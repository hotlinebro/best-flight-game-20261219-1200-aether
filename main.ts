// Aether Courier hand-in (Node 22, standard library only). The game is the
// static site under game/ — open game/index.html in desktop Chrome, or serve
// it with `node serve.ts`. This program copies game/ and screenshots/ to
// /output (MAKEFUN_OUTPUT_DIR outside the grader) and writes dossier.json
// with the vendored make.fun library, byte for byte as the gate rebuilds it.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: Math.min(4, DOSSIER_MAX_IMAGES), max_bytes: Math.min(262144, DOSSIER_MAX_BYTES) },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Self-check before handing in: the judge reads 3 or 4 screenshots, cover
// first, so refuse loudly here rather than at the gate if they are missing.
import { readdirSync } from 'node:fs';
const shots = existsSync(join(here, 'screenshots'))
  ? readdirSync(join(here, 'screenshots')).filter((n) => /\.(png|jpe?g)$/i.test(n))
  : [];
if (shots.length < 3 || shots.length > 4) {
  console.error(`aether-courier: screenshots/ holds ${shots.length} images, the gate wants 3 or 4`);
  process.exitCode = 1;
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('aether-courier: game, screenshots and dossier.json written to', out);
} catch (err) {
  console.error('aether-courier: dossier refused:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
