// Keyboard and mouse input. The stick is the arrow keys / WASD and the
// mouse: hold the left button and move the mouse to fly like a stick.
// Keys: W/S throttle, Shift/Ctrl throttle fast, F flaps, B brake, G gear
// (cosmetic), C camera, M mute, P pause, R restart, 1/2/3 pick a mission,
// Space/Enter confirm, Esc pause.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_CAMERA = 8;
export const ACTION_MUTE = 16;
export const ACTION_FLAPS = 32;
export const ACTION_MISSION_1 = 64;
export const ACTION_MISSION_2 = 128;
export const ACTION_MISSION_3 = 256;

const KEY_ACTIONS = {
  Space: ACTION_CONFIRM,
  Enter: ACTION_CONFIRM,
  KeyP: ACTION_PAUSE,
  Escape: ACTION_PAUSE,
  KeyR: ACTION_RESTART,
  KeyC: ACTION_CAMERA,
  KeyM: ACTION_MUTE,
  KeyF: ACTION_FLAPS,
  Digit1: ACTION_MISSION_1,
  Digit2: ACTION_MISSION_2,
  Digit3: ACTION_MISSION_3,
  Numpad1: ACTION_MISSION_1,
  Numpad2: ACTION_MISSION_2,
  Numpad3: ACTION_MISSION_3,
};

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  let mouseDown = false;
  let mouseX = 0;
  let mouseY = 0;
  let mouseActive = false;
  let clicked = false;
  let clickX = 0;
  let clickY = 0;

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    pressed.add(event.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
  }
  function onKeyUp(event) {
    keys.delete(event.code);
  }
  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouseX = (event.clientX - rect.left) / rect.width - 0.5;
    mouseY = (event.clientY - rect.top) / rect.height - 0.5;
    mouseActive = true;
  }
  function onMouseDown(event) {
    mouseDown = true;
    mouseActive = true;
    clicked = true;
    const rect = canvas.getBoundingClientRect();
    clickX = (event.clientX - rect.left) / rect.width;
    clickY = (event.clientY - rect.top) / rect.height;
    onMouseMove(event);
  }
  function onMouseUp() {
    mouseDown = false;
  }
  function onBlur() {
    keys.clear();
    mouseDown = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  /** Pitch/roll stick in [-1, 1] from keys, or the mouse when held. */
  function stick() {
    // Up / W climbs, Down / S descends, Left / A rolls left, Right / D rolls right.
    let pitch = 0;
    let roll = 0;
    if (keys.has('ArrowUp') || keys.has('KeyI') || keys.has('KeyW')) pitch += 1;
    if (keys.has('ArrowDown') || keys.has('KeyK') || keys.has('KeyS')) pitch -= 1;
    if (keys.has('ArrowLeft') || keys.has('KeyJ') || keys.has('KeyA')) roll -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyL') || keys.has('KeyD')) roll += 1;
    if (mouseDown && mouseActive) {
      // Mouse steers like a stick: right rolls right, up climbs.
      roll = Math.max(-1, Math.min(1, mouseX * 3.2));
      pitch = Math.max(-1, Math.min(1, -mouseY * 3.2));
    }
    return { pitch, roll };
  }

  /** Throttle change per second from the keys. */
  function throttleDelta() {
    let d = 0;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight')) d += 0.9;
    if (keys.has('ControlLeft') || keys.has('ControlRight')) d -= 0.9;
    if (keys.has('KeyE')) d += 0.45;
    if (keys.has('KeyQ')) d -= 0.45;
    return d;
  }

  function takeActions() {
    let actions = 0;
    for (const code of pressed) {
      if (KEY_ACTIONS[code]) actions |= KEY_ACTIONS[code];
    }
    pressed.clear();
    if (clicked) {
      actions |= ACTION_CONFIRM;
      clicked = false;
    }
    return actions;
  }

  function takeClick() {
    if (!clicked) return null;
    clicked = false;
    return { x: clickX, y: clickY };
  }

  function keyDown(code) {
    return keys.has(code);
  }

  return {
    stick,
    throttleDelta,
    takeActions,
    takeClick,
    keyDown,
    brake: () => keys.has('KeyB'),
    flaps: () => keys.has('KeyF'),
  };
}
