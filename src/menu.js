// Settings: opened by the button on the turntable's plinth. Spotify, lighting and screen, favorites and the collection
// (remove a record, add one through Spotify search), and the Polaroid photos.
import * as sp from './spotify.js';
import {loadEdits, saveEdits, buildRecords, SIZES, favorites, saveFavorites} from './collection.js';

const $ = (tag, attrs = {}, ...kids) => { const el = document.createElement(tag); for (const k in attrs) { if (k === 'on') for (const ev in attrs.on) el.addEventListener(ev, attrs.on[ev]); else if (k === 'class') el.className = attrs[k]; else el.setAttribute(k, attrs[k]); } for (const c of kids) el.append(c); return el; };
export const awakeOn = () => localStorage.getItem('rr-awake') !== 'off';

export function initMenu() {
  const btn = $('button', {id: 'menuBtn', 'aria-label': 'Menu', 'aria-expanded': 'false'});
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  const panel = $('div', {id: 'menu', role: 'dialog', 'aria-label': 'Settings', hidden: ''});
  document.body.append(btn, panel);
  let dirty = false;
  const open = on => {
    panel.hidden = !on; btn.setAttribute('aria-expanded', on); if (on) render();
    if (!on && dirty) location.reload();             // the shelf is rebuilt with the new list
  };
  btn.addEventListener('click', e => { e.stopPropagation(); open(panel.hidden); });
  // the settings button built into the turntable opens this menu
  window.recordRoom = window.recordRoom || {}; window.recordRoom.openSettings = () => open(true);
  panel.addEventListener('pointerdown', e => e.stopPropagation());
  addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) open(false); });

  // Settings (Leo picked design C, Dec 19): a frosted sheet that rises from the bottom, with four tabs along its foot:
  // Music (Spotify), Room (lighting, screen), Records (favorites, collection) and Polaroids. Every setting works as before.
  const TABS = [['music', 'Music', '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'],
    ['room', 'Room', '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'],
    ['records', 'Records', '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/>'],
    ['photos', 'Polaroids', '<rect x="4" y="3" width="16" height="18" rx="1"/><rect x="7" y="6" width="10" height="9"/>']];
  let tab = (() => { try { const t = localStorage.getItem('rr-set-tab'); return TABS.some(x => x[0] === t) ? t : 'room'; } catch (e) { return 'room'; } })();
  let picking = null, editing = false, adding = false;   // which favorite is being chosen; collection edit and add modes

  // moving the collection to another device: everything is kept per browser, so it travels as one small file.
  // Polaroid photos and the Spotify sign-in are left out on purpose.
  const COPY_KEYS = ['rr-collection', 'rr-favorites', 'rr-lighting', 'rr-awake'];
  let copyNote = '';
  async function saveCopy() {
    const data = {app: 'record-room', version: 1, saved: new Date().toISOString(), settings: {}};
    for (const k of COPY_KEYS) { const v = localStorage.getItem(k); if (v !== null) data.settings[k] = v; }
    const name = 'record-room-collection.json', file = new File([JSON.stringify(data, null, 1)], name, {type: 'application/json'});
    // phones and iPads: the share sheet (Save to Files, AirDrop); computers: a normal download
    const touch = /iPhone|iPad|Android/.test(navigator.userAgent) || navigator.maxTouchPoints > 1;
    if (touch && navigator.canShare && navigator.canShare({files: [file]})) { try { await navigator.share({files: [file], title: 'Record Room collection'}); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const a = $('a', {href: URL.createObjectURL(file), download: name}); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  // only what Record Room itself would have saved is taken from the file
  function checkCopy(d) {
    if (!d || d.app !== 'record-room' || !d.settings || typeof d.settings !== 'object') return null;
    const s = d.settings, out = {}, str = (x, n) => typeof x === 'string' && x.length <= n;
    if (str(s['rr-collection'], 200000)) {
      let c = null; try { c = JSON.parse(s['rr-collection']); } catch (e) { return null; }
      const ok = c && Array.isArray(c.removed) && Array.isArray(c.added) && c.removed.length <= 500 && c.added.length <= 500 && c.removed.every(x => str(x, 60))
        && c.added.every(a => a && /^sp_[A-Za-z0-9_]{1,60}$/.test(a.id) && /^[A-Za-z0-9]{1,60}$/.test(a.sp) && str(a.t, 300) && str(a.a, 300) && Object.values(SIZES).includes(a.z));
      if (!ok) return null;
      out['rr-collection'] = JSON.stringify({removed: c.removed, added: c.added.map(({id, t, a, sp, z}) => ({id, t, a, sp, z}))});
    }
    if (str(s['rr-favorites'], 200)) { try { const f = JSON.parse(s['rr-favorites']); if (Array.isArray(f) && f.length === 2 && f.every(x => str(x, 60))) out['rr-favorites'] = JSON.stringify(f); } catch (e) {} }
    if (str(s['rr-lighting'], 20) && /^[a-z]+$/.test(s['rr-lighting'])) out['rr-lighting'] = s['rr-lighting'];
    if (s['rr-awake'] === 'on' || s['rr-awake'] === 'off') out['rr-awake'] = s['rr-awake'];
    return Object.keys(out).length ? out : null;
  }
  const loader = $('input', {type: 'file', accept: '.json,application/json', hidden: ''});
  document.body.append(loader);
  loader.addEventListener('change', async () => {
    const f = loader.files && loader.files[0]; loader.value = ''; if (!f) return;
    let got = null; try { if (f.size < 500000) got = checkCopy(JSON.parse(await f.text())); } catch (e) {}
    if (!got) copyNote = 'That file is not a Record Room copy, so nothing changed.';
    else { for (const k in got) try { localStorage.setItem(k, got[k]); } catch (e) {} copyNote = 'Loaded. The shelf updates when you close settings.'; dirty = true; }
    render();
  });
  function render() {
    const edits = loadEdits(), recs = buildRecords().map(([id, t, a]) => ({id, t, a}));
    const pane = tab === 'music' ? musicTab() : tab === 'room' ? roomTab() : tab === 'records' ? recordsTab(edits, recs) : photosTab();
    const bar = $('nav', {class: 'tabs'}, ...TABS.map(([id, name, icon]) => { const b = $('button', {class: 'tab' + (id === tab ? ' on' : ''), 'aria-label': name, on: {click: () => { tab = id; picking = null; try { localStorage.setItem('rr-set-tab', id); } catch (e) {} render(); }}});
      b.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>`; b.append(name); return b; }));
    panel.replaceChildren($('div', {class: 'grab'}),
      $('div', {class: 'mh'}, $('b', {}, TABS.find(x => x[0] === tab)[1]), $('button', {class: 'x', 'aria-label': 'Close', on: {click: () => open(false)}}, 'Done')),
      $('div', {class: 'pane'}, pane), bar);
  }
  const group = (title, ...kids) => $('section', {}, title ? $('h2', {}, title) : '', $('div', {class: 'card'}, ...kids));
  const sw = (id, on, set) => { const b = $('button', {class: 'sw' + (on ? ' on' : ''), id, role: 'switch', 'aria-checked': String(on), on: {click: () => { on = !on; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); set(on); }}}); return b; };
  function musicTab() {
    if (!sp.hasClientId()) return group('Spotify', $('span', {}, 'No Spotify app set up.'));
    if (!sp.signedIn()) return group('Spotify', row($('span', {}, 'Not connected'), $('button', {class: 'pri', on: {click: () => sp.signIn()}}, 'Connect')),
      sp.standalone() ? row($('span', {}, 'Connected in Safari already?'), $('button', {on: {click: e => sp.pasteFromSafari().then(ok => { if (ok) { sp.warmUp(); render(); } else e.target.textContent = 'Nothing to paste'; }).catch(() => { e.target.textContent = 'Could not paste'; })}}, 'Paste')) : '');
    const seg = $('div', {class: 'seg', role: 'radiogroup', 'aria-label': 'Play music'}, ...[['here', 'Here'], ['app', 'Spotify app']].map(([v, name]) =>
      $('button', {class: (sp.playHere() ? 'here' : 'app') === v ? 'on' : '', role: 'radio', 'aria-checked': String((sp.playHere() ? 'here' : 'app') === v), on: {click: () => { sp.setPlayHere(v === 'here'); render(); setTimeout(render, 1500); }}}, name)));
    return $('div', {}, group('Spotify', row($('span', {}, $('i', {class: 'dot'}), 'Connected'), $('button', {on: {click: () => { sp.signOut(); render(); }}}, 'Disconnect')),
        !sp.standalone() && /iPhone|iPad/.test(navigator.userAgent + (navigator.maxTouchPoints > 1 ? 'iPad' : '')) ? row($('span', {}, 'Use this sign-in in the Home Screen app'), $('button', {on: {click: e => sp.copyForApp().then(() => { e.target.textContent = 'Copied'; }, () => { e.target.textContent = 'Could not copy'; })}}, 'Copy for the app')) : '',
        row($('span', {}, 'Play music'), seg)),
      group('Status', spStatus()));
  }
  function roomTab() {
    const rr = window.recordRoom, now = rr && rr.lighting ? rr.lighting() : '';
    const SW = {daylight: 'linear-gradient(160deg,#e9eef5,#8fa3bd)', evening: 'linear-gradient(160deg,#f3b26a,#4a3426)', sun: 'linear-gradient(160deg,#ffd9a0,#c07a3c)', studio: 'linear-gradient(160deg,#cfd2d8,#5b5f68)', auto: 'conic-gradient(from 200deg,#8fa3bd,#ffd9a0,#c07a3c,#4a3426,#8fa3bd)'};
    const lights = rr && rr.lightings ? $('div', {class: 'lights', role: 'radiogroup', 'aria-label': 'Lighting'}, ...rr.lightings().map(l => $('button', {class: 'lt' + (l.id === now ? ' on' : ''), role: 'radio', 'aria-checked': String(l.id === now), on: {click: () => { rr.setLighting(l.id); render(); }}},
      $('i', {style: 'background:' + (SW[l.id] || '#888')}), l.id === 'auto' ? 'Automatic' : l.name))) : '';
    return $('div', {}, lights ? group('Lighting', lights, now === 'auto' ? $('p', {class: 'note'}, 'Follows the time of day: daylight from 7 AM, afternoon sun from 1 PM, the evening lamp from 5:30 PM.') : '') : '',
      group('Screen', row($('span', {}, 'Keep the screen on while playing'), sw('awk', awakeOn(), on => { localStorage.setItem('rr-awake', on ? 'on' : 'off'); if (window.recordRoom.keepAwake) window.recordRoom.keepAwake(); })),
        row($('span', {}, 'Show frame rate'), sw('fpsm', localStorage.getItem('rr-fps') === 'on', on => localStorage.setItem('rr-fps', on ? 'on' : 'off')))));
  }
  const coverEl = r => { const box = $('span', {class: 'cv'}, $('em', {}, r.t)), im = new Image(); im.alt = ''; im.onload = () => box.append(im);
    im.onerror = () => { const al = sp.cachedAlbum(r.id); if (al && al.image && im.src !== al.image) im.src = al.image; }; im.src = import.meta.env.BASE_URL + 'covers/' + r.id + '.jpg'; return box; };
  function recordsTab(edits, recs) {
    const live = window.recordRoom, f = live && live.favorites ? live.favorites() : favorites();
    const setFav = (i, id) => { const g = f.slice(); g[i] = id; if (g[1 - i] === g[i]) g[1 - i] = f[i];   // picking the other favorite swaps them
      if (!(live && live.setFavorites && live.setFavorites(g))) { saveFavorites(g); dirty = true; } picking = null; render(); };
    const favs = $('div', {class: 'favs'}, ...[0, 1].map(i => { const r = recs.find(x => x.id === f[i]) || {id: f[i], t: 'Choose a record', a: ''};   // that favorite is no longer in the collection
      return $('button', {class: 'fav' + (picking === i ? ' on' : ''), 'aria-label': (i ? 'Right' : 'Left') + ' favorite: ' + r.t + '. Tap, then pick a record below', on: {click: () => { picking = picking === i ? null : i; editing = false; render(); }}},
        coverEl(r), $('b', {}, r.t), $('small', {}, picking === i ? 'Now tap a record below' : (i ? 'Right' : 'Left'))); }));
    const grid = $('div', {class: 'grid'}, ...recs.map(r => $('div', {class: 'tile'},
      $('button', {class: 'cvb' + (f.includes(r.id) ? ' fav' : ''), 'aria-label': r.t + ', ' + r.a, title: r.t + ' · ' + r.a, on: {click: () => { if (picking !== null) setFav(picking, r.id); }}}, coverEl(r)),
      editing ? $('button', {class: 'rm', 'aria-label': 'Remove ' + r.t, title: 'Remove', on: {click: () => remove(edits, r.id)}}, '✕') : '')),
      sp.signedIn() ? $('button', {class: 'addt', 'aria-label': 'Add a record', on: {click: () => { adding = !adding; editing = false; render(); }}}, '+') : '');
    return $('div', {}, group('Face-out on the ledge', favs),
      $('section', {}, $('div', {class: 'h2row'}, $('h2', {}, `Collection · ${recs.length} records`), $('button', {class: 'link', on: {click: () => { editing = !editing; adding = false; picking = null; render(); }}}, editing ? 'Done' : 'Edit')),
        picking !== null ? $('p', {class: 'note'}, `Tap the record to stand on the ${picking ? 'right' : 'left'}.`) : '',
        adding || !sp.signedIn() ? addBox(edits) : '', grid,
        dirty ? $('p', {class: 'note'}, 'Changes appear on the shelf when you close settings.') : '',
        (edits.removed.length || edits.added.length) ? $('button', {class: 'reset', on: {click: () => { saveEdits({removed: [], added: []}); dirty = true; render(); }}}, 'Restore the original 28 records') : ''),
      group('Move to another device',
        $('p', {class: 'note'}, 'Save your collection, favorites and room settings as a small file, then load it on your phone, iPad or computer. Polaroid photos and the Spotify sign-in stay on this device.'),
        row($('button', {on: {click: () => { copyNote = ''; saveCopy(); }}}, 'Save a copy'), $('button', {on: {click: () => loader.click()}}, 'Load a copy')),
        copyNote ? $('p', {class: 'note'}, copyNote) : ''));
  }
  function photosTab() { return group('', $('p', {class: 'note'}, 'Tap a card to choose a photo. Photos stay on this device and are never uploaded.'), photoGrid()); }
  function spStatus() {
    const box = $('div', {class: 'note'}, 'Checking Spotify…');
    sp.refreshDevices().then(st => box.replaceChildren(
      st.reconnect ? $('div', {}, 'Connect again once so music can play right here in Record Room. ', $('button', {on: {click: () => sp.signIn()}}, 'Reconnect')) : '',
      $('div', {}, st.device ? 'Plays on: ' + st.device : 'No Spotify device is awake right now.'),
      st.error ? $('div', {}, 'Last problem: ' + st.error) : '',
      st.seen.length > 1 ? $('div', {}, 'Spotify sees: ' + st.seen.join(', ')) : '',
      st.device ? '' : $('a', {href: 'spotify:', class: 'open'}, 'Open the Spotify app')));
    return box;
  }
  function photoGrid() {
    const grid = $('div', {class: 'pols'});
    import('./polaroids.js').then(P => P.SLOTS.forEach(({cell, name}) => {
      const pick = $('input', {type: 'file', accept: 'image/*', hidden: ''}), img = $('i', {});
      const card = $('button', {class: 'pol', 'aria-label': 'Choose a photo for the card: ' + name, on: {click: () => pick.click()}}, img);
      const rm = $('button', {class: 'rm', 'aria-label': 'Remove the photo: ' + name, title: 'Remove', hidden: ''}, '✕');
      const show = blob => { if (img.dataset.u) URL.revokeObjectURL(img.dataset.u); if (blob) { img.dataset.u = URL.createObjectURL(blob); img.style.backgroundImage = `url(${img.dataset.u})`; } else { delete img.dataset.u; const d = P.defaultThumb && P.defaultThumb(cell); img.style.backgroundImage = d ? `url(${d})` : ''; } rm.hidden = !blob; };
      pick.addEventListener('change', async () => { const f = pick.files && pick.files[0]; pick.value = ''; if (!f) return;
        card.classList.add('busy'); try { await P.setPhoto(cell, f); show(await P.getPhoto(cell)); } catch (e) { cap.textContent = 'Could not use that photo'; } card.classList.remove('busy'); });
      rm.addEventListener('click', async () => { await P.clearPhoto(cell); show(null); });
      const cap = $('small', {}, name);
      grid.append($('div', {class: 'slot'}, card, rm, cap, pick));
      P.getPhoto(cell).then(show);
    }));
    return grid;
  }
  function remove(edits, id) {
    if (edits.added.some(a => a.id === id)) edits.added = edits.added.filter(a => a.id !== id); else edits.removed.push(id);
    saveEdits(edits); dirty = true; render();
  }
  function addBox(edits) {
    if (!sp.signedIn()) return $('p', {class: 'note'}, 'Connect Spotify to add records.');
    const q = $('input', {type: 'search', placeholder: 'Album or artist', 'aria-label': 'Search Spotify albums'});
    const size = $('select', {'aria-label': 'Record size'}, $('option', {value: '12'}, '12 inch'), $('option', {value: '10'}, '10 inch'), $('option', {value: '7'}, '7 inch single'));
    const results = $('ul', {class: 'list'});
    const go = async () => {
      if (!q.value.trim()) return; results.replaceChildren($('li', {}, 'Searching…'));
      let items = []; try { items = await sp.searchAlbums(q.value.trim()); } catch (e) {}
      results.replaceChildren(...(items.length ? items : [null]).map(a => a ? $('li', {},
        $('span', {}, $('b', {}, a.name), ' ', $('small', {}, a.artist)),
        $('button', {on: {click: () => {
          const id = 'sp_' + a.id;
          if (!edits.added.some(x => x.id === id)) edits.added.push({id, t: a.name, a: a.artist, sp: a.id, z: SIZES[size.value]});
          saveEdits(edits); dirty = true; render();
        }}}, 'Add')) : $('li', {}, 'Nothing found.')));
    };
    q.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return $('div', {class: 'add'}, row(q, size, $('button', {on: {click: go}}, 'Search')), results);
  }
  const row = (...kids) => $('div', {class: 'row'}, ...kids);
}

// When the screen sits untouched for 3 seconds, the menu button, the song line and the Spotify link
// disappear so only the room shows; any touch, mouse move or key brings them back.
export function initIdle(ms = 3000) {
  let t = 0;
  const wake = () => {
    document.body.classList.remove('idle'); clearTimeout(t);
    t = setTimeout(() => { const m = document.getElementById('menu'); if (m && !m.hidden) return wake(); document.body.classList.add('idle'); }, ms);
  };
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(ev, wake, {passive: true});
  wake();
}
