// a small Spotify: one player with a clock, the web API over fetch, and (mode sdk) the in-page player.
// S.dev is where the music is: 'd1' the Spotify app on this device, 'web', 'web2'... a player in the page (S.players lists them all).
// S.webDead: the in-page player takes an album and never starts it. S.readyIn: how long a new one takes to report for work.
// S.songs: how many songs an album has.
((mode) => {
  const S = (window.__S = { log: [], q: [], i: 0, pos: 0, at: 0, playing: false, net: true, tok: 0, refresh: 'r0', fail: 0, dev: null, players: [], webDead: false, readyIn: 10, songs: 12 });
  const now = () => performance.now();
  const adv = () => {
    if (S.playing) {
      S.pos += now() - S.at;
    }
    S.at = now();
    while (S.playing && S.q[S.i] && S.pos >= S.q[S.i].duration_ms) {
      S.pos -= S.q[S.i].duration_ms;
      S.i++;
      if (S.i >= S.q.length) {
        S.i = 0;
        S.pos = 0;
        S.playing = false;
      }
    }
  };
  const trk = (u) => {
    const m = u.split(':')[2],
      [al, k] = m.split('-');
    return { uri: u, name: al + ' song ' + k, duration_ms: 60000, artists: [{ name: 'x' }], album: { name: al } };
  };
  S.adv = adv;
  const J = (o, s = 200) => new Response(s === 204 ? null : JSON.stringify(o), { status: s });
  const rf = window.fetch.bind(window);
  // only the player that has the music hears about it
  const tell = () => S.players.forEach((p) => p.state() && p.emit('player_state_changed', p.state()));
  window.fetch = async (u, o = {}) => {
    u = String(u.url || u);
    const M = o.method || 'GET';
    if (!/spotify\.com/.test(u)) return rf(u, o);
    if (!S.net) throw new TypeError('Load failed');
    const b = o.body && typeof o.body === 'string' ? JSON.parse(o.body) : null;
    if (/api\/token/.test(u)) {
      const p = new URLSearchParams(o.body);
      S.log.push('TOKEN ' + p.get('refresh_token'));
      await new Promise((r) => __V.rt(r, 30));
      if (p.get('refresh_token') !== S.refresh) return J({ error: 'invalid_grant', error_description: 'Refresh token revoked' }, 400);
      S.refresh = 'r' + ++S.tok;
      return J({ access_token: 'a' + S.tok, refresh_token: S.refresh, expires_in: 3600, scope: 'streaming user-read-playback-state' });
    }
    const P = u.replace(/.*\/v1/, '');
    if (M === 'PUT')
      S.log.push(
        'PUT ' +
          P.split('?')[0].replace('/me/player', '') +
          (b ? ` n=${b.uris.length} from=${b.offset ? b.offset.position : 0} at=${Math.round(b.position_ms || 0)} ${b.uris[0]}` : ''),
      );
    if (S.fail && M === 'PUT') return J({}, S.fail);
    if (P.startsWith('/me/player/play')) {
      adv();
      const to = (/device_id=([^&]+)/.exec(P) || [])[1];
      if (to && to.startsWith('web') && S.webDead) return J(null, 204);
      if (to) S.dev = to;
      if (b) {
        S.q = b.uris.map(trk);
        S.i = b.offset ? b.offset.position : 0;
        S.pos = b.position_ms || 0;
      }
      S.playing = true;
      S.at = now();
      tell();
      return J(null, 204);
    }
    if (P.startsWith('/me/player/pause')) {
      adv();
      S.playing = false;
      tell();
      return J(null, 204);
    }
    if (P.startsWith('/me/player/devices'))
      return J({
        devices:
          mode === 'none'
            ? []
            : [
                { id: 'd1', name: 'iPad', type: /iPhone/.test(navigator.userAgent) ? 'Smartphone' : 'Tablet', is_active: true },
                { id: 'sp', name: 'Kitchen', type: 'Speaker' },
              ],
      });
    if (P.startsWith('/me/player')) {
      adv();
      const t = S.q[S.i];
      return t ? J({ is_playing: S.playing, item: t, progress_ms: S.pos }) : J(null, 204);
    }
    if (P.startsWith('/albums/')) {
      const id = P.split('/')[2].split('?')[0];
      const n = S.songs;
      return J({ uri: 'spotify:album:' + id, name: id, images: [], tracks: { items: [...Array(n)].map((_, k) => trk(`spotify:track:${id}-${k + 1}`)), next: null } });
    }
    if (P.startsWith('/search')) {
      const q = new URLSearchParams(P.split('?')[1]);
      if (q.get('type') === 'album') return J({ albums: { items: [{ id: 'newalb1', name: 'New Album', artists: [{ name: 'New Artist' }] }] } });
      return J({ tracks: { items: [] } });
    }
    return J({}, 404);
  };
  if (mode === 'sdk') {
    window.Spotify = {
      Player: class {
        constructor(o) {
          o.getOAuthToken(() => {});
          this.cbs = {};
          this.up = true;
          this.id = 'web' + (S.players.push(this) > 1 ? S.players.length : '');
        }
        addListener(n, f) {
          (this.cbs[n] = this.cbs[n] || []).push(f);
        }
        emit(n, d) {
          (this.cbs[n] || []).forEach((f) => f(d));
        }
        state() {
          adv();
          const t = S.q[S.i];
          return t && S.dev === this.id ? { paused: !S.playing, position: S.pos, track_window: { current_track: t } } : null;
        }
        async connect() {
          setTimeout(() => this.emit('ready', { device_id: this.id }), S.readyIn);
          return true;
        }
        disconnect() {
          this.up = false;
          if (S.dev === this.id) {
            adv();
            S.playing = false;
          }
        }
        activateElement() {}
        async pause() {
          S.log.push('SDK pause');
          if (S.dev !== this.id) return;
          adv();
          S.playing = false;
          tell();
        }
        async resume() {
          if (S.dev !== this.id) return;
          adv();
          S.playing = true;
          S.at = now();
        }
        async getCurrentState() {
          return this.state();
        }
      },
    };
  }
})(window.__mode || 'connect');
