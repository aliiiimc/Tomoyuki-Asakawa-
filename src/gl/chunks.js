// Shared GLSL: noise, atmospheric sky, painterly clouds, lighting & fog.
// Every shader in the unified world spreads U from engine/uniforms.js so the
// sea, terrain, pines, meadow, path, and coastal house breathe as one painting.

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
uniform float uFogDensity, uUnderwater, uDepth, uWind, uRain, uSnow;
`;

export const SKY = /* glsl */ `
float towardLight(vec3 d){
  vec2 a = normalize(d.xz + 1e-5), b = normalize(uMoonDir.xz + 1e-5);
  return max(dot(a, b), 0.);
}

vec3 skyGradient(vec3 d){
  float y = max(d.y, 0.0);
  // Three-band painterly sky: misty horizon -> mid twilight -> deep zenith
  vec3 mid = mix(uSkyHorizon, uSkyTop, 0.42);
  vec3 col = mix(uSkyHorizon, mid, smoothstep(0.0, 0.24, y));
  col = mix(col, uSkyTop, smoothstep(0.18, 0.85, y));

  float md = max(dot(d, uMoonDir), 0.0);
  float tl = towardLight(d);
  // Broad horizon luminescence (Whistler / Shinkai band)
  col += uGlow * exp(-y * 16.0) * (0.045 + 0.28 * pow(tl, 5.0));
  col += uGlow * exp(-y * 4.5) * 0.06 * pow(tl, 3.0);

  float vis = 0.35 + 0.65 * uMoonVisible;
  col += uGlow * (pow(md, 18.0) * 0.025 + pow(md, 140.0) * 0.12) * vis;
  col += uMoonColor * pow(md, 700.0) * 0.45 * vis;
  return col;
}

vec3 fogTint(vec3 d){
  float tl = towardLight(d);
  return uFogColor + uGlow * 0.14 * pow(tl, 6.0);
}

// Layered volumetric-feel painterly clouds with illuminated silver/gold rims
vec2 cloudSample(vec3 d){
  if (d.y <= 0.002) return vec2(0.0);
  float h = d.y + 0.12;
  // Render a cloud layer at world altitude, not a camera-locked backdrop.
  // The near bank shows parallax as you cross the island or rise in Cinema.
  vec2 uv = d.xz / h * (0.68 - cameraPosition.y * 0.00037) + cameraPosition.xz * 0.00037;
  vec2 w = vec2(uCloudTime * 0.016, uCloudTime * 0.004);

  vec2 lightOff = normalize(uMoonDir.xz + 1e-4) * 0.09;
#ifdef LOW_POWER
  float n = fbm3(uv * 1.15 + w) * 1.10;
  float nLit = fbm3((uv + lightOff) * 1.15 + w) * 1.10;
#else
  // Lower and upper banks move at different speeds. A nearby sample
  // toward the source estimates how much of the edge sees direct light.
  vec2 warp = vec2(vnoise(uv * 0.9 + w * 0.7), vnoise(uv * 0.9 - w * 0.5 + 4.2));
  vec2 base = (uv + (warp - 0.5) * 0.43) * 1.15 + w;
  float cirrus = fbm3(uv * vec2(2.6, 4.1) - w * 1.4);
  float n = fbm(base) * 0.75 + cirrus * 0.25;
  float nLit = fbm3(base + lightOff) * 0.83 + cirrus * 0.25;
#endif
  float cov = smoothstep(1.0 - uCloudCover * 0.96, 1.38 - uCloudCover * 0.85, n + 0.18);
  float md = max(dot(d, uMoonDir), 0.0);
  cov *= 1.0 - uCloudBreak * smoothstep(0.84, 0.985, md);
  cov *= smoothstep(0.0, 0.055, d.y);

  // Positive edge = cloud side facing the moon/sun
  float litRim = clamp((n - nLit) * 3.6 + 0.35, 0.0, 1.0);
  return vec2(cov, litRim);
}

