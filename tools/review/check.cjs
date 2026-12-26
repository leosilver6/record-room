// The review in checks. Each part runs by itself: node tools/review/check.cjs room [records]|controls [size]|music [connect|sdk]|mishaps [part]
//   room      no invisible tap area is drawn (they left hard-edged patches on the wood), and through whole plays of four records
//             nothing passes through a sleeve and nothing jumps from one frame to the next
//   controls  every tap, drag, key and rotation, on one screen size (ipadL, ipadP, phoneP, phoneL, desk)
//   music     the needle and a small made-up Spotify stay together, and each move sends one command
//   mishaps   what goes wrong on a real iPhone or iPad, and that the room survives it (mishaps.cjs)
// Every part also fails if the room falls back to live shadows on a slow first open, or on any page error.
// Needs the review build: npx vite build -c tools/review/vite.config.js, served on 127.0.0.1:4174.
const L = require('./lib.cjs'),
  fs = require('fs'),
  path = require('path');
const [part, arg] = process.argv.slice(2);
let bad = 0;
const errs = (p) => p.errs.filter((e) => !/^warning|Failed to load/.test(e));
const report = (name, pass, info = '') => {
  if (!pass) bad++;
  console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass || info === '' ? '' : ': ' + (typeof info === 'string' ? info : JSON.stringify(info))));
};

async function room(ids = 'rum,fol,abb,su1') {
  const p = await L.open({ size: 'ipadL' });
  report('baked after a slow first open', (await p.evaluate(() => window.__rrBakeState)) === 'baked', await p.evaluate(() => window.__rrBakeState));
  const drawn = await p.evaluate(() => {
    const a = [];
    __T.scene.traverseVisible((o) => {
      const m = o.isMesh && [].concat(o.material)[0];
      if (m && m.visible !== false && m.transparent && m.opacity === 0)
        a.push(
          o.geometry.type +
            '@' +
            o
              .getWorldPosition(new __T.THREE.Vector3())
              .toArray()
              .map((x) => x.toFixed(0)),
        );
    });
    return a;
  });
  report('no invisible tap area is drawn', !drawn.length, drawn);
  await p.evaluate(fs.readFileSync(path.join(__dirname, 'motion.js'), 'utf8'));
  for (const id of ids.split(',')) {
    const r = await p.evaluate((id) => window.__motion(id), id);
    report(id + ': played, flipped and put back', r.done, r.phase);
    report(id + ': sharp back print let go on the shelf', r.sharp && !r.kept, [r.sharp, r.kept]);
    report(id + ': nothing passes through a sleeve or the lid', !r.hits.length, r.hits);
    report(id + ': nothing jumps', !r.jumps.length, r.jumps);
  }
  report('no page errors', !errs(p).length, errs(p));
  await p.b.close();
}

