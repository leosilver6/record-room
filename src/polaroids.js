// Leo's own Polaroids: pick photos from this device for the cards in the room.
// The photos are kept in this browser only (IndexedDB) and are never uploaded anywhere.
import * as THREE from 'three';

const DB = 'record-room-photos', STORE = 'polaroids';
export const SLOTS = [   // atlas cell -> where that card sits in the room
  {cell: 0, name: 'Wall, top left'}, {cell: 4, name: 'Wall, lower left'}, {cell: 3, name: 'Wall, right'},
  {cell: 2, name: 'On the speaker'}, {cell: 1, name: 'On the dresser'}];
const CW = 660, CH = 802, PX = 34, PY = 40, PS = 592;   // one card in the 3 x 2 atlas, and its square photo window

const db = () => new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => {
  const t = d.transaction(STORE, mode), q = fn(t.objectStore(STORE));
  t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); }); };
export const getPhoto = cell => tx('readonly', s => s.get(cell)).catch(() => null);
const allPhotos = async () => { const out = {}; for (const {cell} of SLOTS) { const b = await getPhoto(cell); if (b) out[cell] = b; } return out; };

const loadImg = blob => new Promise((ok, no) => { const u = URL.createObjectURL(blob), im = new Image();
  im.onload = () => { URL.revokeObjectURL(u); ok(im); }; im.onerror = () => { URL.revokeObjectURL(u); no(new Error('That photo could not be opened.')); }; im.src = u; });

// a picked photo is cropped to a centred square and stored at 1000 px, which is plenty for a card and keeps storage small
async function shrink(file) {
  const im = await loadImg(file), s = Math.min(im.naturalWidth, im.naturalHeight), n = Math.min(1000, s);
  const c = document.createElement('canvas'); c.width = c.height = n;
  c.getContext('2d').drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, n, n);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', .9));
}
export async function setPhoto(cell, file) { const b = await shrink(file); await tx('readwrite', s => { s.put(b, cell); }); await apply(); }
export async function clearPhoto(cell) { await tx('readwrite', s => { s.delete(cell); }); await apply(); }

// a card's own picture before any pick (the private build's atlas), for the settings thumbnails; null when the cards are blank
export function defaultThumb(cell) {
  const mesh = window.__rrPolFront, map = base ? base.map : mesh && mesh.material.map, img = map && map.image; if (!img || !img.width || map.userData.blank) return null;
  const k = img.width / (CW * 3), c = document.createElement('canvas'); c.width = c.height = 240;
  c.getContext('2d').drawImage(img, ((cell % 3) * CW + PX) * k, ((cell / 3 | 0) * CH + PY) * k, PS * k, PS * k, 0, 0, 240, 240); return c.toDataURL('image/jpeg', .85);
}
let base = null, tex = null;   // base: the material as built (blank cream, or the private atlas)
export async function apply() {
  const mesh = window.__rrPolFront; if (!mesh) return;
  const m = mesh.material;
  if (!base) base = {map: m.map, color: m.color.clone()};
  const photos = await allPhotos().catch(() => ({}));
  if (!Object.keys(photos).length) {   // back to the cards as built
    if (m.map !== base.map) { m.map = base.map; m.color.copy(base.color); m.needsUpdate = true; }
    if (tex) { tex.dispose(); tex = null; } return;
  }
  const c = document.createElement('canvas'); c.width = CW * 3; c.height = CH * 2; const x = c.getContext('2d');
  const img = base.map && base.map.image;
  if (img && img.width) x.drawImage(img, 0, 0, c.width, c.height);              // the private atlas fills the cards that have no pick
  else { x.fillStyle = '#' + base.color.getHexString(THREE.SRGBColorSpace); x.fillRect(0, 0, c.width, c.height); }
  for (const cell in photos) {
    const im = await loadImg(photos[cell]).catch(() => null); if (!im) continue;
    const ox = (cell % 3) * CW, oy = (cell / 3 | 0) * CH;
    x.fillStyle = '#efece5'; x.fillRect(ox, oy, CW, CH);                       // the white card
    const g = x.createLinearGradient(ox, oy, ox, oy + CH); g.addColorStop(0, '#0000'); g.addColorStop(1, '#00000008'); x.fillStyle = g; x.fillRect(ox, oy, CW, CH);
    x.drawImage(im, ox + PX, oy + PY, PS, PS);
    x.fillStyle = '#fff4e012'; x.fillRect(ox + PX, oy + PY, PS, PS);            // a little of an instant print's warm fade
    const v = x.createRadialGradient(ox + PX + PS / 2, oy + PY + PS / 2, PS * .35, ox + PX + PS / 2, oy + PY + PS / 2, PS * .75);
    v.addColorStop(0, '#0000'); v.addColorStop(1, '#0000002a'); x.fillStyle = v; x.fillRect(ox + PX, oy + PY, PS, PS);
    x.strokeStyle = '#00000022'; x.lineWidth = 2; x.strokeRect(ox + PX + 1, oy + PY + 1, PS - 2, PS - 2);   // the edge of the photo window
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (tex) tex.dispose(); tex = t;
  m.map = t; m.color.set('#ffffff'); m.needsUpdate = true;
}
