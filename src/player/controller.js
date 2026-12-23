import * as THREE from 'three';
import { terrainHeight, surfaceType, clamp, LANDMARKS } from '../world/terrain.js';
import { waveHeightAt } from '../scene/ocean.js';
import { bindExploreInput } from './input.js';

const EYE = 1.68, RADIUS = 0.32, SWIM_CLEARANCE = 0.64;
const WALK = 5.4, RUN = 9.8, SWIM = 6.2;
const BOUNDS = { west: -320, east: 210, north: -460, south: 240 };
const damping = (speed, dt) => 1 - Math.exp(-dt * speed);

export function createPlayerController({ canvas, camera, house, foliage, garden, home = () => LANDMARKS[0], onStep, onInteract, onRipple, onPrompt, onReset }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pos = new THREE.Vector3(...LANDMARKS[0].pos);
  const standing = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const previous = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  let enabled = false, paused = false, visited = false;
  let grounded = true, swimming = false, floating = false, sitting = false; // or the name of the seat
  let seat = null, seatTurn = 0;
  let yaw = LANDMARKS[0].yaw, pitch = LANDMARKS[0].pitch;
  let steps = 0, gait = 0, prompt = null;
  // The body above is exact; the eye below has weight. It absorbs steps and
  // landings, leans into a strafe and glides to rest. Presentation only.
  const eye = { yaw, pitch, lift: 0, dip: 0, dipSpeed: 0, roll: 0, bob: 0, fall: 0, landed: true, time: 0 };
  const settle = () => Object.assign(eye, { yaw, pitch, lift: 0, dip: 0, dipSpeed: 0, roll: 0, bob: 0, fall: 0, landed: true });

  const input = bindExploreInput(canvas, {
    active: () => enabled && !paused,
    still: () => !!seat?.still,
    look(dx, dy) {
      if (seat?.still) return;
      yaw -= dx;
      pitch = clamp(pitch - dy, -1.42, 1.42);
    },
    jump() {
      if (sitting === 'harp') return onInteract?.('glissando');
      if (sitting) return stand();
      if (grounded && !swimming) {
        vel.y = 6.8;
        grounded = false;
      }
    },
    interact, ripple,
    reset() {
      teleportTo(home());
      onReset?.();
    },
  });

  function nearestInteraction() {
    if (sitting) return 'stand';
    if (garden && (swimming || grounded)) {
      const near = garden.play.nearest(pos, yaw, swimming);
      if (near) return near.kind;
    }
    if (swimming || !grounded) return null;
    if (pos.distanceTo(foliage.swingPos) < 4.5) return 'swing';
    if (house.isInside(pos) && pos.distanceTo(house.chairWorld) < 3.1) return 'chair';
    if (foliage.benchPos && pos.distanceTo(foliage.benchPos) < 3.2) return 'bench';
    return null;
  }
  function stand() {
    sitting = false;
    // Don't stand inside the furniture collider.
    pos.copy(seat?.leave ? seat.leave(standing) : standing);
    seat = null;
    onInteract?.('stand');
  }
  function interact() {
    const kind = nearestInteraction();
    if (!kind) return;
    if (kind === 'stand') return stand();
    if (kind === 'swing') {
      foliage.pushSwing(0.95);
    } else if (kind !== 'chair' && kind !== 'bench') {
      const place = garden.play.nearest(pos, yaw, swimming);
      if (place?.seat) {
        sitting = kind;
        seat = place.seat;
        standing.copy(pos);
        vel.set(0, 0, 0);
        swimming = floating = false;
        grounded = true;
        ({ yaw, pitch } = seat.enter());
        seatTurn = seat.turn?.() ?? 0;
        seat.eye(pos);
        if (seat.still && input.locked()) document.exitPointerLock?.();
      }
    } else {
      sitting = kind;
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
    const boards = garden?.floorAt(x, z);
    const planks = deck != null ? deck : boards?.wood ? boards.y : null;
    if (boards && !boards.wood && boards.y >= land) return { y: boards.y, stone: true };
    if (planks != null && planks >= land) {
      const underside = planks - 0.55;
      if (swimming && pos.y <= underside && land + SWIM_CLEARANCE <= underside) {
        return { y: land, ceiling: underside };
      }
      return { y: planks, wood: true };
    }
    return { y: land };
  }

  function resolveSolids() {
    house.resolveCollision(pos, RADIUS);
    foliage.resolveCollision?.(pos, RADIUS);
    garden?.resolveCollision(pos, RADIUS);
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
      if (!visited) teleportTo(home());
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
    if (seat?.leave) seat.leave(standing);
    seat = null;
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
    settle();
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
      const { y, wood, stone } = groundAt(pos.x, pos.z);
      const travel = Math.hypot(pos.x - previous.x, pos.z - previous.z);
      const rise = wood || stone ? 0.46 : Math.max(0.001, travel * 1.65);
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
        onStep?.(floor.wood ? 'wood' : floor.stone ? 'rock' : surfaceType(pos.x, pos.z, floor.y), run ? 0.85 : 0.55);
      }
    }
  }

  function look(dt, { run }) {
    const calm = reduced.matches;
    eye.time += dt;
    const travelled = Math.hypot(pos.x - previous.x, pos.z - previous.z);
    const walking = grounded && !sitting && travelled > 0.0002;
    const pace = Math.hypot(vel.x, vel.z);

    // Doorsteps, stairs and stones: keep the height of the eye, then rejoin.
    if (grounded && eye.landed) eye.lift = clamp(eye.lift + previous.y - pos.y, -0.30, 0.30);
    eye.lift *= calm ? 0 : Math.exp(-dt * 12);
    // Knees bend in proportion to the fall.
    if (grounded && !eye.landed && !calm) eye.dipSpeed -= Math.min(2.6, eye.fall * 0.30);
    eye.landed = grounded || swimming;
    eye.fall = grounded ? 0 : Math.max(0, -vel.y);
    for (let left = Math.min(dt, 0.1); left > 1e-5; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      eye.dipSpeed += (-150 * eye.dip - 17 * eye.dipSpeed) * h;
      eye.dip += eye.dipSpeed * h;
    }

    eye.bob += ((walking && !calm ? (run ? 0.040 : 0.024) : 0) - eye.bob) * damping(7, dt);
    const right = vel.x * Math.cos(eye.yaw) - vel.z * Math.sin(eye.yaw);
    if (seat) {
      // A boat turns its passenger; the rest only cradle the eyes.
      if (seat.turn) { const now = seat.turn(), d = now - seatTurn; seatTurn = now; yaw += d; eye.yaw += d; }
      if (!calm && seat.roll) eye.roll += (seat.roll() - eye.roll) * damping(3, dt);
    }
    const afloat = floating && !calm ? Math.sin(eye.time * 0.83) * 0.014 + Math.sin(eye.time * 1.31) * 0.007 : 0;
    if (!seat?.roll) eye.roll += ((calm ? 0 : -right / RUN * 0.020) + afloat - eye.roll) * damping(5, dt);

    // Two or three frames of glide take the grain out of the pointer.
    const glide = calm ? 1 : damping(30, dt);
    const turn = yaw - eye.yaw;
    eye.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * glide;
    eye.pitch += (pitch - eye.pitch) * glide;

    const sway = Math.sin(gait) * eye.bob * 0.55;
    const breath = calm || swimming ? 0 : Math.sin(eye.time * 1.35) * 0.005;
    camera.position.set(
      pos.x + Math.cos(eye.yaw) * sway,
      pos.y + eye.lift + clamp(eye.dip, -0.34, 0.1) + Math.sin(gait * 2) * eye.bob + breath,
      pos.z - Math.sin(eye.yaw) * sway
    );
    euler.set(eye.pitch, eye.yaw, eye.roll, 'YXZ');
    camera.quaternion.setFromEuler(euler);

    // The view opens a little with speed.
    const rush = calm ? 0 : clamp((pace - WALK) / (RUN - WALK), 0, 1) * 5;
    const fov = (camera.aspect < 0.9 ? 73 : 62) + rush;
    if (Math.abs(camera.fov - fov) > 0.02) {
      camera.fov += (fov - camera.fov) * (calm ? 1 : damping(4, dt));
      camera.updateProjectionMatrix();
    }
  }

  function update(dt) {
    if (!enabled) return;
    if (!Number.isFinite(pos.x + pos.y + pos.z + yaw + pitch)) teleportTo(home());
    const commands = input.read(dt);
    if (sitting && (commands.forward || commands.side)) stand();
    if (seat) seat.eye(pos);
    previous.copy(pos);
    if (!sitting && !paused) {
      // Bound displacement even when the renderer drops frames.
      const seconds = clamp(dt, 0, 0.1);
      const n = Math.max(1, Math.ceil(seconds * 90));
      for (let i = 0; i < n; i++) advance(seconds / n, commands);
    }
    look(dt, commands);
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
    get pitch() { return pitch; },
    get atEdge() {
      return pos.x <= BOUNDS.west + 1 || pos.x >= BOUNDS.east - 1 ||
        pos.z <= BOUNDS.north + 1 || pos.z >= BOUNDS.south - 1;
    },
    setEnabled, teleportTo, pause, update,
  };
}
