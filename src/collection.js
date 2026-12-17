// Leo's collection as saved on this device: the built-in list, minus records he removed,
// plus records he added from the menu (found through Spotify search).
import {D, SPOTIFY_IDS} from './data.js';

const KEY = 'rr-collection';
export function loadEdits() {
  try { const e = JSON.parse(localStorage.getItem(KEY)); if (e && Array.isArray(e.removed) && Array.isArray(e.added)) return e; } catch (x) {}
  return {removed: [], added: []};
}
export function saveEdits(e) { try { localStorage.setItem(KEY, JSON.stringify(e)); } catch (x) {} }

const PALETTE = [['#2b2f3a', '#efe7d6'], ['#e9e3d6', '#2a2520'], ['#6b2f2a', '#f4e6cf'], ['#2f4a3a', '#efe8d2'], ['#1d1d1f', '#e8e2d4']];
export function buildRecords() {
  const e = loadEdits(), gone = new Set(e.removed);
  const out = D.filter(r => !gone.has(r[0]));
  e.added.forEach((a, i) => {
    const [bg, fg] = PALETTE[i % PALETTE.length];
    SPOTIFY_IDS[a.id] = a.sp;
    out.push([a.id, a.t, a.a, bg, fg, 0, a.z, 1]);
  });
  return out;
}
export const SIZES = {12: 1, 10: .83, 7: .58};

// the two favorites that stand face-out on the ledge (chosen in the menu)
const FAV = 'rr-favorites';
export function favorites() {
  const ids = new Set(buildRecords().map(r => r[0]));
  let f = []; try { f = JSON.parse(localStorage.getItem(FAV)) || []; } catch (x) {}
  if (!Array.isArray(f) || f.length !== 2) f = ['abb', 'fol'];
  return f.map(id => ids.has(id) ? id : null);
}
export function saveFavorites(f) { try { localStorage.setItem(FAV, JSON.stringify(f)); } catch (x) {} }
