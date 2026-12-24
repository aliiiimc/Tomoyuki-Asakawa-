import * as THREE from 'three';

// Shared uniforms: every material spreads this object, so one write updates all shaders.
const c = () => ({ value: new THREE.Color() });
const f = (v = 0) => ({ value: v });

export const U = {
  uTime: f(),
  uWaveTime: f(),
  uCloudTime: f(),

  uSkyTop: c(),
  uSkyMid: c(),
  uSkyHorizon: c(),
  uGlow: c(),
  uMoonColor: c(),
  uWaterDeep: c(),
  uWaterLight: c(),
  uFogColor: c(),
  uLand: c(),

  uMoonDir: { value: new THREE.Vector3(0, 0.2, -1).normalize() },
  uMoonSize: f(1),
  uMoonVisible: f(0),
  uSun: f(0),       // 0 = the moon, 1 = the sun: changes the disc and its glare
  uSunPower: f(1),  // direct light against sky light
  uCloudCover: f(0.6),
  uCloudDark: f(0.3),
  uCloudBreak: f(0),
  uStars: f(0),

  uGlitter: f(1),
  uGlitterWidth: f(0.5),
  uWaveHeight: f(1),
  uChop: f(0.4),
  uTremble: f(0),
  uPlankton: f(0),  // light in the water of the lagoon when it is touched
  uTrembleCenter: { value: new THREE.Vector2(-40, -120) },
  uRipples: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, -100, 0)) },

  uWind: f(0.2),
  uRain: f(0),
  uSnow: f(0),
  uRays: f(0),
  uPines: f(1),
  uFigure: f(0),
  uFogDensity: f(0.0012),

  // Written once per frame by src/render/*, sampled by every surface.
  uCloudMap: f(null),
  uShadowNear: f(null),
  uShadowFar: f(null),
  uShadowMatNear: { value: new THREE.Matrix4() },
  uShadowMatFar: { value: new THREE.Matrix4() },
  uEye: { value: new THREE.Vector3() },

  uUnderwater: f(0),
  uDepth: f(0),
};

// Mood keys that are colours (blended as colours, written to uniforms by name).
export const COLOR_KEYS = [
  'skyTop', 'skyMid', 'skyHorizon', 'glow', 'moonColor', 'waterDeep', 'waterLight', 'fogColor', 'land',
];
