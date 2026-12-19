// Release check: the built app must use its baked lighting. Fails (exit 1) on any bake mismatch, so a room change that
// would drop the app back to slow live shadows can never be deployed. Needs the built app served on 127.0.0.1:4173.
// Cases: first open; evening light with In My Mind + Abbey Road face-out; an iPad Home Screen app with a record removed
// and one added. Each page must report window.__rrBakeState === 'baked'.
const {chromium} = require('playwright');
const URL = process.argv[2] || 'http://127.0.0.1:4173/';
const UA = 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const cases = [
  ['first open', {}, {}],
  ['evening, In My Mind + Abbey Road', {}, {'rr-lighting': 'evening', 'rr-favorites': '["imm","abb"]'}],
  ['iPad app, one record removed, one added', {userAgent: UA, hasTouch: true, isMobile: true, viewport: {width: 1366, height: 1000}}, {'rr-lighting': 'auto', 'rr-collection': JSON.stringify({removed: ['rum'], added: [{id: 'sp_check', t: 'Check Album', a: 'Check Artist', sp: 'none', z: 1}]})}, true],
];
(async () => {
  const b = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']}); let ok = true;
  for (const [name, opt, ls, app] of cases) {
    const ctx = await b.newContext({viewport: {width: 1180, height: 820}, ...opt}); const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.route(/api\.spotify\.com|sdk\.scdn\.co|musicbrainz|coverartarchive/, r => r.abort());
    await p.addInitScript(([ls, app]) => { for (const k in ls) localStorage.setItem(k, ls[k]); if (app) Object.defineProperty(navigator, 'standalone', {get: () => true}); }, [ls, !!app]);
    let st = 'did not load';
    try { await p.goto(URL, {timeout: 240000}); await p.waitForFunction(() => document.body.classList.contains('ready'), null, {timeout: 600000}); await p.waitForTimeout(1000); st = await p.evaluate(() => window.__rrBakeState); } catch (e) { st = 'error: ' + e.message.split('\n')[0]; }
    const pass = st === 'baked' && !errs.length; ok = ok && pass;
    console.log((pass ? 'PASS ' : 'FAIL ') + name + ': ' + st + (errs.length ? ' errors: ' + errs.join(' | ') : ''));
    await ctx.close();
  }
  await b.close(); console.log(ok ? 'BAKE CHECK PASSED' : 'BAKE CHECK FAILED'); process.exit(ok ? 0 : 1);
})();
