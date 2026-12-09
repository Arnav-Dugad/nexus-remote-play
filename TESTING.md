# Testing

## Automated tests

Run with `npm test` (Vitest). Last run: **145 tests, 6 files, all passing** (2026-12-08).

| Suite | Covers |
|---|---|
| `tests/protocol.test.ts` | Input packet byte layout (header, 23-byte gamepad frames, 28-byte metadata frames), round-trip of 4 pads, clamping, console vibration and server-metadata decoding; RFC 4380 Teredo decoding, IPv6 expansion, candidate processing/ordering, `toJSON` candidate shape; codec ordering for every preference, `b=AS` insert/replace, Opus stereo, negotiated-codec extraction; message/control envelopes |
| `tests/input.test.ts` | Radial and trigger deadzones, standard-mapping conversion and Y inversion, remapping, Guide chord timing; keyboard & mouse: WASD normalization, multiple keys per control, Ctrl as a game key, walk modifier, mouse-button and side-button mapping, wheel pulses, reset; mouse look: zero/anti-deadzone floor, saturation and direction, monotonicity and sensitivity, invert Y and vertical ratio, accumulation of high-rate events between polls, fast stop; merging, controller naming |
| `tests/adaptive.test.ts` | **Network simulation** with a deterministic PRNG: clean links at 5/30/60/100/150/200 ms RTT, 0.1 %, 1 %, 3 %, 5 % loss, variable jitter, sudden latency spike, sudden bandwidth reduction, Wi-Fi vs Ethernet, GPU overload, decoder overload, freeze/temporary disconnection, flapping link (hysteresis), jitter ceiling and Competitive (no adaptation); rolling percentiles; stability score; stats-collector deltas from synthetic `RTCStatsReport` entries and counter resets |
| `tests/settings.test.ts` | Taskbar launch-action allow-list; settings defaults, JSON round-trip, clamping and enum validation, ICE-server validation, built-in profile character, profile export/import with unique IDs and hostile-input sanitization; redaction of tokens, headers, e-mails, OAuth codes and public IPs |
| `tests/services.test.ts` | **Integration against a mock Microsoft / Xbox Live / gssv backend**: device-code sign-in with `authorization_pending` polling, gamertag resolution, secure-store persistence, sign-out wipe; XBL3.0 header and gssv token exchange; console list merge (streaming + SmartGlass); full session flow (play → Provisioning ×2 → Provisioned → SDP with 204 polling → ICE → keepalive → DELETE); device-profile tiers; console-side failure codes; 401 → token refresh → retry; SmartGlass power envelope; title-history parsing (https, box art, ordering); capture file-name guard; capture names by game (diacritics, trademark symbols, non-Latin fallback, traversal, local time, collisions, mapping back to the game); Store product-ID extraction and the Shell launch command; window placement on changed monitors; friends presence ordering and gamerpic host allow-list; achievement summaries (secret text, ordering, Gamerscore); ES256 request-signing byte layout and verification; `netsh wlan` parsing |
| `tests/ui-logic.test.ts` | Command-palette fuzzy matching, release-notes extraction for "What's new", the controller-menu hold trigger (fires once, never repeats while held, ignores taps), the weekly play summary (7-day window, partial sessions, most played game), the "Record that" replay buffer (staggered recorders always hold at least half a period, saving keeps the final chunk and keeps buffering) |

### Visual and in-app checks (development builds only)

`npx electron-vite build`, then run Electron with `NEXUS_USERDATA=<temp dir>` (never your real data), `NEXUS_CAPTURE=<output dir>` and `NEXUS_CAPTURE_ONLY=<flow>`; add `NEXUS_DEMO=1` for fictional account, consoles, games and friends. Flows:

