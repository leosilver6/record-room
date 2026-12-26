// Things that go wrong on a real iPhone or iPad, and that the room has to survive. Each one here was a bug first.
// Run a part by itself: node tools/review/check.cjs mishaps touch
//   touch     a finger on the tone arm that iPadOS takes away, a resting palm, a side that ends under the finger
//   picture   the device takes the graphics memory back: the room opens again, and never goes round in circles
//   memory    the graphics memory the room needs on an iPad: too much, and iPadOS takes the picture away or reloads the app
//   spotify   the needle always stops the music, wherever it plays; one player in the page; one sign-in in two windows
//   settings  switches act at once, a refused copy says so, and a cover that did not arrive is asked for again
//   strip     the strip iPadOS shows under an app in a window has the color of the room's edge, and a Home Screen app grows to full height
//   offline   a silent connection or a failing server: the copy on the device opens, in every light
//   update    a new version arrives, whole or by half
const fs = require('fs'),
  http = require('http'),
  path = require('path');
const { chromium } = require('playwright');
const L = require('./lib.cjs');

const OPENING = 120000; // patience for the whole room to come up: about 12 s on a good machine, 40 s on GitHub's
const parts = {};
module.exports = async (part, tools) => {
  for (const k of part ? [part] : Object.keys(parts)) await parts[k](tools);
};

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
    const came = await p.waitForFunction(() => !window.__before && document.body.classList.contains('ready'), null, { timeout: OPENING }).catch(() => null);
    if (!came) return 'never opened again';
    const s = await p.evaluate(() => ({ bake: window.__rrBakeState, lost: __T.renderer.getContext().isContextLost(), covers: __rr.covers() }));
    await L.hold(p);
    return s;
  };
  const whole = (s) => s.bake === 'baked' && !s.lost && s.covers > 0;
  const hint = () => p.evaluate(() => (getComputedStyle(document.getElementById('gl')).visibility === 'hidden' ? '' : 'on top of a lost picture: ') + document.getElementById('hint').textContent);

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
  report('lost again within a minute: it waits for a tap', stayed && /^This device .* Tap to open/.test(said) && whole(s), [stayed, said, s]);

  // while a record plays: the music is not cut off
  await p.evaluate(() => sessionStorage.removeItem('rr-reopened'));
  await play(p);
  await lose();
  const on = await same(3000),
    st = on && (await state(p)),
    asks = await hint();
  if (on) await p.touchscreen.tap(200, 60);
  s = await back();
  report('lost while a record plays: it plays on until a tap', on && st.playing && /^This device .* Tap to open/.test(asks) && whole(s), [on, st, asks, s]);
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

// moves the clock while the made-up Spotify answers
const talk = async (p, f, ms = 0) => {
  await p.evaluate(f);
  await p.evaluate(async (ms) => {
    const step = async (k) => {
      await __V.step();
      if (k % 4 === 0) await new Promise((r) => __V.rt(r, 2));
    };
    let k = 0;
    do await step(k++);
    while (k < 12 || __T.busy || __T.tweens.length);
    for (let i = 0; i < ms / 33; i++) await step(i);
  }, ms);
};
const spotifyRoom = async (mode, script, more = '') => {
  const fake = fs.readFileSync(path.join(__dirname, 'fake-spotify.js'), 'utf8');
  return L.open({
    size: 'ipadL',
    ls: { 'rr-sp-token': JSON.stringify({ access: 'a0', refresh: 'r0', exp: 9e15, scope: 'streaming user-read-playback-state' }), 'rr-device': '"d1"', 'rr-set-tab': 'music' },
    routes: async (p) => {
      await p.addInitScript(`window.__mode='${mode}';` + fake + more);
      await p.route(/sdk\.scdn\.co/, script || ((r) => r.fulfill({ contentType: 'text/javascript', body: 'window.onSpotifyWebPlaybackSDKReady()' })));
    },
  });
};
// what is heard: Record Room plays a silent track in the Spotify app while the needle is up, which does not count
const heard = (p) =>
  p.evaluate(() => {
    __S.adv();
    return { music: __S.playing && !/0XycH5D4znCfJIBeYt3upG/.test(__S.q[__S.i].uri), on: __S.dev, players: __S.players.map((x) => x.id + (x.up ? '' : ' closed')), needle: __T.playing, side: __T.cur && __T.cur.side, signedIn: __T.sp.signedIn() };
  });
