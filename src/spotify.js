// Spotify sign-in (PKCE, so only the public client ID is needed), album lookup and playback.
// Music plays right inside Record Room (Spotify's Web Playback SDK) wherever the browser can,
// and otherwise out of the Spotify app on the same device (Spotify Connect).
import {SPOTIFY_IDS, SEARCH} from './data.js';
import {TRACKS} from './tracks.js';

const CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID || '';
const SCOPES = 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state';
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
  // in the Home Screen app, the sign-in can come back in Safari instead (separate storage on iPhone and iPad),
  // so the state then carries what Safari needs to finish it and hand the result back to the app
  const state = (standalone() ? 'sa.' : '') + b64url(crypto.getRandomValues(new Uint8Array(12))) + (standalone() ? '.' + verifier : '');
  localStorage.setItem('rr-pkce', JSON.stringify({verifier, state}));   // localStorage survives the hop through the Spotify app on phones
  const q = new URLSearchParams({client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES, code_challenge_method: 'S256', code_challenge: challenge, state});
  location.assign('https://accounts.spotify.com/authorize?' + q);
}
const forget = () => { tok = null; store.set('sp-token', null); };
// Disconnect in settings. Music that Record Room started stops first: afterwards nothing here could stop it
export function signOut() {
  if (signedIn() && (holding || (gen && playingWanted()))) { gen++; realPause(); }
  dropPlayer(); forget();
}
export const standalone = () => !!(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches));
export let handoff = false;
// moving the sign-in from Safari to the Home Screen app (they do not share storage on iPhone and iPad)
export async function copyForApp() { await navigator.clipboard.writeText('record-room-spotify:' + btoa(JSON.stringify(tok))); }
export async function pasteFromSafari() {
  const t = (await navigator.clipboard.readText() || '').trim();
  if (!t.startsWith('record-room-spotify:')) return false;
  const j = JSON.parse(atob(t.slice(20))); if (!j || !j.refresh) return false;
  tok = {...j, exp: 0}; store.set('sp-token', tok); try { await navigator.clipboard.writeText(''); } catch (e) {}
  return true;
}