| Flow | What it checks |
|---|---|
| `demo` | Screenshots of every page, the command palette, the shortcuts sheet, Captures and the connecting screen |
| `debugstream` | Starts a (demo) stream and writes `debug.json` with the stream area's size. **`contentRect` height must be the window height**: a 0 here is the blank full-screen stream bug fixed in 0.15.0 |
| `streamui` | With `NEXUS_DEMO_STREAM=1`, a loopback console in the page streams a test scene and reports a title: covers the streaming overlay, toolbar, Achievements, Switch game, Audio panels and the screenshot card; writes `streamui.json` (content height, video size, now-playing title) and `games.json` (tile sizes) |
| `streamui2` | With `NEXUS_DEMO_STREAM=1` and Record that on: F6 and F7 clips (checked in the Captures list, named after the game), the LB+RB+View controller menu with a simulated controller (writes `focus.json`: the first toolbar button must hold focus), F1 key guide, Ctrl+Alt+Q to the session summary |
| `streamui3` | With `NEXUS_DEMO_STREAM=1`: keyboard & mouse On (capture prompt, cheat sheet, Caps Lock layout chip), Engineering overlay graphs, Controllers and Stream settings panels |
| `gamesetup` | With `NEXUS_DEMO_STREAM=1`: remembers a profile for the demo game, reconnects on another profile and checks it switches while the game is in front and is restored afterwards (`gamesetup.json`) |
| `backup` | `NEXUS_BACKUP_FILE=<path>`, phase `export` then phase `import` into a fresh `NEXUS_USERDATA`: checks settings, game setups and pictures arrive, this PC's GPU choice is kept and no tokens are in the file |
| `vpad` | With `NEXUS_DEMO_STREAM=1` and keyboard & mouse on: opens the on-screen controller, holds and releases A with real mouse events; `vpad.json` must show the loopback console receiving A then its release (`consoleSaw: [0,16,0]`), no mouse capture after clicking the stream, and the pad moved by dragging |
| `library` | Library tab, opening a game page from it (shared-element transition), Back, and a game page opened from Home |
| `latency` | With `NEXUS_DEMO_STREAM=1`: Latency panel and the Game Network Mode status line; the log must show network mode turning on with the stream and restoring when it ends |
| `tilt` | Moves a real mouse across a game tile: it must tilt while hovered and reset afterwards (`tilt.json`); the `pad` flow shows the gliding focus outline |
| `vpadjump` | Measures every on-screen button's position before, during and after each press (`moves` must be empty) and records what the loopback console received (`received` must be each button then 0) |
| `mini` | Mini player on the loopback console: window 16:9 in the bottom-right corner and always on top, video still advancing, normal toolbar and overlay hidden; F3 restores the previous bounds (also full screen), disconnecting from the mini player restores the window, and `window-state.json` never holds the mini size |
| `sessioncard` | Loopback console: stream, disconnect, then Share on the session summary (with `NEXUS_DEMO_UNLOCK_AFTER_MS=11000` a demo achievement unlocks mid-stream and the summary must list it under "Unlocked this session"); the PNG must be 1200×630 and the clipboard must hold `image/png` (the test file is moved out of Captures) |
| `streamach` | Loopback console with `NEXUS_DEMO_UNLOCK_AFTER_MS=11000`: the in-stream Achievements panel lists the likeliest next unlocks first with rarity labels, and the achievement unlocked mid-stream is marked New |
| `palettefriend` | Demo: friends are absent from the empty search list, typing "quiet" finds QuietFalcon and Enter opens Friends on them; with `NEXUS_DEMO_STREAM=1` the stream toolbar shows the clock |
| `palettesettings` | Quick settings in search: "keep running", "xbox colour" and "friend notifications" are the top result and Enter changes the real setting (restored afterwards) |
| `tips` | Home tips: three quick "Next tip" clicks dismiss three different tips, a tip's action opens its page, × turns tips off (saved) |
| `xboxbutton`, `xbdiagram` | With an `xbox-button` image in the brand folder: the on-screen controller's Xbox button shows it (loaded, 18 px) and a press reaches the loopback console; the Settings controller diagram shows it too |
| `report` | Report a problem from Settings › About: the saved report file has the description but no Xbox user IDs or the typed email address; the GitHub issue link (recorded, not opened, in capture mode) is under 8000 characters |
| `guides` | A locked achievement opens to Watch a guide / Read tips (aria-expanded), and both open searches for that game and achievement |
| `h2h` | Head to head (demo): Gamerscores, games-led tally, closest race and catch-up facts, and a fact opens its game page |
| `messages` | Messages (demo inbox): Home unread badge, 5 conversations (friend, group, Xbox with https link, sent by you, attachment-only), Unread filter, the link is opened (recorded), Compare games shows that friend's head to head |
| `lowstart` | Needs `NEXUS_DEMO_STREAM=1`. The loopback console claims 1080p but sends 720p: a toast and an automatic fresh start after ~15 s, then a **Reconnect for 1080p** banner on the second low start; logs show the first frame and the console's reported size. With `NEXUS_LOWSTART_CONTROL=1` (an honest 720p console) nothing may appear for 70 s |
| `autosharp` | Needs `NEXUS_DEMO_STREAM=1`. Auto sharpness judges the loopback scene: the renderer's strength moves from the profile's to the auto value, **B · Profile** puts the profile's back and **A** returns, and the learned value is saved for title 1000 |
| `pictureab` | Picture: A/B on the test scene (B = auto), **Use B** sets the profile strength, the learned list shows each game and Forget removes one |
| `awaycheck` | Network Lab › Playing away from home? on this PC's real network (two public STUN servers): three steps complete, a verdict with the NAT type (and Xbox latency when signed in), the recommended profile switches with one click. Records no addresses |
| `companion` | Needs `NEXUS_DEMO_STREAM=1` and `NEXUS_COMPANION_ADDR=127.0.0.1` (no firewall prompt). Turns on Phone as a second screen in Settings: a QR code (decodes to the link) and a masked link; the state API answers idle, then live stats, title and 4 next achievements during a demo stream; no key gives 404; the page is captured in a 390×844 window |
| `calmstream` | Needs `NEXUS_DEMO_STREAM=1`. At the start of a stream nothing but the game is visible (no toolbar, messages, brand, statistics or banners, even with statistics saved as on); moving the mouse mid-screen shows nothing, at the bottom edge the toolbar appears (7 buttons and Disconnect); F2 shows statistics |
| `realmessages` | Read-only, real account: inbox rows, unread, Xbox messages, resolved gamertags and broken pictures as counts only (no names or text recorded) |
| `firstrun` | A brand-new user: every setup step can be reached (Continue/Skip) through to starting the first session, and What's new is not shown |
| `background` | Loopback console with "Keep running in the background" on: closing hides the window (not destroyed), a second launch shows it, closing mid-stream returns to Home (stream ended); with the setting off the final close quits the app |
| `xblstatus` | Xbox Live status: with real data (no outage) Home shows no banner and Network Lab reads "all services running"; with `NEXUS_DEMO=1 NEXUS_DEMO_XBL_DOWN=1` the Home banner and Network Lab line name the affected area |
| `friendalert` | Demo mode: two friend-list snapshots one check apart; Windows must show a notification for each change (`shown`), and selecting one must open Friends with that friend selected |
| `startup`, `profile` | Renderer start timing (`nx-eval`, `nx-layout`, `nx-first-commit` marks; first load and median of 7 reloads) and a CPU profile of a page load with code and HTTP caches cleared (self time per function) |
| `memory`, `memorypages`, `picture2` | Memory: JS heap, DOM size and per-process working set after visiting every page 5 times and 3 loopback streams (heap must stay flat); per-page GPU/renderer growth (`NEXUS_MEM_PAGES`, `NEXUS_MEM_ROUNDS`); Picture must measure GPU pass costs on a second visit (shared device) |
| `realcheck` | **Read-only, real account.** Run with `NEXUS_USERDATA` pointing at a *copy* of the app's data folder (`Local State`, `credentials.bin`, `settings.json`, `sessions.json`). Compares each recent game's achievement numbers with the achievements service (mismatches must be 0), records playtime coverage and rarity, checks the Recent unlocks feed and Easy wins against the service (`feed.json`, `easy.json`: `same` must be true; selecting an easy win must open its game page), and checks Profile, Library, a game page and Home for broken images (all must be 0). Delete the copy afterwards |
| `realhunter` | **Read-only, real account** (same data-copy rule). Records `firstTileMs` (time from page load to the first game tile; run twice to compare a cold start with a cached one), the now-playing card, and the achievement hunter on a real game page: *Easiest next* must be in falling rarity order, *Rarest unlocked* in rising order; broken images must be 0 |
| `realfriends` | **Read-only, real account** (same data-copy rule). Opens Friends from the Home rail and every friend in turn: each must show games or the privacy message; opens a shared game's page (broken images must be 0) |
| `realaccent` | **Real account** (same data-copy rule; sets and then resets the accent setting in the copy). Reads the profile colour, the applied `--accent` variables and the rendered primary button colours |
| `realcard` | **Real account** (same data-copy rule). Makes the Profile share card: the saved PNG must be 1200×630 and the clipboard must hold `image/png`; the test copies the card to its output folder and deletes it from Captures. Also fetches the gamerpic from Xbox Live's image host the way the theme-colour code does (`edsFetch.status` must be 200) |
| `streamerror` | Starts a demo stream with auto-reconnect off; after 60 s the error screen appears |
| `gameconnect` | Starts from the Jump back in tile: the connecting screen shows the game's art and name |
| `pad` | Drives the interface with a simulated controller (focus, LB/RB, Y search, zoom) |
| `osk` | Controller typing with a fake standard gamepad: A on Library search opens the keyboard, keys are reached with the D-pad, X/Y delete and add a space; the box and the preview must read `fo`, focus returns to the box, and the next B goes back |
| `a11y` | Demo mode: runs axe-core (development dependency) on 15 screens: Home, Library, Consoles, Keyboard & mouse, Captures, Picture, Network, five Settings sections, Profile, a game page and Friends. plus search, the controller keyboard and What's new, and with `NEXUS_DEMO_STREAM=1` the stream screen, each stream panel and the on-screen controller (26 in all). `a11y.json` must list no violations |
| `clip`, `copy`, `night`, `launch` | Real MP4 clip pipeline, clipboard image round trip, night-mode audio on a WebRTC loopback, taskbar launch action |

