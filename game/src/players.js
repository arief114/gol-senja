// Gol Senja — the players: formations, stamina, switching, pressing AI and
// the runs teammates make into space. Senja FC is the player's team; Pelita FC
// is AI. In autopilot mode (?auto=1) Senja is AI too, so a full match can play
// itself for testing.

import {
  FORMATIONS, GK_CATCH_MAX_SPEED, GK_CATCH_RADIUS, GK_SPEED, JOG_SPEED,
  LOW_SPEED_FACTOR, LOW_STAMINA, PITCH, SPRINT_DRAIN, SPRINT_SPEED,
  STAMINA_RECOVER, STAMINA_REST, STEAL_CHANCE, STEAL_INTERVAL, STEAL_RADIUS,
  TEAMS, clamp, dist,
} from './config.js';

export function createPlayer(teamId, spec, attackDir) {
  return {
    team: teamId,
    num: spec.num,
    name: spec.name,
    role: spec.role,
    home: { x: spec.x, y: spec.y }, // formation fractions (x: own goal -> opp goal)
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facing: { x: attackDir, y: 0 },
    stamina: 100,
    speed: JOG_SPEED,
    controlled: false,
    aiTarget: null, // {x, y} the AI is running toward
    stealTimer: 0,
    hasBall: false,
    attackDir,
  };
}

export function createSquads() {
  return {
    senja: FORMATIONS.senja.map((s) => createPlayer('senja', s, 1)),
    pelita: FORMATIONS.pelita.map((s) => createPlayer('pelita', s, -1)),
  };
}

export function allPlayers(squads) {
  return [...squads.senja, ...squads.pelita];
}

// Place both teams on their formation spots for a kickoff. `kickoffTeam`
// starts with the ball at the centre spot.
export function placeForKickoff(squads, kickoffTeamId) {
  for (const p of allPlayers(squads)) {
    const hx = p.home.x;
    const hy = p.home.y;
    // x fraction runs from the team's own goal; flip by attack direction.
    const fx = p.attackDir === 1 ? hx : 1 - hx;
    p.x = PITCH.x + fx * PITCH.w;
    p.y = PITCH.y + hy * PITCH.h;
    p.vx = 0;
    p.vy = 0;
    p.facing = { x: p.attackDir, y: 0 };
    p.aiTarget = null;
    p.stealTimer = 0;
    p.hasBall = false;
    p.controlled = false;
  }
  // The kickoff team's two forwards stand either side of the centre spot.
  const fw = squads[kickoffTeamId].filter((p) => p.role === 'FW');
  const cx = PITCH.x + PITCH.w / 2;
  const cy = PITCH.y + PITCH.h / 2;
  if (fw[0]) {
    fw[0].x = cx - 26;
    fw[0].y = cy;
  }
  if (fw[1]) {
    fw[1].x = cx + 26;
    fw[1].y = cy;
  }
  return fw[0] ?? null;
}

export function nearestPlayer(players, x, y, exclude = null) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    if (p === exclude) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// The teammate nearest the ball becomes the controlled one (after a pass, a
// tackle, or a switch). Goalkeepers never take control.
export function autoSwitch(squads, ball) {
  const mine = squads.senja.filter((p) => p.role !== 'GK');
  const next = nearestPlayer(mine, ball.x, ball.y);
  for (const p of mine) p.controlled = false;
  if (next) next.controlled = true;
  return next;
}

export function controlledPlayer(squads) {
  return squads.senja.find((p) => p.controlled) ?? null;
}

// How fast this player moves right now: sprinting drains stamina, tired legs
// are slower.
export function playerSpeed(p, sprinting) {
  let base = p.role === 'GK' ? GK_SPEED : JOG_SPEED;
  if (sprinting && p.stamina > 1) base = SPRINT_SPEED;
  if (p.stamina < LOW_STAMINA) base *= LOW_SPEED_FACTOR;
  return base;
}

export function updateStamina(p, sprinting, moving, dt) {
  if (sprinting && moving && p.stamina > 0) {
    p.stamina = Math.max(0, p.stamina - SPRINT_DRAIN * dt);
  } else if (moving) {
    p.stamina = Math.min(100, p.stamina + STAMINA_RECOVER * dt);
  } else {
    p.stamina = Math.min(100, p.stamina + STAMINA_REST * dt);
  }
}

function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) {
    p.vx = 0;
    p.vy = 0;
    return false;
  }
  const s = Math.min(speed, d / dt);
  p.vx = (dx / d) * s;
  p.vy = (dy / d) * s;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.facing = { x: dx / d, y: dy / d };
  return true;
}

function homeSpot(p) {
  const fx = p.attackDir === 1 ? p.home.x : 1 - p.home.x;
  return { x: PITCH.x + fx * PITCH.w, y: PITCH.y + p.home.y * PITCH.h };
}

// Where a player wants to be: home spot shifted toward the ball by role.
// Attackers push up when their team has it; defenders hold shape.
function desiredSpot(p, ball, myTeamHasBall, oppTeamHasBall) {
  const home = homeSpot(p);
  const shift = p.role === 'FW' ? 0.34 : p.role === 'MF' ? 0.22 : p.role === 'DF' ? 0.12 : 0.05;
  const pull = myTeamHasBall ? shift : oppTeamHasBall ? shift * 0.55 : shift * 0.3;
  const bx = clamp(ball.x, PITCH.x, PITCH.x + PITCH.w);
  const by = clamp(ball.y, PITCH.y, PITCH.y + PITCH.h);
  return {
    x: home.x + (bx - home.x) * pull,
    y: home.y + (by - home.y) * pull,
  };
}

