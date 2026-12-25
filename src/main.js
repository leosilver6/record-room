import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {EXRLoader} from 'three/examples/jsm/loaders/EXRLoader.js';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js';
import {BokehPass} from 'three/examples/jsm/postprocessing/BokehPass.js';
import {ShaderPass} from 'three/examples/jsm/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';
import {GTAOPass} from 'three/examples/jsm/postprocessing/GTAOPass.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import HDRI from '@pmndrs/assets/hdri/apartment.exr.js';
import {VINYL, VSTYLE, VINYL2} from './data.js';
import {buildRecords} from './collection.js';
import {initMenu, awakeOn, initIdle} from './menu.js';
const D = buildRecords();               // the built-in list with this device's additions and removals
import * as sp from './spotify.js';
import {cover} from './covers.js';
import {TRACKS} from './tracks.js';
import {blankAtlas, curlCards, bakeCards} from './polaroid-cards.js';
import {DEBUG} from './debug.js';

const $ = i => document.getElementById(i);
let M = matchMedia('(prefers-reduced-motion:reduce)').matches ? .05 : 1;
const P = [[57,53,48,55],[60,57,62,55],[62,67,64,69],[55,60,57,62],[64,60,57,59],[53,58,60,55]];
const R = D.map(([id,t,a,bg,fg,p,z,g,x],i) => ({id,t,a,bg,fg,p,z,g,x,i,k:0,n:P[i%6].map(m=>m+((i*5)%12)-5),s:.45+((i*7)%10)*.03}));

/* ---------- renderer, scene, light ---------- */
const renderer = new THREE.WebGLRenderer({canvas: $('gl'), antialias: false, powerPreference: 'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));   // 3x on phones costs frames and reads no sharper through the film pass
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = .82;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0d0c10');
const pm = new THREE.PMREMGenerator(renderer);
{
  const b64 = HDRI.slice(HDRI.indexOf(',') + 1), bin = atob(b64), buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const d = new EXRLoader().parse(buf.buffer);
  const t = new THREE.DataTexture(d.data, d.width, d.height, d.format, d.type); t.colorSpace = THREE.LinearSRGBColorSpace; t.flipY = false; t.needsUpdate = true;
  t.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = pm.fromEquirectangular(t).texture; t.dispose();
}
scene.environmentIntensity = .5; scene.environmentRotation = new THREE.Euler(0, 2.2, 0);
const camera = new THREE.PerspectiveCamera(40, 1, 1, 900);
// two picture buffers with fixed jobs. The room is always drawn into the second, which smooths edges and keeps the depth for the lens blur;
// the first only holds finished pictures, so it stays plain. Left to swap jobs every frame, both had to smooth: about 190 MB more on an iPad
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, depthBuffer: false}));
composer.renderTarget2 = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1)});
{ const r0 = composer.render.bind(composer); composer.render = dt => { composer.writeBuffer = composer.renderTarget1; composer.readBuffer = composer.renderTarget2; r0(dt); }; }
let opening = true;   // behind the loading card the room is drawn tiny: its live light and real glass need some 300 MB at full size, for pictures nobody sees
composer.addPass(new RenderPass(scene, camera));
const bokeh = new BokehPass(scene, camera, {focus: 150, aperture: .00005, maxblur: .0025}); composer.addPass(bokeh);
bokeh.materialBokeh.defines.DEPTH_PACKING = 0; bokeh.materialBokeh.needsUpdate = true;
bokeh.render = function (r, writeBuffer, readBuffer) {
  this.uniforms.tColor.value = readBuffer.texture; this.uniforms.tDepth.value = composer.renderTarget2.depthTexture;
  this.uniforms.nearClip.value = this.camera.near; this.uniforms.farClip.value = this.camera.far;
  r.setRenderTarget(this.renderToScreen ? null : writeBuffer); if (!this.renderToScreen) r.clear(); this._fsQuad.render(r); };
