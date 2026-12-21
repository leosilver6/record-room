// The Polaroid cards: real card stock with a gentle curl, lit by the baked room light, each with a soft shadow behind it.
// The room is laid out around flat cards (the vines are routed over them), so the curl is added afterwards and never
// lifts a card where something lies on it. Nothing here is part of the bake: the baked files stay as they are.
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const W = 8.8, H = 10.7, BACK = -.07;          // the card, and the depth of its back behind the placed plane
const NX = 14, NY = 18;                        // front grid: smooth in a close view, still only a few hundred triangles
const CELL_W = 660, CELL_H = 802, WIN = [34, 40, 592];   // one card in the 3 x 2 atlas, and its square photo window
const ss = THREE.MathUtils.smoothstep;

// atlas cell -> front height and how far the card lifts off its plane. u: -1 left to 1 right, t: 0 top to 1 bottom.
// Wall cards are held by tape at the top. Cell 0 stays flat at the lower right (cell 4 overlaps it there), cell 1 stays
// flat along the bottom (a vine crosses it), and cell 2 keeps its foot on the dresser.
const SHAPE = {
  0: {front: .05, lift: (u, t) => (.6 * t * t + .14 * (1 - t) ** 4 * u ** 4) * ss(-u, -.1, 1)},
  4: {front: .05, lift: (u, t) => .62 * t ** 2.2 * (.6 + .4 * u * u) + .14 * (1 - t) ** 4 * u ** 4},
  3: {front: .05, lift: (u, t) => .58 * t * t * (.45 + .55 * ss(-u, -1, 1)) + .12 * (1 - t) ** 4 * u ** 4},
  2: {front: .05, lift: (u, t) => .42 * u * u * (1 - t) ** 1.4},
  1: {front: .02, lift: (u, t) => .5 * (1 - t) ** 2.4 * (.5 + .5 * u * u)}};

