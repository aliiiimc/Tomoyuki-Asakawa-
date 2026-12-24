import * as THREE from 'three';
import { MIRROR } from './layers.js';

// The island and the mountains seen from below the waterline: a true planar
// reflection. The sky is left out (alpha 0) because the sea looks it up by
// direction, which stays exact on a steep wave where a flat mirror is not.
export function createMirror(renderer, scene) {
  const target = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  const eye = new THREE.PerspectiveCamera();
  eye.layers.set(MIRROR);
  const matrix = new THREE.Matrix4();
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const look = new THREE.Vector3(), up = new THREE.Vector3();
  const colour = new THREE.Color();
  return {
    texture: target.texture,
    matrix,
    setSize(w, h) { target.setSize(Math.max(4, Math.floor(w)), Math.max(4, Math.floor(h))); },
    update(camera) {
      camera.updateMatrixWorld();
      look.set(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
      up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      eye.position.set(camera.position.x, -camera.position.y, camera.position.z);
      eye.up.set(up.x, -up.y, up.z);
      eye.lookAt(look.x, -look.y, look.z);
      eye.far = camera.far;
      eye.near = camera.near;
      eye.updateMatrixWorld();
      eye.projectionMatrix.copy(camera.projectionMatrix);
      // Oblique near plane (Lengyel): drop everything under the surface.
      plane.set(up.set(0, 1, 0), 0.05).applyMatrix4(eye.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const p = eye.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      p[2] = clip.x;
      p[6] = clip.y;
      p[10] = clip.z + 1;
      p[14] = clip.w;
      matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      matrix.multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(colour);
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, eye);
      renderer.setRenderTarget(null);
      renderer.setClearColor(colour, alpha);
    },
  };
}