// One AI brain tick for a player who is not controlled: press, run, or hold
// shape. Returns whether the player moved.
export function updateAIPlayer(p, squads, ball, rng, dt) {
  const myTeam = squads[p.team];
  const myTeamHasBall = ball.carrier && ball.carrier.team === p.team;
  const oppHasBall = ball.carrier && ball.carrier.team !== p.team;
  const speed = playerSpeed(p, false);

  // Goalkeeper: stay on the line, shuffle toward the ball's height, come out
  // a little when the ball is close and slow.
  if (p.role === 'GK') {
    const home = homeSpot(p);
    const goalX = p.attackDir === 1 ? PITCH.x + 14 : PITCH.x + PITCH.w - 14;
    const ballNear = dist(ball.x, ball.y, goalX, home.y) < 260;
    const tx = ballNear && ball.freeTimer > 0.2 ? goalX + p.attackDir * -22 : goalX;
    const ty = clamp(ball.y, PITCH.y + 60, PITCH.y + PITCH.h - 60);
    const moved = moveToward(p, tx, ty, speed, dt);
    updateStamina(p, false, moved, dt);
    return;
  }

  // Loose ball: the nearest outfield player of each team chases it, so a pass
  // is met by its receiver instead of rolling past everyone.
  if (!ball.carrier) {
    const nearest = nearestPlayer(myTeam.filter((q) => q.role !== 'GK'), ball.x, ball.y);
    if (nearest === p) {
      const moved = moveToward(p, ball.x, ball.y, speed * 1.05, dt);
      updateStamina(p, false, moved, dt);
      return;
    }
  }

  // Pressing: the nearest outfield player closes down the ball carrier.
  if (oppHasBall) {
    const nearest = nearestPlayer(myTeam.filter((q) => q.role !== 'GK'), ball.x, ball.y);
    if (nearest === p) {
      const moved = moveToward(p, ball.x, ball.y, speed * 1.06, dt);
      updateStamina(p, false, moved, dt);
      return;
    }
    // Second-nearest cuts the passing lane: stand between ball and our goal.
    const second = [...myTeam].filter((q) => q.role !== 'GK' && q !== nearest)
      .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y))[0];
    if (second === p) {
      const goalX = p.attackDir === 1 ? PITCH.x : PITCH.x + PITCH.w;
      const tx = (ball.x + goalX) / 2;
      const ty = (ball.y + (PITCH.y + PITCH.h / 2)) / 2;
      const moved = moveToward(p, tx, ty, speed, dt);
      updateStamina(p, false, moved, dt);
      return;
    }
  }

  // With the ball: the carrier's teammates make runs into space ahead.
  if (myTeamHasBall && !p.hasBall) {
    const spot = desiredSpot(p, ball, true, false);
    // Forwards and mids drift ahead of the ball; defenders stay home.
    if (p.role === 'FW' || p.role === 'MF') {
      // Run into space ahead of the ball; the target is re-picked only when
      // the carrier changes, so the run holds a steady line.
      if (!p.aiTarget || p.aiTarget.carrier !== ball.carrier) {
        const tx = clamp(spot.x + p.attackDir * 70, PITCH.x + 20, PITCH.x + PITCH.w - 20);
        const ty = clamp(spot.y + rng.range(-50, 50), PITCH.y + 20, PITCH.y + PITCH.h - 20);
        p.aiTarget = { x: tx, y: ty, carrier: ball.carrier };
      }
      const moved = moveToward(p, p.aiTarget.x, p.aiTarget.y, speed * 0.95, dt);
      updateStamina(p, false, moved, dt);
      return;
    }
  }

  // Default: hold the shape, shifted toward the ball.
  const spot = desiredSpot(p, ball, myTeamHasBall, oppHasBall);
  const moved = moveToward(p, spot.x, spot.y, speed * 0.9, dt);
  updateStamina(p, false, moved, dt);
}

// A defender close to the carrier gets a steal roll every interval.
export function trySteal(defender, ball, rng, dt) {
  const carrier = ball.carrier;
  if (!carrier || carrier.team === defender.team) return false;
  if (dist(defender.x, defender.y, carrier.x, carrier.y) > STEAL_RADIUS) return false;
  defender.stealTimer += dt;
  if (defender.stealTimer < STEAL_INTERVAL) return false;
  defender.stealTimer = 0;
  if (rng.next() < STEAL_CHANCE) {
    ball.carrier = defender;
    defender.hasBall = true;
    carrier.hasBall = false;
    ball.lastTouch = defender.team;
    return true;
  }
  return false;
}

// The goalkeeper smothers a slow ball that reaches him.
export function tryKeeperCatch(gk, ball) {
  if (ball.carrier) return false;
  if (Math.hypot(ball.vx, ball.vy) > GK_CATCH_MAX_SPEED) return false;
  if (dist(gk.x, gk.y, ball.x, ball.y) > GK_CATCH_RADIUS) return false;
  ball.carrier = gk;
  gk.hasBall = true;
  ball.lastTouch = gk.team;
  ball.vx = 0;
  ball.vy = 0;
  return true;
}

export function teamColor(teamId) {
  return TEAMS[teamId].color;
}
