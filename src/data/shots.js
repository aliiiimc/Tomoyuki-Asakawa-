// Camera vocabulary. Water is the plane y = 0; the open sea lies toward -z;
// the hill rises on the right, its ridge running down to the water on the left.
// pos / target in world units (~ metres), fov in degrees.

export const SHOTS = {
  cover: { pos: [0, 40, 64], target: [-12, 2, -260], fov: 42 },
  coverNear: { pos: [-8, 32, 40], target: [-18, 3, -260], fov: 40 },
  open: { pos: [-42, 19, -24], target: [-52, 5, -320], fov: 45 },
  drift: { pos: [-72, 12, -52], target: [-86, 7, -360], fov: 46 },
  low: { pos: [-56, 3.4, -72], target: [-60, 2.6, -340], fov: 42 },
  lowClose: { pos: [-58, 1.7, -96], target: [-60, 1.5, -340], fov: 34 },
  swell: { pos: [-62, 8, -84], target: [-72, 11, -340], fov: 52 },
  high: { pos: [-50, 130, 40], target: [-72, 0, -420], fov: 52 },
  hill: { pos: [30, 38, 42], target: [-30, 12, -160], fov: 44 },
  tearsShot: { pos: [12, 30, 54], target: [-22, 8, -200], fov: 40 },
  sorrow: { pos: [-30, 9, -12], target: [-40, 7, -320], fov: 40 },
  sorrowClose: { pos: [-36, 4.2, -42], target: [-40, 4, -320], fov: 38 },
  figure: { pos: [-9.6, 13.7, 6.4], target: [-38, 14, -200], fov: 34 },
  pullback: { pos: [20, 120, 200], target: [-30, 0, -150], fov: 50 },
  vast: { pos: [40, 420, 700], target: [-60, 0, -300], fov: 55 },
  dive: { pos: [-70, 6, -120], target: [-75, -20, -320], fov: 50 },
  under: { pos: [-70, -14, -140], target: [-72, -35, -320], fov: 55 },
  deep: { pos: [-70, -70, -160], target: [-70, -110, -330], fov: 58 },
  ascend: { pos: [-70, -45, -160], target: [-68, 40, -250], fov: 60 },
  emerge: { pos: [-70, 2.2, -170], target: [-80, 4, -450], fov: 46 },
  horizon: { pos: [-40, 6, -60], target: [-50, 8, -420], fov: 44 },
  starsWide: { pos: [-30, 10, -30], target: [-40, 42, -420], fov: 58 },
};
