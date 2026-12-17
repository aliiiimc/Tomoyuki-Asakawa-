import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT } from '../gl/chunks.js';
import { LANTERN_POSITIONS } from './terrain.js';

// The camera can be *under* the garden tree, halfway up the hill or directly
// above both. All silhouettes are world-oriented, including the smallest ones.
const light = `${COMMON_UNIFORMS}${NOISE}${SKY}${FOG}${PAINTERLY_LIGHT}`;
const TAU = 2 * Math.PI;

function shape(points, indices) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Pines form low, wind-pruned fans. The garden tree has deep, lobed crowns.
// Each volume is closed; the folded tips emerge from just inside its rim.
function branchTip(pine, lowPower) {
  const sides = lowPower ? 8 : 11;
  const points = [], indices = [], spurs = [];
  const ring = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r * (pine ? 0.74 : 0.9)];
  const height = pine ? 0.41 : 1;
  points.push(0, -0.32 * height, 0, -0.06, 0.47 * height, 0.05);
  for (let i = 0; i < sides; i++) {
    const a = TAU * i / sides;
    const r = 0.44 + 0.062 * Math.sin(3 * a) + 0.036 * Math.cos(5 * a);
    points.push(...ring(a, r, height * (0.05 * Math.sin(4 * a) - 0.08)));
    points.push(...ring(a + 0.16, r * 0.8, height * (0.25 + 0.067 * Math.cos(4 * a))));
    const u = 2 + i * 2, v = 2 + ((i + 1) % sides) * 2;
    indices.push(0, u, v, u, u + 1, v, v, u + 1, v + 1, 1, v + 1, u + 1);
    if (pine && (!lowPower || i % 2 === 0)) {
      // Ring vertices are contiguous. Append the folded tips only after both
      // rings so that core indices never point to a spur on the preceding lobe.
      const k = 2 + 2 * sides + spurs.length / 3;
      spurs.push(...ring(a - 0.20, r * 0.65, 0), ...ring(a + 0.18, r * 0.65, 0),
        ...ring(a, r * 0.76, height * 0.23), ...ring(a + 0.06, r * 1.27, height * (0.10 + 0.24 * Math.sin(7 * a))));
      indices.push(k, k + 2, k + 3, k + 3, k + 2, k + 1, k, k + 3, k + 1, k, k + 1, k + 2);
    }
  }
  return shape(points.concat(spurs), indices);
}

export function canopy(items, pine, lowPower) {
  const g = branchTip(pine, lowPower);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...U, uConifer: { value: Number(pine) } },
    vertexShader: `
      ${COMMON_UNIFORMS}
      uniform float uPines;
      attribute vec4 aCrown;
      attribute vec2 aBud;
      varying vec3 vWorld, vNormal, vTint;
      varying float vLight;
      void main(){
        if (aBud.x > uPines) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec3 p = (instanceMatrix * vec4(position, 1.)).xyz;
        vec3 center = instanceMatrix[3].xyz;
        float gust = sin(1.45*uTime + center.x*0.19 + center.z*0.15);
        p.x += uWind*(0.095*gust + 0.064*sin(uTime*2.4 + aBud.y*13.)*(0.5 + position.y));
        vec3 radial = (p - aCrown.xyz) / aCrown.w;
        vNormal = normalize(mat3(instanceMatrix)*normal + radial*0.58 + vec3(0.,0.19,0.));
        vLight = 0.46 + 0.54*smoothstep(-0.14,1.0,length(radial)*0.68 + radial.y*0.34 + position.y*0.46);
        vWorld = p;
        vTint = instanceColor;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
      }`,
    fragmentShader: `
      ${light}
      uniform float uConifer;
      varying vec3 vWorld, vNormal, vTint;
      varying float vLight;
      void main(){
        vec3 n = normalize(vNormal);
        vec3 albedo = mix(vec3(.15,.30,.095),vec3(.054,.157,.103),uConifer)*vTint;
        float fleck = vnoise(vWorld.xz*9. + vWorld.y*4.);
        albedo *= (0.78 + 0.42*fleck) * (0.62 + vLight * 0.48);
        albedo = mix(albedo, vec3(.82,.87,.93), uSnow*smoothstep(.32,.86,n.y+fleck*.19)*.86);
        vec3 col = painterlyLight(albedo,n,normalize(cameraPosition-vWorld),.85,.54-uConifer*.33,vLight);
        col = mix(col,uLand*.75,uConifer*smoothstep(24.,90.,distance(cameraPosition,vWorld))*.48);
        gl_FragColor = vec4(applyFog(col,vWorld),1.);
      }`,
  });
  const mesh = new THREE.InstancedMesh(g, material, items.length);
  const crown = [], bud = [];
  const m = new THREE.Matrix4(), color = new THREE.Color();
  for (const [i, it] of items.entries()) {
    const width = it.variant === 1 ? .84 : 1;
    const height = it.variant === 2 ? .79 : 1;
    m.makeRotationY(TAU * it.seed).scale(new THREE.Vector3(it.scale, it.scale * height, it.scale * width));
    m.setPosition(...it.pos);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, color.fromArray(it.tint));
    crown.push(...it.crown);
    bud.push(it.rank ?? 0, it.seed);
  }
  g.setAttribute('aCrown', new THREE.InstancedBufferAttribute(new Float32Array(crown), 4));
  g.setAttribute('aBud', new THREE.InstancedBufferAttribute(new Float32Array(bud), 2));
  mesh.computeBoundingSphere();
  mesh.boundingSphere.radius += 0.4;
  mesh.name = pine ? 'Kuromatsu · fans' : items[0]?.variant === 2 ? 'Michi · shrubs' : 'Garden · leaf clusters';
  return mesh;
}

