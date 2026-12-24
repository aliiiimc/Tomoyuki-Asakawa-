import * as THREE from 'three';
import { batchAtelier, dressAtelier } from './atelier.js';
import { U } from '../engine/uniforms.js';
import { onLayers, SHADOW, MIRROR } from '../render/layers.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT } from '../gl/chunks.js';
import { HOUSE_POS, HOUSE_FLOOR_Y, terrainHeight } from './terrain.js';
import {
  createCedarWoodTexture,
  createPlasterTexture,
  createTatamiTexture,
  createNocturnePrintTexture,
} from './textures.js';

// The Coastal Atelier ("The Room"): a richly crafted Japanese cedar-and-juraku-plaster
// sanctuary perched on the eastern ridge terrace, with its picture window framing the
// real 3D black pines, moonpath, and sea.

const W = 6.2;   // local x: [-3.1, +3.1]
const D = 6.8;   // local z: [-3.4 (window facing sea), +3.4 (entry shōji doorway)]
const H = 3.35;  // interior ceiling height
const WIN = { x0: -1.65, x1: 1.65, y0: 0.78, y1: 2.68, z: -D / 2 };
const DOOR = { x0: -0.95, x1: 0.95, y1: 2.32, z: D / 2 };

const stdVert = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying vec3 vRoom; // room-local coordinates for analytical AO & window projection!
uniform mat4 uInvHouse;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vRoom = (uInvHouse * wp).xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// High-detail architectural shader with cedar grain / juraku plaster / tatami textures,
// bump mapping, analytical room corner AO, furniture contact shadows, and projected window panes!
const archFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
uniform vec3 uColor;
uniform vec3 uLampPos;
uniform float uRough, uMode, uWindowGlow, uRoofSnow, uUvScale;
uniform sampler2D uMap;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying vec3 vRoom;

void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorld);
  vec2 uv = vUv * uUvScale;

  vec3 base = uColor;
  if (uMode > 0.5){
    // Sample wood, plaster, tatami, or framed print texture + crisp micro-bump!
    vec3 tex = texture2D(uMap, uv).rgb;
    base = tex * uColor;
    if (uMode < 2.5){
      float h0 = tex.r;
      float hx = texture2D(uMap, uv + vec2(0.004, 0.0)).r;
      float hy = texture2D(uMap, uv + vec2(0.0, 0.004)).r;
      float bumpStr = uMode < 1.5 ? 0.85 : 0.45;
      N = normalize(N + vec3((h0 - hx) * bumpStr, (h0 - hy) * bumpStr * 0.5, (h0 - hy) * bumpStr));
    }
  }

  // Analytical Room Corner & Crevice Ambient Occlusion (grounds walls, ceiling, floor & furniture!)
  float ao = 1.0;
  bool insideBox = abs(vRoom.x) < 3.18 && abs(vRoom.z) < 3.48 && vRoom.y > -0.1 && vRoom.y < 3.45;
  if (insideBox){
    float dx = smoothstep(0.0, 0.75, 3.1 - abs(vRoom.x));
    float dz = smoothstep(0.0, 0.75, 3.4 - abs(vRoom.z));
    float dyBot = smoothstep(0.0, 0.55, max(0.0, vRoom.y));
    float dyTop = smoothstep(0.0, 0.65, max(0.0, 3.35 - vRoom.y));
    // Pairwise corner crease darkening (wall-wall, wall-floor, wall-ceiling)
    float cornerXZ = 0.62 + 0.38 * max(dx, dz) * min(1.0, dx + dz);
    float floorCrease = 0.68 + 0.32 * min(1.0, dyBot + max(dx, dz) * 0.35);
    float ceilCrease = 0.66 + 0.34 * min(1.0, dyTop + 0.25);
    ao = cornerXZ * floorCrease * ceilCrease;

    // Soft furniture contact shadows on the floor (y near 0)
    if (vRoom.y < 0.08){
      float sChair = exp(-dot(vRoom.xz - vec2(0.75, -1.55), vRoom.xz - vec2(0.75, -1.55)) * 5.5) * 0.48;
      float sTable = exp(-dot(vRoom.xz - vec2(-1.75, -2.55), vRoom.xz - vec2(-1.75, -2.55)) * 6.0) * 0.52;
      float sLamp  = exp(-dot(vRoom.xz - vec2(-2.22, -2.10), vRoom.xz - vec2(-2.22, -2.10)) * 9.0) * 0.42;
      float sShelf = smoothstep(0.55, 0.05, abs(vRoom.x - (-2.78))) * smoothstep(1.35, 0.6, abs(vRoom.z - 0.35)) * 0.50;
      ao *= 1.0 - clamp(sChair + sTable + sLamp + sShelf, 0.0, 0.62);
    }
  }

  // Snow on exterior roof & veranda
  if (uRoofSnow > 0.5){
    base = mix(base, vec3(0.84, 0.88, 0.93), uSnow * smoothstep(0.45, 0.85, N.y) * 0.85);
  }

  vec3 col = painterlyLight(base, N, V, uRough, 0.0, ao);
  // Inside the sheltered room, attenuate outdoor sky dome bounce so the room has cozy chiaroscuro!
  if (insideBox){
    col *= 0.42;
    // Soft directional daylight/moonlight entering from the -z window
    float fromWin = clamp(N.z * 0.5 + 0.5, 0.0, 1.0) * smoothstep(3.4, -3.2, vRoom.z);
    col += base * (uSkyHorizon * 0.38 + uGlow * 0.26) * fromWin * ao;
  }

  // Warm Japanese paper lamp (andon) soft local point illumination + wood sheen
  vec3 toLamp = uLampPos - vWorld;
  float lDist = length(toLamp);
  vec3 L = toLamp / max(lDist, 0.001);
  float att = 1.0 / (1.0 + lDist * lDist * 0.22);
  float ndl = max(dot(N, L), 0.0) * 0.72 + 0.28;
  float flicker = 0.94 + 0.06 * sin(uTime * 4.3) * sin(uTime * 2.7);
  vec3 lampLight = vec3(1.18, 0.76, 0.38) * att * flicker;
  col += base * lampLight * ndl * 0.82 * ao;

  // Warm reflected light under the porch eaves, with a falloff at the stairs.
  if (vRoom.z > 3.46) {
    vec3 lampOffset = vec3(2.48 - abs(vRoom.x), 2.46 - vRoom.y, 4.36 - vRoom.z);
    float falloff = 1.0 / (1.0 + dot(lampOffset, lampOffset) * .89);
    col += base * vec3(1.43,.72,.27) * falloff * flicker;
  }
  if (insideBox && vRoom.y < .075){
    float cabinet = length(max(abs(vRoom.xz - vec2(2.58,-.54)) - vec2(.3,.93),0.));
    col *= .55 + .45*smoothstep(.0,.34,cabinet);
  }

  // Projected four-pane window light & mullion cross shadow onto the waxed cedar floor!
  if (uWindowGlow > 0.5){
    vec3 R = reflect(-V, N);
    float rdm = max(dot(R, uMoonDir), 0.0);
    float rdl = max(dot(R, L), 0.0);
    float spec = (rdm > 0.0 ? pow(rdm, 55.0) : 0.0) * 0.16;
    float lampSpec = (rdl > 0.0 ? pow(rdl, 28.0) : 0.0) * att * 0.14;
    col += uWaterLight * spec + vec3(1.0, 0.72, 0.38) * lampSpec;

    // Crisp-soft four-pane window light patch on floor
    vec2 winUV = vec2(vRoom.x / 1.55, (vRoom.z + 3.15) / 3.2);
    if (winUV.y > 0.0 && winUV.y < 1.35 && abs(winUV.x) < 1.15){
      float paneX = smoothstep(0.025, 0.075, abs(winUV.x));
      float paneY = smoothstep(0.02, 0.065, abs(winUV.y - 0.52));
      float outer = smoothstep(1.08, 0.86, abs(winUV.x)) * smoothstep(0.0, 0.12, winUV.y) * smoothstep(1.25, 0.75, winUV.y);
      float patchAmt = outer * (0.45 + 0.55 * paneX * paneY);
      col += base * (uGlow * 0.55 + uMoonColor * 0.42) * patchAmt * (0.28 + 0.65 * uMoonVisible) * (1.0 - uRain * 0.55);
    }
  }

  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

