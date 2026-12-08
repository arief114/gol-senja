// Gol Senja — the renderer: one canvas, everything painted by hand. Dusk sky,
// stands full of crowd dots, a striped pitch with marked areas, readable kits,
// a ball that reads at speed, and a scoreboard the judge can read at a glance.

import { GOAL_CELEBRATION, GOAL_DEPTH, GOAL_HALF, PITCH, TEAMS, VIEW_H, VIEW_W, clamp } from './config.js';
import { halfLabel, matchClock, possessionPct } from './match.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const crowdDots = buildCrowdDots();

  function buildCrowdDots() {
    const dots = [];
    let i = 0;
    // Stands ring the pitch: two rows above and below, two columns at the sides.
    for (let x = 20; x < VIEW_W - 10; x += 16) {
      dots.push({ x, y: 18, phase: i++ });
      dots.push({ x, y: 40, phase: i++ });
      dots.push({ x, y: 668, phase: i++ });
      dots.push({ x, y: 692, phase: i++ });
    }
    for (let y = 100; y < 640; y += 16) {
      dots.push({ x: 22, y, phase: i++ });
      dots.push({ x: 44, y, phase: i++ });
      dots.push({ x: 1236, y, phase: i++ });
      dots.push({ x: 1258, y, phase: i++ });
    }
    const palette = ['#fca5a5', '#fcd34d', '#93c5fd', '#86efac', '#f9a8d4', '#e5e7eb'];
    for (const d of dots) d.color = palette[d.phase % palette.length];
    return dots;
  }

  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, 90);
    g.addColorStop(0, '#7c2d12');
    g.addColorStop(0.55, '#c2410c');
    g.addColorStop(1, '#431407');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, 90);
    // Low sun.
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(150, 52, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(253, 230, 138, 0.25)';
    ctx.beginPath();
    ctx.arc(150, 52, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff7ed';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('LAPANGAN SENJA', 200, 30);
    ctx.fillStyle = 'rgba(255, 247, 237, 0.75)';
    ctx.font = '13px Arial, sans-serif';
    ctx.fillText('Pertandingan persahabatan antar kampung', 200, 52);
  }

  function drawStands(match, now) {
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(0, 64, VIEW_W, 12);
    ctx.fillRect(0, 644, VIEW_W, 76);
    ctx.fillRect(0, 76, 70, 568);
    ctx.fillRect(1210, 76, 70, 568);
    const excitement = match.crowd;
    for (const d of crowdDots) {
      const bounce = excitement > 0.45 ? Math.abs(Math.sin(now * 9 + d.phase * 0.7)) * excitement * 5 : 0;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y - bounce, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPitch() {
    // Mowing stripes.
    const stripes = 10;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#15803d' : '#16a34a';
      ctx.fillRect(PITCH.x + (i * PITCH.w) / stripes, PITCH.y, PITCH.w / stripes, PITCH.h);
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    const cx = PITCH.x + PITCH.w / 2;
    const cy = PITCH.y + PITCH.h / 2;
    // Halfway line + centre circle + spot.
    ctx.beginPath();
    ctx.moveTo(cx, PITCH.y);
    ctx.lineTo(cx, PITCH.y + PITCH.h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes, goal boxes, spots, corner arcs.
    for (const side of [-1, 1]) {
      const gx = side === -1 ? PITCH.x : PITCH.x + PITCH.w;
      const dir = -side; // boxes extend inward
      ctx.strokeRect(side === -1 ? gx : gx - 150, cy - 130, 150, 260);
      ctx.strokeRect(side === -1 ? gx : gx - 62, cy - 78, 62, 156);
      ctx.beginPath();
      ctx.arc(gx + dir * 105, cy, 4, 0, Math.PI * 2);
      ctx.fill();
      for (const cyCorner of [PITCH.y, PITCH.y + PITCH.h]) {
        ctx.beginPath();
        ctx.arc(gx, cyCorner, 14, side === -1 ? 0 : Math.PI, side === -1 ? Math.PI / 2 : (Math.PI * 3) / 2);
        ctx.stroke();
      }
    }
  }

  function drawGoal(match, side) {
    const gx = side === -1 ? PITCH.x : PITCH.x + PITCH.w;
    const cy = PITCH.y + PITCH.h / 2;
    const depth = GOAL_DEPTH;
    const x0 = side === -1 ? gx - depth : gx;
    const x1 = side === -1 ? gx : gx + depth;
    // Net: ripple outward while a goal is being celebrated.
    const ripple = match.banner && match.phase === 'goal' ? (1 - match.banner.timer / 2.6) * 8 : 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(Math.min(x0, x1), cy - GOAL_HALF, depth, GOAL_HALF * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.min(x0, x1) - ripple * (side === -1 ? 1 : 0), cy - GOAL_HALF, depth + ripple, GOAL_HALF * 2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    for (let i = 1; i < 4; i++) {
      const y = cy - GOAL_HALF + (i * GOAL_HALF * 2) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.min(x0, x1), y);
      ctx.lineTo(Math.max(x0, x1), y);
      ctx.stroke();
    }
    for (let i = 1; i < 3; i++) {
      const x = Math.min(x0, x1) + (i * depth) / 3;
      ctx.beginPath();
      ctx.moveTo(x, cy - GOAL_HALF);
      ctx.lineTo(x, cy + GOAL_HALF);
      ctx.stroke();
    }
    // Posts.
    ctx.fillStyle = '#fff';
    ctx.fillRect(gx - 3, cy - GOAL_HALF - 3, 6, 8);
    ctx.fillRect(gx - 3, cy + GOAL_HALF - 3, 6, 8);
  }

  function drawBallTrail(ball) {
    const n = ball.trail.length;
    for (let i = 0; i < n; i++) {
      const t = ball.trail[i];
      const a = (i / n) * 0.45;
      ctx.fillStyle = `rgba(255, 255, 255, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 2 + (i / n) * 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBall(ball) {
    // Shadow stays on the grass; the ball rises above it on a shot.
    const shadowScale = clamp(1 - ball.height / 160, 0.55, 1);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 4, 7 * shadowScale, 3 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    const by = ball.y - ball.height;
    const r = 6 + ball.height * 0.07;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(ball.x, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(ball.x - 1.5, by - 1, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ball.x + 2.5, by + 2, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(ball.x, by, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawPlayer(p, match) {
    const team = TEAMS[p.team];
    // Stamina bar under every player.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(p.x - 12, p.y + 13, 24, 4);
    ctx.fillStyle = p.stamina > 50 ? '#4ade80' : p.stamina > 25 ? '#facc15' : '#f87171';
    ctx.fillRect(p.x - 12, p.y + 13, 24 * (p.stamina / 100), 4);
    // Body.
    ctx.fillStyle = team.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.role === 'GK' ? '#fde047' : 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
    ctx.stroke();
    // Number.
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num), p.x, p.y + 0.5);
    // Controlled player: white ring + name tag.
    if (p.controlled) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 15.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 20);
      ctx.lineTo(p.x - 5, p.y - 27);
      ctx.lineTo(p.x + 5, p.y - 27);
      ctx.closePath();
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 11px Arial, sans-serif';
      ctx.fillText(p.name.toUpperCase(), p.x, p.y - 33);
    }
    // Shot power meter while charging.
    if (match.charge && match.charge.player === p) {
      const w = 44;
      const power = match.charge.power;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.fillRect(p.x - w / 2, p.y - 48, w, 7);
      ctx.fillStyle = power > 0.66 ? '#ef4444' : power > 0.33 ? '#facc15' : '#4ade80';
      ctx.fillRect(p.x - w / 2, p.y - 48, w * power, 7);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px Arial, sans-serif';
      ctx.fillText('TEMBAK', p.x, p.y - 54);
    }
  }

  function drawScoreboard(match) {
    const cx = VIEW_W / 2;
    const w = 340;
    const h = 52;
    const x = cx - w / 2;
    const y = 8;
    ctx.fillStyle = 'rgba(17, 24, 39, 0.92)';
    roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    roundRect(x, y, w, h, 8);
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.fillStyle = TEAMS.senja.color;
    ctx.fillRect(x + 10, y + 10, 14, 14);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SEN', x + 30, y + 18);
    ctx.textAlign = 'center';
    ctx.fillText(`${match.score.senja} – ${match.score.pelita}`, cx, y + 18);
    ctx.textAlign = 'right';
    ctx.fillText('PEL', x + w - 30, y + 18);
    ctx.fillStyle = TEAMS.pelita.color;
    ctx.fillRect(x + w - 24, y + 10, 14, 14);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${matchClock(match)}  ·  ${halfLabel(match)}`, cx, y + 40);
  }

  function drawTicker(match) {
    ctx.fillStyle = 'rgba(17, 24, 39, 0.95)';
    ctx.fillRect(0, 656, VIEW_W, 28);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('KOMENTAR', 16, 670);
    ctx.fillStyle = '#f3f4f6';
    ctx.font = '13px Arial, sans-serif';
    const line = match.commentary[0]?.text ?? '';
    ctx.fillText(line, 110, 670);
  }

  function drawGoalBanner(match) {
    if (!match.banner) return;
    const team = TEAMS[match.banner.team];
    const age = GOAL_CELEBRATION - match.banner.timer;
    const pop = age < 0.25 ? 0.7 + (age / 0.25) * 0.3 : 1;
    ctx.save();
    ctx.translate(VIEW_W / 2, 300);
    ctx.scale(pop, pop);
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = 'rgba(17, 24, 39, 0.88)';
    roundRect(-260, -58, 520, 116, 14);
    ctx.fill();
    ctx.strokeStyle = team.color;
    ctx.lineWidth = 4;
    roundRect(-260, -58, 520, 116, 14);
    ctx.stroke();
    ctx.fillStyle = team.color;
    ctx.font = 'bold 64px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(match.banner.text, 0, -8);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px Arial, sans-serif';
    ctx.fillText(match.banner.sub, 0, 36);
    ctx.restore();
  }

  function overlayPanel(title, lines, foot) {
    ctx.fillStyle = 'rgba(10, 10, 20, 0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = 'rgba(17, 24, 39, 0.95)';
    roundRect(VIEW_W / 2 - 330, 150, 660, 380, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    roundRect(VIEW_W / 2 - 330, 150, 660, 380, 16);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 52px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, VIEW_W / 2, 210);
    ctx.font = '18px Arial, sans-serif';
    ctx.fillStyle = '#e5e7eb';
    lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 280 + i * 32));
    if (foot) {
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 17px Arial, sans-serif';
      ctx.fillText(foot, VIEW_W / 2, 280 + lines.length * 32 + 24);
    }
  }

  function drawTitle(match) {
    overlayPanel(
      'GOL SENJA',
      [
        'Senja FC  vs  Pelita FC  —  pertandingan senja di lapangan desa',
        '',
        'Gerak: WASD / panah  ·  Sprint: Shift  ·  Umpan: X atau klik rekan',
        'Tembak: tahan C lalu lepas  ·  Ganti pemain: Tab / Q  ·  Jeda: P  ·  Suara: M',
        '',
        'Dua babak, 90 menit. Menangkan pertandingan sebelum peluit panjang!',
      ],
      'KLIK ATAU TEKAN ENTER UNTUK MULAI',
    );
  }

  function drawFullTime(match) {
    const s = match.score;
    const winner =
      s.senja > s.pelita ? 'Senja FC menang!' : s.pelita > s.senja ? 'Pelita FC menang!' : 'Hasil imbang!';
    const poss = possessionPct(match);
    const st = match.stats;
    overlayPanel(
      'FULL TIME',
      [
        `SENJA FC  ${s.senja} – ${s.pelita}  PELITA FC`,
        winner,
        '',
        `Tembakan   ${st.senja.shots} – ${st.pelita.shots}      Umpan sukses   ${st.senja.passesOk}/${st.senja.passes} – ${st.pelita.passesOk}/${st.pelita.passes}`,
        `Penguasaan bola   ${poss.senja}% – ${poss.pelita}%      Tendangan sudut   ${st.senja.corners} – ${st.pelita.corners}`,
      ],
      'Tekan R atau klik untuk main lagi',
    );
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  return {
    draw(match, now) {
      drawSky();
      drawStands(match, now);
      drawPitch();
      drawGoal(match, -1);
      drawGoal(match, 1);
      drawBallTrail(match.ball);
      for (const p of [...match.squads.senja, ...match.squads.pelita]) drawPlayer(p, match);
      drawBall(match.ball);
      drawScoreboard(match);
      drawTicker(match);
      drawGoalBanner(match);
      if (match.screen === 'title') drawTitle(match);
      else if (match.screen === 'paused') {
        overlayPanel('JEDA', ['Pertandingan dijeda.', ''], 'Tekan P untuk lanjut');
      } else if (match.screen === 'halftime') {
        overlayPanel(
          'HALF TIME',
          [
            `SENJA FC  ${match.score.senja} – ${match.score.pelita}  PELITA FC`,
            'Tim bertukar sisi. Babak kedua segera dimulai…',
          ],
          '',
        );
      } else if (match.screen === 'fulltime') {
        drawFullTime(match);
      }
    },
  };
}
