// Gol Senja — boot and the one loop: input is read every frame, the match
// advances in fixed 1/60 s steps (several in a slow frame, none in a fast
// one), and the renderer paints what is there.
//
// ?seed=N fixes the random decisions. ?shot=start|play|goal|end stages that
// scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. ?auto=1 lets the AI play both teams.
// ?speed=N runs the simulation N times faster (for testing a full match).

import { STEP, VIEW_H, VIEW_W } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, createInput } from './input.js';
import { createMatch, debugState, updateMatch } from './match.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const auto = params.get('auto') === '1';
const speedParam = Number.parseFloat(params.get('speed') ?? '1');
const speed = Number.isFinite(speedParam) && speedParam > 0 ? Math.min(speedParam, 60) : 1;

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const status = document.getElementById('status');

const rng = createRandom(seed);
const audio = createAudio();
const input = createInput(canvas);
const match = createMatch({ seed, auto, speed });
match.rng = rng;
match.audio = audio;
const renderer = createRenderer(canvas);

// Debug handle: the playtest reads the match through this.
window.__game = {
  get screen() { return match.screen; },
  get phase() { return match.phase; },
  get state() { return debugState(match); },
  get events() { return match.events; },
  match,
  input,
};

function setStatus(text) {
  if (status) status.textContent = text;
}

if (shot) {
  // Staged screenshot: paint the scene twice, then signal readiness.
  stageShot(shot, match);
  let painted = 0;
  function paint() {
    renderer.draw(match, performance.now() / 1000);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
} else {
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const frameDt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    input.beginFrame();
    // Simulation steps: speed multiplies the clock for fast-forward testing.
    acc += frameDt * speed;
    let steps = 0;
    while (acc >= STEP && steps < 240) {
      updateMatch(match, input, STEP);
      acc -= STEP;
      steps += 1;
    }
    if (steps >= 240) acc = 0; // a stalled tab drops the backlog, not replays it
    renderer.draw(match, now / 1000);
    const ctrl = match.squads.senja.find((p) => p.controlled);
    setStatus(
      match.screen === 'play'
        ? `Gol Senja: Senja FC ${match.score.senja} lawan ${match.score.pelita} Pelita FC, menit ${Math.floor(match.elapsed / 2)}.${ctrl ? ` ${ctrl.name} menguasai bola.` : ''}`
        : match.screen === 'fulltime'
          ? `Pertandingan selesai: Senja FC ${match.score.senja} lawan ${match.score.pelita} Pelita FC.`
          : 'Gol Senja: Senja FC lawan Pelita FC.',
    );
    input.endFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// Clicking the canvas also confirms (start / restart) — the match reads the
// click through input, so nothing else is needed here.
canvas.addEventListener('mousedown', () => {
  if (match.screen === 'title' || match.screen === 'fulltime') {
    input.inject(ACTION_CONFIRM);
  }
});