// Sheer pleated linen curtains breathing in the sea breeze (with realistic woven folds!)
const curtainVert = /* glsl */ `
uniform float uTime, uWind, uSide;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying float vPleat;
void main(){
  vec3 p = position;
  float hang = 1.0 - uv.y;
  // Vertical gathered curtain pleats (deep sinusoidal folds!)
  float pleat = sin(uv.x * 28.0);
  p.z += pleat * (0.032 + 0.025 * hang);

  float breeze = (0.04 + 0.20 * hang * hang) * (0.5 + uWind * 0.9);
  float wave = sin(p.x * 6.5 + uTime * 1.05 + hang * 2.2) * 0.035
             + sin(uTime * 0.72 + hang * 2.0 + uSide * 1.4) * breeze;
  p.z += wave;
  p.x += sin(uTime * 0.58 + hang * 1.8) * 0.045 * hang * uSide;

  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  vec3 pertN = normalize(vec3(cos(uv.x * 28.0) * 0.55, 0.0, 1.0));
  vNormal = normalize(mat3(modelMatrix) * pertN);
  vUv = uv;
  vPleat = pleat;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const curtainFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${PAINTERLY_LIGHT}
uniform vec3 uLampPos;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying float vPleat;
void main(){
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorld);
  // Crisp woven linen threads + soft pleat self-shadowing
  float weave = 0.94 + 0.06 * sin(vUv.x * 220.0) * sin(vUv.y * 280.0);
  float foldAO = 0.80 + 0.20 * (vPleat * 0.5 + 0.5);
  vec3 cloth = vec3(0.92, 0.89, 0.82) * weave * foldAO;
  // Subtle hem stitch at bottom
  cloth *= mix(0.86, 1.0, smoothstep(0.035, 0.05, vUv.y));

  vec3 col = painterlyLight(cloth, N, V, 0.88, 0.88, foldAO);
  col += (uSkyHorizon * 0.22 + uGlow * 0.16) * (0.45 + 0.55 * vUv.y) * foldAO;
  float d = length(uLampPos - vWorld);
  col += cloth * vec3(1.15, 0.78, 0.42) * (0.48 / (1.0 + d * d * 0.24));
  col = applyFog(col, vWorld);
  float edge = smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.97, vUv.x);
  gl_FragColor = vec4(col, (0.76 + 0.12 * (1.0 - vPleat * 0.5)) * edge);
}
`;

