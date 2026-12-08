// Gol Senja — staged screenshots: build a match state that shows exactly what
// each screenshot must show, then paint it twice and set window.__shotReady.
// These are real renders of the game's own code, staged through ?shot=.

import { PITCH, clamp } from './config.js';
import { pushCommentary } from './match.js';
import { allPlayers, placeForKickoff } from './players.js';

function setClock(match, elapsed) {
  match.elapsed = elapsed;
}

// Spread the outfielders into a mid-match shape around the ball.
function spreadMidMatch(match, ballX, ballY) {
  const players = allPlayers(match.squads);
  for (const p of players) {
    if (p.role === 'GK') continue;
    const fx = p.attackDir === 1 ? p.home.x : 1 - p.home.x;
    const spreadX = clamp(PITCH.x + fx * PITCH.w + (p.role === 'FW' ? 60 : p.role === 'MF' ? 10 : -40), PITCH.x + 20, PITCH.x + PITCH.w - 20);
    const spreadY = clamp(PITCH.y + p.home.y * PITCH.h + ((p.num * 37) % 60) - 30, PITCH.y + 20, PITCH.y + PITCH.h - 20);
    p.x = spreadX;
    p.y = spreadY;
    p.stamina = 55 + ((p.num * 13) % 40);
  }
  match.ball.x = ballX;
  match.ball.y = ballY;
}

export function stageShot(name, match) {
  const m = match;
  if (name === 'start') {
    // Title over the kickoff lineup: both teams in formation, 0-0, 00:00.
    m.screen = 'title';
    m.phase = 'kickoff';
    placeForKickoff(m.squads, 'senja');
    m.ball.x = PITCH.x + PITCH.w / 2;
    m.ball.y = PITCH.y + PITCH.h / 2;
    m.ball.carrier = m.squads.senja.find((p) => p.role === 'FW' && p.num === 10) ?? null;
    if (m.ball.carrier) m.ball.carrier.hasBall = true;
    setClock(m, 0);
    m.score = { senja: 0, pelita: 0 };
    return { screen: 'title' };
  }
  if (name === 'play') {
    // Mid-match: a pass travelling with a trail, formation spread, stamina
    // bars, scoreboard and clock mid-match, commentary line on the ticker.
    m.screen = 'play';
    m.phase = 'play';
    setClock(m, 46.4); // 23:14 on the clock
    m.score = { senja: 0, pelita: 0 };
    spreadMidMatch(m, 620, 300);
    const passer = m.squads.senja.find((p) => p.num === 8);
    const receiver = m.squads.senja.find((p) => p.num === 10);
    passer.x = 560;
    passer.y = 330;
    passer.controlled = true;
    receiver.x = 760;
    receiver.y = 250;
    m.ball.x = 640;
    m.ball.y = 295;
    m.ball.vx = 420;
    m.ball.vy = -120;
    m.ball.trail = [
      { x: 560, y: 330 },
      { x: 580, y: 322 },
      { x: 600, y: 314 },
      { x: 620, y: 305 },
      { x: 640, y: 295 },
    ];
    m.ball.carrier = null;
    m.ball.lastTouch = 'senja';
    pushCommentary(m, 'Umpan terobosan Budi ke Seno — Senja FC membangun serangan…');
    m.crowd = 0.5;
    return { screen: 'play' };
  }
  if (name === 'goal') {
    // Goal moment: ball inside the net, crowd jumping, GOOOL! banner, 1-0.
    m.screen = 'play';
    m.phase = 'goal';
    m.phaseTimer = 2.0;
    setClock(m, 62.2); // 31:07 on the clock
    m.score = { senja: 1, pelita: 0 };
    spreadMidMatch(m, 1180, 340);
    m.ball.x = PITCH.x + PITCH.w + 8;
    m.ball.y = PITCH.y + PITCH.h / 2 - 12;
    m.ball.vx = 0;
    m.ball.vy = 0;
    m.ball.trail = [
      { x: 1080, y: 360 },
      { x: 1110, y: 355 },
      { x: 1140, y: 350 },
      { x: 1170, y: 346 },
      { x: 1195, y: 344 },
    ];
    m.ball.carrier = null;
    const scorer = m.squads.senja.find((p) => p.num === 10);
    scorer.x = 1120;
    scorer.y = 400;
    scorer.controlled = true;
    m.banner = { text: 'GOOOL!', sub: 'Senja FC mencetak gol!', team: 'senja', timer: 2.0 };
    m.crowd = 1;
    pushCommentary(m, 'GOOOL! Senja FC mencetak gol! Penonton berdiri semua!');
    return { screen: 'play' };
  }
  if (name === 'end') {
    // Full-time: result plus the stats breakdown and the restart prompt.
    m.screen = 'fulltime';
    m.phase = 'play';
    m.half = 2;
    setClock(m, 180);
    m.score = { senja: 2, pelita: 1 };
    m.stats = {
      senja: { shots: 9, passes: 41, passesOk: 34, corners: 4 },
      pelita: { shots: 6, passes: 36, passesOk: 27, corners: 2 },
    };
    m.possession = { senja: 96, pelita: 84 };
    m.crowd = 0.4;
    pushCommentary(m, 'Peluit panjang! Pertandingan selesai!');
    spreadMidMatch(m, 640, 360);
    return { screen: 'fulltime' };
  }
  return { screen: m.screen };
}
