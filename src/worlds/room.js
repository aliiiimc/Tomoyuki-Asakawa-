import * as THREE from 'three';
import { NOISE } from '../gl/chunks.js';
import { createEnv, createDreamSky, DREAM_UNIFORMS, motes, atlasTexture, billboards, rng } from './common.js';

// A room with a window: an empty chair, curtains breathing, light (or rain) on the glass.

const W = 6, D = 7, H = 3.2;
const WIN = { x0: -1.35, x1: 1.35, y0: 0.85, y1: 2.6, z: -D / 2 };

export const ROOM_SHOTS = {
  wide: { pos: [2.3, 1.55, 2.9], target: [-0.3, 1.25, -3.4], fov: 52, to: { pos: [1.7, 1.5, 2.6] } },
  window: { pos: [0.25, 1.62, -1.7], target: [0.1, 1.85, -12], fov: 46, to: { pos: [0.2, 1.62, -2.3] } },
  chair: { pos: [-1.7, 1.15, 0.7], target: [0.85, 0.6, -1.7], fov: 42, to: { pos: [-1.4, 1.1, 0.4] } },
  floor: { pos: [-1.3, 0.32, 1.6], target: [0.4, 0.0, -1.2], fov: 52, roll: 3, to: { pos: [-1.0, 0.3, 1.2] } },
  curtain: { pos: [2.0, 1.75, -2.0], target: [1.3, 1.55, -3.45], fov: 40, roll: 4, to: { pos: [1.9, 1.7, -2.3], roll: -2 } },
};