const film = new ShaderPass({uniforms: {tDiffuse: {value: null}, t: {value: 0}, v: {value: .34}, g: {value: .007}, px: {value: new THREE.Vector2(1 / 1000, 1 / 1000)}},
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float t, v, g; uniform vec2 px; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + t) * 43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      vec3 nb = texture2D(tDiffuse, vUv + vec2(px.x, 0.)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.)).rgb + texture2D(tDiffuse, vUv + vec2(0., px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0., px.y)).rgb;
      c.rgb = max(c.rgb + (c.rgb - nb * .25) * .45, 0.);   // gentle unsharp mask: spines and print keep their edges at a distance
      vec2 d = vUv - .5; float vig = 1. - v * smoothstep(.25, .85, length(d * vec2(1., .85)));
      c.rgb *= vig; c.rgb += (h(vUv * 917.) - .5) * g * (0.6 + 0.4 * (1. - dot(c.rgb, vec3(.33)))); gl_FragColor = c; }`});
composer.addPass(film); composer.addPass(new OutputPass());
// contact shadows: the soft darkening where things meet (records on the ledge, deck on the dresser, speaker on the top)
const gtao = new GTAOPass(scene, camera, innerWidth, innerHeight); gtao.blendIntensity = 1;
gtao.updateGtaoMaterial({radius: 6, distanceExponent: 1.5, thickness: 4, scale: 1.2, samples: matchMedia('(pointer: coarse)').matches ? 8 : 16}); composer.insertPass(gtao, 1);
// clear things (the glass lid, tape, printed marks) are left out of the contact shadows, or they would darken what is seen through them
{ const hide = gtao._overrideVisibility; gtao._overrideVisibility = function () { hide.call(this); scene.traverse(o => { if (o.isMesh && o.visible && !o.children.length && [].concat(o.material).every(m => m.transparent || m.transmission > 0)) { o.visible = false; this._visibilityCache.push(o); } }); }; }
// shadows are redrawn only while something moves (and now and then), not every frame
renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; let shF = 0;
let SHADOWS = !/[?&]shadows=0/.test(location.search);   // light shadows and contact shadows; ?shadows=0 turns them off to compare
if (!SHADOWS) renderer.shadowMap.enabled = false;
const maxAniso = renderer.capabilities.getMaxAnisotropy();
renderer.info.autoReset = false; if (DEBUG) window.__rrInfo = () => ({calls: lastInfo.calls, triangles: lastInfo.triangles}); const lastInfo = {calls: 0, triangles: 0};

const key = new THREE.DirectionalLight('#ffd9ad', 1.6);
key.position.set(70, 190, 150); key.target.position.set(0, 50, 20);
key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
Object.assign(key.shadow.camera, {left:-95, right:95, top:95, bottom:-95, near:50, far:420});
key.shadow.bias = -.0004; key.shadow.normalBias = .3; key.shadow.radius = 6;
scene.add(key, key.target);
const hemi = new THREE.HemisphereLight('#c3cad8', '#4a3526', .32); scene.add(hemi);
const fill = new THREE.DirectionalLight('#e4e9f2', .38); fill.position.set(-140, 70, 240); scene.add(fill);   // soft daylight from the room side, no shadow
const spot = new THREE.SpotLight('#ffe2b8', 16000, 420, .5, .85, 1.6); spot.position.set(-30, 230, 150); spot.target.position.set(0, 60, 0); scene.add(spot, spot.target);

/* ---------- procedural textures ---------- */
const TEX_K = (matchMedia('(pointer: coarse)').matches || /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 || (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Android/.test(navigator.userAgent))) ? 1 : 2;   // phones and iPads: half-size canvases, to stay well inside iOS's texture memory
const COVER_K = 2;   // the cover art stays sharp everywhere, since it fills the screen when a sleeve is pulled
function canvas(w, h, k = TEX_K) { const c = document.createElement('canvas'); c.width = w * k; c.height = h * k; c.getContext('2d').scale(k, k); if (DEBUG) (window.__cv || (window.__cv = [])).push(new WeakRef(c)); return c; }
// once a sleeve or disc picture is on the graphics card, its drawing canvas is let go: Safari counts every live canvas against one small budget
function lean(t) { t.onUpdate = () => { const im = t.image; if (im && im.width > 4 && im.getContext) setTimeout(() => { im.width = im.height = 0; }, 0); t.onUpdate = null; }; return t; }
// iPhones and iPads can take a page's graphics memory back, most often while it is in the background. The room cannot be redrawn from what
// is left (the drawings are gone, see lean): it came back with every cover black. So it opens again, once it is being looked at. It waits
// for a tap instead when a record is playing (the music goes on), or when it happens twice in a minute (never round and round by itself)
renderer.domElement.addEventListener('webglcontextlost', () => {
  const reopen = () => { try { sessionStorage.setItem('rr-reopened', Date.now()); } catch (e) {} location.reload(); };
  let last = 0; try { last = +sessionStorage.getItem('rr-reopened') || 0; } catch (e) {}
  if (playing || Date.now() - last < 60000) { const say = () => { note = 'This device ran low on memory and lost the picture. Tap to open the room again.'; ui(); }; say(); setInterval(say, 1000); addEventListener('pointerdown', reopen, {once: true}); return; }
  const look = () => { if (document.visibilityState === 'visible') { document.removeEventListener('visibilitychange', look); setTimeout(reopen, 300); } };
  document.addEventListener('visibilitychange', look); look();
});
function tex(c, rep, srgb = true) {
  const t = new THREE.CanvasTexture(c); t.anisotropy = maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}
// ---------- photo textures (CC0, ambientCG): walnut, painted plaster, felt ----------
// one shared image per photo; every texture cut from it (and every clone) is refreshed when the photo arrives,
// and until then a tiny swatch of the photo's average colour stands in, so nothing ever shows blank or white
const PHOTOS = {};
function photo(name, fill, srgb = true) {
  let P = PHOTOS[name];
  if (!P) { const ph = document.createElement('canvas'); ph.width = ph.height = 4; const px = ph.getContext('2d'); px.fillStyle = fill; px.fillRect(0, 0, 4, 4);
    P = PHOTOS[name] = {src: new (THREE.TextureSource || THREE.Source)(ph), all: [], ok: false};
    new THREE.ImageLoader().load('tex/' + name + '.jpg', img => { P.src.data = img; P.ok = true; for (const t of P.all) { t.dispose(); t.needsUpdate = true; } }); }
  const t = new THREE.Texture(); t.source = P.src; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  const own = function () { const c = THREE.Texture.prototype.clone.call(this); c.clone = own; P.all.push(c); c.needsUpdate = true; return c; };
  t.clone = own; P.all.push(t); t.needsUpdate = true; return t;
}
// walnut: grain runs along the board; 'h' boards turn it across. tint keeps the old per-part tones (dresser top darker, oak lighter)
function woodTex(base, dark, rep, horiz) { const t = photo('walnut_c', '#683e25'); if (rep) t.repeat.set(rep[0], rep[1]); t.center.set(.5, .5); t.rotation = horiz ? 0 : Math.PI / 2; t.offset.set(rnd(), rnd()); t.userData.wood = horiz ? 'h' : 'v'; t.userData.tint = base; return t; }
function boardTex(base, dark) { const t = photo('walnut_c', '#683e25'); t.userData.wood = 'b'; t.userData.tint = base; return t; }
function wallTex() { const t = photo('wall_c', '#536883'); t.repeat.set(3, 2); return t; }
function matTex() { const t = photo('felt_c', '#212123'); t.repeat.set(3, 3); return t; }
// normal and roughness maps that follow each wood map exactly (same cut, turn and offset)
function photoPass() { const W0 = new THREE.Color('#6a3f25'), seen = new Set();
  const follow = (m, name) => { const t = photo(name, name.endsWith('_n') ? '#8080ff' : '#999999', false); t.repeat.copy(m.map.repeat); t.offset.copy(m.map.offset); t.center.copy(m.map.center); t.rotation = m.map.rotation; return t; };
  scene.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) { if (!m || !m.map || seen.has(m)) continue; seen.add(m); const ud = m.map.userData;
    if (ud.wood) { const c = new THREE.Color(ud.tint || '#6a3f25'); m.color.setRGB(c.r / W0.r, c.g / W0.g, c.b / W0.b); m.normalMap = follow(m, 'walnut_n'); m.normalScale = new THREE.Vector2(.6, .6); m.roughnessMap = follow(m, 'walnut_r'); m.needsUpdate = true; }
    else if (m === wallMat) { m.normalMap = follow(m, 'wall_n'); m.normalScale = new THREE.Vector2(.15, .15); m.roughnessMap = follow(m, 'wall_r'); m.needsUpdate = true; }
    else if (o === mat && m.map.source === PHOTOS.felt_c.src) { m.normalMap = follow(m, 'felt_n'); m.roughnessMap = follow(m, 'felt_r'); m.needsUpdate = true; } } }); }
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
// a wide walnut board with grain running along it and a few cathedral arches, for drawer fronts cut from one board
function strobeTex() {
  const c = canvas(512, 32), x = c.getContext('2d'); x.fillStyle = '#b9bcc4'; x.fillRect(0, 0, 512, 32);
  x.fillStyle = '#3a3c42'; for (let i = 0; i < 64; i++) { x.fillRect(i * 8 + 1, 5, 4, 6); x.fillRect(i * 8 + 4, 15, 4, 5); x.fillRect(i * 8 + 2, 24, 3, 4); }
  return tex(c, [3, 1]);
}
function sheenTex() {
  const S = 512, c = canvas(S, S), x = c.getContext('2d');
  if (!x.createConicGradient) return tex(c);
  const g = x.createConicGradient(-.35, S / 2, S / 2);
  const st = [[0, 0], [.035, .5], [.06, .95], [.085, .5], [.13, 0], [.5, 0], [.535, .28], [.56, .55], [.585, .28], [.63, 0], [1, 0]];
  for (const [o, a] of st) g.addColorStop(o, `rgba(255,244,226,${a})`);
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  // radial falloff so the streak sits on the grooves only
  const rg = x.createRadialGradient(S / 2, S / 2, S * .17, S / 2, S / 2, S / 2); rg.addColorStop(0, 'rgba(0,0,0,1)'); rg.addColorStop(.06, 'rgba(0,0,0,0)'); rg.addColorStop(.93, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,1)');
  x.fillStyle = rg; x.fillRect(0, 0, S, S);
  return tex(c);
}
function wrap(x, text, maxW) {
  const out = []; let line = '';
  for (const w of text.split(' ')) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
  out.push(line); return out;
}
function artOn(x, r, S) {
  const f = r.fg + '40';
  x.fillStyle = f;
  if (r.p === 1) { x.beginPath(); x.arc(S * .68, S * .66, S * .24, 0, 7); x.fill(); }
  if (r.p === 2) for (let i = 0; i < 6; i++) x.fillRect(S * (.09 + i * .18), 0, S * .09, S);
  if (r.p === 3) { x.beginPath(); x.moveTo(S * .56, 0); x.lineTo(S, 0); x.lineTo(S, S); x.lineTo(S * .06, S); x.closePath(); x.fill(); }
}
function paper(x, S, old) {
  if (!old) { const g = x.createRadialGradient(S / 2, S / 2, S * .4, S / 2, S / 2, S * .8); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.08)'); x.fillStyle = g; x.fillRect(0, 0, S, S); return; }
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${rnd() < .5 ? '255,255,255' : '0,0,0'},${rnd() * .05})`; x.fillRect(rnd() * S, rnd() * S, 2, 2); }
  const g = x.createRadialGradient(S / 2, S / 2, S * .35, S / 2, S / 2, S * .78);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.22)'); x.fillStyle = g; x.fillRect(0, 0, S, S);
  // worn edges and corners
  for (let i = 0; i < 260; i++) { const t = rnd() * S, e = rnd() * 7, side = rnd() * 4 | 0; x.fillStyle = `rgba(255,250,240,${.05 + rnd() * .14})`;
    const [px, py] = side === 0 ? [t, e] : side === 1 ? [t, S - e] : side === 2 ? [e, t] : [S - e, t]; x.fillRect(px, py, 2 + rnd() * 5, 1 + rnd() * 2); }
  for (const [cx, cy] of [[0, 0], [S, 0], [0, S], [S, S]]) { const g = x.createRadialGradient(cx, cy, 0, cx, cy, 26); g.addColorStop(0, 'rgba(255,250,240,.3)'); g.addColorStop(1, 'rgba(255,250,240,0)'); x.fillStyle = g; x.fillRect(cx - 26, cy - 26, 52, 52); }
  // faint ring wear from the disc inside
  x.strokeStyle = 'rgba(255,250,240,.06)'; x.lineWidth = 10; x.beginPath(); x.arc(S / 2, S / 2, S * .46, 0, 7); x.stroke();
  x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,.08)'; x.beginPath(); x.moveTo(S * .1, S * (.3 + rnd() * .4)); x.lineTo(S * (.2 + rnd() * .2), S * (.2 + rnd() * .6)); x.stroke();
}
function frontCanvas(r) {
  const S = 512, c = canvas(S, S, COVER_K), x = c.getContext('2d');
  if (r.img) x.drawImage(r.img, 0, 0, S, S);
  else {
    x.fillStyle = r.bg; x.fillRect(0, 0, S, S); artOn(x, r, S);
    x.fillStyle = r.fg; x.textBaseline = 'top';
    let fs = 58, ls;
    for (; fs > 24; fs -= 2) { x.font = `800 ${fs}px Georgia,serif`; ls = wrap(x, r.t, S - 80); if (ls.length <= 3 && ls.every(l => x.measureText(l).width <= S - 80)) break; }
    let y = 40; for (const l of ls) { x.fillText(l, 40, y, S - 80); y += fs * 1.08; }
    let as = 28; do { x.font = `600 ${as}px system-ui,sans-serif`; as -= 1; } while (x.measureText(r.a).width > S - 80 && as > 14);
    x.fillText(r.a, 40, y + 8);
    if (r.x) { x.font = 'italic 600 26px Georgia,serif'; x.textAlign = 'right'; x.fillText(r.x, S - 30, S - 50); x.textAlign = 'left'; }
  }
  paper(x, S, r.g === 0); return c;
}
// the back of the sleeve: title and artist, then side A and side B tracklists in two columns, small print at the foot
const fmt = ms => { const t = Math.round(ms / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
// a record added from the menu has no printed tracklist: its songs come from its Spotify album, split where its sides split
function autoTracks(r) {
  if (TRACKS[r.id]) return true;
  const al = (r.al && r.al.tracks) ? r.al : sp.cachedAlbum(r.id); if (!al || !al.tracks || !al.tracks.length) return false;
  let acc = 0, nA = 0; for (const t of al.tracks) { if (acc + t.ms <= al.split + 1) { acc += t.ms; nA++; } else break; }
  if (!nA || nA >= al.tracks.length) nA = Math.ceil(al.tracks.length / 2);
  const row = t => [t.name || '', t.ms || 0]; TRACKS[r.id] = {A: al.tracks.slice(0, nA).map(row), B: al.tracks.slice(nA).map(row)}; return true;
}
function refreshBack(r) { if (!r.mesh) return; const b = r.mesh.material[1]; { const old = b.map.image; b.map.dispose(); if (old && old.width) old.width = old.height = 0; } b.map = lean(tex(backCanvas(r))); b.needsUpdate = true; }
// a title that does not fit its column breaks between words onto up to three lines (the last one squeezes if it must)
function wrapTitle(x, t, w) {
  if (x.measureText(t).width <= w) return [t];
  const words = t.split(' '), out = []; let line = '';
  for (const wd of words) { const tryL = line ? line + ' ' + wd : wd; if (!line || x.measureText(tryL).width <= w || out.length === 2) line = tryL; else { out.push(line); line = wd; } }
  out.push(line); return out;
}
function backCanvas(r) {
  const S = 512, c = canvas(S, S), x = c.getContext('2d');
  const pal = r.img && r.img.complete && r.img.naturalWidth ? (r.pal = r.pal || coverPalette(r.img)) : null;
  const bg = pal ? pal.bg : r.bg, ink = pal ? pal.ink : r.fg;
  x.fillStyle = bg; x.fillRect(0, 0, S, S);
  const sh = x.createLinearGradient(0, 0, 0, S); sh.addColorStop(0, 'rgba(255,255,255,.05)'); sh.addColorStop(1, 'rgba(0,0,0,.12)'); x.fillStyle = sh; x.fillRect(0, 0, S, S);
  const M0 = 34, SANS = '"Helvetica Neue",Helvetica,Arial,sans-serif';
  x.fillStyle = ink; x.textBaseline = 'alphabetic';
  x.font = `700 24px ${SANS}`; x.fillText(r.t, M0, 58, S - 2 * M0);
  x.globalAlpha = .75; x.font = `400 15px ${SANS}`; x.fillText(r.a, M0, 80, S - 2 * M0); x.globalAlpha = 1;
  x.fillStyle = ink; x.globalAlpha = .35; x.fillRect(M0, 96, S - 2 * M0, 1); x.globalAlpha = 1;
  autoTracks(r); const tr = TRACKS[r.id], colW = (S - 2 * M0 - 24) / 2; r.backRows = [];
  if (tr) {
    const n0 = Math.max(tr.A.length, (tr.B || []).length);
    let lh = Math.min(19, (S - 190) / Math.max(1, n0)), fs = Math.min(12, lh * .68), wr = null;
    const lay = () => [tr.A, tr.B || []].map(list => list.map(([t, ms]) => { x.font = `400 ${fs}px ${SANS}`; const d = ms ? fmt(ms) : '', w = colW - 16 - x.measureText(d).width - 8, ls = wrapTitle(x, t, w);
      return ls.length === 3 && x.measureText(ls[2]).width > w * 1.1 ? wrapTitle(x, t.replace(/\s*[[(]feat[^\])]*[\])]/i, ''), w) : ls; }));   // a guest list too long for three lines is left out, not squashed
    for (let pass = 0; pass < 3; pass++) { wr = lay(); const n = Math.max(...wr.map(c => c.reduce((a, l) => a + l.length, 0)), 1); if (n <= n0 || pass === 2) break; lh = Math.min(19, (S - 190) / n); fs = Math.min(12, lh * .68); }   // more lines: a little tighter so the column still fits
    [['A', tr.A], ['B', tr.B || []]].forEach(([side, list], ci) => {
      if (!list.length) return;
      const x0 = M0 + ci * (colW + 24); let y = 126;
      x.globalAlpha = .9; x.font = `700 11px ${SANS}`; try { x.letterSpacing = '2px'; } catch (e) {} x.fillText('SIDE ' + side, x0, y); try { x.letterSpacing = '0px'; } catch (e) {} x.globalAlpha = 1; y += lh + 4;
      list.forEach(([t, ms], k) => {
        x.font = `400 ${fs}px ${SANS}`; x.globalAlpha = .6; x.fillText(String(k + 1), x0, y); x.globalAlpha = 1;
        const d = ms ? fmt(ms) : '', dw = x.measureText(d).width, lines = wr[ci][k], y0 = y;
        lines.forEach((ln, j) => { x.fillText(ln, x0 + 16, y, colW - 16 - dw - 8); if (j < lines.length - 1) y += lh; });
        x.globalAlpha = .6; if (d) x.fillText(d, x0 + colW - dw, y0); x.globalAlpha = 1;
        r.backRows.push({side: ci, k, x0: x0 / S, x1: (x0 + colW) / S, y0: (y0 - lh * .8) / S, y1: (y + lh * .25) / S}); y += lh;
      });
    });
  } else {
    x.globalAlpha = .9; x.font = `700 11px ${SANS}`; x.fillText('SIDE A', M0, 126); x.fillText('SIDE B', M0 + colW + 24, 126); x.globalAlpha = 1;
  }
  x.globalAlpha = .45; x.font = `400 9px ${SANS}`; x.fillText((r.z === 1 ? '33⅓ RPM' : '45 RPM') + '  ·  STEREO', M0, S - 30); x.globalAlpha = 1;
  paper(x, S, r.g === 0); return c;
}
const FACES = ['600 {s}px Futura,"Trebuchet MS",sans-serif', 'italic 500 {s}px Didot,"Bodoni 72",Georgia,serif', '700 {s}px "Helvetica Neue",Arial,sans-serif', '500 {s}px "American Typewriter","Courier New",monospace', '600 {s}px "Gill Sans","Gill Sans MT",sans-serif', '700 {s}px Optima,Candara,sans-serif', '500 {s}px Georgia,serif', '800 {s}px Avenir,"Segoe UI",sans-serif'];
// spine colours come from the cover itself: the strip along its left edge (where the spine wraps) and its strongest accent
function coverPalette(im) {
  const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 48, 48);
  const d = x.getImageData(0, 0, 48, 48).data; let er = 0, eg = 0, eb = 0, n = 0, best = null, bs = -1;
  for (let y = 0; y < 48; y++) for (let i = 0; i < 48; i++) { const k = (y * 48 + i) * 4, R0 = d[k], G0 = d[k + 1], B0 = d[k + 2];
    if (i < 4) { er += R0; eg += G0; eb += B0; n++; }
    const mx = Math.max(R0, G0, B0), mn = Math.min(R0, G0, B0), sat = mx ? (mx - mn) / mx : 0, sc = sat * (mx / 255); if (sc > bs) { bs = sc; best = [R0, G0, B0]; } }
  const hex = (a, b, c2) => '#' + [a, b, c2].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const bg = [er / n, eg / n, eb / n], lum = (bg[0] * .3 + bg[1] * .59 + bg[2] * .11) / 255;
  const accLum = best ? (best[0] * .3 + best[1] * .59 + best[2] * .11) / 255 : 0;
  const ink = lum > .55 ? '#1a1a1a' : '#f2efe8';
  return {bg: hex(...bg), ink, acc: best && bs > .35 && Math.abs(accLum - lum) > .3 ? hex(...best) : ink};
}
function spineCanvas(r) {
  const W = Math.max(24, Math.round(r.th / 31 * 1000 * 1.8)), H = 1000, c = canvas(W, H), x = c.getContext('2d');
  // most spines are printed on plain white or black stock; some carry the cover colour
  const kind = (r.i * 7) % 10, pal = r.img && r.img.complete ? (r.pal = r.pal || coverPalette(r.img)) : null, stock = pal ? pal.bg : kind < 4 ? '#ece8df' : kind < 7 ? '#141414' : r.bg;
  const lum = h => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * .3 + ((n >> 8) & 255) * .59 + (n & 255) * .11) / 255; };
  const ink = pal ? pal.ink : kind < 4 ? '#1a1a1a' : kind < 7 ? '#ece8df' : (lum(r.bg) > .55 ? '#1a1a1a' : '#f2efe8');
  x.fillStyle = stock; x.fillRect(0, 0, W, H);
  x.save(); x.translate(W / 2, H / 2); x.rotate(Math.PI / 2);
  x.fillStyle = ink; x.textBaseline = 'middle';
  const face = FACES[r.i % FACES.length], up = r.i % 3 === 0;
  const A = up ? r.a.toUpperCase() : r.a, T = up ? r.t.toUpperCase() : r.t;
  let sz = Math.floor(W * .5);
  const fits = () => { x.font = face.replace('{s}', sz); return x.measureText(A).width + x.measureText(T).width + sz * 3 < H - 120; };
  while (!fits() && sz > 9) sz--;
  x.font = face.replace('{s}', sz);
  // artist on the left, title after it, catalogue number at the far end
  x.textAlign = 'left'; x.globalAlpha = .9; if (pal) x.fillStyle = pal.acc; x.fillText(A, -H / 2 + 40, 0); x.fillStyle = ink;
  x.globalAlpha = 1; x.fillText(T, -H / 2 + 40 + x.measureText(A).width + sz * 1.6, 0);
  x.font = `500 ${Math.max(9, sz * .7 | 0)}px "Helvetica Neue",Arial,sans-serif`; x.textAlign = 'right'; x.globalAlpha = .7;
  x.fillText(['ST-', 'SR ', 'LP ', 'MCA-', 'CL '][r.i % 5] + (1000 + r.i * 377 % 9000), H / 2 - 24, 0);
  x.restore(); x.globalAlpha = 1;
  // wear: rubbed edges and fading toward the top, only on the older albums
  if (r.g === 0) for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${kind >= 4 && kind < 7 ? '255,255,255' : '0,0,0'},${.04 + rnd() * .08})`; x.fillRect(rnd() < .5 ? 0 : W - 2, rnd() * H, 2, 4 + rnd() * 30); }
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `rgba(255,250,235,${r.g === 0 ? .12 : 0})`); g.addColorStop(.3, 'rgba(255,250,235,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const sh = x.createLinearGradient(0, 0, W, 0); sh.addColorStop(0, 'rgba(255,255,255,.12)'); sh.addColorStop(.3, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.25)'); x.fillStyle = sh; x.fillRect(0, 0, W, H);
  return c;
}
function labelPalette(r) {
  // the label takes the cover's own average colour, a little deeper, like a custom pressing
  if (r.lab) return r.lab;
  const ready = r.img && r.img.complete && r.img.naturalWidth;
  let col = r.bg, ink = r.fg;
  if (r.img && r.img.complete && r.img.naturalWidth) {
    const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d'); x.drawImage(r.img, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data; let R = 0, G = 0, B = 0, n = 0;
    for (let k = 0; k < d.length; k += 4) { R += d[k]; G += d[k + 1]; B += d[k + 2]; n++; }
    R /= n; G /= n; B /= n; const m = (R + G + B) / 3, sat = 1.25, dk = .86;
    const f = v => Math.max(0, Math.min(255, (m + (v - m) * sat) * dk));
    R = f(R); G = f(G); B = f(B);
    col = '#' + [R, G, B].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
    ink = (R * .3 + G * .59 + B * .11) / 255 > .55 ? '#1c1a17' : '#f4ede0';
  }
  const out = {col, ink}; if (ready) r.lab = out; return out;
}
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function discCanvas(r, side) {
  const S = 1024, c = canvas(S, S), x = c.getContext('2d'), C = S / 2;
  const colored = !!VINYL[r.id], vc = VINYL[r.id] || '#08080a', old = r.g === 0, [vr, vg, vb] = hexRgb(vc);
  const seed = (r.i * 131 + side * 17) % 997; let sr = seed + 1; const R2 = () => (sr = (sr * 16807) % 2147483647) / 2147483647;
  x.fillStyle = vc; x.fillRect(0, 0, S, S);
  const style = VSTYLE[r.id] || 'marble', v2 = VINYL2[r.id];
  if (colored && style === 'splatter') {
    // flecks and drips of a second colour thrown across the pressing
    const [r2, g2, b2] = hexRgb(v2 || '#ffffff');
    for (let i = 0; i < 260; i++) { const a0 = R2() * 6.3, rr = S * (.19 + R2() * .3), sz = R2() < .85 ? 1 + R2() * 5 : 6 + R2() * 14;
      x.fillStyle = `rgba(${r2},${g2},${b2},${.55 + R2() * .4})`; x.beginPath(); x.ellipse(C + Math.cos(a0) * rr, C + Math.sin(a0) * rr, sz, sz * (.4 + R2() * .6), R2() * 3, 0, 7); x.fill(); }
  } else if (colored && style === 'clear') {
    // see-through tint: light rim, darker where it overlaps the mat
    const rg = x.createRadialGradient(C, C, S * .17, C, C, S * .5);
    rg.addColorStop(0, 'rgba(0,0,0,.32)'); rg.addColorStop(.75, 'rgba(0,0,0,.12)'); rg.addColorStop(.97, 'rgba(255,255,255,.26)'); rg.addColorStop(1, 'rgba(255,255,255,.1)');
    x.fillStyle = rg; x.fillRect(0, 0, S, S);
  } else if (colored && style === 'solid') {
    const rg = x.createRadialGradient(C, C, S * .17, C, C, S * .5); rg.addColorStop(0, 'rgba(0,0,0,.12)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = rg; x.fillRect(0, 0, S, S);
  }
  if (colored && style === 'marble') {
    // translucent pressing: light passes through the outer edge, smoky marbling swirls through the body
    const rg = x.createRadialGradient(C, C, S * .17, C, C, S * .5);
    rg.addColorStop(0, 'rgba(0,0,0,.28)'); rg.addColorStop(.7, 'rgba(0,0,0,.05)'); rg.addColorStop(.96, 'rgba(255,255,255,.16)'); rg.addColorStop(1, 'rgba(255,255,255,.05)');
    x.fillStyle = rg; x.fillRect(0, 0, S, S);
    x.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      const a0 = R2() * 6.3, r0 = S * (.2 + R2() * .28), a1 = a0 + (R2() - .5) * 1.6, r1 = S * (.2 + R2() * .28);
      const dark = R2() < .6, w = dark ? 1 + R2() * 6 : 6 + R2() * 22;
      x.strokeStyle = dark ? `rgba(${vr * .35 | 0},${vg * .35 | 0},${vb * .35 | 0},${.05 + R2() * .14})` : v2 ? (([q1, q2, q3]) => `rgba(${q1},${q2},${q3},${.06 + R2() * .1})`)(hexRgb(v2)) : `rgba(255,255,255,${.03 + R2() * .05})`;
      x.lineWidth = w; x.beginPath(); x.moveTo(C + Math.cos(a0) * r0, C + Math.sin(a0) * r0);
      const am = (a0 + a1) / 2 + (R2() - .5) * .8, rm = S * (.2 + R2() * .28);
      x.quadraticCurveTo(C + Math.cos(am) * rm, C + Math.sin(am) * rm, C + Math.cos(a1) * r1, C + Math.sin(a1) * r1); x.stroke();
    }
  }
  // fine grooves: hundreds of rings, each slightly different, so light breaks up like a real pressing
  const lw = colored ? 'rgba(255,255,255,' : 'rgba(255,255,255,', dw = colored ? `rgba(${vr * .3 | 0},${vg * .3 | 0},${vb * .3 | 0},` : 'rgba(0,0,0,';
  const IN = S * .205, OUT = S * .478;
  // track gaps: smooth glossy bands between songs
  const gaps = []; { let rad = IN + S * .012; const n = 4 + ((r.i + side) % 3); for (let i = 0; i < n; i++) { rad += (OUT - IN - S * .03) / n * (.72 + R2() * .5); if (rad < OUT - S * .01) gaps.push(rad); } }
  for (let rad = IN + S * .012; rad < OUT; rad += .62) {
    if (gaps.some(g => Math.abs(g - rad) < 2.2)) continue;
    const t = R2(); x.lineWidth = .45;
    x.strokeStyle = t < .5 ? `${lw}${.025 + R2() * .05})` : `${dw}${.12 + R2() * .2})`;
    x.beginPath(); x.arc(C, C, rad, 0, 7); x.stroke();
  }
  for (const g of gaps) { x.lineWidth = 3.4; x.strokeStyle = `${dw}.55)`; x.beginPath(); x.arc(C, C, g, 0, 7); x.stroke(); x.lineWidth = .6; x.strokeStyle = `${lw}.16)`; x.beginPath(); x.arc(C, C, g - 1.9, 0, 7); x.stroke(); x.beginPath(); x.arc(C, C, g + 1.9, 0, 7); x.stroke(); }
  // lead-in at the rim, run-out spiral near the label: both smooth
  x.lineWidth = 1; x.strokeStyle = `${lw}.12)`; x.beginPath(); x.arc(C, C, OUT + 1, 0, 7); x.stroke();
  x.strokeStyle = `${lw}.05)`; for (let k = 0; k < 4; k++) { x.beginPath(); x.arc(C, C, IN - 4 - k * 5, 0, 7); x.stroke(); }
  x.strokeStyle = `${lw}.1)`; x.beginPath(); x.arc(C, C, S * .497, 0, 7); x.stroke();
  // dust and light scuffs, more on the older pressings
  for (let i = 0; i < 0; i++) { const a = R2() * 7, rr = S * (.2 + R2() * .28); x.fillStyle = `rgba(255,255,255,${.1 + R2() * .2})`; x.fillRect(C + Math.cos(a) * rr, C + Math.sin(a) * rr, .6 + R2() * 1.2, .6 + R2() * 1.2); }
  for (let i = 0; i < (old ? 10 : 0); i++) { const a = R2() * 7, rr = S * (.22 + R2() * .25); x.strokeStyle = `rgba(255,255,255,${.05 + R2() * .07})`; x.lineWidth = .6; x.beginPath(); x.arc(C, C, rr, a, a + .2 + R2() * .5); x.stroke(); }
  // the label: cover colour, a fine printed ring, big title, artist beneath, side letter
  const LR = S * .165, lab = labelPalette(r);
  x.fillStyle = lab.col; x.beginPath(); x.arc(C, C, LR, 0, 7); x.fill();
  const pg = x.createRadialGradient(C - LR * .3, C - LR * .4, 0, C, C, LR); pg.addColorStop(0, 'rgba(255,255,255,.06)'); pg.addColorStop(1, 'rgba(0,0,0,.08)'); x.fillStyle = pg; x.beginPath(); x.arc(C, C, LR, 0, 7); x.fill();
  x.strokeStyle = lab.ink; x.globalAlpha = .55; x.lineWidth = 1.4; x.beginPath(); x.arc(C, C, LR * .93, 0, 7); x.stroke(); x.globalAlpha = 1;
  // small print running round the edge of the label
  { const ring = `${r.a.toUpperCase()}  ·  ${r.t.toUpperCase()}  ·  SIDE ${side ? 'B' : 'A'}  ·  ${r.z === 1 ? '33⅓' : '45'} RPM  ·  STEREO  ·  `;
    x.save(); x.translate(C, C); x.fillStyle = lab.ink; x.globalAlpha = .62; x.font = '600 11px "Helvetica Neue",Helvetica,Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const rr = LR * .865, full = Math.PI * 2 * rr; let txt = ring; while (x.measureText(txt + ring).width < full * .97) txt += ring;
    const tw0 = x.measureText(txt).width, k = full / tw0;   // spread so it closes neatly round the circle
    let a = -Math.PI / 2 - Math.PI * .5;
    for (const ch of txt) { const w = x.measureText(ch).width * k; a += (w / 2) / rr; x.save(); x.rotate(a); x.translate(0, -rr); x.fillText(ch, 0, 0); x.restore(); a += (w / 2) / rr; }
    x.restore(); x.globalAlpha = 1; }
  x.fillStyle = lab.ink; x.textAlign = 'center'; x.textBaseline = 'middle';
  const chord = y => 2 * Math.sqrt(Math.max(0, (LR * .76) ** 2 - y * y));
  const SANS = '"Helvetica Neue",Helvetica,Arial,system-ui,sans-serif';
  const fit = (text, w, size, y, min = 10) => { let s2 = size; do { x.font = `${w} ${s2}px ${SANS}`; s2--; } while (x.measureText(text).width > chord(y) && s2 > min); x.fillText(text, C, C + y); };
  // the title sits wholly above the spindle hole: its last line ends clear of the collar
  const HOLE = 60, room = LR * .8 - HOLE; let fs = 46, ls;
  for (; fs > 16; fs -= 2) { x.font = `800 ${fs}px ${SANS}`; ls = wrap(x, r.t, LR * 1.25); if (ls.length <= 3 && ls.length * fs * 1.02 <= room) break; }
  const lastY = -HOLE - fs * .55;
  ls.forEach((l, i) => fit(l, '800', fs, lastY - (ls.length - 1 - i) * fs * 1.02));
  x.globalAlpha = .88; fit(r.a, '500', 27, LR * .3, 12);
  x.globalAlpha = .7; fit(side ? 'B' : 'A', '700', 20, LR * .64); x.globalAlpha = 1;
  // spindle hole with a little pressed collar
  x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.arc(C, C, 22, 0, 7); x.fill();
  x.fillStyle = '#0a0a0b'; x.beginPath(); x.arc(C, C, 12, 0, 7); x.fill();
  return c;
}

/* ---------- materials ---------- */
const walnut = new THREE.MeshPhysicalMaterial({map: woodTex('#6a3f25', 'rgba(24,10,3,', [1, 1], true), roughness: .6, envMapIntensity: .35});
const walnutV = new THREE.MeshPhysicalMaterial({map: woodTex('#6a3f25', 'rgba(24,10,3,', [1, 1], false), roughness: .6, envMapIntensity: .35});
const oak = new THREE.MeshPhysicalMaterial({map: woodTex('#8a5c36', 'rgba(44,22,8,', [1, 1], true), roughness: .46, clearcoat: .35, clearcoatRoughness: .45});
const oakV = new THREE.MeshPhysicalMaterial({map: woodTex('#8a5c36', 'rgba(44,22,8,', [1, 1], false), roughness: .5});
const walnutLight = oak;
const wallMat = new THREE.MeshStandardMaterial({map: wallTex(), roughness: .96});
const paperMat = new THREE.MeshStandardMaterial({color: '#d8d0bf', roughness: .85});

/* ---------- room: wall, bookcase, table, turntable ---------- */
const wall = new THREE.Mesh(new THREE.PlaneGeometry(700, 420), wallMat); wall.position.set(0, 100, -24); wall.receiveShadow = true; scene.add(wall);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(700, 500), new THREE.MeshPhysicalMaterial({color: '#4a3020', roughness: .5, clearcoat: .3, clearcoatRoughness: .5})); floor.rotation.x = -Math.PI / 2; floor.position.set(0, -68, 220); floor.receiveShadow = true; scene.add(floor);
const skirt = new THREE.Mesh(new THREE.BoxGeometry(700, 10, 1.6), new THREE.MeshStandardMaterial({color: '#d9d4cc', roughness: .6})); skirt.position.set(0, -63, -23.2); skirt.receiveShadow = true;   // no baseboard in Leo's room

const pulledScale = r => Math.min(1, .75 / r.th);
const ROWB = [58];                            // ledge surface                            // y of the shelf surface
const W_IN = 35, PITCH = 1.2, REC_H = 31, REC_T = .8;
const caseG = new THREE.Group(); scene.add(caseG);
function box(w, h, d, mat, x, y, z, rad = .7) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, rad), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; caseG.add(m); return m;
}
// a floating walnut ledge on the wall (hidden brackets), records standing between two walnut bookends
const BOOKEND_H = 17, LEDGE_D = 34, LEDGE_FRONT = -24 + LEDGE_D;      // wall is at z -24
// one long ledge: the record row on the left, a few favourites standing face-out on the right
const SHX = -24, LEDGE_L = -53, LEDGE_R = 53;
// two favourites stand face-out; which two is a per-device setting (window.recordRoom.setFavorites)
const FACE_SLOTS = [{x: 12, z: 1.6, tilt: -.1}, {x: 31, z: 0, tilt: -.075}];
function loadFavs() { try { const f = JSON.parse(localStorage.getItem('rr-favorites')); if (Array.isArray(f) && f.length === 2 && f.every(id => D.some(d => d[0] === id))) return f; } catch (e) {} return ['abb', 'fol']; }
let FAVS = loadFavs(); const FACE = {}; FAVS.forEach((id, i) => { FACE[id] = FACE_SLOTS[i]; });
{ const lw = walnut.clone(); lw.map = boardTex('#6a3f25', 'rgba(24,10,3,'); lw.roughness = .7; lw.specularIntensity = .3; lw.envMapIntensity = .12;   // grain running the length of the board; oiled, not glossy   // the underside sits in shadow, not lit by the bright probe
  box(LEDGE_R - LEDGE_L, 2.6, LEDGE_D, lw, (LEDGE_L + LEDGE_R) / 2, ROWB[0] - 1.3, -24 + LEDGE_D / 2, .25); }
const bookendMat = walnutV;
function bookend(x, side) {                            // an L-shaped walnut bookend: upright plate plus a foot, one piece
  const g = new THREE.Group(); g.position.set(x, 0, 0); caseG.add(g);
  const up = new THREE.Mesh(new RoundedBoxGeometry(1.4, BOOKEND_H, 13, 3, .2), bookendMat); up.position.set(0, ROWB[0] + BOOKEND_H / 2, LEDGE_FRONT - 10); up.castShadow = up.receiveShadow = true; g.add(up);
  const ft = new THREE.Mesh(new RoundedBoxGeometry(6, .5, 13, 2, .1), bookendMat); ft.position.set(side * 2.8, ROWB[0] + .25, LEDGE_FRONT - 10); ft.castShadow = ft.receiveShadow = true; g.add(ft); return g;
}
bookend(SHX - W_IN / 2 - .7, -1);
const rightEnd = bookend(SHX + W_IN / 2, 1); rightEnd.traverse(o => { if (o.isMesh) o.userData.live = true; });   // feet point outward so nothing passes through the records

const table = new THREE.Group(); scene.add(table);
function tbox(w, h, d, mat, x, y, z, rad = .4) { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, rad), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; table.add(m); return m; }
const TZ = 36;
// Leo's dresser: a solid walnut three-drawer chest, wood-and-steel pulls, short black legs with brass caps
{ const dw = new THREE.MeshPhysicalMaterial({map: woodTex('#6a3f25', 'rgba(16,5,1,', [1, 1], false), roughness: .42, clearcoat: .5, clearcoatRoughness: .3, envMap: scene.environment, envMapIntensity: .3});
  const dwH = new THREE.MeshPhysicalMaterial({map: woodTex('#5e371f', 'rgba(14,4,1,', [1, 1], true), roughness: .4, clearcoat: .55, clearcoatRoughness: .3, envMap: scene.environment, envMapIntensity: .3});
  const pullWood = new THREE.MeshPhysicalMaterial({map: woodTex('#7a4a2c', 'rgba(30,12,4,', [1, 1], true), roughness: .45, clearcoat: .3});
  const steel = new THREE.MeshPhysicalMaterial({color: '#8e9196', metalness: 1, roughness: .42, envMapIntensity: .6, roughnessMap: brushTex([1, 1], true)});
  const legBlack = new THREE.MeshPhysicalMaterial({color: '#0e0d0d', roughness: .4, clearcoat: .5});
  const brass = new THREE.MeshPhysicalMaterial({color: '#c9a45c', metalness: 1, roughness: .28});
  const W = 92, Dp = 48, top = 15, bot = -57;
  tbox(W + 2, 2.4, Dp + 1.5, dwH, 0, top - 1.2, TZ, .3);                           // top with a slight overhang
  tbox(W, top - 2.4 - bot, Dp, dw, 0, (top - 2.4 + bot) / 2, TZ, .3);              // carcass
  tbox(W + .6, 2.2, Dp + .6, dwH, 0, bot + 1.1, TZ, .3);                            // plinth band
  const fz = TZ + Dp / 2 + .35; let y = top - 3.6;
  const board = boardTex('#6a3f25', 'rgba(18,6,1,'), FRONT_H = 15.5 + 15.5 + 33.5 + 2.2;
  for (const h of [15.5, 15.5, 33.5]) {                                            // drawer fronts with a reveal between them
    // all three fronts are cut from one board, so the grain and figure run on from drawer to drawer
    const fm = dw.clone(); fm.map = board.clone(); fm.map.repeat.set(1, h / FRONT_H); fm.map.offset.set(0, (y - h - (top - 3.6 - FRONT_H)) / FRONT_H); fm.map.needsUpdate = true;
    const fr = tbox(W - 6, h, .9, fm, 0, y - h / 2, fz, .15);
    for (const px of [-W / 4 - 1, W / 4 + 1]) {
      const py = h > 20 ? y - h * .5 : y - h / 2;
      tbox(10.5, 1.5, 1.4, pullWood, px, py, fz + 1.6, .2);
      for (const e of [-1, 1]) tbox(1.5, 2.1, 2.6, steel, px + e * 5.9, py, fz + 1.1, .25);
    }
    y -= h + 1.1;
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2, 8.5, 32), legBlack); leg.position.set(sx * (W / 2 - 4), bot - 4.25, TZ + sz * (Dp / 2 - 4)); leg.castShadow = true; table.add(leg);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.1, 2.4, 32), brass); cap.position.set(sx * (W / 2 - 4), -66.8, TZ + sz * (Dp / 2 - 4)); table.add(cap); } }

const TT = new THREE.Group(); TT.position.set(0, 15, TZ); scene.add(TT);
{ const c = canvas(256, 256), x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 40, 128, 128, 128); g.addColorStop(0, 'rgba(0,0,0,.75)'); g.addColorStop(.55, 'rgba(0,0,0,.45)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const ao = new THREE.Mesh(new THREE.PlaneGeometry(60, 48), new THREE.MeshBasicMaterial({map: tex(c), transparent: true, depthWrite: false})); ao.rotation.x = -Math.PI / 2; ao.position.set(0, 15.03, TZ); scene.add(ao); }
function ttm(geo, mat, x, y, z, parent = TT) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; }
// brushed-metal grain: fine streaks used as a roughness map
function brushTex(rep, radial) {
  const S = 512, c = canvas(S, S), x = c.getContext('2d'); x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 2400; i++) {
    const v = 110 + rnd() * 60 | 0; x.strokeStyle = `rgba(${v},${v},${v},.5)`; x.lineWidth = .6 + rnd();
    if (radial) { const r0 = rnd() * S / 2; x.beginPath(); x.arc(S / 2, S / 2, r0, rnd() * 7, rnd() * 7 + 1.5); x.stroke(); }
    else { const y = rnd() * S, x0 = rnd() * S; x.beginPath(); x.moveTo(x0, y); x.lineTo(x0 + 60 + rnd() * 200, y); x.stroke(); }
  }
  return tex(c, rep, false);
}
function smudgeTex() {
  const S = 512, c = canvas(S, S), x = c.getContext('2d'); x.fillStyle = '#1a1a1a'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 14; i++) {          // fingerprints and wipes raise roughness locally
    const px = rnd() * S, py = rnd() * S, r = 20 + rnd() * 16;
    for (let k = 0; k < 9; k++) { x.strokeStyle = `rgba(90,90,90,${.05 + rnd() * .06})`; x.lineWidth = 1.2; x.beginPath(); x.ellipse(px, py, r - k * 2, (r - k * 2) * 1.35, rnd(), 0, 7); x.stroke(); }
  }
  for (let i = 0; i < 4; i++) { const g = x.createLinearGradient(0, 0, S, S); x.strokeStyle = 'rgba(70,70,70,.08)'; x.lineWidth = 30 + rnd() * 30; x.beginPath(); x.moveTo(rnd() * S, rnd() * S); x.quadraticCurveTo(rnd() * S, rnd() * S, rnd() * S, rnd() * S); x.stroke(); }
  for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(255,255,255,${rnd() * .35})`; x.fillRect(rnd() * S, rnd() * S, 1.5, 1.5); }
  return tex(c, null, false);
}
const satinBlack = new THREE.MeshPhysicalMaterial({color: '#0d0d0f', metalness: .2, roughness: .5, roughnessMap: brushTex([2, 2]), anisotropy: .5, clearcoat: .22, clearcoatRoughness: .35, envMapIntensity: .35});
satinBlack.envMap = scene.environment;
const plateMat = satinBlack;
const alu = new THREE.MeshPhysicalMaterial({color: '#cfd2d8', metalness: 1, roughness: .3, roughnessMap: brushTex([1, 1], true), anisotropy: .8});
const aluFlat = new THREE.MeshPhysicalMaterial({color: '#d4d6db', metalness: 1, roughness: .28, roughnessMap: brushTex([1, 1]), anisotropy: .8});
const chrome = new THREE.MeshPhysicalMaterial({color: '#eceef2', metalness: 1, roughness: .07});
const rubber = new THREE.MeshPhysicalMaterial({color: '#121214', roughness: .78});
const veneer = new THREE.MeshPhysicalMaterial({map: woodTex('#6a3f25', 'rgba(20,8,2,', [1, 1], true), roughness: .5, clearcoat: .25, clearcoatRoughness: .42, envMapIntensity: .25});