const needleDown = async (p, id = 'rum') => {
  await p.evaluate((id) => void __T.pull(__T.R.find((r) => r.id === id)), id);
  await talk(p, () => {});
  await talk(p, () => void __T.takeOut());
  await talk(p, () => void __T.armTap(), 9000);
};
const cue = (p, ms = 9000) => talk(p, () => void __T.cueTap(), ms);
const settings = async (p, ...names) => {
  await p.evaluate(() => window.recordRoom.openSettings());
  for (const n of names) await p.click(`#menu .pane button:text-is("${n}")`);
  await p.click('#menu .x');
};

parts.spotify = async ({ report, errs }) => {
  let asked = 0;
  const p = await spotifyRoom('sdk', (r) => (++asked === 1 ? r.abort() : r.fulfill({ contentType: 'text/javascript', body: 'window.onSpotifyWebPlaybackSDKReady()' })));
  await needleDown(p);
  let h = await heard(p);
  report('the player did not download at first: the next record plays in the page', h.music && h.on === 'web', [asked, h]);

  await settings(p, 'Here');
  await talk(p, () => {}, 3000);
  await cue(p);
  h = await heard(p);
  report('Here, when it is Here already: still one player, and the needle stops it', !h.music && h.players.length === 1, h);

  await p.evaluate(() => void (__S.webDead = true));
  await cue(p);
  const went = await heard(p);
  await cue(p);
  h = await heard(p);
  report('the page did not start in time and the Spotify app took over: the needle stops it there', went.music && went.on === 'd1' && !h.music, [went, h]);

  await p.evaluate(() => void ((__S.webDead = false), (__S.readyIn = 1500)));
  await settings(p, 'Spotify app', 'Here', 'Spotify app');
  await p.waitForTimeout(300);
  await talk(p, () => {}, 4000);
  const left = await p.evaluate(() => ({ here: __T.sp.status().inPage, up: __S.players.filter((x) => x.up).length }));
  report('Here, then the Spotify app straight after: no player stays behind in the page', !left.here && !left.up, left);

  await cue(p);
  const app = await heard(p);
  await settings(p, 'Here');
  await talk(p, () => {}, 4000);
  await cue(p);
  h = await heard(p);
  report('moved to Here while the Spotify app plays: the needle stops it there', app.music && app.on === 'd1' && !h.music, [app, h]);

  await cue(p);
  const on = await heard(p);
  await settings(p, 'Disconnect');
  await talk(p, () => {}, 2000);
  h = await heard(p);
  report('Disconnect while the page plays: the music stops', on.music && on.on.startsWith('web') && !h.music && !h.signedIn, [on, h]);
  report('no page errors', !errs(p).length, errs(p));
  await p.b.close();

  // a second room: the Spotify app plays, and every album has one song
  const q = await spotifyRoom('connect', (r) => r.abort(), '__S.songs = 1;');
  // two hours on, another window has renewed the sign-in: its refresh token has replaced ours
  const kept = await q.evaluate(async () => {
    const now = Date.now;
    Date.now = () => 9e15 + 1;
    __S.refresh = 'r7';
    localStorage.setItem('rr-sp-token', JSON.stringify({ access: 'a7', refresh: 'r7', exp: 9.1e15, scope: 'streaming' }));
    await __T.sp.refreshDevices();
    Date.now = now;
    return { signedIn: __T.sp.signedIn(), stored: JSON.parse(localStorage.getItem('rr-sp-token')), log: __S.log.filter((x) => /TOKEN/.test(x)) };
  });
  report('the sign-in was renewed in another window: both stay signed in', kept.signedIn && !!kept.stored && kept.stored.refresh === 'r7', kept);

  await needleDown(q, 'imm');
  await q.evaluate(() => {
    __S.adv();
    __S.pos = 58000;
    __T.cur.ms = 58000;
    __S.log.length = 0;
  });
  const sides = [];
  for (let i = 0; i < 12; i++) {
    await talk(q, () => {}, 2000);
    sides.push((await heard(q)).side);
  }
  h = await heard(q);
  const orders = await q.evaluate(() => __S.log.filter((x) => /PUT/.test(x)));
  report('a single with one song: it starts again without turning over', sides.every((x) => x === 0) && h.music && orders.length <= 2, [sides.join(''), h, orders]);

  await settings(q, 'Disconnect');
  await talk(q, () => {}, 2000);
  h = await heard(q);
  report('Disconnect while the Spotify app plays: the music stops', !h.music && !h.signedIn, h);
  report('no page errors', !errs(q).length, errs(q));
  await q.b.close();
};

