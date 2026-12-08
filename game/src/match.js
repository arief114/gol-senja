// Gol Senja — the match: clock, score, stats, set pieces, passing, shooting,
// the crowd's mood and the commentary ticker. This is the game state the
// renderer paints and the playtest pokes at.

import {
  AMBIENT_LINES, EVENT_LINES, GOAL_CELEBRATION, GOAL_HALF, HALF_SECONDS,
  MATCH_SECONDS, PASS_SPEED, PITCH, SET_PIECE_PAUSE, SHOT_CHARGE_TIME,
  SHOT_MAX_SPEED, SHOT_MIN_SPEED, TEAMS, clamp, dist, formatClock,
} from './config.js';
import { createBall, kickBall, resetBall, updateBall } from './ball.js';
import {
  allPlayers, autoSwitch, controlledPlayer, createSquads, nearestPlayer,
  placeForKickoff, playerSpeed, tryKeeperCatch, trySteal, updateAIPlayer,
  updateStamina,
} from './players.js';

export function createMatch({ seed = 7, auto = false, speed = 1 } = {}) {
  const squads = createSquads();
  const ball = createBall();
  const match = {
    seed,
    auto,
    speed,
    squads,
    ball,
    screen: 'title', // title | play | paused | halftime | fulltime
    phase: 'kickoff', // kickoff | play | goal | setpiece
    phaseTimer: 0,
    half: 1,
    elapsed: 0, // real seconds of play (180 = 90:00)
    score: { senja: 0, pelita: 0 },
    stats: {
      senja: { shots: 0, passes: 0, passesOk: 0, corners: 0 },
      pelita: { shots: 0, passes: 0, passesOk: 0, corners: 0 },
    },
    possession: { senja: 0, pelita: 0 },
    crowd: 0.35, // excitement 0..1; the stands bounce with it
    banner: null, // { text, sub, team, timer } while GOOOL! shows
    commentary: [],
    events: [], // { t, type, detail } — the playtest reads this
    charge: null, // { player, power } while a shot is being charged
    pendingPass: null, // { receiver } while a pass travels
    lastScorer: null, // team id of the last goal (decides who kicks off)
    ambientTimer: 0,
    halftimeTimer: 0,
    rng: null, // set by main.js (createRandom) so shots.js can share it
    audio: null, // set by main.js
  };
  placeForKickoff(squads, 'senja');
  resetBall(ball);
  ball.carrier = squads.senja.find((p) => p.role === 'FW' && p.num === 10) ?? null;
  if (ball.carrier) ball.carrier.hasBall = true;
  pushCommentary(match, 'Selamat datang di Lapangan Senja — Senja FC vs Pelita FC!');
  return match;
}

export function matchClock(match) {
  return formatClock(Math.min(match.elapsed, MATCH_SECONDS));
}

export function halfLabel(match) {
  return match.half === 1 ? 'BABAK 1' : 'BABAK 2';
}

export function possessionPct(match) {
  const total = match.possession.senja + match.possession.pelita;
  if (total < 1) return { senja: 50, pelita: 50 };
  return {
    senja: Math.round((match.possession.senja / total) * 100),
    pelita: Math.round((match.possession.pelita / total) * 100),
  };
}

export function pushCommentary(match, text) {
  match.commentary.unshift({ text, t: match.elapsed });
  if (match.commentary.length > 6) match.commentary.pop();
}

function logEvent(match, type, detail = '') {
  match.events.push({ t: Number(match.elapsed.toFixed(2)), type, detail });
}

function goalLineY() {
  return PITCH.y + PITCH.h / 2;
}

// Which team is attacking the goal on the given side right now.
function attackingTeam(match, side) {
  // side: -1 = left goal, +1 = right goal. The team whose attackDir points
  // at that side is attacking it.
  return match.squads.senja[0].attackDir === side ? 'senja' : 'pelita';
}

function defendingTeam(match, side) {
  return attackingTeam(match, side) === 'senja' ? 'pelita' : 'senja';
}

