// Shared by the bake export (dev only) and the app: which meshes of the room are fixed, and how they group by texture.
// Both sides must walk the scene the same way, so a bake only applies to the room it was made from.

// every mesh of the room in a fixed order, records (which the person can add and remove) left out
export function roomMeshes(scene, R) {
  const rec = new Set(R.map(r => r.mesh)), out = [];
  (function walk(o) { if (rec.has(o)) return; if (o.isMesh) out.push(o); for (const c of o.children) walk(c); })(scene);
  return out;
}
// the same texture keys are rebuilt at run time from the same rule, so the baked file and the room line up
export function groupKey(mat, keys) {
  const src = mat.map ? (mat.map.source || mat.map.image) : null;
  let k = keys.get(src); if (k === undefined) { k = 'k' + keys.size; keys.set(src, k); }
  return k;
}
// fingerprint of the room: if the furniture changes, an old bake is not used
export function fingerprint(all, idx) {
  let h = 0;
  for (const i of idx) { const m = all[i], g = m && m.geometry; h = (h * 31 + i * 7 + (g && g.attributes.position ? g.attributes.position.count : 0)) >>> 0;
    if (m) { m.updateWorldMatrix(true, false); const e = m.matrixWorld.elements; for (const k of [0, 5, 10, 12, 13, 14]) h = (h * 31 + Math.round(e[k] * 10)) >>> 0; } }   // where it stands and its size count too
  return idx.length + '-' + h;
}
// the material of each key, in the order the export met them
export function keyMaterials(all, idx) {
  const keys = new Map(), first = new Map();
  for (const i of idx) for (const m of [].concat(all[i].material)) { if (!m) continue; const k = groupKey(m, keys); if (!first.has(k)) first.set(k, m); }
  return first;
}