async function controls(size = 'ipadL') {
  const p = await L.open({ size }),
    ok = (n, v, x) => report(size + ' ' + n, v, x);
  ok('baked', (await p.evaluate(() => window.__rrBakeState)) === 'baked');
  const st = () =>
    p.evaluate(() => ({
      ph: __T.phase,
      v: __T.view,
      z: __T.zoomHalf,
      l: __T.lifted && __T.lifted.id,
      busy: __T.busy,
      cur: __T.cur && __T.cur.id,
      menu: !document.getElementById('menu').hidden,
    }));
  const idle = (x = 200) =>
    p.evaluate(async (x) => {
      await __V.idle();
      await __V.run(x);
    }, x);
  const [W, H] = L.SIZES[size];
  const tap = async (x, y) => {
    L.SIZES[size][2] ? await p.touchscreen.tap(x, y) : await p.mouse.click(x, y);
    await idle();
  };
  const xy = async (f) => {
    const a = await p.evaluate(f);
    return [a[0] * W, a[1] * H];
  };
  const xyRec = async (id) =>
    xy(
      `(()=>{const r=__T.R.find(r=>r.id==='${id}'),v=r.mesh.localToWorld(new __T.THREE.Vector3(r.face?r.th/2:0,r.face?0:r.size*.25,r.face?0:r.size/2));return __V.at(v.toArray())})()`,
    );
  const btn = () => p.evaluate(() => __V.at([-16.5, 19.5, 54.8])).then((a) => [a[0] * W, a[1] * H]);
  // settings
  await tap(...(await btn()));
  ok('settings opens from the deck button', (await st()).menu);
  for (const t of ['Music', 'Room', 'Records', 'Polaroids']) {
    await p.click(`#menu .tab[aria-label="${t}"]`);
    await p.waitForTimeout(500);
    const o = await p.evaluate(() => {
      const m = document.getElementById('menu').getBoundingClientRect(),
        bad = [];
      for (const e of document.querySelectorAll('#menu button, #menu h2, #menu p, #menu small')) {
        const r = e.getBoundingClientRect();
        if (r.width && (r.left < m.left - 1 || r.right > m.right + 1)) bad.push(e.textContent.slice(0, 20));
      }
      return bad;
    });
    ok('nothing runs off the side: ' + t, !o.length, o.join());
  }
  await tap(W / 2, 20);
  const s1 = await st();
  if (s1.menu) {
    await p.keyboard.press('Escape');
    await idle();
  }
  ok('Escape closes settings', !(await st()).menu);
  // shelf
  let s = await st();
  if (s.z === null) {
    await tap(...(await xyRec('rum')));
  }
  s = await st();
  ok('tap shelf zooms', s.z === 0 && !s.l, JSON.stringify(s));
  await tap(...(await xyRec('rum')));
  s = await st();
  ok('tap spine lifts that one', s.l === 'rum', s.l);
  await tap(...(await xyRec('pet')));
  s = await st();
  ok('tap another swaps', s.l === 'pet', s.l);
  await tap(W * 0.5, H * 0.06);
  s = await st();
  ok('tap off lowers, stays zoomed', !s.l && s.z === 0, JSON.stringify(s));
  await tap(W * 0.5, H * 0.06);
  s = await st();
  ok('tap off again steps back', s.z === null);
  await tap(...(await xyRec('rum')));
  await tap(...(await xyRec('rum')));
  await tap(...(await xyRec('rum')));
  s = await st();
  ok('pull', s.ph === 'sleeve' && s.cur === 'rum', JSON.stringify(s));
  await tap(W / 2, H / 2);
  s = await st();
  ok('disc out', s.ph === 'loaded' && s.v === 'close');
  const arm = () =>
    p
      .evaluate(() => {
        const v = new __T.THREE.Vector3(-14, 3.4, 0).applyMatrix4(__T.armLift.matrixWorld);
        return __V.at(v.toArray());
      })
      .then((a) => [a[0] * W, a[1] * H]);
  await tap(...(await arm()));
  s = await st();
  ok('needle down', s.ph === 'ready');
  // Escape with settings open must not put the record away
  await tap(...(await btn()));
  if ((await st()).menu) {
    await p.keyboard.press('Escape');
    await idle();
    s = await st();
    ok('Escape in settings keeps the record', s.cur === 'rum' && !s.menu, JSON.stringify(s));
  } else ok('settings while playing', false);
  const cue = () => p.evaluate(() => __V.at([20.6, 24.6, 35.3])).then((a) => [a[0] * W, a[1] * H]);
  await tap(...(await cue()));
  ok('cue lever lifts', await p.evaluate(() => __T.cueUp), JSON.stringify(await st()));
  await tap(...(await cue()));
  ok('cue lever lowers', !(await p.evaluate(() => __T.cueUp)));
  const empty = () => [W * 0.5, H * 0.04];
  await tap(...(await empty()));
  s = await st();
  ok('tap empty: room', s.v === 'room', s.v);
  await tap(...(await xy(`__V.at(__T.cur.mesh.position.toArray())`)));
  s = await st();
  ok('tap easel sleeve', s.v === 'easel');
  const row = await p.evaluate(() => __rr.rowXY(7));
  await tap(...row);
  s = await st();
  ok('tap a side B song', s.ph === 'ready' && (await p.evaluate(() => __T.cur.side)) === 1, JSON.stringify([s, await p.evaluate(() => [__T.cur.ms, __T.cur.backRows[7]])]));
  await tap(W * 0.5, H * 0.03);
  s = await st();
  ok('tap off the easel', s.v === 'room');
  await tap(W * 0.5, H * 0.03);
  s = await st();
  ok('tap room: close', s.v === 'close');
  // drag the needle
  const a = await arm(),
    b = await p.evaluate(() => __rr.platterXY(0.5));
  await p.mouse.move(...a);
  await p.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 6, a[1] + ((b[1] - a[1]) * i) / 6);
    await p.evaluate(() => __V.run(60));
  }
  await p.mouse.up();
  await idle();
  ok('drag needle', (await st()).ph === 'ready', JSON.stringify(await p.evaluate(() => [__T.cur.ms, __T.sideStart(__T.cur), __T.sideEnd(__T.cur)])));
  // rotate mid-move
  await p.evaluate(() => {
    __T.setView('room', 1700);
  });
  await p.evaluate(() => __V.run(600));
  await p.setViewportSize({ width: H, height: W });
  await p.evaluate(() => __V.run(3000));
  await p.setViewportSize({ width: W, height: H });
  await p.evaluate(() => __V.run(3000));
  await p.keyboard.press('Escape');
  await idle();
  s = await st();
  ok('Escape puts it back', s.ph === 'shelf', JSON.stringify(s));
  // a fast swipe
  const c1 = await xyRec('abg'),
    c2 = await xyRec('spb');
  await p.mouse.move(...c1);
  await p.mouse.down();
  for (let i = 1; i <= 20; i++) {
    await p.mouse.move(c1[0] + ((c2[0] - c1[0]) * i) / 20, c1[1]);
    await p.evaluate(() => __V.step(16));
  }
  await p.mouse.up();
  await idle(1500);
  const aw = await p.evaluate(() => __rr.away());
  ok('swipe leaves at most one out', aw.length <= 1, aw.join());
  await p.keyboard.press('Escape');
  await idle();
  await p.keyboard.press('1');
  await idle();
  s = await st();
  ok('key 1 takes the left favorite', s.cur === 'abb');
  for (const k of ['Enter', 'Enter']) (await p.keyboard.press(k), await idle());
  ok('keyboard to playing', (await st()).ph === 'ready');
  await p.keyboard.press('Escape');
  await idle();
  ok('no page errors', !errs(p).length, errs(p));
  await p.b.close();
}

