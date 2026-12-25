// Things that go wrong on a real iPhone or iPad, and that the room has to survive. Each one here was a bug first.
// Run a part by itself: node tools/review/check.cjs mishaps touch
//   touch     a finger on the tone arm that iPadOS takes away, a resting palm, a side that ends under the finger
//   picture   the device takes the graphics memory back: the room opens again, and never goes round in circles
//   memory    the graphics memory the room needs on an iPad: too much, and iPadOS takes the picture away or reloads the app
const L = require('./lib.cjs');

const parts = {};
module.exports = (part, tools) => parts[part](tools);

const state = (p) => p.evaluate(() => ({ phase: __T.phase, busy: __T.busy, playing: __T.playing, side: __T.cur && __T.cur.side, view: __T.view }));
const run = (p, ms) => p.evaluate((ms) => __V.run(ms), ms);
const go = async (p, f, a) => {
  await p.evaluate(f, a);
  await p.evaluate(async () => {
    await __V.idle();
    await __V.run(200);
  });
};
const play = async (p, id = 'rum') => {
  await go(p, (id) => void __T.pull(__T.R.find((r) => r.id === id)), id);
  await go(p, () => void __T.takeOut());
  await go(p, () => void __T.armTap());
};

parts.touch = async ({ report, errs }) => {
  const p = await L.open({ size: 'ipadL' }),
    [W, H] = L.SIZES.ipadL,
    cdp = await p.ctx.newCDPSession(p);
  await play(p);
  const playing = (s) => s.phase === 'ready' && s.playing && !s.busy;
  const a = await p.evaluate(() => __V.at(new __T.THREE.Vector3(-14, 3.4, 0).applyMatrix4(__T.armLift.matrixWorld).toArray())).then((a) => [a[0] * W, a[1] * H]);
  const b = await p.evaluate(() => __rr.platterXY(0.5));
  const at = (i) => [a[0] + ((b[0] - a[0]) * i) / 6, a[1] + ((b[1] - a[1]) * i) / 6];

  // Control Center, a notification or the app switcher: real touches, through the browser's own input
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  await touch('touchStart', [at(0)]);
  for (let i = 1; i <= 4; i++) {
    await touch('touchMove', [at(i)]);
    await run(p, 60);
  }
  const held = await state(p);
  await touch('touchCancel', []);
  await run(p, 9000);
  let s = await state(p);
  report('a system gesture during an arm drag: the needle goes down and the room answers', held.busy && playing(s), [held, s]);

  // the rest needs two fingers with their own ends, so the touches are made by hand
  await p.evaluate(() => {
    HTMLCanvasElement.prototype.setPointerCapture = () => {};
  });
  const fire = (type, id, [x, y]) =>
    p.evaluate(
      ([type, id, x, y]) => document.getElementById('gl').dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', isPrimary: id !== 2, bubbles: true })),
      [type, id, x, y],
    );
  const palm = [W * 0.8, H * 0.9];
  for (const [end, name] of [
    ['pointercancel', 'a palm that iPadOS ignores'],
    ['pointerup', 'a second finger'],
  ]) {
    const from = await p.evaluate(() => __V.at(new __T.THREE.Vector3(-14, 3.4, 0).applyMatrix4(__T.armLift.matrixWorld).toArray())).then((a) => [a[0] * W, a[1] * H]);
    await fire('pointerdown', 1, from);
    for (let i = 2; i < 4; i++) {
      await fire('pointermove', 1, at(i));
      await run(p, 60);
    }
    await fire('pointerdown', 2, palm);
    await run(p, 100);
    await fire(end, 2, palm);
    await run(p, 2500);
    const mid = await state(p);
    await fire('pointermove', 1, at(5));
    await run(p, 60);
    await fire('pointerup', 1, at(5));
    await run(p, 9000);
    s = await state(p);
    report(name + ' during an arm drag: the needle waits for the finger on the arm', mid.busy && !mid.playing && playing(s), [mid, s]);
  }

  // the side ends just as a finger touches the arm: the record turns over undisturbed
  const from = await p.evaluate(() => __V.at(new __T.THREE.Vector3(-14, 3.4, 0).applyMatrix4(__T.armLift.matrixWorld).toArray())).then((a) => [a[0] * W, a[1] * H]);
  await fire('pointerdown', 1, from);
  await p.evaluate(() => {
    __T.cur.ms = __T.sideEnd(__T.cur) - 20;
  });
  await run(p, 400);
  const seen = [];
  for (let i = 1; i < 6; i++) {
    await fire('pointermove', 1, at(i));
    await run(p, 200);
  }
  await fire('pointerup', 1, at(5));
  for (let i = 0; i < 10; i++) {
    seen.push((await state(p)).phase);
    await run(p, 1500);
  }
  s = await state(p);
  report('the side ends under the finger: the record turns over undisturbed', seen.join().replace(/(\w+)(,\1)+/g, '$1') === 'flip,ready' && playing(s) && s.side === 1, [seen, s]);

  // a touch whose end never arrives must not swallow the taps after it
  await fire('pointerdown', 7, palm);
  await run(p, 200);
  await p.touchscreen.tap(W * 0.5, H * 0.04);
  await go(p, () => {});
  s = await state(p);
  report('a touch whose end never arrives: the next tap still counts', s.view === 'room', s);
  report('no page errors', !errs(p).length, errs(p));
  await p.b.close();
};

