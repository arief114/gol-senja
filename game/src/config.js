// Gol Senja — configuration: pitch geometry, teams, formations, timing, tuning.
// Every number the rest of the game reads lives here, so a balance tweak is one edit.

// Canvas the game paints on (screenshots are 1280x720).
export const VIEW_W = 1280;
export const VIEW_H = 720;

// The pitch itself (crowd stands live in the margins around it).
export const PITCH = { x: 70, y: 76, w: 1140, h: 568 };
export const GOAL_HALF = 65; // goal mouth half-height, in px
export const GOAL_DEPTH = 18; // how far the net sticks out past the line

// Match timing: 180 real seconds play out as a 90:00 match.
export const MATCH_SECONDS = 180;
export const HALF_SECONDS = 90;
export const GOAL_CELEBRATION = 2.6; // seconds the GOOOL! banner holds
export const SET_PIECE_PAUSE = 0.9; // seconds a restart is staged before play resumes

// Movement and ball tuning.
export const STEP = 1 / 60; // fixed simulation step
export const JOG_SPEED = 150;
export const SPRINT_SPEED = 215;
export const GK_SPEED = 135;
export const SPRINT_DRAIN = 22; // stamina per second while sprinting
export const STAMINA_RECOVER = 11; // stamina per second while jogging
export const STAMINA_REST = 16; // stamina per second while standing still
export const LOW_STAMINA = 30; // below this: slower and weaker shots
export const LOW_SPEED_FACTOR = 0.72;
export const LOW_SHOT_FACTOR = 0.75;
export const BALL_FRICTION = 0.92; // per second, applied as exp decay
export const BALL_STOP = 12; // below this speed the ball is dead
export const PASS_SPEED = 540;
export const SHOT_MIN_SPEED = 380;
export const SHOT_MAX_SPEED = 840;
export const SHOT_CHARGE_TIME = 0.9; // seconds holding C to reach full power
export const TRAP_RADIUS = 20; // ball is trapped when a player gets this close
export const STEAL_RADIUS = 15; // defender this close to the carrier can steal
export const STEAL_CHANCE = 0.3; // per steal roll
export const STEAL_INTERVAL = 0.6; // seconds between steal rolls
export const GK_CATCH_RADIUS = 11;
export const GK_CATCH_MAX_SPEED = 480;

// Teams: original local clubs, no commercial names or kits.
export const TEAMS = {
  senja: {
    id: 'senja',
    name: 'Senja FC',
    short: 'SEN',
    color: '#f97316', // orange
    dark: '#c2410c',
    light: '#fdba74',
  },
  pelita: {
    id: 'pelita',
    name: 'Pelita FC',
    short: 'PEL',
    color: '#2563eb', // blue
    dark: '#1e40af',
    light: '#93c5fd',
  },
};

// Formations, as fractions of the pitch: x = 0 is your own goal, x = 1 the
// opponent's goal; y = 0 is the top touchline. 4-4-2 for Senja, 4-3-3 for Pelita.
export const FORMATIONS = {
  senja: [
    { num: 1, name: 'Bima', role: 'GK', x: 0.04, y: 0.5 },
    { num: 2, name: 'Rizky', role: 'DF', x: 0.2, y: 0.12 },
    { num: 3, name: 'Andi', role: 'DF', x: 0.2, y: 0.37 },
    { num: 4, name: 'Fajar', role: 'DF', x: 0.2, y: 0.63 },
    { num: 5, name: 'Dedi', role: 'DF', x: 0.2, y: 0.88 },
    { num: 6, name: 'Agus', role: 'MF', x: 0.42, y: 0.12 },
    { num: 7, name: 'Rian', role: 'MF', x: 0.42, y: 0.37 },
    { num: 8, name: 'Budi', role: 'MF', x: 0.42, y: 0.63 },
    { num: 9, name: 'Joko', role: 'MF', x: 0.42, y: 0.88 },
    { num: 10, name: 'Seno', role: 'FW', x: 0.66, y: 0.32 },
    { num: 11, name: 'Arif', role: 'FW', x: 0.66, y: 0.68 },
  ],
  pelita: [
    { num: 1, name: 'Guntur', role: 'GK', x: 0.04, y: 0.5 },
    { num: 2, name: 'Eko', role: 'DF', x: 0.2, y: 0.12 },
    { num: 3, name: 'Hadi', role: 'DF', x: 0.2, y: 0.37 },
    { num: 4, name: 'Iwan', role: 'DF', x: 0.2, y: 0.63 },
    { num: 5, name: 'Yoga', role: 'DF', x: 0.2, y: 0.88 },
    { num: 6, name: 'Dani', role: 'MF', x: 0.4, y: 0.28 },
    { num: 7, name: 'Tono', role: 'MF', x: 0.4, y: 0.5 },
    { num: 8, name: 'Wawan', role: 'MF', x: 0.4, y: 0.72 },
    { num: 9, name: 'Bayu', role: 'FW', x: 0.64, y: 0.22 },
    { num: 10, name: 'Gilang', role: 'FW', x: 0.64, y: 0.5 },
    { num: 11, name: 'Rudi', role: 'FW', x: 0.64, y: 0.78 },
  ],
};

// Commentary lines: ambient ones rotate, event ones are pushed on top.
export const AMBIENT_LINES = [
  'Senja FC membangun serangan dari belakang…',
  'Pelita FC menekan tinggi, Senja FC sabar mengalirkan bola…',
  'Sorak penonton menggema di bawah langit senja…',
  'Lini tengah jadi rebutan, kedua tim saling menekan…',
  'Umpan-umpan pendek mengalir di lapangan desa ini…',
  'Pelita FC mencoba menusuk lewat sayap…',
  'Senja FC menjaga bentuk 4-4-2 dengan disiplin…',
];

export const EVENT_LINES = {
  goal: (team) => `GOOOL! ${team.name} mencetak gol! Penonton berdiri semua!`,
  shot: (team) => `Tembakan keras dari ${team.name}!`,
  save: (team) => `Penyelamatan gemilang kiper ${team.name}!`,
  corner: (team) => `Tendangan sudut untuk ${team.name}…`,
  halftime: 'Peluit babak pertama! Kedua tim menuju ruang ganti.',
  fulltime: 'Peluit panjang! Pertandingan selesai!',
  kickoff: 'Bola kembali bergulir dari tengah lapangan.',
};

export function pitchCenterY() {
  return PITCH.y + PITCH.h / 2;
}

export function formatClock(elapsedSeconds) {
  const minutes = Math.floor(elapsedSeconds / 2);
  const seconds = Math.floor((elapsedSeconds % 2) * 30);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}
