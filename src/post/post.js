import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const quadVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Crisp Detail-Preserving Painterly Pass + Screen-Space Crepuscular God-Rays:
// Preserves fine surface textures (wood grain, bark, stones, grass, ripples) crisply
// while casting gentle volumetric shafts of moonlight / sunset through 3D pine branches & clouds!
const PaintShader = {
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uPaint: { value: 0.5 },
    uRadius: { value: 1.35 },
    uMoonScreen: { value: new THREE.Vector3(0.5, 0.6, 0) }, // xy = screen UV, z = intensity
    uRayTint: { value: new THREE.Color(1, 1, 1) },
  },
  vertexShader: quadVert,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform float uPaint, uRadius;
uniform vec3 uMoonScreen, uRayTint;
varying vec2 vUv;

float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 safe3(vec3 c){
  return vec3(
    c.r == c.r ? clamp(c.r, 0.0, 16.0) : 0.0,
    c.g == c.g ? clamp(c.g, 0.0, 16.0) : 0.0,
    c.b == c.b ? clamp(c.b, 0.0, 16.0) : 0.0
  );
}

void main(){
  vec3 center = safe3(texture2D(tDiffuse, vUv).rgb);
  vec2 px = uRadius / uRes;
  float lc = luma(center);
  vec3 outCol = center;

  if (uPaint > 0.01){
    vec3 acc = center * 1.8;
    float wSum = 1.8;
    vec2 dirs[8];
    dirs[0] = vec2( 1.0,  0.0);
    dirs[1] = vec2(-1.0,  0.0);
    dirs[2] = vec2( 0.0,  0.8);
    dirs[3] = vec2( 0.0, -0.8);
    dirs[4] = vec2( 0.78,  0.55);
    dirs[5] = vec2(-0.78,  0.55);
    dirs[6] = vec2( 0.78, -0.55);
    dirs[7] = vec2(-0.78, -0.55);

    for (int i = 0; i < 8; i++){
      vec3 s = safe3(texture2D(tDiffuse, vUv + dirs[i] * px).rgb);
      vec3 dc = abs(s - center);
      float diff = abs(luma(s) - lc) + (dc.r + dc.g + dc.b) * 0.35;
      float w = exp(-diff * 24.0);
      acc += s * w;
      wSum += w;
    }
    vec3 brushed = acc / max(wSum, 1e-4);
    float keepCrisp = smoothstep(0.03, 0.22, abs(lc - luma(brushed)));
    outCol = mix(center, brushed, uPaint * 0.42 * (1.0 - keepCrisp));
    outCol += (center - brushed) * 0.16;
  }

  // Screen-space crepuscular rays between the boughs & window mullions. The
  // start of each march is dithered: smooth shafts from few samples.
  if (uMoonScreen.z > 0.01){
    vec2 toward = uMoonScreen.xy - vUv;
    float reach = length(toward);
    vec2 delta = toward / max(reach, 1e-4) * min(reach, 0.62) / 22.0;
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec2 suv = vUv + delta * jitter;
    float shaft = 0.0;
    float decay = 1.0;
    for (int s = 0; s < 22; s++){
      suv += delta;
      vec2 inside = step(vec2(0.0), suv) * step(suv, vec2(1.0));
      vec3 samp = safe3(texture2D(tDiffuse, clamp(suv, 0.002, 0.998)).rgb);
      shaft += smoothstep(0.95, 2.6, luma(samp)) * decay * inside.x * inside.y;
      decay *= 0.93;
    }
    outCol += uRayTint * (shaft / 22.0) * exp(-reach * 1.5) * uMoonScreen.z * 0.60;
  }

  gl_FragColor = vec4(clamp(outCol, 0.0, 12.0), 1.0);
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

  uv += (vec2(h12(uv * 36.0 + uTime), h12(uv * 33.0 - uTime)) - 0.5) * 0.018 * uSplash;
  uv += vec2(sin(uv.y * 16.0 + uTime * 1.25), cos(uv.x * 13.0 + uTime * 1.05)) * 0.0014 * uUnderwater;

  // Soft-edged organic lens tears
  float tearFilm = 0.0;
  if (uTears > 0.01){
    vec2 g = vec2(uv.x * aspect, uv.y) * 5.2;
    for (int l = 0; l < 2; l++){
      vec2 gg = g * (l == 0 ? 1.0 : 1.75) + float(l) * 3.7;
      gg.y += uTime * (l == 0 ? 0.045 : 0.085) * step(0.45, h12(floor(gg)));
      vec2 cell = floor(gg);
      vec2 f = fract(gg) - 0.5;
      vec2 o = (h22(cell) - 0.5) * 0.45;
      float present = step(1.0 - uTears * (l == 0 ? 0.24 : 0.14), h12(cell + 7.7));
      float r = 0.16 + 0.14 * h12(cell + 3.3);
      vec2 dv = f - o;
      dv.y *= 0.72 + 0.35 * smoothstep(0.0, -r, dv.y);
      float dd = length(dv);
      float drop = smoothstep(r, r * 0.18, dd) * present;
      if (drop > 0.001){
        uv -= dv * drop * drop * 0.11;
        tearFilm = max(tearFilm, drop);
      }
    }
  }

  vec3 col = texture2D(tDiffuse, uv).rgb;
  col = vec3(
    col.r == col.r ? max(col.r, 0.0) : 0.0,
    col.g == col.g ? max(col.g, 0.0) : 0.0,
    col.b == col.b ? max(col.b, 0.0) : 0.0
  );

  float rc = length((vUv - 0.5) * vec2(aspect, 1.0));
  float tearMist = uTears * (1.8 + smoothstep(0.15, 0.75, rc) * 3.8) * (1.0 - tearFilm * 0.55);
  float blurAmt = uFocus * smoothstep(0.14, 0.72, rc) * 5.5 + tearMist + uUnderwater * 1.1;
  if (blurAmt > 0.05) col = mix(col, blurAt(uv, blurAmt), clamp(blurAmt / 2.2, 0.0, 0.92));
  col += blurAt(uv, 4.5) * uTears * 0.14 * (0.4 + 0.6 * tearFilm);

  if (uLightLeak > 0.01){
    vec2 lp = vec2(0.06 + 0.1 * sin(uTime * 0.07), 0.84 + 0.1 * cos(uTime * 0.05));
    float leak = exp(-length((vUv - lp) * vec2(aspect, 1.0)) * 2.5);
    float leak2 = exp(-length((vUv - vec2(1.01, 0.16 + 0.1 * sin(uTime * 0.04))) * vec2(aspect, 1.0)) * 3.1);
    col += (vec3(1.0, 0.58, 0.28) * leak + vec3(1.0, 0.38, 0.32) * leak2 * 0.55) * uLightLeak * 0.28;
  }

  col *= uExposure * (1.0 + uFlash * 1.4);
  col *= vec3(1.0 + uWarmth * 0.18, 1.0 + uWarmth * 0.03, 1.0 - uWarmth * 0.2);
  col = aces(max(col, vec3(0.0)) * 1.05);
  col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  // Split toning: ultramarine in the shadows, a breath of gold in the lights.
  col *= mix(vec3(0.93, 0.985, 1.07), vec3(1.022, 1.0, 0.955), smoothstep(0.04, 0.70, l));
  col = mix(vec3(l), col, uSaturation * (1.0 + 0.10 * (1.0 - l)));
  col = (col - 0.5) * uContrast + 0.5;

  float vig = smoothstep(0.98, 0.22, rc * (0.78 + uVignette * 0.55));
  col *= mix(1.0, vig, uVignette);

  float gr = h12(vUv * uRes + fract(uTime * 13.0) * 100.0) - 0.5;
  col += gr * (uGrain * 0.08 + 0.004);

  col += vec3(0.75, 0.86, 1.0) * uSplash * 0.22;
  col = mix(col, vec3(dot(col, vec3(0.33))) * vec3(1.02, 0.98, 0.92) + 0.08, uFlash * 0.42);
  col = mix(col, vec3(0.0), uFade);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
};

