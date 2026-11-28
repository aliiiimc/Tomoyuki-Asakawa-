import * as THREE from 'three';
import { NOISE } from '../gl/chunks.js';
import { createEnv, createDreamSky, DREAM_UNIFORMS, DREAM_LIGHT, billboards, atlasTexture, motes, rng } from './common.js';

// 道 — michi, the path. A country track between bushes, wooden poles and their wires,
// walking into a bright mist.

const px = (z) => 5 * Math.sin(z * 0.012) + 2 * Math.sin(z * 0.031);
const P = (z, dx, y) => [px(z) + dx, y, z];

export const PATH_SHOTS = {
  walk: { pos: P(12, 0, 1.6), target: P(-40, 0, 1.45), fov: 44, to: { pos: P(-46, 0, 1.6), target: P(-100, 0, 1.45) } },
  low: { pos: P(-4, 0.85, 0.32), target: P(-45, 0.85, 0.45), fov: 40, to: { pos: P(-14, 0.85, 0.32), target: P(-55, 0.85, 0.45) } },
  poles: { pos: P(-18, 1.3, 1.3), target: P(-44, 4.2, 12), fov: 58, roll: -4, to: { pos: P(-26, 1.3, 1.3), target: P(-52, 4.2, 12), roll: 3 } },
  back: { pos: P(-70, -0.4, 1.7), target: P(-10, 0, 1.9), fov: 44, to: { pos: P(-62, -0.4, 1.7) } },
  far: { pos: P(40, 1.0, 5), target: P(-160, 0, 2), fov: 32, to: { pos: P(32, 1.0, 4.6) } },
};

