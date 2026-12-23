// One input snapshot for desktop, pen and simultaneous touch pointers. Keep
// stick and look ownership separate so lifting either thumb won't move the other.
export function bindExploreInput(canvas, { active, still = () => false, look, jump, ripple, interact, reset }) {
  const stick = document.getElementById('walk-stick');
  const held = new Set();
  const touches = new Map();
  const axis = { x: 0, y: 0 };
  let drag = null, thumb = null;
  const locked = () => document.pointerLockElement === canvas;
  const clearStick = () => {
    thumb = null;
    axis.x = axis.y = 0;
    stick.firstElementChild.style.transform = '';
  };
  function clear() {
    held.clear();
    touches.clear();
    drag = null;
    clearStick();
  }

  addEventListener('keydown', e => {
    if (!active() || e.metaKey || e.altKey || (e.ctrlKey && !e.code.startsWith('Control'))) return;
    if (e.target.closest?.('textarea,input,select,[contenteditable],[role="slider"]')) return;
    if (e.code === 'Space' && e.target.closest?.('button,a')) return;
    if (['Space', 'Home', 'PageUp', 'PageDown'].includes(e.code) || e.code.startsWith('Arrow')) e.preventDefault();
    held.add(e.code);
    if (e.repeat) return;
    if (e.code === 'Space') jump();
    if (e.code === 'KeyE') interact();
    if (e.code === 'KeyR') ripple();
    if (e.code === 'Home') reset();
  });
  addEventListener('keyup', e => held.delete(e.code));
  addEventListener('blur', clear);
  document.addEventListener('visibilitychange', clear);
  document.addEventListener('pointerlockchange', () => {
    if (locked() && !active()) document.exitPointerLock?.();
    document.body.classList.toggle('pointer-locked', locked());
    clear();
  });
  addEventListener('mousemove', e => {
    if (active() && locked()) look(e.movementX * 0.0022, e.movementY * 0.0022);
  });

  canvas.addEventListener('pointerdown', e => {
    if (!active() || e.button !== 0 || drag) return;
    if (locked()) return ripple();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, travel: 0, time: performance.now() };
  });
  canvas.addEventListener('pointermove', e => {
    if (!active() || drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.travel += Math.hypot(dx, dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
    const gain = e.pointerType === 'touch' ? 0.006 : 0.004;
    look(dx * gain, dy * gain);
  });
  canvas.addEventListener('pointerup', e => {
    if (drag?.id !== e.pointerId) return;
    const tap = drag.travel < 7 && performance.now() - drag.time < 300;
    drag = null;
    if (!active() || !tap || still()) return;
    if (e.pointerType !== 'mouse' || !canvas.requestPointerLock) return ripple();
    // Embedded pages and a recent Escape may deny lock. Drag still works.
    try { canvas.requestPointerLock()?.catch(() => {}); } catch { /* drag fallback */ }
  });
  const endDrag = e => { if (drag?.id === e.pointerId) drag = null; };
  canvas.addEventListener('lostpointercapture', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  function steer(e) {
    if (e.pointerId !== thumb?.id) return;
    const dx = e.clientX - thumb.x, dy = e.clientY - thumb.y;
    const length = Math.hypot(dx, dy) || 1;
    const radius = Math.min(length, thumb.radius);
    const power = Math.max(0, (radius - 4) / (thumb.radius - 4));
    axis.x = dx / length * power;
    axis.y = -dy / length * power;
    stick.firstElementChild.style.transform = 'translate(' + dx / length * radius + 'px,' + dy / length * radius + 'px)';
  }
  stick.addEventListener('pointerdown', e => {
    if (!active() || thumb) return;
    e.preventDefault();
    const rect = stick.getBoundingClientRect();
    thumb = { id: e.pointerId, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, radius: rect.width * 0.35 };
    stick.setPointerCapture(e.pointerId);
    steer(e);
  });
  stick.addEventListener('pointermove', steer);

  document.querySelectorAll('[data-swim]').forEach(button => {
    button.addEventListener('pointerdown', e => {
      if (!active()) return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, button.dataset.swim);
      if (button.dataset.swim === 'up') jump();
    });
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    document.addEventListener(event, e => {
      if (thumb?.id === e.pointerId) clearStick();
      touches.delete(e.pointerId);
    });
  }
  document.getElementById('interact-prompt').addEventListener('click', () => {
    if (!active()) return;
    interact();
    canvas.focus({ preventScroll: true });
  });

  function read(dt) {
    const down = (a, b) => Number(held.has(a) || held.has(b));
    let up = held.has('Space'), dive = held.has('KeyC') || held.has('ControlLeft') || held.has('ControlRight');
    for (const action of touches.values()) {
      if (action === 'up') up = true;
      if (action === 'down') dive = true;
    }
    look((down('KeyL') - down('KeyJ')) * dt * 1.95, (down('PageDown') - down('PageUp')) * dt * 1.35);
    return {
      forward: down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown') + axis.y,
      side: down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + axis.x,
      run: down('ShiftLeft', 'ShiftRight') || Math.hypot(axis.x, axis.y) > 0.94,
      vertical: Number(up) - Number(dive),
    };
  }
  return { read, clear, locked };
}