vec3 starField(vec3 d){
  if (uStars <= 0.001 || d.y < -0.02) return vec3(0.);
  vec3 acc = vec3(0.);
  for (int l = 0; l < 2; l++){
    float sc = l == 0 ? 175.0 : 75.0;
    vec3 p = d * sc;
    vec3 c = floor(p);
    float h = hash13(c + float(l) * 17.0);
    float th = l == 0 ? 0.972 : 0.991;
    if (h > th){
      vec3 o = vec3(hash13(c + 1.3), hash13(c + 2.7), hash13(c + 5.1)) * 0.6 + 0.2;
      float r = length(fract(p) - o);
      float tw = 0.55 + 0.45 * sin(uTime * (0.7 + h * 2.3) + h * 61.0);
      float b = (1.0 - smoothstep(0.0, 0.32, r)) * tw * ((h - th) / (1.0 - th) * 0.85 + 0.15);
      acc += b * (l == 0 ? vec3(0.84, 0.91, 1.0) : vec3(1.0, 0.95, 0.86) * 1.6);
    }
  }
  // Faint starry haze band (Milky Way mist)
  float lane = d.x * 0.65 - d.y * 0.75 + 0.22;
  float band = exp(-lane * lane * 14.0);
  float neb = fbm3(d.xz * 4.0 + d.y * 3.0) * band * 0.08;
  acc += vec3(0.55, 0.66, 0.85) * neb;
  return acc * uStars * smoothstep(-0.02, 0.18, d.y);
}

vec3 skyColor(vec3 d, bool withClouds){
  vec3 col = skyGradient(d);
  float md = dot(d, uMoonDir);
  float r = uMoonSize * 0.01745;
  float disc = smoothstep(cos(r * 1.05), cos(r * 0.92), md);
  col += starField(d) * (1.0 - disc);
  if (disc > 0.0) {
    vec2 local = (d.xy - uMoonDir.xy) / max(r, 0.0001);
    float maria = smoothstep(0.30, 0.74, fbm3(local * 2.9));
    float limb = smoothstep(0.3, 1.0, length(local));
    col = mix(col, uMoonColor * (1.64 - 0.38 * maria - 0.16 * limb), disc * uMoonVisible);
  }
  if (withClouds){
    vec2 cl = cloudSample(d);
    float c = cl.x;
    float rim = cl.y;
    float mdp = max(md, 0.);
    vec3 shadowCol = mix(uSkyTop * 0.52, uSkyHorizon * 0.48, (1.0 - smoothstep(0.0, 0.55, d.y))) * (1.0 - uCloudDark * 0.55);
    vec3 litCol = mix(uSkyHorizon * 0.88, uGlow * 0.72, 0.45) * (1.0 - uCloudDark * 0.4);
    vec3 cc = mix(shadowCol, litCol, rim * 0.75 + 0.15);
    // Silver lining around moon/sun
    float silver = (pow(mdp, 90.0) * 0.55 + pow(mdp, 24.0) * 0.08) * (1.0 - uCloudDark * 0.55);
    cc += uGlow * silver * (0.4 + 0.8 * rim);
    col = mix(col, cc, c * 0.92);
  }
  if (d.y < 0.0) col = mix(col, fogTint(d), smoothstep(0.0, 0.05, -d.y));
  return col;
}
`;

export const FOG = /* glsl */ `
// All surfaces, the underside of the ocean and the far water column fade
// into the same directional scattering colour. Red attenuates first.
vec3 seaScatter(vec3 d){
  float up = smoothstep(-0.74, 0.68, d.y);
  vec3 deep = mix(vec3(0.003, 0.018, 0.046), vec3(0.016, 0.106, 0.155), up);
  vec3 hue = mix(deep, uFogColor * vec3(0.21, 0.72, 0.96), 0.33);
  return hue * exp(-uDepth * 0.012) * (0.25 + 0.9 * up);
}

