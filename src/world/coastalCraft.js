import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT } from '../gl/chunks.js';
import { GARDEN_POS, BENCH_POS, PATH_SAMPLES, PIER_POS, terrainHeight } from './terrain.js';

const vec = (x, y, z) => new THREE.Vector3(x, y, z);

// A handful of rigid bodies around landmarks. Eye height, not feet, is passed
// by the controller. The submerged portion of the pilings stays solid too.
export function obstacleField() {
  const obstacles = [];
  function add(x, z, bottom, top, radius, rank = 0) {
    obstacles.push({ x, z, bottom, top, radius, rank });
  }
  function resolveCollision(pos, radius = 0.32) {
    let moved = false;
    for (const o of obstacles) {
      const r = radius + o.radius;
      if (Math.abs(pos.x - o.x) >= r || Math.abs(pos.z - o.z) >= r ||
          pos.y < o.bottom - 0.1 || pos.y > o.top + 1.62 || o.rank > U.uPines.value) continue;
      const dx = pos.x - o.x, dz = pos.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d >= r) continue;
      pos.x = o.x + (d ? dx / d : 1) * r;
      pos.z = o.z + (d ? dz / d : 0) * r;
      moved = true;
    }
    return moved;
  }
  return { add, resolveCollision };
}

// The eight brass moons are an echo of the eight tracks. The drilled dots
// count up from the pier to the lookout; there are no labels or quest UI.
export function coastalCraft(group, { wood, dark, stone, paper, merge, obstacles, pierY, pierStart, poleTops, fenceTops }) {
  const metal = new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: `
      varying vec3 vWorld, vNormal;
      void main(){
        vec4 p = modelMatrix * vec4(position,1.);
        vWorld = p.xyz;
        vNormal = normalize(mat3(modelMatrix)*normal);
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      ${COMMON_UNIFORMS}${NOISE}${SKY}${FOG}${PAINTERLY_LIGHT}
      varying vec3 vWorld, vNormal;
      void main(){
        vec3 n = normalize(vNormal);
        vec3 brass = vec3(.74,.43,.18);
        vec3 col = painterlyLight(brass,n,normalize(cameraPosition-vWorld),.22,0.,1.);
        col += vec3(.23,.105,.017) * (.66 + .34*n.y);
        gl_FragColor = vec4(applyFog(col,vWorld),1.);
      }`,
  });
  const bins = new Map();
  const frame = new THREE.Matrix4();
  function place(x, y, z, yaw) {
    frame.makeRotationY(yaw).setPosition(x, y, z);
  }
  function part(mat, g, x, y, z) {
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat).push(g.translate(x, y, z).applyMatrix4(frame));
  }
  function box(mat, w, h, d, x, y, z, tilt = 0) {
    part(mat, new THREE.BoxGeometry(w, h, d).rotateZ(tilt), x, y, z);
  }
  function mark(id, x, y, z, yaw, deck = false) {
    place(x, y, z, yaw);
    obstacles.add(x, z, y - 0.2, y + 1.52, 0.17);
    if (!deck) part(stone, new THREE.CylinderGeometry(0.23, 0.32, 0.5, 7), 0, 0.02, 0);
    box(dark, 0.16, 1.52, 0.16, 0, 0.67, 0);
    box(wood, 0.39, 0.55, 0.115, 0, 1.18, 0.095);
    for (const s of [-1, 1]) {
      box(dark, 0.32, 0.055, 0.34, 0.135 * s, 1.47, 0.075, -s * 0.36);
    }
    // Cut brass open ring, a small hanging brass star and a row of pins.
    part(metal, new THREE.TorusGeometry(.109, .017, 5, 17, 4.62).rotateZ(1.75), 0, 1.23, .164);
    part(metal, new THREE.OctahedronGeometry(.041).scale(.8, 1.4, .65), .055, 1.285, .165);
    for (let i = 0; i < id; i++) {
      part(metal, new THREE.OctahedronGeometry(.015), (i - (id - 1) * .5) * .039, 1, .155);
    }
    part(metal, new THREE.CylinderGeometry(.13, .13, .055, 8), 0, .31, 0);
  }
  mark(1, PIER_POS.x + 1.03, pierY, pierStart + 0.45, -0.62, true);
  for (const [k, t] of [.055, .20, .37, .52, .72, .865].entries()) {
    const i = Math.round(t * (PATH_SAMPLES.length - 1));
    const [px, pz] = PATH_SAMPLES[i], [qx, qz] = PATH_SAMPLES[i + 1];
    const heading = Math.atan2(qx - px, qz - pz);
    const side = k % 2 ? 1 : -1;
    const x = px + Math.cos(heading) * side * 2.27, z = pz - Math.sin(heading) * side * 2.27;
    mark(k + 2, x, terrainHeight(x, z), z, heading + Math.PI + side * .82);
  }
  const bx = BENCH_POS.x + 1.8, bz = BENCH_POS.z + 0.9;
  mark(8, bx, terrainHeight(bx, bz), bz, -1.1);

  // A cedar trellis over the short, open approach to the swing. The lintel
  // hangs from a pair of through-tenons, below an open grid of roof spars.
  const x = GARDEN_POS.x + 7, z = GARDEN_POS.z - 3.6;
  const y = terrainHeight(x, z), yaw = -1.03;
  place(x, y, z, yaw);
  for (const side of [-1, 1]) {
    const px = side * 1.64;
    for (const pz of [-.56, .56]) {
      const world = vec(px, 0, pz).applyMatrix4(frame);
      const ground = terrainHeight(world.x, world.z) - y;
      obstacles.add(world.x, world.z, ground + y - .4, y + 3.1, .15);
      part(stone, new THREE.CylinderGeometry(.215, .25, .5, 8), px, ground, pz);
      box(wood, .18, 3.06 - ground, .18, px, (3.26 + ground) / 2, pz);
      box(metal, .20, .06, .20, px, .31 + ground, pz);
      box(dark, .105, 1.18, .11, px - side * .35, 2.515, pz, side * .71);
    }
    box(dark, .16, .17, 2.16, px, 2.84, 0);
    box(wood, 4.28, .19, .14, 0, 2.98, side * .56);
    box(dark, 4.42, .06, .22, 0, 3.098, side * .56);
    const lx = side * 1.12;
    box(metal, .018, .325, .018, lx, 2.77, -.56);
    part(paper, new THREE.SphereGeometry(.145, 10, 7).scale(1, 1.45, 1), lx, 2.49, -.56);
    for (const ly of [2.29, 2.69]) part(dark, new THREE.CylinderGeometry(.091, .091, .048, 10), lx, ly, -.56);
  }
  for (let i = -5; i <= 5; i++) box(wood, .087, .10, 2.13 + .07 * Math.cos(i), .369 * i, 3.17, 0);

  // Real ropes and wires instead of native WebGL line widths, which are
  // implementation-dependent and remain a pixel wide even at arm's length.
  place(0, 0, 0, 0);
  function sag(mat, a, b, depth, radius, steps) {
    const mid = a.clone().lerp(b, .5);
    mid.y -= depth * 2;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    part(mat, new THREE.TubeGeometry(curve, steps, radius, 4), 0, 0, 0);
  }
  fenceTops.forEach((p, i) => {
    if (i) sag(wood, fenceTops[i - 1], p, .16, .024, 9);
    part(metal, new THREE.CylinderGeometry(.078, .081, .056, 7), p.x, p.y, p.z);
  });
  for (const off of [-.92, 0, .92]) {
    let prev = null;
    for (const { top, rx, rz } of poleTops) {
      const p = top.clone().add(vec(rx * off, .16, rz * off));
      part(stone, new THREE.CylinderGeometry(.064, .086, .16, 8), p.x, p.y - .043, p.z);
      if (prev) sag(dark, prev, p, 1.15, .018, 14);
      prev = p;
    }
  }

  // A hand-coiled hawser left at the landing and a pair of mooring cleats.
  place(PIER_POS.x, pierY, pierStart, 0);
  for (let i = 0; i < 5; i++) {
    part(wood, new THREE.TorusGeometry(.11 + i * .034, .019, 5, 19).rotateX(Math.PI / 2), -.86, .056 + i * .003, 1.6);
  }
  for (const sz of [2.6, 7.1]) {
    box(metal, .09, .145, .12, .98, .105, sz);
    box(metal, .095, .05, .39, .98, .175, sz);
  }
  for (const [mat, parts] of bins) group.add(new THREE.Mesh(merge(parts), mat));
}