// a card with no photo: white frame around an undeveloped print, the same in every cell
export function blankAtlas() {
  const K = .5, c = document.createElement('canvas'); c.width = CELL_W * 3 * K; c.height = CELL_H * 2 * K;
  const x = c.getContext('2d'); x.scale(K, K); x.fillStyle = '#ece7da'; x.fillRect(0, 0, CELL_W * 3, CELL_H * 2);
  for (let k = 0; k < 6; k++) { const ox = (k % 3) * CELL_W + WIN[0], oy = (k / 3 | 0) * CELL_H + WIN[1], S = WIN[2];
    const g = x.createLinearGradient(ox, oy, ox + S * .35, oy + S); g.addColorStop(0, '#6d746d'); g.addColorStop(.55, '#5a605b'); g.addColorStop(1, '#4a4d48');
    x.fillStyle = g; x.fillRect(ox, oy, S, S);
    const v = x.createRadialGradient(ox + S * (.35 + k * .06), oy + S * .4, 0, ox + S / 2, oy + S / 2, S * .75); v.addColorStop(0, 'rgba(168,160,132,.22)'); v.addColorStop(1, 'rgba(30,34,34,.22)');
    x.fillStyle = v; x.fillRect(ox, oy, S, S);
    x.strokeStyle = 'rgba(0,0,0,.28)'; x.lineWidth = 3; x.strokeRect(ox + 1, oy + 1, S - 2, S - 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.blank = true; return t;
}

// each flat card of the placed mesh (four corners: top left, top right, bottom left, bottom right) as a frame of its own
function readCards(geo) {
  const P = geo.attributes.position, T = geo.attributes.uv, out = [];
  for (let i = 0; i < P.count; i += 4) {
    const v = [0, 1, 2, 3].map(k => new THREE.Vector3().fromBufferAttribute(P, i + k));
    const x = v[1].clone().sub(v[0]).normalize(), y = v[0].clone().sub(v[2]).normalize(), z = x.clone().cross(y);
    const u0 = T.getX(i), v0 = T.getY(i), du = T.getX(i + 1) - u0, dv = T.getY(i + 2) - v0;
    const cell = Math.round(u0 * 3) + 3 * Math.round((1 - v0) * 2);
    const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(v[0].clone().add(v[3]).multiplyScalar(.5).addScaledVector(z, -.02));
    out.push({m, inv: m.clone().invert(), n: z, cell, shape: SHAPE[cell], uv: (s, t) => [u0 + du * s, v0 + dv * t]});
  }
  return out;
}

function cardGeometry(card) {
  const {front, lift} = card.shape, pos = [], uv = [], st = [], idx = [];
  const add = (s, t, z, edge) => { pos.push((s - .5) * W, (.5 - t) * H, z + lift(s * 2 - 1, t)); uv.push(...(edge ? card.uv(.02, .02) : card.uv(s, t))); st.push(s, t); return pos.length / 3 - 1; };   // edges and back: plain card white
  const sheet = (z, back) => { const o = pos.length / 3; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) add(i / NX, j / NY, z, back);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = o + j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(...(back ? [a, b, c, b, d, c] : [a, c, b, b, c, d])); } };
  sheet(front, false); sheet(BACK, true);
  const side = (n, at, flip) => { for (let i = 0; i < n; i++) { const [a, b] = [at(i / n), at((i + 1) / n)], q = [add(...a, front, true), add(...b, front, true), add(...a, BACK, true), add(...b, BACK, true)];
    idx.push(...(flip ? [q[0], q[1], q[2], q[1], q[3], q[2]] : [q[0], q[2], q[1], q[1], q[2], q[3]])); } };
  side(NX, s => [s, 0], true); side(NX, s => [s, 1], false); side(NY, t => [0, t], false); side(NY, t => [1, t], true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  card.st = st; return g.applyMatrix4(card.m);
}

// swaps the flat fronts for the curled cards; called once everything that is routed around the flat cards is in place
export function curlCards(mesh) {
  const cards = readCards(mesh.geometry); mesh.geometry.dispose();
  mesh.geometry = mergeGeometries(cards.map(cardGeometry)); mesh.userData.cards = cards; mesh.castShadow = mesh.receiveShadow = true;
}

// The bake holds the light that falls on each card, stored on its old flat back. This reads where, then folds those backs
// away (the curled card has its own). Returns false, changing nothing, if the baked room does not have all the cards.
function takeBakedLight(mesh, root, lmSize) {
  const cards = mesh.userData.cards, p = new THREE.Vector3(), n = new THREE.Vector3(), found = cards.map(() => ({uv: [], verts: []}));
  root.traverse(o => { const g = o.isMesh && o.geometry, P = g && g.attributes.position, N = g && g.attributes.normal, L = g && g.attributes.uv1; if (!P || !N || !L) return;
    for (let i = 0; i < P.count; i++) cards.forEach((c, k) => { p.fromBufferAttribute(P, i).applyMatrix4(c.inv);
      if (Math.abs(Math.abs(p.x) - W / 2) > .02 || Math.abs(Math.abs(p.y) - H / 2) > .02 || p.z > .02 || p.z < BACK - .02) return;
      found[k].verts.push([P, i]);
      if (p.z > -.02 && n.fromBufferAttribute(N, i).dot(c.n) > .9) found[k].uv[(p.x > 0 ? 1 : 0) + (p.y > 0 ? 0 : 2)] = [L.getX(i), L.getY(i)]; }); });
  if (found.some(f => [0, 1, 2, 3].some(k => !f.uv[k]))) return false;
  const uv1 = [];
  cards.forEach((c, k) => { const [a, b, d, e] = found[k].uv, wide = Math.hypot(b[0] - a[0], b[1] - a[1]) * lmSize, tall = Math.hypot(d[0] - a[0], d[1] - a[1]) * lmSize;
    const inset = (x, px) => THREE.MathUtils.clamp(x, 1.5 / px, 1 - 1.5 / px);   // stay clear of the island's rim, where the bake bleeds
    for (let i = 0; i < c.st.length; i += 2) { const s = inset(c.st[i], wide), t = inset(c.st[i + 1], tall);
      for (const q of [0, 1]) uv1.push((a[q] * (1 - s) + b[q] * s) * (1 - t) + (d[q] * (1 - s) + e[q] * s) * t); }
    const [P0, i0] = found[k].verts[0]; for (const [P, i] of found[k].verts) { P.setXYZ(i, P0.getX(i0), P0.getY(i0), P0.getZ(i0)); P.needsUpdate = true; } });
  mesh.geometry.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); return true;
}

