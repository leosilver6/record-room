// Development only (?bake=export): finds the parts of the room that never move, merges them by texture,
// and saves them as a GLB for Blender to bake light and soft shadows into. Never loaded in normal use.
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {roomMeshes, groupKey, fingerprint as fp} from './bake-runtime.js';
export {roomMeshes};

export function snapshot(scene, R) {
  scene.updateMatrixWorld(true);
  return roomMeshes(scene, R).map(m => ({m: m.matrixWorld.toArray().map(v => +v.toFixed(4)).join(','), mat: matState(m)}));
}
function matState(m) { return [].concat(m.material).map(x => x ? [x.color && x.color.getHexString(), x.emissive && x.emissive.getHexString(), x.emissiveIntensity, x.opacity, x.visible].join('/') : '').join('|'); }
function visibleChain(o) { for (; o; o = o.parent) if (!o.visible) return false; return true; }

// static = drawn, opaque, and exactly where it was (and looking the same) after a full play-through
// called often during the play-through: anything that moves at any moment (the arm, the platter, the lid) is never baked,
// even if it ends where it started
export function markMoved(dev, snap) {
  const {scene, R} = dev; scene.updateMatrixWorld(true);
  roomMeshes(scene, R).forEach((m, i) => { const s = snap[i]; if (s && !s.moved && (s.m !== m.matrixWorld.toArray().map(v => +v.toFixed(4)).join(',') || s.mat !== matState(m) || !visibleChain(m))) s.moved = true; });
}
export function staticSet(dev, snap) {
  const {scene, R} = dev; scene.updateMatrixWorld(true);
  const all = roomMeshes(scene, R), out = [];
  all.forEach((m, i) => {
    const mats = [].concat(m.material);
    if (m.isInstancedMesh || m.userData.live || !visibleChain(m) || mats.some(x => x.alphaTest > 0 || !x || x.transparent || x.opacity < 1 || x.visible === false || x.isShaderMaterial || x.transmission > 0 || x.colorWrite === false || x.metalness > .5)) return;
    const s = snap[i]; if (!s || s.moved) return;
    if (s.m !== m.matrixWorld.toArray().map(v => +v.toFixed(4)).join(',') || s.mat !== matState(m)) return;
    out.push(i);
  });
  return {all, idx: out};
}

export function pieces(dev, sel) {
  const {THREE} = dev, keys = new Map(), groups = new Map();
  for (const i of sel.idx) {
    const m = sel.all[i], mats = [].concat(m.material);
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    const parts = m.geometry.groups && m.geometry.groups.length && Array.isArray(m.material) ? m.geometry.groups : [{start: 0, count: Infinity, materialIndex: 0}];
    for (const gr of parts) {
      const mat = mats[gr.materialIndex]; if (!mat) continue;
      const n = g.attributes.position.count, s0 = gr.start, s1 = Math.min(n, gr.start + gr.count);
      if (s1 <= s0) continue;
      const pg = new THREE.BufferGeometry();
      const pos = g.attributes.position.array.slice(s0 * 3, s1 * 3), cnt = s1 - s0;
      pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      pg.setAttribute('normal', g.attributes.normal ? new THREE.BufferAttribute(g.attributes.normal.array.slice(s0 * 3, s1 * 3), 3) : new THREE.BufferAttribute(new Float32Array(cnt * 3), 3));
      const uv = g.attributes.uv ? g.attributes.uv.array.slice(s0 * 2, s1 * 2) : new Float32Array(cnt * 2);
      if (mat.map) { mat.map.updateMatrix(); const e = mat.map.matrix.elements; for (let k = 0; k < uv.length; k += 2) { const x = uv[k], y = uv[k + 1]; uv[k] = e[0] * x + e[3] * y + e[6]; uv[k + 1] = e[1] * x + e[4] * y + e[7]; } }
      pg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const c = mat.color || new THREE.Color(1, 1, 1), col = new Float32Array(cnt * 3); for (let k = 0; k < cnt; k++) { col[k * 3] = c.r / 4; col[k * 3 + 1] = c.g / 4; col[k * 3 + 2] = c.b / 4; /* stored at a quarter: glTF colours stop at 1 and the lighter walnut goes past it */ }
      pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      pg.applyMatrix4(m.matrixWorld);
      const key = groupKey(mat, keys);
      if (!groups.has(key)) groups.set(key, {key, mat, list: []});
      groups.get(key).list.push(pg);
    }
  }
  return [...groups.values()].map(G => ({key: G.key, mat: G.mat, geo: mergeGeometries(G.list, false)}));
}
export function fingerprint(sel) { return fp(sel.all, sel.idx); }
export async function run(dev, snap) {
  const {THREE} = dev, sel = staticSet(dev, snap), P = pieces(dev, sel), root = new THREE.Scene();
  for (const p of P) {
    const mat = new THREE.MeshStandardMaterial({name: p.key, vertexColors: true, roughness: 1});
    if (p.mat.map && p.mat.map.image && (p.mat.map.image.width || p.mat.map.image.naturalWidth)) { const t = p.mat.map.clone(); t.offset.set(0, 0); t.repeat.set(1, 1); t.rotation = 0; t.center.set(0, 0); t.matrixAutoUpdate = true; mat.map = t; }
    const mesh = new THREE.Mesh(p.geo, mat); mesh.name = p.key; root.add(mesh);
  }
  { const list = []; dev.scene.updateMatrixWorld(true);
    for (const r of dev.R) r.mesh.traverse(o => { if (!o.isMesh || !visibleChain(o)) return; let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g = new THREE.BufferGeometry().setAttribute('position', g.attributes.position.clone()); g.applyMatrix4(o.matrixWorld); list.push(g); });
    if (list.length) { const m = new THREE.Mesh(mergeGeometries(list, false), new THREE.MeshStandardMaterial({name: 'occ'})); m.name = 'occ'; root.add(m); } }
  const glb = await new GLTFExporter().parseAsync(root, {binary: true, maxTextureSize: 1024});
  const lights = describeLights(dev);
  return {glb: new Uint8Array(glb), meta: {static: sel.idx, fingerprint: fingerprint(sel), keys: P.map(p => p.key), lights}};
}
// the lights of every preset, for Blender to copy
function describeLights(dev) {
  const {LIGHTS, lightPreset, KEYS, key, hemi, fill, spot, lamp, renderer, scene} = dev, out = {}, was = dev.lighting();
  for (const n of Object.keys(LIGHTS)) {
    lightPreset(n);
    out[n] = {keys: KEYS.map(k => ({pos: k.position.toArray(), target: k.target.position.toArray(), color: k.color.toArray(), intensity: k.intensity, radius: k.shadow.radius})),
      hemi: {sky: hemi.color.toArray(), ground: hemi.groundColor.toArray(), intensity: hemi.intensity},
      fill: {pos: fill.position.toArray(), target: fill.target.position.toArray(), color: fill.color.toArray(), intensity: fill.intensity},
      spot: {pos: spot.position.toArray(), target: spot.target.position.toArray(), color: spot.color.toArray(), intensity: spot.intensity, angle: spot.angle, penumbra: spot.penumbra, distance: spot.distance, decay: spot.decay},
      lamp: lamp.visible ? {pos: lamp.position.toArray(), color: lamp.color.toArray(), intensity: lamp.intensity, decay: lamp.decay} : null,
      exposure: renderer.toneMappingExposure, env: scene.environmentIntensity, toneMapping: renderer.toneMapping};
  }
  lightPreset(was);
  return out;
}