parts.settings = async ({ report, errs }) => {
  const added = [
    { id: 'sp_busy', t: 'Busy Album', a: 'Someone', sp: 'busy', z: 1 },
    { id: 'sp_quiet', t: 'Quiet Album', a: 'Someone', sp: 'quiet', z: 1 },
  ];
  const json = (r, status, body) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  const p = await L.open({
    size: 'phoneP',
    app: false,
    ls: { 'rr-collection': JSON.stringify({ removed: [], added }), 'rr-sp-token': JSON.stringify({ access: 'a0', refresh: 'r0', exp: 9e15, scope: 'streaming' }), 'rr-set-tab': 'room' },
    routes: async (p) => {
      await p.route(/musicbrainz/, (r) => (/Busy/.test(r.request().url()) ? json(r, 503, { error: 'busy' }) : json(r, 200, { 'release-groups': [{ id: 'g1' }] })));
      await p.addInitScript(() => {
        window.__locks = [];
        const request = async () => {
          const l = new EventTarget();
          l.on = true;
          l.release = async () => {
            l.on = false;
            l.dispatchEvent(new Event('release'));
          };
          __locks.push(l);
          return l;
        };
        Object.defineProperty(navigator, 'wakeLock', { value: { request } });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('NotAllowedError')) } });
      });
    },
  });
  // MusicBrainz was busy for one record, and the picture of the other did not arrive: neither means "no cover"
  let kept = {};
  for (let i = 0; i < 40 && !('sp_quiet' in kept); i++) {
    await p.waitForTimeout(150);
    await run(p, 300);
    kept = JSON.parse((await p.evaluate(() => localStorage.getItem('rr-caa'))) || '{}');
  }
  await p.waitForTimeout(300);
  kept = JSON.parse((await p.evaluate(() => localStorage.getItem('rr-caa'))) || '{}');
  report('a cover that did not arrive is asked for again next time', !('sp_busy' in kept) && /g1/.test(kept.sp_quiet), kept);

  const awake = () => p.evaluate(() => __locks.filter((l) => l.on).length);
  await play(p);
  const seen = [await awake()];
  await p.evaluate(() => window.recordRoom.openSettings());
  for (let i = 0; i < 2; i++) {
    await p.click('#awk');
    seen.push(await awake());
  }
  // on, and off again before the first answer came
  await p.evaluate(() => (document.getElementById('awk').click(), document.getElementById('awk').click(), document.getElementById('awk').click()));
  seen.push(await awake());
  report('keep the screen on: the switch acts at once', seen.join() === '1,0,1,0', seen);

  await p.click('#menu .tab[aria-label="Music"]');
  await p.click('#menu .pane button:text-is("Copy for the app")');
  report('a refused copy says so', await p.locator('#menu .pane button:text-is("Could not copy")').count());
  report('no page errors', !errs(p).length, errs(p));
  await p.b.close();
};