function opponentGoal(match, teamId) {
  const dir = match.squads[teamId][0].attackDir;
  const gx = dir === 1 ? PITCH.x + PITCH.w : PITCH.x;
  return { x: gx, y: goalLineY(), dir };
}

// ---- actions ---------------------------------------------------------------

// Pass from the carrier to `target` (a player), leading them a little.
export function passBall(match, from, target) {
  if (!from || !target || from === target) return false;
  const tx = target.x + target.vx * 0.35;
  const ty = target.y + target.vy * 0.35;
  kickBall(match.ball, tx, ty, PASS_SPEED);
  match.ball.lastTouch = from.team;
  match.ball.passer = from;
  from.hasBall = false;
  match.pendingPass = { receiver: target, from };
  match.stats[from.team].passes += 1;
  match.audio?.kick(0.4);
  return true;
}

// Pick the teammate best aligned with the carrier's facing direction.
export function bestPassTarget(match, from) {
  const mates = match.squads[from.team].filter((p) => p !== from && p.role !== 'GK');
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const dx = m.x - from.x;
    const dy = m.y - from.y;
    const d = Math.hypot(dx, dy) || 1;
    const align = (dx * from.facing.x + dy * from.facing.y) / d; // -1..1
    const score = align * 2 - d / 500;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

// Release a charged shot at the opponent's goal.
export function shootBall(match, player, power) {
  const goal = opponentGoal(match, player.team);
  // Aim at the far post side of the goal, so shots read as placed, not central.
  const aimY = goal.y + (player.y < goal.y ? -38 : 38);
  const speed = SHOT_MIN_SPEED + (SHOT_MAX_SPEED - SHOT_MIN_SPEED) * power;
  kickBall(match.ball, goal.x, aimY, speed, power * 110);
  match.ball.lastTouch = player.team;
  match.ball.passer = player;
  player.hasBall = false;
  match.stats[player.team].shots += 1;
  match.audio?.kick(0.5 + power * 0.5);
  pushCommentary(match, EVENT_LINES.shot(TEAMS[player.team]));
  logEvent(match, 'shot', `${player.team} power=${power.toFixed(2)}`);
  if (power > 0.5) match.crowd = Math.min(1, match.crowd + 0.2);
}

// ---- set pieces ------------------------------------------------------------

function startKickoff(match, kickoffTeamId) {
  const fw = placeForKickoff(match.squads, kickoffTeamId);
  resetBall(match.ball);
  match.ball.carrier = fw;
  if (fw) fw.hasBall = true;
  match.ball.lastTouch = kickoffTeamId;
  match.phase = 'setpiece';
  match.phaseTimer = SET_PIECE_PAUSE;
  match.charge = null;
  match.pendingPass = null;
  autoSwitch(match.squads, match.ball);
  logEvent(match, 'kickoff', kickoffTeamId);
}

function startGoalKick(match, defendingTeamId) {
  const gk = match.squads[defendingTeamId].find((p) => p.role === 'GK');
  const dir = match.squads[defendingTeamId][0].attackDir;
  const gx = dir === 1 ? PITCH.x + 70 : PITCH.x + PITCH.w - 70;
  gk.x = gx;
  gk.y = goalLineY();
  resetBall(match.ball);
  match.ball.x = gx;
  match.ball.y = goalLineY();
  match.ball.carrier = gk;
  gk.hasBall = true;
  match.ball.lastTouch = defendingTeamId;
  match.phase = 'setpiece';
  match.phaseTimer = SET_PIECE_PAUSE;
  pushCommentary(match, `Tendangan gawang untuk ${TEAMS[defendingTeamId].name}…`);
  logEvent(match, 'goalkick', defendingTeamId);
}

function startCorner(match, attackingTeamId, side) {
  const fw = match.squads[attackingTeamId]
    .filter((p) => p.role === 'FW')
    .sort((a, b) => dist(a.x, a.y, side < 0 ? PITCH.x : PITCH.x + PITCH.w, a.y) - dist(b.x, b.y, side < 0 ? PITCH.x : PITCH.x + PITCH.w, b.y))[0];
  const cx = side < 0 ? PITCH.x + 12 : PITCH.x + PITCH.w - 12;
  const cy = match.ball.y < goalLineY() ? PITCH.y + 12 : PITCH.y + PITCH.h - 12;
  fw.x = cx;
  fw.y = cy;
  resetBall(match.ball);
  match.ball.x = cx;
  match.ball.y = cy;
  match.ball.carrier = fw;
  fw.hasBall = true;
  match.ball.lastTouch = attackingTeamId;
  match.stats[attackingTeamId].corners += 1;
  match.phase = 'setpiece';
  match.phaseTimer = SET_PIECE_PAUSE;
  pushCommentary(match, EVENT_LINES.corner(TEAMS[attackingTeamId]));
  logEvent(match, 'corner', attackingTeamId);
}

function startThrowIn(match, throwingTeamId) {
  const taker = nearestPlayer(
    match.squads[throwingTeamId].filter((p) => p.role !== 'GK'),
    match.ball.x,
    match.ball.y,
  );
  const tx = clamp(match.ball.x, PITCH.x + 16, PITCH.x + PITCH.w - 16);
  const ty = match.ball.y < PITCH.y ? PITCH.y + 10 : PITCH.y + PITCH.h - 10;
  taker.x = tx;
  taker.y = ty;
  resetBall(match.ball);
  match.ball.x = tx;
  match.ball.y = ty;
  match.ball.carrier = taker;
  taker.hasBall = true;
  match.ball.lastTouch = throwingTeamId;
  match.phase = 'setpiece';
  match.phaseTimer = SET_PIECE_PAUSE;
  logEvent(match, 'throwin', throwingTeamId);
}

// ---- goals, outs, clock ----------------------------------------------------

function onGoal(match, scoringTeamId) {
  match.score[scoringTeamId] += 1;
  match.lastScorer = scoringTeamId;
  match.phase = 'goal';
  match.phaseTimer = GOAL_CELEBRATION;
  match.crowd = 1;
  match.banner = {
    text: 'GOOOL!',
    sub: `${TEAMS[scoringTeamId].name} mencetak gol!`,
    team: scoringTeamId,
    timer: GOAL_CELEBRATION,
  };
  match.charge = null;
  match.pendingPass = null;
  match.audio?.cheer(true);
  match.audio?.goalJingle();
  pushCommentary(match, EVENT_LINES.goal(TEAMS[scoringTeamId]));
  logEvent(match, 'goal', `${scoringTeamId} ${match.score.senja}-${match.score.pelita}`);
}

function checkBallOut(match) {
  const b = match.ball;
  if (b.carrier) return;
  const cy = goalLineY();
  // Goal lines first: a ball crossing inside the mouth is a goal.
  if (b.x < PITCH.x) {
    if (Math.abs(b.y - cy) < GOAL_HALF) {
      onGoal(match, attackingTeam(match, -1));
    } else {
      const atk = attackingTeam(match, -1);
      if (b.lastTouch === atk) startGoalKick(match, defendingTeam(match, -1));
      else startCorner(match, atk, -1);
    }
    return;
  }
  if (b.x > PITCH.x + PITCH.w) {
    if (Math.abs(b.y - cy) < GOAL_HALF) {
      onGoal(match, attackingTeam(match, 1));
    } else {
      const atk = attackingTeam(match, 1);
      if (b.lastTouch === atk) startGoalKick(match, defendingTeam(match, 1));
      else startCorner(match, atk, 1);
    }
    return;
  }
  // Sidelines: throw-in for the team that did not touch it last.
  if (b.y < PITCH.y || b.y > PITCH.y + PITCH.h) {
    const throwing = b.lastTouch === 'senja' ? 'pelita' : 'senja';
    startThrowIn(match, throwing);
  }
}

function checkClock(match) {
  if (match.half === 1 && match.elapsed >= HALF_SECONDS) {
    match.screen = 'halftime';
    match.halftimeTimer = 4;
    match.audio?.whistle(true);
    pushCommentary(match, EVENT_LINES.halftime);
    logEvent(match, 'halftime', `${match.score.senja}-${match.score.pelita}`);
  } else if (match.half === 2 && match.elapsed >= MATCH_SECONDS) {
    match.elapsed = MATCH_SECONDS;
    match.screen = 'fulltime';
    match.audio?.whistle(true);
    pushCommentary(match, EVENT_LINES.fulltime);
    logEvent(match, 'fulltime', `${match.score.senja}-${match.score.pelita}`);
  }
}

function startSecondHalf(match) {
  match.half = 2;
  for (const p of allPlayers(match.squads)) p.attackDir *= -1;
  match.screen = 'play';
  startKickoff(match, 'pelita');
  pushCommentary(match, 'Babak kedua dimulai — tim bertukar sisi!');
}

// ---- autopilot (AI plays the ball carrier; ?auto=1) ------------------------

function aiCarrierAct(match, player, dt) {
  const goal = opponentGoal(match, player.team);
  const goalDist = dist(player.x, player.y, goal.x, goal.y);
  const nearestOpp = nearestPlayer(
    match.squads[player.team === 'senja' ? 'pelita' : 'senja'].filter((p) => p.role !== 'GK'),
    player.x,
    player.y,
  );
  const pressured = nearestOpp && dist(nearestOpp.x, nearestOpp.y, player.x, player.y) < 30;

  // Shoot when close to goal; charge first, then release.
  if (goalDist < 400) {
    if (!match.charge || match.charge.player !== player) {
      match.charge = { player, power: 0 };
    }
    match.charge.power = Math.min(1, match.charge.power + dt / SHOT_CHARGE_TIME);
    if (match.charge.power >= 0.5) {
      const power = match.charge.power;
      match.charge = null;
      shootBall(match, player, power);
    }
    return { x: 0, y: 0, sprint: false };
  }
  // Pass when pressed, or sometimes to an open teammate further up the pitch.
  if (pressured || (goalDist > 380 && match.rng.next() < dt * 0.5)) {
    const target = bestPassTarget(match, player);
    if (target) passBall(match, player, target);
    return { x: 0, y: 0, sprint: false };
  }
  // Otherwise dribble toward the goal.
  const dx = goal.x - player.x;
  const dy = (goal.y - player.y) * 0.4;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len, sprint: goalDist > 380 };
}

