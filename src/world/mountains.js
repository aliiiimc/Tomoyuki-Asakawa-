import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { U } from '../engine/uniforms.js';
import { COMMON_UNIFORMS, NOISE, SKY, FOG } from '../gl/chunks.js';

// The far shore. Two eroded ranges hold the bay like a pair of hands; they
// part at the bearing of the moon so that the path of light still runs to an
// open horizon. To the left of it, alone, the cone Hokusai put behind his wave.
//
// The relief is computed once on the GPU into a polar map around the island
// (height, normal, gullies), then drawn as one displaced ring.
const R0 = 2300, R1 = 9900, PEAK = 1800;
export const FUJI = { azimuth: -26.5, distance: 7700, height: 1390 };

const quadVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const POLAR = /* glsl */ `
const float R0 = ${R0.toFixed(1)}, R1 = ${R1.toFixed(1)};
vec2 polarUV(vec2 p){ return vec2(atan(p.x, -p.y) * 0.15915494 + 0.5, (length(p) - R0) / (R1 - R0)); }
vec2 polarPos(vec2 uv){ float a = (uv.x - 0.5) * 6.28318531; return (R0 + (R1 - R0) * uv.y) * vec2(sin(a), -cos(a)); }
`;

const heightFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
${NOISE}
${POLAR}
vec2 fujiAt(){ float a = radians(${FUJI.azimuth.toFixed(1)}); return ${FUJI.distance.toFixed(1)} * vec2(sin(a), -cos(a)); }

