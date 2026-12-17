import * as THREE from 'three';
import { terrainHeight, surfaceType, clamp, LANDMARKS } from '../world/terrain.js';
import { waveHeightAt } from '../scene/ocean.js';
import { bindExploreInput } from './input.js';

const EYE = 1.68, RADIUS = 0.32, SWIM_CLEARANCE = 0.64;
const WALK = 5.4, RUN = 9.8, SWIM = 6.2;
const BOUNDS = { west: -320, east: 210, north: -460, south: 240 };
const damping = (speed, dt) => 1 - Math.exp(-dt * speed);

export function createPlayerController({ canvas, camera, house, foliage, onStep, onInteract, onRipple, onPrompt, onReset }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pos = new THREE.Vector3(...LANDMARKS[0].pos);
  const standing = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const previous = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  let enabled = false, paused = false, visited = false;
  let grounded = true, swimming = false, floating = false, sitting = false;
  let yaw = LANDMARKS[0].yaw, pitch = LANDMARKS[0].pitch;
  let steps = 0, gait = 0, prompt = null;

  const input = bindExploreInput(canvas, {
    active: () => enabled && !paused,
    look(dx, dy) {
      yaw -= dx;
      pitch = clamp(pitch - dy, -1.42, 1.42);
    },
    jump() {
      if (sitting) return stand();
      if (grounded && !swimming) {
        vel.y = 6.8;
        grounded = false;
      }
    },
    interact, ripple,
    reset() {
      teleportTo(LANDMARKS[0]);
      onReset?.();
    },
  });

  function nearestInteraction() {
    if (sitting) return 'stand';
    if (swimming || !grounded) return null;
    if (pos.distanceTo(foliage.swingPos) < 4.5) return 'swing';
    if (house.isInside(pos) && pos.distanceTo(house.chairWorld) < 3.1) return 'chair';
    if (foliage.benchPos && pos.distanceTo(foliage.benchPos) < 3.2) return 'bench';
    return null;
  }
  function stand() {
    sitting = false;
    pos.copy(standing); // Don't stand inside the furniture collider.
    onInteract?.('stand');
  }
  function interact() {
    const kind = nearestInteraction();
    if (!kind) return;
    if (kind === 'stand') return stand();
    if (kind === 'swing') {
      foliage.pushSwing(0.95);
    } else {
      sitting = true;
      standing.copy(pos);
      vel.set(0, 0, 0);
      if (kind === 'chair') {
        pos.copy(house.chairWorld);
        pos.y += 0.25;
        direction.subVectors(house.windowLookWorld, pos).normalize();
        yaw = Math.atan2(-direction.x, -direction.z);
        pitch = Math.asin(clamp(direction.y, -0.8, 0.8));
      } else {
        pos.copy(foliage.benchPos);
        pos.y += 0.22;
        yaw = 0.22;
        pitch = -0.06;
      }
    }
    onInteract?.(kind);
  }
  function ripple() {
    camera.getWorldDirection(direction);
    const hit = (waveHeightAt(pos.x, pos.z) - pos.y) / direction.y;
    const dist = hit > 1 && hit < 800 ? hit : 28;
    onRipple?.(pos.x + direction.x * dist, pos.z + direction.z * dist);
  }

  // A swimmer can pass *under* the pier. Keep the underside a ceiling,
  // not a floor that teleports the swimmer onto the boards.
  function groundAt(x, z) {
    const land = terrainHeight(x, z);
    const floor = house.getFloorHeight(x, z);
    const deck = foliage.getPierFloorHeight?.(x, z);
    if (floor != null && floor >= land) return { y: floor, wood: true, ceiling: floor + 2.05 };
    if (deck != null && deck >= land) {
      const underside = deck - 0.55;
      if (swimming && pos.y <= underside && land + SWIM_CLEARANCE <= underside) {
        return { y: land, ceiling: underside };
      }
      return { y: deck, wood: true };
    }
    return { y: land };
  }

  function resolveSolids() {
    house.resolveCollision(pos, RADIUS);
    foliage.resolveCollision?.(pos, RADIUS);
  }
  function pause(on) {
    paused = on;
    input.clear();
    vel.x = vel.z = 0;
    if (on && input.locked()) document.exitPointerLock?.();
  }
  function setEnabled(on) {
    if (on === enabled) return;
    enabled = on;
    input.clear();
    if (on) {
      // Cinema can be hundreds of metres offshore or in the air. Resume
      // the last walk, never drop the player out of a tracking shot.
      if (!visited) teleportTo(LANDMARKS[0]);
    } else {
      vel.x = vel.z = 0;
      if (input.locked()) document.exitPointerLock?.();
      prompt = null;
      onPrompt?.(null);
    }
  }
  function teleportTo(lm) {
    visited = true;
    input.clear();
    vel.set(0, 0, 0);
    sitting = swimming = floating = false;
    steps = gait = 0;
    pos.set(...lm.pos);
    yaw = lm.yaw ?? 0;
    pitch = lm.pitch ?? 0;
    resolveSolids();
    const floor = groundAt(pos.x, pos.z).y;
    const surface = waveHeightAt(pos.x, pos.z);
    swimming = surface - floor > 1.2 && pos.y < surface + 0.8;
    grounded = !swimming;
    pos.y = swimming ? Math.max(pos.y, floor + SWIM_CLEARANCE) : floor + EYE;
    floating = swimming && pos.y >= surface - 0.1;
  }

  function advance(dt, { forward, side, run, vertical }) {
    const start = groundAt(pos.x, pos.z);
    const surface = waveHeightAt(pos.x, pos.z);
    const depth = surface - start.y;
    // Separate thresholds prevent the swash line toggling between modes.
    if (!swimming && depth > 1.22 && pos.y < surface + 0.7) {
      swimming = true;
      grounded = false;
      floating = true;
      vel.y = 0;
    } else if (swimming && depth < 1.03) {
      swimming = floating = false;
      grounded = true;
      pos.y = start.y + EYE;
      vel.y = 0;
    }

    // An intentional downward gaze can initiate a dive; a small tilt at
    // the horizon cannot. Explicit up/down inputs always override gaze.
    const dive = swimming && (vertical < 0 || (!vertical && Math.sin(pitch) * forward < -0.36));
    if (dive) floating = false;
    const followGaze = swimming && !floating && !vertical;
    const forwardScale = followGaze ? Math.cos(pitch) : 1;
    const sx = Math.sin(yaw), cz = Math.cos(yaw);
    direction.set(
      side * cz - forward * sx * forwardScale,
      swimming ? vertical || (followGaze ? Math.sin(pitch) * forward : 0) : 0,
      -side * sx - forward * cz * forwardScale
    ).clampLength(0, 1);
    const speed = swimming ? SWIM * (run ? 1.45 : 1) : run ? RUN : WALK;
    const k = damping(swimming ? 6 : grounded ? 15 : 4, dt);
    vel.x += (direction.x * speed - vel.x) * k;
    vel.z += (direction.z * speed - vel.z) * k;
    previous.copy(pos);
    pos.x = clamp(pos.x + vel.x * dt, BOUNDS.west, BOUNDS.east);
    pos.z = clamp(pos.z + vel.z * dt, BOUNDS.north, BOUNDS.south);
    resolveSolids();

    // Slide along a raised deck edge or cliff instead of stepping through
    // it. Evaluate the slope per metre, independent of the frame rate.
    const clearance = swimming ? SWIM_CLEARANCE : EYE;
    const blocked = () => {
      const { y, wood } = groundAt(pos.x, pos.z);
      const travel = Math.hypot(pos.x - previous.x, pos.z - previous.z);
      const rise = wood ? 0.38 : Math.max(0.001, travel * 1.65);
      return y > Math.max(start.y, pos.y - clearance) + rise;
    };
    if (blocked()) {
      const x = pos.x;
      pos.x = previous.x;
      if (blocked()) {
        pos.x = x;
        pos.z = previous.z;
        if (blocked()) pos.copy(previous);
      }
      resolveSolids();
    }

    const floor = groundAt(pos.x, pos.z);
    const minY = floor.y + clearance;
    if (swimming) {
      const water = waveHeightAt(pos.x, pos.z);
      if (!floating) {
        vel.y += (direction.y * speed - vel.y) * damping(8, dt);
        pos.y += vel.y * dt;
        if (!dive && (pos.y >= water - 0.08 || (pos.y > water - 0.75 && direction.y >= 0))) floating = true;
      }
      if (floating) {
        // Track the same waves as the rendered surface, keeping the lens
        // clear even in a storm. No accumulating velocity or repeated jumps.
        pos.y = Math.max(water + 0.45, pos.y + (water + 0.56 - pos.y) * damping(10, dt));
        vel.y = 0;
      }
      if (pos.y <= minY) vel.y = Math.max(0, vel.y);
      pos.y = Math.max(minY, pos.y);
    } else {
      vel.y -= 20 * dt;
      pos.y += vel.y * dt;
      grounded = pos.y <= minY || (grounded && pos.y - minY < 0.35);
      if (grounded) {
        pos.y = minY;
        vel.y = 0;
      }
    }
    if (floor.ceiling != null && pos.y > floor.ceiling) {
      pos.y = floor.ceiling;
      vel.y = Math.min(0, vel.y);
    }
    if (grounded) {
      const distance = Math.hypot(pos.x - previous.x, pos.z - previous.z);
      const stride = run ? 2.55 : 2.05;
      gait += distance * Math.PI / stride;
      steps += distance;
      if (steps >= stride) {
        steps -= stride;
        onStep?.(floor.wood ? 'wood' : surfaceType(pos.x, pos.z, floor.y), run ? 0.85 : 0.55);
      }
    }
  }

  function update(dt) {
    if (!enabled) return;
    if (!Number.isFinite(pos.x + pos.y + pos.z + yaw + pitch)) teleportTo(LANDMARKS[0]);
    const commands = input.read(dt);
    if (sitting && (commands.forward || commands.side)) stand();
    previous.copy(pos);
    if (!sitting && !paused) {
      // Bound displacement even when the renderer drops frames.
      const seconds = clamp(dt, 0, 0.1);
      const n = Math.max(1, Math.ceil(seconds * 90));
      for (let i = 0; i < n; i++) advance(seconds / n, commands);
    }
    const stride = Math.hypot(pos.x - previous.x, pos.z - previous.z);
    const walking = grounded && !sitting && stride > 0.0002;
    const bob = !reduced.matches && walking ? Math.sin(gait * 2) * 0.025 : 0;
    camera.position.set(pos.x, pos.y + bob, pos.z);
    euler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
    const fov = camera.aspect < 0.9 ? 73 : 62;
    if (Math.abs(camera.fov - fov) > 0.02) {
      camera.fov += (fov - camera.fov) * (reduced.matches ? 1 : damping(7, dt));
      camera.updateProjectionMatrix();
    }
    const action = nearestInteraction();
    if (prompt !== action) {
      prompt = action;
      onPrompt?.(action);
    }
  }
  return {
    get enabled() { return enabled; },
    get pointerLocked() { return input.locked(); },
    get position() { return pos; },
    get swimming() { return swimming; },
    get sitting() { return sitting; },
    get yaw() { return yaw; },
    get atEdge() {
      return pos.x <= BOUNDS.west + 1 || pos.x >= BOUNDS.east - 1 ||
        pos.z <= BOUNDS.north + 1 || pos.z >= BOUNDS.south - 1;
    },
    setEnabled, teleportTo, pause, update,
  };
}