async function tokenRequest(params) {
  const r = await fetch('https://accounts.spotify.com/api/token', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({client_id: CLIENT_ID, ...params})});
  if (!r.ok) { let d = ''; try { d = (await r.json()).error_description || ''; } catch (e) {} throw Object.assign(new Error('token ' + r.status + (d ? ': ' + d : '')), {status: r.status}); }
  const j = await r.json();
  if (params.refresh_token && !tok) return j.access_token;   // disconnected while this was on its way: it must not connect again
  tok = {access: j.access_token, refresh: j.refresh_token || (tok && tok.refresh), exp: Date.now() + (j.expires_in - 60) * 1000, scope: j.scope || (tok && tok.scope) || ''};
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
  const st = p.get('state') || '', carried = st.startsWith('sa.') ? st.split('.')[2] : null;
  const verifier = saved && saved.state === st ? saved.verifier : carried;
  if (!verifier) return 'Spotify sign-in lost its place. Tap Connect Spotify again.';
  try { await tokenRequest({grant_type: 'authorization_code', code, redirect_uri: REDIRECT, code_verifier: verifier}); }
  catch (e) { return 'Spotify sign-in failed (' + e.message + ').'; }
  if (carried && !standalone()) { handoff = true; return 'Spotify is connected here in Safari. To finish in the Home Screen app, open settings, tap Copy for the app, then open the app and tap Paste in its settings.'; }
  return null;
}
async function accessToken() {
  if (!signedIn()) return null;
  if (Date.now() < tok.exp) return tok.access;
  if (renewedElsewhere() && Date.now() < tok.exp) return tok.access;
  // one renewal at a time: Spotify replaces the refresh token each time, so two at once would make the second look signed out
  renewing = renewing || tokenRequest({grant_type: 'refresh_token', refresh_token: tok.refresh}).finally(() => { renewing = null; });
  // only Spotify's own no ends the sign-in; no connection, or trouble on Spotify's side, keeps it for the next try
  try { return await renewing; } catch (e) { if (e.status === 400 || e.status === 401) { if (renewedElsewhere()) return accessToken(); forget(); return null; } throw e; }
}
// another window (a second tab) may have renewed the sign-in since: its refresh token has replaced ours, and asking with ours would sign both out
function renewedElsewhere() { const k = store.get('sp-token'); if (!k || !k.refresh || !tok || k.refresh === tok.refresh) return false; tok = k; return true; }
let renewing = null;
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
// records that are not on Spotify as an album (Meet the Beatles! was a US-only LP): their songs are found one by one,
// in the order of the record, and played as a list
const BY_SONG = {mtb: 'The Beatles'};
const norm = t => t.toLowerCase().replace(/ - .*$/, '').replace(/\s*\(.*?\)\s*/g, '').replace(/[^a-z0-9]/g, '');
async function songList(rec) {
  const want = [...(TRACKS[rec.id].A || []), ...(TRACKS[rec.id].B || [])], tracks = [];
  for (const [name] of want) {
    const j = await api('/search?type=track&limit=10&q=' + encodeURIComponent(`track:${name} artist:${BY_SONG[rec.id]}`));
    const items = ((j && j.tracks && j.tracks.items) || []).filter(t => t && norm(t.name) === norm(name) && t.artists.some(a => a.name === BY_SONG[rec.id]));
    const studio = items.filter(t => !/live|anthology|mono|take|bbc|demo|naked|love/i.test(t.album.name + ' ' + t.name));
    const t = studio.find(t => /with the beatles|^1$|past masters/i.test(t.album.name)) || studio[0] || items[0];
    if (t) tracks.push({uri: t.uri, ms: t.duration_ms, name: t.name});
  }
  return tracks;
}
export async function album(rec) {
  if (cache[rec.id] && cache[rec.id].v === 3 && (!BY_SONG[rec.id] || cache[rec.id].uris)) return cache[rec.id];
  if (BY_SONG[rec.id] && TRACKS[rec.id]) {
    const tracks = await songList(rec); if (!tracks.length) return null;
    const total = tracks.reduce((s, t) => s + t.ms, 0), split = tracks.slice(0, (TRACKS[rec.id].A || []).length).reduce((s, t) => s + t.ms, 0);
    cache[rec.id] = {v: 3, id: rec.id, uri: null, uris: tracks.map(t => t.uri), name: rec.t, image: null, tracks, total, split};
    store.set('sp-albums', cache); return cache[rec.id];
  }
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
// When the in-page player is off or cannot start, music plays out of the Spotify app (Spotify Connect):
// Record Room picks the Spotify device on this phone, iPad or computer and sends it play, pause and seek.
const kind = () => /iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) ? 'Tablet'
  : /iPhone|iPod|Android/.test(navigator.userAgent) ? 'Smartphone' : 'Computer';
