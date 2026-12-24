import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { NOISE, COMMON_UNIFORMS, SKY, FOG, PAINTERLY_LIGHT, WIND } from '../gl/chunks.js';
import { createFoliageAtlas } from './textures.js';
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
// Each volume is a small, dark, closed heart (so the sky never shows through
// the middle of a bough) wrapped in cut-out sprays that make its real outline.
function spray(pine, lowPower) {
  const sides = lowPower ? 6 : 8;
  const points = [], normals = [], uvs = [], indices = [];
  const flat = pine ? 0.25 : 0.86;
  const push = (x, y, z, n, u = -1, v = -1) => {
    points.push(x, y, z);
    normals.push(n.x, n.y, n.z);
    uvs.push(u, v);
    return points.length / 3 - 1;
  };
  const n = new THREE.Vector3();
  const heart = pine ? 0.21 : 0.29;
  const low = push(0, -heart * flat * (pine ? 0.35 : 1), 0, n.set(0, -1, 0)), high = push(0, heart * flat, 0, n.set(0, 1, 0));
  const first = high + 1;
  for (let i = 0; i < sides; i++) {
    const a = TAU * i / sides, r = heart * (1.05 + 0.14 * Math.sin(3 * a));
    push(Math.cos(a) * r, 0, Math.sin(a) * r, n.set(Math.cos(a), 0.15, Math.sin(a)).normalize());
    const u = first + i, v = first + (i + 1) % sides;
    indices.push(low, u, v, high, v, u);
  }
  // Fibonacci directions; the underside of a pine fan stays bare.
  const count = lowPower ? 9 : pine ? 16 : 17;
  const right = new THREE.Vector3(), up = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const y = pine ? 0.92 - 1.42 * (i + 0.5) / count : 1 - 1.72 * (i + 0.5) / count;
    const a = i * 2.39996 + 0.4, ring = Math.sqrt(Math.max(0, 1 - y * y));
    n.set(Math.cos(a) * ring, y, Math.sin(a) * ring);
    c.set(n.x * 0.40, n.y * 0.40 * flat, n.z * 0.40);
    // Tilt every spray differently, or they line up like the scales of a cone.
    q.set(n.x + 0.62 * Math.sin(i * 7.1), n.y + (pine ? 1.75 : 0.25), n.z + 0.62 * Math.cos(i * 4.3)).normalize();
    right.set(Math.cos(i * 5.3), 0.3 * Math.sin(i * 3.1), Math.sin(i * 5.3)).cross(q).normalize();
    up.crossVectors(q, right);
    const s = (pine ? 0.40 : 0.40) * (0.86 + 0.28 * Math.abs(Math.sin(i * 12.9)));
    const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => push(
      c.x + s * (right.x * x + up.x * z), c.y + s * (right.y * x + up.y * z), c.z + s * (right.z * x + up.z * z),
      n, (x + 1) / 2, (z + 1) / 2));
    indices.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

export const PINE = 0, SAKURA = 1, LEAF = 2, AJISAI = 3, MOMIJI = 4, ICHO = 5, TSUBAKI = 6, UME = 7;
let atlas;

const cutout = /* glsl */ `
uniform sampler2D uAtlas;
varying vec2 vSpray;
varying float vCell;
vec4 sprayAt(){
  // Half a texel of margin at the coarsest useful mip keeps the cells apart.
  vec2 cell = vec2(mod(vCell + 0.01, 4.0), floor(vCell * 0.25 + 0.01));
  return texture2D(uAtlas, (floor(cell) + clamp(vSpray, 0.012, 0.988)) * vec2(0.25, 0.5), -0.1);
}
`;