vec3 applyFog(vec3 col, vec3 wpos){
  vec3 dv = wpos - cameraPosition;
  float dist = max(length(dv), 0.0001);
  vec3 dir = dv / dist;
  if (uUnderwater > 0.0) {
    vec3 transmission = exp(-dist * vec3(0.045, 0.026, 0.020));
    vec3 throughSea = mix(seaScatter(dir), col, transmission);
    if (uUnderwater >= 1.0) return throughSea;
    col = mix(col, throughSea, uUnderwater);
  }
  // High aerial shots look through less ground-hugging sea mist.
  float altitude = max(wpos.y, 0.0) + max(cameraPosition.y, 0.0);
  float heightMist = exp(-altitude * 0.007);
  float dens = uFogDensity * (0.36 + 0.84 * heightMist);
  float f = 1.0 - exp(-pow(dist * dens, 1.32));
  return mix(col, fogTint(dir), f * (1.0 - uUnderwater));
}
`;

// Unified painterly shading model (Ghibli x Shinkai x Whistler):
// Soft wrapped diffuse + sky/ground hemisphere bounce + moonlight rim + wet sheen + snow cap.
export const PAINTERLY_LIGHT = /* glsl */ `
vec3 painterlyLight(vec3 albedo, vec3 N, vec3 V, float roughness, float translucency, float ao){
  // Half-Lambert wrap for soft painterly shadow rolloff
  float ndl = dot(N, uMoonDir);
  float diff = clamp(ndl * 0.55 + 0.45, 0.0, 1.0);
  diff = smoothstep(0.08, 0.95, diff) * (0.28 + 0.72 * max(ndl, 0.0));

  // Rich chromatic shadows from sky dome & coastal bounce
  vec3 ambTop = uSkyHorizon * 0.34 + uSkyTop * 0.28 + uGlow * 0.06;
  vec3 ambBot = uWaterDeep * 0.42 + uLand * 0.45;
  vec3 ambient = mix(ambBot, ambTop, N.y * 0.5 + 0.5) * ao;

  // Direct moonlight / golden hour sunlight
  float moonStr = (0.32 + 0.78 * uMoonVisible) * (1.0 - uCloudCover * 0.42 * (1.0 - uCloudBreak));
  vec3 direct = (uMoonColor * 0.62 + uGlow * 0.38) * diff * moonStr;

  // Painterly Fresnel rim light catching grazing edges of pines, rocks & architecture
  float ndv = dot(N, V);
  float fres = pow(1.0 - clamp(ndv, 0.0, 1.0), 3.2) * smoothstep(-0.08, 0.28, ndv);
  float rimAlign = smoothstep(-0.2, 0.85, dot(-V, uMoonDir) * 0.5 + 0.5);
  vec3 rim = uGlow * fres * rimAlign * (0.14 + 0.22 * uMoonVisible) * (1.0 - roughness * 0.5);

  // Backlit subsurface scattering (leaves, grass, petals, curtains)
  vec3 sss = vec3(0.0);
  if (translucency > 0.01){
    float back = pow(max(dot(-V, uMoonDir), 1e-4), 3.0);
    sss = albedo * (uGlow * 0.65 + uMoonColor * 0.35) * back * translucency * (0.35 + 0.85 * uMoonVisible);
  }

  // Wet rain sheen & waxed wood specular
  vec3 spec = vec3(0.0);
  float wet = uRain * (1.0 - uSnow * 0.8);
  if (wet > 0.01 || roughness < 0.65){
    vec3 H = normalize(uMoonDir + V + vec3(0.0, 1e-4, 0.0));
    float shin = mix(14.0, 96.0, clamp(1.0 - roughness + wet * 0.5, 0.0, 1.0));
    float ndh = max(dot(N, H), 0.0);
    float s = ndh > 0.0 ? pow(ndh, shin) : 0.0;
    spec = uWaterLight * s * (0.08 * (1.0 - roughness) + wet * 0.28);
  }

  return albedo * (ambient + direct) + rim + sss + spec;
}
`;