function woodTexture() {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const ctx = cv.getContext('2d');
  const r = rng(5);
  for (let i = 0; i < 8; i++) {
    const g = 0.75 + r() * 0.3;
    ctx.fillStyle = `rgb(${112 * g | 0},${80 * g | 0},${56 * g | 0})`;
    ctx.fillRect(i * 64, 0, 64, 512);
    for (let k = 0; k < 40; k++) {
      ctx.strokeStyle = `rgba(40,25,15,${0.05 + r() * 0.12})`;
      ctx.lineWidth = 1 + r() * 2;
      ctx.beginPath();
      const x = i * 64 + r() * 64;
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (r() - 0.5) * 20, 170, x + (r() - 0.5) * 20, 340, x + (r() - 0.5) * 10, 512);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(20,12,8,0.6)';
    ctx.fillRect(i * 64, 0, 2, 512);
    ctx.fillRect(i * 64, (r() * 512) | 0, 64, 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1.2, 1.4);
  t.anisotropy = 8;
  return t;
}

const glassFrag = /* glsl */ `
${DREAM_UNIFORMS}
${NOISE}
varying vec2 vUv;
void main(){
  // rain drops sliding down the pane
  vec2 uv = vUv * vec2(9.0, 6.0);
  float drops = 0.0;
  for (int l = 0; l < 2; l++){
    vec2 g = uv * (l == 0 ? 1.0 : 2.3);
    float col = floor(g.x);
    float speed = (0.15 + hash12(vec2(col, float(l))) * 0.5);
    g.y += uTime * speed * step(0.6, hash12(vec2(col, 3.0)));
    vec2 cell = floor(g);
    vec2 f = fract(g) - 0.5;
    vec2 o = (hash22(cell + float(l) * 7.0) - 0.5) * 0.6;
    float r = 0.1 + 0.12 * hash12(cell + 2.0);
    float d = length((f - o) * vec2(1.0, 0.8));
    drops += smoothstep(r, r * 0.6, d) * step(0.45, hash12(cell + 9.0));
  }
  drops *= uRainW;
  vec3 c = mix(uFogCol, vec3(1.0), 0.3);
  float a = 0.05 + drops * 0.45;
  gl_FragColor = vec4(c * (0.6 + drops), a);
}
`;
const beamFrag = /* glsl */ `
${DREAM_UNIFORMS}
uniform float uAmount;
varying vec3 vWorld;
varying vec2 vUv;
void main(){
  float fall = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
  float a = uAmount * fall * 0.06;
  gl_FragColor = vec4(uSunCol * a, a);
}
`;

export function createRoom(pr, renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const env = createEnv();
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xcccccc, 0.01);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 4000);
  const sky = createDreamSky(env);
  scene.add(sky);
  const r = rng(11);

  const plaster = new THREE.MeshStandardMaterial({ color: '#cfc6b8', roughness: 0.95 });
  const ceiling = new THREE.MeshStandardMaterial({ color: '#bdb4a6', roughness: 1 });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.7 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#efe9de', roughness: 0.6 });
  const chairMat = new THREE.MeshStandardMaterial({ color: '#6a4a33', roughness: 0.6 });

  const box = (w, h, d, mat, x, y, z, cast = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  // floor, ceiling, walls (the window wall is built around its opening)
  box(W, 0.1, D, woodMat, 0, -0.05, 0, false);
  box(W, 0.1, D, ceiling, 0, H + 0.05, 0, false);
  box(0.1, H, D, plaster, -W / 2, H / 2, 0, false);
  box(0.1, H, D, plaster, W / 2, H / 2, 0, false);
  box(W, H, 0.1, plaster, 0, H / 2, D / 2, false);
  const t = 0.18;
  box(WIN.x0 + W / 2, H, t, plaster, (-W / 2 + WIN.x0) / 2, H / 2, WIN.z);
  box(W / 2 - WIN.x1, H, t, plaster, (W / 2 + WIN.x1) / 2, H / 2, WIN.z);
  box(WIN.x1 - WIN.x0, WIN.y0, t, plaster, 0, WIN.y0 / 2, WIN.z);
  box(WIN.x1 - WIN.x0, H - WIN.y1, t, plaster, 0, (H + WIN.y1) / 2, WIN.z);
  // window frame and the cross
  const fw = 0.06;
  box(WIN.x1 - WIN.x0, fw, 0.08, frameMat, 0, WIN.y0, WIN.z + 0.02);
  box(WIN.x1 - WIN.x0, fw, 0.08, frameMat, 0, WIN.y1, WIN.z + 0.02);
  box(fw, WIN.y1 - WIN.y0, 0.08, frameMat, WIN.x0, (WIN.y0 + WIN.y1) / 2, WIN.z + 0.02);
  box(fw, WIN.y1 - WIN.y0, 0.08, frameMat, WIN.x1, (WIN.y0 + WIN.y1) / 2, WIN.z + 0.02);
  box(fw * 0.7, WIN.y1 - WIN.y0, 0.06, frameMat, 0, (WIN.y0 + WIN.y1) / 2, WIN.z + 0.02);
  box(WIN.x1 - WIN.x0, fw * 0.7, 0.06, frameMat, 0, (WIN.y0 + WIN.y1) / 2 + 0.15, WIN.z + 0.02);
  box(WIN.x1 - WIN.x0 + 0.3, 0.05, 0.28, frameMat, 0, WIN.y0 - 0.03, WIN.z + 0.12); // sill

  // glass
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(WIN.x1 - WIN.x0, WIN.y1 - WIN.y0),
    new THREE.ShaderMaterial({ uniforms: env.u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: glassFrag, transparent: true, depthWrite: false })
  );
  glass.position.set(0, (WIN.y0 + WIN.y1) / 2, WIN.z - 0.02);
  scene.add(glass);

  // outside: a field and a distant line of trees under the sky
  const outsideMat = new THREE.MeshStandardMaterial({ color: '#4c5a34', roughness: 1 });
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), outsideMat);
  outside.rotation.x = -Math.PI / 2;
  outside.position.set(0, -0.6, -400);
  scene.add(outside);
  const treeTex = atlasTexture(1, 128, (ctx, i, S) => {
    for (let k = 0; k < 70; k++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * S * 0.32;
      const g = 0.7 + r() * 0.4;
      ctx.fillStyle = `rgb(${48 * g | 0},${66 * g | 0},${38 * g | 0})`;
      ctx.beginPath();
      ctx.ellipse(S / 2 + Math.cos(a) * d, S * 0.45 + Math.sin(a) * d * 0.9, S * 0.09, S * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#2a2018';
    ctx.fillRect(S * 0.47, S * 0.7, S * 0.06, S * 0.3);
  });
  const trees = [];
  for (let i = 0; i < 60; i++) trees.push({ pos: [-160 + r() * 320, -0.6, -90 - r() * 120], scale: 8 + r() * 10, index: 0, sway: 0.05 });
  scene.add(billboards(env, treeTex, 1, trees, { translucency: 0.2 }));

  // curtains (animated on the CPU: a few hundred vertices)
  const curtainMat = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.82, emissive: new THREE.Color('#000000') });
  const curtains = [-1, 1].map((side) => {
    const g = new THREE.PlaneGeometry(0.95, 2.55, 10, 22);
    const m = new THREE.Mesh(g, curtainMat);
    m.position.set(side * 1.62, 1.9, WIN.z + 0.18);
    m.castShadow = true;
    m.userData = { side, base: g.attributes.position.array.slice() };
    scene.add(m);
    return m;
  });

  // an empty chair
  const chair = new THREE.Group();
  const leg = new THREE.BoxGeometry(0.05, 0.45, 0.05);
  for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) {
    const m = new THREE.Mesh(leg, chairMat);
    m.position.set(x, 0.225, z);
    m.castShadow = true;
    chair.add(m);
  }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.04, 0.46), chairMat);
  seat.position.y = 0.47;
  seat.castShadow = true;
  chair.add(seat);
  for (const x of [-0.2, 0.2]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.04), chairMat);
    p.position.set(x, 0.72, 0.21);
    p.castShadow = true;
    chair.add(p);
  }
  for (const y of [0.62, 0.78, 0.94]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.02), chairMat);
    s.position.set(0, y, 0.21);
    s.castShadow = true;
    chair.add(s);
  }
  chair.position.set(0.85, 0, -1.7);
  chair.rotation.y = 0.5;
  scene.add(chair);

  // a small table, a vase, three daisies
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 24), chairMat);
  table.position.set(-1.4, 0.68, -2.6);
  table.castShadow = true;
  table.receiveShadow = true;
  scene.add(table);
  const tleg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.68, 8), chairMat);
  tleg.position.set(-1.4, 0.34, -2.6);
  tleg.castShadow = true;
  scene.add(tleg);
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const y = i / 12;
    pts.push(new THREE.Vector2(0.05 + Math.sin(y * Math.PI) * 0.05 - y * 0.02, y * 0.24));
  }
  const vase = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), new THREE.MeshStandardMaterial({ color: '#7d97a8', roughness: 0.25, metalness: 0.0 }));
  vase.position.set(-1.4, 0.695, -2.6);
  vase.castShadow = true;
  scene.add(vase);
  const daisy = atlasTexture(1, 128, (ctx, i, S) => {
    ctx.strokeStyle = '#3d5a22';
    ctx.lineWidth = S * 0.025;
    ctx.beginPath();
    ctx.moveTo(S / 2, S);
    ctx.quadraticCurveTo(S * 0.55, S * 0.6, S / 2, S * 0.3);
    ctx.stroke();
    ctx.fillStyle = '#f7f4ec';
    for (let p = 0; p < 14; p++) {
      const a = (p / 14) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(S / 2 + Math.cos(a) * S * 0.11, S * 0.28 + Math.sin(a) * S * 0.07, S * 0.1, S * 0.03, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e7b52c';
    ctx.beginPath();
    ctx.arc(S / 2, S * 0.28, S * 0.05, 0, Math.PI * 2);
    ctx.fill();
  });
  scene.add(billboards(env, daisy, 1, [-0.05, 0.03, 0.07].map((o, i) => ({ pos: [-1.4 + o, 0.8, -2.6 + (i - 1) * 0.04], scale: 0.42 + i * 0.05, index: 0, sway: 0.1 })), { translucency: 0.12 }));

  // light
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -6;
  sun.shadow.camera.right = 6;
  sun.shadow.camera.top = 6;
  sun.shadow.camera.bottom = -6;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0006;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  sun.target.position.set(0.3, 0, -0.5);
  const fill = new THREE.PointLight(0xffffff, 0, 8, 2);
  fill.position.set(0, 1.8, WIN.z + 0.8);
  scene.add(fill);

  // the beam of light through the window
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(8 * 3), 3));
  beamGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1], 2));
  beamGeo.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  const beamU = { ...env.u, uAmount: { value: 1 } };
  const beam = new THREE.Mesh(beamGeo, new THREE.ShaderMaterial({ uniforms: beamU, vertexShader: 'varying vec3 vWorld; varying vec2 vUv; void main(){ vUv = uv; vWorld = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: beamFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  beam.frustumCulled = false;
  scene.add(beam);

  const dust = motes(env, { count: 700, box: [5, 3, 6], fall: 0.03, size: 0.025, color: '#fff2d8', pr, additive: true });
  scene.add(dust);
  const outsideRain = motes(env, { count: 2500, box: [30, 20, 30], fall: 18, size: 0.06, color: '#d5dbe0', pr });
  const outsideSnow = motes(env, { count: 2000, box: [30, 20, 30], fall: 1.2, size: 0.14, color: '#ffffff', pr });
  scene.add(outsideRain, outsideSnow);

  const sunDir = new THREE.Vector3();
  const SNOWY = new THREE.Color('#d9dee5');
  return {
    name: 'room',
    scene,
    camera,
    shots: ROOM_SHOTS,
    env,
    update(dt, mood, elapsed) {
      env.update(dt, mood, elapsed, -24);
      const u = env.u;
      sky.position.copy(camera.position);
      scene.fog.color.copy(u.uFogCol.value);
      scene.fog.density = u.uFogDen.value * 0.6;
      // keep the sun high enough to fall inside the room
      sunDir.copy(u.uSunDir.value);
      if (sunDir.y < 0.28) {
        sunDir.y = 0.28;
        sunDir.normalize();
      }
      sun.position.copy(sun.target.position).addScaledVector(sunDir, 30);
      sun.color.copy(u.uSunCol.value).multiplyScalar(1 / Math.max(0.001, Math.max(u.uSunCol.value.r, u.uSunCol.value.g, u.uSunCol.value.b)));
      const sunPower = Math.max(u.uSunCol.value.r, u.uSunCol.value.g, u.uSunCol.value.b);
      sun.intensity = sunPower * 1.6;
      hemi.color.copy(u.uAmbTop.value);
      hemi.groundColor.copy(u.uAmbBot.value);
      hemi.intensity = 0.95;
      outsideMat.color.set('#4c5a34').lerp(SNOWY, u.uSnowW.value * 0.85).multiplyScalar(1 - u.uRainW.value * 0.35);
      fill.color.copy(u.uSkyHor.value);
      fill.intensity = 0.6 + u.uRainW.value * 1.2;
      curtainMat.emissive.copy(u.uSkyHor.value).multiplyScalar(0.12);

      // beam volume: window corners pushed into the room along the light
      const corners = [[WIN.x0, WIN.y1], [WIN.x1, WIN.y1], [WIN.x1, WIN.y0], [WIN.x0, WIN.y0]];
      const pa = beamGeo.attributes.position.array;
      corners.forEach(([x, y], i) => {
        const t = y / Math.max(0.1, sunDir.y);
        pa.set([x, y, WIN.z], i * 3);
        pa.set([x - sunDir.x * t, 0.01, WIN.z - sunDir.z * t], (i + 4) * 3);
      });
      beamGeo.attributes.position.needsUpdate = true;
      beamU.uAmount.value = Math.min(1.5, sunPower) * (1 - u.uRainW.value * 0.85);
      beam.visible = beamU.uAmount.value > 0.02;

      // curtains breathe with the wind
      for (const c of curtains) {
        const pos = c.geometry.attributes.position;
        const b = c.userData.base;
        for (let i = 0; i < pos.count; i++) {
          const x = b[i * 3], y = b[i * 3 + 1];
          const low = (1.275 - y) / 2.55;
          const w = (0.06 + 0.18 * low) * (0.6 + u.uWind.value);
          pos.setZ(i, Math.sin(x * 9 + elapsed * 0.9 + y * 1.5) * 0.04 + Math.sin(elapsed * 0.7 + y * 2.0 + c.userData.side) * w);
        }
        pos.needsUpdate = true;
        c.geometry.computeVertexNormals();
      }
      dust.material.uniforms.uCenter.value.set(0.2, 1.4, -1.0);
      dust.material.uniforms.uAmount.value = beamU.uAmount.value * 0.9 + 0.1;
      outsideRain.material.uniforms.uCenter.value.set(0, 8, WIN.z - 16);
      outsideSnow.material.uniforms.uCenter.value.set(0, 8, WIN.z - 16);
      outsideRain.material.uniforms.uAmount.value = u.uRainW.value;
      outsideSnow.material.uniforms.uAmount.value = u.uSnowW.value;
      outsideRain.visible = u.uRainW.value > 0.01;
      outsideSnow.visible = u.uSnowW.value > 0.01;
    },
  };
}
