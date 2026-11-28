import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const quadVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Kuwahara filter: flattens the image into brush-like patches — the "painted" nocturne.
const PaintShader = {
  uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uPaint: { value: 0.5 }, uRadius: { value: 2.0 } },
  vertexShader: quadVert,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform float uPaint, uRadius;
varying vec2 vUv;
void main(){
  vec2 px = uRadius / uRes;
  vec3 m[4]; vec3 s[4];
  for (int k = 0; k < 4; k++){ m[k] = vec3(0.); s[k] = vec3(0.); }
  for (int j = -2; j <= 2; j++){
    for (int i = -2; i <= 2; i++){
      vec3 c = texture2D(tDiffuse, vUv + vec2(float(i), float(j)) * px * 0.5).rgb;
      vec3 c2 = c * c;
      if (i <= 0 && j <= 0){ m[0] += c; s[0] += c2; }
      if (i >= 0 && j <= 0){ m[1] += c; s[1] += c2; }
      if (i <= 0 && j >= 0){ m[2] += c; s[2] += c2; }
      if (i >= 0 && j >= 0){ m[3] += c; s[3] += c2; }
    }
  }
  float best = 1e9; vec3 res = vec3(0.);
  for (int k = 0; k < 4; k++){
    vec3 mean = m[k] / 9.0;
    vec3 var = abs(s[k] / 9.0 - mean * mean);
    float v = var.r + var.g + var.b;
    if (v < best){ best = v; res = mean; }
  }
  vec3 orig = texture2D(tDiffuse, vUv).rgb;
  // keep small bright lights (lanterns, fireflies, sparkles) crisp
  float lo = dot(orig, vec3(0.3, 0.59, 0.11));
  float lr = dot(res, vec3(0.3, 0.59, 0.11));
  float keep = smoothstep(0.04, 0.4, lo - lr);
  // leave smooth gradients (skies, mist) alone, or they terrace into bands
  float mean = (res.r + res.g + res.b) / 3.0;
  float detail = smoothstep(1e-4, 2.5e-3, best / (3.0 * mean * mean + 1e-6));
  gl_FragColor = vec4(mix(orig, res, uPaint * (1.0 - keep) * detail), 1.0);
}
`,
};

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uExposure: { value: 1 },
    uSaturation: { value: 1 },
    uContrast: { value: 1 },
    uWarmth: { value: 0 },
    uGrain: { value: 0.2 },
    uVignette: { value: 0.5 },
    uTears: { value: 0 },
    uFocus: { value: 0 },
    uLightLeak: { value: 0 },
    uFade: { value: 0 },
    uSplash: { value: 0 },
    uFlash: { value: 0 },
    uUnderwater: { value: 0 },
  },
  vertexShader: quadVert,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform float uTime, uExposure, uSaturation, uContrast, uWarmth, uGrain, uVignette, uTears, uFocus, uLightLeak, uFade, uSplash, uUnderwater, uFlash;
varying vec2 vUv;

float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 h22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }

vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

vec3 blurAt(vec2 uv, float r){
  vec2 px = r / uRes;
  vec3 c = texture2D(tDiffuse, uv).rgb * 0.2;
  c += texture2D(tDiffuse, uv + vec2(px.x, 0.)).rgb * 0.1;
  c += texture2D(tDiffuse, uv - vec2(px.x, 0.)).rgb * 0.1;
  c += texture2D(tDiffuse, uv + vec2(0., px.y)).rgb * 0.1;
  c += texture2D(tDiffuse, uv - vec2(0., px.y)).rgb * 0.1;
  c += texture2D(tDiffuse, uv + px * 0.7).rgb * 0.1;
  c += texture2D(tDiffuse, uv - px * 0.7).rgb * 0.1;
  c += texture2D(tDiffuse, uv + vec2(px.x, -px.y) * 0.7).rgb * 0.1;
  c += texture2D(tDiffuse, uv + vec2(-px.x, px.y) * 0.7).rgb * 0.1;
  return c;
}

void main(){
  vec2 uv = vUv;
  float aspect = uRes.x / uRes.y;

  // splash when the camera crosses the surface
  uv += (vec2(h12(uv * 40.0 + uTime), h12(uv * 37.0 - uTime)) - 0.5) * 0.02 * uSplash;
  // underwater wobble
  uv += vec2(sin(uv.y * 18.0 + uTime * 1.3), cos(uv.x * 14.0 + uTime * 1.1)) * 0.0016 * uUnderwater;

  // tears: drops on the lens, refracting what is behind them
  float dropMask = 0.0;
  if (uTears > 0.01){
    vec2 g = vec2(uv.x * aspect, uv.y) * 7.0;
    for (int l = 0; l < 2; l++){
      vec2 gg = g * (l == 0 ? 1.0 : 1.9) + float(l) * 3.1;
      gg.y += uTime * (l == 0 ? 0.04 : 0.09) * step(0.5, h12(floor(gg)));
      vec2 cell = floor(gg);
      vec2 f = fract(gg) - 0.5;
      vec2 o = (h22(cell) - 0.5) * 0.5;
      float present = step(1.0 - uTears * (l == 0 ? 0.3 : 0.16), h12(cell + 7.7));
      float r = 0.18 + 0.18 * h12(cell + 3.3);
      vec2 dv = f - o;
      dv.y *= 1.0 + 0.4 * smoothstep(0.0, -r, dv.y);
      float dd = length(dv);
      float drop = smoothstep(r, r * 0.8, dd) * present;
      if (drop > 0.0){
        uv -= dv * drop * 0.22;
        dropMask = max(dropMask, drop);
      }
    }
  }

  vec3 col = texture2D(tDiffuse, uv).rgb;

  // whisper: soft focus everywhere but the centre
  float rc = length((vUv - 0.5) * vec2(aspect, 1.0));
  float blurAmt = uFocus * smoothstep(0.15, 0.7, rc) * 6.0 + uTears * 2.2 * (1.0 - dropMask) + uUnderwater * 1.2;
  if (blurAmt > 0.05) col = mix(col, blurAt(uv, blurAmt), clamp(blurAmt / 2.0, 0.0, 1.0));
  

  // light leaks (old film, memories)
  if (uLightLeak > 0.01){
    vec2 lp = vec2(0.05 + 0.1 * sin(uTime * 0.07), 0.85 + 0.1 * cos(uTime * 0.05));
    float leak = exp(-length((vUv - lp) * vec2(aspect, 1.0)) * 2.4);
    float leak2 = exp(-length((vUv - vec2(1.02, 0.15 + 0.1 * sin(uTime * 0.04))) * vec2(aspect, 1.0)) * 3.0);
    col += (vec3(1.0, 0.55, 0.25) * leak + vec3(1.0, 0.35, 0.3) * leak2 * 0.6) * uLightLeak * 0.35;
  }

  col *= uExposure * (1.0 + uFlash * 1.6);
  // warmth: a gentle white-balance shift
  col *= vec3(1.0 + uWarmth * 0.18, 1.0 + uWarmth * 0.03, 1.0 - uWarmth * 0.2);
  col = aces(col * 1.05);
  col = pow(col, vec3(1.0 / 2.2));
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  // split-tone: the cover's green-teal shadows, silvery highlights
  col *= mix(vec3(0.86, 1.0, 0.96), vec3(1.0, 0.995, 0.98), smoothstep(0.0, 0.7, l));
  col = mix(vec3(l), col, uSaturation);
  col = (col - 0.5) * uContrast + 0.5;

  // vignette
  float vig = smoothstep(0.95, 0.2, rc * (0.8 + uVignette * 0.6));
  col *= mix(1.0, vig, uVignette);

  // grain
  float gr = h12(vUv * uRes + fract(uTime * 13.0) * 100.0) - 0.5;
  col += gr * (uGrain * 0.12 + 0.006);

  col += vec3(0.75, 0.85, 1.0) * uSplash * 0.25;
  col = mix(col, vec3(dot(col, vec3(0.33))) * vec3(1.02, 0.98, 0.92) + 0.08, uFlash * 0.45);
  col = mix(col, vec3(0.0), uFade);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
};

// Renders the active world; while two worlds overlap, dissolves one into the other
// like a memory surfacing (noise-shaped, with a faint bright edge).
const DissolveShader = {
  uniforms: { tA: { value: null }, tB: { value: null }, uMix: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: quadVert,
  fragmentShader: /* glsl */ `
