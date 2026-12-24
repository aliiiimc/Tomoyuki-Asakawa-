import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { U } from '../engine/uniforms.js';
import { DOME } from '../gl/chunks.js';

// Ray-marched cumulus and high cirrus, integrated into one panoramic map of
// the sky. The dome and the sea both read it, so a cloud and its reflection
// are always the same cloud. A band of the map is refreshed every frame and
// blended with what was there: the jitter of the march melts into soft vapour.
//
// Stored premultiplied, without any colour, so a change of mood is immediate:
//   R direct light · G sky light from above · B distance haze · A transmittance

const quadVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const noiseFrag = /* glsl */ `
uniform float uZ;
varying vec2 vUv;
vec3 h33(vec3 p, float n){
  p = mod(p, n);
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453);
}
float worley(vec3 p, float n){
  p *= n;
  vec3 c = floor(p), f = fract(p);
  float d = 1.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 v = o + h33(c + o, n) - f;
    d = min(d, dot(v, v));
  }
  return 1.0 - sqrt(d);
}
float perlin(vec3 p, float n){
  p *= n;
  vec3 c = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float r = 0.0;
  for (int i = 0; i < 8; i++){
    vec3 o = vec3(float(i & 1), float((i >> 1) & 1), float((i >> 2) & 1));
    vec3 w = mix(1.0 - u, u, o);
    r += w.x * w.y * w.z * dot(h33(c + o, n) * 2.0 - 1.0, f - o);
  }
  return r;
}
void main(){
  vec3 p = vec3(vUv, uZ);
  float w1 = worley(p, 4.0), w2 = worley(p, 8.0), w3 = worley(p, 16.0);
  float pn = 0.0, a = 1.0;
  for (float n = 4.0; n < 33.0; n *= 2.0){ pn += a * perlin(p, n); a *= 0.5; }
  pn = clamp(pn * 0.62 + 0.5, 0.0, 1.0);
  // Perlin gives long connected bands, Worley the cauliflower domes.
  float billow = clamp(w1 * 0.625 + w2 * 0.25 + w3 * 0.125, 0.0, 1.0);
  float shape = clamp((pn - (billow - 1.0)) / (2.0 - billow), 0.0, 1.0);
  gl_FragColor = vec4(shape, w1, w2, w3);
}
`;

const cloudFrag = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uNoise;
uniform float uCloudTime, uCloudCover, uCloudBreak, uJitter;
uniform vec3 uMoonDir, uEye;
varying vec2 vUv;
${DOME}
const float RADIUS = 1.1e6, BASE = 880.0, TOP = 4300.0, SIGMA = 0.0135;

