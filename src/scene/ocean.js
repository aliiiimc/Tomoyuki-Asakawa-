import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG } from '../gl/chunks.js';
import { PIER_POS } from '../world/terrain.js';
import { BATHYMETRY, DISPLACEMENT, createSeaGrid, createBathymetry, createSeaDetail } from './seaField.js';
export { waveHeightAt } from './seaField.js';

const vert = /* glsl */ `
${COMMON_UNIFORMS}
${BATHYMETRY}
${DISPLACEMENT}
varying vec3 vWorld;
void main(){
  vec2 p = position.xz + cameraPosition.xz;
  float deep = smoothstep(0.0, 9.0, -bedAt(p));
  vWorld = vec3(p.x, surface(p, length(position.xz), deep).x, p.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

const frag = /* glsl */ `
${COMMON_UNIFORMS}
${NOISE}
${SKY}
${FOG}
${BATHYMETRY}
${DISPLACEMENT}
uniform sampler2D uSeaDetail, uMirror;
uniform mat4 uMirrorMat;
uniform float uGlitter, uGlitterWidth;
uniform vec4 uRipples[12];
uniform vec2 uPier;
varying vec3 vWorld;

// The ripples follow the actual displaced surface, not a screen-space plane.
float rippleSlope(vec2 p, float dist, inout vec2 slope){
  float glow = 0.0;
  if (uRain > 0.01 && dist < 80.0){
    for (int l = 0; l < 2; l++){
      vec2 u = p * (l == 0 ? 1.0 : 1.63) + float(l) * 5.3;
      vec2 cell = floor(u);
      vec2 q = fract(u) - 0.5 - (hash22(cell) - 0.5) * 0.25;
      float phase = fract(uTime * 1.4 + hash12(cell) * 7.0);
      float dr = (length(q) - phase * 0.36) * 28.0;
      slope += normalize(q + 1e-4) * exp(-dr * dr) * (1.0 - phase) * 0.20 * uRain * (1.0 - dist / 80.0);
    }
  }
  for (int i = 0; i < 12; i++){
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (age > 0.0 && age < 9.5){
      vec2 dv = p - r.xy;
      if (dot(dv, dv) < 3600.0) {
        // In the lagoon a stone's throw is enough: a slow train of fine rings.
        if (r.x > 88.0 && r.y > 40.0 && r.y < 126.0) {
          float run = length(dv) - age * 1.35, env = run / (0.30 + age * 0.13);
          env = exp(-env * env) * (1.0 - age / 9.5) * r.w;
          float wave = run * 9.5;
          slope += normalize(dv + 1e-4) * env * cos(wave) * 0.20;
          glow += env * 0.22 * smoothstep(0.2, 1.0, sin(wave));
          continue;
        }
        float dr = (length(dv) - age * 4.8) / (0.34 + age * 0.21);
        float ring = exp(-dr * dr) * (1.0 - age / 9.5) * r.w;
        slope += normalize(dv + 1e-4) * ring * dr * 0.24;
        glow += ring;
      }
    }
  }
  return glow;
}

float lamplight(vec2 p, float height, vec3 R){
  vec3 delta = vec3(p.x, height, p.y);
  float align = max(dot(R, normalize(delta)), 0.0);
  return (1.5 * pow(align, 105.0) + 0.3 * pow(align, 15.0) + 0.055) / (1.0 + 0.13 * dot(delta, delta));
}

// What stands between this wave and the sky: hill, pines, peaks. The mirrored
// view is exact for a flat sea; a tilted facet looks a little further along
// the reflected ray, which stretches lights and trunks the way water does.
vec4 shoreReflection(vec3 R, float spread, float lod){
  vec4 sum = vec4(0.0);
  for (int i = -1; i <= 1; i++){
    vec3 r = normalize(R + vec3(0.0, float(i) * spread, 0.0));
    vec4 q = uMirrorMat * vec4(vWorld.x + r.x * 90.0, max(r.y, 0.004) * 90.0, vWorld.z + r.z * 90.0, 1.0);
    vec2 uv = q.xy / max(q.w, 1e-3);
    vec2 e = smoothstep(vec2(0.0), vec2(0.02), uv) * smoothstep(vec2(0.0), vec2(0.02), 1.0 - uv);
    sum += textureLod(uMirror, uv, lod) * e.x * e.y * step(0.0, q.w);
  }
  return sum / 3.0;
}