parts.picture = async ({ report, errs }) => {
  const p = await L.open({ size: 'phoneP' });
  const lose = () =>
    p.evaluate(() => {
      window.__before = true;
      __T.renderer.getContext().getExtension('WEBGL_lose_context').loseContext();
    });
  const look = (visible) =>
    p.evaluate((visible) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (visible ? 'visible' : 'hidden') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, visible);
  // the page may be on its way out while it is asked: that counts as gone
  const same = async (ms) => {
    await run(p, ms).catch(() => {});
    await p.waitForTimeout(1500);
    return p.evaluate(() => !!window.__before).catch(() => false);
  };
  const back = async () => {
    const came = await p.waitForFunction(() => !window.__before && document.body.classList.contains('ready'), null, { timeout: 45000 }).catch(() => null);
    if (!came) return 'never opened again';
    const s = await p.evaluate(() => ({ bake: window.__rrBakeState, lost: __T.renderer.getContext().isContextLost(), covers: __rr.covers() }));
    await L.hold(p);
    return s;
  };
  const whole = (s) => s.bake === 'baked' && !s.lost && s.covers > 0;
  const hint = () => p.evaluate(() => document.getElementById('hint').textContent);

  // in the background: nothing happens there, and the room opens again on return
  await look(false);
  await lose();
  const waited = await same(1000);
  await look(true);
  await run(p, 500).catch(() => {});
  let s = await back();
  report('picture lost in the background: the room opens again on return, whole', waited && whole(s), [waited, s]);
  if (!whole(s)) return p.b.close(); // the rest starts from a room that came back

  // again straight away: it says so and waits for a tap
  await lose();
  const stayed = await same(3000),
    said = await hint();
  if (stayed) await p.touchscreen.tap(200, 60);
  s = await back();
  report('lost again within a minute: it waits for a tap', stayed && /Tap to open/.test(said) && whole(s), [stayed, said, s]);

  // while a record plays: the music is not cut off
  await p.evaluate(() => sessionStorage.removeItem('rr-reopened'));
  await play(p);
  await lose();
  const on = await same(3000),
    st = on && (await state(p)),
    asks = await hint();
  if (on) await p.touchscreen.tap(200, 60);
  s = await back();
  report('lost while a record plays: it plays on until a tap', on && st.playing && /Tap to open/.test(asks) && whole(s), [on, st, asks, s]);
  report('no page errors', !errs(p).length, errs(p));
  await p.b.close();
};

// adds up every buffer and picture the room asks the graphics chip for, at the size of an 11 inch iPad
const countMemory = () => {
  const G = WebGL2RenderingContext.prototype,
    held = new Map(),
    bound = {};
  const M = (window.__mem = { now: 0, peak: 0 });
  let unit = 0,
    rb = null;
  const PER_PIXEL = { [0x881a]: 8, [0x8814]: 16, [0x81a5]: 2, [0x8229]: 1, [0x822b]: 2, [0x822d]: 2, [0x8cad]: 8 }; // everything else the room uses takes 4 bytes
  const drop = (k) => {
    M.now -= held.get(k) || 0;
    held.delete(k);
  };
  const hold = (k, bytes) => {
    drop(k);
    held.set(k, bytes);
    M.now += bytes;
    M.peak = Math.max(M.peak, M.now);
  };
  const after = (name, f) => {
    const o = G[name];
    G[name] = function (...a) {
      f(...a);
      return o.apply(this, a);
    };
  };
  const cube = (t) => t >= 0x8513 && t <= 0x851a;
  const tex = (t) => bound[unit + (cube(t) ? 'cube' : ':' + t)];
  after('activeTexture', (u) => (unit = u));
  after('bindTexture', (t, k) => (bound[unit + (cube(t) ? 'cube' : ':' + t)] = k));
  after('bindRenderbuffer', (_, k) => (rb = k));
  after('texStorage2D', (t, levels, f, w, h) => hold(tex(t), w * h * (PER_PIXEL[f] || 4) * (levels > 1 ? 4 / 3 : 1) * (cube(t) ? 6 : 1)));
  after('texImage2D', (t, level, f, ...a) => {
    const [w, h] = a.length > 3 ? a : [a[2] && a[2].width, a[2] && a[2].height];
    if (!level && w && tex(t)) hold(tex(t), w * h * (PER_PIXEL[f] || 4) * (cube(t) ? 6 : 1));
  });
  after('renderbufferStorage', (_, f, w, h) => hold(rb, w * h * (PER_PIXEL[f] || 4)));
  after('renderbufferStorageMultisample', (_, n, f, w, h) => hold(rb, n * w * h * (PER_PIXEL[f] || 4)));
  after('deleteTexture', drop);
  after('deleteRenderbuffer', drop);
};
parts.memory = async ({ report, errs }) => {
  // frames come quickly here, as on a real iPad, so whatever is drawn behind the loading card counts too
  const p = await L.open({ size: 'ipadL', dpr: 2, frameMs: 100, routes: (p) => p.addInitScript(countMemory) });
  const m = await p.evaluate(() => ({ baked: window.__rrBakeState, sharp: __T.renderer.getPixelRatio(), inUse: Math.round(__mem.now / 1048576), most: Math.round(__mem.peak / 1048576) }));
  report('graphics memory at iPad size, opening included: under 650 MB', m.baked === 'baked' && m.sharp === 2 && m.most > 300 && m.most < 650, m);
  console.log('     ' + JSON.stringify(m));
  report('no page errors', !errs(p).length, errs(p));
  await p.b.close();
};
