# Record Room

A 3D record player for Leo's vinyl collection. Twenty-eight records lean on one shelf. Tap a spine and the sleeve slides out, tap the sleeve and the disc slides free and floats to the turntable, then tap the tone arm to drop the needle. With Spotify connected, the album plays from Spotify; pausing with the needle down remembers the exact spot.

Built with [Three.js](https://threejs.org) and [Vite](https://vite.dev).

## Run it

```sh
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # static site in dist/
```

## Spotify

Playback needs a Spotify Premium account and a Spotify developer app (free).

1. Sign in at https://developer.spotify.com/dashboard and choose **Create app**.
2. Name: `Record Room`. Description: anything. Redirect URIs (add both):
   - `http://127.0.0.1:5173/` (for local development)
   - `https://leosilver6.github.io/record-room/` (for the hosted site)
3. Under "Which API/SDKs are you planning to use?", tick **Web API** and **Web Playback SDK**. Save.
4. Open **Settings**, copy the **Client ID**, and put it in a file named `.env` in this folder:
   `VITE_SPOTIFY_CLIENT_ID=your_client_id`. The Client ID is public; there is no client secret anywhere in this app (it signs in with PKCE).
5. While the app is in development mode, open **User Management** and add the email of each Spotify account that will use it.

On a computer the music plays in the browser tab. Phone browsers do not support Spotify's in-browser player, so on a phone open the Spotify app once first; Record Room then plays through it (Spotify Connect).

## Covers

Before Spotify sign-in, covers come from the [Cover Art Archive](https://coverartarchive.org) through MusicBrainz. After sign-in, Spotify's album images are used. Both are cached in the browser.

## Hosting

`.github/workflows/pages.yml` builds and publishes the site to GitHub Pages on every push to `main`, once Pages is turned on in the repository settings with the source set to **GitHub Actions**.
