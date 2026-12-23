// Shared GLSL: noise, wind, sky, light with cast shadows, and aerial perspective.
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
uniform vec3 uSkyTop, uSkyMid, uSkyHorizon, uGlow, uMoonColor, uWaterDeep, uWaterLight, uFogColor, uLand;
uniform vec3 uMoonDir;
uniform float uMoonSize, uMoonVisible, uSun, uSunPower, uCloudCover, uCloudDark, uCloudBreak, uStars;
uniform float uFogDensity, uUnderwater, uDepth, uWind, uRain, uSnow, uPlankton;
`;

// One wind for the grass, the pines, the flowers and the petals. Fronts of
// gusts cross the island from the sea; between two of them, the air rests.
// Needs NOISE and COMMON_UNIFORMS. Returns x: gust 0..1, y: flutter -1..1.
export const WIND = /* glsl */ `
vec2 windAt(vec2 p){
  vec2 q = p * 0.031 - uTime * vec2(0.27, 0.16);
  float front = vnoise(q) * 0.68 + vnoise(q * 2.7 + 7.3 - uTime * 0.11) * 0.32;
  float gust = smoothstep(0.22, 0.84, front) * (0.30 + 0.90 * uWind);
  float flutter = sin(uTime * 2.9 + p.x * 0.71 + p.y * 0.53) * 0.6 + sin(uTime * 4.7 - p.x * 0.37 + p.y * 1.13) * 0.4;
  return vec2(gust, flutter * (0.35 + gust));
}
`;

// Shared colour of the turf: the ground and the blades that grow out of it
// must agree, or the edge of the grass field shows as a ring around the eye.
export const MEADOW = /* glsl */ `
vec3 meadowTone(vec2 xz){
  float big = fbm3(xz * 0.027 + 3.1);
  float mid = vnoise(xz * 0.13);
  vec3 c = mix(vec3(0.085, 0.165, 0.050), vec3(0.175, 0.275, 0.070), smoothstep(0.24, 0.66, big));
  c = mix(c, vec3(0.330, 0.310, 0.110), smoothstep(0.50, 0.92, mid * 0.62 + big * 0.52) * 0.62);
  return c;
}
`;

// Panorama <-> direction. Elevation is square-rooted: the horizon, where the
// clouds are smallest, receives most of the rows.
export const DOME = /* glsl */ `
vec2 domeUV(vec3 d){
  return vec2(atan(d.x, -d.z) * 0.15915494 + 0.5, sqrt(asin(clamp(d.y, 0.0, 1.0)) * 0.63661977));
}
vec3 domeDir(vec2 uv){
  float el = uv.y * uv.y * 1.57079633, az = (uv.x - 0.5) * 6.28318531;
  return vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
}
`;

export const SKY = /* glsl */ `
uniform sampler2D uCloudMap;
${DOME}
float towardLight(vec3 d){
  vec2 a = normalize(d.xz + 1e-5), b = normalize(uMoonDir.xz + 1e-5);
  return max(dot(a, b), 0.);
}

vec3 skyGradient(vec3 d){
  float y = max(d.y, 0.0);
  float tl = towardLight(d);
  float md = max(dot(d, uMoonDir), 0.0);
  // Horizon, afterglow, zenith. Opposite the light the afterglow comes down
  // to the sea: the blue-rose girdle of a real dusk.
  float lift = mix(0.55, 1.0, tl);
  vec3 col = mix(uSkyHorizon, uSkyMid, 1.0 - exp(-y * 9.5 / lift));
  col = mix(col, uSkyTop, 1.0 - exp(-pow(y * 2.35, 1.55)));
  // Forward scattering in the humid air just over the water.
  float vis = 0.30 + 0.70 * uMoonVisible;
  col += uGlow * exp(-y * 15.0) * (0.03 + 0.26 * tl * tl * tl);
  col += uGlow * (0.060 * pow(md, 5.0) + 0.13 * pow(md, 28.0)) * exp(-y * 1.3) * vis;
  col += mix(uGlow, uMoonColor, 0.5) * (0.17 * pow(md, 190.0) + 0.34 * pow(md, 1400.0)) * vis * (1.0 + 1.6 * uSun);
  return col;
}

vec3 fogTint(vec3 d){
  float tl = towardLight(d);
  return uFogColor + uGlow * 0.16 * pow(tl, 6.0) * (0.6 + 0.4 * uSunPower);
}

