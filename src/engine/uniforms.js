import * as THREE from 'three';

// Shared uniforms: every material spreads this object, so one write updates all shaders.
const c = () => ({ value: new THREE.Color() });
const f = (v = 0) => ({ value: v });

export const U = {
  uTime: f(),
  uWaveTime: f(),
  uCloudTime: f(),

  uSkyTop: c(),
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
  uCloudCover: f(0.6),
  uCloudDark: f(0.3),
  uCloudBreak: f(0),
  uStars: f(0),

  uGlitter: f(1),
  uGlitterWidth: f(0.5),
  uWaveHeight: f(1),
  uChop: f(0.4),
  uTremble: f(0),
  uTrembleCenter: { value: new THREE.Vector2(-40, -120) },
  uRipples: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, -100, 0)) },

  uWind: f(0.2),
  uRain: f(0),
  uSnow: f(0),
  uRays: f(0),
  uPines: f(1),
  uFigure: f(0),
  uFogDensity: f(0.0012),

  uUnderwater: f(0),
  uDepth: f(0),
};

// Mood keys that are colours (blended as colours, written to uniforms by name).
export const COLOR_KEYS = [
  'skyTop', 'skyHorizon', 'glow', 'moonColor', 'waterDeep', 'waterLight', 'fogColor', 'land',
];
