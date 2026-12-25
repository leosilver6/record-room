# A native iPhone and iPad app: Spotify review and plan

Written on December 25, 2026. Prices and Spotify's rules were looked up that day. Sources are at the end.

## The short answer

**Keep the web app as the main one for now.** A native app would fix some real annoyances, but it would lose the best part of the current setup: music that plays inside Record Room itself. Spotify does not let a native app play its music. A native app can only steer the Spotify app.

If you still want one, build **a small native shell around the room that already exists**, not a rewrite. It costs 99 USD a year and does not need a Mac. Step 1 of the plan answers the three questions that decide whether it is worth it, before anything else is built.

## How Spotify is connected now

| Part | How it works | Judgment |
| --- | --- | --- |
| Signing in | Spotify's own page, with the method made for apps without a server (PKCE). There is no password and no secret key in the app or the repo. | Good |
| Staying signed in | A renewal key is kept in the browser of each device and replaced at every renewal. Since July 2026 Spotify ends it six months after you connected. | Good, but you have to connect again about twice a year, on each device |
| Music, first choice (**Here**) | Spotify's web player runs inside the page. | Works, but Spotify promises little for it on an iPhone or iPad |
| Music, second choice (**Spotify app**) | Record Room steers the Spotify app on the same device, over the internet. While the needle is up it plays a silent track there, because iOS puts a silent Spotify app to sleep. | Works once the Spotify app is awake |
| Sides | Only the songs of the side under the needle are sent, so the music stops by itself at the end of a side. | Good |
| Following along | Record Room asks Spotify every 2.5 seconds where the music is, so a skip in the Spotify app moves the needle too. | Good |

**Fixed in this pull request:** the needle now stops the music wherever it plays, there is never a second player in the page, a failed download of the player is tried again, Disconnect stops the music first, and two open windows no longer sign each other out.

**Left as it is:**

- The sign-in is stored for the whole address `leosilver6.github.io`. Any other page published there could read it, so only publish pages there that you trust.
- Coming back to Record Room does not always quiet music that you started yourself in the Spotify app. Opening it fresh does. Changing that is a matter of taste.
- Record Room never turns off shuffle or repeat in Spotify. If the songs of a side come in the wrong order, look there first.

## What a native app would improve

| | Web app now | Shell around the room | Full rewrite |
| --- | --- | --- | --- |
| Music without the Spotify app | Yes (**Here**) | Only if Spotify's web player runs inside the shell. Other developers report that it does not on an iPad | No |
| Waking a sleeping Spotify app | You open it by hand | Record Room can do it. The Spotify app shows for a moment | Same as the shell |
| Speed of needle and Spotify app together | Over the internet | Directly on the device | Directly on the device |
| Signing in | Sometimes finishes in Safari, then Copy and Paste | One tap in the Spotify app, kept in the iOS Keychain | Same as the shell |
| "Side A is over" while the app is closed | No | Yes, as a notification planned when the needle goes down | Yes |
| Widget, Siri, a tap you can feel at the needle drop | No | Yes | Yes |
| Collection the same on iPad and iPhone | By file | By itself, through iCloud | By itself, through iCloud |
| Graphics memory and smoothness | A web page's limits | The same limits, possibly tighter | Much better, up to 120 pictures a second |
| The look of the room | As it is | As it is | Has to be rebuilt by eye |

## What is not possible

- **Spotify music from a native app by itself.** Spotify's iOS kit is a remote control for the Spotify app, which has to be installed, with Premium.
- **Turning the record while the app is in the background.** iOS stops an app that does not make sound itself. The music goes on, the needle waits.
- **Record Room's own controls on the lock screen.** The Spotify app plays, so the lock screen shows Spotify.
- **Getting around Spotify's limits.** Six months per sign-in, Premium, and at most five other people apply to a native app as well.
- **A public App Store release as things are.** Spotify allows a hobby app only for personal, non-commercial use. A public app needs a registered business that Spotify checks and approves (the old minimum of 250,000 users is gone since December 2026). Apple also refuses apps that are little more than a website, and pictures you have no license for, which album covers are. Spotify wants covers in their original form with a link back to Spotify, and a lit 3D sleeve may not count as that.

