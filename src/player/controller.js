import * as THREE from 'three';
import { terrainHeight, surfaceType, clamp, LANDMARKS } from '../world/terrain.js';
import { waveHeightAt } from '../scene/ocean.js';

// First-person contemplative exploration controller:
// - Native AZERTY (ZQSD) & QWERTY (WASD) via KeyboardEvent.code + Arrow keys
// - Pointer-lock mouse look + drag-to-look fallback (works smoothly on laptops/trackpads)
// - Ground walking, hill climbing, house veranda/floor & doorway collision
// - Seamless ocean entry, buoyant swimming & deep underwater diving (Space up / C down)
// - Contextual interactions [E]: push the garden swing, rest in the room chair by the window

const EYE_HEIGHT = 1.68;
const WALK_SPEED = 5.4;
const RUN_SPEED = 9.8;
const SWIM_SPEED = 6.2;
const GRAVITY = 20.0;
const JUMP_VEL = 6.8;

export function createPlayerController({ canvas, camera, house, foliage, onStep, onInteract, onRipple, onPrompt }) {
  let enabled = false;
  let pointerLocked = false;
  let dragging = false;
  let lastPointer = { x: 0, y: 0 };

  const pos = new THREE.Vector3(...LANDMARKS[0].pos);
  const vel = new THREE.Vector3();
  let yaw = LANDMARKS[0].yaw;
  let pitch = LANDMARKS[0].pitch;
  let grounded = true;
  let swimming = false;
  let sitting = false;
  let bobPhase = 0;
  let stepAccum = 0;
  let currentPrompt = null;

  const keys = new Set();
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  // ---- Input listeners
  function onKeyDown(e) {
    if (!enabled) return;
    if (e.target && e.target.closest && e.target.closest('textarea, input')) return;
    const code = e.code;
    keys.add(code);
    if (code === 'Space' && !e.repeat) {
      e.preventDefault();
      if (sitting) {
        sitting = false;
      } else if (grounded && !swimming) {
        vel.y = JUMP_VEL;
        grounded = false;
      }
    }
    if (code === 'KeyE' && !e.repeat) {
      tryInteract();
    }
    if (code === 'KeyR' && !e.repeat) {
      castForwardRipple();
    }
  }
  function onKeyUp(e) {
    keys.delete(e.code);
  }
  function onBlur() {
    keys.clear();
    dragging = false;
  }

  function onPointerLockChange() {
    pointerLocked = document.pointerLockElement === canvas;
    document.body.classList.toggle('pointer-locked', pointerLocked);
  }

  function onMouseMove(e) {
    if (!enabled) return;
    if (pointerLocked) {
      yaw -= e.movementX * 0.0022;
      pitch = clamp(pitch - e.movementY * 0.0022, -1.42, 1.42);
    } else if (dragging) {
      const dx = e.clientX - lastPointer.x;
      const dy = e.clientY - lastPointer.y;
      lastPointer.x = e.clientX;
      lastPointer.y = e.clientY;
      yaw -= dx * 0.0042;
      pitch = clamp(pitch - dy * 0.0042, -1.42, 1.42);
    }
  }

  let downTime = 0;
  let downPos = { x: 0, y: 0 };
  function onPointerDown(e) {
    if (!enabled) return;
    if (e.button !== 0) return;
    downTime = performance.now();
    downPos = { x: e.clientX, y: e.clientY };
    if (!pointerLocked) {
      dragging = true;
      lastPointer.x = e.clientX;
      lastPointer.y = e.clientY;
    }
  }
  function onPointerUp(e) {
    if (!enabled) return;
    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    const shortClick = performance.now() - downTime < 260 && moved < 7;
    dragging = false;
    if (shortClick) {
      // Short click either engages pointer lock for free 360 look OR casts a harp ripple if already locked
      if (!pointerLocked && !document.body.classList.contains('panel-open')) {
        canvas.requestPointerLock?.();
      } else if (pointerLocked) {
        castForwardRipple();
      }
    }
  }

  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', onKeyUp);
  addEventListener('blur', onBlur);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  addEventListener('pointerup', onPointerUp);

  // ---- Interactions
  function nearestInteraction() {
    if (sitting) return { type: 'stand', label: 'Move or press E · Stand up' };
    if (pos.distanceTo(foliage.swingPos) < 4.5) {
      return { type: 'swing', label: 'Press E · Push the swing' };
    }
    if (pos.distanceTo(house.chairWorld) < 3.0) {
      return { type: 'chair', label: 'Press E · Rest by the window' };
    }
    if (foliage.benchPos && pos.distanceTo(foliage.benchPos) < 3.2) {
      return { type: 'bench', label: 'Press E · Sit overlooking the sea' };
    }
    return null;
  }

  function tryInteract() {
    const it = nearestInteraction();
    if (!it) return;
    if (it.type === 'stand') {
      sitting = false;
      onInteract && onInteract('stand');
    } else if (it.type === 'swing') {
      foliage.pushSwing(0.95);
      onInteract && onInteract('swing');
    } else if (it.type === 'chair') {
      sitting = true;
      vel.set(0, 0, 0);
      pos.copy(house.chairWorld).add(new THREE.Vector3(0, 0.25, 0));
      const toWin = house.windowLookWorld.clone().sub(pos).normalize();
      yaw = Math.atan2(-toWin.x, -toWin.z);
      pitch = Math.asin(clamp(toWin.y, -0.8, 0.8));
      onInteract && onInteract('chair');
    } else if (it.type === 'bench') {
      sitting = true;
      vel.set(0, 0, 0);
      pos.copy(foliage.benchPos).add(new THREE.Vector3(0, 0.22, 0));
      yaw = 0.22;
      pitch = -0.06;
      onInteract && onInteract('bench');
    }
  }

  function castForwardRipple() {
    if (!onRipple) return;
    camera.getWorldDirection(fwd);
    if (pos.y > 0.2 && fwd.y < -0.02) {
      const t = -pos.y / fwd.y;
      if (t > 1 && t < 800) {
        onRipple(pos.x + fwd.x * t, pos.z + fwd.z * t);
        return;
      }
    }
    onRipple(pos.x + fwd.x * 28, pos.z + fwd.z * 28);
  }

  function groundAt(x, z) {
    const tH = terrainHeight(x, z);
    const fH = house.getFloorHeight(x, z);
    if (fH !== null) return { y: Math.max(tH, fH), isWood: fH >= tH - 0.1 };
    const pH = foliage.getPierFloorHeight ? foliage.getPierFloorHeight(x, z) : null;
    if (pH !== null) return { y: Math.max(tH, pH), isWood: pH >= tH - 0.05 };
    return { y: tH, isWood: false };
  }

  function setEnabled(on, fromCamera = null) {
    if (enabled === on) return;
    enabled = on;
    sitting = false;
    keys.clear();
    dragging = false;
    if (!on) {
      if (document.pointerLockElement === canvas) document.exitPointerLock?.();
      if (currentPrompt) {
        currentPrompt = null;
        onPrompt && onPrompt(null);
      }
      return;
    }
    if (fromCamera) {
      pos.copy(fromCamera.position);
      euler.setFromQuaternion(fromCamera.quaternion, 'YXZ');
      yaw = euler.y;
      pitch = clamp(euler.x, -1.35, 1.35);
      // If switching from a very high aerial cinema shot, place the player gently on the nearest coastal spot
      const g = groundAt(pos.x, pos.z);
      if (pos.y > Math.max(g.y, 0) + 18) {
        pos.set(...LANDMARKS[0].pos);
        yaw = LANDMARKS[0].yaw;
        pitch = LANDMARKS[0].pitch;
      } else if (pos.y > 0.3 && pos.y < g.y + EYE_HEIGHT) {
        pos.y = g.y + EYE_HEIGHT;
      }
      vel.set(0, 0, 0);
    }
  }

  function teleportTo(lm) {
    sitting = false;
    vel.set(0, 0, 0);
    pos.set(...lm.pos);
    yaw = lm.yaw ?? 0;
    pitch = lm.pitch ?? 0;
    swimming = pos.y < 0.4;
    grounded = !swimming;
  }

  function update(dt) {
    if (!enabled) return;

    const wantFwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const wantSide = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const wantRun = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const wantUp = keys.has('Space');
    const wantDown = keys.has('KeyC') || keys.has('ControlLeft') || keys.has('ControlRight');

    // Stand up automatically if player tries to walk while resting in the chair
    if (sitting && (wantFwd !== 0 || wantSide !== 0)) sitting = false;

    if (!sitting) {
      const g = groundAt(pos.x, pos.z);
      const waterY = waveHeightAt(pos.x, pos.z);
      const feetY = pos.y - EYE_HEIGHT;
      const inDeepWater = g.y < waterY - 1.15 && feetY < waterY - 0.85;
      swimming = inDeepWater || pos.y < waterY + 0.15;

      // Forward & right vectors
      if (swimming) {
        // Full 3D swimming along gaze direction (look down + forward to dive!)
        fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).normalize();
      } else {
        fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
      }
      right.set(Math.cos(yaw), 0, -Math.sin(yaw)).normalize();

      moveDir.set(0, 0, 0);
      if (wantFwd !== 0) moveDir.addScaledVector(fwd, wantFwd);
      if (wantSide !== 0) moveDir.addScaledVector(right, wantSide);
      if (swimming) {
        if (wantUp) moveDir.y += 0.85;
        if (wantDown) moveDir.y -= 0.85;
      }
      if (moveDir.lengthSq() > 0.0001) moveDir.normalize();

      const maxSpeed = swimming ? (wantRun ? SWIM_SPEED * 1.45 : SWIM_SPEED) : (wantRun ? RUN_SPEED : WALK_SPEED);
      const accel = swimming ? 4.5 : (grounded ? 11.0 : 3.2);
      const targetVx = moveDir.x * maxSpeed;
      const targetVz = moveDir.z * maxSpeed;
      vel.x += (targetVx - vel.x) * Math.min(1, dt * accel);
      vel.z += (targetVz - vel.z) * Math.min(1, dt * accel);

      if (swimming) {
        const targetVy = moveDir.y * maxSpeed + (moveDir.y === 0 && pos.y > -1.8 ? (waterY + 0.45 - pos.y) * 0.65 : 0);
        vel.y += (targetVy - vel.y) * Math.min(1, dt * 4.0);
        grounded = false;
      } else {
        vel.y -= GRAVITY * dt;
      }

      pos.addScaledVector(vel, dt);

      // Gentle island & ocean sanctuary bounds
      pos.x = clamp(pos.x, -320, 210);
      pos.z = clamp(pos.z, -460, 240);
      pos.y = clamp(pos.y, -70, 95);

      // House wall collisions (leaves open doorway passable!)
      house.resolveCollision(pos, 0.42);

      // Floor / terrain snapping
      const gAfter = groundAt(pos.x, pos.z);
      const minEyeY = gAfter.y + (swimming ? 0.65 : EYE_HEIGHT);
      if (pos.y <= minEyeY) {
        pos.y = minEyeY;
        if (vel.y < 0) vel.y = 0;
        if (!swimming) grounded = true;
      } else if (!swimming && pos.y - minEyeY < 0.38 && vel.y <= 0.1) {
        // Smoothly hug downhill slopes without micro-bouncing
        pos.y = minEyeY;
        vel.y = 0;
        grounded = true;
      }

      // Contemplative walking head-bob & subtle surface footsteps
      const horizSpeed = Math.hypot(vel.x, vel.z);
      if (grounded && !swimming && horizSpeed > 0.35) {
        const freq = wantRun ? 9.5 : 6.4;
        bobPhase += dt * freq;
        stepAccum += dt * horizSpeed;
        const stride = wantRun ? 2.55 : 2.05;
        if (stepAccum >= stride) {
          stepAccum = 0;
          const surf = gAfter.isWood ? 'wood' : surfaceType(pos.x, pos.z, gAfter.y);
          onStep && onStep(surf, wantRun ? 0.85 : 0.55);
        }
      } else {
        bobPhase += dt * 1.1;
      }
    }

    // Apply camera pose
    const bobY = !sitting && grounded && !swimming ? Math.sin(bobPhase) * 0.048 * clamp(Math.hypot(vel.x, vel.z) / WALK_SPEED, 0, 1) : Math.sin(bobPhase * 0.9) * 0.025;
    camera.position.set(pos.x, pos.y + bobY, pos.z);
    euler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
    if (Math.abs(camera.fov - 56) > 0.05) {
      camera.fov += (56 - camera.fov) * Math.min(1, dt * 4);
      camera.updateProjectionMatrix();
    }

    // Contextual interaction prompt
    const it = nearestInteraction();
    const label = it ? it.label : null;
    if (label !== currentPrompt) {
      currentPrompt = label;
      onPrompt && onPrompt(label);
    }
  }

  return {
    get enabled() { return enabled; },
    get pointerLocked() { return pointerLocked; },
    get position() { return pos; },
    get swimming() { return swimming; },
    setEnabled,
    teleportTo,
    update,
  };
}