// Rain-streaked glass window shader
const glassFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
varying vec2 vUv;
varying vec3 vWorld;
void main(){
  vec2 uv = vUv * vec2(10.0, 6.5);
  float drops = 0.0;
  for (int l = 0; l < 2; l++){
    vec2 g = uv * (l == 0 ? 1.0 : 2.1);
    float colIdx = floor(g.x);
    float speed = 0.14 + hash12(vec2(colIdx, float(l))) * 0.42;
    g.y += uTime * speed * step(0.55, hash12(vec2(colIdx, 3.0)));
    vec2 cell = floor(g);
    vec2 f = fract(g) - 0.5;
    vec2 o = (hash22(cell + float(l) * 7.0) - 0.5) * 0.55;
    float r = 0.08 + 0.1 * hash12(cell + 2.0);
    vec2 d = (f - o) * vec2(1.0, 0.7);
    float bead = smoothstep(r, r * 0.35, length(d)) * step(0.5, hash12(cell + 9.0));
    float trail = smoothstep(r * 0.45, 0.0, abs(d.x)) * smoothstep(0.0, 0.38, d.y) * smoothstep(0.45, 0.12, d.y) * step(0.5, hash12(cell + 9.0));
    drops += bead + trail * 0.45;
  }
  drops *= uRain;
  vec3 V = normalize(cameraPosition - vWorld);
  float fres = pow(clamp(1.0 - abs(V.z), 0.0, 1.0), 3.0);
  vec3 refl = mix(uSkyHorizon, uGlow, 0.35);
  float a = 0.045 + fres * 0.08 + drops * 0.34;
  vec3 c = refl * (0.45 + drops * 1.15);
  gl_FragColor = vec4(c, clamp(a, 0.0, 0.65));
}
`;

// Translucent Washi Shōji Paper Screen Shader
const shojiFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
uniform vec3 uLampPos;
varying vec2 vUv;
varying vec3 vWorld;
void main(){
  // Depth is supplied by the actual kumiko slats mounted over this paper.
  float fiber = 0.94 + 0.06 * fbm3(vUv * 40.0);
  float d = length(uLampPos - vWorld);
  vec3 paper = (uSkyHorizon * 0.35 + uGlow * 0.22 + vec3(1.15, 0.82, 0.45) * (0.85 / (1.0 + d * d * 0.16))) * fiber;
  vec3 col = applyFog(paper, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

const beamFrag = /* glsl */ `
${COMMON_UNIFORMS}
varying vec2 vUv;
void main(){
  float fall = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
  float vis = (0.28 + 0.72 * uMoonVisible) * (1.0 - uRain * 0.78);
  float a = fall * vis * 0.052;
  vec3 col = mix(uGlow, uMoonColor, 0.4);
  gl_FragColor = vec4(col * a, a);
}
`;

const andonFrag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
varying vec3 vWorld;
varying vec2 vUv;
void main(){
  float flicker = 0.92 + 0.08 * sin(uTime * 4.5) * sin(uTime * 2.9);
  float grad = 0.72 + 0.38 * sin(vUv.y * 3.14159);
  float rib = smoothstep(0.03, 0.055, abs(fract(vUv.y * 3.0) - 0.5));
  vec3 c = mix(vec3(0.28, 0.18, 0.1), vec3(1.55, 1.08, 0.58) * grad * flicker, rib);
  gl_FragColor = vec4(applyFog(c, vWorld), 1.0);
}
`;

