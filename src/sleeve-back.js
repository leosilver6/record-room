// The print on the back of a sleeve: title, artist, side A and side B, and the small line at the foot.
// Everything is laid out in units of a 512 square, whatever the size of the canvas behind it.
const GARAMOND = {f: '"Sleeve Garamond","Hoefler Text",Baskerville,Georgia,serif', k: 1.13, track: 0},   // k: old-style letters are small for their size
  FRANKLIN = {f: '"Sleeve Franklin","Helvetica Neue",Helvetica,Arial,sans-serif', k: .94, track: -.02},
  JOST = {f: '"Sleeve Jost",Futura,"Avenir Next","Helvetica Neue",Arial,sans-serif', k: 1.04, track: -.01};
const FACE_OF = {mtb: FRANKLIN, frw: FRANKLIN, dgh: FRANKLIN, '52s': FRANKLIN, abb: FRANKLIN, pet: FRANKLIN, amk: FRANKLIN, wwf: FRANKLIN, bft: FRANKLIN, ibd: FRANKLIN,
  abg: JOST, lll: JOST, sum: JOST, su1: JOST, phb: JOST, imm: JOST, unj: JOST};   // every other built-in record is set in the old-style serif
const builtSerif = new Set(['rum', 'fol', 'bew', 'a30', 'ell', 'cro', 'atl', 'spb', 'eag', 'bee', 'mot']);
const faceOf = r => FACE_OF[r.id] || (builtSerif.has(r.id) ? GARAMOND : [GARAMOND, FRANKLIN, JOST][[...r.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 3]);

// ---------- colours: the cover's own, moved only as far as the print needs to be read easily ----------
const rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const lumOf = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
export function backColours(bgHex, accHex) {
  const DARK = [24, 22, 20], LIGHT = [246, 242, 232]; let bg = rgb(bgHex);
  const ink = contrast(bg, DARK) > contrast(bg, LIGHT) ? DARK : LIGHT, to = ink === DARK ? 255 : 0;
  for (let i = 0; i < 12 && contrast(bg, ink) < 8; i++) bg = bg.map(v => v + (to - v) * .08);
  const acc = accHex && contrast(bg, rgb(accHex)) >= 4.5 ? rgb(accHex) : ink;
  return {bg: hex(bg), ink: hex(ink), acc: hex(acc)};
}

// ---------- words ----------
const curly = t => t.replace(/(^|[\s([])"/g, '$1“').replace(/"/g, '”').replace(/'/g, '’');
const printed = t => curly(t.replace(/\s+[-–]\s+(\d{4}\s+)?(digital\s+)?remaster(ed)?(\s+\d{4})?(\s+version)?\s*$/i, '').replace(/\s[-–]\s/g, '\u00a0– '));   // a dash never starts a line
const noGuests = t => t.replace(/\s*[[(](feat|with)\b[^\])]*[\])]/i, '');
const time = ms => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
// one line if it fits, otherwise two of similar length (never one stranded word), broken before a bracket where possible
function breakLine(x, t, w) {
  if (x.measureText(t).width <= w) return [t];
  const words = t.split(' '); let best = null, score = Infinity;
  for (let i = 1; i < words.length; i++) { const a = words.slice(0, i).join(' '), b = words.slice(i).join(' '), wa = x.measureText(a).width, wb = x.measureText(b).width;
    if (wa > w || wb > w) continue; const s = Math.abs(wa - wb) * (/^[([]/.test(b) ? .2 : 1) + (wb > wa ? w * .1 : 0); if (s < score) { score = s; best = [a, b]; } }
  if (best) return best;
  const out = []; let line = '';
  for (const wd of words) { const n = line ? line + ' ' + wd : wd; if (!line || x.measureText(n).width <= w) line = n; else { out.push(line); line = wd; } }
  out.push(line); return out;
}
function songLines(x, t, w) { let ls = breakLine(x, t, w); if (ls.length > 2) ls = breakLine(x, noGuests(t), w); return ls.length > 3 ? [ls[0], ls[1], ls.slice(2).join(' ')] : ls; }   // a guest list too long for two lines is left out, not squashed
const spaced = (x, v) => { try { x.letterSpacing = v + 'px'; } catch (e) {} };

// draws the print and returns where each song sits (fractions of the sleeve), for the taps
export function printBack(x, S, r, tr, col, foot) {
  const F = faceOf(r), M = 36, W = S - 2 * M, GAP = 28, colW = (W - GAP) / 2, rows = [];
  const sides = [tr ? tr.A : [], tr ? tr.B || [] : []], most = Math.max(sides[0].length, sides[1].length);
  const font = (w, s) => { x.font = `${w} ${s}px ${F.f}`; };
  x.fillStyle = col.ink; x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  // title: as large as fits, on one or two lines
  const title = curly(r.t), top = most > 14 ? 30 : most > 9 ? 36 : 46; let ts = top, tl;
  for (; ts > 20; ts--) { font(700, ts * F.k); spaced(x, ts * F.track); tl = breakLine(x, title, W); if (tl.length === 1 || (tl.length === 2 && ts <= top * .86)) break; }
  let y = M + ts * .82; tl.forEach((l, i) => { if (i) y += ts * 1.04; x.fillText(l, M, y, W); });
  // artist: spaced capitals
  const artist = curly(r.a).toUpperCase(); let as = most > 14 ? 11 : 13;
  for (; as > 8; as -= .5) { font(500, as * F.k); spaced(x, as * .12); if (x.measureText(artist).width <= W) break; }
  y += ts * .3 + as; x.fillStyle = col.acc; x.fillText(artist, M, y, W); spaced(x, 0);
  y += most > 14 ? 11 : 16; x.fillStyle = col.ink; x.globalAlpha = .4; x.fillRect(M, y, W, .8);
  // foot
  const fy = S - M + 4; x.globalAlpha = .75; font(500, 9 * F.k); spaced(x, 1); x.fillText(foot[0], M, fy);
  x.textAlign = 'right'; x.fillText(foot[1], S - M + 1, fy); x.textAlign = 'left'; spaced(x, 0); x.globalAlpha = 1;
  // songs: as large as fits, a little smaller where that keeps more titles on one line, then opened up to use the room there is
  const head = y + (most > 14 ? 17 : 25), y0 = head + 7, room = fy - 18 - y0, big = most <= 3 ? 20 : 17;
  let fs = big, lay = null, fixed = 0, cost = Infinity;
  for (let f = big; f >= 7 && (!lay || f >= big - 2.5); f -= .5) { font(500, f * F.k);
    const tw = Math.max(...sides.flat().map(([, ms]) => ms ? x.measureText(time(ms)).width : 0), 0), nw = x.measureText(most > 9 ? '00' : '0').width + f * .55, w = colW - nw - (tw ? tw + f * .6 : 0);
    const lines = sides.map(s => s.map(([t]) => songLines(x, printed(t), w))), h = Math.max(...lines.map(c => c.reduce((a, l) => a + f * 1.36 + (l.length - 1) * f * 1.1, 0)));
    if (h > room && f > 7) continue;
    const c = (big - f) * 1.6 + lines.flat().reduce((a, l) => a + (l.length > 2 ? 4 : l.length - 1) + (l.some(t => x.measureText(t).width > w * 1.02) ? 9 : 0), 0);
    if (c < cost) { cost = c; fs = f; lay = {nw, w, lines}; fixed = h; } }
  const pad = most ? Math.min(fs * .62, Math.max(0, (room - fixed) / most)) : 0;
  sides.forEach((list, side) => { if (!list.length && tr) return; const x0 = M + side * (colW + GAP);
    font(700, 11 * F.k); spaced(x, 2); x.fillStyle = col.acc; x.fillText('SIDE ' + 'AB'[side], x0, head); spaced(x, 0);
    let t0 = y0; list.forEach(([, ms], k) => { const ls = lay.lines[side][k], h = fs * 1.36 + pad + (ls.length - 1) * fs * 1.1, b = t0 + pad / 2 + fs * 1.02;
      font(500, fs * F.k); x.fillStyle = col.acc; x.globalAlpha = .85; x.fillText(String(k + 1), x0, b);
      x.fillStyle = col.ink; x.globalAlpha = 1; ls.forEach((l, i) => x.fillText(l, x0 + lay.nw, b + i * fs * 1.1, lay.w));
      if (ms) { x.globalAlpha = .82; x.textAlign = 'right'; x.fillText(time(ms), x0 + colW, b); x.textAlign = 'left'; x.globalAlpha = 1; }
      rows.push({side, k, x0: x0 / S, x1: (x0 + colW) / S, y0: t0 / S, y1: (t0 + h) / S}); t0 += h; }); });
  rows.fs = fs; rows.end = Math.max(0, ...rows.map(q => q.y1)) * S; return rows;
}