**Checking an Xbox Live answer before building on it.** `NEXUS_PROBE_IN=<probes.json> NEXUS_PROBE_OUT=<out.json> NEXUS_USERDATA=<data copy> npx electron .` (unpackaged builds only) runs read-only requests listed as `[{ "name", "url", "method"?, "contract"?, "body"?, "raw"? }]` and writes the *shape* of each answer (keys, types, URL hosts). `{xuid}` is the signed-in user; `{friend}` is a friend. Delete the output afterwards: answers about friends can contain personal details.

`npm run typecheck` runs the TypeScript compiler over the whole project (strict mode).

## Automated visual and performance checks (development builds)

```bash
npm run build
NEXUS_CAPTURE=<dir> NEXUS_USERDATA=<temp dir> npx electron .                      # screenshots of every main screen
NEXUS_CAPTURE_ONLY=bench NEXUS_CAPTURE=<dir> NEXUS_USERDATA=<temp> npx electron .  # GPU cost at 1080p/1440p/4K → bench.json
```

Capture mode is compiled out of effect in packaged builds (`app.isPackaged` guard) and uses an isolated profile directory. WebGPU validation errors are written to `<dir>/console.log`; a clean run has none.

Idle CPU measurement (PowerShell, packaged app on Home):

```powershell
function CpuMs { $s=0.0; foreach($x in Get-Process Arnav Xbox Streaming){ $s+=$x.TotalProcessorTime.TotalMilliseconds }; $s }
$t0=CpuMs; Start-Sleep 30; $t1=CpuMs; ($t1-$t0)/(30000*[Environment]::ProcessorCount)*100
```

