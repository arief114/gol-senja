// Gol Senja — the hand-in program (Node 22, standard library only). The game is
// this directory's game/ folder, plain static files a desktop browser loads
// offline (game/index.html and its ES modules, no library, no network request),
// and the program hands it in: it copies game/ and screenshots/ from beside
// this file to /output and writes /output/dossier.json, the summary the judge
// reads, with the vendored make.fun library.
//
// Before it copies anything it validates the entry fail-fast: game/index.html
// and every screenshot must exist and be non-empty, or the run stops naming
// the missing file. It clears only the entries inside /output, never /output
// itself (the grader mounts that directory, so deleting it fails). After the
// dossier is written it logs the dossier's size.
//
// Serve the game locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The four screenshots the entry hands in, in dossier order (first is cover).
const SCREENSHOTS = ['1-start.jpg', '2-play.jpg', '3-goal.jpg', '4-end.jpg'];

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

// Fail-fast validation: every file the entry promises must be there and hold
// something, or the run stops here naming the file that is missing or empty.
function requireEntryFile(relative: string): void {
  const path = join(here, relative);
  if (!existsSync(path)) fail(`missing required input ${relative}`);
  if (!lstatSync(path).isFile()) fail(`required input ${relative} is not a file`);
  if (statSync(path).size === 0) fail(`required input ${relative} is empty`);
}

requireEntryFile('game/index.html');
for (const shot of SCREENSHOTS) requireEntryFile(`screenshots/${shot}`);

mkdirSync(out, { recursive: true });
// Clear what an earlier run left inside /output, entry by entry; /output
// itself is the grader's mount and is never removed.
for (const entry of readdirSync(out)) {
  rmSync(join(out, entry), { recursive: true, force: true });
}
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps: only text_max_bytes shapes the bytes; the others
// refuse an entry the scorer would refuse (more than 4 screenshots or one
// over 256 KiB; more than 993 files in game/ or 48 MiB of game files in all,
// or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(dossierRefusalList(out, caps, err));
  process.exitCode = 1;
  process.exit(1);
}

const dossierBytes = statSync(join(out, 'dossier.json')).size;
console.log(`main.ts: dossier.json written (${dossierBytes} bytes)`);

// Every refusal buildDossier would make of the entry, one line each, so a
// local run names all of them instead of stopping at the first.
function dossierRefusalList(dir: string, caps: DossierCaps, err: Error): string {
  const found: string[] = [];
  const gameDir = join(dir, 'game');
  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(join(gameDir, 'index.html'))) {
    found.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  }
  let gameEntries = 0;
  let gameBytes = 0;
  const walk = (path: string): void => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      gameEntries += 1;
      const full = join(path, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) gameBytes += statSync(full).size;
      else found.push(`dossier: game/${entry.name} is a symbolic link or special file`);
    }
  };
  if (existsSync(gameDir)) walk(gameDir);
  if (gameEntries > (caps.game_max_files ?? Infinity)) {
    found.push(`dossier cap: game/ has ${gameEntries} files and directories (max ${caps.game_max_files})`);
  }
  if (gameBytes > (caps.game_max_bytes ?? Infinity)) {
    found.push(`dossier cap: game/'s files come to ${gameBytes} bytes (max ${caps.game_max_bytes})`);
  }
  if (existsSync(shotsDir)) {
    const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
    const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
    const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${shots.length} files (max ${maxShots})`);
    for (const name of shots) {
      const bytes = statSync(join(shotsDir, name)).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${bytes} bytes (max ${maxShotBytes})`);
    }
  } else {
    found.push('dossier: screenshots/ is missing or not a directory');
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length} ${found.length === 1 ? 'reason' : 'reasons'}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