export function canopy(items, kind, lowPower) {
  const pine = kind === PINE;
  const g = spray(pine, lowPower);
  atlas ??= createFoliageAtlas();
  const material = new THREE.ShaderMaterial({
    uniforms: { ...U, uConifer: { value: Number(pine) }, uAtlas: { value: atlas } },
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    vertexShader: `
      ${COMMON_UNIFORMS}${NOISE}${WIND}
      uniform float uPines;
      attribute vec4 aCrown;
      attribute vec3 aBud;
      varying vec3 vWorld, vNormal, vTint;
      varying vec2 vSpray;
      varying float vLight, vCell;
      void main(){
        if (aBud.x > uPines) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec3 p = (instanceMatrix * vec4(position, 1.)).xyz;
        vec3 center = instanceMatrix[3].xyz;
        // The bough answers the gust slowly, the sprays on it shiver.
        vec2 w = windAt(center.xz);
        float reach = clamp(length(center - aCrown.xyz) / aCrown.w, 0., 1.3);
        float slow = sin(uTime*.92 + center.x*.17 + center.z*.13 + aBud.y*1.7);
        p.x += reach * (.10 + .30*w.x) * (.55 + .45*slow) * (uWind*.8 + .22);
        p.y -= reach * .11 * w.x * (.6 + .4*slow);
        vec3 tremble = vec3(sin(uTime*3.1 + aBud.y*40. + position.x*7.), cos(uTime*2.7 + aBud.y*23. + position.z*6.), sin(uTime*3.7 + position.y*9. + aBud.y*11.));
        p += tremble * length(position) * (.012 + .055*w.x);
        vec3 radial = (p - aCrown.xyz) / aCrown.w;
        vNormal = normalize(mat3(instanceMatrix)*normal*.8 + radial*.72 + vec3(0.,.19,0.));
        vLight = .34 + .66*smoothstep(-.20,1.05,length(radial)*.62 + radial.y*.36 + position.y*.62);
        vWorld = p;
        vTint = instanceColor;
        vSpray = uv;
        vCell = aBud.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
      }`,
    fragmentShader: `
      #define SHADOW_TAPS 5
      ${light}${cutout}
      uniform float uConifer;
      varying vec3 vWorld, vNormal, vTint;
      varying float vLight;
      void main(){
        vec3 n = normalize(vNormal);
        vec3 V = normalize(cameraPosition-vWorld);
        float a = 1.;
        vec3 albedo;
        float blossom = step(.5, vCell) * step(vCell, 1.5) + step(6.5, vCell);
        float thin = 1.;
        // (Hearts are at -1. Multisampling may step a hair outside a card, below 0.)
        if (vSpray.x < -.5) {
          // Whatever shows between two sprays is more of the same, in the shade.
          albedo = (vCell > 6.5 ? vec3(.40,.34,.33) : vCell > 5.5 ? vec3(.030,.075,.032) : vCell > 4.5 ? vec3(.52,.33,.045) : vCell > 3.5 ? vec3(.34,.050,.026) : mix(vec3(.085,.150,.062), vec3(.66,.36,.44), blossom)) * vTint;
          if (vCell > .5) {
            // The same leaves, laid flat on the heart, so that no gap shows a ball.
            vec3 g = abs(n);
            vec2 q = g.y > max(g.x, g.z) ? vWorld.xz : g.x > g.z ? vWorld.zy : vWorld.xy;
            vec2 cell = vec2(mod(vCell + .01, 4.), floor(vCell*.25 + .01));
            vec4 tex = textureLod(uAtlas, (cell + .25 + abs(fract(q*.62) - .5))*vec2(.25,.5), max(0., log2(distance(cameraPosition, vWorld)*.42)));
            albedo = mix(albedo, tex.rgb*vTint*.66, smoothstep(.2,.7,tex.a));
          }
          n = normalize(n + vec3(0.,1.1,0.));
          thin = .35;
        } else {
          vec4 tex = sprayAt();
          // Sprays seen edge-on are the giveaway of a billboard: thin them out.
          vec3 plane = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
          a = tex.a * smoothstep(.04, .34, abs(dot(plane, V)));
          // (An unbounded derivative would draw a dotted ghost along their edge.)
          a = clamp((a - .48) / clamp(fwidth(a), .06, .6) + .5, 0., 1.);
          if (a < .3) discard;
          albedo = tex.rgb * vTint;
        }
        // Kuromatsu: a deep blue-green that only turns to moss where light lands.
        albedo = mix(albedo, albedo * mix(vec3(.40,.50,.52), vec3(.78,.76,.62), vLight*vLight), uConifer);
        albedo *= .52 + .56*vLight;
        albedo = mix(albedo, vec3(.82,.87,.93), uSnow*smoothstep(.22,.80,n.y)*(1. - .55*blossom)*.90*smoothstep(.35,.8,thin));
        vec3 col = painterlyLight(albedo,n,V,.85,thin*mix(.70 + .25*blossom,.42,uConifer),vLight);
        // From the sea the hill must stay what it is on the cover: a silhouette.
        col = mix(col,uLand*.75,uConifer*smoothstep(30.,120.,distance(cameraPosition,vWorld))*.30*(1. - .7*uSun));
        gl_FragColor = vec4(applyFog(col,vWorld),a);
      }`,
  });
  material.userData.shadowFragment = `${cutout}
    void main(){ if (vSpray.x > -.5 && sprayAt().a < .5) discard; gl_FragColor = vec4(1.); }`;
  const mesh = new THREE.InstancedMesh(g, material, items.length);
  const crown = [], bud = [];
  const m = new THREE.Matrix4(), color = new THREE.Color(), size = new THREE.Vector3();
  for (const [i, it] of items.entries()) {
    const width = it.variant === 1 ? .84 : 1;
    const height = (it.variant === 2 ? .79 : 1) * (1 - .5 * (it.flat ?? 0));
    m.makeRotationY(TAU * it.seed).scale(size.set(it.scale, it.scale * height, it.scale * width));
    m.setPosition(...it.pos);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, color.fromArray(it.tint));
    crown.push(...it.crown);
    bud.push(it.rank ?? 0, it.seed, it.cell ?? kind);
  }
  g.setAttribute('aCrown', new THREE.InstancedBufferAttribute(new Float32Array(crown), 4));
  g.setAttribute('aBud', new THREE.InstancedBufferAttribute(new Float32Array(bud), 3));
  mesh.computeBoundingSphere();
  mesh.boundingSphere.radius += 0.8;
  mesh.name = ['Kuromatsu · fans', 'Garden · cherry blossom', 'Michi · shrubs', 'Michi · hydrangeas', 'Water garden · maples', 'Water garden · ginkgo', 'Water garden · camellias', 'Water garden · white plum'][kind];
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
      ${COMMON_UNIFORMS}${NOISE}${WIND}
      attribute float aPart;
      varying vec3 vWorld, vNormal, vTint;
      varying float vHeight, vWarm;
      void main(){
        vec3 p = (instanceMatrix * vec4(position,1.)).xyz;
        vec3 root = instanceMatrix[3].xyz;
        vec2 w = windAt(root.xz);
        float swing = (.42*w.x + .055*w.y*(.5 + instanceColor.g))*position.y*position.y;
        p.xz += vec2(swing,swing*.42);
        p.y -= swing*swing*.35;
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