uniform sampler2D tA, tB;
uniform float uMix, uTime, uAspect;
varying vec2 vUv;
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(h12(i), h12(i + vec2(1, 0)), u.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * vn(p); p *= 2.03; a *= .5; } return s; }
void main(){
  vec3 a = texture2D(tA, vUv).rgb;
  vec3 b = texture2D(tB, vUv).rgb;
  vec2 q = vec2(vUv.x * uAspect, vUv.y) * 2.6;
  float n = fbm(q + vec2(uTime * 0.03, -uTime * 0.02)) * 0.75 + (1.0 - length(vUv - 0.5) * 1.3) * 0.25;
  float th = uMix * 1.35 - 0.18;
  float m = smoothstep(n - 0.1, n + 0.1, th);
  float edge = smoothstep(0.1, 0.0, abs(th - n)) * (1.0 - abs(uMix * 2.0 - 1.0));
  gl_FragColor = vec4(mix(a, b, m) + edge * vec3(0.5, 0.48, 0.44), 1.0);
}
`,
};

class WorldPass extends Pass {
  constructor() {
    super();
    this.cur = null;
    this.prev = null;
    this.mix = 1;
    this.time = 0;
    this.needsSwap = false;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial(DissolveShader));
  }
  setSize(w, h) {
    this.rt.setSize(w, h);
    this.quad.material.uniforms.uAspect.value = w / Math.max(1, h);
  }
  render(renderer, writeBuffer, readBuffer) {
    const blend = this.prev && this.mix < 0.999;
    renderer.setRenderTarget(readBuffer);
    renderer.clear();
    if (!blend) {
      renderer.render(this.cur.scene, this.cur.camera);
      this.needsSwap = false;
      return;
    }
    renderer.render(this.prev.scene, this.prev.camera);
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(this.cur.scene, this.cur.camera);
    const u = this.quad.material.uniforms;
    u.tA.value = readBuffer.texture;
    u.tB.value = this.rt.texture;
    u.uMix.value = this.mix;
    u.uTime.value = this.time;
    renderer.setRenderTarget(writeBuffer);
    this.quad.render(renderer);
    this.needsSwap = true;
  }
}

export function createPost(renderer, { lowPower }) {
  const composer = new EffectComposer(renderer);
  const worldPass = new WorldPass();
  composer.addPass(worldPass);
  const paint = new ShaderPass(PaintShader);
  composer.addPass(paint);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.5, 0.92);
  composer.addPass(bloom);
  const final = new ShaderPass(FinalShader);
  composer.addPass(final);

  function setSize(w, h, pr) {
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    paint.uniforms.uRes.value.set(w * pr, h * pr);
    final.uniforms.uRes.value.set(w * pr, h * pr);
    paint.uniforms.uRadius.value = Math.max(1.5, 2.2 * pr);
  }

  function apply(mood, extra) {
    paint.uniforms.uPaint.value = lowPower ? 0 : mood.paint;
    paint.enabled = !lowPower && mood.paint > 0.02;
    bloom.strength = mood.bloom * 0.75;
    const f = final.uniforms;
    f.uTime.value = extra.time;
    f.uExposure.value = mood.exposure;
    f.uSaturation.value = mood.saturation;
    f.uContrast.value = mood.contrast;
    f.uWarmth.value = mood.warmth;
    f.uGrain.value = mood.grain;
    f.uVignette.value = mood.vignette;
    f.uTears.value = mood.tears;
    f.uFocus.value = mood.focus;
    f.uLightLeak.value = mood.lightLeak;
    f.uFade.value = Math.min(1, mood.fade + extra.fade);
    f.uSplash.value = extra.splash;
    f.uUnderwater.value = extra.underwater;
    f.uFlash.value = extra.flash || 0;
    worldPass.time = extra.time;
  }

  return { composer, worldPass, setSize, apply, render: () => composer.render() };
}