vec3 starField(vec3 d){
  if (uStars <= 0.001 || d.y < -0.02) return vec3(0.);
  vec3 acc = vec3(0.);
  // The galaxy: a bright core split by a dark, branching rift.
  vec3 pole = normalize(vec3(0.74, 0.52, 0.42));
  float lat = dot(d, pole);
  vec3 u = normalize(cross(pole, vec3(0.0, 1.0, 0.0))), v = cross(u, pole);
  float lon = atan(dot(d, v), dot(d, u));
  vec2 g = vec2(lon * 2.2, lat * 3.6);
  float dust = fbm(g * 2.3 + 1.7), veil = fbm3(g * vec2(1.3, 2.4) - 4.0);
  float core = 0.55 + 0.45 * cos(lon - 0.55);
  float river = exp(-lat * lat * (21.0 + 26.0 * dust)) * (0.35 + 0.95 * veil);
  float rift = smoothstep(0.38, 0.66, dust) * exp(-121.0 * (lat + 0.035 + 0.12 * (veil - 0.5)) * (lat + 0.035 + 0.12 * (veil - 0.5)));
  river *= 1.0 - 0.86 * rift;
  acc += mix(vec3(0.20, 0.27, 0.47), vec3(0.62, 0.50, 0.43), core * river) * river * (0.16 + 0.36 * core);
  for (int l = 0; l < 3; l++){
    float sc = l == 0 ? 340.0 : l == 1 ? 170.0 : 62.0;
    vec3 p = d * sc, c = floor(p);
    float h = hash13(c + float(l) * 17.0);
    float th = (l == 0 ? 0.985 : l == 1 ? 0.988 : 0.993) - river * (l == 0 ? 0.10 : 0.02);
    if (h > th){
      vec3 o = vec3(hash13(c + 1.3), hash13(c + 2.7), hash13(c + 5.1)) * 0.6 + 0.2;
      float r = length(fract(p) - o);
      float mag = pow((h - th) / (1.0 - th), 3.0);
      float tw = 0.72 + 0.28 * sin(uTime * (1.1 + h * 3.0) + hash13(c) * 61.0);
      float b = exp(-r * r * (l == 2 ? 230.0 : 46.0)) * tw * (0.20 + 2.6 * mag);
      float hue = hash13(c + 9.4);
      acc += b * mix(vec3(0.68, 0.82, 1.25), vec3(1.22, 0.92, 0.66), smoothstep(0.35, 0.95, hue));
    }
  }
  // One falling star now and then, never twice along the same line.
  float slot = floor(uTime / 11.0), life = fract(uTime / 11.0) * 9.0;
  if (life < 1.0){
    vec2 s = hash22(vec2(slot, 4.7));
    vec3 from = normalize(vec3(s.x * 1.8 - 0.9, 0.42 + 0.34 * s.y, -1.0));
    vec3 way = normalize(vec3(0.62 * (s.y > 0.5 ? 1.0 : -1.0), -0.42, 0.1));
    vec3 head = from + way * life * 0.42;
    vec3 rel = d * dot(head, head) / max(dot(d, head), 0.2) - head;
    float along = -dot(rel, way), off = length(rel + way * along);
    acc += vec3(1.0, 0.95, 0.86) * 2.6 * exp(-off * off * 420000.0) * smoothstep(0.0, 0.004, along) * exp(-along * 24.0) * sin(life * 3.14159);
  }
  return acc * uStars * smoothstep(-0.02, 0.24, d.y);
}

// The last degree above the sea holds too few rows to hold a cloud: only haze.
vec4 cloudAt(vec3 d){ return mix(vec4(0.0, 0.0, 0.0, 1.0), texture2D(uCloudMap, domeUV(d)), smoothstep(0.006, 0.040, d.y)); }

// Colour the baked densities with the palette of the moment.
vec3 cloudOver(vec3 col, vec3 d, vec4 cl){
  float opaque = 1.0 - cl.a;
  vec3 direct = (uMoonColor * 0.40 + uGlow * 0.36) * (0.30 + 0.54 * uSunPower) * (1.0 - 0.72 * uCloudDark) * (0.55 + 0.45 * uMoonVisible);
  vec3 above = (uSkyMid * 0.60 + uSkyTop * 0.66 + uSkyHorizon * 0.12) * (1.0 - 0.52 * uCloudDark);
  vec3 below = (uSkyHorizon * 0.20 + uSkyMid * 0.16 + uSkyTop * 0.34) * (1.0 - 0.66 * uCloudDark);
  vec3 far = skyGradient(vec3(d.x, 0.03, d.z)) * 0.97;
  float clear = max(opaque - cl.b, 0.0);
  float high = min(cl.g, clear);
  return col * cl.a + direct * cl.r + above * high + below * (clear - high) + far * cl.b;
}

