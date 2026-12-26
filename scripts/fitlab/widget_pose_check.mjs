// QA (Dec 2026, arms-down re-run): the shop widget shows two sizes side by side; a size marked "pose": "apose" is drawn
// arms-out, its neighbour arms-down, and an arms-out tee looks wider than it is next to an arms-down one (185/101: L
// looked roomier than XL). Lists, per widget top, the bodies whose two shown sizes mix arms-down and arms-out; exits 1 if any.
//   node scripts/fitlab/widget_pose_check.mjs [widget folder...]   (default uq_tee_men uq_airism_men)
import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; const ts = createRequire(process.cwd()+'/x.js')('typescript');
const src = readFileSync('app/fit-lab/engine.ts','utf8');
const { suggestTop } = await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(src,{compilerOptions:{target:99,module:99}}).outputText).toString('base64'));
let bad = 0;
for (const p of (process.argv.length > 2 ? process.argv.slice(2) : ['uq_tee_men','uq_airism_men','uq_tee_women','uq_airism_women'])) {
  const W='public/models/fitlab/widget/'+p, info=JSON.parse(readFileSync(W+'/info.json')), Z=info.sizes;
  const fit=Object.fromEntries(Z.map(z=>[z,JSON.parse(readFileSync(`${W}/${z}/fit.json`))]));
  const meas=JSON.parse(readFileSync(info.meta ? 'public'+info.meta : 'public/models/fitlab/bodies/grid/meta.json')).body;
  // the same rule as app/fit-widget/page.tsx: the brand's body chart (women: bust on the unisex chart)
  const R = info.body_size ? Z.map(z => info.body_size[z]?.chest ?? null) : null;
  let n=0, mixed=[];
  for (const k of new Set(Z.flatMap(z => Object.keys(fit[z].bodies)))) {   // every body in any size (plus bodies have no XS..M)
    const chest = meas[k]?.chest; if(!chest) continue;
    const rows=Z.map(z=>fit[z].bodies[k]??null), sg=suggestTop(rows,chest,info.intended_fit??'Regular',R), i=sg.index;
    if(i<0) continue; const j=sg.alt>=0?sg.alt:i+1<Z.length?i+1:i-1;
    const shown=[i,j].filter(x=>x>=0&&!sg.rows[x]?.tooSmall).map(x=>rows[x]?.pose==='apose'?Z[x]+'*':Z[x]);
    if(shown.some(s=>s.endsWith('*')) && !shown.every(s=>s.endsWith('*'))) mixed.push(k+':'+shown.join('/')); n++;
  }
  console.log('POSE_CHECK', p, n, 'bodies; mixed arms-down/arms-out:', mixed.join(' ') || 'none'); bad += mixed.length;
}
process.exit(bad ? 1 : 0);
