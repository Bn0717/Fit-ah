// app/fit-lab/underTop.ts
// Her basic top under the clothes. It is hidden under a tee (it would poke through), but only while a tee is really drawn: not while one
// loads, not when a size is not shown on this body, not when a tee's picture has gone wrong. Asked before every drawn picture, so no order
// of clicks can leave her without one.
/* eslint-disable @typescript-eslint/no-explicit-any */

/** Is there cloth to see: shown all the way up to the scene, its points are real numbers and every point has all its numbers (a sample of them, it runs every frame). */
export function isDrawn(root: any): boolean {
  if (!root || typeof root === 'string' || !root.parent) return false;
  for (let o = root; o; o = o.parent) if (!o.visible) return false;
  let meshes = 0, ok = true;
  root.traverse((o: any) => {
    if (!o.isMesh || !ok) return;
    const at = o.geometry?.attributes, a = at?.position?.array, mat = o.material;
    if (!a?.length || !o.visible || !mat || mat.visible === false || (mat.transparent && mat.opacity === 0)) { ok = false; return; }
    // a list of numbers shorter than the points (30 Dec 2026: the seams' came out empty): the graphics card then draws nothing, and says nothing
    for (const k in at) if (at[k].count < at.position.count) { ok = false; return; }
    for (let i = 0; i < a.length; i += 303) if (!Number.isFinite(a[i])) { ok = false; return; }
    meshes++;
  });
  return ok && meshes > 0;
}

/** Shows or hides her under-top on the body that is on screen (standing, walking). The men's body has none: nothing to do. */
export function keepUnderTop(S: any) {
  const W = S.walk, put = (o: any, on: boolean) => { if (o.visible !== on) o.visible = on; };
  if (W?.active) {
    const tops = (W.body ?? []).map((t: any) => t.mesh).filter((m: any) => /walktop/i.test(m.name + (m.parent?.name ?? '')));
    if (tops.length) { const tee = isDrawn(W.shirts?.[W.size]?.root); for (const m of tops) put(m, !tee); }
    return;
  }
  const tops = (S.bodyMeshes ?? []).filter((m: any) => /^top/i.test(m.name));
  if (!tops.length) return;
  const tee = Object.values(S.shirts ?? {}).some(isDrawn);
  for (const m of tops) put(m, !tee);
}