const knobFootMat = new THREE.MeshPhysicalMaterial({color: '#0e0e10', roughness: .35, metalness: .6, clearcoat: .5});
const plinth = new THREE.Mesh(new RoundedBoxGeometry(46, 4.2, 36, 4, .35), veneer); plinth.position.y = 4.5; plinth.castShadow = plinth.receiveShadow = true; TT.add(plinth);
const plate = new THREE.Mesh(new RoundedBoxGeometry(45.4, .6, 35.4, 3, .2), satinBlack); plate.position.y = 6.75; plate.castShadow = plate.receiveShadow = true; TT.add(plate);
const PC = new THREE.Vector3(-5, 7, 2);      // platter centre in TT space
// platter: polished rim with strobe dots, lathe-turned profile
const platterGeo = new THREE.LatheGeometry([[0, 0], [15.1, 0], [15.45, .2], [15.45, 1.4], [15.3, 1.6], [0, 1.6]].map(([r, y]) => new THREE.Vector2(r, y)), 160);
const strobe = strobeTex(); strobe.repeat.set(4, 1);
const platter = new THREE.Mesh(platterGeo, new THREE.MeshPhysicalMaterial({map: strobe, metalness: 1, roughness: .2, anisotropy: .6})); platter.position.set(PC.x, PC.y, PC.z); platter.castShadow = platter.receiveShadow = true; TT.add(platter);
const mat = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, .3, 128), [rubber, new THREE.MeshPhysicalMaterial({map: matTex(), roughness: .95}), rubber]); mat.position.set(PC.x, PC.y + 1.75, PC.z); mat.receiveShadow = true; TT.add(mat);
const spindle = new THREE.Mesh(new THREE.CapsuleGeometry(.3, 1.1, 6, 20), chrome); spindle.position.set(PC.x, PC.y + 2.6, PC.z); TT.add(spindle);
// feet: rubber with a chrome collar
for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ttm(new THREE.CylinderGeometry(1.9, 2.1, 2.8, 40), knobFootMat, x * 16, 1, z * 11.5); ttm(new THREE.CylinderGeometry(2.15, 2.15, .3, 40), rubber, x * 16, -.25, z * 11.5); }   // tall feet set well in from the edges
// printed markings
function lblCanvas(text) { const c = canvas(256, 64), g = c.getContext('2d'); g.fillStyle = '#eef0f3'; g.font = '600 36px "Helvetica Neue",Helvetica,Arial,sans-serif'; try { g.letterSpacing = '4px'; } catch (e) {} g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(text, 128, 44); return c; }
const LBL_Z = 16.45;                                 // every marking printed on one baseline, at one size, just in front of its key
function label(text, x) { const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), (t => new THREE.MeshStandardMaterial({map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: .45, transparent: true, depthWrite: false, roughness: .5, metalness: .2, polygonOffset: true, polygonOffsetFactor: -2}))(tex(lblCanvas(text)))); m.rotation.x = -Math.PI / 2; m.position.set(x, 7.06, LBL_Z); TT.add(m); return m; }
function hitBox(w, h, d, x, y, z, kind) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({transparent: true, opacity: 0, depthWrite: false})); m.position.set(x, y, z); m.userData.kind = kind; m.visible = false; TT.add(m); return m; }   // never drawn, not even by the contact shadow pass; taps still find it, since the raycaster ignores visibility
// start/stop: a wide key sunk in a recess, with real travel
// controls like Leo's deck: a speed knob (OFF / 33 / 45, tap to start or stop) and a volume knob, right of the arm
const knobBlack = new THREE.MeshPhysicalMaterial({color: '#0b0b0d', roughness: .3, metalness: .5, clearcoat: .8, clearcoatRoughness: .2});
function knob(x, z) {
  const g = new THREE.Group(); g.position.set(x, 7.05, z); TT.add(g);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.8, .35, 48), chrome); ring.position.y = .17; ring.castShadow = true; g.add(ring);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.55, 1.5, 48), knobBlack); body.position.y = 1.05; body.castShadow = true; g.add(body);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, .06, 48), new THREE.MeshPhysicalMaterial({color: '#1c1c20', metalness: 1, roughness: .32, roughnessMap: brushTex([1, 1], true)})); cap.position.y = 1.82; g.add(cap);
  const mark = new THREE.Mesh(new THREE.BoxGeometry(.12, .05, .75), new THREE.MeshStandardMaterial({color: '#d9d4ca', roughness: .5})); mark.position.set(0, 1.86, .75); g.add(mark);
  return g;
}
const speedKnob = knob(19.6, 5.6), volKnob = knob(19.6, 11.6); volKnob.rotation.y = -.6;
function mark(text, x, z, w = 3.2) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), (t => new THREE.MeshStandardMaterial({map: t, emissiveMap: t, color: '#d9d4ca', emissive: '#000000', emissiveIntensity: 0, roughness: .6, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2}))(tex(lblCanvas(text)))); m.rotation.x = -Math.PI / 2; m.position.set(x, 7.06, z); TT.add(m); return m; }
mark('VOLUME', 19.6, 14.35); mark('33', 19.08, 7.8, 2.7); mark('45', 20.12, 7.8, 2.7);   // printed in front of each knob, clear of the resting headshell
const btn = new THREE.Object3D(), BTN_Y = 0;          // kept for older code paths; the knob is the control now
const spd = {'33': {key: new THREE.Object3D(), lamp: {material: {}}}, '45': {key: new THREE.Object3D(), lamp: {material: {}}}};
const hits = [];                                     // the speed knob only shows the speed; the needle starts and stops the platter
// a small push button on the front of the left speaker, like the button on powered speakers: it opens the settings
// one slim push key set into the front of the plinth, centred on its left side, like the function key on a real deck: it opens the settings
const setBtns = [], setHits = [], setMats = [new THREE.MeshPhysicalMaterial({color: '#070708', roughness: .6, metalness: .1}), new THREE.MeshPhysicalMaterial({color: '#7a7a82', metalness: .35, roughness: .32, clearcoat: .5, clearcoatRoughness: .2, roughnessMap: brushTex([1, 1], false)})];
{ const b = new THREE.Group(); b.position.set(-16.5, 4.5, 18); b.rotation.x = Math.PI / 2; TT.add(b);
  const well = new THREE.Mesh(new RoundedBoxGeometry(3.9, .1, 1.35, 2, .04), setMats[0]); well.position.y = .03; b.add(well);   // the dark slot it sits in
  const cap = new THREE.Mesh(new RoundedBoxGeometry(3.5, .26, 1.0, 3, .1), setMats[1]); cap.position.y = .22; cap.userData.live = true; b.add(cap); cap.userData.noCast = well.userData.noCast = true; b.userData.cap = cap;
  const h = hitBox(6, 3.4, 3, -16.5, 4.5, 18.8, 'settings'); h.userData.btn = b; setBtns.push(b); setHits.push(h); }
const setHit = setHits[0];
let setT = 0;
function settingsTap(o) { const now = performance.now(); if (now - setT < 450) return; setT = now; press(((o && o.userData.btn) || setBtns[0]).userData.cap, .22, .14); const f = window.recordRoom && window.recordRoom.openSettings; if (typeof f === 'function') f(); }
const led2 = {material: {}};
// 45 adapter in its well
ttm(new THREE.CylinderGeometry(1.9, 1.9, .9, 48), alu, -19.4, 7.45, -14.2);
ttm(new THREE.CylinderGeometry(.5, .5, .95, 24), new THREE.MeshStandardMaterial({color: '#0c0c0e'}), -19.4, 7.47, -14.2);

// tonearm
const PIV = new THREE.Vector3(16, 7, -10), L = 24;
const armPivot = new THREE.Group(); armPivot.position.copy(PIV); TT.add(armPivot);
const armLift = new THREE.Group(); armPivot.add(armLift);
const base = ttm(new THREE.CylinderGeometry(2.6, 3, 2.6, 48), alu, PIV.x, 8.3, PIV.z);
ttm(new THREE.TorusGeometry(2.62, .12, 10, 48), chrome, PIV.x, 9.6, PIV.z).rotation.x = Math.PI / 2;
const tube = new THREE.Mesh(new THREE.CylinderGeometry(.3, .36, L - 4, 32), chrome); tube.rotation.z = Math.PI / 2; tube.position.set(-(L - 4) / 2 - 1.5, 3.4, 0); tube.castShadow = true; armLift.add(tube);
const gimbal = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 2.4, 40), aluFlat); gimbal.position.set(0, 2.3, 0); gimbal.castShadow = true; armLift.add(gimbal);
const yoke = new THREE.Mesh(new THREE.TorusGeometry(1.25, .28, 16, 48), chrome); yoke.position.set(0, 3.4, 0); yoke.rotation.y = Math.PI / 2; yoke.castShadow = true; armLift.add(yoke);
const stub = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, 4, 24), chrome); stub.rotation.z = Math.PI / 2; stub.position.set(2, 3.4, 0); armLift.add(stub);
const lift = new THREE.Mesh(new THREE.CapsuleGeometry(.11, 1.9, 4, 10), chrome); lift.rotation.x = Math.PI / 2; lift.position.set(-L + .7, 3.5, 1.5); armLift.add(lift);
// arm rest post and cue lever on the deck
const ARM_REST = Math.PI / 2;
{ const rx = PIV.x - 15 * Math.cos(ARM_REST), rz = PIV.z + 15 * Math.sin(ARM_REST);
  ttm(new THREE.CylinderGeometry(.4, .55, 3.7, 24), alu, rx, 8.85, rz);
  ttm(new RoundedBoxGeometry(1.2, .55, 1.9, 3, .22), rubber, rx, 10.9, rz); }
ttm(new THREE.CylinderGeometry(.75, .85, 1.3, 32), alu, PIV.x + 4.6, 7.65, PIV.z + 7);
const leverP = new THREE.Group(); leverP.position.set(PIV.x + 4.6, 8.3, PIV.z + 7); TT.add(leverP);
const lever = new THREE.Mesh(new THREE.CylinderGeometry(.17, .17, 3.4, 16), chrome); lever.position.y = 1.7; lever.castShadow = true; leverP.add(lever);
const leverTip = new THREE.Mesh(new THREE.SphereGeometry(.38, 20, 20), new THREE.MeshPhysicalMaterial({color: '#18181c', roughness: .35, clearcoat: .6})); leverTip.position.y = 3.4; leverP.add(leverTip);
leverP.rotation.x = .95;
hits.push(hitBox(4.5, 5, 5, PIV.x + 4.6, 9, PIV.z + 8.6, 'cue'));
const cw = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 3.2, 48), new THREE.MeshPhysicalMaterial({color: '#2a2a2e', roughness: .25, metalness: .9, roughnessMap: brushTex([1, 1], true)})); cw.rotation.z = Math.PI / 2; cw.position.set(4.3, 3.4, 0); cw.castShadow = true; armLift.add(cw);
const headMat = new THREE.MeshPhysicalMaterial({color: '#18181c', roughness: .35, metalness: .6, clearcoat: .5, emissive: '#ffcf70', emissiveIntensity: 0});
const head = new THREE.Mesh(new RoundedBoxGeometry(3.8, .6, 1.5, 3, .22), headMat); head.position.set(-L + .8, 3.2, 0); head.castShadow = true; armLift.add(head);
const cart = new THREE.Mesh(new RoundedBoxGeometry(2.4, 1.3, 1.2, 3, .22), new THREE.MeshPhysicalMaterial({color: '#d9d9de', roughness: .25, metalness: .3, clearcoat: .8})); cart.position.set(-L + .6, 2.35, 0); armLift.add(cart);
const stylus = new THREE.Mesh(new THREE.ConeGeometry(.12, .7, 12), new THREE.MeshStandardMaterial({color: '#e03030'})); stylus.position.set(-L + .2, 1.5, 0); stylus.rotation.x = Math.PI; armLift.add(stylus);
// matte black arm and controls (Leo's pick): one finish for the arm, rest, cue and knobs
{ const blackSatin = new THREE.MeshPhysicalMaterial({color: '#1b1b1e', roughness: .36, metalness: .6, roughnessMap: brushTex([1, 1], true), anisotropy: .7, clearcoat: .22, clearcoatRoughness: .35});   // anodised black: brushed, catches a soft streak of light
  TT.traverse(m => { if (m.isMesh && (m.material === alu || m.material === aluFlat)) m.material = blackSatin; });
  for (const m of [tube, stub, yoke, base, gimbal, cw]) m.material = blackSatin;
  const capMat = new THREE.MeshPhysicalMaterial({color: '#2a2a2e', metalness: .9, roughness: .3, roughnessMap: brushTex([1, 1], true)}), bodyMat = new THREE.MeshPhysicalMaterial({color: '#141416', roughness: .4, metalness: .4, clearcoat: .35, roughnessMap: brushTex([2, 2])});
  const ringMat = new THREE.MeshPhysicalMaterial({color: '#55585e', metalness: 1, roughness: .38, roughnessMap: brushTex([1, 1], true), envMapIntensity: .5});
  for (const k of [speedKnob, volKnob]) { const [ring, body, cap] = k.children; ring.scale.y = .5; ring.position.y = .09; ring.material = ringMat; body.material = bodyMat; cap.material = capMat; }
  // a slim, low cue lever with a flat finger tab instead of a ball
  lever.geometry.dispose(); lever.geometry = new RoundedBoxGeometry(.34, 2.6, .5, 2, .1); lever.position.y = 1.3; lever.material = blackSatin;
  leverTip.geometry.dispose(); leverTip.geometry = new RoundedBoxGeometry(.95, .22, 1.3, 2, .08); leverTip.position.set(0, 2.6, .3); leverTip.material = blackSatin; }