// baked light, shaded by the curl, with the soft sheen of a glossy print (the photo shines, the frame hardly does)
function cardMaterial(old, lightMap, lightMapIntensity, light) {
  const m = new THREE.MeshBasicMaterial({map: old.map, color: old.color, vertexColors: true, lightMap, lightMapIntensity});
  m.onBeforeCompile = s => { s.uniforms.uSun = light.dir; s.uniforms.uSheen = light.sheen;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCardN; varying vec3 vCardP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCardN = mat3(modelMatrix) * normal; vCardP = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCardN; varying vec3 vCardP; uniform vec3 uSun; uniform vec3 uSheen;')
      .replace('#include <opaque_fragment>', `vec3 cardR = reflect(normalize(vCardP - cameraPosition), normalize(vCardN));
        vec2 cardUv = fract(vMapUv * vec2(3., 2.)) * vec2(${CELL_W}., ${CELL_H}.); cardUv.y = ${CELL_H}. - cardUv.y;
        vec2 inWin = step(vec2(${WIN[0]}., ${WIN[1]}.), cardUv) * step(cardUv, vec2(${WIN[0] + WIN[2]}., ${WIN[1] + WIN[2]}.));
        float lit = dot(lightMapTexel.rgb, vec3(.333));
        outgoingLight += diffuseColor.rgb * max(0., .07 - lit) * lightMapIntensity * RECIPROCAL_PI;   // in the evening lamp's shadow the photos stay just readable
        outgoingLight += uSheen * lit * pow(max(dot(cardR, uSun), 0.), 5.) * mix(.25, 1., inWin.x * inWin.y);
        #include <opaque_fragment>`); };
  return m;
}

// Soft shadows on the wall and the dresser top. For each point of the surface, how much of a wide window the card hides,
// so a shadow is tight where the card touches and spreads where the card curls away.
const SH = 72, PAD = 2.6, FLOOR = [{cells: [0, 4, 3], n: new THREE.Vector3(0, 0, 1), d: -23.97}, {cells: [1], n: new THREE.Vector3(0, 1, 0), d: 15.012}];
function shadowMesh(cards) {
  const list = cards.map(card => ({card, on: FLOOR.find(f => f.cells.includes(card.cell))})).filter(s => s.on), n = list.length;
  const c = document.createElement('canvas'); c.width = SH * n; c.height = SH; const x = c.getContext('2d'), tex = new THREE.CanvasTexture(c), geos = [];
  list.forEach((s, k) => { const {card, on} = s, g = new THREE.PlaneGeometry(W + PAD * 2, H + PAD * 2), P = g.attributes.position, T = g.attributes.uv, v = new THREE.Vector3();
    for (let i = 0; i < 4; i++) { v.fromBufferAttribute(P, i).applyMatrix4(card.m); v.addScaledVector(on.n, on.d - v.dot(on.n)); P.setXYZ(i, v.x, v.y, v.z); T.setX(i, (k + .5 / SH + T.getX(i) * (1 - 1 / SH)) / n); }
    s.gap = v.setFromMatrixPosition(card.m).dot(on.n) - on.d; geos.push(g); });
  const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}));
  mesh.name = 'polaroid-shadows'; mesh.renderOrder = -1; mesh.raycast = () => {};
  const l = new THREE.Vector3(), RAYS = []; for (let i = 0; i < 28; i++) { const r = Math.sqrt((i + .5) / 28) * .75, a = i * 2.39996; RAYS.push([Math.cos(a) * r, Math.sin(a) * r]); }
  mesh.userData.draw = (dir, strength) => {
    list.forEach(({card, gap}, k) => { const img = x.createImageData(SH, SH); l.copy(dir).transformDirection(card.inv); const sx = THREE.MathUtils.clamp(l.x / Math.max(l.z, .35), -1.2, 1.2), sy = THREE.MathUtils.clamp(l.y / Math.max(l.z, .35), -1.2, 1.2);
      for (let j = 0; j < SH; j++) for (let i = 0; i < SH; i++) { const px = ((i + .5) / SH - .5) * (W + PAD * 2), py = (.5 - (j + .5) / SH) * (H + PAD * 2); let hid = 0;
        for (const [rx, ry] of RAYS) { let h = gap, qx, qy;
          for (let it = 0; it < 2; it++) { qx = px + (sx + rx) * h; qy = py + (sy + ry) * h; h = gap + card.shape.lift(THREE.MathUtils.clamp(qx / (W / 2), -1, 1), THREE.MathUtils.clamp(.5 - qy / H, 0, 1)); }
          qx = px + (sx + rx) * h; qy = py + (sy + ry) * h; if (Math.abs(qx) < W / 2 && Math.abs(qy) < H / 2) hid++; }
        img.data[(j * SH + i) * 4 + 3] = 255 * strength * hid / RAYS.length; }
      x.putImageData(img, k * SH, 0); });
    tex.needsUpdate = true; };
  return mesh;
}

