// Things that go wrong on a real iPhone or iPad, and that the room has to survive. Each one here was a bug first.
// Run a part by itself: node tools/review/check.cjs mishaps touch
//   touch     a finger on the tone arm that iPadOS takes away, a resting palm, a side that ends under the finger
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