float ridged(vec2 p){
  // Each finer crest is allowed to grow mostly along the coarser ones.
  float sum = 0.0, amp = 0.56, keep = 1.0;
  mat2 turn = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 6; i++){
    float n = 1.0 - abs(2.0 * vnoise(p) - 1.0);
    n *= n;
    sum += n * amp * keep;
    keep = clamp(n * 1.55, 0.0, 1.0);
    amp *= 0.47;
    p = turn * p + 11.3;
  }
  return sum;
}
float landform(vec2 p){
  float r = length(p), az = degrees(atan(p.x, -p.y));
  vec2 warp = vec2(fbm3(p * 0.00042 + 3.0), fbm3(p * 0.00042 + 27.0)) - 0.45;
  vec2 q = p + warp * 1500.0;
  float side = smoothstep(37.0, 80.0, abs(az + 3.0));
  float centre = 4750.0 + 1150.0 * (vnoise(vec2(az * 0.043, 3.7)) - 0.5) - 420.0 * side;
  float wide = mix(900.0, 1450.0, side);
  float bell = exp(-pow((r - centre) / wide, 2.0));
  float h = bell * side * (ridged(q * 0.00039) * 1500.0 + 120.0);
  // Foothills reaching into the water, and pale far islands near the opening.
  h = max(h, side * exp(-pow((r - centre + 1350.0) / 620.0, 2.0)) * ridged(q * 0.00105 + 5.0) * 440.0);
  float gate = smoothstep(13.0, 24.0, abs(az + 3.0));
  h = max(h, gate * exp(-pow((r - 8300.0) / 700.0, 2.0)) * (ridged(q * 0.0008 + 9.0) * 520.0));
  // The cone: a long concave flank, steepening until the broken rim.
  vec2 f = p - fujiAt();
  float d = length(f), ang = atan(f.y, f.x);
  float rim = 215.0 + 26.0 * sin(ang * 3.0 + 1.0) + 17.0 * sin(ang * 7.0);
  float cone = ${FUJI.height.toFixed(1)} * exp(-max(d - rim, 0.0) / 1130.0) * (1.0 - smoothstep(2300.0, 3900.0, d));
  cone -= 60.0 * (1.0 - smoothstep(0.0, rim, d)) - 16.0 * sin(ang * 5.0 + 0.6) * exp(-pow((d - rim) / 130.0, 2.0));
  float blend = max(120.0 - abs(h - cone), 0.0) / 120.0;
  return max(h, cone) + blend * blend * 30.0 - 74.0;
}
// Gullies: stripes that follow the fall line, blended between jittered cells,
// each octave bending into the one before it (after C. John and R. Johansen).
vec3 gullies(vec2 p, vec2 dir){
  vec2 c = floor(p), f = fract(p);
  vec3 sum = vec3(0.0);
  float w = 0.0;
  for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++){
    vec2 o = vec2(float(i), float(j));
    vec2 v = f - o - (hash22(c + o) - 0.5) * 0.9;
    float k = exp(-2.0 * dot(v, v));
    float a = dot(v, dir) * 6.2831853;
    sum += k * vec3(cos(a), -sin(a) * dir);
    w += k;
  }
  return sum / w;
}
void main(){
  vec2 p = polarPos(vUv);
  float h = landform(p);
  const float e = 26.0;
  vec2 g = vec2(landform(p + vec2(e, 0.0)) - h, landform(p + vec2(0.0, e)) - h) / e;
  float steep = length(g);
  float strength = smoothstep(0.10, 0.62, steep) * smoothstep(-30.0, 190.0, h);
  vec2 across = vec2(g.y, -g.x) / max(steep, 0.08);
  float amp = 74.0, freq = 1.0 / 470.0, cavity = 0.0, weight = 0.5;
  vec2 bend = vec2(0.0);
  for (int i = 0; i < 5; i++){
    vec2 dir = across + vec2(bend.y, -bend.x) * 0.62;
    vec3 k = gullies(p * freq, dir * min(1.0, 1.2 / max(length(dir), 0.1)));
    h += (k.x - 0.35) * amp * strength;
    cavity += k.x * weight;
    bend += k.yz * weight;
    amp *= 0.46;
    weight *= 0.62;
    freq *= 2.06;
  }
  gl_FragColor = vec4(h, cavity * strength, 0.0, 1.0);
}
`;

const reliefFrag = /* glsl */ `
precision highp float;
uniform sampler2D uHeight;
uniform vec2 uSize;
${POLAR}
varying vec2 vUv;
vec2 at(ivec2 i){
  ivec2 s = ivec2(uSize);
  return texelFetch(uHeight, ivec2((i.x + s.x) % s.x, clamp(i.y, 0, s.y - 1)), 0).rg;
}
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 here = at(c);
  float r = R0 + (R1 - R0) * vUv.y;
  float da = 6.2831853 * r / uSize.x, dr = (R1 - R0) / uSize.y;
  float gA = (at(c + ivec2(1, 0)).x - at(c - ivec2(1, 0)).x) / (2.0 * da);
  float gR = (at(c + ivec2(0, 1)).x - at(c - ivec2(0, 1)).x) / (2.0 * dr);
  float a = (vUv.x - 0.5) * 6.2831853;
  vec2 out2 = vec2(sin(a), -cos(a)), along = vec2(cos(a), sin(a));
  vec2 g = gR * out2 + gA * along;
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  gl_FragColor = vec4(here.x / ${PEAK.toFixed(1)}, n.x, n.z, here.y);
}
`;

const vert = /* glsl */ `
uniform sampler2D uRelief;
varying vec3 vWorld;
varying vec2 vMap;
void main(){
  vMap = uv;
  float h = texture2D(uRelief, uv).r * ${PEAK.toFixed(1)};
  vWorld = vec3(position.x, h, position.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

const frag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${POLAR}
uniform sampler2D uRelief;
varying vec3 vWorld;
varying vec2 vMap;
void main(){
  if (vWorld.y < -22.0) discard;
  vec4 m = texture2D(uRelief, vMap);
  vec3 N = vec3(m.g, 0.0, m.b);
  N.y = sqrt(max(1.0 - dot(N, N), 0.02));
  vec2 p = vWorld.xz;
  float grain = vnoise(p * 0.071 + vWorld.y * 0.04), broad = fbm3(p * 0.0062);
  vec2 crag = vec2(vnoise(p * 0.031 + 5.0) - 0.5, vnoise(p * 0.031 + 31.0) - 0.5) + 0.55 * vec2(vnoise(p * 0.083) - 0.5, grain - 0.5);
  float rocky = 1.0 - smoothstep(0.62, 0.90, N.y);
  N = normalize(N + vec3(crag.x, 0.0, crag.y) * (0.20 + 0.50 * rocky));

  // The painter's licence: the light is brought round to the side, so the
  // ranges keep their folds even when the moon stands right behind them.
  vec3 L = normalize(mix(uMoonDir, vec3(uMoonDir.x < 0.2 ? 0.80 : -0.80, 0.50, 0.26), 0.62));
  float ndl = dot(N, L);
  float shade = 1.0;
  float rise = L.y / length(L.xz), step0 = 95.0;
  vec2 way = normalize(L.xz);
  for (int i = 0; i < 7; i++){
    vec2 q = p + way * step0;
    float h = textureLod(uRelief, polarUV(q), 1.0).r * ${PEAK.toFixed(1)};
    shade = min(shade, 1.0 - smoothstep(-8.0, 0.055 * step0, h - vWorld.y - rise * step0));
    step0 *= 1.62;
  }

  float cavity = m.a;
  float alt = vWorld.y + 190.0 * (broad - 0.45) + 60.0 * cavity;
  vec3 forest = mix(vec3(0.030, 0.066, 0.044), vec3(0.070, 0.112, 0.050), broad) * (0.75 + 0.5 * grain);
  vec3 heath = mix(vec3(0.150, 0.150, 0.085), vec3(0.190, 0.140, 0.090), grain);
  vec3 rock = mix(vec3(0.085, 0.092, 0.112), vec3(0.235, 0.225, 0.225), 0.55 * grain + 0.45 * broad);
  vec3 col = mix(forest, heath, smoothstep(150.0, 430.0, alt));
  col = mix(col, rock, max(rocky, smoothstep(430.0, 640.0, alt)));
  // Snow stays on the ledges and in the couloirs, and slides off the walls.
  float line = mix(690.0, 60.0, uSnow);
  float snow = smoothstep(line - 130.0, line + 210.0, alt - 260.0 * cavity * 0.5) * smoothstep(0.42, 0.70, N.y + 0.13 * (0.5 - cavity));
  col = mix(col, vec3(0.80, 0.86, 0.95), snow);

  float cloudVeil = 1.0 - uCloudCover * 0.46 * (1.0 - uCloudBreak);
  vec3 source = (uMoonColor * 0.55 + uGlow * 0.50) * (0.40 + 0.85 * uMoonVisible) * uSunPower * cloudVeil;
  float lit = smoothstep(-0.12, 0.95, ndl) * (0.10 + 0.90 * shade);
  vec3 ambient = mix(uSkyHorizon * 0.30 + uSkyMid * 0.18, uSkyTop * 0.72 + uSkyMid * 0.36, N.y * 0.5 + 0.5) * (0.78 + 0.22 * cavity);
  col = col * (ambient + source * lit * 1.25);

  // Air: a thin veil that grows with distance, and a sea of mist lying on the
  // water which the ridges rise out of.
  vec3 dv = vWorld - cameraPosition;
  float dist = length(dv);
  vec3 dir = dv / dist;
  float thick = uFogDensity / 0.0012;
  float veil = 1.0 - exp(-dist * 0.000044 * (0.35 + 0.65 * thick));
  float swirl = fbm3(p * 0.00092 + vec2(uCloudTime * 0.010, 0.0)) + 0.35 * vnoise(p * 0.0038 - uCloudTime * 0.021);
  float layer = exp(-max(vWorld.y, 0.0) / mix(58.0, 225.0, swirl));
  float mist = 1.0 - exp(-dist * 0.00024 * layer * (0.55 + 0.45 * thick));
  vec3 air = skyGradient(normalize(vec3(dir.x, max(dir.y * 0.45, 0.004), dir.z)));
  // Distance is blue before it is pale.
  col = mix(col, mix(air, uSkyMid * 0.80 + uSkyTop * 0.25, 0.45), veil);
  col = mix(col, air * 1.03, clamp(mist, 0.0, 1.0));
  // Low cloud hides the summits when the sky is closed.
  float ceiling = smoothstep(0.76, 1.0, uCloudCover) * (1.0 - uCloudBreak) * smoothstep(330.0, 800.0, vWorld.y + 260.0 * (swirl - 0.6));
  col = mix(col, mix(air, uSkyTop, 0.35) * (1.0 - 0.4 * uCloudDark), ceiling * 0.93);
  gl_FragColor = vec4(col, 1.0);
}
`;

function ringGeometry(sectors, rings) {
  const positions = new Float32Array((sectors + 1) * (rings + 1) * 3);
  const uvs = new Float32Array((sectors + 1) * (rings + 1) * 2);
  const index = new Uint32Array(sectors * rings * 6);
  for (let j = 0, k = 0; j <= rings; j++) {
    // Triangles are spent on the slopes that face the island.
    const v = Math.pow(j / rings, 1.25), r = R0 + (R1 - R0) * v;
    for (let i = 0; i <= sectors; i++, k++) {
      const u = i / sectors, a = (u - 0.5) * Math.PI * 2;
      positions[3 * k] = Math.sin(a) * r;
      positions[3 * k + 2] = -Math.cos(a) * r;
      uvs[2 * k] = u;
      uvs[2 * k + 1] = v;
    }
  }
  for (let j = 0, k = 0; j < rings; j++) {
    for (let i = 0; i < sectors; i++) {
      const a = j * (sectors + 1) + i, b = a + sectors + 1;
      index[k++] = a; index[k++] = a + 1; index[k++] = b;
      index[k++] = b; index[k++] = a + 1; index[k++] = b + 1;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export function createMountains(renderer, { lowPower = false } = {}) {
  const w = lowPower ? 2048 : 4096, h = lowPower ? 320 : 640;
  const raw = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  });
  const relief = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping,
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: lowPower ? 1 : 4,
  });
  const bake = new FullScreenQuad();
  const passes = [
    [new THREE.ShaderMaterial({ vertexShader: quadVert, fragmentShader: heightFrag, depthTest: false }), raw],
    [new THREE.ShaderMaterial({
      uniforms: { uHeight: { value: raw.texture }, uSize: { value: new THREE.Vector2(w, h) } },
      vertexShader: quadVert, fragmentShader: reliefFrag, depthTest: false,
    }), relief],
  ];
  for (const [material, target] of passes) {
    bake.material = material;
    renderer.setRenderTarget(target);
    bake.render(renderer);
    material.dispose();
  }
  renderer.setRenderTarget(null);
  raw.dispose();
  bake.dispose();

  const mesh = new THREE.Mesh(
    ringGeometry(lowPower ? 720 : 1440, lowPower ? 60 : 104),
    new THREE.ShaderMaterial({
      uniforms: { ...U, uRelief: { value: relief.texture } },
      vertexShader: vert,
      fragmentShader: frag,
      side: THREE.DoubleSide,
    })
  );
  mesh.name = 'Tide • far ranges';
  mesh.frustumCulled = false;
  return mesh;
}