// the tape strips take the light of the card they hold (the strips follow the order of the taped cards)
function lightTape(tape, mesh, lightMap, lightMapIntensity) {
  const cards = mesh.userData.cards, L = mesh.geometry.attributes.uv1, uv1 = []; let i = 0;
  for (const c of cards) { if (FLOOR[0].cells.includes(c.cell)) for (let k = 0; k < 4; k++) uv1.push(L.getX(i + NX / 2), L.getY(i + NX / 2)); i += c.st.length / 2; }
  tape.geometry.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); const old = tape.material;
  tape.material = new THREE.MeshBasicMaterial({color: old.color, transparent: true, opacity: old.opacity, lightMap, lightMapIntensity}); old.dispose(); return tape.material;
}

// Moves the cards onto the baked light. relight(dir, colour, strength) follows the light mode.
export function bakeCards(mesh, root, lightMap, lightMapIntensity) {
  if (!mesh || !mesh.userData.cards || !takeBakedLight(mesh, root, lightMap.image.width)) return null;
  const light = {dir: {value: new THREE.Vector3(0, 0, 1)}, sheen: {value: new THREE.Color()}}, old = mesh.material, shadows = shadowMesh(mesh.userData.cards);
  const g = mesh.geometry, N = g.attributes.normal, col = new THREE.Float32BufferAttribute(new Float32Array(N.count * 3), 3), n = new THREE.Vector3(); g.setAttribute('color', col);
  mesh.material = cardMaterial(old, lightMap, lightMapIntensity, light); old.dispose(); root.add(shadows);
  const tape = lightTape(mesh.userData.tape, mesh, lightMap, lightMapIntensity);
  const relight = (dir, colour, strength) => { light.dir.value.copy(dir); light.sheen.value.copy(colour).multiplyScalar(.16);
    let i = 0; for (const c of mesh.userData.cards) { const flat = Math.max(.25, c.n.dot(dir)), end = i + c.st.length / 2;
      for (; i < end; i++) { const d = n.fromBufferAttribute(N, i).dot(dir), facing = n.dot(c.n), k = THREE.MathUtils.clamp((.4 + .6 * Math.max(0, d) / flat) * (.6 + .4 * Math.max(0, facing)), .2, 1.15); col.setXYZ(i, k, k, k); } }
    col.needsUpdate = true; shadows.userData.draw(dir, strength); };
  return {materials: [mesh.material, tape], relight};
}