## What it would cost

| | Web app now | Shell around the room | Full rewrite |
| --- | --- | --- | --- |
| Money | 0 | 99 USD a year (Apple Developer Program) | 99 USD a year |
| Mac needed | No | No. GitHub builds iPhone apps for free for public repos | In practice yes |
| New code | None | Small: the room stays as it is | Very large: all of the drawing code, about 2,800 dense lines, plus the light and materials |
| Upkeep | None | A new test build at least every 90 days (can be automatic) | The same, and every change to the room made twice |
| Main risk | Spotify drops its web player on iPhone and iPad | The room needs too much memory inside an app | Months of work that ends with a different look |

There is a free way too: a free Apple account and a Mac with Xcode. The app then stops after 7 days and has to be installed again from the Mac each week, and iCloud does not work. That is fine for a first test and tiring after that.

## The plan

Every step ends with something to try, and each one can be the last.

1. **Try the three unknowns** in a bare test app, before any real work:
   - Does the room open and stay up inside an app on the iPad? (The memory fix in this pull request helps: 540 MB instead of 1.1 GB.)
   - Does Spotify's web player work in there? If yes, nothing is lost. If no, every record plays through the Spotify app.
   - Is it acceptable that the Spotify app shows for a moment when it has to be woken?

   **Stop here if the room does not stay up,** or if the last two answers are both no.
2. **The shell.** The room as it is, full screen, with sign-in through the Spotify app, the Spotify remote control instead of the internet route, and the screen kept on. The web app stays online and unchanged. Collection and favorites move over with **Save a copy** and **Load a copy**.
3. **What only an app can do.** A tap you can feel when the needle lands, a notification at the end of a side, and a widget with the record you played last.
4. **One collection on both devices** through iCloud.
5. **Only if the web page itself turns out to be the limit:** rebuild the room natively. Apple no longer develops SceneKit, its older 3D kit, so that would mean RealityKit. I would not plan for this now.

**What I would need from you before step 1:** a yes to the 99 USD (or a Mac for the free route), and your devices for testing. I cannot run a real iPhone or iPad from here.

## Sources

Spotify's own pages could not be opened directly from where this was written, so those facts come from a search tool that reads them. Check them once more before paying for anything.

- Spotify: [access tiers](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers), [December 2026 changes](https://developer.spotify.com/blog/2026-12-08-updates-to-spotify-for-developers), [six months per sign-in](https://developer.spotify.com/blog/2026-06-18-refresh-token-expiration), [iOS kit](https://github.com/spotify/ios-sdk) (read directly), [web player](https://developer.spotify.com/documentation/web-playback-sdk), [developer policy](https://developer.spotify.com/policy), [design rules](https://developer.spotify.com/documentation/design)
- Reports from other developers, not official: [the web player inside an iPad app](https://community.spotify.com/t5/Spotify-for-Developers/Web-Player-not-supported-in-WKWebView-on-iPadOS/td-p/5138660), [it stops in the background](https://community.spotify.com/t5/Spotify-for-Developers/Web-Playback-SDK-behavior-inside-WKWebView-on-iOS/td-p/7456028), [waking the Spotify app](https://community.spotify.com/forum/en/discussion/7525466/feature-request-allow-ios-apps-to-wake-a-local-spotify-playback-session-without-starting-playback-o), [memory limits on iOS 26](https://discourse.threejs.org/t/memory-limit-crash-on-ios-26/86978)
- Apple: [free and paid membership](https://developer.apple.com/support/compare-memberships), [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/), [App Store rules](https://developer.apple.com/app-store/review/guidelines/), [from SceneKit to RealityKit](https://developer.apple.com/videos/play/wwdc2025/288/)
- GitHub: [free Mac builds for public repos](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