void main(){
  vec3 dv = cameraPosition - vWorld;
  float dist = length(dv);
  vec3 V = dv / max(dist, 0.0001);
  vec2 p = vWorld.xz;
  float bed = bedAt(p);
  float depth = max(0.0, vWorld.y - bed);
  float shoal = 1.0 - smoothstep(0.3, 6.5, depth);
  float t = uWaveTime;

  // Long swell evaluated per pixel, far beyond where the mesh can follow it.
  vec3 wave = surface(p, dist * 0.16, smoothstep(0.0, 9.0, -bed));
  // Then four crossing trains of wind waves, from 40 m down to a hand's width.
  // The mip chain fades each of them out before it can shimmer.
  vec4 a = texture2D(uSeaDetail, p / 41.0 + t * vec2(0.004, -0.031));
  vec4 b = texture2D(uSeaDetail, vec2(0.83 * p.x + 0.56 * p.y, 0.83 * p.y - 0.56 * p.x) / 17.3 + t * vec2(-0.017, -0.052) + 0.03 * a.rg);
  vec4 c = texture2D(uSeaDetail, vec2(0.91 * p.x - 0.42 * p.y, 0.91 * p.y + 0.42 * p.x) / 5.9 + t * vec2(0.031, -0.113) + 0.05 * b.rg);
  vec4 d = texture2D(uSeaDetail, p.yx * vec2(1.0, -1.0) / 1.83 + t * vec2(-0.21, 0.13) + 0.08 * c.rg);
  vec4 cat = texture2D(uSeaDetail, p / 610.0 + t * vec2(0.0011, -0.0031));
  vec4 big = texture2D(uSeaDetail, vec2(0.7 * p.x + 0.71 * p.y, 0.7 * p.y - 0.71 * p.x) / 167.0 + t * vec2(0.002, -0.011));
  // Cat's paws: patches where the breeze touches the water, slicks between.
  float breeze = mix(0.58, 1.30, smoothstep(0.30, 0.72, cat.b * 0.65 + big.b * 0.35));
  // The lagoon only knows the breath of the wind, never the swell.
  float still = stillAt(p);
  float rough = (0.115 + 0.20 * uChop + 0.05 * uWind) * breeze * (1.0 - 0.45 * shoal) * mix(1.0, 0.26 + 0.34 * uWind, still);
  vec2 slope = wave.yz;
  slope += ((a.rg - 0.5) * 1.05 + (b.rg - 0.5) * vec2(1.0) + (c.rg - 0.5) * 0.92 + (d.gr - 0.5) * 0.62) * rough * 2.0;
  slope += (big.rg - 0.5) * 0.34 * rough;
  float ring = rippleSlope(p, dist, slope);
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 col;
  float alpha = 1.0;
  if (gl_FrontFacing){
    // Facets turned away from a grazing eye are hidden by the ones in front.
    float face = dot(V, N);
    if (face < 0.02) { N = normalize(N + V * (0.02 - face)); }
    float nv = clamp(dot(V, N), 0.02, 1.0);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y) + 0.002;
    // Slopes lost to distance come back as roughness.
    float lost = smoothstep(25.0, 900.0, dist);
    float m2 = 0.0011 + rough * rough * (0.22 + 1.9 * lost) * mix(0.55, 1.5, uGlitterWidth);
    float fresnel = 0.02 + 0.98 * pow(1.0 - nv, 5.0) / (1.0 + 9.0 * m2);

    vec4 shore = uUnderwater > 0.5 ? vec4(0.0) : shoreReflection(R, 0.03 + 0.10 * lost * rough, 0.6 + 2.4 * lost);
    vec3 skyR = skyGradient(normalize(R + vec3(0.0, 0.10 * lost, 0.0)));
    skyR = cloudOver(skyR, R, cloudAt(R));
    if (uStars > 0.2) skyR += starField(normalize(mix(R, reflect(-V, vec3(0.0, 1.0, 0.0)), 0.72))) * 0.5 * (1.0 - lost);
    vec3 reflected = skyR * (1.0 - shore.a) + shore.rgb;

    // Water colour: absorption in the deep, a lagoon over the sand, and light
    // coming through the thin upper part of a wave that hides the moon.
    float power = (0.30 + 0.70 * uMoonVisible) * (0.45 + 0.55 * uSunPower);
    vec3 day = uSkyHorizon * 0.62 + uSkyTop * 0.75 + uMoonColor * 0.22 * power;
    vec3 lagoon = mix(vec3(0.022, 0.215, 0.205), vec3(0.034, 0.150, 0.112), still) * day;
    float crest = clamp(wave.x / max(0.35, uWaveHeight * 1.25), -1.0, 1.0);
    float toward = pow(max(dot(-V, normalize(vec3(uMoonDir.x, 0.10, uMoonDir.z))), 0.0), 3.0);
    float thin = max(crest + 0.25, 0.0) * (0.22 + 1.5 * toward) * smoothstep(0.02, 0.34, length(slope));
    vec3 body = uWaterDeep * (0.72 + 0.34 * a.b + 0.36 * big.b);
    body += lagoon * (0.10 + 0.13 * cat.b + 1.05 * shoal * shoal + 0.75 * thin * min(uWaveHeight, 1.6));
    col = mix(body, reflected, fresnel);

    // Every facet that happens to face half-way to the moon flashes: a
    // microfacet lobe, narrow at the bow and melting into a road of light.
    vec3 H = normalize(uMoonDir + V);
    float nh = max(dot(N, H), 0.0);
    float q = nh * nh * (m2 - 1.0) + 1.0;
    float lobe = m2 / (3.14159 * q * q);
    float fh = 0.02 + 0.98 * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0);
    float path = lobe * fh * 0.25 / max(0.18, nv + uMoonDir.y);
    float through = mix(0.30, 1.0, cloudAt(uMoonDir).a);
    float road = min(path * 0.62, 7.0);
    col += uWaterLight * road * uGlitter * (0.55 + 0.45 * uSunPower) * through * (1.0 - 0.94 * shore.a);

    // Two point lights, each reflected toward the eye. Pilings cast a
    // contact shadow, and foam collects just against their seaward faces.
    float contact = 0.0;
    vec2 pier = p - uPier;
    if (dot(pier, pier) < 45.0 * 45.0) {
      float deck = (1.0 - smoothstep(0.9, 1.7, abs(pier.x))) * smoothstep(-17.0, -15.8, pier.y) * (1.0 - smoothstep(5.0, 6.0, pier.y));
      vec2 piling = vec2(abs(pier.x) - 1.08, mod(pier.y - 4.4 + 1.7, 3.4) - 1.7);
      contact = (1.0 - smoothstep(0.10, 0.46, length(piling))) * deck;
      col *= 1.0 - 0.40 * deck;
      float pierLight = lamplight(vec2(-0.52, -15.55) - pier, 3.52 - vWorld.y, R);
      float bowLight = lamplight(vec2(4.07, -15.62) - pier, 0.9, R);
      col += vec3(1.0, 0.49, 0.16) * (pierLight + bowLight) * (0.96 + 0.04 * sin(uTime * 4.8));
    }

    // Foam. Sets of small breakers run up the strand, each leaving a veil of
    // lace that opens and dies behind it; offshore, only real crests turn white.
    float close = 1.0 - smoothstep(10.0, 60.0, dist);
    float veil = mix(b.a, texture2D(uSeaDetail, p / 6.7 + 0.05 * c.rg + t * vec2(0.004, -0.021)).a, 0.62);
    float bubbles = mix(veil, texture2D(uSeaDetail, p / 1.35 + 0.06 * d.rg).a, 0.42 * close);
    float edge = 1.0 - smoothstep(0.01, 0.13 + 0.24 * b.b, depth);
    float cycle = depth * 0.62 + t * 0.155 + a.b * 0.62 + 0.20 * b.b;
    float saw = fract(cycle), set = 0.45 + 0.55 * hash12(vec2(floor(cycle), 3.1));
    float surf = (1.0 - smoothstep(0.35, 2.9, depth)) * smoothstep(0.03, 0.22, depth) * set;
    float front = smoothstep(0.0, 0.035, saw) * exp(-saw * 8.5);
    float trail = exp(-saw * 2.7);
    float lace = smoothstep(0.62 - 0.44 * trail, 0.96 - 0.22 * trail, bubbles + 0.10);
    float foam = surf * (front * (0.55 + 0.45 * bubbles) * 1.25 + lace * trail * 0.80);
    foam += (edge + contact) * (0.26 + 0.86 * smoothstep(0.24, 0.66, bubbles));
    float turning = crest + 0.42 * (a.b + b.b - 1.0) + 0.9 * dot(slope, vec2(0.1, 0.5));
    float caps = smoothstep(0.62, 1.12, turning) * smoothstep(0.85, 2.3, uWaveHeight * (0.7 + 0.5 * uChop));
    foam += caps * (0.30 + 0.90 * smoothstep(0.28, 0.72, bubbles));
    foam += 0.34 * smoothstep(0.30, 1.0, turning) * smoothstep(1.0, 2.6, uWaveHeight) * smoothstep(0.46, 0.80, veil);
    foam = clamp(foam, 0.0, 1.0) * (1.0 - 0.97 * still);
    vec3 foamLight = uSkyHorizon * 0.46 + uSkyTop * 0.32 + uMoonColor * 0.34 * power + uGlow * 0.10;
    col = mix(col, foamLight * (0.80 + 0.25 * bubbles), foam * 0.90);

    alpha = 1.0 - exp(-depth * mix(0.42, 0.17, still) / max(0.30, V.y)) * (1.0 - fresnel) * (1.0 - foam);
    alpha *= smoothstep(0.0, 0.05, depth);
    col += (uWaterLight * 0.58 + uGlow * 0.24) * ring;
    // Hanaikada: what the trees let go of gathers in rafts on the still water.
    if (still > 0.3 && dist < 75.0 && depth > 0.03){
      for (int i = 0; i < 3; i++){
        vec4 from = i == 0 ? vec4(164.5, 82.0, 8.5, 2.0) : i == 1 ? vec4(97.5, 90.0, 8.0, 0.0) : vec4(99.5, 78.5, 6.0, 1.0);
        vec2 off = p - from.xy;
        float drift = texture2D(uSeaDetail, p / 19.0 + vec2(0.21 * float(i), t * 0.0011)).b;
        float cover = exp(-dot(off, off) / (from.z * from.z)) * smoothstep(0.34, 0.62, drift) * 1.05;
        if (cover < 0.03) continue;
        float seen = 0.0, tone = 0.5;
        for (int l = 0; l < 2; l++){
          vec2 g = (p + t * vec2(0.012, -0.007) * float(l + 1)) * (l == 0 ? 6.6 : 9.1) + 0.05 * slope, cell = floor(g);
          vec2 o = fract(g) - 0.5 - (hash22(cell + float(l) * 31.0) - 0.5) * 0.5;
          float a = atan(o.y, o.x) + hash12(cell + 5.0) * 6.28 + 0.4 * sin(uTime * 0.4 + cell.x);
          float edge = from.w < 0.5 ? 0.19 + 0.21 * abs(cos(a * 2.5)) : from.w < 1.5 ? 0.34 * smoothstep(-0.2, 0.25, cos(a)) + 0.05 : 0.20 + 0.09 * cos(a * 2.0);
          float leaf = (1.0 - smoothstep(edge * 0.8, edge, length(o))) * step(hash12(cell + 17.0), cover);
          if (leaf > seen){ seen = leaf; tone = hash12(cell + 9.0); }
        }
        vec3 hue = from.w < 0.5 ? mix(vec3(0.45, 0.04, 0.02), vec3(0.75, 0.22, 0.04), tone * tone) : from.w < 1.5 ? vec3(0.82, 0.56, 0.07) : mix(vec3(0.84, 0.52, 0.62), vec3(0.94, 0.78, 0.83), tone);
        float lit = mix(seen, cover * 0.5, smoothstep(9.0, 40.0, dist));
        col = mix(col, hue * (0.75 + 0.35 * tone) * (uSkyTop * 0.5 + uSkyMid * 0.3 + uSkyHorizon * 0.2 + (uMoonColor * 0.6 + uGlow * 0.4) * power * 0.8), lit * 0.95);
        alpha = max(alpha, lit);
      }
    }
    if (uPlankton * still > 0.005 && dist < 160.0){
      // Living light: it wakes where the water is touched, and drifts in veils.
      float veilA = texture2D(uSeaDetail, p / 23.0 + t * vec2(0.0035, -0.0021)).b;
      float veilB = texture2D(uSeaDetail, p.yx / 13.0 - t * vec2(0.0043, 0.0027)).b;
      float specks = texture2D(uSeaDetail, p / 2.9 + t * vec2(0.004, 0.003) + 0.02 * b.rg).b * texture2D(uSeaDetail, p.yx / 1.7 - t * vec2(0.006, 0.002)).b;
      float twinkle = 0.55 + 0.45 * sin(uTime * 1.7 + 40.0 * veilB + p.x * 0.8);
      float living = smoothstep(0.42, 0.78, veilA * 0.6 + veilB * 0.4) * (0.10 + 1.5 * smoothstep(0.44, 0.66, specks) * twinkle);
      living += 2.1 * ring + 0.5 * smoothstep(0.55, 0.05, depth) * veilB;
      col += mix(vec3(0.02, 0.34, 0.62), vec3(0.10, 0.92, 0.78), veilB) * living * uPlankton * still * (1.0 - fresnel * 0.7);
    }
    col = applyFog(col, vWorld);
    // Meet the skydome beyond the mist even in the highest aerial shot.
    if (dist > 400.0) {
      float grazing = (1.0 - smoothstep(0.0, 0.0065, abs(V.y))) * smoothstep(500.0, 2600.0, dist);
      float fade = max(grazing, smoothstep(3200.0, 8200.0, dist));
      vec3 rim = normalize(vec3(-V.x, 0.0, -V.z));
      col = mix(col, cloudOver(skyGradient(rim), rim, cloudAt(rim)), fade);
    }
  } else {
    // Snell's window: beyond the critical angle the sea reflects itself.
    vec3 transmitted = refract(-V, -N, 1.333);
    float incidence = dot(-V, N);
    float windowMask = smoothstep(0.655, 0.75, incidence);
    vec3 sky = vec3(0.0);
    if (windowMask > 0.0) {
      vec3 up = normalize(vec3(transmitted.x, max(transmitted.y, 0.02), transmitted.z));
      sky = cloudOver(skyGradient(up), up, cloudAt(up));
      sky += uMoonColor * pow(max(dot(up, uMoonDir), 0.0), 85.0) * (0.3 + uMoonVisible) * 1.6;
    }
    vec3 inner = seaScatter(reflect(-V, -N)) + uWaterLight * (0.010 + 0.05 * pow(a.a, 2.0));
    col = mix(inner, sky * 0.86, windowMask) + uWaterLight * ring * 0.55;
    col = applyFog(col, vWorld);
  }
  gl_FragColor = vec4(col, alpha);
}
`;

export function createOcean({ lowPower = false, mirror = null } = {}) {
  const bathymetry = createBathymetry();
  const detail = createSeaDetail(lowPower);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uBathymetry: { value: bathymetry },
      uSeaDetail: { value: detail },
      uMirror: { value: mirror?.texture ?? null },
      uMirrorMat: { value: mirror?.matrix ?? new THREE.Matrix4() },
      uPier: { value: new THREE.Vector2(PIER_POS.x, PIER_POS.z) },
    },
    vertexShader: vert,
    fragmentShader: frag,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    transparent: true,
    depthWrite: true,
  });
  material.addEventListener('dispose', () => {
    bathymetry.dispose();
    detail.dispose();
  });
  const mesh = new THREE.Mesh(createSeaGrid(lowPower), material);
  mesh.name = 'Tide • bathymetric ocean';
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}
