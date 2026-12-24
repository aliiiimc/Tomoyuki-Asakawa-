// Three.js layers used to pick what each extra view draws. A mesh stays on
// layer 0 for the eye; these are added on top.
export const SHADOW = 1;
export const MIRROR = 2;

// Opaque meshes only: glass, curtains, dust and beams neither cast nor mirror.
export function onLayers(root, ...layers) {
  root.traverse((o) => {
    if (!o.isMesh || o.material.transparent) return;
    for (const l of layers) o.layers.enable(l);
  });
  return root;
}