/* in the page: Spotify's own player, wherever this browser can play Spotify's protected audio */
const canStream = () => signedIn() && / ?streaming ?/.test(' ' + (tok.scope || '') + ' ');
export const needsReconnect = () => signedIn() && !canStream() && playHere();   // signed in before in-page playback existed
// Music plays right inside Record Room (Spotify's in-page player) wherever the browser allows it, iPad and iPhone included;
// otherwise, or when Leo picks it in Settings, through the Spotify app on this device
const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
export function playHere() { return store.get('play-in') !== 'app'; }
export function setPlayHere(on) {
  store.set('play-in', on ? 'here' : 'app');
  if (!on) { sdkFailed = true; dropPlayer(); return; }
  store.set('sdk-failed', ''); sdkFailed = false;
  if (!inPage()) { sdkLoading = null; loadSdk(); }   // with a player already up, a second one would take over while the first plays on
}
let sdkTry = 0;   // which attempt at a player counts: one that turns up after the choice changed is let go again
function dropPlayer() { sdkTry++; try { sdkPlayer && sdkPlayer.disconnect(); } catch (e) {} sdkPlayer = null; sdkDevice = null; sdkLoading = null; }
let sdkPlayer = null, sdkDevice = null, sdkLoading = null, sdkFailed = !playHere() || store.get('sdk-failed') === navigator.userAgent, sdkState = null;
function loadSdk() {
  if (sdkLoading) return sdkLoading;
  if (!canStream() || sdkFailed || typeof window === 'undefined') return Promise.resolve(null);
  const my = ++sdkTry, late = () => my !== sdkTry;
  sdkLoading = new Promise(res => {
    let done = false, made = false; const fin = v => { if (!done) { done = true; res(v); } };
    window.onSpotifyWebPlaybackSDKReady = () => {
      if (made || late()) return; made = true;
      const p = new window.Spotify.Player({name: 'Record Room', getOAuthToken: cb => accessToken().then(cb).catch(() => {}), volume: .85});
      p.addListener('ready', ({device_id}) => { if (late()) { p.disconnect(); return; } sdkPlayer = p; sdkDevice = device_id; fin(device_id); });
      p.addListener('not_ready', () => { if (!late()) sdkDevice = null; });
      p.addListener('player_state_changed', st => { if (!late()) sdkState = st ? {at: performance.now(), st} : null; });
      p.addListener('initialization_error', () => { markSdkFailed(); fin(null); });   // this browser cannot play Spotify audio
      for (const ev of ['authentication_error', 'account_error']) p.addListener(ev, () => fin(null));
      p.addListener('playback_error', () => {});
      p.addListener('autoplay_failed', () => { lastErr = 'Tap the record player once more to let sound play.'; });
      p.connect().then(ok => { if (!ok) fin(null); });
    };
    const sc = document.createElement('script'); sc.src = 'https://sdk.scdn.co/spotify-player.js'; sc.onerror = () => { sc.remove(); if (!late()) sdkLoading = null; fin(null); }; document.head.appendChild(sc);   // no connection just then: the next record asks again
    setTimeout(() => fin(null), 9000);
  });
  return sdkLoading;
}
function markSdkFailed() { sdkFailed = true; sdkDevice = null; store.set('sdk-failed', navigator.userAgent); try { sdkPlayer && sdkPlayer.disconnect(); } catch (e) {} sdkPlayer = null; }
export function warmUp() { if (signedIn()) { enterApp(); loadSdk(); } }
// called on every tap, so browsers that need a touch before sound (Safari) allow it
export function unlock() { try { if (sdkPlayer && sdkPlayer.activateElement) sdkPlayer.activateElement(); } catch (e) {} }
if (typeof document !== 'undefined') for (const ev of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(ev, unlock, {capture: true, passive: true});
const inPage = () => !!(sdkPlayer && sdkDevice);
let devCache = null, devName = '', lastErr = '', seen = [];   // what settings shows under Spotify                                 // {id, at}: the device found a moment ago, so pressing play is a single request
async function findDevice() {
  const j = await api('/me/player/devices');
  const list = ((j && j.devices) || []).filter(x => !x.is_restricted); seen = list.map(x => x.name + ' (' + x.type + ')');
  const last = store.get('device');
  // only the Spotify app on this same kind of device (this iPad, this phone, this computer): never a speaker, TV or another device
  const mine = list.filter(x => x.type === kind());
  const pick = mine.find(x => x.id === last) || mine.find(x => x.is_active) || mine[0];
  if (pick) store.set('device', pick.id);
  devCache = pick ? {id: pick.id, at: Date.now()} : null; devName = pick ? pick.name : '';
  return pick ? pick.id : null;
}
async function device() { return devCache && Date.now() - devCache.at < 90000 ? devCache.id : findDevice(); }
export const noteError = m => { lastErr = m; };
export const status = () => ({device: inPage() ? 'Record Room (right here)' : devName, seen: seen.slice(), error: lastErr, reconnect: needsReconnect(), inPage: inPage()});
export async function refreshDevices() { try { await findDevice(); } catch (e) { lastErr = 'Could not reach Spotify (' + (e.status || 'no connection') + ').'; } return status(); }
// called when a record comes off the shelf, so the album and the device are ready before the needle drops
export function prepare() { if (!signedIn()) return; loadSdk(); if (!inPage() && !(devCache && Date.now() - devCache.at < 60000)) findDevice().catch(() => {}); }

// play an album from a position (in ms from the start of the whole album)
// only the songs of the side the needle is on go to Spotify, so the music stops by itself at the end of the side,
// like a real record, and side B starts only when the needle touches it after the flip
function sideSongs(al, i) {
  let acc = 0, nA = 0; for (const t of al.tracks) { if (acc + t.ms <= al.split + 1) { acc += t.ms; nA++; } else break; }
  if (!nA || nA >= al.tracks.length) return {uris: al.tracks.map(t => t.uri), i};
  return i < nA ? {uris: al.tracks.slice(0, nA).map(t => t.uri), i} : {uris: al.tracks.slice(nA).map(t => t.uri), i: i - nA};
}
const playBody = (al, i, pos) => { const sd = sideSongs(al, i); store.set('ours-songs', al.tracks.map(t => t.uri)); return JSON.stringify({uris: sd.uris, offset: {position: sd.i}, position_ms: Math.floor(pos)}); };
const ours = al => { store.set('ours', al.uri || 'songs:' + al.id); store.set('ours-songs', al.tracks.map(t => t.uri)); };
let gen = 0;   // bumped by every play and pause: a play that finishes after a later pause stops itself instead of starting music
const stale = my => my !== gen;
let lastCmd = 0; export const settling = () => performance.now() - lastCmd < 4000;   // just told Spotify to play or pause: its state still lags
let lastPlayGen = 0; const playingWanted = () => lastPlayGen === gen;
let onApp = false;   // the last album went to the Spotify app, even though the page has a player: that is where a pause has to go
export async function play(al, ms) {
  const my = ++gen; lastPlayGen = my; lastCmd = performance.now();
  clearTimeout(holdTimer); holding = false;
  const {i: ti, pos: tp} = locate(al, ms);
  if (!sdkFailed && canStream()) {
    const d = sdkDevice || await Promise.race([loadSdk(), new Promise(r => setTimeout(() => r(null), 2500))]);
    if (d && sdkDevice) {
      try {
        sdkState = null; onApp = false;
        await api('/me/player/play?device_id=' + sdkDevice, {method: 'PUT', body: playBody(al, ti, tp)});
        if (stale(my)) { try { await sdkPlayer.pause(); } catch (e) {} return; }
        const t0 = performance.now();
        let nudged = false;
        while (performance.now() - t0 < 6000) {
          // iPhone and iPad: Spotify hands the album over paused, and the in-page player has to be told to start
          if (stale(my)) { try { await sdkPlayer.pause(); } catch (e) {} return; }   // the needle came up while the album was starting
          if (!nudged && sdkState && sdkState.st && sdkState.st.paused && sdkState.st.track_window.current_track) { nudged = true; try { sdkPlayer.activateElement && sdkPlayer.activateElement(); await sdkPlayer.resume(); } catch (e) {} }
          if (sdkState && sdkState.st && !sdkState.st.paused && sdkState.st.track_window.current_track) { ours(al); lastErr = ''; return; } await new Promise(r => setTimeout(r, 150)); }
        if (!sdkState) { lastErr = 'The player in Record Room did not start in time, so this album went to the Spotify app.'; }   // only this album: the next one tries Record Room again (Leo wants sound here, not in the Spotify app)
        else { ours(al); lastErr = ''; return; }
      } catch (e) { if (e.status === 403 || e.status === 401) throw e; }
    }
  }
  const dev = await device();
  if (!dev) throw Object.assign(new Error('no device'), {code: 'nodevice'});
  const {i, pos} = locate(al, ms);
  const body = playBody(al, i, pos);
  if (stale(my)) return;
  onApp = true;
  try { await api('/me/player/play?device_id=' + dev, {method: 'PUT', body}); }
  catch (e) { if (e.status !== 404 || !devCache) throw e; devCache = null; const d2 = await findDevice(); if (!d2) throw Object.assign(new Error('no device'), {code: 'nodevice'}); await api('/me/player/play?device_id=' + d2, {method: 'PUT', body}); }   // the remembered device went away: look again once
  if (stale(my)) { await realPause(); return; }
  ours(al); lastErr = '';
}
// iPhone and iPad suspend the Spotify app a little while after it pauses, and then it drops off Spotify Connect, so the next
// album would need Spotify opened again. While Record Room is open, a lifted needle plays silence instead of pausing: the
// Spotify app stays awake and the next album starts straight away. A real pause follows after a while, or when Record Room is left.
const SILENCE = 'spotify:track:0XycH5D4znCfJIBeYt3upG';   // "30 Minutes of Silence"
let holdTimer = null, holding = false;
const realPause = () => { clearTimeout(holdTimer); holding = false; return api('/me/player/pause', {method: 'PUT'}).catch(() => {}); };
export async function pause() {
  gen++; lastCmd = performance.now();
  try {
    if (inPage() && !onApp) {
      await sdkPlayer.pause();
      // the in-page player sometimes misses a pause (iPad); check, and if Spotify still plays, tell Spotify itself
      setTimeout(async () => { try { const s = await sdkPlayer.getCurrentState(); if (s && !s.paused && !playingWanted()) await sdkPlayer.pause().then(() => api('/me/player/pause', {method: 'PUT'})).catch(() => {}); } catch (e) {} }, 700);
      return;
    }
    const dev = appleMobile && store.get('device');
    if (dev && document.visibilityState === 'visible') {
      try {
        await api('/me/player/play?device_id=' + dev, {method: 'PUT', body: JSON.stringify({uris: [SILENCE]})});
        holding = true; clearTimeout(holdTimer); holdTimer = setTimeout(realPause, 20 * 60000); return;
      } catch (e) {}
    }
    await realPause();
  } catch (e) {}
}
export const isHolding = () => holding;
// leaving Record Room with the needle up: stop the silence now (keepalive lets the request finish as the app closes)
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden' || !holding) return;
  clearTimeout(holdTimer); holding = false;
  if (tok && tok.access) fetch(API + '/me/player/pause', {method: 'PUT', keepalive: true, headers: {Authorization: 'Bearer ' + tok.access}}).catch(() => {});
});
// what Spotify is doing now: {ms, paused}, with ms null when another album is playing; null if unknown
export async function state(al) {
  try {
    if (inPage()) { const s = await sdkPlayer.getCurrentState(); if (s && s.track_window.current_track) return {ms: albumMs(al, s.track_window.current_track, s.position), paused: s.paused}; }
    const j = await api('/me/player'); if (!j || !j.item) return null;
    if (j.item.uri === SILENCE) return {ms: null, paused: true};   // our own silence while the needle is up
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
      if (j && j.is_playing && !(j.item && j.item.uri === SILENCE)) {
        const ctx = (j.context && j.context.uri) || (j.item && (store.get('ours-songs') || []).includes(j.item.uri) ? store.get('ours') : null);
        if (!ctx || ctx !== store.get('ours')) await pause();
      }
    } catch (e) {}
    entering = null;
  })();
  return entering;
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') enterApp(); });
