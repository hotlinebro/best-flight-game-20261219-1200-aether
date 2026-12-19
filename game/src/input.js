// Keyboard, mouse and touch all fly the same aeroplane: arrows or WASD bank
// and pitch, Shift/Ctrl (or R/F, or the wheel) work the throttle, the mouse
// steers toward where it points, Space or a click drops the mail crate.

export function makeInput(canvas) {
  const keys = new Set();
  const input = {
    keys, mouseSteer: false, mouseX: 0, mouseY: 0, wheelThrottle: 0,
    dropPressed: false, anyPressed: false,
    controls() {
      let pitch = 0, roll = 0, throttleDelta = this.wheelThrottle;
      this.wheelThrottle = 0;
      if (keys.has('ArrowUp') || keys.has('KeyW')) pitch += 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) pitch -= 1;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
      if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyR')) throttleDelta += 0.55;
      if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyF')) throttleDelta -= 0.55;
      if (this.mouseSteer && pitch === 0 && roll === 0) {
        roll = clamp(this.mouseX * 1.5, -1, 1);
        pitch = clamp(-this.mouseY * 1.35, -1, 1);
      }
      return { pitch, roll, throttleDelta, brake: keys.has('KeyB') };
    },
  };
  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) {
      input.anyPressed = true;
      if (e.code === 'Space') input.dropPressed = true;
      input.lastKey = e.code;
    }
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouseX = ((e.clientX - r.left) / r.width - 0.5) * 2;
    input.mouseY = ((e.clientY - r.top) / r.height - 0.5) * 2;
    if (e.pointerType === 'mouse') input.mouseSteer = true;
  });
  canvas.addEventListener('pointerdown', (e) => {
    input.anyPressed = true;
    input.clicked = true;
    if (e.pointerType === 'touch') {
      const r = canvas.getBoundingClientRect();
      input.mouseX = ((e.clientX - r.left) / r.width - 0.5) * 2;
      input.mouseY = ((e.clientY - r.top) / r.height - 0.5) * 2;
      input.mouseSteer = true;
    }
  });
  addEventListener('wheel', (e) => { input.wheelThrottle += e.deltaY < 0 ? 0.12 : -0.12; }, { passive: true });
  return input;
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