async function music(mode = 'connect') {
  const exp = mode === 'connect'; // this one also starts with a token that has run out
  const fake = fs.readFileSync(path.join(__dirname, 'fake-spotify.js'), 'utf8');
  const p = await L.open({
    size: 'ipadL',
    ls: { 'rr-sp-token': JSON.stringify({ access: 'a0', refresh: 'r0', exp: exp ? 0 : 9e15, scope: 'streaming user-read-playback-state' }) },
    routes: async (p) => {
      await p.addInitScript(`window.__mode='${mode}';` + fake);
      await p.route(/sdk\.scdn\.co/, (r) => (mode === 'sdk' ? r.fulfill({ contentType: 'text/javascript', body: 'window.onSpotifyWebPlaybackSDKReady()' }) : r.abort()));
    },
  });
  const ok = (n, v, x) => report(mode + ' ' + n, v, x);
  const lg = () =>
    p.evaluate(() => {
      const l = __S.log.slice();
      __S.log.length = 0;
      return l;
    });
  const net = () =>
    p.evaluate(async () => {
      for (let i = 0; i < 6; i++) {
        await new Promise((r) => __V.rt(r, 15));
        await __V.step(33);
      }
    });
  const go = async (f, t = 0) => {
    await p.evaluate(f);
    await net();
    await p.evaluate(async (t) => {
      let k = 0;
      do {
        await __V.step();
        if (k++ % 6 === 0) await new Promise((r) => __V.rt(r, 1));
      } while (__T.busy || __T.tweens.length);
      for (let i = 0; i < t / 33; i++) {
        await __V.step();
        if (i % 6 === 0) await new Promise((r) => __V.rt(r, 1));
      }
    }, t);
    await net();
  };
  let l = await lg();
  ok('one token renewal, still signed in', l.filter((x) => /TOKEN/.test(x)).length === (exp ? 1 : 0) && (await p.evaluate(() => __T.sp.signedIn())), l);
  await go(() => {
    __T.pull(__T.R.find((r) => r.id === 'rum'));
  });
  await go(() => {
    __T.takeOut();
  });
  await go(() => {
    __T.armTap();
  }, 6000);
  l = await lg();
  const pl = l.filter((x) => /PUT \/play/.test(x));
  ok('needle down plays side A only, from the start', pl.length === 1 && /n=6 from=0 at=0/.test(pl[0]), l);
  let d = await p.evaluate(() => {
    __S.adv();
    return [__T.cur.ms, __S.i * 60000 + __S.pos, __S.playing];
  });
  ok('needle and music agree', Math.abs(d[0] - d[1]) < 1500 && d[2], d);
  await go(() => {
    __T.cueTap();
  }, 5000);
  d = await p.evaluate(() => [__S.playing, __T.cueUp, __T.cur.ms]);
  l = await lg();
  ok('cue lifted: music stops', mode === 'sdk' ? !d[0] : l.some((x) => /n=1|pause/.test(x)), [d, l]);
  const at = d[2];
  await go(() => {
    __T.cueTap();
  }, 5000);
  l = await lg();
  ok(
    'cue lowered: same place',
    l.some((x) => x.includes('PUT /play n=6') && Math.abs(+x.match(/at=(\d+)/)[1] - (at % 60000)) < 1500),
    [l, at],
  );
  await go(() => {
    __T.playTrack(__T.cur, { side: 1, k: 2 });
  }, 5000);
  l = await lg();
  const q = l.filter((x) => /PUT \/play n=[^1]/.test(x));
  ok('song 3 of side B: one command, right song', q.length === 1 && /n=6 from=2 at=0|n=6 from=2 at=[0-9] /.test(q[0]), l);
  d = await p.evaluate(() => {
    __S.adv();
    return [__T.cur.side, __T.cur.ms - 360000, __S.i * 60000 + __S.pos];
  });
  ok('needle agrees on side B', d[0] === 1 && Math.abs(d[1] - d[2]) < 1500, d);
  await go(() => {
    __S.adv();
    __S.i = 5;
    __S.pos = 57000;
  }, 24000);
  l = await lg();
  d = await p.evaluate(() => [__T.cur.side, __T.phase, __S.playing, __T.cur.ms]);
  ok('end of side B turns to side A and plays', d[0] === 0 && d[1] === 'ready' && d[2], [d, l]);
  await go(() => {
    __S.adv();
    __S.playing = false;
  }, 9000);
  d = await p.evaluate(() => [__T.cueUp, __T.playing]);
  ok('paused in Spotify: needle lifts', d[0] && !d[1], d);
  await go(() => {
    __S.adv();
    __S.playing = true;
    __S.at = performance.now();
  }, 9000);
  d = await p.evaluate(() => [__T.cueUp, __T.playing]);
  ok('play in Spotify: needle lowers', !d[0] && d[1], d);
  await go(() => {
    __S.adv();
    __S.i = 3;
    __S.pos = 1000;
  }, 9000);
  d = await p.evaluate(() => {
    __S.adv();
    return [__T.cur.ms, __S.i * 60000 + __S.pos];
  });
  ok('skip in Spotify: needle follows', Math.abs(d[0] - d[1]) < 3000, d);
  await lg();
  await go(() => {
    __T.putBack();
  }, 3000);
  d = await p.evaluate(() => [__S.playing, __S.q.length]);
  l = await lg();
  ok('put away: album stops', !d[0] || d[1] === 1, [d, l]);

  ok('no page errors', !errs(p).length, errs(p));
  await p.b.close();
}

const mishaps = (what) => require('./mishaps.cjs')(what, { report, errs });

({ room, controls, music, mishaps })[part](arg).then(
  () => {
    console.log(bad ? bad + ' FAILED' : 'PASSED');
    process.exit(bad ? 1 : 0);
  },
  (e) => {
    console.log('FAIL could not finish: ' + e.message.slice(0, 400));
    process.exit(1);
  },
);