// ---- main update -----------------------------------------------------------

export function startMatch(match) {
  match.screen = 'play';
  match.phase = 'setpiece';
  match.phaseTimer = SET_PIECE_PAUSE;
  match.audio?.whistle();
  pushCommentary(match, EVENT_LINES.kickoff);
  logEvent(match, 'start', '');
  autoSwitch(match.squads, match.ball);
}

export function resetMatch(match) {
  const fresh = createMatch({ seed: match.seed, auto: match.auto, speed: match.speed });
  fresh.rng = match.rng;
  fresh.audio = match.audio;
  Object.keys(match).forEach((k) => delete match[k]);
  Object.assign(match, fresh);
  startMatch(match);
}

export function updateMatch(match, input, dt) {
  // Title screen: click or Enter starts.
  if (match.screen === 'title') {
    if (input.wasPressed('confirm') || input.takeClick()) {
      match.audio?.unlock();
      startMatch(match);
    }
    return;
  }
  // Full-time screen: R or click restarts.
  if (match.screen === 'fulltime') {
    if (input.wasPressed('restart') || input.takeClick()) resetMatch(match);
    return;
  }
  // Halftime overlay: 4 seconds, or confirm to skip ahead.
  if (match.screen === 'halftime') {
    match.halftimeTimer -= dt;
    if (match.halftimeTimer <= 0 || input.wasPressed('confirm')) startSecondHalf(match);
    return;
  }
  // Pause toggle.
  if (input.wasPressed('pause')) {
    match.screen = match.screen === 'paused' ? 'play' : 'paused';
    return;
  }
  if (match.screen === 'paused') return;
  if (input.wasPressed('mute')) match.audio?.toggleMute();

  const b = match.ball;

  // Phase timers: goal celebration, then the conceding team kicks off.
  if (match.phase === 'goal') {
    match.phaseTimer -= dt;
    if (match.banner) match.banner.timer -= dt;
    if (match.phaseTimer <= 0) {
      match.banner = null;
      const conceding = match.lastScorer === 'senja' ? 'pelita' : 'senja';
      startKickoff(match, conceding);
    }
  } else if (match.phase === 'setpiece') {
    match.phaseTimer -= dt;
    if (match.phaseTimer <= 0) match.phase = 'play';
  }

  // The clock runs while the ball is in play (not during celebrations).
  if (match.phase === 'play' || match.phase === 'setpiece') {
    match.elapsed += dt;
    checkClock(match);
    if (match.screen !== 'play') return;
  }

  // Possession clock.
  if (b.carrier) match.possession[b.carrier.team] += dt;

  // --- the controlled player (human or autopilot) ---
  const ctrl = controlledPlayer(match.squads);
  if (ctrl) {
    const sprinting = input.isHeld('sprint');
    let mx = 0;
    let my = 0;
    let sprint = sprinting;
    if (match.auto) {
      if (ctrl.hasBall) {
        const act = aiCarrierAct(match, ctrl, dt);
        mx = act.x;
        my = act.y;
        sprint = act.sprint;
      } else {
        // Chase the loose ball, or hold shape when the other team has it.
        const target = b.carrier
          ? { x: b.x, y: b.y }
          : { x: b.x, y: b.y };
        const dx = target.x - ctrl.x;
        const dy = target.y - ctrl.y;
        const len = Math.hypot(dx, dy) || 1;
        if (len > 24) {
          mx = dx / len;
          my = dy / len;
        }
        sprint = len > 200;
      }
    } else {
      mx = input.move.x;
      my = input.move.y;
    }
    const speed = playerSpeed(ctrl, sprint);
    const moving = mx !== 0 || my !== 0;
    if (moving) {
      ctrl.x = clamp(ctrl.x + mx * speed * dt, PITCH.x + 8, PITCH.x + PITCH.w - 8);
      ctrl.y = clamp(ctrl.y + my * speed * dt, PITCH.y + 8, PITCH.y + PITCH.h - 8);
      ctrl.facing = { x: mx, y: my };
      const len = Math.hypot(mx, my);
      ctrl.vx = (mx / len) * speed;
      ctrl.vy = (my / len) * speed;
    } else {
      ctrl.vx = 0;
      ctrl.vy = 0;
    }
    updateStamina(ctrl, sprint && moving, moving, dt);

    // Human actions: pass (X or click a teammate), shoot (hold C, release).
    if (!match.auto && ctrl.hasBall) {
      if (input.wasPressed('pass')) {
        const click = input.takeClick();
        let target = null;
        if (click) {
          const mates = match.squads.senja.filter((p) => p !== ctrl && p.role !== 'GK');
          target = nearestPlayer(mates, click.x, click.y);
          if (target && dist(target.x, target.y, click.x, click.y) > 70) target = null;
        }
        passBall(match, ctrl, target ?? bestPassTarget(match, ctrl));
      }
      if (input.wasPressed('shoot')) {
        match.charge = { player: ctrl, power: 0 };
      }
      if (match.charge && match.charge.player === ctrl) {
        if (input.isHeld('shoot')) {
          match.charge.power = Math.min(1, match.charge.power + dt / SHOT_CHARGE_TIME);
        } else {
          const power = Math.max(0.15, match.charge.power);
          match.charge = null;
          shootBall(match, ctrl, power);
        }
      }
    }
    // Manual switch.
    if (input.wasPressed('switch')) autoSwitch(match.squads, match.ball);
  }

  // --- AI for everyone else ---
  for (const p of allPlayers(match.squads)) {
    if (p.controlled) continue;
    // An AI ball carrier dribbles, passes or shoots by its own decision —
    // it does not hold its formation spot while it has the ball.
    if (p.hasBall && (p.team === 'pelita' || match.auto)) {
      const act = aiCarrierAct(match, p, dt);
      const speed = playerSpeed(p, act.sprint);
      const moving = (act.x !== 0 || act.y !== 0) && p.hasBall;
      if (moving) {
        p.x = clamp(p.x + act.x * speed * dt, PITCH.x + 8, PITCH.x + PITCH.w - 8);
        p.y = clamp(p.y + act.y * speed * dt, PITCH.y + 8, PITCH.y + PITCH.h - 8);
        const len = Math.hypot(act.x, act.y) || 1;
        p.facing = { x: act.x / len, y: act.y / len };
        p.vx = (act.x / len) * speed;
        p.vy = (act.y / len) * speed;
      } else {
        p.vx = 0;
        p.vy = 0;
      }
      updateStamina(p, act.sprint && moving, moving, dt);
      continue;
    }
    updateAIPlayer(p, match.squads, match.ball, match.rng, dt);
  }

  // Steals and keeper catches.
  if (b.carrier) {
    const carrier = b.carrier;
    for (const p of allPlayers(match.squads)) {
      if (p.team !== carrier.team && p.role !== 'GK') {
        if (trySteal(p, b, match.rng, dt)) {
          pushCommentary(match, `${p.name} merebut bola!`);
          logEvent(match, 'steal', `${p.team}:${p.name}`);
          autoSwitch(match.squads, b);
          break;
        }
      }
    }
  } else {
    for (const p of allPlayers(match.squads)) {
      if (p.role === 'GK' && tryKeeperCatch(p, b)) {
        pushCommentary(match, EVENT_LINES.save(TEAMS[p.team]));
        logEvent(match, 'save', p.team);
        autoSwitch(match.squads, b);
        break;
      }
    }
  }

  // Ball physics, then trapping of a travelling ball. Trapping and outs only
  // count while the ball is live: during a goal celebration the ball rests in
  // the net and must not score again or be trapped.
  updateBall(b, dt);
  if (match.phase === 'play') {
    if (!b.carrier && b.freeTimer > 0.15 && Math.hypot(b.vx, b.vy) < 420) {
      const trapper = nearestPlayer(allPlayers(match.squads), b.x, b.y);
      if (trapper && dist(trapper.x, trapper.y, b.x, b.y) < 20 && trapper !== b.passer) {
        b.carrier = trapper;
        trapper.hasBall = true;
        b.lastTouch = trapper.team;
        b.vx = 0;
        b.vy = 0;
        if (match.pendingPass) {
          if (match.pendingPass.receiver === trapper) {
            match.stats[trapper.team].passesOk += 1;
          } else if (match.pendingPass.receiver.team !== trapper.team) {
            logEvent(match, 'interception', trapper.team);
          }
          match.pendingPass = null;
        }
        autoSwitch(match.squads, b);
      }
    }

    // Goals and outs.
    checkBallOut(match);
  }

  // Crowd settles; ambient commentary rotates.
  match.crowd = Math.max(0.12, match.crowd - 0.05 * dt);
  match.ambientTimer += dt;
  if (match.ambientTimer > 5) {
    match.ambientTimer = 0;
    const line = match.rng.pick(AMBIENT_LINES);
    if (match.commentary[0]?.text !== line) pushCommentary(match, line);
  }
}

// Snapshot the match for the playtest / debug handle.
export function debugState(match) {
  const ctrl = controlledPlayer(match.squads);
  return {
    screen: match.screen,
    phase: match.phase,
    half: match.half,
    clock: matchClock(match),
    elapsed: Math.round(match.elapsed * 10) / 10,
    score: { ...match.score },
    stats: JSON.parse(JSON.stringify(match.stats)),
    possession: possessionPct(match),
    crowd: Math.round(match.crowd * 100) / 100,
    banner: match.banner ? match.banner.text : null,
    commentary: match.commentary[0]?.text ?? '',
    ball: { x: Math.round(match.ball.x), y: Math.round(match.ball.y), carrier: match.ball.carrier?.name ?? null, speed: Math.round(Math.hypot(match.ball.vx, match.ball.vy)) },
    controlled: ctrl ? { name: ctrl.name, num: ctrl.num, x: Math.round(ctrl.x), y: Math.round(ctrl.y), stamina: Math.round(ctrl.stamina) } : null,
    events: match.events.slice(-12),
    charge: match.charge ? Math.round(match.charge.power * 100) / 100 : null,
  };
}