vec3 skyColor(vec3 d, bool withClouds){
  vec3 col = skyGradient(d);
  float md = dot(d, uMoonDir);
  float r = uMoonSize * 0.01745;
  float disc = smoothstep(cos(r * 1.03), cos(r * 0.95), md) * uMoonVisible;
  col += starField(d) * (1.0 - disc);
  if (disc > 0.0){
    vec3 side = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
    vec2 local = vec2(dot(d, side), dot(d, cross(side, uMoonDir))) / max(r, 0.0001);
    float maria = smoothstep(0.34, 0.66, fbm(local * 1.7 + 2.3));
    float ray = fbm3(local * 7.0);
    float limb = sqrt(max(1.0 - dot(local, local), 0.0));
    vec3 moon = uMoonColor * (1.75 - 0.72 * maria + 0.35 * (ray - 0.5)) * (0.72 + 0.28 * limb);
    vec3 sun = mix(uGlow, uMoonColor, 0.6) * (4.0 + 5.0 * limb);
    col = mix(col, mix(moon, sun, uSun), disc);
  }
  if (withClouds) col = cloudOver(col, d, cloudAt(d));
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

vec3 throughWater(vec3 col, vec3 dir, float dist){
  vec3 transmission = exp(-dist * vec3(0.045, 0.026, 0.020));
  return mix(seaScatter(dir), col, transmission);
}

vec3 applyFog(vec3 col, vec3 wpos){
  vec3 dv = wpos - cameraPosition;
  float dist = max(length(dv), 0.0001);
  vec3 dir = dv / dist;
  if (uUnderwater > 0.0) {
    vec3 throughSea = throughWater(col, dir, dist);
    if (uUnderwater >= 1.0) return throughSea;
    col = mix(col, throughSea, uUnderwater);
  }
  // High aerial shots look through less ground-hugging sea mist. The mirror
  // camera is below the surface: use the height of the eye it stands for.
  float altitude = max(wpos.y, 0.0) + abs(cameraPosition.y);
  float heightMist = exp(-altitude * 0.011);
  float dens = uFogDensity * (0.24 + 0.72 * heightMist);
  float f = 1.0 - exp(-pow(dist * dens, 1.32));
  return mix(col, fogTint(dir), f * (1.0 - uUnderwater));
}
`;

// Sun and moon shadows, two cascades, plus the slow shade of passing clouds.
const SHADOWS = /* glsl */ `
uniform sampler2DShadow uShadowNear, uShadowFar;
uniform mat4 uShadowMatNear, uShadowMatFar;
float grainAngle(vec2 p){ return 6.2831853 * fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float softTap(sampler2DShadow map, vec3 c, float radius, float turn){
  float s = 0.0;
  for (int i = 0; i < SHADOW_TAPS; i++){
    float r = sqrt((float(i) + 0.5) / float(SHADOW_TAPS)) * radius, a = float(i) * 2.399963 + turn;
    s += texture(map, vec3(c.xy + r * vec2(cos(a), sin(a)), c.z));
  }
  return s / float(SHADOW_TAPS);
}
float sunShadow(vec3 wpos, vec3 n){
  if (wpos.y < -3.0) return 1.0;
  float slope = 1.0 - clamp(dot(n, uMoonDir), 0.0, 1.0);
  float turn = grainAngle(gl_FragCoord.xy);
  // Seen from a step away a wide penumbra breaks into weave: tighten it close by.
  float tight = mix(0.42, 1.0, smoothstep(2.5, 16.0, distance(cameraPosition, wpos)));
  vec3 a = (uShadowMatNear * vec4(wpos + n * (0.035 + 0.075 * slope), 1.0)).xyz;
  vec2 e = abs(a.xy - 0.5);
  float inner = 1.0 - smoothstep(0.40, 0.49, max(e.x, e.y));
  if (a.z <= 0.0 || a.z >= 1.0) inner = 0.0;
  float s = 1.0;
  if (inner < 1.0){
    vec3 b = (uShadowMatFar * vec4(wpos + n * (0.22 + 0.34 * slope), 1.0)).xyz;
    vec2 k = abs(b.xy - 0.5);
    if (max(k.x, k.y) < 0.497 && b.z < 1.0) s = softTap(uShadowFar, b - vec3(0.0, 0.0, 0.0006), 0.0011, turn);
  }
  if (inner > 0.0) s = mix(s, softTap(uShadowNear, a - vec3(0.0, 0.0, 0.00025), 0.0014 * tight, turn), inner);
  float drifting = smoothstep(0.42, 0.66, vnoise(wpos.xz * 0.0125 - uCloudTime * vec2(0.21, 0.062)));
  return s * (1.0 - 0.52 * drifting * smoothstep(0.1, 0.5, uCloudCover));
}
`;

// Unified painterly shading model (Ghibli x Shinkai x Whistler):
// Soft wrapped diffuse + sky/ground hemisphere bounce + moonlight rim + wet sheen + snow cap.
// painterlyLight() is a macro so that every surface, wherever it declares its
// vWorld varying, receives the cast shadows without having to ask for them.
export const PAINTERLY_LIGHT = /* glsl */ `
#ifndef SHADOW_TAPS
#define SHADOW_TAPS 8
#endif
${SHADOWS}
#define painterlyLight(albedo, N, V, roughness, translucency, ao) painterlyLit(albedo, N, V, roughness, translucency, ao, sunShadow(vWorld, N))
vec3 painterlyLit(vec3 albedo, vec3 N, vec3 V, float roughness, float translucency, float ao, float shade){
  // Half-Lambert wrap for soft painterly shadow rolloff
  float ndl = dot(N, uMoonDir);
  float diff = clamp(ndl * 0.55 + 0.45, 0.0, 1.0);
  diff = smoothstep(0.08, 0.95, diff) * (0.28 + 0.72 * max(ndl, 0.0));

  // Shadows are never grey: the zenith tints what faces up, the bright
  // horizon what faces out, and the ground gives some of its warmth back.
  vec3 ambTop = uSkyTop * 0.56 + uSkyMid * 0.34 + uSkyHorizon * 0.12;
  vec3 ambSide = uSkyHorizon * 0.34 + uSkyMid * 0.20;
  vec3 ambBot = uWaterDeep * 0.30 + uLand * 0.42 + uSkyHorizon * 0.07;
  vec3 ambient = N.y > 0.0 ? mix(ambSide, ambTop, N.y) : mix(ambSide, ambBot, -N.y);
  // Sky light is blue, but it has crossed cloud, sea and sand on its way.
  ambient = mix(ambient, vec3(dot(ambient, vec3(0.30, 0.52, 0.18))), 0.34) * ao;

  // Direct moonlight / golden hour sunlight
  float veil = 1.0 - uCloudCover * 0.40 * (1.0 - uCloudBreak);
  float power = (0.34 + 0.86 * uMoonVisible) * veil * uSunPower;
  vec3 source = uMoonColor * 0.60 + uGlow * 0.40;
  vec3 direct = source * diff * power * mix(0.10, 1.0, shade);

  // Rim light catching grazing edges of pines, rocks & architecture
  float ndv = dot(N, V);
  float fres = pow(1.0 - clamp(ndv, 0.0, 1.0), 3.2) * smoothstep(-0.08, 0.28, ndv);
  float rimAlign = smoothstep(-0.2, 0.85, dot(-V, uMoonDir) * 0.5 + 0.5);
  vec3 rim = uGlow * fres * rimAlign * (0.14 + 0.22 * uMoonVisible) * (1.0 - roughness * 0.5) * (0.35 + 0.65 * shade);

  // Backlit subsurface scattering (leaves, grass, petals, curtains)
  vec3 sss = vec3(0.0);
  if (translucency > 0.01){
    float facing = max(dot(-V, uMoonDir), 0.0);
    float back = 0.22 + 1.15 * facing * facing * facing;
    sss = albedo * source * back * translucency * power * (0.15 + 0.85 * shade);
  }

  // Wet rain sheen & waxed wood specular
  vec3 spec = vec3(0.0);
  float wet = uRain * (1.0 - uSnow * 0.8);
  if (wet > 0.01 || roughness < 0.65){
    vec3 H = normalize(uMoonDir + V + vec3(0.0, 1e-4, 0.0));
    float shin = mix(14.0, 96.0, clamp(1.0 - roughness + wet * 0.5, 0.0, 1.0));
    float ndh = max(dot(N, H), 0.0);
    float s = ndh > 0.0 ? pow(ndh, shin) : 0.0;
    spec = uWaterLight * s * (0.10 * (1.0 - roughness) + wet * 0.28) * (0.2 + 0.8 * shade);
  }

  return albedo * (ambient + direct) + rim + sss + spec;
}
`;
