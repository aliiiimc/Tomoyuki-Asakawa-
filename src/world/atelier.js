import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Bring static parts into a single house-local coordinate system. Each opaque
// finish is drawn once, even on the chair, relief lattice and individual tiles.
// Animated attachments, glass, curtains and particles keep their own transforms.
export function batchAtelier(group, dynamic) {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert();
  const bins = new Map();
  group.traverse((part) => {
    if (!part.isMesh || part.material.transparent || dynamic.has(part)) return;
    if (!bins.has(part.material)) bins.set(part.material, []);
    bins.get(part.material).push(part);
  });
  const retired = new Set();
  for (const [material, pieces] of bins) {
    if (pieces.length < 2) continue;
    const local = pieces.map((m) => {
      const g = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, m.matrixWorld));
      return g.index ? g : g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    });
    const batch = mergeGeometries(local, false);
    local.forEach((g) => g.dispose());
    if (!batch) continue;
    for (const m of pieces) {
      retired.add(m.geometry);
      m.removeFromParent();
    }
    group.add(new THREE.Mesh(batch, material));
  }
  retired.forEach((g) => g.dispose());
}

export function dressAtelier({ group, box, cedar, dark, plaster, tile, paper, brass, indigo, washi, height }) {
  function part(g, mat, x, y, z) {
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  }
  // Closed kirizuma gables, plaster framed by cedar posts and layered kawara.
  // The peak, trim, battens, ceramic ribs and end caps share one roof pitch.
  const span = 4.18, rise = 1.49, depth = 9.84, midZ = 0.39;
  const pitch = Math.atan2(rise, span), len = Math.hypot(span, rise);
  const ridge = height + 1.38;
  const yAt = (x) => ridge - Math.abs(x) * rise / span;
  const gable = new THREE.Shape();
  gable.moveTo(-3.21, height);
  gable.lineTo(-3.21, yAt(3.21));
  gable.lineTo(0, ridge);
  gable.lineTo(3.21, yAt(3.21));
  gable.lineTo(3.21, height);
  gable.closePath();
  for (const s of [-1, 1]) {
    part(new THREE.ExtrudeGeometry(gable, { depth: .16, bevelEnabled: false }), plaster, 0, 0, s * 3.4 - .08);
    const fz = s * 3.57;
    box(6.62, .21, .22, dark, 0, height, fz);
    for (let i = -3; i <= 3; i++) {
      const x = i * .86, h = yAt(x) - height;
      box(.115, h, .13, cedar, x, height + h / 2, fz);
    }
    const roof = box(len + .025, .15, depth, tile, s * span / 2, yAt(span / 2), midZ);
    roof.rotation.z = -s * pitch;
    for (let i = 0; i <= 32; i++) {
      const rz = midZ - depth / 2 + i * depth / 32;
      const cap = new THREE.CylinderGeometry(.068, .082, len, 7).rotateZ(-Math.PI / 2 - s * pitch);
      part(cap, tile, s * span / 2, yAt(span / 2) + .083, rz);
      if (!(i % 2)) {
        const rafter = box(len, .095, .092, cedar, s * span / 2, yAt(span / 2) - .12, rz);
        rafter.rotation.z = -s * pitch;
      }
    }
    for (let i = 1; i <= 8; i++) {
      const x = s * span * i / 8;
      box(.057, .049, depth + .026, tile, x, yAt(x) + .089, midZ);
    }
    for (const sz of [-1, 1]) {
      const bar = box(len + .12, .19, .115, dark, s * span / 2, yAt(span / 2) - .033, midZ + sz * (depth / 2 + .06));
      bar.rotation.z = -s * pitch;
    }
    box(.17, .21, depth + .12, cedar, s * span, yAt(span) - .12, midZ);
    part(new THREE.CylinderGeometry(.127, .127, .082, 12).rotateX(Math.PI / 2), brass, 0, ridge + .17, midZ + s * (depth / 2 + .237));
    // Deep corner posts support the eaves, with a visible joint at the deck.
    for (const z of [-3.42, 0, 3.42, 4.96]) {
      const h = yAt(3.17) - .08;
      box(.185, h + .6, .19, cedar, s * 3.17, (h - .6) / 2, z);
      box(.205, .13, .21, dark, s * 3.17, .076, z);
      box(.34, .125, .32, dark, s * 3.17, h - .11, z);
    }
    for (const h of [.16, .82, 2.64, 3.28]) box(.12, .13, 6.95, dark, s * 3.24, h, 0);
    for (let j = -9; j <= 9; j++) box(.056, .67, .296, cedar, s * 3.228, .48, j * .338);
    box(.22, .19, 8.73, cedar, s * 3.18, 3.31, .82);
    box(.20, .79, 1.35, cedar, s * 3.19, -.56, 4.27);
    box(.09, .065, 1.67, cedar, s * 3.18, .82, 4.24);
    box(.06, .045, 1.67, cedar, s * 3.18, .45, 4.24);
    box(.165, 2.52, .17, dark, s * .964, 1.24, 3.46);
    // Glowing ribbed chōchin tucked under the porch cross beam.
    const x = s * 2.48;
    const hung = yAt(x) - .06;
    box(.024, hung - 2.65, .024, dark, x, (hung + 2.65) / 2, 4.36);
    part(new THREE.SphereGeometry(.18, 14, 10).scale(1, 1.58, 1), paper, x, 2.46, 4.36);
    for (const y of [2.19, 2.73]) part(new THREE.CylinderGeometry(.099, .099, .052, 10), dark, x, y, 4.36);
    for (const dy of [-.13, 0, .13]) {
      const r = .181 * Math.sqrt(1 - (dy / .285) ** 2);
      part(new THREE.TorusGeometry(r, .007, 4, 14).rotateX(Math.PI / 2), dark, x, 2.46 + dy, 4.36);
    }
  }
  box(.34, .21, depth + .28, tile, 0, ridge + .076, midZ);
  part(new THREE.CylinderGeometry(.142, .142, depth + .42, 12).rotateX(Math.PI / 2), tile, 0, ridge + .17, midZ);
  box(6.56, .17, .17, dark, 0, 3.27, 4.96);
  for (let j = 0; j < 10; j++) box(6.58, .041, .156, cedar, 0, -.024, 3.51 + j * .169);
  box(.012, .77, .012, brass, -1.55, 2.91, 4.88);

  // A low record cabinet against the east wall, with a spinning LP in a pool
  // of lamplight. Kept outside all chair and viewfinder camera paths.
  const x = 2.58, z = -.54;
  for (const offX of [-.252, .252]) {
    for (const offZ of [-.82, .82]) box(.063, .62, .078, dark, x + offX, .31, z + offZ);
  }
  for (const h of [.15, .61]) box(.705, .064, 1.94, cedar, x, h, z);
  for (const d of [-.874, 0, .874]) box(.58, .44, .048, dark, x, .375, z + d);
  for (let i = 0; i < 17; i++) {
    const mat = i % 3 === 1 ? washi : i % 3 ? indigo : cedar;
    box(.35, .33 + .017 * Math.sin(i), .032, mat, x, .349, z - .79 + i * .041);
  }
  for (let i = 0; i < 3; i++) {
    box(.375, .062, .39, i % 2 ? indigo : washi, x, .215 + i * .064, z + .315);
  }
  box(.48, .085, .66, dark, x, .683, z);
  box(.459, .022, .638, brass, x, .726, z);
  const vinyl = part(new THREE.CylinderGeometry(.19, .19, .019, 40), indigo, x, .751, z - .053);
  for (let i = 0; i < 5; i++) {
    part(new THREE.TorusGeometry(.089 + i * .019, .0014, 3, 36).rotateX(Math.PI / 2), dark, x, .761, z - .053);
  }
  const label = new THREE.Mesh(new THREE.CylinderGeometry(.072, .072, .006, 20), washi);
  label.position.y = .011;
  const stamp = new THREE.Mesh(new THREE.BoxGeometry(.014, .008, .035), indigo);
  stamp.position.set(.033, .013, 0);
  vinyl.add(label, stamp);
  part(new THREE.CylinderGeometry(.008, .008, .042, 8), brass, x, .768, z - .053);
  part(new THREE.CylinderGeometry(.033, .033, .075, 10), dark, x + .16, .775, z + .227);
  const needle = box(.019, .02, .234, brass, x + .054, .801, z + .19);
  needle.rotation.y = 1.21;
  box(.052, .038, .032, dark, x - .054, .785, z + .147);
  for (const d of [-.56, -.626, -.691]) part(new THREE.CylinderGeometry(.02, .018, .013, 8), brass, x - .155, .653, z + d);
  return { vinyl, label, stamp };
}
