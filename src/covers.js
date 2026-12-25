// Real cover art. After Spotify sign-in the album image comes from Spotify; before that,
// from the Cover Art Archive (found through MusicBrainz, one request a second as they ask).
import * as sp from './spotify.js';

const KEY = 'rr-caa';
let caa = {}; try { caa = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(caa)); } catch (e) {} };
const TITLES = {dgh: "Bob Dylan's Greatest Hits", abg: 'ABBA Gold: Greatest Hits', cro: 'Photographs & Memories: His Greatest Hits', ell: 'Ella and Louis', atl: 'Avatar: The Last Airbender', lll: 'La La Land', su1: 'Steven Universe, Vol. 1', sum: 'Steven Universe: The Movie'};

let queue = Promise.resolve();
const wait = ms => new Promise(r => setTimeout(r, ms));
function caaUrl(rec) {
  if (rec.id in caa) return Promise.resolve(caa[rec.id]);
  queue = queue.then(async () => {
    if (rec.id in caa) return;
    const title = (TITLES[rec.id] || rec.t).replace(/"/g, '');
    const artist = /Soundtrack/.test(rec.a) ? '' : ` AND artist:"${rec.a.replace(/"/g, '')}"`;
    try {
      const r = await fetch('https://musicbrainz.org/ws/2/release-group?fmt=json&limit=5&query=' + encodeURIComponent(`releasegroup:"${title}"${artist}`));
      if (!r.ok) throw 0;   // too many questions at once, or a fault there: that is not "no cover"
      const j = await r.json();
      const g = (j['release-groups'] || [])[0];
      caa[rec.id] = g ? `https://coverartarchive.org/release-group/${g.id}/front-500` : null; save();
    } catch (e) { /* offline, or no answer: try again next visit */ }
    await wait(1100);
  });
  return queue.then(() => caa[rec.id] || null);
}
function loadImage(url) {
  return new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = rej; im.src = url; });
}
// resolves to an <img> of the cover, or null
export async function cover(rec) {
  // covers shipped with the site come first, so they show with no sign-in and no lookup
  try { return await loadImage(import.meta.env.BASE_URL + 'covers/' + rec.id + '.jpg'); } catch (e) {}
  if (sp.signedIn()) {
    try { const al = await sp.album(rec); if (al && al.image) return await loadImage(al.image); } catch (e) {}
  } else {
    const al = sp.cachedAlbum(rec.id); if (al && al.image) try { return await loadImage(al.image); } catch (e) {}
  }
  const u = await caaUrl(rec);
  if (u) try { return await loadImage(u); } catch (e) { /* offline, or gone there: the address is kept and tried again next visit */ }
  return null;
}