const groundFrag = /* glsl */ `
${DREAM_UNIFORMS}
${NOISE}
${DREAM_LIGHT}
varying vec3 vWorld;
varying vec3 vN;
float px(float z){ return 5.0 * sin(z * 0.012) + 2.0 * sin(z * 0.031); }
void main(){
  float dx = vWorld.x - px(vWorld.z);
  float ad = abs(dx);
  float n = fbm(vWorld.xz * 0.15);
  vec3 grass = mix(vec3(0.15, 0.2, 0.08), vec3(0.28, 0.32, 0.12), n);
  vec3 dirt = mix(vec3(0.36, 0.32, 0.25), vec3(0.46, 0.42, 0.34), fbm(vWorld.xz * 1.3));
  float rut = smoothstep(0.55, 0.3, abs(ad - 0.85));
  float path = smoothstep(1.9, 1.4, ad);
  vec3 a = mix(grass, mix(grass * 0.9, dirt, rut), path);
  // puddles in the ruts when it rains
  float pud = rut * path * smoothstep(0.55, 0.7, fbm(vWorld.xz * 0.4)) * uRainW;
  a = mix(a, vec3(0.88, 0.9, 0.94), uSnowW * (0.85 - rut * path * 0.3));
  vec3 col = dreamLight(a, vec3(0.0, 1.0, 0.0), 1.0);
  vec3 V = normalize(cameraPosition - vWorld);
  col = mix(col, dreamFogTint(reflect(-V, vec3(0.0, 1.0, 0.0))) * 0.9, pud * 0.8);
  col = dreamFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

const flatFrag = /* glsl */ `
${DREAM_UNIFORMS}
${DREAM_LIGHT}
uniform vec3 uAlbedo;
varying vec3 vWorld;
varying vec3 vN;
void main(){
  vec3 col = dreamFog(dreamLight(uAlbedo, normalize(vN), 0.6), vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;
const stdVert = /* glsl */ `
varying vec3 vWorld; varying vec3 vN;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }
`;
const lineVert = /* glsl */ `
varying vec3 vWorld; varying vec3 vN;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vN = vec3(0.0, 1.0, 0.0); gl_Position = projectionMatrix * viewMatrix * wp; }
`;

function drawVeg(ctx, i, S) {
  const r = rng(300 + i);
  const blob = (x, y, rx, ry, c) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  if (i === 0) {
    // round bush
    for (let k = 0; k < 60; k++) {
      const a = r() * Math.PI, d = r() * S * 0.36;
      const g = 0.7 + r() * 0.5;
      blob(S / 2 + Math.cos(a) * d * 1.2, S * 0.95 - Math.sin(a) * d * 1.3 - S * 0.12, S * 0.09, S * 0.08, `rgb(${50 * g | 0},${78 * g | 0},${34 * g | 0})`);
    }
  } else if (i === 1) {
    // tall grass clump
    ctx.lineCap = 'round';
    for (let k = 0; k < 40; k++) {
      const g = 0.7 + r() * 0.5;
      ctx.strokeStyle = `rgb(${92 * g | 0},${110 * g | 0},${52 * g | 0})`;
      ctx.lineWidth = S * 0.012;
      const x0 = S * (0.35 + r() * 0.3);
      ctx.beginPath();
      ctx.moveTo(x0, S);
      ctx.quadraticCurveTo(x0 + (r() - 0.5) * S * 0.3, S * 0.5, x0 + (r() - 0.5) * S * 0.6, S * (0.1 + r() * 0.3));
      ctx.stroke();
    }
  } else {
    // a broadleaf tree
    ctx.fillStyle = '#2a2018';
    ctx.fillRect(S * 0.47, S * 0.55, S * 0.06, S * 0.45);
    for (let k = 0; k < 80; k++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * S * 0.3;
      const g = 0.65 + r() * 0.5;
      blob(S / 2 + Math.cos(a) * d * 1.1, S * 0.36 + Math.sin(a) * d * 0.9, S * 0.08, S * 0.07, `rgb(${44 * g | 0},${70 * g | 0},${32 * g | 0})`);
    }
  }
}

export function createPath(pr) {
  const env = createEnv();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 4000);
  const sky = createDreamSky(env);
  scene.add(sky);
  const r = rng(77);

  const gg = new THREE.PlaneGeometry(240, 900, 120, 300);
  gg.rotateX(-Math.PI / 2);
  gg.translate(0, 0, -350);
  const gp = gg.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i);
    const ad = Math.abs(x - px(z));
    gp.setY(i, ad < 2 ? -0.05 : Math.min(1.2, (ad - 2) * 0.08) + Math.sin(x * 0.1) * Math.cos(z * 0.07) * 0.4);
  }
  gg.computeVertexNormals();
  scene.add(new THREE.Mesh(gg, new THREE.ShaderMaterial({ uniforms: env.u, vertexShader: stdVert, fragmentShader: groundFrag })));

  // vegetation
  const veg = atlasTexture(3, 128, drawVeg);
  const items = [];
  for (let z = 40; z > -620; z -= 1.2) {
    for (const side of [-1, 1]) {
      if (r() < 0.55) {
        const d = 2.6 + r() * 9;
        const x = px(z) + side * d;
        items.push({ pos: [x, Math.min(1.2, (d - 2) * 0.08) - 0.1, z], scale: 1.8 + r() * 3.4 + d * 0.15, index: 0, sway: 0.15, tint: [0.85 + r() * 0.3, 0.9 + r() * 0.2, 0.85 + r() * 0.2] });
      }
      if (r() < 0.6) {
        const d = 1.9 + r() * 1.5;
        items.push({ pos: [px(z) + side * d, -0.05, z + r()], scale: 0.7 + r() * 0.8, index: 1, sway: 0.6 });
      }
      if (r() < 0.08) {
        const d = 12 + r() * 22;
        items.push({ pos: [px(z) + side * d, 0.6, z], scale: 9 + r() * 8, index: 2, sway: 0.08, tint: [0.9, 0.95, 0.9] });
      }
    }
    // grass in the middle of the track
    if (r() < 0.5) items.push({ pos: [px(z) + (r() - 0.5) * 0.4, -0.05, z], scale: 0.35 + r() * 0.3, index: 1, sway: 0.5 });
  }
  scene.add(billboards(env, veg, 3, items, { translucency: 0.35 }));

  // wooden poles and wires
  const wood = new THREE.ShaderMaterial({ uniforms: { ...env.u, uAlbedo: { value: new THREE.Color('#2b241e') } }, vertexShader: stdVert, fragmentShader: flatFrag });
  const poleG = new THREE.CylinderGeometry(0.13, 0.17, 10, 8);
  poleG.translate(0, 5, 0);
  const barG = new THREE.BoxGeometry(2.2, 0.12, 0.12);
  const tops = [];
  for (let z = 30, k = 0; z > -620; z -= 34, k++) {
    const x = px(z) + 4.2;
    const pole = new THREE.Mesh(poleG, wood);
    pole.position.set(x, 0, z);
    pole.rotation.z = (r() - 0.5) * 0.04;
    scene.add(pole);
    const bar = new THREE.Mesh(barG, wood);
    bar.position.set(x, 9.2, z);
    scene.add(bar);
    tops.push(new THREE.Vector3(x, 9.3, z));
  }
  const wv = [];
  for (let i = 0; i < tops.length - 1; i++) {
    for (const off of [-0.95, 0, 0.95]) {
      const a = tops[i].clone().add(new THREE.Vector3(off, 0.05, 0));
      const b = tops[i + 1].clone().add(new THREE.Vector3(off, 0.05, 0));
      const N = 14;
      for (let k = 0; k < N; k++) {
        const t0 = k / N, t1 = (k + 1) / N;
        const p0 = a.clone().lerp(b, t0); p0.y -= Math.sin(t0 * Math.PI) * 1.1;
        const p1 = a.clone().lerp(b, t1); p1.y -= Math.sin(t1 * Math.PI) * 1.1;
        wv.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      }
    }
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wv, 3));
  scene.add(new THREE.LineSegments(wg, new THREE.ShaderMaterial({ uniforms: { ...env.u, uAlbedo: { value: new THREE.Color('#15120f') } }, vertexShader: lineVert, fragmentShader: flatFrag })));

  const seeds = motes(env, { count: 500, box: [40, 14, 60], fall: 0.12, size: 0.1, color: '#fffaf0', pr });
  const rain = motes(env, { count: 3000, box: [40, 26, 50], fall: 22, size: 0.05, color: '#c9d2d8', pr });
  const snow = motes(env, { count: 2600, box: [50, 26, 60], fall: 1.4, size: 0.12, color: '#ffffff', pr });
  scene.add(seeds, rain, snow);

  return {
    name: 'path',
    scene,
    camera,
    shots: PATH_SHOTS,
    env,
    update(dt, mood, elapsed) {
      env.update(dt, mood, elapsed, 0);
      // the mist is thicker here: the end of the path is light
      env.u.uFogDen.value *= 1.7;
      env.u.uFogCol.value.lerp(env.u.uSkyHor.value, 0.3);
      sky.position.copy(camera.position);
      const c = camera.position;
      for (const m of [seeds, rain, snow]) m.material.uniforms.uCenter.value.copy(c);
      const u = env.u;
      seeds.material.uniforms.uAmount.value = Math.max(0, 1 - u.uRainW.value - u.uSnowW.value) * 0.7;
      rain.material.uniforms.uAmount.value = u.uRainW.value * 0.7;
      snow.material.uniforms.uAmount.value = u.uSnowW.value;
      rain.visible = u.uRainW.value > 0.01;
      snow.visible = u.uSnowW.value > 0.01;
    },
  };
}
