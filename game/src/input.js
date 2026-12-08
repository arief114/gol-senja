// Gol Senja — input: keyboard + mouse, read once per frame. Actions are edge
// triggered (pressed this frame) or held (charge, sprint), and clicks are
// translated to pitch coordinates for teammate passes.

export const ACTION_PASS = 'pass';
export const ACTION_SHOOT = 'shoot';
export const ACTION_SPRINT = 'sprint';
export const ACTION_SWITCH = 'switch';
export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_RESTART = 'restart';
export const ACTION_MUTE = 'mute';

const KEYMAP = {
  KeyX: ACTION_PASS,
  KeyC: ACTION_SHOOT,
  ShiftLeft: ACTION_SPRINT,
  ShiftRight: ACTION_SPRINT,
  Tab: ACTION_SWITCH,
  KeyQ: ACTION_SWITCH,
  Enter: ACTION_CONFIRM,
  Space: ACTION_CONFIRM,
  KeyP: ACTION_PAUSE,
  Escape: ACTION_PAUSE,
  KeyR: ACTION_RESTART,
  KeyM: ACTION_MUTE,
};

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  const move = { x: 0, y: 0 };
  let click = null; // {x, y} in canvas pixels, consumed by the game
  let clickDirty = false;

  function key(e) {
    return KEYMAP[e.code] ?? null;
  }

  window.addEventListener('keydown', (e) => {
    const a = key(e);
    if (!a) return;
    if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
    if (!e.repeat) pressed.add(a);
    held.add(a);
  });
  window.addEventListener('keyup', (e) => {
    const a = key(e);
    if (a) held.delete(a);
  });
  window.addEventListener('blur', () => {
    held.clear();
    pressed.clear();
  });
  canvas.addEventListener('mousedown', (e) => {
    const r = canvas.getBoundingClientRect();
    click = { x: e.clientX - r.left, y: e.clientY - r.top };
    clickDirty = true;
  });

  function updateMove() {
    const left = keysDown('KeyA', 'ArrowLeft');
    const right = keysDown('KeyD', 'ArrowRight');
    const up = keysDown('KeyW', 'ArrowUp');
    const down = keysDown('KeyS', 'ArrowDown');
    move.x = (right ? 1 : 0) - (left ? 1 : 0);
    move.y = (down ? 1 : 0) - (up ? 1 : 0);
    const len = Math.hypot(move.x, move.y);
    if (len > 1) {
      move.x /= len;
      move.y /= len;
    }
  }

  const keyState = {};
  window.addEventListener('keydown', (e) => { keyState[e.code] = true; });
  window.addEventListener('keyup', (e) => { keyState[e.code] = false; });
  function keysDown(...codes) {
    return codes.some((c) => keyState[c]);
  }

  return {
    // Call once per frame before the game reads anything.
    beginFrame() {
      updateMove();
    },
    move,
    isHeld(action) {
      return held.has(action);
    },
    wasPressed(action) {
      return pressed.has(action);
    },
    // The click this frame, if any (pitch coordinates are the game's job).
    takeClick() {
      if (!clickDirty) return null;
      clickDirty = false;
      return click;
    },
    // Call at the end of the frame: edge triggers clear.
    endFrame() {
      pressed.clear();
      click = null;
    },
    // Test/debug: pretend a key was pressed (used by the playtest harness).
    inject(action) {
      pressed.add(action);
      held.add(action);
    },
    release(action) {
      held.delete(action);
    },
  };
}