export function createHouse(pixelRatio) {
  const group = new THREE.Group();
  group.position.set(HOUSE_POS.x, HOUSE_FLOOR_Y, HOUSE_POS.z);
  group.rotation.y = HOUSE_POS.rotY;
  group.updateMatrixWorld(true);

  const invMat = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const woodTex = createCedarWoodTexture();
  const plasterTex = createPlasterTexture();
  const tatamiTex = createTatamiTexture();
  const printTex = createNocturnePrintTexture();

  const lampLocal = new THREE.Vector3(-2.22, 0.48, -2.10);
  const lampWorld = lampLocal.clone().applyMatrix4(group.matrixWorld);

  // uMode: 0 = solid color, 1 = wood plank map, 2 = plaster map, 3 = non-bumped map (tatami / artwork)
  const makeMat = (color, { rough = 0.85, mode = 0, map = null, uvScale = 1.0, windowGlow = false, roofSnow = false } = {}) =>
    new THREE.ShaderMaterial({
      uniforms: {
        ...U,
        uColor: { value: new THREE.Color(color) },
        uLampPos: { value: lampWorld },
        uInvHouse: { value: invMat },
        uRough: { value: rough },
        uMode: { value: mode },
        uUvScale: { value: uvScale },
        uWindowGlow: { value: windowGlow ? 1 : 0 },
        uRoofSnow: { value: roofSnow ? 1 : 0 },
        uMap: { value: map || woodTex },
      },
      vertexShader: stdVert,
      fragmentShader: archFrag,
    });

  const plasterMat = makeMat('#dfd8ca', { rough: 0.92, mode: 2, map: plasterTex, uvScale: 2.2 });
  const extPlasterMat = makeMat('#cfc7b6', { rough: 0.94, mode: 2, map: plasterTex, uvScale: 2.2, roofSnow: true });
  const ceilingMat = makeMat('#a88d70', { rough: 0.82, mode: 1, map: woodTex, uvScale: 2.0 });
  const floorMat = makeMat('#e2cdb4', { rough: 0.36, mode: 1, map: woodTex, uvScale: 2.2, windowGlow: true });
  const cedarMat = makeMat('#855535', { rough: 0.72, mode: 1, map: woodTex, uvScale: 1.2, roofSnow: true });
  const darkCedarMat = makeMat('#533927', { rough: 0.68, mode: 1, map: woodTex, uvScale: 1.0 });
  const roofMat = makeMat('#424d5a', { rough: 0.78, roofSnow: true });
  const frameMat = makeMat('#ebe4d6', { rough: 0.62 });
  const chairMat = makeMat('#9c7350', { rough: 0.52, mode: 1, map: woodTex, uvScale: 0.8 });
  const cushionMat = makeMat('#dfd8c8', { rough: 0.92, mode: 2, map: plasterTex, uvScale: 4.0 });
  const vaseMat = makeMat('#6c8fa1', { rough: 0.20 });

  const addBox = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  // Stone foundation, waxed cedar plank floor & coffered ceiling
  addBox(W + 0.55, 1.45, D + 0.55, makeMat('#2b2e30', { rough: 0.94 }), 0, -0.78, 0);
  addBox(W, 0.12, D, floorMat, 0, -0.06, 0);
  addBox(W + 0.3, 0.14, D + 0.3, ceilingMat, 0, H + 0.07, 0);

  // Woven Tatami mat / igusa rug laid warmly in the reading & window corner
  const tatami = new THREE.Mesh(
    new THREE.BoxGeometry(2.65, 0.026, 3.35),
    makeMat('#ffffff', { rough: 0.86, mode: 3, map: tatamiTex, uvScale: 1.0, windowGlow: true })
  );
  tatami.position.set(-0.75, 0.013, -1.25);
  group.add(tatami);

  // Veranda deck (engawa) on +z entry side, wooden balustrade & entrance steps
  addBox(W + 0.45, 0.14, 1.72, darkCedarMat, 0, -.114, D / 2 + .86);
  addBox(2.4, .37, .51, cedarMat, 0, -.385, D / 2 + 1.926);
  addBox(2.34, .62, 1.26, darkCedarMat, 0, -.495, D / 2 + 1.24);
  addBox(2.4, .26, .50, cedarMat, 0, -.51, D / 2 + 2.43);
  // Veranda wooden side railings (leaving center steps wide open)
  for (const side of [-1, 1]) {
    const rx0 = side * 1.32, rx1 = side * (W / 2 + 0.15);
    const rw = Math.abs(rx1 - rx0);
    const rcx = (rx0 + rx1) / 2;
    addBox(rw, 0.065, 0.08, cedarMat, rcx, 0.82, D / 2 + 1.64);
    addBox(rw, 0.045, 0.05, cedarMat, rcx, 0.45, D / 2 + 1.64);
    for (const px of [rx0, rcx, rx1]) {
      addBox(0.07, 0.92, 0.07, darkCedarMat, px, 0.40, D / 2 + 1.64);
    }
  }

  // Walls (west -x, east +x, north window wall -z, south doorway wall +z)
  const wt = 0.2;
  addBox(wt, H, D, plasterMat, -W / 2, H / 2, 0);
  addBox(wt, H, D, plasterMat, W / 2, H / 2, 0);

  addBox(WIN.x0 + W / 2, H, wt, plasterMat, (-W / 2 + WIN.x0) / 2, H / 2, WIN.z);
  addBox(W / 2 - WIN.x1, H, wt, plasterMat, (W / 2 + WIN.x1) / 2, H / 2, WIN.z);
  addBox(WIN.x1 - WIN.x0, WIN.y0, wt, plasterMat, 0, WIN.y0 / 2, WIN.z);
  addBox(WIN.x1 - WIN.x0, H - WIN.y1, wt, plasterMat, 0, (H + WIN.y1) / 2, WIN.z);

  addBox(DOOR.x0 + W / 2, H, wt, extPlasterMat, (-W / 2 + DOOR.x0) / 2, H / 2, DOOR.z);
  addBox(W / 2 - DOOR.x1, H, wt, extPlasterMat, (W / 2 + DOOR.x1) / 2, H / 2, DOOR.z);
  addBox(DOOR.x1 - DOOR.x0, H - DOOR.y1, wt, extPlasterMat, 0, (H + DOOR.y1) / 2, DOOR.z);

  // Open Shōji translucent lattice door slid neatly beside the doorway!
  const shojiPanel = new THREE.Group();
  shojiPanel.position.set(DOOR.x1 + 0.56, DOOR.y1 / 2, DOOR.z + 0.13);
  const shojiScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.12, DOOR.y1 - 0.08),
    new THREE.ShaderMaterial({
      uniforms: { ...U, uLampPos: { value: lampWorld }, uInvHouse: { value: invMat } },
      vertexShader: stdVert,
      fragmentShader: shojiFrag,
      side: THREE.DoubleSide,
    })
  );
  shojiPanel.add(shojiScreen);
  for (let i = 0; i <= 4; i++){
    const bar = new THREE.Mesh(new THREE.BoxGeometry(i % 4 ? .017 : .045, DOOR.y1, .038), darkCedarMat);
    bar.position.set(-.56 + i * .28, 0, .014);
    shojiPanel.add(bar);
  }
  for (let i = 1; i < 8; i++){
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.12, .017, .042), darkCedarMat);
    rail.position.set(0, -DOOR.y1 / 2 + i * DOOR.y1 / 8, .016);
    shojiPanel.add(rail);
  }
  const sFrameTop = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.05, 0.05), darkCedarMat); sFrameTop.position.y = DOOR.y1 / 2 - 0.02;
  const sFrameBot = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.05), darkCedarMat); sFrameBot.position.y = -DOOR.y1 / 2 + 0.04;
  shojiPanel.add(sFrameTop, sFrameBot);
  group.add(shojiPanel);
  addBox(DOOR.x1 - DOOR.x0 + 1.4, 0.09, 0.24, darkCedarMat, 0.5, DOOR.y1 + 0.04, DOOR.z + 0.04);

  // Traditional Japanese Interior Carpentry: Baseboards, Nageshi tie-beams, Corner Pillars & Ceiling Battens!
  for (const side of [-1, 1]) {
    // Baseboards & Nageshi lintel along East/West walls
    addBox(0.045, 0.11, D - 0.1, darkCedarMat, side * (W / 2 - 0.10), 0.055, 0);
    addBox(0.05, 0.085, D - 0.1, darkCedarMat, side * (W / 2 - 0.10), 2.68, 0);
  }
  addBox(W - 0.1, 0.11, 0.045, darkCedarMat, 0, 0.055, WIN.z + 0.10);
  addBox(W - 0.1, 0.085, 0.05, darkCedarMat, 0, 2.72, WIN.z + 0.10);

  // Corner & mid-wall cedar posts + Saobuchi ceiling rafters
  for (const sx of [-W / 2 + 0.07, W / 2 - 0.07]) {
    for (const sz of [-D / 2 + 0.07, 0, D / 2 - 0.07]) {
      addBox(0.16, H + 0.1, 0.16, darkCedarMat, sx, H / 2, sz);
    }
  }
  for (const bz of [-2.2, -0.75, 0.75, 2.2]) addBox(W - 0.08, 0.13, 0.12, darkCedarMat, 0, H - 0.065, bz);
  for (const bx of [-1.8, -0.6, 0.6, 1.8]) addBox(0.05, 0.05, D - 0.1, cedarMat, bx, H - 0.025, 0);

  // Delicate Japanese Glass Wind Chime (Fūrin) hanging from the veranda eave!
  const furin = new THREE.Group();
  furin.position.set(-1.55, 2.52, D / 2 + 1.48);
  const bellGlass = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.72),
    new THREE.MeshBasicMaterial({ color: '#cbe4ee', transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  );
  const tanzaku = new THREE.Mesh(new THREE.PlaneGeometry(0.048, 0.22), makeMat('#f4efe2', { rough: 0.9 }));
  tanzaku.position.y = -0.22;
  furin.add(bellGlass, tanzaku);
  group.add(furin);

  // Framed Whistler / Hokusai Nocturne Artwork hung on the East interior wall!
  const frameX = W / 2 - 0.12, frameY = 1.68, frameZ = -0.45;
  const artFrame = new THREE.Group();
  artFrame.position.set(frameX, frameY, frameZ);
  artFrame.rotation.y = -Math.PI / 2;
  const backing = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.86, 0.035), darkCedarMat);
  const printMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.02, 0.76),
    makeMat('#ffffff', { rough: 0.75, mode: 3, map: printTex, uvScale: 1.0 })
  );
  printMesh.position.z = 0.02;
  artFrame.add(backing, printMesh);
  group.add(artFrame);

  // Low Cedar Sideboard / Bookshelf along the West wall with Hardcover Books & Ceramic Teacup!
  const sbX = -2.74, sbZ = 0.35;
  addBox(0.46, 0.04, 1.85, chairMat, sbX, 0.62, sbZ);
  addBox(0.44, 0.035, 1.80, chairMat, sbX, 0.26, sbZ);
  for (const oz of [-0.84, 0, 0.84]) addBox(0.42, 0.62, 0.04, darkCedarMat, sbX, 0.31, sbZ + oz);
  // Row of vertical & stacked hardcover books
  const bookColors = ['#2c4249', '#6e3b32', '#4a5842', '#8c7652', '#333b4c', '#7a5c43'];
  for (let b = 0; b < 9; b++) {
    const bh = 0.22 + (b % 3) * 0.03;
    const book = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, bh, 0.038),
      makeMat(bookColors[b % bookColors.length], { rough: 0.75 })
    );
    book.position.set(sbX + 0.02, 0.28 + bh / 2, sbZ - 0.55 + b * 0.046);
    if (b === 8) { book.rotation.x = 0.22; book.position.z += 0.04; }
    group.add(book);
  }
  // Stacked art folios & celadon teacup on top of sideboard
  addBox(0.28, 0.032, 0.36, makeMat('#dfd8c6', { rough: 0.8 }), sbX + 0.02, 0.656, sbZ - 0.38);
  addBox(0.25, 0.028, 0.32, makeMat('#32484d', { rough: 0.75 }), sbX + 0.01, 0.686, sbZ - 0.37);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.075, 14), vaseMat);
  cup.position.set(sbX + 0.04, 0.678, sbZ + 0.32);
  group.add(cup);

  // Picture Window Frame, Wooden Mullions, Deep Cedar Sill & Rain Glass
  const fw = 0.07;
  const ww = WIN.x1 - WIN.x0;
  const wh = WIN.y1 - WIN.y0;
  const wy = (WIN.y0 + WIN.y1) / 2;
  addBox(ww + 0.16, 0.09, 0.24, darkCedarMat, 0, WIN.y1 + 0.03, WIN.z + 0.02);
  addBox(ww + 0.12, fw, 0.12, frameMat, 0, WIN.y0, WIN.z + 0.02);
  addBox(ww + 0.12, fw, 0.12, frameMat, 0, WIN.y1, WIN.z + 0.02);
  addBox(fw, wh, 0.12, frameMat, WIN.x0, wy, WIN.z + 0.02);
  addBox(fw, wh, 0.12, frameMat, WIN.x1, wy, WIN.z + 0.02);
  addBox(fw * 0.65, wh, 0.07, frameMat, 0, wy, WIN.z + 0.02);
  addBox(ww, fw * 0.65, 0.07, frameMat, 0, wy + 0.2, WIN.z + 0.02);
  addBox(ww + 0.42, 0.065, 0.36, chairMat, 0, WIN.y0 - 0.03, WIN.z + 0.12);

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(ww, wh),
    new THREE.ShaderMaterial({
      uniforms: { ...U, uInvHouse: { value: invMat } },
      vertexShader: stdVert,
      fragmentShader: glassFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  glass.position.set(0, wy, WIN.z - 0.02);
  group.add(glass);

  // Sheer Pleated Linen Curtains with Wooden Rings on Rod
  for (const side of [-1, 1]) {
    const cg = new THREE.PlaneGeometry(1.14, 2.68, 28, 24);
    const cm = new THREE.ShaderMaterial({
      uniforms: { ...U, uSide: { value: side }, uLampPos: { value: lampWorld } },
      vertexShader: curtainVert,
      fragmentShader: curtainFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const curtain = new THREE.Mesh(cg, cm);
    curtain.position.set(side * 1.72, 1.76, WIN.z + 0.42);
    group.add(curtain);
  }
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, ww + 1.55, 10), darkCedarMat);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(0, 3.10, WIN.z + 0.42);
  group.add(rod);

  // Handcrafted Spindle-Back Wooden Chair with Tapered Legs & Woven Linen Cushion!
  const chair = new THREE.Group();
  for (const [x, z, tiltX, tiltZ] of [
    [-0.21, -0.20, 0.05, 0.05], [0.21, -0.20, 0.05, -0.05],
    [-0.21, 0.20, -0.06, 0.05], [0.21, 0.20, -0.06, -0.05],
  ]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.016, 0.47, 8), chairMat);
    m.position.set(x, 0.23, z);
    m.rotation.set(tiltX, 0, tiltZ);
    chair.add(m);
  }
  const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.042, 0.50), chairMat);
  cSeat.position.y = 0.465;
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.038, 0.43), cushionMat);
  cushion.position.y = 0.50;
  chair.add(cSeat, cushion);
  // Curved backrest stiles, spindles & crest rail
  for (const x of [-0.21, 0.21]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.54, 8), chairMat);
    p.position.set(x, 0.74, 0.21);
    p.rotation.x = 0.08;
    chair.add(p);
  }
  for (const sx of [-0.12, -0.04, 0.04, 0.12]) {
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.46, 6), chairMat);
    sp.position.set(sx, 0.72, 0.21);
    sp.rotation.x = 0.08;
    chair.add(sp);
  }
  const crestRail = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.065, 0.028), chairMat);
  crestRail.position.set(0, 0.98, 0.23);
  crestRail.rotation.x = 0.08;
  chair.add(crestRail);
  chair.position.set(0.75, 0, -1.55);
  chair.rotation.y = 0.35;
  group.add(chair);

  // Round Turned-Pedestal Cedar Side Table, Celadon Vase & 3D Sculpted Daisies
  const tPos = [-1.75, 0, -2.55];
  const tblTop = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.36, 0.038, 28), chairMat);
  tblTop.position.set(tPos[0], 0.68, tPos[2]);
  const tblBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.04, 20), chairMat);
  tblBase.position.set(tPos[0], 0.02, tPos[2]);
  const tblLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.048, 0.66, 12), chairMat);
  tblLeg.position.set(tPos[0], 0.34, tPos[2]);
  group.add(tblTop, tblBase, tblLeg);

  const vasePts = [];
  for (let i = 0; i <= 14; i++) {
    const y = i / 14;
    vasePts.push(new THREE.Vector2(0.048 + Math.sin(y * Math.PI) * 0.058 - y * 0.018, y * 0.25));
  }
  const vase = new THREE.Mesh(new THREE.LatheGeometry(vasePts, 24), vaseMat);
  vase.position.set(tPos[0] + 0.06, 0.698, tPos[2] + 0.03);
  group.add(vase);

  const stemMat = makeMat('#3a5c24', { rough: 0.8 });
  const petalMat = makeMat('#faf6ee', { rough: 0.6 });
  const heartMat = makeMat('#eab428', { rough: 0.7 });
  [[-0.03, 0.34, 0.02, 0.14], [0.04, 0.39, -0.02, -0.12], [0.01, 0.31, 0.05, 0.22]].forEach(([ox, h, oz, tilt]) => {
    const dg = new THREE.Group();
    dg.position.set(tPos[0] + 0.06 + ox, 0.78, tPos[2] + 0.03 + oz);
    dg.rotation.z = tilt;
    dg.rotation.x = tilt * 0.7;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.006, h, 5), stemMat);
    stem.position.y = h / 2;
    dg.add(stem);
    const head = new THREE.Group();
    head.position.y = h;
    head.rotation.x = 0.45;
    const heart = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), heartMat);
    heart.scale.y = 0.55;
    head.add(heart);
    const pGeo = new THREE.SphereGeometry(0.018, 6, 5);
    pGeo.scale(0.45, 0.22, 1.7);
    for (let p = 0; p < 11; p++) {
      const a = (p / 11) * Math.PI * 2;
      const pm = new THREE.Mesh(pGeo, petalMat);
      pm.position.set(Math.sin(a) * 0.038, 0, Math.cos(a) * 0.038);
      pm.rotation.y = a;
      head.add(pm);
    }
    dg.add(head);
    group.add(dg);
  });

  // Cozy Japanese Washi Paper Floor Lamp (Andon)
  const andonGroup = new THREE.Group();
  andonGroup.position.set(lampLocal.x, 0, lampLocal.z);
  const andonBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.32), darkCedarMat);
  andonBase.position.y = 0.025;
  const andonTop = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.03, 0.30), darkCedarMat);
  andonTop.position.y = 0.54;
  const andonCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.46, 0.24),
    new THREE.ShaderMaterial({ uniforms: { ...U, uInvHouse: { value: invMat } }, vertexShader: stdVert, fragmentShader: andonFrag })
  );
  andonCore.position.y = 0.29;
  andonGroup.add(andonBase, andonTop, andonCore);
  for (const sx of [-0.13, 0.13]) {
    for (const sz of [-0.13, 0.13]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.54, 0.022), darkCedarMat);
      st.position.set(sx, 0.28, sz);
      andonGroup.add(st);
    }
  }
  group.add(andonGroup);

  const { vinyl, label, stamp } = dressAtelier({
    group, box: addBox, cedar: cedarMat, dark: darkCedarMat, plaster: extPlasterMat,
    tile: roofMat, paper: andonCore.material, height: H,
    brass: makeMat('#c7955e', { rough: .27 }),
    indigo: makeMat('#27354a', { rough: .28 }),
    washi: makeMat('#d7c595', { rough: .83 }),
  });
  batchAtelier(group, new Set([vinyl, label, stamp, tanzaku]));

  // Volumetric shaft of moonlight/sunlight streaming in through the window
  const beamGeo = new THREE.BufferGeometry();
  const beamVerts = new Float32Array([
    WIN.x0, WIN.y1, WIN.z + 0.05,
    WIN.x1, WIN.y1, WIN.z + 0.05,
    WIN.x1, WIN.y0, WIN.z + 0.05,
    WIN.x0, WIN.y0, WIN.z + 0.05,
    WIN.x0 + 0.3, 0.02, WIN.z + 4.4,
    WIN.x1 + 0.3, 0.02, WIN.z + 4.4,
    WIN.x1 + 0.3, 0.02, WIN.z + 2.2,
    WIN.x0 + 0.3, 0.02, WIN.z + 2.2,
  ]);
  beamGeo.setAttribute('position', new THREE.BufferAttribute(beamVerts, 3));
  beamGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1], 2));
  beamGeo.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  const beam = new THREE.Mesh(
    beamGeo,
    new THREE.ShaderMaterial({
      uniforms: { ...U },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: beamFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  group.add(beam);

  // Floating golden dust motes inside the room
  const DN = 280;
  const dPos = new Float32Array(DN * 3);
  const dSeed = new Float32Array(DN * 3);
  for (let i = 0; i < DN; i++) {
    dPos.set([(Math.random() - 0.5) * (W - 0.8), 0.25 + Math.random() * (H - 0.6), (Math.random() - 0.5) * (D - 0.8)], i * 3);
    dSeed.set([Math.random(), Math.random(), Math.random()], i * 3);
  }
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute('aSeed', new THREE.BufferAttribute(dSeed, 3));
  const dust = new THREE.Points(
    dGeo,
    new THREE.ShaderMaterial({
      uniforms: { ...U, uPR: { value: pixelRatio } },
      vertexShader: `
        uniform float uTime, uPR;
        attribute vec3 aSeed;
        varying float vA;
        void main(){
          vec3 p = position;
          p.x += sin(uTime * 0.25 + aSeed.x * 20.0) * 0.22;
          p.y += sin(uTime * 0.18 + aSeed.y * 20.0) * 0.16;
          p.z += cos(uTime * 0.22 + aSeed.z * 20.0) * 0.22;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (0.018 + aSeed.x * 0.025) * 320.0 * uPR / max(-mv.z, 0.3);
          vA = 0.45 + 0.55 * sin(uTime * 0.8 + aSeed.y * 30.0);
        }`,
      fragmentShader: `
        uniform vec3 uGlow;
        varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * vA * 0.42;
          gl_FragColor = vec4((uGlow * 0.7 + vec3(1.0, 0.85, 0.55) * 0.5) * a, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  group.add(dust);

  // ---- Coordinate conversion & physical walkability helpers
  const tmpL = new THREE.Vector3();
  function toWorld(lx, ly, lz) {
    return new THREE.Vector3(lx, ly, lz).applyMatrix4(group.matrixWorld);
  }
  const chairWorld = toWorld(0.75, 0.95, -1.55);
  const windowLookWorld = toWorld(-0.4, 1.35, -16.0);

  function getFloorHeight(x, z) {
    tmpL.set(x, HOUSE_FLOOR_Y, z).applyMatrix4(invMat);
    const lx = tmpL.x, lz = tmpL.z;
    if (Math.abs(lx) < W / 2 + 0.15 && Math.abs(lz) < D / 2 + 0.15) return HOUSE_FLOOR_Y;
    if (Math.abs(lx) < W / 2 + 0.25 && lz >= D / 2 && lz <= D / 2 + 1.72) return HOUSE_FLOOR_Y - 0.02;
    if (Math.abs(lx) < 1.25 && lz > D / 2 + 1.72 && lz <= D / 2 + 2.75) {
      const f = (lz - (D / 2 + 1.72)) / 1.03;
      const groundY = terrainHeight(x, z);
      return HOUSE_FLOOR_Y * (1 - f) + groundY * f;
    }
    return null;
  }

  function resolveCollision(pos, radius = 0.42) {
    tmpL.copy(pos).applyMatrix4(invMat);
    const lx = tmpL.x, ly = tmpL.y, lz = tmpL.z;
    if (ly < -0.5 || ly > H + 1.2) return false;
    if (Math.abs(lx) > W / 2 + 1.4 || Math.abs(lz) > D / 2 + 2.5) return false;

    const hw = W / 2, hd = D / 2;
    const t = 0.14 + radius;
    let moved = false;

    const pushOutRect = (x0, x1, z0, z1) => {
      if (tmpL.x > x0 && tmpL.x < x1 && tmpL.z > z0 && tmpL.z < z1) {
        const dL = tmpL.x - x0, dR = x1 - tmpL.x, dF = tmpL.z - z0, dB = z1 - tmpL.z;
        const m = Math.min(dL, dR, dF, dB);
        if (m === dL) tmpL.x = x0;
        else if (m === dR) tmpL.x = x1;
        else if (m === dF) tmpL.z = z0;
        else tmpL.z = z1;
        moved = true;
      }
    };

    pushOutRect(-hw - t, -hw + t, -hd - t, hd + t);
    pushOutRect(hw - t, hw + t, -hd - t, hd + t);
    pushOutRect(-hw - t, hw + t, -hd - t, -hd + t);
    pushOutRect(-hw - t, DOOR.x0 + radius * 0.5, hd - t, hd + t);
    pushOutRect(DOOR.x1 - radius * 0.5, hw + t, hd - t, hd + t);

    // The centre of the veranda stays clear all the way up the two steps.
    if (ly < 2.55) {
      pushOutRect(-3.34-radius, -1.28+radius, 4.985-radius, 5.102+radius);
      pushOutRect(1.28-radius, 3.34+radius, 4.985-radius, 5.102+radius);
      for (const sign of [-1, 1]) {
        const x = sign * 3.17;
        pushOutRect(x-.12-radius, x+.12+radius, hd-radius, 5.12+radius);
      }
    }
    if (ly < 2.65 && Math.abs(lx) < hw && Math.abs(lz) < hd) {
      // Chair, pedestal table, floor lamp, low bookshelf and record cabinet.
      pushOutRect(.44-radius, 1.06+radius, -1.85-radius, -1.22+radius);
      pushOutRect(-2.12-radius, -1.37+radius, -2.92-radius, -2.18+radius);
      pushOutRect(-2.39-radius, -2.05+radius, -2.27-radius, -1.92+radius);
      pushOutRect(-3.04-radius, -2.49+radius, -.58-radius, 1.28+radius);
      pushOutRect(2.23-radius, 3.03+radius, -1.53-radius, .435+radius);
    }
    if (moved) pos.copy(tmpL).applyMatrix4(group.matrixWorld);
    return moved;
  }

  onLayers(group, SHADOW, MIRROR);

  return {
    group,
    toWorld,
    chairWorld,
    windowLookWorld,
    getFloorHeight,
    resolveCollision,
    update(elapsed, mood) {
      vinyl.rotation.y = -elapsed * (Math.PI * 10 / 9); // 33 1/3 rpm
      tanzaku.rotation.z = Math.sin(elapsed * 1.9) * (0.14 + mood.wind * 0.35);
      tanzaku.rotation.x = Math.cos(elapsed * 1.4) * (0.08 + mood.wind * 0.2);
    },
    isInside(pos) {
      tmpL.copy(pos).applyMatrix4(invMat);
      return Math.abs(tmpL.x) < W / 2 && Math.abs(tmpL.z) < D / 2 && tmpL.y > -0.2 && tmpL.y < H + 0.4;
    },
  };
}
