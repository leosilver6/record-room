// Opens the review build with a clock the check moves by hand (33 ms a frame, nothing drawn), so every frame of a motion can be
// looked at on a slow machine. Until the room is up, frames come only every 1.5 s, like a busy phone: a room that is still
// settling when its baked lighting is compared then falls back to live shadows, and the check sees it.
const {chromium} = require('playwright');
const UA = {ipad: 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1', iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'};
const SIZES = {ipadL: [1180, 820, 'ipad'], ipadP: [820, 1180, 'ipad'], phoneP: [393, 852, 'iphone'], phoneL: [852, 393, 'iphone'], desk: [1440, 900, null]};
exports.SIZES = SIZES;
// the clock is ours from here on. The room's next frame may still be on its way (up to 1.5 s): without it nothing would move
exports.hold = p => p.evaluate(async () => { const V = window.__V; V.freeze(); while (!V.raf.length) await new Promise(r => V.rt(r, 5)); await V.run(300); });
exports.open = async ({size = 'ipadL', dpr = 1, ls = {}, app = true, url = process.env.REVIEW_URL || 'http://127.0.0.1:4174/?debug', routes, frameMs = 1500} = {}) => {
  const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const [w, h, ua] = SIZES[size];
  const ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: dpr, ...(ua ? {userAgent: UA[ua], hasTouch: true, isMobile: true} : {})});
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') p.errs.push(m.type() + ': ' + m.text().slice(0, 200)); });
  await p.route(/api\.spotify\.com|sdk\.scdn\.co|musicbrainz|coverartarchive|accounts\.spotify/, r => r.abort()); if (routes) await routes(p);
  await p.addInitScript(([ls, app, frameMs]) => {
    if (!sessionStorage.__i) { sessionStorage.__i = 1; for (const k in ls) localStorage.setItem(k, ls[k]); }
    if (app) Object.defineProperty(navigator, 'standalone', {get: () => true});
    const rn = performance.now.bind(performance), rr = window.requestAnimationFrame.bind(window), rt = window.setTimeout.bind(window), rc = window.clearTimeout.bind(window);
    const V = window.__V = {on: false, t: 0, raf: [], tos: [], id: 1e9, rt};
    performance.now = () => V.on ? V.t : rn();
    window.requestAnimationFrame = f => { if (V.on) { V.raf.push(f); return 1; } if (!document.body || !document.body.classList.contains('ready')) return rt(() => V.on ? V.raf.push(f) : f(rn()), frameMs); return rr(t => V.on ? V.raf.push(f) : f(t)); };
    window.setTimeout = (f, d, ...a) => { if (V.on && d > 0) { V.tos.push({at: V.t + d, f, a, id: ++V.id}); return V.id; } return rt(f, d, ...a); };
    window.clearTimeout = id => { if (id > 1e9) V.tos = V.tos.filter(x => x.id !== id); else rc(id); };
    V.freeze = () => { const T = window.__T; V.t = rn(); V.on = true; T.composer.render = () => {}; };
    V.step = async (ms = 33.33) => { V.t += ms; const due = V.tos.filter(x => x.at <= V.t); V.tos = V.tos.filter(x => x.at > V.t); for (const x of due) x.f(...x.a); const q = V.raf; V.raf = []; for (const f of q) f(V.t); { const T = window.__T; T.scene.updateMatrixWorld(); T.camera.updateMatrixWorld(); } for (let i = 0; i < 12; i++) await null; await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); };
    V.run = async (ms, each) => { const n = Math.ceil(ms / 33.33); for (let i = 0; i < n; i++) { await V.step(); if (each) each(V.t); } };
    V.idle = async (each, max = 40000) => { let t0 = V.t; do { await V.step(); if (each) each(V.t); } while ((window.__T.busy || window.__T.tweens.length) && V.t - t0 < max); return V.t - t0; };
    V.at = v => { const T = window.__T, p = new T.THREE.Vector3(...v).project(T.camera); return [(p.x + 1) / 2, (1 - p.y) / 2]; };
  }, [ls, app, frameMs]);
  await p.goto(url, {timeout: 240000}); await p.waitForFunction(() => document.body.classList.contains('ready'), null, {timeout: 600000});
  await exports.hold(p);
  p.b = b; p.ctx = ctx; return p;
};
