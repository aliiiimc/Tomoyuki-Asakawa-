import * as THREE from 'three';
import { U } from '../engine/uniforms.js';
import { SHADOW } from './layers.js';

// Two cascades from the moon (or the sun): a sharp one that travels with the
// eye, and one for the whole island that only needs refreshing now and then.
// Meshes keep their own vertex shader, so whatever bends in the wind casts a
// shadow that bends with it. Cut-out foliage supplies userData.shadowFragment.
const plain = 'void main(){ gl_FragColor = vec4(1.0); }';
const ISLAND = new THREE.Vector3(-48, 6, 78);

function cascade(size, radius, depth) {
  const target = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: false });
  target.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
  target.depthTexture.compareFunction = THREE.LessEqualCompare;
  target.depthTexture.minFilter = target.depthTexture.magFilter = THREE.LinearFilter;
  const camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 1, depth);
  camera.layers.set(SHADOW);
  return { target, camera, size, radius, depth };
}

export function createShadows(renderer, scene, { lowPower = false } = {}) {
  const near = cascade(lowPower ? 1024 : 2048, 46, 420);
  const far = cascade(lowPower ? 1024 : 2048, 235, 900);
  U.uShadowNear.value = near.target.depthTexture;
  U.uShadowFar.value = far.target.depthTexture;
  const variants = new Map();
  const casters = [];
  let known = -1;

  function collect() {
    casters.length = 0;
    scene.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.layers.isEnabled(SHADOW)) return;
      const m = mesh.material;
      if (!variants.has(m)) {
        variants.set(m, new THREE.ShaderMaterial({
          uniforms: m.uniforms,
          defines: m.defines,
          vertexShader: m.vertexShader,
          fragmentShader: m.userData.shadowFragment || plain,
          side: THREE.DoubleSide,
        }));
      }
      casters.push([mesh, m, variants.get(m)]);
    });
  }

  const dir = new THREE.Vector3(), centre = new THREE.Vector3(), v = new THREE.Vector3();
  const lastDir = new THREE.Vector3();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const right = new THREE.Vector3(), up = new THREE.Vector3();

  function draw({ target, camera, size, radius, depth }, focus, matrix) {
    // Move in whole texels, otherwise every edge shimmers while walking.
    const step = (2 * radius) / size;
    right.set(dir.z, 0, -dir.x).normalize();
    up.crossVectors(dir, right).normalize();
    const a = Math.round(focus.dot(right) / step) * step, b = Math.round(focus.dot(up) / step) * step;
    v.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(dir, focus.dot(dir));
    camera.up.copy(up);
    camera.position.copy(v).addScaledVector(dir, depth * 0.5);
    camera.lookAt(v);
    camera.updateMatrixWorld();
    matrix.multiplyMatrices(bias, camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
  }

  let frame = 0;
  return {
    update(eye) {
      if (known !== scene.children.length) {
        known = scene.children.length;
        collect();
      }
      // A light resting on the horizon would drown the island in one shadow.
      dir.copy(U.uMoonDir.value);
      dir.y = Math.max(dir.y, 0.24);
      dir.normalize();
      // The two maps never fall on the same frame, except the first. From high
      // above, nothing is close enough for the sharp one.
      const wide = frame === 0 || dir.distanceToSquared(lastDir) > 1e-5 || frame % (lowPower ? 90 : 30) === 1;
      const close = frame === 0 || (!wide && frame % (lowPower ? 3 : 2) === 0 && eye.y < 90);
      frame++;
      if (!wide && !close) return;
      for (const [mesh, , depth] of casters) mesh.material = depth;
      if (wide) {
        lastDir.copy(dir);
        draw(far, ISLAND, U.uShadowMatFar.value);
      }
      if (close) draw(near, centre.copy(eye), U.uShadowMatNear.value);
      for (const [mesh, lit] of casters) mesh.material = lit;
      renderer.setRenderTarget(null);
    },
  };
}