// finish to match Leo's deck: walnut top plate, matte black platter with a felt mat, black tonearm
plate.material = veneer.clone(); plate.material.map = veneer.map.clone(); plate.material.map.repeat.set(.55, .55); plate.material.map.offset.set(.31, .17); plate.material.map.needsUpdate = true; Object.assign(plate.material, {clearcoat: .12, clearcoatRoughness: .45, roughness: .55, envMap: scene.environment, envMapIntensity: .2});   // satin oiled walnut, not a mirror at low angles
platter.material = new THREE.MeshPhysicalMaterial({color: '#0d0d0f', roughness: .55, metalness: .25});
{ const fc = canvas(512, 512), fx = fc.getContext('2d'); fx.fillStyle = '#141416'; fx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { fx.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '0,0,0'},${Math.random() * .06})`; fx.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 3, 1); }
  for (let i = 0; i < 14; i++) { fx.strokeStyle = 'rgba(200,200,205,.08)'; fx.lineWidth = .6; fx.beginPath(); let x = Math.random() * 512, y = Math.random() * 512; fx.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (Math.random() - .5) * 18; y += (Math.random() - .5) * 18; fx.lineTo(x, y); } fx.stroke(); }   // the odd stray fibre
  mat.material = [rubber, new THREE.MeshStandardMaterial({map: tex(fc), roughness: 1}), rubber]; }
{ const blackArm = new THREE.MeshPhysicalMaterial({color: '#101012', roughness: .4, metalness: .35, clearcoat: .35, clearcoatRoughness: .3});
  for (const m of [tube, gimbal, yoke, stub, base, cw]) m.material = blackArm; }
const armHit = new THREE.Mesh(new THREE.BoxGeometry(L, 5, 6), new THREE.MeshBasicMaterial({transparent: true, opacity: 0, depthWrite: false})); armHit.position.set(-L / 2, 3, 0); armLift.add(armHit);
armHit.userData.kind = 'arm'; armHit.visible = false;   // a tap area only, see hitBox

// a pair of walnut bookshelf speakers either side of the deck, black cloth grilles, like Leo's own setup
{ const cab = new THREE.MeshPhysicalMaterial({map: woodTex('#6a3f25', 'rgba(20,8,2,', [1, 1], false), roughness: .45, clearcoat: .25, clearcoatRoughness: .25, envMap: scene.environment, envMapIntensity: .3});
  // grille cloth: a plain weave, each thread passing over and under the next, every thread a little lighter or darker than its neighbour
  const clothC = canvas(256, 256), cx = clothC.getContext('2d'); cx.fillStyle = '#0b0b0d'; cx.fillRect(0, 0, 256, 256);
  { const N = 16, c = 256 / N, tone = k => { const v = Math.sin(k * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const over = (i + j) % 2 === 0, l = 40 + 17 * tone(over ? i : j + 50) + 5 * tone(i * 31 + j), x = i * c, y = j * c;
      const g = over ? cx.createLinearGradient(x, 0, x + c, 0) : cx.createLinearGradient(0, y, 0, y + c), ink = k => `rgb(${l * k | 0},${l * k | 0},${l * k * 1.05 | 0})`;
      g.addColorStop(0, ink(.35)); g.addColorStop(.45, ink(1.15)); g.addColorStop(1, ink(.4)); cx.fillStyle = g;
      if (over) cx.fillRect(x + 1.5, y - 1, c - 3, c + 2); else cx.fillRect(x - 1, y + 1.5, c + 2, c - 3); } }
  const cloth = new THREE.MeshStandardMaterial({map: tex(clothC, [6, 10]), color: '#ffffff', roughness: .95});
  const SW = 15, SH = 27, SD = 19;
  for (const sx of [-1, 1]) {
    const sp = new THREE.Group(); sp.position.set(sx * 34.5, 0, -3); TT.add(sp);
    const body = new THREE.Mesh(new RoundedBoxGeometry(SW, SH, SD, 4, .35), cab); body.position.y = SH / 2 + .6; body.castShadow = body.receiveShadow = true; sp.add(body);
    const gB = 0;
    const grille = new THREE.Mesh(new RoundedBoxGeometry(SW - 1.4, SH - 1.4 - gB, .6, 3, .2), cloth); grille.position.set(0, SH / 2 + .6 + gB / 2, SD / 2 - .05); grille.castShadow = true; sp.add(grille);
    for (const [fx, fz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const ft = new THREE.Mesh(new THREE.CylinderGeometry(.8, .9, .6, 20), rubber); ft.position.set(fx * (SW / 2 - 1.5), .3, fz * (SD / 2 - 1.5)); sp.add(ft); }
  } }
// a black wire easel on the right speaker; the sleeve of whatever is playing stands on it
const EASEL = new THREE.Vector3(34.5, 15 + 27.6, TZ - 3 + 5.5), EASEL_TILT = -.16, EASEL_YAW = -.38;   // turned in toward the middle of the room
{ const wire = new THREE.MeshStandardMaterial({color: '#0b0b0b', roughness: .35, metalness: .7});
  const eg = new THREE.Group(); eg.position.copy(EASEL); eg.rotation.y = EASEL_YAW; scene.add(eg);
  const rod = (len, x, y, z, rx = 0, rz = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, len, 10), wire); m.position.set(x - EASEL.x, y - EASEL.y, z - EASEL.z); m.rotation.set(rx, 0, rz); m.castShadow = true; eg.add(m); return m; };
  for (const dx of [-5, 5]) {
    rod(3.6, EASEL.x + dx, EASEL.y + 1.8, EASEL.z - .8, EASEL_TILT);               // front uprights, low so an empty easel stays quiet
    rod(4.2, EASEL.x + dx * .5, EASEL.y + 1.7, EASEL.z - 2.2, -.62);               // back legs
    const hook = new THREE.Mesh(new THREE.TorusGeometry(.75, .16, 8, 18, Math.PI), wire); hook.position.set(dx, .9, .15); hook.rotation.set(0, Math.PI / 2, Math.PI); eg.add(hook);
  }
  rod(10.5, EASEL.x, EASEL.y + .25, EASEL.z - 1.2, 0, Math.PI / 2); }
const Y_AX = new THREE.Vector3(0, 1, 0), X_AX = new THREE.Vector3(1, 0, 0);
const easelQ = turn => new THREE.Quaternion().setFromAxisAngle(Y_AX, EASEL_YAW).multiply(new THREE.Quaternion().setFromAxisAngle(X_AX, EASEL_TILT)).multiply(new THREE.Quaternion().setFromAxisAngle(Y_AX, -Math.PI / 2 + Math.PI * turn));
const facingQ = () => new THREE.Quaternion().setFromAxisAngle(Y_AX, -Math.PI / 2);
function easelPose(r) {
  const h = r.size / 2, c = Math.cos(EASEL_TILT), sn = Math.sin(EASEL_TILT);
  const off = new THREE.Vector3(0, .9 + h * c, .2 + h * sn - r.th * pulledScale(r) / 2).applyAxisAngle(Y_AX, EASEL_YAW);
  return {pos: EASEL.clone().add(off), q: easelQ(0)};
}
async function toEasel(r, ms = 1500) {
  const p0 = r.mesh.position.clone(), q0 = r.mesh.quaternion.clone(), e = easelPose(r), lift = 6;
  await tw(ms, p => { r.mesh.position.lerpVectors(p0, e.pos, p); r.mesh.position.y += Math.sin(p * Math.PI) * lift; r.mesh.quaternion.slerpQuaternions(q0, e.q, p); });
  r.onEasel = true; r.backOut = false; r.turnT = 0; r.turnL = 0;
}
async function fromEasel(r, ms = 1300) {
  const p0 = r.mesh.position.clone(), rx0 = r.mesh.rotation.x;
  if (r.backOut) await turnSleeve(r, false);
  r.turnTok = (r.turnTok || 0) + 1; r.turnT = 0; r.turnL = 0; showSong(null);
  const q0 = r.mesh.quaternion.clone(), q1 = facingQ(); r.backOut = false;
  await tw(ms, p => { r.mesh.position.lerpVectors(p0, sleeveV, p); r.mesh.position.y += Math.sin(p * Math.PI) * 6; r.mesh.quaternion.slerpQuaternions(q0, q1, p); });
  r.onEasel = false;
}
// optional room curtains (mock only for now)
function curtains() {
  const cm = new THREE.MeshStandardMaterial({color: '#6c7179', roughness: .95, side: THREE.DoubleSide});
  for (const sx of [-1, 1]) { const g = new THREE.PlaneGeometry(70, 260, 120, 1), pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i); pa.setZ(i, Math.sin(x * .55) * 2.4 + Math.sin(x * .17) * 1.2); }
    g.computeVertexNormals(); const m = new THREE.Mesh(g, cm); m.position.set(sx * 92, 60, -21); m.receiveShadow = m.castShadow = true; scene.add(m); }
}
// hinged acrylic dust cover with smudges
const lid = new THREE.Group(); lid.position.set(0, 7.1, -17.6); TT.add(lid);
// real clear acrylic: transmissive (refracts what is behind it) rather than a tinted see-through overlay
const acrylic = new THREE.MeshPhysicalMaterial({color: '#ffffff', metalness: 0, roughness: .035, transmission: 1, thickness: .35, ior: 1.49, attenuationColor: '#e6f2ee', attenuationDistance: 40, specularIntensity: 1, envMapIntensity: .5, side: THREE.FrontSide});   // reflects the live room light (scene.environment), so it follows each light mode
let lidEdge;
const LW = 45.6, LD = 35.4, LH = 9;
for (const [w, h, d, x, y, z] of [[LW, .35, LD, 0, LH, LD / 2], [LW, LH, .35, 0, LH / 2, LD], [LW, LH, .35, 0, LH / 2, 0], [.35, LH, LD, -LW / 2, LH / 2, LD / 2], [.35, LH, LD, LW / 2, LH / 2, LD / 2]]) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, .15), acrylic); m.position.set(x, y, z); m.renderOrder = 5; lid.add(m);
}
for (const x of [-14, 14]) ttm(new RoundedBoxGeometry(3, 1.6, 1.4, 3, .3), chrome, x, 7.8, -17.9);
// polished acrylic edges catch light and read slightly green, as cut acrylic does
{ const edgeMat = lidEdge = new THREE.MeshPhysicalMaterial({color: '#ffffff', roughness: .05, transmission: 1, thickness: 3, ior: 1.49, attenuationColor: '#b9dccf', attenuationDistance: 6, specularIntensity: 1, envMapIntensity: .6});
  const T = .36, X = LW / 2, edges = [];
  for (const y of [0, LH]) for (const z of [0, LD]) edges.push([LW, T, T, 0, y, z]);          // along x
  for (const x of [-X, X]) for (const z of [0, LD]) edges.push([T, LH, T, x, LH / 2, z]);     // vertical corners
  for (const x of [-X, X]) for (const y of [0, LH]) edges.push([T, T, LD, x, y, LD / 2]);     // along z
  for (const [w, h, d, x, y, z] of edges) { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, .12), edgeMat); m.position.set(x, y, z); m.renderOrder = 6; lid.add(m); }
  // hinge brackets bonded to the inside of the back wall, and soft bumpers under the front corners
  const hingeMat = new THREE.MeshStandardMaterial({color: '#151517', roughness: .45, metalness: .2});
  for (const x of [-14, 14]) { const hb = new THREE.Mesh(new RoundedBoxGeometry(3.4, 3.2, .5, 3, .18), hingeMat); hb.position.set(x, 2, .45); lid.add(hb);
    const sc = new THREE.Mesh(new THREE.CylinderGeometry(.22, .22, .2, 16), chrome); sc.rotation.x = Math.PI / 2; for (const sx of [-.9, .9]) { const c = sc.clone(); c.position.set(x + sx, 2.4, .78); lid.add(c); } }
  for (const x of [-X + 1.2, X - 1.2]) { const bp = new THREE.Mesh(new THREE.CylinderGeometry(.45, .45, .25, 16), rubber); bp.position.set(x, .12, LD - .6); lid.add(bp); }
}
const LID_OPEN = -1.32;
lid.rotation.x = 0;

/* ---------- records on the shelf ---------- */
let cnt = [0, 0];
R.forEach(r => { r.row = 0; r.col = r.i; r.side = 0; r.ms = 0; });
function sizeOf(r) { return r.z === 1 ? 31 : r.z > .7 ? 25.4 : 17.8; }
const sleeveMats = r => [
  new THREE.MeshPhysicalMaterial({map: lean(tex(frontCanvas(r))), roughness: .55, clearcoat: .25, clearcoatRoughness: .45}),
  new THREE.MeshStandardMaterial({map: lean(tex(backCanvas(r))), roughness: .7}),
  paperMat, paperMat,
  new THREE.MeshStandardMaterial({map: lean(tex(spineCanvas(r))), roughness: .6}),
  paperMat];
R.forEach(r => {
  r.size = sizeOf(r);
  r.th = r.z === 1 ? REC_T : r.z > .7 ? .7 : .45;
  const g = new THREE.Mesh(new RoundedBoxGeometry(r.th, r.size, r.size, 2, Math.min(.18, r.th * .12)), sleeveMats(r));
  g.castShadow = g.receiveShadow = true; r.mesh = g; g.userData.rec = r;
  r.home = new THREE.Vector3(-W_IN / 2 + PITCH / 2 + .4 + r.col * PITCH, ROWB[r.row] + r.size / 2, 0);
  r.home.z = r.z0 = LEDGE_FRONT - .5 - r.size / 2 + (rnd() - .5) * .35; r.lean = 0;  /* spines flush with the front edge */ r.dLean = (rnd() - .5) * .03; r.twist = 0;
  g.position.copy(r.home); g.rotation.z = r.lean; scene.add(g);
  if (FACE[r.id]) { r.face = FACE[r.id]; facePose(r); }
});
// a face-out sleeve: bottom edge on the ledge, top resting against the wall (or the one behind it)
function faceHome(r) { const f = r.face, h = r.size / 2; return {pos: new THREE.Vector3(f.x, ROWB[0] + h * Math.cos(f.tilt) + .05, -24 + 1.2 + f.z - h * Math.sin(f.tilt)), rx: f.tilt}; }
function facePose(r) { const p = faceHome(r); r.home = p.pos; r.mesh.position.copy(p.pos); r.mesh.rotation.set(p.rx, -Math.PI / 2, 0); r.mesh.scale.x = pulledScale(r); }
function refreshCover(r) {
  { const sm = r.mesh.material[4]; { const old = sm.map.image; sm.map.dispose(); if (old && old.width) old.width = old.height = 0; } sm.map = lean(tex(spineCanvas(r))); sm.needsUpdate = true; }
  const m = r.mesh.material[0]; { const old = m.map.image; m.map.dispose(); if (old && old.width) old.width = old.height = 0; } m.map = lean(tex(frontCanvas(r))); m.needsUpdate = true;
  { const b = r.mesh.material[1]; { const old = b.map.image; b.map.dispose(); if (old && old.width) old.width = old.height = 0; } b.map = lean(tex(backCanvas(r))); b.needsUpdate = true; }
}
// real covers bundled with the page (covers/<id>.jpg); a photo the user picked still wins
function loadCovers() {
  const one = r => cover(r).then(im => { if (im) { r.img = im; refreshCover(r); } }).catch(() => {});
  R.filter(r => !TRACKS[r.id]).forEach(r => { if (sp.signedIn()) sp.album(r).then(al => { if (al) { r.al = r.al || al; if (autoTracks(r)) refreshBack(r); } }).catch(() => {}); });   // added records: their song names, once Spotify answers
  const late = new Promise(res => setTimeout(res, 9000));   // a slow lookup for an added record never holds the room back for long
  return Promise.race([Promise.all(R.map(one)), late]);
}
// the room stays behind the loading card until every cover, texture and shader is ready, so nothing appears half drawn
async function reveal() {
  try { await Promise.race([window.__rrBakeReady, new Promise(res => setTimeout(res, 45000))]); } catch (e) {}   // the baked room is in before the room shows (the loading card waits, so live light never flashes first)
  try { await loadCovers(); } catch (e) {}
  try { R.forEach(r => r.mesh.material.forEach(m => m.map && renderer.initTexture(m.map))); } catch (e) {}
  try { await Promise.race([new Promise(res => { const chk = () => Object.values(PHOTOS).every(P => P.ok) ? res() : setTimeout(chk, 50); chk(); }), new Promise(res => setTimeout(res, 12000))]); } catch (e) {}   // the photo wood, wall and felt are in before the room shows
  try { for (const P of Object.values(PHOTOS)) for (const t of P.all) renderer.initTexture(t); } catch (e) {}
  try { await Promise.race([import('./polaroids.js').then(m => m.apply()), new Promise(res => setTimeout(res, 4000))]); } catch (e) {}   // his own Polaroid photos, from this device only
  try { R.filter(r => r.face).forEach(prepDisc); } catch (e) {}
  try { captureRoom(); } catch (e) {}
  const dv = discG.visible; try { if (!cur) { const f = R.find(r => r.face) || R[0]; setDisc(f); } discG.visible = true; } catch (e) {}
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch (e) {}
  discG.visible = dv; opening = false; resize();
  try { const ge = gtao.enabled; gtao.enabled = SHADOWS; renderer.shadowMap.needsUpdate = true; composer.render(); gtao.enabled = false; composer.render(); gtao.enabled = ge; } catch (e) {}   // contact shadows built now, not the first time the room goes still
  await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res))));
  const l = $('load'); if (l) l.remove();
  document.body.classList.add('ready');
}
// gravity: the records lean left as one stack, the first against the side wall and each resting face to face on the one before it
const LEAN = .1;                                    // records stand nearly upright between the bookends
// 12 inch first, then 10 inch, then the 45; alphabetical by artist, then title, within each size
const artistKey = a => a.replace(/^The /, '');
const SHELF = [...R].sort((a, b) => b.size - a.size || artistKey(a.a).localeCompare(artistKey(b.a)) || a.t.localeCompare(b.t));
function restack(ms = 0, moving = null) {
  const y0 = ROWB[0], wl = -W_IN / 2 + .05, GAP = .04, jobs = [];
  let prev = null;                                   // corners of the record before, in the x,y plane
  for (const r of SHELF) {
    if (r.out || r.face) continue;
    const a = LEAN + r.dLean, u = [Math.cos(a), Math.sin(a)], v = [-Math.sin(a), Math.cos(a)];
    // bottom-left corner on the shelf: against the wall for the first, else just clear of every corner of the one before
    let x;
    if (!prev) x = SHX - W_IN / 2 + BOOKEND_H * Math.tan(a);   // first record rests its face on the top edge of the left bookend
    else { const s0 = Math.max(...prev.map(p => p[0] * u[0] + p[1] * u[1])) + GAP; x = (s0 - y0 * u[1]) / u[0]; }
    const bl = [x, y0], c = (i, j) => [bl[0] + u[0] * r.th * i + v[0] * r.size * j, bl[1] + u[1] * r.th * i + v[1] * r.size * j];
    prev = [c(0, 0), c(1, 0), c(0, 1), c(1, 1)];
    const cc = c(.5, .5), nh = new THREE.Vector3(cc[0], cc[1], r.z0);
    r.home = nh; r.lean = a;
    if (r === moving) continue;
    if (ms) { const p0 = r.mesh.position.clone(), z0 = r.mesh.rotation.z; jobs.push(tw(ms, p => { r.mesh.position.lerpVectors(p0, nh, p); r.mesh.rotation.z = lerp(z0, r.lean, p); }, t => 1 - Math.pow(1 - t, 3))); }
    else { r.mesh.position.copy(nh); r.mesh.rotation.z = r.lean; r.mesh.rotation.y = 0; }
  }
  lastCorners = prev; return Promise.all(jobs);
}
let lastCorners = null;
restack();
const snugEnd = () => { rightEnd.position.x = (lastCorners ? Math.max(...lastCorners.map(p => p[0])) : SHX - W_IN / 2 + 1.4) + .75; };   // snug against the foot of the last record; on an empty shelf the two bookends stand together
snugEnd();
function setFavorites(ids) {
  if (!Array.isArray(ids) || ids.length !== 2 || ids[0] === ids[1] || !ids.every(id => R.some(r => r.id === id))) return false;
  if (busy || phase !== 'shelf') return false;
  lower(); FAVS = ids.slice(); try { localStorage.setItem('rr-favorites', JSON.stringify(FAVS)); } catch (e) {}
  for (const k of Object.keys(FACE)) delete FACE[k]; FAVS.forEach((id, i) => { FACE[id] = FACE_SLOTS[i]; });
  for (const r of R) { r.face = FACE[r.id] || null; r.mesh.rotation.set(0, 0, r.lean); r.mesh.scale.x = 1; }
  restack(); for (const r of R) if (r.face) facePose(r); snugEnd(); return true;
}
window.recordRoom = {setFavorites, keepAwake: () => keepAwake(playing), favorites: () => FAVS.slice(), records: () => R.map(r => ({id: r.id, title: r.t, artist: r.a}))};

/* ---------- the disc ---------- */
const discG = new THREE.Group(); scene.add(discG); discG.visible = false;
const discM = new THREE.Mesh(new THREE.CylinderGeometry(15.2, 15.2, .3, 128), []);
discM.castShadow = discM.receiveShadow = true; discG.add(discM);
const vinylSide = new THREE.MeshPhysicalMaterial({color: '#050506', roughness: .35, clearcoat: 1, clearcoatRoughness: .1});
const sheenMat = new THREE.MeshBasicMaterial({map: sheenTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .3, toneMapped: false});
const sheen = new THREE.Mesh(new THREE.CircleGeometry(15.15, 96), sheenMat); sheen.rotation.x = -Math.PI / 2; sheen.position.y = .17; discG.add(sheen);
const sheenB = sheen.clone(); sheenB.rotation.x = Math.PI / 2; sheenB.position.y = -.17; discG.add(sheenB);
let roomEnv = null;
const discPrep = new Map();
function discMats(r) { const mk = side => new THREE.MeshPhysicalMaterial({map: lean(tex(discCanvas(r, side))), roughness: .32, metalness: .05, clearcoat: .8, clearcoatRoughness: .2, envMap: roomEnv || null, envMapIntensity: .7}); const m = [mk(0), mk(1)]; try { m.forEach(x => renderer.initTexture(x.map)); } catch (e) {} return m; }
function dropMats(m) { for (const x of m) { const im = x.map.image; x.map.dispose(); x.dispose(); if (im && im.width) im.width = im.height = 0; } }
function prepDisc(r) { if (!r || discPrep.has(r.id) || discM.userData.id === r.id) return;
  if (!r.face) for (const [k, m] of [...discPrep]) { const o = R.find(x => x.id === k); if (!o || !o.face) { dropMats(m); discPrep.delete(k); } }   // one waiting record at a time, plus the favorites
  discPrep.set(r.id, discMats(r)); }
function setDisc(r) {
  const was = discM.userData.id, old = discM.material.slice ? discM.material.slice(1) : [];
  if (was !== r.id) { const o = R.find(x => x.id === was); if (o && o.face && old.length && !discPrep.has(was)) discPrep.set(was, old); else if (old.length) dropMats(old); }
  let m = was === r.id && old.length ? old : discPrep.get(r.id); discPrep.delete(r.id); if (!m) m = discMats(r);
  for (const x of m) if (roomEnv && x.envMap !== roomEnv) x.envMap = roomEnv;
  discM.userData.id = r.id; vinylSide.color.set(VINYL[r.id] || '#050506'); discM.material = [vinylSide, ...m];
  const k = r.z === 1 ? 1 : r.z > .7 ? .83 : .58; discM.scale.set(k, 1, k); sheen.scale.set(k, k, 1); sheenB.scale.set(k, k, 1);
}

/* ---------- camera ---------- */
const TH = Math.tan(THREE.MathUtils.degToRad(20));
function fitDist(w, h) { const a = camera.aspect; return Math.max(w / (2 * TH * a), h / (2 * TH)); }
const SHELF_FOCUS = new THREE.Vector3(0, ROWB[0] + 18, 9.5);   // front of the record spines
const VIEWS = {
  shelf: () => camera.aspect > 1 ? {lx: 0, ly: 42, lz: 10, d: fitDist(150, 135), e: 4} : {lx: 0, ly: 44, lz: 4, d: fitDist(108, 116), e: 5}   /* the layout 2 framing Leo picked */   /* eye height of someone standing in the room */,   // iPad landscape sees the whole room; a phone sees the whole ledge
  sleeve: () => ({lx: 0, ly: 74, lz: 78, d: fitDist(38, 42), e: 0}),
  sleeveOut: () => ({lx: 19, ly: 74, lz: 78, d: fitDist(76, 44), e: 0}),
  close: () => ({lx: -2, ly: 24, lz: TZ + 1, d: fitDist(51, 44), e: 47}),
  room: () => VIEWS.shelf(),
  easel: () => ({lx: EASEL.x, ly: EASEL.y + 16, lz: EASEL.z, d: fitDist(40, 40), e: 4}),   // step back and see the room while it plays
  shelfZ: () => ({lx: SHX, ly: ROWB[0] + 17, lz: LEDGE_FRONT, d: fitDist(W_IN + 12, 42), e: 3})
};
let viewName = 'shelf', cs = VIEWS.shelf(), yaw = 0, pitch = 0, tYaw = 0, tPitch = 0, zf = 1, tZf = 1;
const standaloneApp = () => { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches; } catch (e) { return false; } };
function fullBleed() {
  const el = renderer.domElement; el.style.height = '';
  if (!standaloneApp()) return;
  const vv = window.visualViewport, H = Math.max(innerHeight, outerHeight || 0, vv ? vv.height + vv.offsetTop : 0, document.documentElement.clientHeight);
  if (H > el.getBoundingClientRect().height + 1 && H <= Math.max(screen.height, screen.width) + 40) el.style.setProperty('height', H + 'px', 'important');
}
function resize() {
  try { fullBleed(); } catch (e) {}
  const rc = renderer.domElement.getBoundingClientRect(), w = Math.round(rc.width) || innerWidth, h = Math.round(rc.height) || innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h); composer.setPixelRatio(opening ? .1 : renderer.getPixelRatio()); film.uniforms.px.value.set(1 / (w * renderer.getPixelRatio()), 1 / (h * renderer.getPixelRatio())); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (!camTween) cs = VIEWS[viewName]();
}
addEventListener('resize', resize); if (window.visualViewport) visualViewport.addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 300)); addEventListener('pageshow', () => setTimeout(resize, 100)); for (const t of [300, 1200, 3000]) setTimeout(resize, t);
function applyCam() {
  const e = THREE.MathUtils.degToRad(cs.e) + pitch, ya = yaw;
  const look = new THREE.Vector3(cs.lx, cs.ly, cs.lz);
  const dd = cs.d * zf;
  camera.position.set(look.x + dd * Math.cos(e) * Math.sin(ya), look.y + dd * Math.sin(e), look.z + dd * Math.cos(e) * Math.cos(ya));
  camera.lookAt(look);
}

/* ---------- tweens ---------- */
const io = t => t * t * t * (t * (6 * t - 15) + 10);   // smootherstep: starts and stops with no jolt in speed or acceleration
const out = t => 1 - Math.pow(1 - t, 3);
const inn = t => t * t * t;
const tweens = []; let camTween = false, viewTok = 0;
function tw(ms, fn, ease = io) { return new Promise(res => tweens.push({t0: performance.now(), ms: Math.max(1, ms * M), fn, ease, res})); }
const lerp = THREE.MathUtils.lerp;
const wait = ms => new Promise(res => setTimeout(res, ms * M));
async function setView(name, ms) {
  const from = {...cs}, y0 = yaw, p0 = pitch, z0 = zf, tok = ++viewTok; viewName = name; camTween = true;
  await tw(ms, p => { if (tok !== viewTok) return; const to = VIEWS[name](); for (const k in to) cs[k] = lerp(from[k], to[k], p); yaw = lerp(y0, 0, p); pitch = lerp(p0, 0, p); zf = lerp(z0, 1, p); tYaw = tPitch = 0; tZf = 1; });
  if (tok !== viewTok) return; camTween = false; cs = VIEWS[name]();
}

/* ---------- music: Spotify when signed in, otherwise a silent clock so the arm still travels ---------- */
let playing = false, note = '', seq = 0, lastPoll = 0, lastCmd = 0, external = false, sentMs = -1e9, sentAt = 0, pickedAt = -1e9;
const FAKE = {split: 120000, total: 240000};       // two minutes a side when there is no album to go by
// sides follow the printed tracklist (the real LP split where known): side B starts after side A's songs
function lpSides(r) { const t = TRACKS[r.id], al = r.al; if (!t || !al || al.lp || !al.tracks || al.tracks.length <= t.A.length || !t.B.length) return; al.lp = true; al.split = al.tracks.slice(0, t.A.length).reduce((n, x) => n + x.ms, 0); }
const alOf = r => (r.al && r.al.tracks && r.al.tracks.length) ? (lpSides(r), r.al) : FAKE;
const sideStart = r => r.side ? alOf(r).split : 0;
const sideEnd = r => r.side ? alOf(r).total : alOf(r).split;
const sideFrac = r => THREE.MathUtils.clamp((r.ms - sideStart(r)) / Math.max(1, sideEnd(r) - sideStart(r)), 0, 1);
function prefetch(r) { if (!sp.signedIn()) return; sp.prepare(); if (!r.al) sp.album(r).then(al => { r.al = al; }).catch(() => {}); }
async function startMusic(r) {
  const my = ++seq; note = '';
  if (!sp.signedIn()) { note = 'Spotify is not connected here. Tap the button on the left of the record player, then Connect.'; ui(); return; }
  if (external) { external = false; return; }       // Spotify itself started playing; the turntable is only following
  try {
    if (!r.al) r.al = await sp.album(r);
    if (my !== seq || !playing) return;
    if (!r.al) { note = 'This record is not on Spotify.'; ui(); return; }
    if (r.ms < sideStart(r) || r.ms >= sideEnd(r)) r.ms = sideStart(r);
    sentMs = r.ms; sentAt = performance.now(); lastCmd = Infinity; await sp.play(r.al, r.ms).finally(() => { lastCmd = performance.now(); }); spFailed = false;   // the grace period runs from when Spotify took the command
  } catch (e) {
    note = e.code === 'nodevice' ? 'Spotify is asleep on this device. Open the Spotify app for a moment, come back, and set the needle down again.'
      : e.status === 403 ? 'Spotify playback needs a Premium account.' : e.status === 401 ? 'Spotify signed out. Connect it again in settings.'
      : e.status === 404 ? 'Spotify could not find this device. Open the Spotify app for a moment, then set the needle down again.'
      : 'Spotify did not start (' + (e.status || 'no connection') + '). Set the needle down to try again.';
    sp.noteError(note); spFailed = true;
    ui();
  }
}
let spFailed = false; let nearEndAt = -1e9;   // when the needle last played the final seconds of a side
async function stopMusic(r) {
  const my = ++seq; playing = false;
  if (external) { external = false; return; }       // already paused in Spotify
  if (!sp.signedIn() || !r || !r.al) return;
  lastCmd = performance.now(); const ms0 = r.ms;
  const at = await sp.position(r.al);
  if (my !== seq) return;                           // the needle went down again meanwhile; that newer command wins
  if (at !== null && r.ms === ms0 && performance.now() - pickedAt > 6000) r.ms = at;       // remember exactly where the needle was (unless a song was picked meanwhile)
  lastCmd = Infinity; await sp.pause(); lastCmd = performance.now();
}
// follow Spotify: its position moves the arm, and a pause, play or skip made in Spotify
// (the app, the lock screen, Control Center) is mirrored on the turntable
async function poll(r) {
  if (!r.al || !sp.signedIn() || spFailed) return;
  const asked = performance.now();
  const s = await sp.state(r.al);
  if (lastCmd > asked - 500) return;                // this answer may predate our latest command
  if (!s || s.ms === null || cur !== r || busy || phase !== 'ready' || sp.settling()) return;
  if (performance.now() - lastCmd < 4000) return;   // our own command may not have landed yet
  const nearEnd = playing && !cueUp && performance.now() - nearEndAt < 15000 && performance.now() - pickedAt > 15000;
  if (playing && !cueUp && (s.paused && Math.max(r.ms, s.ms) >= sideEnd(r) - 4000 || nearEnd && (s.paused || s.ms < r.ms - 8000))) { r.ms = sideEnd(r); flipSide(); return; }
  if (cueUp) { if (!s.paused && s.ms !== null) { r.ms = s.ms; external = true; cueTap(); } return; }   // play pressed in Spotify: the needle comes down
  r.ms = s.ms; ui();
  if (r.ms < sideStart(r) || r.ms >= sideEnd(r)) { flipSide(true); return; }   // skipped onto the other side
  if (playing && s.paused) { external = true; cueTap(); }                       // paused in Spotify: the needle lifts, the platter keeps turning
  else if (!playing && !s.paused) { external = true; motorOn = true; sync(); }
}

function songNow(r) {
  if (!r || !r.al || !r.al.tracks) return '';
  let acc = 0; for (const t of r.al.tracks) { if (r.ms < acc + t.ms) return t.name || ''; acc += t.ms; }
  return '';
}
// keep the screen awake while a record plays, so a phone or iPad on a stand stays on
let wake = null, wakeWanted = false;
async function keepAwake(on) {
  wakeWanted = on && awakeOn();
  try {
    if (wakeWanted && !wake && navigator.wakeLock && document.visibilityState === 'visible') {
      const w = await navigator.wakeLock.request('screen');
      if (!wakeWanted || wake) { await w.release(); return; }   // the needle was lifted, or the switch turned off, before the answer came
      wake = w; w.addEventListener('release', () => { if (wake === w) wake = null; });
    }
    if (!wakeWanted && wake) { const w = wake; wake = null; await w.release(); }
  } catch (e) { wake = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && playing) keepAwake(true); });

/* ---------- state machine ---------- */
let cur = null, phase = 'shelf', busy = false, spinV = 0, motorOn = false, cueUp = false, rpm = 33.33, ang = 0;
const sleeveV = new THREE.Vector3(0, 74, 78);
const DISC_REST_Y = 15 + 7 + 1.6 + .3 + .15 + .05;                          // world y of a disc on the mat
const platterW = new THREE.Vector3(PC.x, 0, TZ + PC.z);                       // world x,z of the platter centre
const armD = Math.hypot(PC.x - PIV.x, PC.z - PIV.z), armTh0 = Math.atan2(PC.z - PIV.z, -(PC.x - PIV.x));
const thetaFor = rr => armTh0 + Math.acos(THREE.MathUtils.clamp((L * L + armD * armD - rr * rr) / (2 * L * armD), -1, 1));
const ARM_DOWN = 1.12, UP_REST = 1.08, UP_LIFT = ARM_DOWN + 1, UP_CUE = ARM_DOWN + .6;   // ARM_DOWN puts the stylus tip right on the vinyl, not in it
function armPlay(r) {
  const R0 = 15.2 * (r.z === 1 ? 1 : r.z > .7 ? .83 : .58), outer = R0 * .93, inner = Math.max(5.6, R0 * .44);
  return thetaFor(lerp(outer, inner, sideFrac(r)));
}
let armTheta = ARM_REST, armUp = UP_REST;
const applyArm = () => { armPivot.rotation.y = armTheta; armLift.position.y = armUp; };
const OUT_X = 38;                                  // disc leaves by the left edge, fully clear of a 31.5 cm sleeve, so it never crosses the sleeve on its way to the easel
const sp33 = () => Math.round(rpm) === 45 ? '45' : '33';
const sideName = r => r.side ? 'side B' : 'side A';
const flatRx = r => r.side ? Math.PI : 0;           // disc lying flat with the current side up

function ui() {
  const h = {shelf: zoomHalf === null ? 'Tap a side of the shelf to look closer.' : lifted ? 'Tap it again to pull it out.' : 'Tap a spine to lift it. Tap outside the shelf to step back.', sleeve: 'Tap the sleeve to take the disc out, or tap outside it to put it back.', loaded: 'Tap the tone arm to play, or tap the record to put it away.',
    ready: note ? note : playing ? `Now spinning ${cur && cur.t}, ${sideName(cur)}.` : cueUp ? 'Needle lifted with the cue lever. Tap the lever to lower it.' : 'Stopped. Press START, or lift the arm to put the record away.',
    flip: 'Side finished. Turning the record over.'};
  $('hint').textContent = note || (playing && phase === 'ready' ? songNow(cur) : '');
  $('hint').classList.toggle('note', !!note);   // no instructions; only the song playing or a Spotify problem
  $('sp').hidden = !(sp.hasClientId() && !sp.signedIn());

}
// keep sound and spin in step with motor, needle and cue
function sync() {
  const want = early || (phase === 'ready' && motorOn && !cueUp && armUp < ARM_DOWN + .2);
  if (want && !playing) { playing = true; startMusic(cur); }
  keepAwake(want);
  if (!want && playing) stopMusic(cur);
  if (!want) note = '';
  knobTo();
  ui();
}
// the rear face-out record rising between the wall and the one in front of it: it comes upright as it goes, always through the
// spot where its top edge rested, so it touches neither (0 is resting, 1 is clear above)
function riseBehind(r, rest, rx, d) {
  const h = r.size / 2, ky = rest.y + h * Math.cos(rx), kz = rest.z + h * Math.sin(rx);
  return p => { const a = rx * (1 - p), y = rest.y + d * p; r.mesh.position.set(rest.x, y, kz - (ky - y) * Math.tan(a)); r.mesh.rotation.x = a; };
}
async function slideOut(r) {
  if (r.face) {                                // already facing out: lift it off the ledge and bring it forward
    const p0 = r.mesh.position.clone(), rx0 = r.mesh.rotation.x; r.out = true;
    const front = R.find(o => o !== r && o.face && !o.out && o.face.z > r.face.z && Math.abs(o.face.x - r.face.x) < (r.size + o.size) / 2);
    const v = setView('sleeve', front ? 2300 : 1500);
    if (front) { const up = riseBehind(r, p0, rx0, front.size + 1); await tw(800, up); p0.copy(r.mesh.position); }
    await Promise.all([tw(1500, p => { r.mesh.position.set(lerp(p0.x, sleeveV.x, p), lerp(p0.y, sleeveV.y, p) + (front ? 0 : Math.sin(p * Math.PI) * 4), lerp(p0.z, sleeveV.z, p)); r.mesh.rotation.x = lerp(front ? 0 : rx0, 0, p); }), v]);
    return;
  }
  const z0 = r.mesh.position.z;
  await tw(650, p => { r.mesh.position.z = z0 + 34 * p; }, io);
  r.out = true; restack(520);                 // the records to its right settle into the gap
  const p0 = r.mesh.position.clone(), ps = pulledScale(r), l0 = r.mesh.rotation.z;
  await Promise.all([tw(1150, p => {
    r.mesh.position.set(lerp(p0.x, sleeveV.x, p), lerp(p0.y, sleeveV.y, p), lerp(p0.z, sleeveV.z, p));
    r.mesh.rotation.z = l0 * (1 - p); r.mesh.rotation.y = -Math.PI / 2 * p; r.mesh.scale.x = lerp(1, ps, p);
  }), setView('sleeve', 1150)]);
}
async function slideIn(r) {
  if (r.face) {
    const p0 = r.mesh.position.clone(), rx0 = r.mesh.rotation.x, ry0 = r.mesh.rotation.y, h = faceHome(r); r.out = false;
    const front = R.find(o => o !== r && o.face && !o.out && o.face.z > r.face.z && Math.abs(o.face.x - r.face.x) < (r.size + o.size) / 2);
    if (front) {                                   // come in upright above the one in front, then down behind it the way it came up
      const up = riseBehind(r, h.pos.clone(), h.rx, front.size + 1); up(1); const a = r.mesh.position.clone(); r.mesh.position.copy(p0); r.mesh.rotation.x = rx0;
      await tw(1500, p => { r.mesh.position.lerpVectors(p0, a, p); r.mesh.rotation.y = lerp(ry0, -Math.PI / 2, p); r.mesh.rotation.x = lerp(rx0, 0, p); });
      await tw(800, p => up(1 - p));
      return;
    }
    await tw(1600, p => { r.mesh.position.set(lerp(p0.x, h.pos.x, p), lerp(p0.y, h.pos.y, p) + Math.sin(p * Math.PI) * 4, lerp(p0.z, h.pos.z, p)); r.mesh.rotation.x = lerp(rx0, h.rx, p); r.mesh.rotation.y = lerp(ry0, -Math.PI / 2, p); });
    return;
  }
  r.out = false; restack(700, r);             // its neighbours make room before it goes back in
  const p0 = r.mesh.position.clone(), s0 = r.mesh.scale.x, ry = r.mesh.rotation.y, h = r.home;
  const l0 = r.mesh.rotation.z;
  await tw(1100, p => { r.mesh.position.set(lerp(p0.x, h.x, p), lerp(p0.y, h.y, p), lerp(p0.z, h.z + 34, p)); r.mesh.rotation.z = lerp(l0, r.lean, p); r.mesh.rotation.y = lerp(ry, 0, p); r.mesh.scale.x = lerp(s0, 1, p); });
  await tw(650, p => { r.mesh.position.set(h.x, h.y, lerp(h.z + 34, h.z, p)); r.mesh.rotation.z = r.lean; });
}
const discPose = (pos, rx) => { discG.position.copy(pos); discG.rotation.x = rx; };
const bez = (a, b, c, t) => new THREE.Vector3().copy(a).multiplyScalar((1 - t) * (1 - t)).addScaledVector(b, 2 * (1 - t) * t).addScaledVector(c, t * t);
const aboveP = () => new THREE.Vector3(platterW.x, 40, platterW.z);   // low enough to stay in the close shot
const UPRIGHT = Math.PI / 2;                        // disc spin angle at which the label reads upright to the viewer
const outV = () => new THREE.Vector3(OUT_X, sleeveV.y, sleeveV.z);
const midV = () => new THREE.Vector3(22, 58, 58);
const holdV = () => new THREE.Vector3(OUT_X + 4, sleeveV.y + 18, sleeveV.z - 46);   // up and well back, above the easel and behind the sleeve's whole path
const mid2V = () => new THREE.Vector3(4, 98, cur && cur.side ? 56 : 48);   // arcs up and over the easel, never through the sleeve on it; side B turns the other way, so it swings a little wider of the open lid
const TWO = Math.PI * 2;
// the record sits on the platter, so both share one angle
let discOff = UPRIGHT;                              // fixed offset between platter angle and the disc on it
const sgn = () => (cur && cur.side ? -1 : 1);
let onMat = false;                                   // during a flip: the disc is on the mat and turns with it
function seat() { discM.rotation.y = discOff + sgn() * ang; }

async function pull(r) {
  if (busy) return; busy = true;
  if (cur) await putBack(true);
  cur = r; setDisc(r); prefetch(r); rpm = r.z === 1 ? 33.33 : 45; showSpeed(); ui(); await slideOut(r);   // 12 inch at 33, 10 inch and 7 inch at 45
  discG.visible = true; discM.rotation.y = UPRIGHT; discPose(sleeveV.clone(), Math.PI / 2);
  phase = 'sleeve'; busy = false; ui();
}
async function takeOut() {
  if (busy || phase !== 'sleeve') return; busy = true; ui(); const r = cur;
  // slide the disc straight out of the open edge, in the sleeve's own plane, until it is fully clear
  openLid(true);                                    // up before the sleeve reaches the easel, so it never swings through it
  await Promise.all([tw(1000, p => { discG.position.x = OUT_X * p; }), setView('sleeveOut', 1000)]);
  // the disc steps up and back out of the way while the sleeve goes to the easel; the camera holds still
  const a = discG.position.clone(), h = holdV(), c = aboveP(), rx1 = flatRx(r);
  await Promise.all([tw(1000, p => discPose(a.clone().lerp(h, p), Math.PI / 2)), wait(300).then(() => toEasel(r, 1500))]);
  // only then does the camera move down to the deck, with the disc travelling ahead of it
  await Promise.all([
    setView('close', 1900),
    tw(1900, p => { discPose(bez(h, mid2V(), c, p), lerp(Math.PI / 2, rx1, p)); })
  ]);
  await tw(1050, p => { discPose(new THREE.Vector3(c.x, lerp(c.y, DISC_REST_Y, p), c.z), rx1); }, t => io(t));
  discOff = UPRIGHT - sgn() * ang; seat();          // lands with the label upright, platter angle untouched
  discG.position.y = DISC_REST_Y; phase = 'loaded'; busy = false; ui();
}
// a real tonearm: the cue lever raises it, it swings across slowly, then the damped cue lowers it
async function moveArm(t1, up1) {
  const t0 = armTheta, u0 = armUp;
  cueLever(true);
  await tw(650, p => { armUp = lerp(u0, UP_LIFT, p); applyArm(); }, out);
  await tw(1500, p => { armTheta = lerp(t0, t1, p); armUp = UP_LIFT + Math.sin(p * Math.PI) * .12; applyArm(); }, io);
  cueLever(false);
  // Spotify takes a moment to answer, so the music is asked for as the needle starts down and is heard as it touches the record
  if (up1 === ARM_DOWN && motorOn && cur && !playing && !early) { early = true; sync(); }
  await tw(up1 === ARM_DOWN ? 1700 : 900, p => { armUp = lerp(UP_LIFT, up1, p); applyArm(); }, t => 1 - Math.pow(1 - t, 2.2));
  if (early) { early = false; if (phase !== 'ready' && phase !== 'loaded' && phase !== 'flip') sync(); }   // after a flip the caller settles it; stopping here made the side start twice
}
let early = false;
function cueLever(up) { const a0 = leverP.rotation.x, a1 = up ? .15 : .95; tw(300, p => { leverP.rotation.x = lerp(a0, a1, p); }); }
async function armTap() {
  if (busy) return;
  if (phase === 'loaded') {
    busy = true; ui(); cueUp = false;
    if (!motorOn) { motorOn = true; sync(); }
    await moveArm(armPlay(cur), ARM_DOWN);
    phase = 'ready'; busy = false; sync();
  } else if (phase === 'ready') {
    busy = true; cueUp = true; sync(); cueUp = false;
    await moveArm(ARM_REST, UP_REST); motorOn = false; phase = 'loaded';
    busy = false; sync();
  }
}
// the sleeve on the easel turns round to show its tracklist; tap a song to move the needle there
// turning the sleeve on the easel: lift it off the hooks and a little forward, clear of the rods, the speaker and the deck,
// turn it in the air, then set it back down on the hooks
const TURN_UP = 7.5, TURN_FWD = 3;
function turnPlace(r) { const e = easelPose(r), L = r.turnL || 0, f = new THREE.Vector3(0, 0, 1).applyAxisAngle(Y_AX, EASEL_YAW);
  r.mesh.position.copy(e.pos).addScaledVector(f, TURN_FWD * L); r.mesh.position.y += TURN_UP * L; r.mesh.quaternion.copy(easelQ(r.turnT || 0)); }
function turnSleeve(r, back) { if (!r || !r.onEasel || !!r.backOut === back) return; r.backOut = back;
  const t0 = r.turnT || 0, t1 = back ? 1 : 0, l0 = r.turnL || 0, tok = r.turnTok = (r.turnTok || 0) + 1, span = Math.abs(t1 - t0);
  return tw(400 + 1000 * span, p => { if (tok !== r.turnTok) return;
    const up = Math.min(1, p / .22), down = Math.min(1, (1 - p) / .22), sm = x => x * x * (3 - 2 * x);
    r.turnL = p < .5 ? lerp(l0, 1, sm(up)) : sm(Math.max(0, down));   // up first, down last
    const q = Math.min(1, Math.max(0, (p - .2) / .6)); r.turnT = lerp(t0, t1, sm(q)); turnPlace(r); }, t => t); }
function backRowAt(r, uv) { if (!uv || !r.backRows) return null; const u = uv.x, v = 1 - uv.y; return r.backRows.find(q => u >= q.x0 && u <= q.x1 && v >= q.y0 && v <= q.y1) || null; }
async function playTrack(r, row) {
  if (busy) return; const tr = TRACKS[r.id]; if (!tr) return;
  const sideList = s => (s ? tr.B : tr.A) || [], sum = (l, n) => l.slice(0, n).reduce((a, t) => a + t[1], 0);
  const other = row.side !== r.side, A = alOf(r), s0 = row.side ? A.split : 0, s1 = row.side ? A.total : A.split;
  const list = sideList(row.side), before = sum(list, row.k), total = sum(list, list.length) || 1;
  const idx = (row.side ? tr.A.length : 0) + row.k, al = r.al && r.al.tracks && r.al.tracks.length > idx ? r.al : null;
  r.ms = al ? al.tracks.slice(0, idx).reduce((a, t) => a + t.ms, 0) : s0 + before / total * (s1 - s0); pickedAt = performance.now();   // the start of that song in Spotify's album time
  if (other) { await flipSide(true); return; }     // turned over, the needle goes straight down on that song
  busy = true; cueUp = true; sync(); cueUp = false; motorOn = true; phase = 'ready'; cueUp = true; sync(); cueUp = false;
  await moveArm(armPlay(r), ARM_DOWN); busy = false; sync(); seekMusic(r);
}
// pick the arm up by hand and set the needle down anywhere on the record to jump to that point in the side
let armDrag = null;
function seekMusic(r) { if (!playing || !sp.signedIn() || !r || !r.al || Math.abs(sentMs + performance.now() - sentAt - r.ms) < 1500) return; seq++; sentMs = r.ms; sentAt = performance.now(); lastCmd = Infinity; sp.play(r.al, r.ms).catch(() => {}).finally(() => { lastCmd = performance.now(); }); }   // the needle was set down somewhere new: Spotify jumps there   // the app version replaces this with a Spotify seek to r.ms
const stylusR = th => Math.hypot(PIV.x - L * Math.cos(th) - PC.x, PIV.z + L * Math.sin(th) - PC.z);
function armDragMove(e) {
  if (!armDrag) {
    armDrag = {}; busy = true; cueUp = true; sync(); cueUp = false; playing = false;
    const u0 = armUp; tw(220, p => { armUp = lerp(u0, UP_CUE, p); applyArm(); }, out);
  }
  const rc = cvs.getBoundingClientRect(); ptr.set((e.clientX - rc.left) / rc.width * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1); ray.setFromCamera(ptr, camera);
  const pt = new THREE.Vector3(); if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TT.position.y + PIV.y + 3.4)), pt)) return;
  pt.sub(TT.position);
  const R0 = 15.2 * (cur.z === 1 ? 1 : cur.z > .7 ? .83 : .58), inner = Math.max(5.6, R0 * .44);
  armTheta = THREE.MathUtils.clamp(Math.atan2(pt.z - PIV.z, -(pt.x - PIV.x)), thetaFor(inner), ARM_REST); applyArm();
}
async function armDrop() {
  const r = cur; armDrag = null;
  const R0 = 15.2 * (r.z === 1 ? 1 : r.z > .7 ? .83 : .58), outer = R0 * .93, inner = Math.max(5.6, R0 * .44), rr = stylusR(armTheta);
  if (rr <= R0 * .985) {
    const f = THREE.MathUtils.clamp((outer - rr) / (outer - inner), 0, 1);
    r.ms = Math.round(sideStart(r) + f * Math.max(0, sideEnd(r) - sideStart(r) - 1000)); pickedAt = performance.now();   // where the needle lands on this side, in album time
    if (!motorOn) { motorOn = true; } phase = 'ready'; cueUp = true; sync(); cueUp = false;
    const t0 = armTheta, t1 = armPlay(r), u0 = armUp;
    await tw(1300, p => { armTheta = lerp(t0, t1, Math.min(1, p * 3)); armUp = lerp(u0, ARM_DOWN, p); applyArm(); }, t => 1 - Math.pow(1 - t, 2.2));
    busy = false; sync(); seekMusic(r);
  } else {
    await moveArm(ARM_REST, UP_REST); motorOn = false; phase = 'loaded'; busy = false; sync();
  }
}
async function cueTap() {
  if (busy || phase !== 'ready') return;
  busy = true; cueUp = !cueUp; cueLever(cueUp); if (cueUp) sync();
  const u0 = armUp, u1 = cueUp ? UP_CUE : ARM_DOWN;
  await tw(cueUp ? 600 : 1700, p => { armUp = lerp(u0, u1, p); applyArm(); }, cueUp ? out : t => 1 - Math.pow(1 - t, 2.2));
  busy = false; sync();
}
// a key that travels down and springs back
const backOut = t => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
function press(m, y0, depth, hold = 0) { return tw(70, p => { m.position.y = y0 - depth * p; }, t => t).then(() => tw(220, p => { m.position.y = y0 - depth + (depth - hold) * p; }, backOut)); }
function startTap() {
  if (phase !== 'loaded' && phase !== 'ready') return;
  motorOn = !motorOn; sync();
}
let turnMark = null;                                 // turns the baked copy of the speed knob's pointer, once the bake is in
const knobAngle = () => Math.round(rpm) === 45 ? .8 : -.8, setKnob = a => { speedKnob.rotation.y = a; if (turnMark) turnMark(a); };
setKnob(knobAngle());                                // placed, not turned, at start: the bake check compares the knob with where it was baked
function knobTo() { const a0 = speedKnob.rotation.y, a1 = knobAngle(); if (a0 !== a1) tw(260, p => { setKnob(lerp(a0, a1, p)); }, out); }
function showSpeed() { knobTo(); for (const k of ['33', '45']) { const on = sp33() === k, o = spd[k]; o.lamp.material.emissiveIntensity = on ? 2.4 : 0; const y = on ? 7.08 : 7.2; tw(160, p => { o.key.position.y = lerp(o.key.position.y, y, p); }); } }
function speedTap(k) {
  if (phase !== 'loaded' && phase !== 'ready') return;
  if (sp33() === k) { press(spd[k].key, 7.08, .1); return; }
  rpm = k === '45' ? 45 : 33.33; showSpeed();
  ui();
}
function openLid(open) { const a0 = lid.rotation.x, a1 = open ? LID_OPEN : 0; return tw(open ? 1300 : 1500, p => { lid.rotation.x = lerp(a0, a1, p); }, io); }
async function playToggle() {
  if (busy || phase !== 'ready') return;
  motorOn = !motorOn; sync();
}
// bring the platter to rest with the label upright
async function settle() {
  motorOn = false; sync();
  // coast down naturally from its current speed; no realignment
  const a0 = ang, coast = spinV * .3; spinV = 0;   // the ease below starts at three times its average speed, so this keeps the speed it had
  await tw(900, p => { ang = a0 - coast * p; seat(); }, out);
}
async function flipSide(keep) {
  if (busy) return;
  // a single with one song on Spotify has nothing on side B: the needle goes back to the start of the song, instead of the record turning over twice
  if (!keep && !cur.side && alOf(cur).split >= alOf(cur).total && autoTracks(cur)) return playTrack(cur, {side: 0, k: 0});
  busy = true; const r = cur; phase = 'flip'; onMat = true; cueUp = true; sync(); cueUp = false;
  await moveArm(ARM_REST, UP_REST);
  await settle(); onMat = false;
  const c = discG.position.clone(), rx0 = flatRx(r), up = c.clone().setY(c.y + 16);
  await tw(700, p => discPose(new THREE.Vector3(c.x, lerp(c.y, up.y, p), c.z), rx0));
  await tw(1100, p => discPose(new THREE.Vector3(c.x, up.y + Math.sin(p * Math.PI) * 4, c.z + Math.sin(p * Math.PI) * 6), rx0 + Math.PI * p), io);
  const rotNow = discM.rotation.y; r.side ^= 1; if (!keep || r.ms < sideStart(r) || r.ms >= sideEnd(r)) r.ms = sideStart(r);   // a skip keeps its place on the new side
  discOff = rotNow - sgn() * ang;                   // the label comes down at the angle it was turned over at
  await tw(950, p => discPose(new THREE.Vector3(c.x, lerp(up.y, c.y, p), c.z), flatRx(r)), t => io(t));
  seat(); onMat = true;
  motorOn = true; sync();
  await moveArm(armPlay(r), ARM_DOWN);
  phase = 'ready'; onMat = false; busy = false; sync();
}
async function putBack(silent) {
  if (busy && !silent) return; busy = true; const r = cur;
  if (phase === 'ready' || phase === 'loaded') {
    const wasReady = phase === 'ready'; cueUp = true; sync(); cueUp = false;
    if (wasReady || armTheta !== ARM_REST) await moveArm(ARM_REST, UP_REST);
    phase = 'loaded'; await settle();
    const c = discG.position.clone(), top = aboveP(), rx0 = flatRx(r);
    await tw(800, p => discPose(new THREE.Vector3(c.x, lerp(c.y, top.y, p), c.z), rx0));
    // the camera rises with the disc to a spot clear of everything, then the sleeve comes over, then the disc goes in by the right edge
    await Promise.all([setView('sleeveOut', 1900), tw(1900, p => discPose(bez(top, mid2V(), holdV(), p), lerp(rx0, Math.PI / 2, p)))]);
    if (r.turnT > 0) r.backOut = true;               // still on its way round: finish that too
    if (r.backOut) await turnSleeve(r, false);       // the front comes round first, while the lid is still up
    wait(600).then(() => openLid(false)); await fromEasel(r, 1500);   // the lid closes once the sleeve has left the easel, so it never swings through it
    { const h = discG.position.clone(); await tw(700, p => discPose(h.clone().lerp(outV(), p), Math.PI / 2)); }
    await Promise.all([tw(1000, p => { discG.position.x = OUT_X * (1 - p); }), setView('sleeve', 1000)]);
    discG.visible = false;
  } else if (phase === 'sleeve') { discG.visible = false; }
  await Promise.all([slideIn(r), setView(r.face ? 'shelf' : 'shelfZ', 1750)]); if (!r.face) zoomHalf = 0;   // back where you picked it, ready for the next one
  armTheta = ARM_REST; armUp = UP_REST; applyArm();
  r.side = 0; r.ms = 0;                              // back in its sleeve, it starts from the top next time
  cur = null; phase = 'shelf'; busy = false; ui();
}

/* ---------- input: tap to select, drag to look around, pinch or scroll to zoom ---------- */
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
let down = null; const pts = new Map(); let pinch0 = 0, zf0 = 1;
const cvs = $('gl');
let lastHit = null;
function pick(e) {
  const rc = cvs.getBoundingClientRect(); ptr.set((e.clientX - rc.left) / rc.width * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1); ray.setFromCamera(ptr, camera);
  const targets = [...setHits, ...(phase === 'shelf' ? R.map(r => r.mesh) : phase === 'sleeve' ? [cur.mesh] : [armHit, ...hits, discM, ...(cur && cur.onEasel ? [cur.mesh] : [])])];
  const hit = ray.intersectObjects(targets, false)[0]; lastHit = hit; return hit && hit.object;
}
// the finger holding the arm is gone: it lifted, or iPadOS took the touch away (Control Center, a notification, the app switcher).
// Either way the needle goes down where it is; without this the room stayed busy for good and answered nothing until it was reopened
const letGo = () => { down = null; if (armDrag) armDrop(); };
cvs.addEventListener('pointerdown', e => {
  if (e.isPrimary) { pts.clear(); if (armDrag) letGo(); }   // a first finger: any other touch still listed never got its end, and would make every tap look like a pinch
  pts.set(e.pointerId, {x: e.clientX, y: e.clientY}); cvs.setPointerCapture(e.pointerId);
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zf0 = tZf; if (down) down.moved = true; return; }
  down = {id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), yaw: tYaw, pitch: tPitch, moved: false};
  if ((phase === 'ready' || phase === 'loaded') && !busy && viewName === 'close' && pick(e) === armHit) down.arm = true;   // may become a drag of the tone arm
  nameAt(e);
  if (viewName === 'easel' && e.pointerType !== 'mouse') { const row = rowUnder(e); if (row) showSong(row); }
});
cvs.addEventListener('pointermove', e => {
  if (pts.has(e.pointerId)) pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (pts.size === 2) return;
  if (!down) { if (viewName === 'easel' && cur) { const row = rowUnder(e); cvs.style.cursor = row ? 'pointer' : 'default'; if (row !== songShown) showSong(row); return; } cvs.style.cursor = pick(e) ? 'pointer' : 'default'; nameAt(e); return; }
  const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 6) down.moved = true;
  if (down.moved && down.arm) { if (busy && !armDrag) down.arm = false; else armDragMove(e); return; }   // the side ended just as the arm was touched: the turning record wins
  if (down.moved && phase === 'shelf' && zoomHalf !== null && !busy) { const o = pick(e), rr = o && o.userData.rec; if (rr && !rr.face && rr !== lifted) liftRec(rr); }
});
let zoomHalf = null, lifted = null;
function showCap(r) { const c = $('cap'); if (!c) return; if (r) { c.firstChild.textContent = r.t; c.lastChild.textContent = r.a; c.classList.add('on'); } else c.classList.remove('on'); }
// slide it straight forward out of the stack, parallel to its neighbours and the side walls, so it never cuts into anything
function liftTo(r, up) { const p0 = r.mesh.position.clone(), x1 = r.home.x, y1 = r.home.y, z1 = r.home.z + (up ? 6 : 0), tok = r.liftTok = (r.liftTok || 0) + 1;   // a newer lift or drop always wins, so a fast swipe never leaves one sticking out
  return tw(up ? 380 : 300, p => { if (tok !== r.liftTok) return; r.mesh.position.set(lerp(p0.x, x1, p), lerp(p0.y, y1, p), lerp(p0.z, z1, p)); }, out); }
function liftRec(r) { if (lifted && lifted !== r) liftTo(lifted, false); lifted = r; liftTo(r, true); showCap(r); ui(); const prep = () => { if (lifted !== r || cur) return; if (down || tweens.length) { setTimeout(prep, 250); return; } prepDisc(r); }; setTimeout(prep, 480); }   // drawn while it rests lifted, so the pull itself never stutters
function lower() { if (lifted) liftTo(lifted, false); lifted = null; showCap(null); }
async function zoomTo() { if (busy) return; busy = true; zoomHalf = 0; ui(); await setView('shelfZ', 1100); busy = false; ui(); }
async function zoomOut() { if (busy) return; busy = true; lower(); zoomHalf = null; ui(); await setView('shelf', 1000); busy = false; ui(); }
const halfOf = r => SHELF.indexOf(r) < SHELF.length / 2 ? 0 : 1;
// which half of the shelf a tap landed on, even between records
const edgeOn = standaloneApp(); let edgeAt = 0, edgeKey = '', edgeDone = false;
function edgeColor() {
  try { const gl = renderer.getContext(), rc = cvs.getBoundingClientRect(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const row = Math.min(H - 1, Math.max(0, Math.round((innerHeight - rc.top) / rc.height * H) - 2)), x0 = Math.round(W * .1), w = Math.max(1, Math.round(W * .8)), buf = new Uint8Array(w * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(x0, H - 1 - row, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let r = 0, g = 0, b = 0; for (let i = 0; i < w; i++) { r += buf[i * 4]; g += buf[i * 4 + 1]; b += buf[i * 4 + 2]; }
    const c = `rgb(${[r, g, b].map(v => Math.round(v / w * .92))})`;   // read right after the finished picture is drawn, so these are the screen's own colours; the soft vignette darkens the edge a little
    for (const el of [document.documentElement, document.body]) { el.style.transition = 'background-color .6s'; el.style.backgroundColor = c; } } catch (e) {} }
function shelfHalfAt(e) {
  const rc = cvs.getBoundingClientRect(); ptr.set((e.clientX - rc.left) / rc.width * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1); ray.setFromCamera(ptr, camera);
  const pt = new THREE.Vector3(); if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -LEDGE_FRONT), pt)) return null;
  if (Math.abs(pt.x - SHX) > W_IN / 2 + 8 || pt.y < ROWB[0] - 3 || pt.y > ROWB[0] + 36) return null;
  if (SHELF.length < 2) return 0;
  const n = SHELF.length, m = Math.min(n - 1, Math.max(1, Math.ceil(n / 2))), split = (SHELF[m - 1].home.x + SHELF[m].home.x) / 2; return pt.x < split ? 0 : 1;
}
async function shelfTap(e, o) {
  const r = o && o.userData.rec;
  if (r && r.face) { lower(); zoomHalf = null; return pull(r); }   // a face-out sleeve is already easy to see: take it straight down
  if (zoomHalf === null) { if (r || shelfHalfAt(e) !== null) zoomTo(); return; }
  if (!r) { if (lifted) { lower(); ui(); return; } zoomOut(); return; }   // a lifted record just drops back; with nothing lifted, step back to the front view
  if (r !== lifted) return liftRec(r);
  lifted = null; showCap(null); zoomHalf = null; pull(r);
}
// the song under the pointer on the back of the easel sleeve, shown like the record caption on the shelf
let songShown = null, songTimer = 0;
function rowUnder(e) { if (!cur || !cur.onEasel || viewName !== 'easel' || !cur.backOut) return null; const o = pick(e); return o === cur.mesh && lastHit && lastHit.face && lastHit.face.materialIndex === 1 ? backRowAt(cur, lastHit.uv) : null; }
function showSong(row, ms) {
  clearTimeout(songTimer); const c = $('cap'); if (!c) return;
  const t = row && TRACKS[cur.id] && ((row.side ? TRACKS[cur.id].B : TRACKS[cur.id].A) || [])[row.k];
  if (!t) { if (songShown) { songShown = null; c.classList.remove('on'); } return; }
  songShown = row; c.firstChild.textContent = t[0]; c.lastChild.textContent = `Side ${row.side ? 'B' : 'A'} · ${row.k + 1}`; c.classList.add('on');
  if (ms) songTimer = setTimeout(() => showSong(null), ms);
}
let named = null;
function nameAt(e) {
  if (phase !== 'shelf' || busy || lifted) return; const o = pick(e), r = o && o.userData.rec;
  if (r === named) return; named = r;
  if (!r) ui();
}
cvs.addEventListener('pointerleave', e => { if (named) { named = null; ui(); } if (songShown && viewName === 'easel' && e.pointerType === 'mouse') showSong(null); });   // a finger always 'leaves' when it lifts
const endPtr = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = 0; };
cvs.addEventListener('pointercancel', e => { endPtr(e); if (!down || down.id === e.pointerId) letGo(); });   // a resting palm that iPadOS ignores is cancelled too: the finger on the arm keeps it
cvs.addEventListener('pointerup', e => {
  endPtr(e); const d = down; if (pts.size === 0) down = null;
  if (d && d.arm && armDrag) { if (d.id === e.pointerId) letGo(); return; }
  if (!d || d.moved || performance.now() - d.t > 600) return;
  const o = pick(e);
  if (o && o.userData.kind === 'settings') { settingsTap(o); return; }
  if (phase === 'shelf') { if (!busy) shelfTap(e, o); return; }
  // looking at the back of the easel sleeve: a song moves the needle there, anything else steps back out, even mid-move
  if (viewName === 'easel' && cur && phase !== 'sleeve') {
    const row = rowUnder(e);
    if (row) { if (!busy && !camTween) { showSong(row, e.pointerType === 'mouse' ? 0 : 2600); playTrack(cur, row); } return; }
    showSong(null); turnSleeve(cur, false); setView('room', 1300); return;
  }
  // while a record is on the deck: tap the empty room to step back, tap anywhere in the room view to come close again
  if ((phase === 'ready' || phase === 'loaded') && !busy) {
    if (viewName === 'room') { if (camTween) return; if (o === cur.mesh && cur.onEasel) { setView('easel', 1300); turnSleeve(cur, true); return; } setView('close', 1500); return; }
    if (!o) { if (!camTween) setView('room', 1700); return; }
  }
  if (!o) { if (phase === 'sleeve' && !busy) putBack(); return; }
  if (o === discM) { if (!busy && phase === 'loaded') putBack(); return; }
  const k = o.userData.kind;
  if (k === 'start') return startTap();
  if (k === 'speed33') return speedTap('33');
  if (k === 'speed45') return speedTap('45');
  if (k === 'cue') return cueTap();
  if (busy) return;
  if (phase === 'shelf') pull(o.userData.rec); else if (phase === 'sleeve') takeOut(); else armTap();
});


$('sp').onclick = e => { e.preventDefault(); sp.signIn(); };
const menuOpen = () => { const m = document.getElementById('menu'); return !!m && !m.hidden; };
addEventListener('keydown', e => { if (e.key !== 'Escape' || menuOpen()) return; if (phase !== 'shelf') putBack(); else if (zoomHalf !== null) zoomOut(); });
// keyboard: the arrow keys move along the shelf, Enter or Space takes the record out, then the disc, then drops or lifts the needle;
// 1 and 2 take down the left and right face-out favorites; Escape (above) steps back
addEventListener('keydown', e => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !document.body.classList.contains('ready')) return;
  if (menuOpen()) return;
  if (e.target && e.target.closest && e.target.closest('input, select, textarea, button, a')) return;
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'ArrowRight') {
    if (phase !== 'shelf' || busy) return; e.preventDefault();
    const row = SHELF.filter(r => !r.out && !r.face); if (!row.length) return;
    const first = k === 'ArrowLeft' ? row.length - 1 : 0;
    if (zoomHalf === null) { zoomTo().then(() => { if (!lifted && phase === 'shelf') liftRec(row[first]); }); return; }
    const i = row.indexOf(lifted);
    liftRec(row[i < 0 ? first : Math.max(0, Math.min(row.length - 1, i + (k === 'ArrowLeft' ? -1 : 1)))]); return;
  }
  if (k === 'Enter' || k === ' ') {
    e.preventDefault(); if (busy || e.repeat) return;
    if (phase === 'shelf') {
      if (lifted) { const r = lifted; lifted = null; showCap(null); zoomHalf = null; pull(r); }
      else if (zoomHalf === null) zoomTo();
      else { const row = SHELF.filter(r => !r.out && !r.face); if (row.length) liftRec(row[0]); }
      return;
    }
    if (phase === 'sleeve') { takeOut(); return; }
    if (phase === 'loaded' || phase === 'ready') {
      if (camTween) return;
      if (viewName !== 'close') { if (viewName === 'easel') { showSong(null); turnSleeve(cur, false); } setView('close', 1500); return; }
      armTap();
    }
    return;
  }
  if ((k === '1' || k === '2') && phase === 'shelf' && !busy) {
    const r = R.find(x => x.face && x.id === FAVS[+k - 1]); if (r) { e.preventDefault(); lower(); zoomHalf = null; pull(r); }
  }
});

/* ---------- loop ---------- */
let last = performance.now(), focusD = -1, aoK = 0, shTail = 0, fpsN = 0, fpsMax = 0, fpsT = performance.now();
let perfT = 0, perfN = 0, shadowTick = 0, lastSh = NaN, slowQ = false, fastQ = 0;
function frame(now) {
  const realDt = Math.min(1, (now - last) / 1000), dt = Math.min(.05, realDt); last = now;
  if (!document.hidden && realDt < .5) { perfT += realDt; perfN++; if (perfT > 3) { const avg = perfT / perfN, pr = renderer.getPixelRatio(); if (avg > 1 / 40) { slowQ = true; fastQ = 0; } else if (avg < 1 / 56) fastQ++; else fastQ = 0; perfT = 0; perfN = 0; } }
  if (!slowQ && fastQ >= 2 && !tweens.length && !camTween && !busy) { fastQ = 0; const top = Math.min(devicePixelRatio, 2), pr = renderer.getPixelRatio(); if (pr < top - .01) { renderer.setPixelRatio(Math.min(top, pr + .25)); resize(); } else if (!bokeh.enabled) bokeh.enabled = true; }
  if (slowQ && !tweens.length && !camTween && !busy) { slowQ = false; const pr = renderer.getPixelRatio(); if (bokeh.enabled) bokeh.enabled = false; else if (pr > 1.3) { renderer.setPixelRatio(Math.max(1.25, pr - .25)); resize(); } }
  { const L = lamp.visible ? KEYS.concat([lamp]) : KEYS, N = L.length, mv = !!(tweens.length || armDrag), forced = renderer.shadowMap.needsUpdate; ++shF;
    if (mv) shTail = N; else if (shTail > 0) shTail--;
    let upd = null;
    if (forced) upd = () => true;                                                  // a lighting change redraws every shadow at once
    else if (mv || shTail > 0) upd = i => i === 0 || i === 1 + shF % (N - 1);      // moving: the main light every frame, one soft twin in turn
    else if (shF % 5 === 0) { const j = (shF / 5) % N; upd = i => i === j; }       // still (a record spinning): one light now and then, never all at once
    if (upd) { L.forEach((l, i) => { l.shadow.autoUpdate = upd(i); }); renderer.shadowMap.needsUpdate = true; } }
  for (let i = tweens.length - 1; i >= 0; i--) { const t = tweens[i], p = Math.min(1, (now - t.t0) / t.ms); t.fn(t.ease(p)); if (p >= 1) { tweens.splice(i, 1); t.res(); } }
  if (!camTween) { yaw += (tYaw - yaw) * Math.min(1, dt * 8); pitch += (tPitch - pitch) * Math.min(1, dt * 8); if (!down && Math.abs(tYaw) + Math.abs(tPitch) > 0 && phase === 'shelf' && false) {} }
  if (!camTween) zf += (tZf - zf) * Math.min(1, dt * 8);
  const w = rpm * Math.PI / 30; spinV += ((motorOn ? w : 0) - spinV) * Math.min(1, dt * (motorOn ? 1.6 : 1.1));
  if (spinV > 1e-3) { ang -= spinV * dt; if (phase === 'loaded' || phase === 'ready' || onMat) seat(); }
  platter.rotation.y = mat.rotation.y = ang;
  if (playing && cur) cur.ms += realDt * 1000;
  if (cur && phase === 'ready' && sp.signedIn() && now - lastPoll > (playing ? 2500 : 4000)) { lastPoll = now; poll(cur); }
  if (phase === 'ready' && playing && cur && cur.ms >= sideEnd(cur) - 12000) nearEndAt = performance.now();
  if (phase === 'ready' && playing && !busy && cur && cur.ms >= sideEnd(cur)) flipSide();
  if (phase === 'ready' && !busy && cur) { const tgt = armPlay(cur); armTheta += (tgt - armTheta) * Math.min(1, dt * .9);   // a skip glides over a few seconds
    if (!cueUp) armUp = ARM_DOWN + (playing ? .015 * Math.sin(ang) + .015 : 0); applyArm(); }
  applyCam();
  if (faceShade) faceShade();
  { const still = !tweens.length && !armDrag && !down; aoK += ((still ? 1 : 0) - aoK) * Math.min(1, dt * (still ? 3 : 8)); gtao.blendIntensity = aoK; gtao.enabled = SHADOWS && aoK > .02; }
  // focus pulls smoothly like a real lens instead of snapping when the shot changes; shelf shots focus on the spines
  const fT = camera.position.distanceTo(viewName.startsWith('shelf') ? SHELF_FOCUS : new THREE.Vector3(cs.lx, cs.ly, cs.lz)); focusD = focusD < 0 ? fT : focusD + (fT - focusD) * Math.min(1, dt * 3.5); bokeh.uniforms.focus.value = focusD;
  film.uniforms.t.value = (now % 10000) / 1000;
  { fpsN++; fpsMax = Math.max(fpsMax, realDt); if (now - fpsT > 1000) { const on = (() => { try { return localStorage.getItem('rr-fps') === 'on'; } catch (e) { return false; } })(), cur = document.getElementById('fps'); if (!on && cur) cur.remove(); if (on) { const el = cur || document.body.appendChild(Object.assign(document.createElement('div'), {id: 'fps'})); el.textContent = Math.round(fpsN * 1000 / (now - fpsT)) + ' fps · slowest ' + Math.round(fpsMax * 1000) + ' ms · ' + lastInfo.calls + ' draws · ' + renderer.getPixelRatio().toFixed(2) + 'x · ' + (window.__rrBakeState || 'live') + ' · ' + innerHeight + '/' + (outerHeight || 0) + '/' + Math.round(renderer.domElement.getBoundingClientRect().height) + (standaloneApp() ? ' app' : '') + ' · ' + BUILD_ID.slice(0, 4); } fpsN = 0; fpsMax = 0; fpsT = now; } }
  renderer.info.reset(); composer.render(); lastInfo.calls = renderer.info.render.calls; lastInfo.triangles = renderer.info.render.triangles;
  if (edgeOn && now - edgeAt > 700 && document.body.classList.contains('ready')) { edgeAt = now; const k = camera.matrixWorld.elements.map(v => v.toFixed(2)).join() + lightName + innerHeight; if (k !== edgeKey) { edgeKey = k; edgeDone = false; } else if (!edgeDone) { edgeDone = true; edgeColor(); } }
  requestAnimationFrame(frame);
}
applyArm(); resize(); showSpeed(); sync(); requestAnimationFrame(frame);
initMenu(); initIdle();
sp.handleRedirect().catch(e => e.message).then(msg => { sp.warmUp(); reveal(); ui(); if (msg) { $('hint').textContent = msg; $('hint').classList.add('note'); } if (sp.handoff) setTimeout(() => window.recordRoom.openSettings && window.recordRoom.openSettings(), 1200); });
// glossy things should mirror this room (blue wall, ledge, dark front), not the bright studio light probe:
// capture the room once from just above the platter and use it as their reflection map
function captureRoom() {
  const rt = new THREE.WebGLCubeRenderTarget(256, {type: THREE.HalfFloatType}), cc = new THREE.CubeCamera(.5, 2000, rt);
  cc.position.set(TT.position.x, TT.position.y + 14, TT.position.z + 6);
  const hide = [lid, discG], was = hide.map(o => o.visible); hide.forEach(o => { o.visible = false; }); const oe = scene.environment;
  cc.update(renderer, scene); hide.forEach((o, i) => { o.visible = was[i]; });
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromCubemap(rt.texture).texture; pm.dispose(); rt.dispose();
  const old = roomEnv; roomEnv = env; scene.environment = env; scene.environmentIntensity = envI; if (old) old.dispose(); shadowAll();
  scene.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) if (m && m.isMeshPhysicalMaterial && (m.clearcoat > 0 || m.transmission > 0)) { m.envMap = env; m.needsUpdate = true; } });
}
// lighting: a per-device choice in settings (window.recordRoom.setLighting). Daylight is the default.
const lamp = new THREE.PointLight('#ffbd84', 0, 0, 2); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.radius = 8; lamp.shadow.bias = -.002; lamp.shadow.normalBias = .4; lamp.shadow.camera.near = 2; lamp.shadow.camera.far = 600; lamp.visible = false; scene.add(lamp);
const LIGHTS = {
  daylight: {name: 'Daylight', win: 45, key: ['#fff3e6', 1.7, [-150, 150, 260], 6], hemi: ['#d4dae4', '#5a4332', .55], fill: ['#dfe6f0', .5], spot: 0, exp: .95, env: .6},
  evening: {name: 'Evening lamp', win: 30, key: ['#a3b5d8', .26, [-170, 150, 170], 6], hemi: ['#5c6884', '#3a2719', .2], fill: ['#8191b4', .18], spot: 0, lamp: [95, 120, 95, 85000], exp: .86, env: .3, vig: .48},
  sun: {name: 'Afternoon sun', win: 7, key: ['#ffcf98', 2.7, [-220, 140, 210], 3], hemi: ['#b9c7e0', '#5a3a24', .28], fill: ['#a9bee0', .28], spot: 0, exp: .8, env: .45},
  studio: {name: 'Studio', win: 22}};
// the glass lid per mode: reflection strength, glint color (the key light's) and the faint body tint; material values only, no extra rendering
const LID = {daylight: [.55, .7, '#eef6f3'], evening: [.35, .45, '#f2e2c8'], sun: [.5, .9, '#f6ead8'], studio: [.5, .6, '#e6f2ee']};
const L0 = {key: [key.color.getHexString(), key.intensity, key.position.toArray(), key.shadow.radius], hemi: [hemi.color.getHexString(), hemi.groundColor.getHexString(), hemi.intensity], fill: [fill.color.getHexString(), fill.intensity], spot: spot.intensity, exp: renderer.toneMappingExposure, env: scene.environmentIntensity, vig: film.uniforms.v.value};
// every solid thing in the room casts and catches shadows (glass and flat printed marks only catch them)
function shadowAll() { scene.traverse(o => { if (!o.isMesh) return; const m = [].concat(o.material)[0]; if (!m || m.isMeshBasicMaterial || (m.transparent && m.opacity === 0)) return;
  const flat = o.geometry.type === 'PlaneGeometry' || o.geometry.type === 'CircleGeometry';
  o.receiveShadow = true; if (!flat && !(m.transmission > 0) && o !== wall && !o.userData.noCast) o.castShadow = true; }); }
// fit the sun's shadow box to the whole room as seen from wherever the light is, so no shadow is ever cut off or misplaced
const KEYS = [key]; for (let i = 0; i < 3; i++) { const k = key.clone(); k.target = key.target; KEYS.push(k); scene.add(k); }
const KEY_J = [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]];
const ROOM_BOX = new THREE.Box3(new THREE.Vector3(-115, -72, -25), new THREE.Vector3(115, 140, 85));
function fitShadow(key = KEYS[0]) { key.target.updateMatrixWorld(); key.updateMatrixWorld(); key.shadow.updateMatrices(key); const sc = key.shadow.camera, inv = sc.matrixWorldInverse, b = new THREE.Box3(), v = new THREE.Vector3();
  for (let k = 0; k < 8; k++) { v.set(k & 1 ? ROOM_BOX.max.x : ROOM_BOX.min.x, k & 2 ? ROOM_BOX.max.y : ROOM_BOX.min.y, k & 4 ? ROOM_BOX.max.z : ROOM_BOX.min.z).applyMatrix4(inv); b.expandByPoint(v); }
  Object.assign(sc, {left: b.min.x - 2, right: b.max.x + 2, bottom: b.min.y - 2, top: b.max.y + 2, near: Math.max(1, -b.max.z - 5), far: -b.min.z + 5}); sc.updateProjectionMatrix(); key.shadow.needsUpdate = true; }
let faceShade = null, envI = .6, lightWant = null;   // lightWant: a mode that was asked for and is still loading
// Automatic: morning and midday soft window light, afternoon sun, then the evening lamp from 5:30 PM until 7 AM (this device's clock)
function autoMode(d = new Date()) { const h = d.getHours() + d.getMinutes() / 60; return h >= 7 && h < 13 ? 'daylight' : h >= 13 && h < 17.5 ? 'sun' : 'evening'; }
let autoLight = (() => { try { return localStorage.getItem('rr-lighting') === 'auto'; } catch (e) { return false; } })();
let lightName = (() => { try { const n = localStorage.getItem('rr-lighting'); return LIGHTS[n] ? n : n === 'auto' ? autoMode() : 'daylight'; } catch (e) { return 'daylight'; } })();
function lightPreset(n, save) { if (!LIGHTS[n]) return; lightName = n; const P = {...L0, lamp: null, ...LIGHTS[n]}, c = v => '#' + String(v).replace('#', '');
  const base = new THREE.Vector3(...P.key[2]), nd = base.clone().sub(key.target.position).normalize(), u = new THREE.Vector3(0, 1, 0).cross(nd).normalize(), v = nd.clone().cross(u), win = P.win || 20;
  KEYS.forEach((k, i) => { k.color.set(c(P.key[0])); k.intensity = P.key[1] / KEYS.length; k.position.copy(base).addScaledVector(u, KEY_J[i][0] * win).addScaledVector(v, KEY_J[i][1] * win); k.shadow.radius = P.key[3]; fitShadow(k); });
  // light bounced around the room (the captured room lights everything a little), so the darks are not flat
  hemi.color.set(c(P.hemi[0])); hemi.groundColor.set(c(P.hemi[1])); hemi.intensity = P.hemi[2] * .8; fill.color.set(c(P.fill[0])); fill.intensity = P.fill[1] * .85;
  spot.intensity = P.spot; renderer.toneMappingExposure = P.exp * 1.12; envI = P.env * 1.15; scene.environmentIntensity = envI; film.uniforms.v.value = P.vig;
  { const [e, g, t] = LID[n] || LID.studio; acrylic.envMapIntensity = e; lidEdge.envMapIntensity = e * 1.2; acrylic.attenuationColor.set(t); acrylic.specularColor.set(n === 'evening' ? '#ffd9a8' : c(P.key[0])).lerp(new THREE.Color('#ffffff'), .5); acrylic.specularIntensity = g; lidEdge.specularColor.copy(acrylic.specularColor); }
  if (P.lamp) { lamp.position.set(P.lamp[0], P.lamp[1], P.lamp[2]); lamp.intensity = P.lamp[3]; lamp.visible = true; } else lamp.visible = false;
  shadowAll(); renderer.shadowMap.needsUpdate = true;
  if (save) try { localStorage.setItem('rr-lighting', n); } catch (e) {}
  if (roomEnv) captureRoom(); }
// ---------- lived-in decor (decoration only, never tapped): overgrown pothos, 45s, record brush, Polaroids ----------
// merged by material and atlased so the whole set costs about ten draws; every piece casts and catches shadows
const DECOR = new THREE.Group(); scene.add(DECOR);
{ const R = (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const SPK = {x: -34.5, y: 42.6, z: 33}, TOP = 15;           // top of the left speaker; the dresser top
  // things leaves and cards must stay out of (world boxes, a hair larger than the real surfaces)
  const box = (x0, y0, z0, x1, y1, z1) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
  const SOLID = [box(-42.1, 15, 23.4, -26.9, 42.7, 42.9), box(26.9, 15, 23.4, 42.1, 42.7, 42.9),   // speakers (grilles included)
    box(-46.4, -70, 11.7, 46.4, 15.05, 60.4),                                                          // dresser
    box(-23.1, 15, 17.9, 23.1, 22.2, 54.1),                                                            // turntable plinth
    box(-200, -100, -200, 200, 200, -23.95)];                                                          // wall
  const potC = new THREE.Vector3(SPK.x - 2.2, SPK.y, SPK.z - 3.5);
  // --- pot: matte white ceramic, rim, base, soil ---
  { const g = [new THREE.CylinderGeometry(3.6, 2.9, 6.5, 40, 1, true).translate(0, 3.25, 0), new THREE.TorusGeometry(3.55, .22, 10, 40).rotateX(Math.PI / 2).translate(0, 6.5, 0), new THREE.CylinderGeometry(2.9, 2.9, .2, 32).translate(0, .1, 0)];
    const pot = new THREE.Mesh(mergeGeometries(g), new THREE.MeshPhysicalMaterial({color: '#e9e4da', roughness: .85, side: THREE.DoubleSide})); pot.position.copy(potC); DECOR.add(pot);
    const soil = new THREE.Mesh(new THREE.CircleGeometry(3.4, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({color: '#2a1d14', roughness: 1})); soil.position.set(potC.x, potC.y + 6, potC.z); DECOR.add(soil);
    SOLID.push(box(potC.x - 3.8, potC.y, potC.z - 3.8, potC.x + 3.8, potC.y + 6.7, potC.z + 3.8)); }
  // --- 45s: four paper sleeves stacked a little askew in front of the left speaker; tops share one atlas ---
  const STACK = {x: -36.4, z: 52.2};
  { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
    const sl = [['#efe9dc', '#b8322a'], ['#d9c3a0', '#1f4f8f'], ['#f2efe7', '#e2b13b'], ['#ccb28c', '#2f7a4a']];
    sl.forEach(([p, l], k) => { const ox = (k % 2) * 256, oy = (k >> 1) * 256; x.fillStyle = p; x.fillRect(ox, oy, 256, 256);
      for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(0,0,0,${R() * .035})`; x.fillRect(ox + R() * 256, oy + R() * 256, 1, 1); }
      x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(ox, oy, 256, 3); x.fillRect(ox, oy, 3, 256);
      x.fillStyle = l; x.beginPath(); x.arc(ox + 128, oy + 128, 42, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(ox + 100, oy + 108, 56, 5); x.fillRect(ox + 108, oy + 146, 40, 4);
      x.fillStyle = '#0b0b0b'; x.beginPath(); x.arc(ox + 128, oy + 128, 19, 0, 7); x.fill(); x.strokeStyle = 'rgba(0,0,0,.2)'; x.lineWidth = 2; x.beginPath(); x.arc(ox + 128, oy + 128, 47, 0, 7); x.stroke(); });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    const tops = [], bodies = [];
    sl.forEach(([p], k) => { const ry = .04 + (k % 2 ? -.05 : .05) + (R() - .5) * .06, y = TOP + .16 + k * .33, dx = (R() - .5) * .8, dz = (R() - .5) * .8;
      const tp = new THREE.PlaneGeometry(17.8, 17.8).rotateX(-Math.PI / 2); const uv = tp.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, ((k % 2) + uv.getX(i)) / 2, 1 - (((k >> 1) + 1 - uv.getY(i)) / 2));
      tp.rotateY(ry).translate(STACK.x + dx, y + .165, STACK.z + dz); tops.push(tp);
      const b = new THREE.BoxGeometry(17.8, .32, 17.8).rotateY(ry).translate(STACK.x + dx, y, STACK.z + dz); b.deleteAttribute('uv'); const col = new THREE.Color(p), ca = []; for (let i = 0; i < b.attributes.position.count; i++) ca.push(col.r * .9, col.g * .9, col.b * .9); b.setAttribute('color', new THREE.Float32BufferAttribute(ca, 3)); bodies.push(b); });
    DECOR.add(new THREE.Mesh(mergeGeometries(tops), new THREE.MeshStandardMaterial({map: t, roughness: .9})));
    DECOR.add(new THREE.Mesh(mergeGeometries(bodies), new THREE.MeshStandardMaterial({vertexColors: true, roughness: .9})));
    SOLID.push(box(STACK.x - 9.6, TOP, STACK.z - 9.6, STACK.x + 9.6, TOP + 1.5, STACK.z + 9.6)); }
  // --- the record brush, like Leo's: a rounded light-wood handle with a black velvet pad on top (it rests pad up, as his does) ---
  const BR = {x: 26.5, z: 57.2, ry: -.18};   // beside the deck's right front corner, clear of the leaning Polaroid so it never reads as its stand
  { const g = new THREE.Group(); g.position.set(BR.x, TOP, BR.z); g.rotation.y = BR.ry; DECOR.add(g);
    const wc = document.createElement('canvas'); wc.width = 512; wc.height = 128; { const x = wc.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#d9a066'); gr.addColorStop(.5, '#c98a4e'); gr.addColorStop(1, '#d49a5e'); x.fillStyle = gr; x.fillRect(0, 0, 512, 128);
      for (let i = 0; i < 70; i++) { const y = R() * 128, a = .05 + R() * .12; x.strokeStyle = R() < .5 ? `rgba(120,64,24,${a})` : `rgba(255,220,170,${a})`; x.lineWidth = .6 + R() * 1.6; x.beginPath(); x.moveTo(0, y); for (let u = 0; u <= 512; u += 32) x.lineTo(u, y + Math.sin(u / 70 + i) * (2 + R() * 2)); x.stroke(); } }
    const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace; wt.anisotropy = maxAniso;
    const h = new THREE.Mesh(new RoundedBoxGeometry(12.4, 2.6, 3.3, 4, 1.25), new THREE.MeshPhysicalMaterial({map: wt, roughness: .42, clearcoat: .45, clearcoatRoughness: .35})); h.position.y = 1.3; g.add(h);
    const pc = document.createElement('canvas'); pc.width = 256; pc.height = 64; { const x = pc.getContext('2d'); x.fillStyle = '#0d0d0f'; x.fillRect(0, 0, 256, 64); for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(255,255,255,${.02 + R() * .05})`; x.fillRect(R() * 256, R() * 64, 1, 1 + R() * 2); } }
    const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace;
    // the pad is a soft rounded mound, a little narrower than the handle
    const pg = new THREE.CylinderGeometry(1.5, 1.5, 11.2, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2); pg.rotateX(Math.PI / 2); pg.scale(1, .62, 1);
    const pad = new THREE.Mesh(pg, new THREE.MeshPhysicalMaterial({map: pt, roughness: 1, sheen: 1, sheenColor: new THREE.Color('#6e6e78'), sheenRoughness: .45})); pad.position.y = 2.55; g.add(pad);
    const base = new THREE.Mesh(new RoundedBoxGeometry(11.4, .3, 3.0, 2, .12), pad.material); base.position.y = 2.62; g.add(base);
    SOLID.push(new THREE.Box3().setFromObject(g).expandByScalar(.05)); }
  // --- Polaroids from Leo's photos, one atlas (3 x 2) so they are a single draw and stay sharp ---
  const POLS = [   // [atlas cell, position, rotation (YXZ)] -- two taped to the wall left of the records, one right of the favorites, one leaning on the right speaker, one dropped on the dresser
    [0, [-64, 71, -23.86], [0, 0, .07]], [4, [-58.5, 64.5, -23.7], [0, 0, -.11]],
    [2, [37.5, TOP + 5.25, 43.95], [-.2, -.25, .03]],
    [1, [-19.5, TOP + .06, 57.4], [-Math.PI / 2, .38, 0]], [3, [53.2, 71.5, -23.86], [0, 0, -.06]]];
  { const fronts = [], backs = [], A = null;
    for (const [cell, p0, r] of POLS) { const p = p0.slice();
      // seat every card: no corner inside the speaker or sunk into the dresser top (the leaning one is nudged out and up until it is clear)
      for (let k = 0; k < 40; k++) { const mm = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')), new THREE.Vector3(1, 1, 1));
        const cs = [[-4.4, -5.35], [4.4, -5.35], [-4.4, 5.35], [4.4, 5.35]].flatMap(([x, y]) => [-.07, .02].map(z => new THREE.Vector3(x, y, z).applyMatrix4(mm)));
        const low = Math.min(...cs.map(c => c.y)); if (Math.abs(r[0]) < 1 && low < TOP + .03) { p[1] += TOP + .03 - low; continue; }
        if (cs.some(c => SOLID.slice(0, 2).some(b => b.containsPoint(c)))) { p[2] += .15; continue; } break; }
      const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')), new THREE.Vector3(1, 1, 1));
      const f = new THREE.PlaneGeometry(8.8, 10.7).translate(0, 0, .02), uv = f.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, ((cell % 3) + uv.getX(i)) / 3, 1 - (((cell / 3 | 0) + 1 - uv.getY(i)) / 2));
      fronts.push(f.applyMatrix4(m)); const b = new THREE.BoxGeometry(8.8, 10.7, .07).translate(0, 0, -.035); b.deleteAttribute('uv'); backs.push(b.applyMatrix4(m)); }
    DECOR.add(Object.assign(window.__rrPolFront = new THREE.Mesh(mergeGeometries(fronts), new THREE.MeshPhysicalMaterial({map: blankAtlas(), roughness: .55, clearcoat: .6, clearcoatRoughness: .25})), {userData: {live: true}}));
    const flatBacks = new THREE.Mesh(mergeGeometries(backs), new THREE.MeshStandardMaterial({color: '#e4e1d8', roughness: .8}));   // only the bake sees these: they catch the light that polaroid-cards.js puts on the curled cards
    flatBacks.visible = /[?&]bake=/.test(location.search); DECOR.add(flatBacks);
    const tp = [[-64.3, 76.2, -23.78, .5], [-58, 69.6, -23.62, -.35], [53.4, 76.8, -23.78, .12]].map(([x, y, z, rz]) => new THREE.PlaneGeometry(3.2, 1.1).rotateZ(rz).translate(x, y, z));
    DECOR.add(window.__rrPolFront.userData.tape = new THREE.Mesh(mergeGeometries(tp), new THREE.MeshStandardMaterial({color: '#efe6c8', roughness: .9, transparent: true, opacity: .72}))); }
  // --- the pothos: long overgrown vines spill over the speaker, along the dresser and over its edge; short ones arch up ---
  const P0 = new THREE.Vector3(potC.x, potC.y + 6.3, potC.z), V = (x, y, z) => new THREE.Vector3(x, y, z), sT = TOP + 1.5 + .2;   // sT: the top of the 45s
  const vines = [
    [P0, V(-38, 51.5, 30), V(-43.4, 46.5, 33), V(-43.5, 36, 36), V(-43.6, 25, 38), V(-44.2, sT + .6, 44.5), V(-40, sT, 51), V(-33, sT, 56), V(-27.3, sT, 59.2), V(-24, TOP + .2, 60), V(-18, TOP + .2, 60.6), V(-15, 9, 60.8), V(-14, 1.5, 60.7)],
    [P0, V(-36, 50.5, 34), V(-37.5, 46, 43.2), V(-36.5, 38, 43.5), V(-35.5, 28, 43.6), V(-35, 20, 44), V(-32, sT, 46.5)],
    [P0, V(-39, 51.5, 27), V(-43.6, 47, 25.5), V(-43.8, 40, 24), V(-44.2, 30, 22.8), V(-45, 20, 21.5)],
    [P0, V(-34, 50.5, 33), V(-30, 47, 38), V(-27, 42.8, 40.5), V(-26.6, 34, 43.3), V(-26.8, 27, 43.6)],
    [P0, V(-40, 51.5, 34), V(-44, 49, 38), V(-45.8, 43, 40), V(-46.8, 36, 41), V(-47.2, 28, 41.5)],
    [P0, V(-41, 51.5, 31), V(-44, 46, 31), V(-44, 34, 30), V(-44.3, 22, 30), V(-46, TOP + .3, 31.5), V(-47.1, 9, 32.5), V(-47.1, -3, 33)],
    [P0, V(-33, 51, 30), V(-28.5, 47, 27), V(-26.6, 38, 25), V(-26.5, 30, 24.6)],
    [P0, V(-37, 52.5, 29.5), V(-36.4, 54, 27.5)], [P0, V(-34.4, 52, 31), V(-32, 53.6, 32)], [P0, V(-38.6, 52.4, 32.6), V(-40.2, 53.8, 34)], [P0, V(-35.4, 52.3, 28), V(-35, 53.8, 26)]];
  // golden pothos leaves: heart shapes with drawn-out tips, a pale midrib, side veins that arc to the edge, and cream-gold marbling
  // that runs between the veins. Four drawings (plain, marbled, narrow, half gold) share one atlas, so all the leaves use one material
  const LS = 512, leafAtlas = document.createElement('canvas'), leafBump = document.createElement('canvas'); leafAtlas.width = leafAtlas.height = LS * 2; leafBump.width = leafBump.height = LS;
  const leafArt = (cell, seed, wk, gold, skew, tone) => { const x = leafAtlas.getContext('2d'), h = leafBump.getContext('2d'), rr = (() => { let v = seed; return () => (v = (v * 16807) % 2147483647) / 2147483647; })();
    const outline = c => { c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-30 * wk, 6, -232 * wk, -20, -214 * wk, -190); c.bezierCurveTo(-200 * wk, -300, -70 * wk + skew, -380, -4 + skew, -478); c.quadraticCurveTo(skew * 1.3, -500, 4 + skew, -478); c.bezierCurveTo(70 * wk + skew, -380, 200 * wk, -300, 214 * wk, -190); c.bezierCurveTo(232 * wk, -20, 30 * wk, 6, 0, 0); c.closePath(); };
    const midrib = c => { c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(skew * .6 + 4, -250, skew, -476); c.stroke(); };
    const veins = c => { for (let i = 0; i < 8; i++) for (const side of [-1, 1]) { const y0 = -26 - i * 52, ex = side * (190 - i * 17) * wk, ey = y0 - 92 - i * 5; c.beginPath(); c.moveTo(skew * (i / 8), y0); c.bezierCurveTo(ex * .4, y0 - 8, ex * .8, y0 - 40, ex, ey); c.stroke(); } };
    const ox = cell % 2, oy = cell >> 1; x.save(); x.translate((ox + .5) * LS, (oy + 1) * LS - 14); h.save(); h.translate((ox + .5) * LS / 2, (oy + 1) * LS / 2 - 7); h.scale(.5, .5);
    outline(x); x.clip();
    let g = x.createLinearGradient(0, 0, 0, -480); g.addColorStop(0, tone[0]); g.addColorStop(.55, tone[1]); g.addColorStop(1, tone[2]); x.fillStyle = g; x.fillRect(-256, -512, 512, 526);
    // mottled green: many faint soft patches, no two alike
    for (let i = 0; i < 70; i++) { x.globalAlpha = .05 + rr() * .07; x.fillStyle = rr() < .5 ? '#16300f' : '#6f9440'; x.beginPath(); x.ellipse((rr() - .5) * 420 * wk, -rr() * 480, 12 + rr() * 34, 8 + rr() * 18, rr() * 3, 0, 7); x.fill(); }
    // marbling: tapered strokes that leave the midrib and sweep up toward the edge, crowded on one side of the leaf
    const rich = rr() < .5 ? -1 : 1;
    for (let i = 0; i < gold; i++) { const side = rr() < .68 ? rich : -rich, y0 = -30 - rr() * 380, len = (50 + rr() * 150) * wk, w = 2 + rr() * rr() * 13, sx = side * rr() * 60 * wk; x.globalAlpha = .16 + rr() * .4; x.fillStyle = ['#d8d08a', '#c3c873', '#a9ba62'][rr() * 3 | 0];
      x.beginPath(); x.moveTo(sx, y0); x.bezierCurveTo(sx + side * len * .4, y0 - 8 - w, sx + side * len * .8, y0 - 36 - w, sx + side * len, y0 - 78); x.bezierCurveTo(sx + side * len * .75, y0 - 26 + w, sx + side * len * .35, y0 + w, sx, y0); x.fill(); }
    x.globalAlpha = .3; x.strokeStyle = '#1b3510'; x.lineWidth = 7; veins(x); x.globalAlpha = .3; x.strokeStyle = '#9dbd6c'; x.lineWidth = 2; veins(x);
    x.globalAlpha = .35; x.strokeStyle = '#16290d'; x.lineWidth = 15; midrib(x); x.globalAlpha = .75; x.strokeStyle = '#a3bf73'; x.lineWidth = 5; midrib(x);
    x.globalAlpha = .4; x.strokeStyle = '#8a9a52'; x.lineWidth = 5; outline(x); x.stroke();   // the thin paler rim
    // a mark of age now and then: a dry brown tip or a small nick
    if (rr() < .6) { x.globalAlpha = .55; x.fillStyle = '#6b5428'; x.beginPath(); x.arc(skew, -482, 16 + rr() * 14, 0, 7); x.fill(); }
    x.restore();
    outline(h); h.clip(); h.fillStyle = '#a8a8a8'; h.fillRect(-256, -512, 512, 526); h.filter = 'none';
    for (const [w, a] of [[34, .12], [20, .16], [9, .3]]) { h.globalAlpha = a; h.strokeStyle = '#000'; h.lineWidth = w; veins(h); h.lineWidth = w * 1.5; midrib(h); }   // soft valleys along the veins: the blade puffs up between them
    h.restore(); };
  leafArt(0, 3, .74, 16, 0, ['#2a5220', '#33632a', '#3d7030']); leafArt(1, 9, .8, 70, 10, ['#2f5a22', '#3b6d2b', '#4c7f35']); leafArt(2, 21, .6, 30, -16, ['#264b1e', '#2e5a26', '#3a6a2c']); leafArt(3, 40, .7, 150, 14, ['#3b682a', '#4f7f34', '#6a9440']);
  // the blade: folded a little along the midrib, curling down toward the tip and lifting at the edges
  const lg = new THREE.PlaneGeometry(1, 1.05, 6, 10).translate(0, .5, 0); { const pa = lg.attributes.position; for (let i = 0; i < pa.count; i++) { const X = pa.getX(i), Y = pa.getY(i); pa.setZ(i, -Math.abs(X) * .3 + X * X * .25 - Y * Y * .28 + Math.sin(Y * 3.1) * .03); } lg.computeVertexNormals(); }
  const probe = [V(0, .02, 0), V(0, 1.05, -.3), V(-.45, .45, -.1), V(.45, .45, -.1), V(0, .55, -.05)], hitsAny = p => SOLID.some(b => b.containsPoint(p));
  let leafHit = null; const stemG = [], leafM = [], leafC = [], leafV = []; DECOR.userData.pts = [];
  const spk = new THREE.Vector3(SPK.x, 0, 28), down = V(0, -1, 0), toCam = V(0, .25, 1).normalize();
  for (const pts of vines) { const cv = new THREE.CatmullRomCurve3(pts); stemG.push(new THREE.TubeGeometry(cv, 64, .1, 5));
    const L = cv.getLength(), n = Math.round(L / 3); for (let i = 0; i <= 48; i++) DECOR.userData.pts.push(cv.getPointAt(i / 48));
    for (let i = 1; i <= n; i++) { const t = Math.min(.985, (i + (R() - .5) * .7) / (n + 1)), p = cv.getPointAt(t), tg = cv.getTangentAt(t), age = 1 - t;
      // older leaves near the pot are big and dark, the newest at the tips small and bright
      const s = (.6 + R() * .7) * (2.1 + age * 3.2);
      for (let tries = 0; tries < 7; tries++) {
        const side = (i + tries) % 2 ? 1 : -1, out = p.clone().sub(spk).setY(0).normalize().lerp(toCam, .45).normalize();
        const lat = new THREE.Vector3().crossVectors(tg, out).normalize().multiplyScalar(side);
        // a short petiole out to the side, then the blade hangs: tip mostly down and out, face toward the room
        const base = p.clone().addScaledVector(lat, .9 + R() * .8).addScaledVector(out, .5);
        const dir = down.clone().multiplyScalar(.75 + R() * .3).addScaledVector(lat, .55).addScaledVector(out, .35 + R() * .3).add(V(R() - .5, R() * .3, R() - .5).multiplyScalar(.5));
        if (pts.length <= 2) dir.set(R() - .5, 1.2, R() - .5).addScaledVector(out, .5);   // the short arching shoots point up
        dir.normalize(); const nz = out.clone().addScaledVector(V(0, 1, 0), .35).addScaledVector(dir, -out.dot(dir)).normalize(), nx = new THREE.Vector3().crossVectors(dir, nz).normalize();
        nz.crossVectors(nx, dir); const sc = s * (1 - tries * .1);
        const m = new THREE.Matrix4().makeBasis(nx, dir, nz).scale(V(sc, sc, sc)).setPosition(base);
        const wp = probe.map(q => q.clone().applyMatrix4(m));
        if (!wp.some(hitsAny) && wp.every(q => q.y < 56.5) && !hitsAny(base)) {
          leafM.push(m); leafV.push(R() < .4 ? 1 : 0); DECOR.userData.pts.push(...wp, base);
          stemG.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p, p.clone().lerp(base, .5).add(V(0, .25, 0)), base]), 3, .07, 4));
          const c = new THREE.Color().setHSL(.26 + R() * .05, .2 + t * .2, .62 + t * .14 + R() * .1); leafC.push(c); break; } } } }
  { const pf = window.__rrPolFront; let fc = null;
    if (pf) { const q = pf.geometry.attributes.position; for (let c = 0; c < q.count / 4; c++) { const v = [0, 1, 2, 3].map(k => new THREE.Vector3().fromBufferAttribute(q, c * 4 + k)), A = v[1].clone().sub(v[0]), C = v[2].clone().sub(v[0]), n = C.clone().cross(A).normalize();
      if (n.y > .9) fc = {o: v[0], A, C}; } }   // the one card lying flat: the dresser's
    if (fc) { const WB = (632 + 802) / 2 / 802, FADE = 3.5, la = fc.A.length(), d = new THREE.Vector3();   // middle of the white strip below the photo (atlas cell 660 x 802, photo ends at 632)
      const shift = pt => { d.copy(pt).sub(fc.o); const u = d.dot(fc.A) / fc.A.lengthSq(), w = d.dot(fc.C) / fc.C.lengthSq(), out = Math.max(0, -u, u - 1) * la;
        if (out >= FADE || w >= WB || w < -.35) return null; const k = (1 - THREE.MathUtils.smoothstep(out, 0, FADE)) * (w < 0 ? 1 - THREE.MathUtils.smoothstep(-w, 0, .35) : 1);
        return k > 0 ? fc.C.clone().multiplyScalar((WB - w) * k) : null; };
      const ctr = new THREE.Vector3();
      for (const g of stemG) { const P = g.attributes.position, ring = (g.parameters && g.parameters.radialSegments || 0) + 1; if (ring < 2) continue;
        for (let r0 = 0; r0 + ring <= P.count; r0 += ring) { ctr.set(0, 0, 0); for (let k = 0; k < ring; k++) ctr.add(d.fromBufferAttribute(P, r0 + k)); ctr.multiplyScalar(1 / ring);
          const sv = shift(ctr); if (sv) for (let k = 0; k < ring; k++) P.setXYZ(r0 + k, P.getX(r0 + k) + sv.x, P.getY(r0 + k) + sv.y, P.getZ(r0 + k) + sv.z); }
        P.needsUpdate = true; }
      for (const m of leafM) { const b = new THREE.Vector3().setFromMatrixPosition(m), sv = shift(b); if (sv) m.setPosition(b.add(sv)); } } }
  { const pf = window.__rrPolFront, cards = [];
    if (pf) { const q = pf.geometry.attributes.position; for (let c = 0; c < q.count / 4; c++) { const v = [0, 1, 2, 3].map(k => new THREE.Vector3().fromBufferAttribute(q, c * 4 + k)), A = v[1].clone().sub(v[0]), C = v[2].clone().sub(v[0]); cards.push({o: v[0], A, C, n: C.clone().cross(A).normalize()}); } }
    const CLEAR = .04, RAMP = 1.6, ctr = new THREE.Vector3(), d = new THREE.Vector3();
    for (const g of stemG) { const P = g.attributes.position, ring = (g.parameters && g.parameters.radialSegments || 0) + 1; if (ring < 2) continue;
      for (let r0 = 0; r0 + ring <= P.count; r0 += ring) {
        for (const cd of cards) { let minD = Infinity; ctr.set(0, 0, 0);
          for (let k = 0; k < ring; k++) { d.fromBufferAttribute(P, r0 + k); ctr.add(d); minD = Math.min(minD, d.sub(cd.o).dot(cd.n)); }
          ctr.multiplyScalar(1 / ring); d.copy(ctr).sub(cd.o);
          const u = d.dot(cd.A) / cd.A.lengthSq(), w = d.dot(cd.C) / cd.C.lengthSq(), out = Math.max(0, -u * cd.A.length(), (u - 1) * cd.A.length(), -w * cd.C.length(), (w - 1) * cd.C.length());
          if (out >= RAMP || minD >= CLEAR || minD < (out > 0 ? -.3 : -1.2)) continue;   // inside the card: always lifted on top; beside it: only where it is about to touch
          const lift = (CLEAR - minD) * (1 - THREE.MathUtils.smoothstep(out, 0, RAMP));
          for (let k = 0; k < ring; k++) P.setXYZ(r0 + k, P.getX(r0 + k) + cd.n.x * lift, P.getY(r0 + k) + cd.n.y * lift, P.getZ(r0 + k) + cd.n.z * lift); } }
      P.needsUpdate = true; } }
  { scene.updateMatrixWorld(true);
    const vb = new THREE.Box3(); for (const g of stemG) { g.computeBoundingBox(); vb.union(g.boundingBox); } for (const m of leafM) vb.expandByPoint(new THREE.Vector3().setFromMatrixPosition(m)); vb.expandByScalar(6);
    const OB = [], pf = window.__rrPolFront, t0 = new THREE.Vector3(), t1 = new THREE.Vector3();
    scene.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o === pf || !o.geometry || !o.geometry.attributes.position) return;
      const mt = [].concat(o.material)[0]; if (!mt || (mt.transparent && mt.opacity < .5) || mt.transmission > 0) return;
      const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); const wb = g.boundingBox.clone().applyMatrix4(o.matrixWorld); if (!wb.intersectsBox(vb)) return;
      const sz = wb.getSize(new THREE.Vector3()); if (!/Box/.test(g.type) && Math.max(sz.x, sz.y, sz.z) > 30) return;
      const e = o.matrixWorld, u = [0, 1, 2].map(k => new THREE.Vector3().setFromMatrixColumn(e, k)), sc = u.map(v => v.length()); u.forEach(v => v.normalize());
      const lh = g.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(.5);
      OB.push({c: g.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(e), u, h: [lh.x * sc[0], lh.y * sc[1], lh.z * sc[2]]}); });
    let photo = null;
    if (pf) { pf.updateMatrixWorld(true); const q = pf.geometry.attributes.position;
      for (let c = 0; c < q.count / 4; c++) { const v = [0, 1, 2, 3].map(k => new THREE.Vector3().fromBufferAttribute(q, c * 4 + k).applyMatrix4(pf.matrixWorld)), A = v[1].clone().sub(v[0]), C = v[2].clone().sub(v[0]), n = C.clone().cross(A).normalize();
        const ctr = v[0].clone().addScaledVector(A, .5).addScaledVector(C, .5);
        OB.push({c: ctr.clone().addScaledVector(n, -.045), u: [A.clone().normalize(), C.clone().normalize(), n], h: [A.length() / 2, C.length() / 2, .045]});
        if (n.y > .9) photo = {c: v[0].clone().addScaledVector(A, 330 / 660).addScaledVector(C, 336 / 802).addScaledVector(n, 1.6), u: [A.clone().normalize(), C.clone().normalize(), n], h: [A.length() * 296 / 660, C.length() * 296 / 802, 1.6], axes: [0, 1]}; } }
    // the push that takes point q (radius r) out of box b; a segment a-b that goes right through a thin box along one axis is moved round it instead
    const out = (q, r, b, a0, a1) => { t0.copy(q).sub(b.c); const d = b.u.map(v => t0.dot(v)); for (let k = 0; k < 3; k++) if (Math.abs(d[k]) >= b.h[k] + r) return null;
      let ax = -1, pen = Infinity; const skip = [false, false, false];
      if (a0) { t0.copy(a0).sub(b.c); t1.copy(a1).sub(b.c); for (let k = 0; k < 3; k++) { const x = t0.dot(b.u[k]), y = t1.dot(b.u[k]); if (x * y < 0 && Math.abs(x) > b.h[k] && Math.abs(y) > b.h[k]) skip[k] = true; } if (skip.every(Boolean)) skip.fill(false); }
      for (const k of (b.axes || [0, 1, 2])) { if (skip[k]) continue; const pk = b.h[k] + r - Math.abs(d[k]); if (pk < pen) { pen = pk; ax = k; } }
      return ax < 0 ? null : b.u[ax].clone().multiplyScalar((d[ax] < 0 ? -1 : 1) * (pen + .001)); };
    const worst = (q, r, list, a0, a1) => { let best = null; for (const b of list) { const v = out(q, r, b, a0, a1); if (v && (!best || v.lengthSq() > best.lengthSq())) best = v; } return best; };
    const inside = (q, b) => { t0.copy(q).sub(b.c); return b.u.every((v, k) => Math.abs(t0.dot(v)) < b.h[k] - .5); };   // deep inside: the pot a vine grows from
    // leaves first (a leaf carries the end of its stalk with it), then every stem
    const lp = lg.attributes.position, NV = lp.count, COLS = 7, petioles = stemG.filter(g => g.parameters && g.parameters.tubularSegments === 3 && g.parameters.radialSegments === 4);
    const LOB = photo ? OB.concat([photo]) : OB, wv = []; for (let i = 0; i < NV; i++) wv.push(new THREE.Vector3());
    leafHit = (pos, m) => { for (let i = 0; i < NV; i++) wv[i].fromBufferAttribute(pos, i).applyMatrix4(m);
      let best = null; const take = v => { if (v && (!best || v.lengthSq() > best.lengthSq())) best = v; };
      for (let i = 0; i < NV; i++) { take(worst(wv[i], .03, LOB));
        for (const j of [i + 1, i + COLS]) { if (j >= NV || (j === i + 1 && (i + 1) % COLS === 0)) continue; for (const f of [.25, .5, .75]) take(worst(t1.copy(wv[i]).lerp(wv[j], f).clone(), .03, LOB, wv[i], wv[j])); } }
      return best; };
    leafM.forEach((m, li) => { const T = new THREE.Vector3(), m0 = m.clone();
      const hit = () => leafHit(lp, m);
      let best = null;
      for (let it = 0; it < 8; it++) { best = hit(); if (!best) break; m.setPosition(new THREE.Vector3().setFromMatrixPosition(m).add(best)); T.add(best); }
      if (best) {   // caught between two surfaces (a drawer reveal): step it straight out toward the room instead
        m.copy(m0); T.set(0, 0, 0); const step = V(0, .25, 1).normalize().multiplyScalar(.1);
        for (let it = 0; it < 60 && hit(); it++) { m.setPosition(new THREE.Vector3().setFromMatrixPosition(m).add(step)); T.add(step); } }
      const pg = petioles[li]; if (pg && T.lengthSq() > 0) { const P = pg.attributes.position, ring = 5, nr = P.count / ring; for (let r0 = 0; r0 < nr; r0++) for (let k = 0; k < ring; k++) { const i = r0 * ring + k; P.setXYZ(i, P.getX(i) + T.x * r0 / (nr - 1), P.getY(i) + T.y * r0 / (nr - 1), P.getZ(i) + T.z * r0 / (nr - 1)); } P.needsUpdate = true; } });
    for (const g of stemG) { const P = g.attributes.position, ring = (g.parameters && g.parameters.radialSegments || 0) + 1; if (ring < 2) continue;
      const rad = (g.parameters.radius || .1) + .03, nr = P.count / ring, C = [];
      const centers = () => { C.length = 0; for (let r0 = 0; r0 < nr; r0++) { const c = new THREE.Vector3(); for (let k = 0; k < ring; k++) c.add(t0.fromBufferAttribute(P, r0 * ring + k)); C.push(c.multiplyScalar(1 / ring)); } };
      centers(); const main = g.parameters.tubularSegments > 3, list = main ? OB.filter(b => !inside(C[0], b)) : OB, rooted = list.length < OB.length;   // a vine that grows from the pot keeps its start there
      for (let it = 0; it < 10; it++) { const push = C.map(c => worst(c, rad, list)); let any = false;
        for (let i = 0; i + 1 < nr; i++) for (const f of [.2, .4, .6, .8]) { const v = worst(C[i].clone().lerp(C[i + 1], f), rad, list, C[i], C[i + 1]); if (!v) continue;
          for (const j of [i, i + 1]) if (!push[j] || push[j].lengthSq() < v.lengthSq()) push[j] = v; }
        const sm = C.map((c, i) => { let best = null; for (let j = Math.max(0, i - 3); j <= Math.min(nr - 1, i + 3); j++) if (push[j]) { const v = push[j].clone().multiplyScalar(1 - Math.abs(i - j) / 4); if (!best || v.lengthSq() > best.lengthSq()) best = v; } return best; });
        if (rooted) sm[0] = null;   // the first ring stays in the pot
        for (let i = 0; i < nr; i++) if (sm[i]) { any = true; for (let k = 0; k < ring; k++) { const q = i * ring + k; P.setXYZ(q, P.getX(q) + sm[i].x, P.getY(q) + sm[i].y, P.getZ(q) + sm[i].z); } }
        if (!any) break; P.needsUpdate = true; centers(); }
    } }
  { const sg = mergeGeometries(stemG.map(g => g.deleteAttribute('uv') && g)); DECOR.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({color: '#557a2e', roughness: .6}))); }
  // Every leaf gets its own blade: size, width, fold, droop, twist, sideways sweep and a wavy edge. Each one is tried against everything
  // the vines keep clear of, and eased back toward the plain blade (which is known to fit) until it touches nothing. The stalks stay put.
  { let seed = 77; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, span = (a, b) => a + (b - a) * rnd(), lp = lg.attributes.position, NV = lp.count, blades = [], sets = [[], []], q = new THREE.Vector3();
    leafM.forEach((m, li) => { const old = leafV[li], art = rnd() < .42 ? 0 : rnd() < .5 ? 1 : rnd() < .62 ? 2 : 3;
      const size = span(.8, 1.16), wide = span(.82, 1.12), fold = span(-.16, .3), droop = span(-.14, .34), twist = span(-.7, .7), sweep = span(-.16, .16), wave = span(.01, .05), ph = rnd() * 6.3, wn = span(6, 10);
      const g = lg.clone(), P = g.attributes.position;
      const shape = k => { for (let i = 0; i < NV; i++) { const x0 = lp.getX(i), y = lp.getY(i), z0 = lp.getZ(i), S = 1 + (size - 1) * k, a = twist * k * y * y;
          let x = x0 * (1 + (wide - 1) * k), z = z0 - Math.abs(x0) * fold * k - y * y * droop * k + Math.sin(y * wn + ph + (x0 < 0 ? 2 : 0)) * wave * k * Math.min(1, Math.abs(x0) * 3);
          const zc = -y * y * (.28 + droop * k), dz = z - zc, c = Math.cos(a), sn = Math.sin(a); z = zc + dz * c + x * sn; x = x * c - dz * sn + sweep * k * y * y;
          P.setXYZ(i, x * S, y * S * (1 - Math.abs(droop) * k * .12), z * S); } };
      // the glass lid swings through everything right of x = -23 above the deck: no leaf may reach into it
      const inLid = () => { for (let i = 0; i < NV; i++) { q.fromBufferAttribute(P, i).applyMatrix4(m); if (q.x > -23.35 && q.y > 21.5 && q.z < 56) return true; } return false; };
      let fits = false; for (const k of [1, .75, .5, .25, 0]) { shape(k); if ((fits = !(leafHit && leafHit(P, m)) && !inLid())) break; }
      if (!fits && inLid()) {   // turn it on its stalk, away from the lid (and make it smaller if that is not enough)
        const m0 = m.clone(), o = new THREE.Vector3().setFromMatrixPosition(m), turn = new THREE.Matrix4(), T = new THREE.Vector3();
        search: for (const sc of [1, .85, .7, .55]) for (const a of [.2, .4, .6, .8, 1, 1.2, 1.5]) for (const ax of [V(0, 0, -1), V(0, 1, 0), V(0, -1, 0), V(0, .7, -.7), V(0, -.7, -.7)]) {
          turn.makeRotationAxis(ax.normalize(), a); m.copy(m0).setPosition(0, 0, 0).premultiply(turn).scale(T.set(sc, sc, sc)).setPosition(o);
          for (const k of [1, .5, 0]) { shape(k); if ((fits = !leafHit(P, m) && !inLid())) break search; } }
        if (!fits) console.warn('leaf still in the way of the lid', li); }
      const U = g.attributes.uv; for (let i = 0; i < NV; i++) U.setXY(i, (art % 2 + U.getX(i)) / 2, 1 - ((art >> 1) + 1 - U.getY(i)) / 2);
      g.applyMatrix4(m); g.computeVertexNormals(); const mid = new THREE.Vector3().fromBufferAttribute(g.attributes.position, 38), r = new THREE.Vector3().setFromMatrixColumn(m, 0).length() * .42;
      for (const i of [3, 35, 38, 41, 73]) DECOR.userData.pts.push(new THREE.Vector3().fromBufferAttribute(g.attributes.position, i));
      blades.push({g, mid, r, li}); sets[old].push(g); });
    // leaves shade the leaves behind them: how much of the room's light each point loses to the blades in front of and above it
    const L = V(-.25, .6, .76).normalize(), c = new THREE.Color();
    for (const b of blades) { const P = b.g.attributes.position, col = new Float32Array(NV * 3), near = blades.filter(o => o !== b && o.mid.distanceTo(b.mid) < 14 && q.copy(o.mid).sub(b.mid).dot(L) > -b.r);
      c.copy(leafC[b.li]); { const k = 1.12 + .3 * rnd(), w = span(-.07, .07); c.r *= k * (1 + w); c.g *= k; c.b *= k * (1 - w); }
      for (let i = 0; i < NV; i++) { let open = 1; for (const o of near) { q.fromBufferAttribute(P, i).negate().add(o.mid); const t = q.dot(L); if (t < .15) continue; const d = Math.sqrt(Math.max(0, q.lengthSq() - t * t)), spread = o.r * .7 + t * .25; open *= 1 - .6 * (1 - THREE.MathUtils.smoothstep(d, spread * .45, spread * 1.3)) * Math.min(1, o.r * o.r * 1.6 / (spread * spread)); }
        open = .3 + .7 * open; col[i * 3] = c.r * open; col[i * 3 + 1] = c.g * open; col[i * 3 + 2] = c.b * open; }
      b.g.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    const map = new THREE.CanvasTexture(leafAtlas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = maxAniso;
    const mat = new THREE.MeshStandardMaterial({map, bumpMap: new THREE.CanvasTexture(leafBump), bumpScale: 1.4, alphaTest: .5, side: THREE.DoubleSide, roughness: .56, vertexColors: true, envMapIntensity: .8});
    for (const set of sets) if (set.length) { const leaves = new THREE.Mesh(mergeGeometries(set), mat); leaves.castShadow = leaves.receiveShadow = true; leaves.userData.live = true; leaves.raycast = () => {}; DECOR.add(leaves); } }   // two meshes: the baked room counts the room's pieces in order
  curlCards(window.__rrPolFront);   // after the vines: they are routed over the flat cards
  // --- Leo's ukulele case: black faux-croc, leaning on the dresser's right side, its edge to the room (one mesh, no metal or stitching) ---
  { const sh = new THREE.Shape(), P = [[0, 0], [12.5, 1], [14, 9], [12, 17], [10, 23], [11, 30], [9.5, 37], [5, 40], [4.5, 58], [6, 61], [5.5, 68], [0, 69.5]];
    sh.moveTo(0, 0); sh.splineThru([...P.slice(1).map(([x, y]) => new THREE.Vector2(x, y)), ...P.slice().reverse().slice(1).map(([x, y]) => new THREE.Vector2(-x, y))]);
    const geo = new THREE.ExtrudeGeometry(sh, {depth: 7, bevelEnabled: true, bevelThickness: 1.6, bevelSize: 1.3, bevelSegments: 3, curveSegments: 6, steps: 1}); geo.translate(0, 0, -3.5);
    const cv = document.createElement('canvas'); cv.width = cv.height = 512; { const x = cv.getContext('2d'); x.fillStyle = '#101011'; x.fillRect(0, 0, 512, 512);
      for (let j = 0; j < 900; j++) { const cx0 = R() * 512, cy0 = R() * 512, w = 10 + R() * 16, hh = 8 + R() * 12; x.fillStyle = `rgba(${40 + R() * 30},${40 + R() * 30},${44 + R() * 30},.55)`; x.beginPath(); x.ellipse(cx0, cy0, w / 2, hh / 2, R() * .5, 0, 7); x.fill(); x.strokeStyle = 'rgba(0,0,0,.9)'; x.lineWidth = 2.2; x.stroke(); } }
    const bump = new THREE.CanvasTexture(cv); bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(.06, .06);
    const caseM = new THREE.MeshPhysicalMaterial({color: '#2a2a2e', roughness: .34, clearcoat: .9, clearcoatRoughness: .28, bumpMap: bump, bumpScale: 2.2, roughnessMap: bump});
    const hnd = new THREE.TorusGeometry(3.6, .7, 8, 16, Math.PI).rotateY(Math.PI / 2).rotateZ(Math.PI / 2).translate(12.4, 20, 0);
    const g0 = geo.toNonIndexed(); g0.deleteAttribute('uv'); const g1 = hnd.toNonIndexed(); g1.deleteAttribute('uv');
    const uke = new THREE.Mesh(mergeGeometries([g0, g1]), caseM); uke.scale.set(1, 1.12, 1);
    uke.rotation.set(0, -Math.PI / 2 - .05, 0); uke.rotateX(.13); uke.position.set(46.4 + 5.3 + 10.2, -65.5 + 1.4, TZ + 6); DECOR.add(uke);
    uke.updateMatrixWorld(true); SOLID.push(new THREE.Box3().setFromObject(uke)); }
  DECOR.userData.solid = SOLID; }
photoPass();
// Leo's own deck and speakers are a lighter, browner walnut than the dresser and shelf (his pick, Dec 18): only they get it
{ const done = new Map(), LIGHT_WALNUT = new THREE.Color(1.7, 2.0, 2.4);
  TT.traverse(o => { if (!o.isMesh) return; const m = o.material; if (!m || Array.isArray(m) || !m.map || !m.map.userData || !m.map.userData.wood) return;
    if (!done.has(m)) { const c = m.clone(); c.color = m.color.clone().multiply(LIGHT_WALNUT); done.set(m, c); } o.material = done.get(m); }); }
lightPreset(lightName);
Object.assign(window.recordRoom, {setLighting: n => { if (n === 'auto') { autoLight = true; try { localStorage.setItem('rr-lighting', 'auto'); } catch (e) {} lightPreset(autoMode()); } else { autoLight = false; lightPreset(n, true); } },
  lighting: () => autoLight ? 'auto' : lightWant || lightName, lightingNow: () => lightName, lightings: () => Object.entries(LIGHTS).map(([id, L]) => ({id, name: L.name})).concat([{id: 'auto', name: 'Automatic (time of day)'}])});
// while Automatic is on, the room changes mode when the hour comes round (never in the middle of a move), and on coming back to the app
{ const tick = () => { if (autoLight && !busy && document.visibilityState === 'visible' && autoMode() !== lightName) lightPreset(autoMode()); };
  setInterval(tick, 30000); document.addEventListener('visibilitychange', () => setTimeout(tick, 600)); }
// test hooks for tools/bake and checks in the browser console: development, ?debug and ?bake=export only
if (DEBUG) {
window.__rrCanvasMB = () => { let px = 0; for (const w of window.__cv || []) { const c = w.deref(); if (c) px += c.width * c.height; } return px; };
window.__rr = {spine: i => { const r = R[i]; const v = r.mesh.localToWorld(new THREE.Vector3(0, r.size * .25, r.size / 2)); v.project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, idx: id => R.findIndex(r => r.id === id), playRow: (side, k) => playTrack(cur, {side, k}), covers: () => R.filter(r => r.img).length, light: lightPreset, discTex: id => discCanvas(R.find(r => r.id === id), 0).toDataURL(), back: id => backCanvas(R.find(r => r.id === id)).toDataURL(), rowXY: i => { const r = cur, q = r.backRows[i], u = (q.x0 + q.x1) / 2, v = (q.y0 + q.y1) / 2; const pt = new THREE.Vector3(-r.th / 2, (.5 - v) * r.size, (u - .5) * r.size); r.mesh.localToWorld(pt); pt.project(camera); return [(pt.x + 1) / 2 * innerWidth, (1 - pt.y) / 2 * innerHeight]; }, curXY: () => { const v = cur.mesh.position.clone(); v.project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, curtains: () => curtains(), slow: k => { M = k; }, mats: () => ({acrylic, discM, sheenMat, renderer, discG, sheen, sheenB, scene}), armScreen: () => { const v = new THREE.Vector3(); armHit.getWorldPosition(v); v.project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, state: () => ({phase, busy, playing, motorOn, cueUp, rpm, view: viewName, ms: cur && cur.ms}), screen: kind => { const o = kind === 'arm' ? armHit : kind === 'settings' ? setHit : hits.find(h => h.userData.kind === kind); const v = new THREE.Vector3(); o.getWorldPosition(v); v.project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, rec: i => { const v = R[i].mesh.position.clone(); v.project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, disc: () => ({x: discG.position.x, spin: discM.rotation.y, side: cur && cur.side}), skip: () => { if (cur) cur.ms = sideEnd(cur) - 1500; }, stylus: () => [cur && cur.k, cur && cur.ms, armTheta, stylusR(armTheta)], restXY: () => { const th = ARM_REST, v = new THREE.Vector3(PIV.x - (L - 3) * Math.cos(th), PIV.y + 3.4, PIV.z + (L - 3) * Math.sin(th)).add(TT.position); v.project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, platterXY: f => { const R0 = 15.2 * (cur.z === 1 ? 1 : cur.z > .7 ? .83 : .58), rr = lerp(R0 * .93, Math.max(5.6, R0 * .44), f); const th = thetaFor(rr); const v = new THREE.Vector3(PIV.x - (L - 3) * Math.cos(th), PIV.y + 3.4, PIV.z + (L - 3) * Math.sin(th)).add(TT.position); v.project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, zoom: () => zoomHalf, lifted: () => lifted && lifted.id};
// test hook: does the disc pass through a sleeve wall, or a moving sleeve through a shelved one?
{ const inv = new THREE.Matrix4(), q = new THREE.Vector3();
  const inside = (r, p, sh = .02) => { inv.copy(r.mesh.matrixWorld).invert(); q.copy(p).applyMatrix4(inv); return Math.abs(q.x) < r.th / 2 - sh && Math.abs(q.y) < r.size / 2 - sh && Math.abs(q.z) < r.size / 2 - sh; };
  window.__rr.clip = () => {
    const out = [];
    if (cur && discG.visible) {
      const n = new THREE.Vector3(0, 1, 0).transformDirection(discM.matrixWorld), sn = new THREE.Vector3(1, 0, 0).transformDirection(cur.mesh.matrixWorld);
      if (Math.abs(n.dot(sn)) < .995) { const k = discM.scale.x; for (let a = 0; a < 6.28; a += .2) for (const rr of [15.2 * k, 10 * k, 5 * k]) for (const y of [-.15, .15]) { q.set(Math.cos(a) * rr / k, y, Math.sin(a) * rr / k).applyMatrix4(discM.matrixWorld); if (inside(cur, q.clone())) { out.push('disc-in-sleeve'); a = 9; break; } } }
    }
    for (const m of R.filter(r => r.mesh.position.distanceTo(r.home) > .5 || r === cur)) for (const o of R) { if (o === m || o.out) continue;
      const g = m.mesh.geometry; g.computeBoundingBox(); const b = g.boundingBox;
      for (const x of [b.min.x, 0, b.max.x]) for (const y of [b.min.y, 0, b.max.y]) for (const z of [b.min.z, 0, b.max.z]) { const p = new THREE.Vector3(x * .98, y * .98, z * .98).applyMatrix4(m.mesh.matrixWorld); if (inside(o, p)) { out.push(m.id + '>' + o.id); break; } } }
    // decor: no vine or leaf point inside a moving record or the disc; the camera never inside a decor solid or near a leaf
    const P = DECOR.userData.pts || [];
    for (const m of R.filter(r => r.mesh.position.distanceTo(r.home) > .5 || r === cur)) for (const p of P) if (inside(m, p, 0)) { out.push(m.id + '>decor'); break; }
    if (cur && discG.visible) { inv.copy(discM.matrixWorld).invert(); const k = discM.scale.x; for (const p of P) { q.copy(p).applyMatrix4(inv); if (Math.hypot(q.x, q.z) < 15.2 && Math.abs(q.y) < .6 / k) { out.push('disc>decor'); break; } } }
    for (const p of P) if (p.distanceTo(camera.position) < camera.near + 2) { out.push('camera>decor'); break; }
    for (const B of DECOR.userData.solid || []) if (B.containsPoint(camera.position)) { out.push('camera>solid'); break; }
    return [...new Set(out)];
  };
  // does anything in the room cut through the sleeve right now? a dense grid of lines across its middle plane
  window.__rr.sweep = () => { if (!cur) return []; const r = cur, m = r.mesh, hit = new Set(), rc = new THREE.Raycaster(), others = [];
    scene.traverse(o => { if (o.isMesh && o !== m && o.visible && !(o.geometry && o.geometry.type === 'PlaneGeometry' && o === wall)) others.push(o); });
    const h = r.size / 2 * .97, N = 24;
    for (let i = 0; i <= N; i++) { const t = -h + 2 * h * i / N;
      for (const [a, b] of [[[0, t, -h], [0, t, h]], [[0, -h, t], [0, h, t]]]) { const A = new THREE.Vector3(...a).applyMatrix4(m.matrixWorld), B = new THREE.Vector3(...b).applyMatrix4(m.matrixWorld), d = B.clone().sub(A), len = d.length();
        rc.set(A, d.normalize()); rc.far = len; for (const x of rc.intersectObjects(others, false)) { const w = new THREE.Vector3(); x.object.getWorldPosition(w); hit.add((x.object.geometry.type || '') + '@' + w.x.toFixed(0) + ',' + w.y.toFixed(0) + ',' + w.z.toFixed(0)); } } }
    return [...hit]; };
  window.__rr.away = () => R.filter(r => r.mesh.position.distanceTo(r.home) > .3).map(r => r.id);
  window.__rr.restOverlap = () => { const out = []; for (const m of R) for (const o of R) { if (o === m) continue; const g = m.mesh.geometry; g.computeBoundingBox(); const b = g.boundingBox; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, 0, b.max.y]) for (const z of [b.min.z, 0, b.max.z]) { const p = new THREE.Vector3(x * .98, y * .98, z * .98).applyMatrix4(m.mesh.matrixWorld); if (inside(o, p, 0)) out.push(m.id + '>' + o.id); } } return [...new Set(out)]; };
}
}

if (/[?&]bake=export/.test(location.search)) {
  window.__rrDev = {scene, THREE, R, renderer, camera, KEYS, LIGHTS, lightPreset, key, hemi, fill, spot, lamp, lighting: () => lightName};
  import('./bake-export.js').then(m => { window.__rrBake = m; });
}

const BUILD_ID = 'd2f6903e';   // fixed per build: a new build always fetches bake.json fresh, and offline the copy on the device still matches
window.__rrBakeState = 'loading';
// a file that fails on a weak connection is asked for again (after half a second, then two) before the room gives up on its baked light
const again = async (f, waits = [500, 2000]) => { for (;;) { try { return await f(); } catch (e) { if (!waits.length) throw e; await new Promise(r => setTimeout(r, waits.shift())); } } };
window.__rrBakeReady = (async () => {
  if (/[?&](bake=|shadows=live)/.test(location.search)) { window.__rrBakeState = 'live'; return; }
  const base = import.meta.env.BASE_URL + 'bake/';
  try {
    const info = await again(async () => (await fetch(base + 'bake.json?b=' + BUILD_ID, {cache: 'no-cache'})).json()), v = '?v=' + info.fingerprint + (info.rev ? '.' + info.rev : '');   // versioned: a bake kept from an older visit is never used
    const BR = await import('./bake-runtime.js');
    scene.updateMatrixWorld(true);
    const all = BR.roomMeshes(scene, R);
    const sigOf = i => { const m = all[i]; if (!m) return null; const g = m.geometry; m.updateWorldMatrix(true, false); const e = m.matrixWorld.elements; return [g && g.attributes.position ? g.attributes.position.count : 0].concat([0, 5, 10, 12, 13, 14].map(k => +e[k].toFixed(3))); };
    const sig = window.__rrBakeSig = info.static.map(sigOf);
    const bad = info.sig ? info.static.filter((i, n) => { const a = sig[n], x = info.sig[n]; return !a || !x || a[0] !== x[0] || a.some((v, k) => k && Math.abs(v - x[k]) > .04); }) : [];
    const unsafe = info.static.filter(i => !all[i] || [].concat(all[i].material).some(m => !m || m.transparent || m.transmission > 0 || m.metalness > .5 || m.alphaTest > 0) || all[i].isInstancedMesh || all[i].userData.live);
    const same = info.sig ? !bad.length : BR.fingerprint(all, info.static) === info.fingerprint;
    if (!same || unsafe.length) { const name = i => i + ':' + (all[i] ? (all[i].name || all[i].geometry.type.replace('Geometry', '')) + '@' + all[i].matrixWorld.elements.slice(12, 15).map(v => v.toFixed(1)).join(',') : 'missing');
      console.warn('baked light skipped: the room changed since the bake'); window.__rrBakeState = 'live (bake mismatch ' + (bad.length ? 'moved ' + bad.slice(0, 3).map(name).join(' ') : unsafe.length ? 'not fixed ' + unsafe.slice(0, 3).map(name).join(' ') : info.fingerprint + ' vs ' + BR.fingerprint(all, info.static)) + ')'; return; }
    const [{GLTFLoader}, gl] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), null]);
    const tl = new THREE.TextureLoader(), maps = {}, ready = {};
    const lm = n => maps[n] || (maps[n] = again(() => tl.loadAsync(base + 'lm-' + n + '.png' + v)).then(t => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.channel = 1; t.anisotropy = 4; renderer.initTexture(t); ready[n] = t; return t; }, e => { delete maps[n]; throw e; }));
    const [g, first] = await Promise.all([again(() => new GLTFLoader().loadAsync(base + 'room.glb' + v)), lm(lightName)]);
    const src = BR.keyMaterials(all, info.static), mats = [], root = new THREE.Group(); root.name = 'baked';
    g.scene.updateMatrixWorld(true);
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      const key = o.name.replace(/[._]\d+$/, ''), sm = src.get(key);
      let map = null;
      if (sm && sm.map) { map = sm.map.clone(); map.offset.set(0, 0); map.repeat.set(1, 1); map.rotation = 0; map.center.set(0, 0); map.matrixAutoUpdate = true; for (const P of Object.values(PHOTOS)) if (P.all.includes(sm.map)) P.all.push(map); }
      const m = new THREE.MeshBasicMaterial({map, vertexColors: !!o.geometry.attributes.color, color: new THREE.Color(4, 4, 4),   // colours were stored at a quarter
        lightMap: first, lightMapIntensity: Math.PI * info.presets[lightName].scale, side: THREE.DoubleSide});
      mats.push(m);
      const mesh = new THREE.Mesh(o.geometry, m); mesh.applyMatrix4(o.matrixWorld); mesh.name = 'baked-' + key; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); root.add(mesh);
    });
    if (!mats.length) return;
    { const mk = speedKnob.children[3], c = mk.getWorldPosition(new THREE.Vector3()), k = speedKnob.getWorldPosition(new THREE.Vector3()), a0 = speedKnob.rotation.y, found = [];   // the pointer on the speed knob is baked too: its few corners turn with the knob
      const near = new THREE.Matrix4().copy(mk.matrixWorld).invert(), q = new THREE.Vector3();
      root.traverse(o => { const P = o.isMesh && o.geometry.attributes.position; if (!P) return; for (let i = 0; i < P.count; i++) { q.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); if (q.distanceTo(c) > .6) continue; const w = q.clone(); q.applyMatrix4(near); if (Math.abs(q.x) < .07 && Math.abs(q.y) < .035 && Math.abs(q.z) < .385) found.push([o, P, i, w, new THREE.Matrix4().copy(o.matrixWorld).invert()]); } });
      turnMark = a => { for (const [, P, i, w, inv] of found) { q.copy(w).sub(k).applyAxisAngle(Y_AX, a - a0).add(k).applyMatrix4(inv); P.setXYZ(i, q.x, q.y, q.z); const B = P.data || P, n = P.data ? P.data.stride : 3; B.addUpdateRange(i * n + (P.offset || 0), 3); P.needsUpdate = true; } }; }   // only those corners are sent to the graphics chip
    for (const i of info.static) all[i].visible = false;   // still there for taps (the raycaster ignores visibility)
    scene.add(root);
    SHADOWS = false; renderer.shadowMap.enabled = false; gtao.enabled = false;
    scene.traverse(o => { if (o.isLight && o.shadow) { o.castShadow = false; o.shadow.dispose(); } if (o.isMesh) for (const m of [].concat(o.material)) if (m) m.needsUpdate = true; });
    const lidGlass = [];
    // clear glass without the refraction pass: refraction redraws the whole room a second time every frame
    scene.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) if (m && m.transmission > 0) { const edge = m.thickness > 1; m.transmission = 0; m.transparent = true; m.depthWrite = false; m.opacity = edge ? .45 : .2; m.userData.flatGlass = edge ? .38 : .115; m.needsUpdate = true; lidGlass.push(m); } });
    const tintLid = () => { for (const m of lidGlass) m.color.copy(acrylic.attenuationColor).multiplyScalar(m.userData.flatGlass); };   // the light mode's lid tint (LID table) carries over
    tintLid();
    // the Polaroids: baked light on the curled cards, and their soft shadows
    const cards = bakeCards(window.__rrPolFront, root, first, Math.PI * info.presets[lightName].scale); if (cards) mats.push(...cards.materials);
    const lightCards = () => { if (!cards) return; const d = new THREE.Vector3(), main = lamp.visible ? lamp : key; if (lamp.visible) d.copy(lamp.position); else for (const k of KEYS) d.addScaledVector(k.position, 1 / KEYS.length);
      cards.relight(d.sub(key.target.position).normalize(), main.color, lightName === 'evening' ? .3 : .5); };
    lightCards();
    // the soft shadows of the two face-out sleeves on the wall. They are not in the bake, because those sleeves come and go: each one is a
    // single quad, cast from where the light is, that follows its sleeve and fades as the sleeve comes away from the wall
    { const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), im = x.createImageData(S, S), PAD = .1, sm = THREE.MathUtils.smoothstep;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const u = (i + .5) / S, v = (j + .5) / S; im.data[(j * S + i) * 4 + 3] = 255 * sm(Math.min(u, 1 - u), 0, PAD * 2 / (1 + PAD * 2)) * sm(v, 0, PAD * 2 / (1 + PAD)); }
      x.putImageData(im, 0, 0); const tx = new THREE.CanvasTexture(c), a = new THREE.Vector3(), l = new THREE.Vector3(), sun = new THREE.Vector3(), WALL = -23.98;
      const quads = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}));
        m.name = 'sleeve-shadow'; m.renderOrder = -2; m.frustumCulled = false; m.raycast = () => {}; m.visible = false; root.add(m); return m; });
      const DEEP = {daylight: .5, evening: .72, sun: .66, studio: .6};
      faceShade = () => { const at = R.filter(r => r.face);
        quads.forEach((m, k) => { const r = at[k], g = r && r.mesh; if (!r) { m.visible = false; return; }
          const away = Math.max(0, g.position.z - r.home.z) + Math.abs(g.position.y - r.home.y) + Math.abs(g.position.x - r.home.x), o = r.onEasel ? 0 : DEEP[lightName] * (1 - sm(away, .5, 14));
          if (!(m.visible = o > .01)) return; m.material.opacity = o;
          const key1 = lightName + g.position.x + '/' + g.position.y + '/' + g.position.z + '/' + r.size; if (m.userData.at === key1) return; m.userData.at = key1;
          sun.set(0, 0, 0); if (!lamp.visible) { for (const K of KEYS) sun.addScaledVector(K.position, 1 / KEYS.length); sun.sub(key.target.position); }
          g.updateMatrixWorld(); const h = r.size / 2, P = m.geometry.attributes.position;
          for (let i = 0; i < 4; i++) { a.set(0, i < 2 ? h * (1 + PAD * 2) : -h, (i % 2 ? -1 : 1) * h * (1 + PAD * 2)).applyMatrix4(g.matrixWorld);   // the sleeve's own plane, a little wider for the soft edge
            if (lamp.visible) l.copy(lamp.position).sub(a); else l.copy(sun); a.addScaledVector(l, -Math.max(0, a.z - WALL) / l.z); P.setXYZ(i, a.x, Math.max(a.y, ROWB[0] - .5), WALL); }   // never below the ledge the sleeve stands on
          P.needsUpdate = true; }); }; }
    const set = n => { for (const m of mats) { m.lightMap = ready[n]; m.lightMapIntensity = Math.PI * info.presets[n].scale; } };
    // the baked room and everything lit live (arm, records, exposure) change mode in the same frame: the new lightmap goes on first, so the reflections lp0 captures are of the new light too
    const lp0 = lightPreset, turn = (n, save) => { lightWant = null; set(n); lp0(n, save); tintLid(); lightCards(); };
    lightPreset = (n, save) => { if (!LIGHTS[n] || !info.presets[n]) return; if (ready[n]) return turn(n, save);
      lightWant = n; lm(n).then(() => { if (lightWant === n) turn(n, save); }, () => { if (lightWant === n) lightWant = null; }); };
    if (!ready[lightName]) lightPreset(lightName); else set(lightName);   // the mode may have changed while the room was loading
    window.__rrBakeState = 'baked';
    window.__rrBaked = {meshes: root.children.length, hidden: info.static.length, mats, set};
    // the light of the other modes is kept on the device too, once and quietly, one file at a time: without a connection, a mode that was
    // never used here (the evening lamp of Automatic, say) dropped the room back to slow live light
    setTimeout(async () => { try { if (navigator.serviceWorker.controller) for (const n in info.presets) { const u = base + 'lm-' + n + '.png' + v; if (!ready[n] && !await caches.match(u)) await (await fetch(u)).blob(); } } catch (e) {} }, 20000);
  } catch (e) { console.warn('baked light skipped', e); window.__rrBakeState = 'live (bake failed)'; }
})();