export function memoryFigure(merge) {
  const parts = [
    new THREE.SphereGeometry(.133, 10, 7).scale(.93, 1.21, .94).translate(0, 1.646, -.047),
    new THREE.CylinderGeometry(.072, .1, .19, 7).translate(0, 1.48, -.018),
    new THREE.CylinderGeometry(.175, .241, .781, 10).scale(1, 1, .62).translate(0, 1.07, .018),
    new THREE.TorusGeometry(.147, .044, 6, 11).rotateX(Math.PI / 2).translate(0, 1.442, 0),
  ];
  for (const s of [-1, 1]) {
    parts.push(
      new THREE.CylinderGeometry(.075, .059, .62, 7).rotateZ(s * .12).translate(s * .194, 1.135, .02),
      new THREE.CylinderGeometry(.078, .051, .7, 7).translate(s * .093, .399, 0),
      new THREE.BoxGeometry(.116, .085, .24).translate(s * .094, .046, -.046),
    );
  }
  return new THREE.Mesh(merge(parts), new THREE.ShaderMaterial({
    uniforms: { ...U, uFigVis: { value: 0 } },
    vertexShader: `
      varying vec3 vWorld;
      void main(){
        vec4 p = modelMatrix * vec4(position,1.);
        vWorld = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      ${COMMON_UNIFORMS}${NOISE}${SKY}${FOG}
      uniform float uFigVis;
      varying vec3 vWorld;
      void main(){ gl_FragColor=vec4(applyFog(uLand*.65,vWorld),uFigVis); }`,
    transparent: true,
  }));
}
