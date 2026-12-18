// The small menu behind the three-line button in the top left corner:
// the collection (remove a record, add one through Spotify search), Spotify sign-in, and keep-awake.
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

  function render() {
    const edits = loadEdits(), recs = buildRecords().map(([id, t, a]) => ({id, t, a}));
    panel.replaceChildren(
      $('div', {class: 'mh'}, $('b', {}, 'Record Room'), $('button', {class: 'x', 'aria-label': 'Close', on: {click: () => open(false)}}, '×')),
      section('Spotify', sp.hasClientId() ? (sp.signedIn()
        ? $('div', {}, row($('span', {}, 'Connected'), $('button', {on: {click: () => { sp.signOut(); render(); }}}, 'Disconnect')),
            !sp.standalone() && /iPhone|iPad/.test(navigator.userAgent + (navigator.maxTouchPoints > 1 ? 'iPad' : '')) ? row($('span', {}, 'Use this sign-in in the Home Screen app'), $('button', {on: {click: e => sp.copyForApp().then(() => { e.target.textContent = 'Copied'; })}}, 'Copy for the app')) : '',
            row($('label', {for: 'pin'}, 'Play music'), Object.assign($('select', {id: 'pin'}, $('option', {value: 'here'}, 'Here in Record Room'), $('option', {value: 'app'}, 'In the Spotify app')),
              {value: sp.playHere() ? 'here' : 'app', onchange: e => { sp.setPlayHere(e.target.value === 'here'); setTimeout(render, 1500); }})),
            spStatus())
        : $('div', {}, row($('span', {}, 'Not connected'), $('button', {on: {click: () => sp.signIn()}}, 'Connect')),
            sp.standalone() ? row($('span', {}, 'Connected in Safari already?'), $('button', {on: {click: e => sp.pasteFromSafari().then(ok => { if (ok) { sp.warmUp(); render(); } else e.target.textContent = 'Nothing to paste'; }).catch(() => { e.target.textContent = 'Could not paste'; })}}, 'Paste')) : ''))
      : $('span', {}, 'No Spotify app set up.')),
      section('Display', row($('label', {for: 'awk'}, 'Keep the screen on while playing'),
        Object.assign($('input', {type: 'checkbox', id: 'awk'}), {checked: awakeOn(), onchange: e => localStorage.setItem('rr-awake', e.target.checked ? 'on' : 'off')})), lightPicker(),
        row($('label', {for: 'fpsm'}, 'Show frame rate'),
          Object.assign($('input', {type: 'checkbox', id: 'fpsm'}), {checked: localStorage.getItem('rr-fps') === 'on', onchange: e => localStorage.setItem('rr-fps', e.target.checked ? 'on' : 'off')}))),
      section('Polaroids', $('p', {class: 'note'}, 'Tap a card to choose a photo. Photos stay on this device and are never uploaded.'), photoGrid()),
      section('Favorites', $('p', {class: 'note'}, 'These two stand face-out on the ledge.'), ...favPickers(recs)),
      section(`Collection (${recs.length})`, addBox(edits), recs.length ? $('p', {class: 'note'}, 'Changes appear on the shelf when you close this menu.') : '', $('ul', {class: 'list'}, ...recs.map(r => $('li', {},
        $('span', {}, $('b', {}, r.t), ' ', $('small', {}, r.a)),
        $('button', {class: 'rm', 'aria-label': 'Remove ' + r.t, title: 'Remove', on: {click: () => { remove(edits, r.id); }}}, '✕'))))),
      (edits.removed.length || edits.added.length) ? $('button', {class: 'reset', on: {click: () => { saveEdits({removed: [], added: []}); dirty = true; render(); }}}, 'Restore the original 28 records') : ''
    );
  }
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
  function lightPicker() {
    const rr = window.recordRoom; if (!rr || !rr.lightings) return '';
    const now = rr.lighting();
    return row($('label', {for: 'lit'}, 'Lighting'), Object.assign($('select', {id: 'lit'}, ...rr.lightings().map(l => { const o = $('option', {value: l.id}, l.name); if (l.id === now) o.selected = true; return o; })),
      {onchange: e => rr.setLighting(e.target.value)}));
  }
  function favPickers(recs) {
    const live = window.recordRoom, f = live ? live.favorites() : favorites();
    return [0, 1].map(i => row($('label', {for: 'fav' + i}, i ? 'Right' : 'Left'),
      Object.assign($('select', {id: 'fav' + i}, ...recs.map(r => { const o = $('option', {value: r.id}, r.t); if (r.id === f[i]) o.selected = true; return o; })),
        {onchange: e => {
          const g = f.slice(); g[i] = e.target.value; if (g[1 - i] === g[i]) g[1 - i] = f[i];   // picking the other favorite swaps them
          if (!(live && live.setFavorites(g))) { saveFavorites(g); dirty = true; }       // moves on the ledge now, or after the menu closes
          render();
        }})));
  }
  function photoGrid() {
    const grid = $('div', {class: 'pols'});
    import('./polaroids.js').then(P => P.SLOTS.forEach(({cell, name}) => {
      const pick = $('input', {type: 'file', accept: 'image/*', hidden: ''}), img = $('i', {});
      const card = $('button', {class: 'pol', 'aria-label': 'Choose a photo for the card: ' + name, on: {click: () => pick.click()}}, img);
      const rm = $('button', {class: 'rm', 'aria-label': 'Remove the photo: ' + name, title: 'Remove', hidden: ''}, '✕');
      const show = blob => { if (img.dataset.u) URL.revokeObjectURL(img.dataset.u); if (blob) { img.dataset.u = URL.createObjectURL(blob); img.style.backgroundImage = `url(${img.dataset.u})`; } else { delete img.dataset.u; img.style.backgroundImage = ''; } rm.hidden = !blob; };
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
  const section = (title, ...kids) => $('section', {}, $('h2', {}, title), ...kids);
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
