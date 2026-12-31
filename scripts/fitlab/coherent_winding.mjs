// Every triangle of a cloth panel faces the same side. The simulation's save step turned each triangle on its own away
// from the nearest body point (blender/drape_pants.py): inside a fold of the centre body that is the wrong way, and the
// exporter then cut the mesh round it. The centre body's triangles are used for every body, so hundreds of triangles per
// pants size were lit from the wrong side and read as torn shards (22 Dec 2026; Uniqlo pants: 35-1222 per size).
// Points cut apart are matched again by position + texture position; each connected panel then follows its larger part
// (by area), which faces out.
//   idx: triangles (changed in place); pos: xyz per vertex; uv: 2 per vertex. Returns how many triangles were turned.
export function coherentWinding(idx, pos, uv) {
  const nv = pos.length / 3, nt = idx.length / 3, seen = new Map(), at = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    const k = `${pos[i * 3]},${pos[i * 3 + 1]},${pos[i * 3 + 2]},${uv[i * 2]},${uv[i * 2 + 1]}`;
    if (!seen.has(k)) seen.set(k, i);
    at[i] = seen.get(k);
  }
  const edges = new Map();
  for (let f = 0; f < nt; f++) for (let e = 0; e < 3; e++) {
    const a = at[idx[f * 3 + e]], b = at[idx[f * 3 + (e + 1) % 3]]; if (a === b) continue;
    const k = Math.min(a, b) * nv + Math.max(a, b);
    if (!edges.has(k)) edges.set(k, []);
    edges.get(k).push([f, a < b]);
  }
  // two triangles side by side agree when they run along their shared edge in opposite directions
  const next = Array.from({ length: nt }, () => []);
  for (const l of edges.values()) if (l.length === 2) {
    const agree = l[0][1] !== l[1][1];
    next[l[0][0]].push([l[1][0], agree]); next[l[1][0]].push([l[0][0], agree]);
  }
  const area = f => {
    const [a, b, c] = [0, 1, 2].map(e => idx[f * 3 + e] * 3), u = [0, 1, 2].map(d => pos[b + d] - pos[a + d]), v = [0, 1, 2].map(d => pos[c + d] - pos[a + d]);
    return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  };
  const side = new Int8Array(nt); let turned = 0;
  for (let s = 0; s < nt; s++) {
    if (side[s]) continue;
    side[s] = 1; const panel = [s];
    for (let i = 0; i < panel.length; i++) for (const [g, agree] of next[panel[i]]) if (!side[g]) { side[g] = agree ? side[panel[i]] : -side[panel[i]]; panel.push(g); }
    const keep = panel.reduce((t, f) => t + side[f] * area(f), 0) >= 0 ? 1 : -1;
    for (const f of panel) if (side[f] !== keep) { const t = idx[f * 3 + 1]; idx[f * 3 + 1] = idx[f * 3 + 2]; idx[f * 3 + 2] = t; turned++; }
  }
  return turned;
}