// real frames here: the color is read from the picture itself
parts.strip = async ({ report }) => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const c = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const p = await c.newPage();
  await p.route(
    (u) => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol),
    (r) => r.abort(),
  );
  await p.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  await p.goto(process.env.REVIEW_URL || 'http://127.0.0.1:4174/?debug');
  await p.waitForFunction(() => document.body.classList.contains('ready'), null, { timeout: OPENING, polling: 200 });
  for (const light of ['daylight', 'evening']) {
    if (light !== 'daylight') await p.evaluate((l) => window.recordRoom.setLighting(l), light);
    await p.waitForTimeout(4000);
    const edge = await p.evaluate(async (png) => {
      const im = new Image();
      im.src = 'data:image/png;base64,' + png;
      await im.decode();
      const x = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }).getContext('2d');
      x.drawImage(im, 0, 0);
      const d = x.getImageData((im.width * 0.1) | 0, im.height - 3, (im.width * 0.8) | 0, 1).data,
        sum = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k] / (d.length / 4);
      return { room: sum.map(Math.round), strip: getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number) };
    }, (await p.screenshot()).toString('base64'));
    report(light + ": the strip has the color of the room's edge", edge.room.every((v, i) => Math.abs(v - edge.strip[i]) <= 6), edge);
  }
  // iPadOS 26 opens the app one status bar too short, and lets it grow when the page is as tall as the whole screen. This browser
  // never opens short, so the full height is put in by hand: 32 px more than the window
  const full = 852 + 32;
  const page = await p.evaluate((full) => {
    const rule = [...document.styleSheets].flatMap((s) => [...s.cssRules]).find((r) => r.media && /standalone/.test(r.media.mediaText) && /lvh/.test(r.cssText));
    if (!rule) return null;
    const css = [...rule.cssRules].map((r) => r.cssText).join('').replace(/100lvh/g, full + 'px');
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    return [document.documentElement, document.body].map((e) => e.getBoundingClientRect().height);
  }, full);
  report('the Home Screen page is as tall as the whole screen, also in a window that opened too short', !!page && page.every((h) => h === full), page);
  await p.setViewportSize({ width: 393, height: full });
  await p.waitForTimeout(1500);
  const grown = await p.evaluate(() => {
    const c = document.getElementById('gl'), r = c.getBoundingClientRect();
    return { window: innerHeight, top: r.top, bottom: r.bottom, stretched: Math.abs(c.width / c.height - r.width / r.height) > 0.01 };
  });
  report('the room fills the window once it has grown', grown.window === full && grown.top <= 0 && grown.bottom >= full && !grown.stretched, grown);
  await b.close();
};