## Manual verification checklist (requires a real Xbox and Microsoft account)

These could **not** be executed during development and must be checked on hardware before calling a release verified:

- [x] Sign in with "Sign in with Microsoft" (verified 2026-12-08). Still to check: sign in with a code; restart and stay signed in (fixed in 0.2.0); sign out.
- [x] Console appears (verified 2026-12-08). Still to check: Wake from Sleep; Restart; Turn off.
- [x] Start Remote Play on LAN: video appears (verified 2026-12-08: H.264 Main L4.2, host candidate, 2 ms RTT, 0 % loss, 1280×720 received for a 1080p request). Still to check: audio, controller, rumble.
- [ ] Overlay shows 1920×1080 (or 1280×720) at ~60 fps, H264, hardware decoder (`D3D11VideoDecoder`/`(HW)`), sensible RTT.
- [ ] Remote session over the internet (Saudi Arabia → India); note candidate types and RTT in Network Lab.
- [ ] Each profile (Competitive, Balanced, Cinematic, Long Distance) connects; Cinematic requests 1080p HQ.
- [ ] Unplug the network for 3 s → stream recovers; for 20 s → automatic reconnection succeeds.
- [ ] Put the laptop to sleep mid-session → on resume Arnav Xbox Streaming reconnects.
- [ ] Disconnect the controller mid-game → no stuck input on the console.
- [ ] Switch audio output (e.g. Bluetooth headphones) mid-session; unplug the selected device → falls back to default.
- [ ] Console message dialog (e.g. a system prompt) appears in Arnav Xbox Streaming and the chosen button is honoured.
- [ ] Keyboard & mouse in a game with no controller connected (Auto mode): click-to-capture, mouse look feel at default settings, Esc release, F1 key guide, wheel and side buttons, holding Ctrl + W does not close the window; plug a controller in mid-session and confirm Auto pauses keyboard & mouse.
- [ ] Experimental microphone: party chat audio reaches the other side.
- [ ] Screenshot saved to Pictures\Arnav Xbox Streaming.
- [ ] Two-hour session: no memory growth beyond a few hundred MB, stability score recorded.
- [ ] Install via `Arnav Xbox Streaming-Setup`, auto-update from the previous release, uninstall leaves no program files.