export function createPost(renderer, scene, camera, { lowPower }) {
  // Multisampled, or every blade of grass and pine needle crawls.
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, samples: lowPower ? 0 : 4,
  }));
  // Only the first target holds geometry; the passes after it are flat quads.
  composer.renderTarget1.samples = 0;
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const paint = new ShaderPass(PaintShader);
  composer.addPass(paint);

  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.48, 0.72, 0.98);
  // One pixel gone wrong anywhere must stay one pixel: a blur would spread it.
  const sieve = bloom.materialHighPassFilter;
  sieve.fragmentShader = sieve.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', `vec4 texel = texture2D( tDiffuse, vUv );
      if (!(texel.r >= 0.0 && texel.g >= 0.0 && texel.b >= 0.0 && texel.r + texel.g + texel.b < 3000.0)) texel = vec4(0.0, 0.0, 0.0, 1.0);`);
  composer.addPass(bloom);

  const final = new ShaderPass(FinalShader);
  composer.addPass(final);

  const moonWorld = new THREE.Vector3();
  const camFwd = new THREE.Vector3();

  function setSize(w, h, pr) {
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    paint.uniforms.uRes.value.set(w * pr, h * pr);
    final.uniforms.uRes.value.set(w * pr, h * pr);
    paint.uniforms.uRadius.value = Math.max(1.0, 1.35 * pr);
  }

  function apply(mood, extra) {
    paint.uniforms.uPaint.value = lowPower ? 0 : mood.paint;

    // Project moon/sun position to screen UV for subtle crepuscular god-rays!
    let rayStr = 0;
    if (!lowPower && !extra.underwater && extra.moonDir) {
      camera.getWorldDirection(camFwd);
      const facing = camFwd.dot(extra.moonDir);
      if (facing > 0.15) {
        moonWorld.copy(camera.position).addScaledVector(extra.moonDir, 2000).project(camera);
        const sx = moonWorld.x * 0.5 + 0.5;
        const sy = moonWorld.y * 0.5 + 0.5;
        rayStr = Math.max(0, (facing - 0.15) / 0.85) * (0.35 + 0.65 * mood.moonVisible) * (1 - mood.rain * 0.7);
        paint.uniforms.uMoonScreen.value.set(sx, sy, rayStr);
        paint.uniforms.uRayTint.value.copy(mood.glow);
      } else {
        paint.uniforms.uMoonScreen.value.set(0.5, 0.6, 0);
      }
    } else {
      paint.uniforms.uMoonScreen.value.set(0.5, 0.6, 0);
    }
    paint.enabled = !lowPower && (mood.paint > 0.02 || rayStr > 0.01);

    bloom.strength = mood.bloom * 0.52;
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
  }

  function render() {
    // Passes swap buffers, and one of them is optional: always hand the
    // multisampled target back to the scene.
    composer.readBuffer = composer.renderTarget2;
    composer.writeBuffer = composer.renderTarget1;
    composer.render();
  }

  return { composer, setSize, apply, render };
}