// Triangular stem, curved leaves and a tilted corolla or a spray of seed heads.
// Colours are per-vertex material IDs so all four flower types share one mesh.
function sprig(reed, lowPower) {
  const pos = [], parts = [], ix = [];
  const pt = (x, y, z, part = 0) => {
    pos.push(x, y, z);
    return parts.push(part) - 1;
  };
  const h = reed ? 1.15 : 0.72, bend = reed ? 0.17 : 0.065;
  for (let i = 0; i < 3; i++) {
    const c = Math.cos(i * TAU / 3), s = Math.sin(i * TAU / 3);
    pt(c * 0.012, 0, s * 0.012);
    pt(bend + c * 0.006, h, s * 0.006);
    const a = i * 2, b = (a + 2) % 6;
    ix.push(a, a + 1, b, b, a + 1, b + 1);
  }
  for (let i = 0; i < (lowPower ? 2 : 3); i++) {
    const a = i * 2.47, y = 0.16 + 0.102 * i;
    const c = Math.cos(a), s = Math.sin(a), x = bend * y / h;
    const root = pt(x, y, 0);
    const edge = (d) => pt(x + c * 0.09 - s * d, y + 0.11, s * 0.09 + c * d);
    const tip = pt(x + c * 0.19, y + 0.15, s * 0.19);
    ix.push(root, edge(-0.037), tip, root, tip, edge(0.037));
  }
  if (reed) {
    const count = lowPower ? 6 : 11;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4, k = i / count, y = 0.75 + k * 0.38;
      const x = bend * y / h, c = Math.cos(a), s = Math.sin(a);
      const root = pt(x, y, 0, 1);
      const tip = pt(x + c * (0.13 - k * 0.09) + 0.09, y + 0.2, s * (0.13 - k * 0.09), 1);
      const edge = (d) => pt(x + c * 0.05 - s * d, y + 0.09, s * 0.05 + c * d, 1);
      ix.push(root, edge(-0.025), tip, root, tip, edge(0.025));
    }
  } else {
    const center = pt(bend, h + 0.047, 0, 2);
    const count = lowPower ? 5 : 7;
    const petal = (a, r, up, part) => pt(bend + r * Math.cos(a), h + up + Math.sin(a) * r * 0.54, r * Math.sin(a), part);
    for (let i = 0; i < count; i++) {
      const a = i * TAU / count;
      ix.push(center, petal(a, 0.039, 0, 2), petal(a + TAU / count, 0.039, 0, 2));
      const root = petal(a, 0.014, 0.008, 1);
      const tip = petal(a, 0.122, 0.046 + 0.012 * Math.sin(a * 3), 1);
      ix.push(root, petal(a - 0.4, 0.084, 0.018, 1), tip, root, tip, petal(a + 0.4, 0.084, 0.018, 1));
    }
  }
  const g = shape(pos, ix);
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(parts, 1));
  return g;
}

