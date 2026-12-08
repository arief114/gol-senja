// Gol Senja — the ball: position, velocity, height (a rising shot), the fading
// trail that makes a pass read at speed, and the shadow that stays on the grass.

import { BALL_FRICTION, BALL_STOP, PITCH } from './config.js';

export function createBall() {
  return {
    x: PITCH.x + PITCH.w / 2,
    y: PITCH.y + PITCH.h / 2,
    vx: 0,
    vy: 0,
    height: 0, // px above the grass; a charged shot rises
    vz: 0,
    trail: [], // {x, y} snapshots, newest last
    lastTouch: 'senja', // team id that touched it last (decides set pieces)
    carrier: null, // player dribbling it, or null while it travels
    freeTimer: 0, // seconds since it left a foot
  };
}

export function resetBall(ball) {
  ball.x = PITCH.x + PITCH.w / 2;
  ball.y = PITCH.y + PITCH.h / 2;
  ball.vx = 0;
  ball.vy = 0;
  ball.height = 0;
  ball.vz = 0;
  ball.trail.length = 0;
  ball.carrier = null;
  ball.freeTimer = 0;
}

// Kick the ball toward (tx, ty) at `speed`, optionally rising.
export function kickBall(ball, tx, ty, speed, rise = 0) {
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const len = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / len) * speed;
  ball.vy = (dy / len) * speed;
  ball.vz = rise;
  ball.carrier = null;
  ball.freeTimer = 0;
}

export function updateBall(ball, dt) {
  if (ball.carrier) {
    // Dribbling: the ball rides just ahead of its carrier's feet.
    const c = ball.carrier;
    const fx = c.facing.x;
    const fy = c.facing.y;
    ball.x = c.x + fx * 13;
    ball.y = c.y + fy * 13;
    ball.vx = 0;
    ball.vy = 0;
    ball.height = 0;
    ball.vz = 0;
    ball.freeTimer = 0;
  } else {
    const decay = Math.exp(-BALL_FRICTION * dt);
    ball.vx *= decay;
    ball.vy *= decay;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.freeTimer += dt;
    // Height: a shot rises, then gravity brings it back to the grass.
    if (ball.height > 0 || ball.vz !== 0) {
      ball.height += ball.vz * dt;
      ball.vz -= 340 * dt;
      if (ball.height <= 0) {
        ball.height = 0;
        ball.vz = 0;
      }
    }
    if (Math.hypot(ball.vx, ball.vy) < BALL_STOP) {
      ball.vx = 0;
      ball.vy = 0;
    }
  }
  // Trail: keep the last few positions while the ball is moving.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 60 || ball.carrier) {
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 14) ball.trail.shift();
  } else if (ball.trail.length > 0) {
    ball.trail.shift();
  }
}

export function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy);
}
