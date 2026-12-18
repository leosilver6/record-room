// Saves the room's fixed furniture and every lighting preset for Blender.
// Needs the built app served (npx vite preview --port 4173). Usage: node tools/bake/export.cjs <out dir>
// The room is played through once first (lift, pull, play, skip, lift, put back), so only what never moved is baked.
const {chromium} = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const out = process.argv[2] || 'bake-in'; fs.mkdirSync(out, {recursive: true});
  const b = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']});
  const p = await b.newPage({viewport: {width: 430, height: 860}}); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://127.0.0.1:4173/?bake=export', {timeout: 180000});
  await p.waitForFunction(() => !document.getElementById('load') && window.__rrBake, null, {timeout: 240000});
  await p.waitForTimeout(1500);
  await p.evaluate(() => { const d = window.__rrDev; window.__snap = window.__rrBake.snapshot(d.scene, d.R); setInterval(() => window.__rrBake.markMoved(d, window.__snap), 50); });
  const st = () => p.evaluate(() => __rr.state());
  const until = async (fn, ms = 120000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await st(); if (fn(s)) return s; await p.waitForTimeout(400); } return st(); };
  const k = await p.evaluate(() => __rr.idx('bew'));
  for (let n = 0; n < 5 && (await p.evaluate(() => __rr.lifted())) !== 'bew'; n++) { await p.mouse.click(...await p.evaluate(k => __rr.spine(k), k)); await p.waitForTimeout(2500); }
  await p.mouse.click(...await p.evaluate(k => __rr.rec(k), k)); await until(s => s.phase === 'sleeve' && !s.busy);
  await p.mouse.click(215, 430); await until(s => s.phase === 'loaded' && !s.busy);
  await p.mouse.click(...await p.evaluate(() => __rr.screen('arm'))); await until(s => s.phase === 'ready' && !s.busy);
  await p.waitForTimeout(3000); await p.evaluate(() => __rr.skip()); await p.waitForTimeout(6000); await until(s => !s.busy);
  await p.mouse.click(...await p.evaluate(() => __rr.screen('arm'))); await until(s => s.phase === 'loaded' && !s.busy);
  await p.keyboard.press('Escape'); let s = await until(s => s.phase === 'shelf' && !s.busy, 30000);
  if (s.phase !== 'shelf') { await p.keyboard.press('Escape'); await until(s => s.phase === 'shelf' && !s.busy); }
  await p.keyboard.press('Escape'); await p.waitForTimeout(3000);
  const res = await p.evaluate(async () => { const d = window.__rrDev, r = await window.__rrBake.run(d, window.__snap); let bin = ''; const u = r.glb; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return {b64: btoa(bin), meta: r.meta}; });
  fs.writeFileSync(path.join(out, 'room.glb'), Buffer.from(res.b64, 'base64'));
  fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(res.meta, null, 1));
  console.log('moved during play', await p.evaluate(() => window.__snap.filter(s => s.moved).length));
  console.log('static pieces', res.meta.static.length, 'groups', res.meta.keys.length, 'fingerprint', res.meta.fingerprint, 'errors', errs);
  await b.close();
})();
