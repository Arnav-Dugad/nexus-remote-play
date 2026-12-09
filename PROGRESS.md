# Progress log

Living state of the project, kept so work can resume after a context reset. Newest first.

## Autonomous improvement plan (started 2026-12-08, user away; continue until told to stop)

Release in batches; before every release: typecheck, `npm test`, `npm run build`, demo capture review
(`NEXUS_DEMO=1 NEXUS_CAPTURE_ONLY=demo NEXUS_CAPTURE=<dir> NEXUS_USERDATA=<tmp with brand/ copy> npx electron .`).
Never commit brand images (they live in `%APPDATA%/NEXUS/brand`). Use the Edit tool (not Python) for text containing backslashes.

- [x] v0.5.0: redesign Consoles/Settings/Network/Picture/Onboarding/connecting screen; motion system (tab pill, stagger, skeletons, reduced-motion); Ctrl+K command palette; session summary after playing; "What's new" after update
- [x] v0.6.0: recently played games (titlehub, box art) on Home; now-playing title in stream; clip recording; Captures gallery
- [x] v0.7.0: TV/controller-first polish, text-size setting, launch game on console, further refinements
- [x] v0.8.0: friends presence rail, games in search, taskbar jump list
- [x] v0.9.0: achievements for the game being played, per-game progress, controller menu in stream
- [x] v0.10.0: Jump back in tile, copy screenshots, shortcuts sheet, global F11
- [x] v0.11.0: restart-to-update, weekly play summary, hero drift
- [x] v0.12.0: audio night mode (verified on real WebRTC loopback audio), WCAG AA text contrast, game tile labels
- [x] v0.13.0: captures named and filtered by game, local-time file names
- [x] v0.14.0: Record that (rolling replay buffer, F6)
- [x] v0.15.0: FIX blank full-screen stream (content in 0-height grid row since v0.4), game-aware connecting screen
- [x] v0.16.0: plain-language reconnecting, error screen on console photo
- [x] v0.17.0: screenshot flash + thumbnail card; full audit of Settings, onboarding and stream error/reconnect screens
- [x] v0.18.0: loopback demo console for in-stream UI checks; stream toasts at top; honest codec label; switcher grid fix
- [x] v0.19.0: FIX stream toolbar focus (component remounted every render); quiet Adaptive Engine; pad hint placement
- [x] v0.20.0: FIX empty overlay graphs (in-place array mutation); cheat sheet placement; loopback handshake
- [x] v0.21.0: render-performance clean-up (inline components hoisted)
- [x] v0.22.0: What's new lists every skipped version; developer notes kept out of the user changelog
- [x] v0.23.0: silent console status polling on Home/Consoles
- [x] v0.24.0: quick settings in search; no What's new on downgrade
- [x] v0.25.0 (from the user's real-console report): Windows per-app GPU preference; Home-screen title (00000000) handling; unknown-title cache. Report confirmed 1080p (L4.2 answer, 1920x1080 for 206 s at 13-15 Mb/s), friends/achievements/titlehub 200, launch command 200
- [x] v0.26.0: game-specific setups, live quality badge, less distraction while playing (user-requested batch 1 of 4)
- [x] v0.27.0: game-themed interface + animated game backgrounds
- [x] v0.28.0: achievement showcase + stats page (Profile)
- [x] v0.29.0: connection advisor, auto-profile by network, controller battery (koffi + XInput; asarUnpack verified in a local --dir build)
- [x] v0.30.0: whole-setup export/import between PCs (user request)
- [x] v0.31.0: on-screen virtual controller (release always reaches the console); full visual sweep
- [x] v0.32.0: console library (xccs installedApps), game pages (public Store catalog; trailers are CDN-restricted so screenshots cycle instead), shared-element view transitions
- [x] v0.33.0: Game Network Mode (WlanSetInterface media-streaming + background-scan off, as Moonlight does; power overlay; priority) + Latency Lab (palette validated with the dataviz checker)
- [x] v0.34.0: gliding focus + 3D tilt
- [x] v0.36.0 (user: "only Gamerscore is correct"; "test every feature"): verified against the real account. titlehub's achievement decoration missing for 28/39 titles → achievements history (contract 2 + 1 for 360); rarity needs contract 4; MinutesPlayed via userstats batch; images-eds rejects w/h (400) → artUrl sizes Store images only; Store 9998 placeholder dates hidden; vpad 'down' class collision fixed. realcheck: 0 mismatches, 0 broken images
- [x] v0.64.1 (user's diagnostics, 2026-12-09): refresh() no longer drops valid web/gssv XSTS tokens (morning launch made an extra 1.1 s XSTS). Report also showed: 44-min GTA VI session at 1080p, 2 ms RTT, stability 100; 4 short sessions at 720p although the console reported 1920x1080 (console's own choice); installed-build first paint 2.3 s after start (window shown at 0.33 s)
- [x] v0.64.0: Home tips (settings.tips; dismiss computes the current tip at save time: fixed a double-dismiss on quick clicks found by the `tips` flow)
- [x] v0.63.1: friend watcher makes no requests while streaming
- [x] v0.63.0: weekly Xbox playtime from daily snapshots of MinutesPlayed (per account in localStorage, 60 days); real account snapshot: 36 games / 59,960 min. Shows once a day-old snapshot exists
- [x] v0.62.0: Consoles setup check (pure `setupChecks`; real account: Xbox One S remote features off → a note since the Series X is ready)
- [x] v0.61.0: in-stream achievements panel uses achievementView + rarity tiers + New badge from session baselines (`streamach` flow)
- [x] v0.60.1: more quick settings in search (`palettesettings` flow)
- [x] v0.60.0: What's new highlights mode (>3 versions; `noteHighlights`, every released version yields one, tested against CHANGELOG.md); FIX Modal effect re-ran every render (new onClose) and stole focus; a11y 26/0
- [x] v0.59.0: memory: JS heap flat (no UI leak); GPU process growth traced to Picture (new WebGPU device per visit) → shared device + explicit release (plateau ~400 MB vs ~465 MB over 12 visits); hero slideshow keeps 3 images. Flows: `memory`, `memorypages` (NEXUS_MEM_PAGES / NEXUS_MEM_ROUNDS), `picture2`
- [x] v0.58.0: achievements unlocked this session (baseline per title at stream start, diff on the summary now and +20 s); sessioncard flow with NEXUS_DEMO_UNLOCK_AFTER_MS=11000 shows "Clean sweep +20 G"
- [x] v0.57.0: Xbox Live status (public xnotify servicestatusv6 JSON with Accept: application/json; all-clear verified live; outage simulated with NEXUS_DEMO_XBL_DOWN=1 in the `xblstatus` flow)
- [x] v0.56.0: game page "Friends who play this" (realfriends: FH4 → 4 friends with dates/progress matching their lists); Home console tiles show running game
- [x] v0.55.0: Friends "Popular with your friends" (friend title lists through the shared swr cache, 4 at a time); real account shows Fortnite/FC 26 matching friends' last-seen dates
- [x] v0.54.0: per-console now playing on Consoles (shared `runningOn` with the family-ambiguity guard); real account: Xbox One S ↔ Minecraft mapped correctly. `realpages` flow screenshots Consoles/Network/Captures/Keyboard with real data
- [x] v0.53.0: tray/background mode + start with Windows (login item with --hidden; verified the Run key is written and removed with a throwaway entry). `background` loopback flow: close hides, second-instance shows, close mid-stream ends the stream, setting off really quits
- [x] v0.52.0: friends in the command palette (only when typing), stream toolbar clock (own component, ticks on the minute); `palettefriend` flow
- [x] v0.51.0: Gamerscore milestone bar on Profile. Full regression before it (streamui, vpadjump, mini, osk, friendalert, a11y 26/0, realcheck 0 mismatches / 0 broken, feed + easy wins identical): all green
- [x] v0.50.0: session share card from the post-stream summary (`sessioncard` loopback flow: PNG 1200×630 + clipboard); formatDuration shows seconds under a minute
- [x] v0.49.0: Profile share card (canvas 1200×630, images via main-process `imageData` data URLs so the canvas stays exportable); `realcard` flow: PNG 1200×630 saved + clipboard image/png (test file removed from the user's Captures). FIX artColor added w/h to images-eds URLs (400) → now 200 and decodes
- [x] v0.48.0: Library tiles show progress + Xbox playtime (from recent titles), sort by most played / progress; realcheck records `lib.mine` (GTA VI 8% · 53 h = 3201 min, matches)
- [x] v0.47.0: game features from titlehub `decoration/detail` attributes (probed on the real account: platform-tagged, min/max players); realhunter now dismisses What's new and finds tiles by content (aria-labels were removed in 0.46.0)
- [x] v0.46.1: a11y flow extended to 26 screens/states (stream + panels + vpad, palette, OSK, What's new): 11 more fixed (danger red #ef7068, label-in-name, region landmark, scrollable region)
- [x] v0.46.0: axe-core audit (`a11y` flow, devDependency) on 15 screens: 53 violations → 0 (label-in-name, contrast incl. readable --game-accent-text, heading order via Card h2, ARIA roles, InfoTip as button)
- [x] v0.45.0: Profile easy wins; realcheck compares them with an independent computation from the achievements service (identical) and opens the game page from one
- [x] v0.44.0: on-screen keyboard for controllers (A on a text box; X delete, Y space, B close); `osk` flow drives it with a fake standard gamepad and checks the box value, preview, focus return and B-back
- [x] v0.43.0: window shown at creation (240 ms) instead of ready-to-show (500 ms; the gap is GPU-process start on the dGPU, measured with dom-ready at 274 ms); static logo splash in index.html, identical to the store's placeholder
- [x] v0.42.0: accent from the Xbox profile colour (profile setting PreferredColor → dlassets-ssl colour JSON); OKLCH lightness adjustment so white-on-accent and accent text reach 4.5:1; all 21 Xbox profile colours tested (fixture); `realaccent` flow on the real account: #1081ca → #0b79bf (4.67:1)
- [x] v0.41.0: friend notifications (main-process watcher, 2 min, favourites by default, none while streaming or focused); `friendalert` flow: real Windows notifications shown, click opens Friends on that friend
- [x] v0.40.0: Profile recent unlocks timeline + month totals; realcheck compares the feed with the achievements service (identical on the real account) and dismisses What's new first
- [x] v0.39.0: startup: single-flight web/gssv tokens (was 5 parallel XSTS per launch), web + gssv tokens persisted in the DPAPI store (console found 1.4 s vs 3.8–4.7 s, real account), 401 from an Xbox web host → drop token and retry once. Renderer profiling (`startup`, `profile` flows): JS is not the bottleneck; minify gave no measurable gain and was reverted
- [x] v0.38.0: mini player (F3): always-on-top 16:9 corner window, restores bounds/maximized/full screen, window-state not saved while mini; `mini` loopback flow checks bounds, on-top, video advancing, restore from full screen and after disconnect
- [x] v0.37.1: FIX class-name clashes (.now-playing in the stream toolbar, .ach-list in the stream panel). **Lesson: grep app.css and the .tsx files for every new class name before adding styles**
- [x] v0.37.0: instant start (stale-while-revalidate cache per account in localStorage; real account: first tile 4854 ms cold → 174 ms cached), now playing from userpresence (contract 3, `devices[].titles[]` placement Full), achievement hunter (contract 4 rarity), Friends page (peoplehub gamerScore/friendedDateTimeUtc; friend titlehub + achievements history readable), Store screenshots de-duplicated (listed once per platform). New read-only probe tool (`devProbe.ts`) and flows realhunter/realfriends. Mediahub screenshots/gameclips search returned empty for the user, so console captures were not built (cannot be verified)
- [x] v0.35.0 (from the user's screenshots): library game detection (contentType + Store ProductKind), app art fallbacks, placeholder dates; on-screen controller frees the mouse, draggable, verified through the loopback console's decoded input

## 2026-12-08: v0.3.1

* Report 2: 1080p and 1080p-HQ tiers both decoded 1280×720 at ~6 Mb/s while the console's `serverResolution` was 1920×1080. Hypothesis: Chromium offers H.264 level 3.1 (`…1f`), so the console caps at 720p. Added `raiseH264ReceiveLevel` (level 4.2, on by default via `experimental.h264Level42`), automatic fallback to the stock offer, and `summary.negotiation` (offered levels + answer fmtp) in session records. **The next report decides it.**
* Brand assets: user-supplied images processed into cutouts and installed to `%APPDATA%/NEXUS/brand`, served via `nexus-brand://` (slot-name allow-list). The repository contains none; `src/renderer/public/brand/*` is git-ignored.
* Python edits with backslashes keep breaking files: use the Edit tool for docs/tests containing `\n`, `\r` or Windows paths.

## 2026-12-08: v0.3.0

* Full keyboard & mouse play: Auto/On/Off mode (Auto = on when no pad), velocity-based mouse look with anti-deadzone/curve/smoothing over raw `pointerrawupdate` deltas, remappable mouse buttons/wheel, walk modifier, new PC-style default keymap, capture prompt, F1 key guide, test area in Settings. Settings schema migrated (`keyboardMouse`/`mouseSensitivity` → `kbmMode`/`mouse`/`mouseMap`).
* App shortcuts moved to F-keys + Ctrl+Alt+Q; default Electron menu removed (Ctrl+W/Ctrl+R accelerators).
* Release workflow fixed to avoid duplicate releases (draft first, verify, publish).
* Not yet verified in a real game: mouse-look feel and defaults (tune `MOUSE_FULL_SPEED`, anti-deadzone, curve from user feedback).

## 2026-12-08: v0.2.0

* **First real-console test (from the user's diagnostic report):** XAL sign-in, console discovery and a 2.5-minute LAN session with an Xbox Series X worked (H.264 Main L4.2, host candidate, 2 ms RTT, 0 % loss, stability 96). The console sent 1280×720 at about 6 Mb/s for a 1080p request.
* Bugs found and fixed: credentials read before DPAPI was ready (sign-in not remembered); pointer lock denied by the permission handler; noisy touch-layout log line; console ID and SSID now redacted in reports.
* Visual redesign (Home hero, console media cards, grouped sidebar, connecting screen, live controller diagram) and brand-asset slots for licensed official imagery (`docs/BRAND_ASSETS.md`). No official assets are in the repo.
* Sessions now record requested tier vs. received resolutions.
* Dev-only demo mode: `NEXUS_DEMO=1` (unpackaged builds only) serves fictional account/console/session data for UI review.
* Next: internet test Jubail → Manipal, confirm audio/controller/rumble, compare the 1080p and 1080p HQ tiers on Ethernet.

## 2026-12-08: v0.1.0

### Phase status

| Phase | Status | Notes |
|---|---|---|
| 1 Research | ✅ Done | `docs/RESEARCH.md`. Chose Electron/libwebrtc + portable TS engine + WebGPU. |
| 2 Functional vertical slice | ✅ Implemented, ⚠ unverified on hardware | Auth (XAL + device code), consoles, power, session signaling, WebRTC, 4 data channels, input, audio, video. Integration-tested against a mock backend only. |
| 3 Performance | ✅ Done | HW decode path, zero-copy WebGPU, jitter-buffer control, rVFC frame timing, GPU timestamps, NEXUS Adaptive, reconnection. |
| 4 Premium interface | ✅ Done | Design tokens, all screens, overlay, controller navigation. Visually checked via capture mode. |
| 5 Advanced | ✅ Done (except interpolation) | Profiles, Quality Studio, Network Lab, remap/KBM/tester, diagnostics export. Frame interpolation deliberately not implemented (see limitations). |
| 6 Validation | ✅ Automated / ⚠ manual pending | 72 tests passing, typecheck clean, GPU bench, startup, idle CPU. Manual console checklist in TESTING.md not yet executed. |
| 7 Distribution | ✅ Done | NSIS installer + portable, GitHub Actions release on tags, auto-update via GitHub Releases. Unsigned. |

### Key facts for the next session

* Repo: https://github.com/Arnav-Dugad/nexus-remote-play (public). Release by pushing a tag `vX.Y.Z` after bumping `package.json` version; the `Release` workflow builds and publishes installer, portable, `latest.yml` and blockmap.
* Dev visual check: `NEXUS_CAPTURE=<dir> NEXUS_USERDATA=<tmp> npx electron .` after `npm run build`.
* Engine entry: `src/engine/streamSession.ts`; signaling: `src/main/xbox/xhome.ts`; auth: `src/main/auth/xboxAuth.ts`.
* Python edits on Windows write CRLF: use `newline=''`, and avoid `\n` escapes inside Python strings that are meant for TypeScript.

### Next steps

1. Run the TESTING.md manual checklist with the real Series X (Jubail) from India; fix any protocol differences found.
2. Record decode time, client pipeline latency and dropped frames in PERFORMANCE.md.
3. Code-signing certificate → signed releases.
4. Experimental optical-flow frame interpolation behind a flag.
5. Microphone verification; HEVC negotiation test.