// the review build on a server that can go silent, fail, or bring a new version (same app, other page and script name)
const server = (dir) => {
  const TYPE = { html: 'text/html', js: 'text/javascript', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', glb: 'model/gltf-binary', webmanifest: 'application/manifest+json' };
  const script = fs.readdirSync(path.join(dir, 'assets')).find((f) => /^index-.*\.js$/.test(f));
  const s = { mode: 'ok', fresh: false };
  const web = http.createServer((q, r) => {
    const f = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html').replace('index-NEW.js', script);
    if (s.mode === 'silent') return;
    if (s.mode === 'gone' || (s.mode === 'half' && f.startsWith('/assets/'))) return q.socket.destroy();
    const file = path.join(dir, f),
      there = file.startsWith(dir) && fs.existsSync(file) && s.mode !== 'error';
    // like GitHub Pages. The script also varies with a header that only the page sends: the worker has to find it by its address alone
    const Vary = f.endsWith(script) ? 'Accept-Encoding, Accept' : 'Accept-Encoding';
    r.writeHead(there ? 200 : s.mode === 'error' ? 503 : 404, { 'Content-Type': (there && TYPE[f.split('.').pop()]) || 'text/html', 'Cache-Control': 'max-age=600', Vary });
    if (!there) return r.end('Service Unavailable');
    const body = fs.readFileSync(file);
    r.end(s.fresh && f === '/index.html' ? String(body).replace(script, 'index-NEW.js').replace('<body', '<body data-version="new"') : body);
  });
  s.close = () => (web.closeAllConnections(), web.close());
  return new Promise((up) => web.listen(0, '127.0.0.1', () => up(Object.assign(s, { url: `http://127.0.0.1:${web.address().port}/` }))));
};
// Record Room already on the device: opened twice on a good connection
const onDevice = async () => {
  const s = await server(path.resolve(process.env.REVIEW_DIR || path.join(__dirname, '../../dist-review')));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const c = await b.newContext({ viewport: { width: 300, height: 200 } });
  await c.route(
    (u) => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol),
    (r) => r.abort(),
  );
  await c.addInitScript(() => {
    const raf = requestAnimationFrame.bind(window), // a frame now and then is enough here
      later = setTimeout.bind(window);
    window.requestAnimationFrame = (f) => later(() => raf(f), 400);
    window.setTimeout = (f, ms, ...a) => later(f, ms === 20000 ? 200 : ms, ...a); // the other light modes: fetched at once
  });
  const open = async (mode, fresh = false) => {
    Object.assign(s, { mode, fresh });
    const p = await c.newPage(),
      t0 = Date.now();
    const page = await p.goto(s.url, { waitUntil: 'commit', timeout: 15000 }).then(
      () => (Date.now() - t0) / 1000,
      () => null,
    );
    const up = async (ms = OPENING) => page !== null && !!(await p.waitForFunction(() => document.body && document.body.classList.contains('ready'), null, { timeout: ms, polling: 200 }).catch(() => null));
    return { p, page, up, about: () => p.evaluate(() => ({ version: document.body.dataset.version || 'old', bake: window.__rrBakeState })) };
  };
  const visit = async (mode, fresh, ms) => {
    const v = await open(mode, fresh),
      up = await v.up(ms),
      a = up ? await v.about() : {};
    await v.p.close();
    return { page: v.page, up, ...a };
  };
  const whole = (v, version = 'old') => v.up && v.bake === 'baked' && v.version === version;

  // the first visit puts the worker in place; another site on the same address has a cache of its own
  const first = await open('ok');
  await first.p.evaluate(async () => {
    await (await caches.open('another-site')).put('/x', new Response('theirs'));
    await caches.open('record-room-v1');
    await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => (navigator.serviceWorker.oncontrollerchange = r));
  });
  await first.p.close();
  const second = await open('ok');
  await second.up();
  const close = async () => {
    await b.close();
    s.close();
  };
  return { c, second, visit, whole, close };
};
parts.offline = async ({ report }) => {
  const { second, visit, whole, close } = await onDevice();
  const names = await second.p.evaluate(() => caches.keys());
  report('the worker clears its own older copies, and no other site', names.includes('another-site') && !names.includes('record-room-v1'), names);
  let lights = [];
  for (let i = 0; i < 100 && lights.length < 4; i++) {
    lights = await second.p.evaluate(async () => (await (await caches.open('record-room-v2')).keys()).map((r) => r.url.match(/lm-(\w+)\.png/)).flatMap((m) => (m ? [m[1]] : [])));
    await second.p.waitForTimeout(300);
  }
  report('the light of every mode is kept on the device', lights.length === 4, lights);
  await second.p.close();

  let v = await visit('error');
  report('the server answers with an error: the room opens from the device', whole(v), v);
  v = await visit('silent');
  report('a silent connection: the page is there within 6 s, and the room is whole', whole(v) && v.page < 6, v);
  await close();
};
parts.update = async ({ report }) => {
  const { c, second, visit, whole, close } = await onDevice();
  await second.p.close();
  let v = await visit('half', true, 3000); // without its script this page cannot open: no need to wait for it
  const after = await visit('gone');
  report('half a new version arrived: without a connection the older one still opens, whole', !v.up && whole(after), [v, after]);
  // the worker starts afresh, as it does a while after the app was closed
  const w = await c.newPage(),
    dev = await c.newCDPSession(w);
  await dev.send('ServiceWorker.enable');
  await dev.send('ServiceWorker.stopAllWorkers');
  await w.close();
  v = await visit('ok', true);
  const kept = await visit('gone');
  report('a new version arrives on a good connection, and is the one kept', whole(v, 'new') && whole(kept, 'new'), [v, kept]);
  await close();
};
