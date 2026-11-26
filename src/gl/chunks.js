// Shared GLSL. Declarations of shared uniforms live here so every shader agrees.

export const NOISE = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3. - 2. * f);
  float a = hash12(i), b = hash12(i + vec2(1., 0.)), c = hash12(i + vec2(0., 1.)), d = hash12(i + vec2(1., 1.));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p){
  float s = 0., a = .5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = m * p; a *= .5; }
  return s;
}
float fbm3(vec2 p){
  float s = 0., a = .5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = m * p; a *= .5; }
  return s;
}
`;

export const COMMON_UNIFORMS = /* glsl */ `
uniform float uTime, uCloudTime;
uniform vec3 uSkyTop, uSkyHorizon, uGlow, uMoonColor, uWaterDeep, uWaterLight, uFogColor, uLand;
uniform vec3 uMoonDir;
uniform float uMoonSize, uMoonVisible, uCloudCover, uCloudDark, uCloudBreak, uStars;
uniform float uFogDensity, uUnderwater, uDepth;
`;

export const SKY = /* glsl */ `
float towardLight(vec3 d){
  vec2 a = normalize(d.xz + 1e-5), b = normalize(uMoonDir.xz + 1e-5);
  return max(dot(a, b), 0.);
}

vec3 skyGradient(vec3 d){
  float y = max(d.y, 0.0);
  vec3 col = mix(uSkyHorizon, uSkyTop, pow(y, 0.6));
  float md = max(dot(d, uMoonDir), 0.0);
  float tl = towardLight(d);
  col += uGlow * exp(-y * 22.0) * (0.04 + 0.3 * pow(tl, 6.0));
  float vis = 0.35 + 0.65 * uMoonVisible;
  col += uGlow * (pow(md, 28.0) * 0.012 + pow(md, 220.0) * 0.1) * vis;
  col += uMoonColor * pow(md, 900.0) * 0.5 * vis;
  return col;
}

// colour of distant water / haze in a given horizontal direction
vec3 fogTint(vec3 d){
  return uFogColor + uGlow * 0.1 * pow(towardLight(d), 8.0);
}

float cloudDensity(vec3 d){
  if (d.y <= 0.0) return 0.;
  vec2 uv = d.xz / (d.y + 0.1) * 0.75;
  vec2 w = vec2(uCloudTime * 0.018, uCloudTime * 0.005);
  float n = fbm(uv * 1.2 + w);
  n = n * 0.72 + 0.28 * fbm(uv * 3.3 - w * 1.9);
  float cov = smoothstep(1.02 - uCloudCover, 1.02 - uCloudCover + 0.42, n + 0.18);
  float md = max(dot(d, uMoonDir), 0.);
  cov *= 1.0 - uCloudBreak * smoothstep(0.86, 0.985, md);
  return cov * smoothstep(0.0, 0.03, d.y);
}

vec3 starField(vec3 d){
  if (uStars <= 0.001 || d.y < -0.02) return vec3(0.);
  vec3 acc = vec3(0.);
  for (int l = 0; l < 2; l++){
    float sc = l == 0 ? 160.0 : 70.0;
    vec3 p = d * sc;
    vec3 c = floor(p);
    float h = hash13(c + float(l) * 17.0);
    float th = l == 0 ? 0.972 : 0.992;
    if (h > th){
      vec3 o = vec3(hash13(c + 1.3), hash13(c + 2.7), hash13(c + 5.1)) * 0.6 + 0.2;
      float r = length(fract(p) - o);
      float tw = 0.55 + 0.45 * sin(uTime * (0.7 + h * 2.3) + h * 61.0);
      float b = smoothstep(0.32, 0.0, r) * tw * ((h - th) / (1.0 - th) * 0.8 + 0.2);
      acc += b * (l == 0 ? vec3(0.85, 0.9, 1.0) : vec3(1.0, 0.95, 0.88) * 1.6);
    }
  }
  return acc * uStars * smoothstep(-0.02, 0.2, d.y);
}

vec3 skyColor(vec3 d, bool withClouds){
  vec3 col = skyGradient(d);
  float md = dot(d, uMoonDir);
  float r = uMoonSize * 0.01745;
  float disc = smoothstep(cos(r), cos(r * 0.8), md);
  col += starField(d) * (1.0 - disc);
  col = mix(col, uMoonColor * 1.8, disc * uMoonVisible);
  if (withClouds){
    float c = cloudDensity(d);
    float mdp = max(md, 0.);
    vec3 body = mix(uSkyTop * 0.7, uSkyHorizon * 0.62, smoothstep(0.45, 0.0, d.y)) * (1.0 - uCloudDark * 0.65);
    vec3 cc = body + uGlow * (pow(mdp, 120.0) * 0.6 + pow(mdp, 40.0) * 0.035) * (1.0 - uCloudDark * 0.7);
    col = mix(col, cc, c * 0.94);
  }
  if (d.y < 0.0) col = mix(col, fogTint(d), smoothstep(0.0, -0.04, d.y));
  return col;
}
`;

export const FOG = /* glsl */ `
vec3 applyFog(vec3 col, vec3 wpos){
  vec3 dv = wpos - cameraPosition;
  float dist = length(dv);
  if (uUnderwater > 0.5){
    float f = 1.0 - exp(-dist * 0.016);
    float depthLight = exp(-max(-wpos.y, 0.0) * 0.010);
    vec3 fc = uFogColor * exp(-uDepth * 0.011) * (0.55 + 0.45 * depthLight);
    return mix(col, fc, f);
  }
  float f = 1.0 - exp(-pow(dist * uFogDensity, 1.35));
  return mix(col, fogTint(normalize(dv)), clamp(f, 0.0, 1.0));
}
`;