float shell(float y, float h){
  float b = y * RADIUS;
  return sqrt(b * b + 2.0 * RADIUS * h + h * h) - b;
}
float sill, tall;
vec3 drift;
float density(vec3 p, float h, bool fine){
  vec3 q = p + drift;
  // Whole weather systems, tens of kilometres across, open and close the sky.
  float system = texture(uNoise, vec3(q.xz / 41000.0, 0.31)).r;
  float cell = texture(uNoise, vec3(q.xz / 13500.0, 0.67)).r;
  float m = (cell * 0.56 + system * 0.44 - sill) * 4.4;
  if (m <= 0.0) return 0.0;
  // Every cumulus stands on the same flat base; the wider it is, the higher
  // its towers climb.
  float crown = 0.08 + 0.92 * min(pow(m, 0.72), 1.0) * tall;
  float d = min(m * 1.5, 1.0) * smoothstep(0.0, 0.05, h) * clamp((crown - h) * 2.0, 0.0, 1.0);
  float shape = texture(uNoise, q / vec3(5200.0, 4300.0, 5200.0)).r;
  d += (shape - 0.71) * 3.1 * smoothstep(0.0, 0.3, d);
  if (d <= 0.0 || !fine) return clamp(d * 1.4, 0.0, 1.0);
  // Lobes on the towers, florets on the lobes.
  vec3 e = texture(uNoise, q / 2300.0 + vec3(0.0, -uCloudTime * 0.003, 0.0)).gba;
  vec3 g = texture(uNoise, q / 610.0 + vec3(0.0, -uCloudTime * 0.009, 0.0)).gba;
  float lace = dot(e, vec3(0.44, 0.24, 0.10)) + dot(g, vec3(0.13, 0.09, 0.0));
  // Wispy underneath, crisp and cellular at the crown.
  lace = mix(1.0 - lace, lace, clamp(h * 5.0, 0.0, 1.0));
  return clamp((d - (1.0 - lace) * 0.92 * (1.0 - d * 0.55)) * 3.2, 0.0, 1.0);
}
float hg(float c, float g){ return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main(){
  vec3 d = domeDir(vUv);
  float c = dot(d, uMoonDir);
  drift = vec3(uCloudTime * 17.0 + uEye.x, 0.0, uCloudTime * 5.0 + uEye.z);
  sill = mix(0.86, 0.47, uCloudCover);
  sill -= 0.14 * smoothstep(0.72, 0.95, uCloudCover);
  sill += 0.16 * uCloudBreak * smoothstep(0.86, 0.995, c);
  // Fair-weather skies stay open just over the sea: light must reach it.
  sill += 0.035 * (1.0 - smoothstep(0.02, 0.12, d.y)) * (1.0 - smoothstep(0.5, 0.9, uCloudCover));
  tall = mix(0.62, 1.0, smoothstep(0.15, 0.6, uCloudCover));
  float t0 = shell(d.y, BASE), t1 = min(shell(d.y, TOP), t0 + 15000.0);
  float dt = (t1 - t0) / float(STEPS);
  float t = t0 + dt * fract(ign(gl_FragCoord.xy) + uJitter);
  vec3 L = normalize(vec3(uMoonDir.x, max(uMoonDir.y, 0.16), uMoonDir.z));
  // A narrow silver lobe near the source, and a broad one for the whole sky.
  float phase = 0.32 * min(hg(c, 0.80), 9.0) + 0.52 * hg(c, 0.36) + 0.42;
  float T = 1.0;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < STEPS; i++){
    vec3 p = d * t;
    float h = (p.y + dot(p.xz, p.xz) / (2.0 * RADIUS) - BASE) / (TOP - BASE);
    float dn = density(p, h, true);
    if (dn > 0.01){
      float tau = 0.0, s = 70.0;
      for (int j = 0; j < LIGHT_STEPS; j++){
        vec3 q = p + L * s;
        float hh = (q.y + dot(q.xz, q.xz) / (2.0 * RADIUS) - BASE) / (TOP - BASE);
        if (hh > 1.0) break;
        tau += density(q, hh, false) * s * 0.36;
        s *= 1.9;
      }
      tau *= SIGMA;
      // Second, wider exponential: light that has bounced around inside.
      float light = exp(-tau) * phase + 0.46 * exp(-tau * 0.14);
      light *= 1.0 - 0.55 * exp(-dn * 5.0) * (1.0 - smoothstep(0.4, 0.95, c));
      float a = 1.0 - exp(-dn * SIGMA * dt);
      float haze = 1.0 - exp(-pow(t / 24000.0, 1.6));
      sum += T * a * vec3(light * (1.0 - haze), clamp(0.25 + h * 0.95, 0.0, 1.0), haze);
      T *= 1.0 - a;
      if (T < 0.015) { T = 0.0; break; }
    }
    t += dt;
  }
  // Ice crystals combed by the high wind, far above the cumulus.
  vec2 hi = d.xz / (d.y + 0.07) * 0.21 + drift.xz * 0.00001;
  float warp = texture(uNoise, vec3(hi * 0.61, 0.13)).r;
  float streak = texture(uNoise, vec3(hi * vec2(0.92, 2.7) + warp * 0.31, 0.72)).r;
  float comb = texture(uNoise, vec3(hi * vec2(2.7, 9.5) + warp * 0.75, 0.46)).r;
  float ice = smoothstep(0.55, 0.92, streak * 0.60 + comb * 0.44) * smoothstep(0.02, 0.22, d.y);
  ice *= 0.30 * smoothstep(0.03, 0.42, uCloudCover);
  sum += T * ice * vec3(0.30 * min(phase, 2.6) + 0.35, 0.8, 0.0);
  T *= 1.0 - ice * 0.72;
  gl_FragColor = vec4(sum, T);
}
`;

export function createClouds(renderer, { lowPower = false } = {}) {
  const size = lowPower ? 48 : 64;
  const noise = new THREE.WebGL3DRenderTarget(size, size, size, { depthBuffer: false });
  noise.texture.wrapS = noise.texture.wrapT = noise.texture.wrapR = THREE.RepeatWrapping;
  noise.texture.minFilter = noise.texture.magFilter = THREE.LinearFilter;
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { uZ: { value: 0 } }, vertexShader: quadVert, fragmentShader: noiseFrag, depthTest: false, depthWrite: false,
  }));
  for (let z = 0; z < size; z++) {
    quad.material.uniforms.uZ.value = (z + 0.5) / size;
    renderer.setRenderTarget(noise, z);
    quad.render(renderer);
  }
  quad.material.dispose();

  const width = lowPower ? 768 : 1536, height = lowPower ? 192 : 384;
  const map = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping,
  });
  const material = new THREE.ShaderMaterial({
    defines: { STEPS: lowPower ? 24 : 48, LIGHT_STEPS: lowPower ? 3 : 5 },
    uniforms: {
      uNoise: { value: noise.texture }, uJitter: { value: 0 },
      uCloudTime: U.uCloudTime, uCloudCover: U.uCloudCover, uCloudBreak: U.uCloudBreak,
      uMoonDir: U.uMoonDir, uEye: U.uEye,
    },
    vertexShader: quadVert,
    fragmentShader: cloudFrag,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ConstantAlphaFactor,
    blendDst: THREE.OneMinusConstantAlphaFactor,
  });
  quad.material = material;
  U.uCloudMap.value = map.texture;
  renderer.setRenderTarget(null);

  // Horizon rows matter most and are the smallest on screen: they share the
  // same number of texels as everything above 20 degrees.
  const BANDS = lowPower ? 6 : 4, RESET_PASSES = lowPower ? 3 : 5;
  let frame = 0, fresh = 0;
  return {
    map,
    // After a cut or a jump in the album, rebuild instead of cross-fading.
    reset() { fresh = 0; },
    update() {
      const whole = fresh < 1;
      const rows = height / BANDS;
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      // A new sky is the mean of a few whole marches, each with its own jitter.
      for (let pass = 0; pass < (whole ? RESET_PASSES : 1); pass++) {
        const band = whole ? 0 : frame % BANDS;
        material.blendAlpha = whole ? 1 / (pass + 1) : 0.16;
        material.uniforms.uJitter.value = (Math.floor(frame / BANDS) * 0.61803399 + pass * 0.38196601) % 1;
        map.scissorTest = !whole;
        map.scissor.set(0, band * rows, width, rows);
        renderer.setRenderTarget(map);
        quad.render(renderer);
      }
      renderer.setRenderTarget(null);
      renderer.autoClear = auto;
      fresh++;
      frame++;
    },
  };
}