function lampAmount(x, y, z) {
  let warmth = 0;
  for (const [lx, ly, lz] of LANTERN_POSITIONS) {
    const d2 = (x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2;
    warmth += 1 / (1 + d2 * 1.7);
  }
  return warmth;
}

export function meadow(samples, lowPower) {
  const group = new THREE.Group();
  group.name = 'Michi · wildflowers & susuki';
  const forms = [sprig(false, lowPower), sprig(true, lowPower)];
  const material = new THREE.ShaderMaterial({
    uniforms: { ...U },
    side: THREE.DoubleSide,
    vertexShader: `
      ${COMMON_UNIFORMS}
      attribute float aPart;
      varying vec3 vWorld, vNormal, vTint;
      varying float vHeight, vWarm;
      void main(){
        vec3 p = (instanceMatrix * vec4(position,1.)).xyz;
        vec3 root = instanceMatrix[3].xyz;
        float phase = uTime*(1.43+0.55*instanceColor.g) + root.x*.13 + root.z*.11;
        float swing = (.035 + .16*uWind)*sin(phase)*position.y*position.y;
        p.xz += vec2(swing,swing*.38);
        vHeight = position.y;
        vWorld = p;
        vNormal = normalize(mat3(instanceMatrix)*normal);
        vWarm = instanceColor.b;
        float kind = instanceColor.r;
        vec3 flowers = kind < .5 ? vec3(1.,.91,.72) : kind < 1.5 ? vec3(.94,.27,.37)
            : kind < 2.5 ? vec3(.5,.5,.97) : kind < 3.5 ? vec3(1.,.6,.09) : vec3(.81,.68,.41);
        vec3 green = mix(vec3(.047,.10,.04),vec3(.27,.40,.14),smoothstep(0.,.8,position.y));
        vTint = aPart < .5 ? green : aPart < 1.5 ? flowers : vec3(.98,.42,.018);
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
      }`,
    fragmentShader: `
      ${light}
      varying vec3 vWorld, vNormal, vTint;
      varying float vHeight, vWarm;
      void main(){
        vec3 n = normalize((gl_FrontFacing ? vNormal : -vNormal) + vec3(0.,1.24,0.));
        vec3 base = mix(vTint,vec3(.87,.90,.93),uSnow*smoothstep(.1,.9,vHeight)*.75);
        vec3 col = painterlyLight(base,n,normalize(cameraPosition-vWorld),.77,.56,.56 + .42*vHeight);
        col += base * vec3(.94,.50,.18) * vWarm;
        gl_FragColor = vec4(applyFog(col,vWorld),1.);
      }`,
  });
  // Coarse spatial batching keeps off-camera meadows out of the draw list.
  const cells = new Map();
  for (const plant of samples) {
    const [x, , z, , seed, kind] = plant;
    if (lowPower && seed > 0.58) continue;
    const id = [Math.floor(x / 48), Math.floor(z / 48), kind === 4].join(':');
    if (!cells.has(id)) cells.set(id, []);
    cells.get(id).push(plant);
  }
  const m = new THREE.Matrix4(), color = new THREE.Color();
  for (const plants of cells.values()) {
    const mesh = new THREE.InstancedMesh(forms[Number(plants[0][5] === 4)], material, plants.length);
    plants.forEach(([x, y, z, scale, seed, kind, angle], i) => {
      m.makeRotationY(2 * angle).scale(new THREE.Vector3(scale, scale, scale)).setPosition(x, y, z);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, color.setRGB(kind, seed, lampAmount(x, y, z)));
    });
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius += 0.8;
    group.add(mesh);
  }
  return group;
}
