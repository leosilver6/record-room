# Record Room

![Record Room: a shelf of records above a turntable, two speakers and a plant](docs/screenshot.jpg)

A 3D record player for Leo's vinyl collection. Twenty-eight records lean on one shelf. Tap a spine and the sleeve slides out, tap the sleeve and the disc slides free and floats to the turntable, then tap the tone arm to drop the needle. With Spotify connected, the album plays from Spotify, one side at a time like a real record; pausing with the needle down remembers the exact spot.

Live site: https://leosilver6.github.io/record-room/

Built with [Three.js](https://threejs.org) and [Vite](https://vite.dev).

## Run it

```sh
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # static site in dist/
```

## Settings

The button on the turntable opens settings, a sheet with four tabs:

- **Music:** connect or disconnect Spotify, and choose where music plays (right here in Record Room, or the Spotify app on this device).
- **Room:** lighting (daylight, afternoon sun, evening lamp, studio, or Automatic, which follows the time of day) and keeping the screen on while a record plays.
- **Records:** the two favorites that stand face-out on the ledge, the collection itself (remove a record, or add one through Spotify search), and **Save a copy** / **Load a copy** to move the collection to another device.
- **Polaroids:** photos from this device for the cards in the room.

Collection changes, favorites and settings are saved in this browser only (localStorage), and Polaroid photos are kept in this browser's IndexedDB. Nothing is uploaded. To move the collection, favorites and room settings to another device, use **Save a copy** in the Records tab (a small `record-room-collection.json` file; on a phone or iPad it opens the share sheet, so it can go to Files or AirDrop), then **Load a copy** on the other device. Polaroid photos and the Spotify sign-in are not included.

## Keyboard

- **Left and Right arrows:** move along the shelf, lifting one record at a time.
- **Enter or Space:** take the lifted record out, then take the disc out of its sleeve, then drop or lift the needle.
- **1 and 2:** take down the left or right face-out favorite.
- **Escape:** put the record back, or step back from the shelf.
- **Tab:** reaches the settings button.

## Spotify

Playback needs a Spotify Premium account and a Spotify developer app (free).

1. Sign in at https://developer.spotify.com/dashboard and choose **Create app**.
2. Name: `Record Room`. Description: anything. Redirect URIs (add both):
   - `http://127.0.0.1:5173/` (for local development)
   - `https://leosilver6.github.io/record-room/` (for the hosted site)
3. Under "Which API/SDKs are you planning to use?", tick **Web API** and **Web Playback SDK**. Save.
4. Open **Settings**, copy the **Client ID**, and put it in a file named `.env` in this folder:
   `VITE_SPOTIFY_CLIENT_ID=your_client_id`. The Client ID is public; there is no client secret anywhere in this app (it signs in with PKCE). The `.env` file is committed on purpose, because the GitHub Pages build reads the Client ID from it.
5. New Spotify apps start in the Personal tier (called development mode before December 2026): the owner needs Spotify Premium, and up to five other people can use the app once their email is added under **User Management**.

Since July 2026 Spotify ends every sign-in six months after it was given, so each device has to be connected again about twice a year. Record Room says so when it happens: **Connect Spotify to hear the records** shows again, and so does **Connect** in settings.

Music plays right inside Record Room (Spotify's Web Playback SDK) wherever the browser allows it, phones and iPads included. If the in-page player cannot start, or if **Play music** is set to **Spotify app** in settings, Record Room plays through the Spotify app on the same device instead (Spotify Connect); open the Spotify app once first so it shows up. When music plays through the Spotify app on an iPhone or iPad and the needle is lifted, Record Room keeps the Spotify app awake with a silent track for up to 20 minutes, so the next record starts straight away.

On an iPhone or iPad, the Home Screen app and Safari keep separate storage. If Spotify sign-in finishes in Safari, tap **Copy for the app** in Safari's settings, then **Paste** in the Home Screen app's settings.

## Covers

Covers for the built-in records ship with the site in `public/covers/`. For records added later, Spotify's album images are used after sign-in, and the [Cover Art Archive](https://coverartarchive.org) (through MusicBrainz) before it. Both are cached in the browser.

## Baked lighting

The room's soft light and shadows are baked ahead of time into `public/bake/` (one lightmap per lighting preset), so phones do not have to draw live shadows. If the room's fixed furniture changes, the bake has to be redone:

1. `npm run build`, then `npx vite preview --port 4173`.
2. `node tools/bake/export.cjs <out dir>` saves the room and lighting presets (it opens the app with `?bake=export`).
3. `python tools/bake/bake_room.py <room.glb> <meta.json> <out dir>` bakes the lightmaps in Blender (`pip install bpy`).
4. Copy the results into `public/bake/`.

Every pull request and every deploy runs `tools/bake/check.cjs`, which fails if the built app falls back to live shadows.

Every pull request also runs `tools/review/check.cjs`: whole plays of four records looked at frame by frame (nothing passes through a sleeve, nothing jumps), every tap and key on five screen sizes, the needle against a made-up Spotify, and the mishaps of real phones and tablets: a finger that iPadOS takes away, lost graphics memory, a weak connection, half an update. To run it here: `npx vite build -c tools/review/vite.config.js`, `npx vite preview --outDir dist-review --host 127.0.0.1 --port 4174`, then `node tools/review/check.cjs room` (or `controls phoneP`, `music sdk`, `mishaps touch`; the list is at the top of `check.cjs` and `mishaps.cjs`).

## Testing and debugging

Test helpers (`window.__rr` and related hooks) load only in development (`npm run dev`), or when the address ends in `?debug` (for example `https://leosilver6.github.io/record-room/?debug`). Everyone else gets the room without them. `?shadows=live` skips the baked lighting.

## Hosting

`.github/workflows/pages.yml` builds and publishes the site to GitHub Pages on every push to `main`, once Pages is turned on in the repository settings with the source set to **GitHub Actions**. The deploy stops if the baked lighting check fails.
