// app/fit-widget/light.ts
// The women's fitting room light, one place for the still pictures (viewer.tsx) and her catwalk (fit-lab/page.tsx): a soft sky + key /
// fill / rim that turn with the camera, so the side being looked at is always lit the same way.
type Three = typeof import('three');
export const ROOM = '#F8F3EA';   // the fitting room's own background

export function roomLight(THREE: Three, scene: import('three').Scene, cam: import('three').Camera) {
  scene.background = new THREE.Color(ROOM); scene.add(new THREE.HemisphereLight(0xffffff, 0xe2dcd3, 1.1), cam);
  for (const [c, i, x, y, z] of [[0xfffaf5, 1.4, 1.6, 1.4, 2.6], [0xf4f3f2, 1.0, -2.4, -0.3, 1.8], [0xffffff, 1.2, -0.8, 2.4, -3]]) {
    const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); l.target.position.set(0, 0, -3); cam.add(l, l.target);
  }
}

/** The catwalk's floor: the room's own colour running out to nothing (no disc with an edge), and on it the soft shadow of a lamp above her. */
export function roomFloor(THREE: Three, scene: import('three').Scene) {
  const N = 64, fade = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const r = Math.hypot(x - 31.5, y - 31.5) / 31.5, v = Math.max(0, Math.min(1, (1 - r) / 0.6)); fade.fill(Math.round(255 * v * v * (3 - 2 * v)), (y * N + x) * 4, (y * N + x) * 4 + 4); }
  const alphaMap = new THREE.DataTexture(fade, N, N); alphaMap.magFilter = alphaMap.minFilter = THREE.LinearFilter; alphaMap.needsUpdate = true;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.4, 64), new THREE.MeshBasicMaterial({ color: ROOM, alphaMap, transparent: true, depthWrite: false, toneMapped: false })); floor.rotation.x = -Math.PI / 2;
  const under = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), new THREE.ShadowMaterial({ color: 0x2a211a, opacity: 0.3, depthWrite: false })); under.position.z = 0.001; under.receiveShadow = true; under.renderOrder = 1; floor.add(under);
  const lamp = new THREE.DirectionalLight(0xffffff, 0.35); lamp.position.set(-0.5, 4, 0.9); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.0005; lamp.shadow.normalBias = 0.01; lamp.shadow.radius = 7;
  Object.assign(lamp.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2 }); scene.add(lamp, floor);
  return floor;
}
