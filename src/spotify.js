// Spotify sign-in (PKCE, so only the public client ID is needed), album lookup and playback.
// Playback always goes out of the Spotify app on the same account (Spotify Connect).
import {SPOTIFY_IDS, SEARCH} from './data.js';

const CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID || '';
const SCOPES = 'user-read-private user-read-playback-state user-modify-playback-state';
const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, '');   // must match the Redirect URI in the Spotify dashboard exactly
const API = 'https://api.spotify.com/v1';
const store = {
  get: k => { try { return JSON.parse(localStorage.getItem('rr-' + k)); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem('rr-' + k, JSON.stringify(v)); } catch (e) {} }
};

export const hasClientId = () => !!CLIENT_ID;
let tok = store.get('sp-token');
export const signedIn = () => !!(tok && tok.refresh);

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function signIn() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
  localStorage.setItem('rr-pkce', JSON.stringify({verifier, state}));   // localStorage survives the hop through the Spotify app on phones
  const q = new URLSearchParams({client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES, code_challenge_method: 'S256', code_challenge: challenge, state});
  location.assign('https://accounts.spotify.com/authorize?' + q);
}
export function signOut() { tok = null; store.set('sp-token', null); }

async function tokenRequest(params) {
  const r = await fetch('https://accounts.spotify.com/api/token', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({client_id: CLIENT_ID, ...params})});
  if (!r.ok) { let d = ''; try { d = (await r.json()).error_description || ''; } catch (e) {} throw new Error('token ' + r.status + (d ? ': ' + d : '')); }
  const j = await r.json();
  tok = {access: j.access_token, refresh: j.refresh_token || (tok && tok.refresh), exp: Date.now() + (j.expires_in - 60) * 1000};
  store.set('sp-token', tok); return tok.access;
}
// finish the sign-in redirect, if this page load is one
// returns null when fine, or a short reason the sign-in did not finish
export async function handleRedirect() {
  const p = new URLSearchParams(location.search), code = p.get('code'), err = p.get('error');
  if (!code && !err) return null;
  const saved = JSON.parse(localStorage.getItem('rr-pkce') || 'null');
  history.replaceState(null, '', REDIRECT); localStorage.removeItem('rr-pkce');
  if (err) return 'Spotify said: ' + err.replace(/_/g, ' ') + '.';
  if (!saved || saved.state !== p.get('state')) return 'Spotify sign-in lost its place. Tap Connect Spotify again.';
  try { await tokenRequest({grant_type: 'authorization_code', code, redirect_uri: REDIRECT, code_verifier: saved.verifier}); return null; }
  catch (e) { return 'Spotify sign-in failed (' + e.message + ').'; }
}
async function accessToken() {
  if (!signedIn()) return null;
  if (Date.now() < tok.exp) return tok.access;
  try { return await tokenRequest({grant_type: 'refresh_token', refresh_token: tok.refresh}); } catch (e) { signOut(); return null; }
}
async function api(path, opts = {}) {
  const t = await accessToken(); if (!t) throw new Error('signed out');
  const r = await fetch(API + path, {...opts, headers: {Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', ...(opts.headers || {})}});
  if (r.status === 204 || r.status === 202) return null;
  if (!r.ok) { const e = new Error('spotify ' + r.status); e.status = r.status; throw e; }
  const text = await r.text(); return text ? JSON.parse(text) : null;
}

// album search for the menu's "add a record"
export async function searchAlbums(q) {
  const j = await api('/search?type=album&limit=10&q=' + encodeURIComponent(q));
  return ((j && j.albums && j.albums.items) || []).filter(Boolean).map(a => ({id: a.id, name: a.name, artist: (a.artists || []).map(x => x.name).join(', ')}));
}

/* ---------- albums: cover image and the track list, split into two sides ---------- */
const cache = store.get('sp-albums') || {};
export const cachedAlbum = id => cache[id] || null;
export async function album(rec) {
  if (cache[rec.id] && cache[rec.id].v === 3) return cache[rec.id];
  let id = SPOTIFY_IDS[rec.id];
  if (!id) {
    const q = SEARCH[rec.id] || `album:${rec.t} artist:${rec.a}`;
    const j = await api('/search?type=album&limit=5&q=' + encodeURIComponent(q));
    const items = (j && j.albums && j.albums.items || []).filter(Boolean);
    if (!items.length) return null;
    id = items[0].id;
  }
  const a = await api('/albums/' + id);
  const tracks = [];
  for (let page = a.tracks; page; page = page.next ? await api(page.next.replace(API, '')) : null) tracks.push(...page.items.map(t => ({uri: t.uri, ms: t.duration_ms, name: t.name})));
  const total = tracks.reduce((s, t) => s + t.ms, 0);
  // side A ends at the track boundary nearest the halfway point
  let acc = 0, split = 0, best = Infinity;
  for (const t of tracks) { acc += t.ms; const d = Math.abs(acc - total / 2); if (d < best) { best = d; split = acc; } }
  const img = (a.images || []).slice().sort((x, y) => (y.width || 0) - (x.width || 0))[0];
  cache[rec.id] = {v: 3, id, uri: a.uri, name: a.name, image: img && img.url, tracks, total, split};
  store.set('sp-albums', cache); return cache[rec.id];
}
// where a position in the whole album falls: which track and how far into it
function locate(al, ms) {
  let acc = 0;
  for (let i = 0; i < al.tracks.length; i++) { if (ms < acc + al.tracks[i].ms) return {i, pos: ms - acc}; acc += al.tracks[i].ms; }
  return {i: al.tracks.length - 1, pos: 0};
}
function albumMs(al, track, pos) {
  const uris = [track.uri, track.linked_from && track.linked_from.uri]; let acc = 0;
  for (const t of al.tracks) { if (uris.includes(t.uri)) return acc + pos; acc += t.ms; }
  return null;
}

/* ---------- playback ---------- */
// Music always plays out of the Spotify app (Spotify Connect), never inside the page, on every device.
// Record Room picks the Spotify device on this phone, iPad or computer and sends it play, pause and seek.
const kind = () => /iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) ? 'Tablet'
  : /iPhone|iPod|Android/.test(navigator.userAgent) ? 'Smartphone' : 'Computer';
export function warmUp() { if (signedIn()) enterApp(); }
export function unlock() {}
let devCache = null, devName = '', lastErr = '', seen = [];   // what settings shows under Spotify                                 // {id, at}: the device found a moment ago, so pressing play is a single request
async function findDevice() {
  const j = await api('/me/player/devices');
  const list = ((j && j.devices) || []).filter(x => !x.is_restricted); seen = list.map(x => x.name + ' (' + x.type + ')');
  const last = store.get('device');
  const pick = list.find(x => x.type === kind() && x.id === last) || list.find(x => x.type === kind() && x.is_active)
    || list.find(x => x.type === kind()) || list.find(x => x.is_active) || list.find(x => x.id === last) || list[0];
  if (pick) store.set('device', pick.id);
  devCache = pick ? {id: pick.id, at: Date.now()} : null; devName = pick ? pick.name : '';
  return pick ? pick.id : null;
}
async function device() { return devCache && Date.now() - devCache.at < 90000 ? devCache.id : findDevice(); }
export const noteError = m => { lastErr = m; };
export const status = () => ({device: devName, seen: seen.slice(), error: lastErr});
export async function refreshDevices() { try { await findDevice(); } catch (e) { lastErr = 'Could not reach Spotify (' + (e.status || 'no connection') + ').'; } return status(); }
// called when a record comes off the shelf, so the album and the device are ready before the needle drops
export function prepare() { if (signedIn() && !(devCache && Date.now() - devCache.at < 60000)) findDevice().catch(() => {}); }

// play an album from a position (in ms from the start of the whole album)
export async function play(al, ms) {
  const dev = await device();
  if (!dev) throw Object.assign(new Error('no device'), {code: 'nodevice'});
  const {i, pos} = locate(al, ms);
  const body = JSON.stringify({context_uri: al.uri, offset: {position: i}, position_ms: Math.floor(pos)});
  try { await api('/me/player/play?device_id=' + dev, {method: 'PUT', body}); }
  catch (e) { if (e.status !== 404 || !devCache) throw e; devCache = null; const d2 = await findDevice(); if (!d2) throw Object.assign(new Error('no device'), {code: 'nodevice'}); await api('/me/player/play?device_id=' + d2, {method: 'PUT', body}); }   // the remembered device went away: look again once
  store.set('ours', al.uri); lastErr = '';
}
export async function pause() { try { await api('/me/player/pause', {method: 'PUT'}); } catch (e) {} }
// what Spotify is doing now: {ms, paused}, with ms null when another album is playing; null if unknown
export async function state(al) {
  try {
    const j = await api('/me/player'); if (!j || !j.item) return null;
    return {ms: albumMs(al, j.item, j.progress_ms), paused: !j.is_playing};
  } catch (e) { return null; }
}
export async function position(al) { const s = await state(al); return s ? s.ms : null; }

// Opening Record Room quiets whatever Spotify was already playing, so the room starts silent.
// Music that Record Room itself started keeps going while the app is closed, and is left alone on return.
let entering = null;
export function enterApp() {
  if (!signedIn() || entering) return entering;
  entering = (async () => {
    try {
      const j = await api('/me/player');
      if (j && j.is_playing) {
        const ctx = j.context && j.context.uri;
        if (!ctx || ctx !== store.get('ours')) await pause();
      }
    } catch (e) {}
    entering = null;
  })();
  return entering;
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') enterApp(); });
