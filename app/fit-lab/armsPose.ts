// Arms-down tops (Dec 2026). Tees simulated on bodies holding their arms 45 deg out looked 9-10 cm wider than on the
// brand's model photos, so tops are re-simulated with the arms down (blender/armsdown_stage*.sh). A snug size cannot
// follow the arm down (its sleeve tears), so such body/size pairs keep the arms-out result, marked "pose": "apose".
// The viewer then shows ONE pose at a time, never both (an arms-out size next to an arms-down one looks wider):
//   - a product with arms: 'down' is drawn on the arms-down body, from its grid (every pair arms-down)...
//   - ...unless a body the slider blend uses is marked apose for this size: then the whole size comes from the
//     all-arms-out export (product.apose_grid) on the arms-out body;
//   - any other product (simulated arms-out only, e.g. the built-in Gon tee until its re-run) stays as it was.
// The rule itself (pure, tested): engine.ts shirtPose / shirtGrid. Here: showing the matching body in three.js.
import { BODY_ARMSDOWN_DIR } from './paths';
import { applySkinTone, realisticSkin } from './skinTone';
import { hideCoveredFeet } from './bodyCover';
import { loadPacked } from './engine';

/* eslint-disable @typescript-eslint/no-explicit-any */
type BodySet = { root: any; meshes: any[] };

/**
 * Show the arms-down body (down = true) or the arms-out one, in a viewer whose scene state S holds the arms-out body
 * as S.bodyRoot / S.bodyMeshes (call it once that body has loaded). The arms-down body loads on first use. The body
 * switched to keeps the current visibility (catwalk), pants on / off and skin tone. onChange: re-apply the morphs.
 */
export function setBodyPose(S: any, down: boolean, onChange: () => void) {
  if (!S.bodyRoot || !S.loader) return;
  S.bodySets ??= {};
  S.bodySets.apose ??= { root: S.bodyRoot, meshes: S.bodyMeshes } as BodySet;   // the body the viewer loaded first
  const want = down ? 'down' : 'apose';
  S.bodyWant = want;
  const set = S.bodySets[want];
  if (set === 'loading') return;
  if (set) { if (activate(S, set)) onChange(); return; }
  S.bodySets[want] = 'loading';
  const gen = S.gen;
  loadPacked(S.THREE, S.loader, `${S.armsDownDir ?? BODY_ARMSDOWN_DIR}/body.glb.gz`, (g: any) => {   // S.armsDownDir: the women's set
    if (S.gen !== gen) return;                         // the scene was rebuilt meanwhile
    const meshes: any[] = [];
    g.scene.traverse((o: any) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.morphTargetDictionary) meshes.push(o); } });
    realisticSkin(g.scene, S.THREE); hideCoveredFeet(g.scene);
    g.scene.visible = false; S.scene.add(g.scene);
    S.bodySets[want] = { root: g.scene, meshes };
    if (S.bodyWant === want && activate(S, S.bodySets[want])) onChange();
  }, undefined, () => { S.bodySets[want] = undefined; });
}

function activate(S: any, next: BodySet): boolean {
  const cur = S.bodyRoot;
  if (cur === next.root) return false;
  const shown = new Map<string, boolean>();
  cur?.traverse((o: any) => { if (o.isMesh) shown.set(o.name, o.visible); });
  next.root.traverse((o: any) => { if (o.isMesh && shown.has(o.name)) o.visible = shown.get(o.name)!; });
  next.root.visible = cur ? cur.visible : true;
  applySkinTone(next.root, S.skinTone, !!S.armsDownDir);   // armsDownDir: only the women's room sets it
  if (cur) cur.visible = false;
  S.bodyRoot = next.root; S.bodyMeshes = next.meshes;
  return true;
}
