<p align="center"><img src="resources/icon.png" width="96" alt="Arnav Xbox Streaming"></p>

<h1 align="center">Arnav Xbox Streaming</h1>
<p align="center"><b>A fast, independent Xbox Remote Play client for Windows.</b><br>
Low-latency streaming from your own Xbox, GPU image enhancement, an adaptive network engine and a clean interface.</p>

<p align="center">
  <a href="https://github.com/Arnav-Dugad/nexus-remote-play/releases/latest"><b>⬇ Download the latest release</b></a> ·
  <a href="#features">Features</a> ·
  <a href="#status">Status</a> ·
  <a href="#building-from-source">Build</a>
</p>

---

## Download and install

1. Open the **[latest release](https://github.com/Arnav-Dugad/nexus-remote-play/releases/latest)**.
2. Download **`Arnav-Xbox-Streaming-Setup-<version>.exe`** (installer, recommended, updates itself) or **`Arnav-Xbox-Streaming-Portable-<version>.exe`** (no install, no auto-update).
3. Run it. Builds are **not code-signed yet**, so Windows SmartScreen shows "Windows protected your PC": choose **More info → Run anyway**. You can verify the download against the SHA-512 in `latest.yml` on the release page.

Requirements: Windows 10 (1809+) or 11, 64-bit; an Xbox One or Xbox Series X|S with **remote features enabled**; the Microsoft account signed in on that console.

On the Xbox: *Settings › Devices & connections › Remote features › Enable remote features*, and set *Power mode* to *Sleep* so Arnav Xbox Streaming can wake it.

## Features

**Simple on purpose.** Three places: **Home**, **Games** and **Friends**. Everything the app can decide for itself (stream quality, network tuning, graphics card, audio device, sharpening, reconnection, recording, updates) happens automatically and has no setting. Settings holds only what needs you.

**While you stream, only the game is on screen.** No messages, banners or statistics; the toolbar appears only when you move the mouse to the bottom edge.

**Home**
- Your console with what it's playing right now, and one big **Play** (or **Resume**). Switch consoles, wake, restart or turn off from the same card.
- Problems only when there are any: a console setting to change, Xbox Live having trouble. Otherwise nothing.
- **Recently played** and **friends online**, with **Messages**.

**Games**
- Everything installed on the console and recently played, with your progress; open any game on the console and stream it in one step.
- **Game pages**: Store art and screenshots, what the game supports on Xbox, your progress and playtime, **friends who play it**, and an **achievement hunter** with guide links.

**Friends**
- Who's online and what they play, **popular with your friends**, a **head to head** with each friend, and a read-only **Messages** inbox.

**Profile** (your picture, top right): real achievement numbers and playtime, recent unlocks, easy wins, a share card, and your **Captures**.

**Streaming, all automatic**
- **Microsoft sign-in** on Microsoft's own page; tokens encrypted with Windows DPAPI and refreshed by themselves.
- **Remote Play** over LAN or the internet: video, stereo audio, controllers with rumble, always full screen, automatic reconnection, and a silent fresh start when the console begins a stream at 720p on a healthy connection.
- **Stream settings chosen for you** from your connection: the highest picture tier at home, steadier settings away, and **the Adaptive Engine** tuning buffering and recovery during the stream.
- **GPU enhancement** (WebGPU): FSR 1 upscaling with **auto sharpness** judged from each game's picture and learned per game.
- **Game network mode**: Wi-Fi streaming mode, best-performance power and priority while you play, all put back afterwards.
- **No controller needed**: keyboard & mouse take over when no controller is connected; click the game to start, F1 shows the keys. Your layout is remembered per game.
- **Captures**: screenshot (F8) and **save the last moments** (F6). **Mini player** (F3). **Statistics** (F2) only when you ask.
- **Phone as a second screen**: scan a QR code and your phone shows the game, live stats and the next achievements (read-only, secret link).
- **Updates** download by themselves and install when the app closes (verified by SHA-512, never mid-stream).
- Controller, keyboard and screen-reader friendly (every screen passes an automated accessibility audit).

## Status

Please read this before relying on it:

| Area | State |
|---|---|
| Sign-in, console list | **Verified with a real account** (Xbox app sign-in, 2026-12-08). Power commands not yet exercised on hardware. |
| Streaming session (provisioning, SDP/ICE, data channels, video) | **Verified on LAN with an Xbox Series X**: H.264 Main, direct host connection, 2 ms RTT, 0 % loss, stable 2.5-minute session. Internet (Saudi Arabia → India) streaming still to be verified. |
| 1080p | **Verified**: the console sends 1920×1080 once the client offers H.264 level 4.2 (it still lowers resolution itself when the network is tight). |
| Xbox Live data (achievements, playtime, rarity, presence, friends, profile colour, game features) | **Checked against a real account** with a read-only test before each release (see TESTING.md). |
| Audio, controller input, rumble | Implemented; not yet confirmed in a test report. |
| Enhancement pipeline, overlay, UI, settings, packaging, auto-update | Verified on Windows 11 with an RTX 4060 Laptop GPU. |
| Official Xbox imagery | Not bundled. Licensed assets can be added through brand slots, see [docs/BRAND_ASSETS.md](docs/BRAND_ASSETS.md). |
| Microphone | Experimental, off by default. |

See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) and the manual test checklist in [TESTING.md](TESTING.md). Bug reports are very welcome: **Report a problem** (Settings › Help or Ctrl K) opens a pre-filled issue and saves a privacy-safe diagnostics file to attach.

## Keyboard shortcuts while streaming

| Shortcut | Action |
|---|---|
| F1 | Keyboard & mouse key guide |
| Caps Lock | Switch keyboard layout: On foot → Driving → Menus |
| F2 | Cycle performance overlay |
| F3 | Mini player (small window on top) |
| F6 | Record that: save the last moments as a clip |
| F7 | Start / stop recording a clip |
| F8 | Screenshot (saved to Pictures\Arnav Xbox Streaming) |
| F9 | Mute / unmute |
| F10 | Request a keyframe |
| F11 | Toggle fullscreen |
| Ctrl+Alt+Q | Disconnect |
| Esc | Release the mouse (keyboard & mouse play) |
| Hold View + Menu | Xbox (Guide) button on a controller |

### Keyboard & mouse defaults

| Action | Keys / mouse |
|---|---|
| Move | W A S D (Left Alt = walk). In the Driving layout W accelerates, S brakes, Space is the handbrake |
| Look / aim | Mouse |
| Fire (RT) / Aim (LT) | Left click / Right click |
| A / B / X / Y | Space or Enter / Left Ctrl, C or Backspace / E or R / F |
| LB / RB | Q or mouse back / G or mouse forward |
| Sprint (left stick click) / Melee (right stick click) | Left Shift / V or middle click |
| D-pad | 1–4, arrow keys, mouse wheel (up/down) |
| View / Menu / Xbox button | Tab or M / P / Home |

Everything is remappable in Settings › Controls.

## Building from source

```bash
git clone https://github.com/Arnav-Dugad/nexus-remote-play.git
cd nexus-remote-play
npm ci
npm run dev          # run with hot reload
npm test             # 70+ unit and integration tests
npm run typecheck
npm run dist         # release\Arnav Xbox Streaming-Setup-<v>.exe and Arnav Xbox Streaming-Portable-<v>.exe
```

Node 22+ (developed with Node 24). Releases are built reproducibly by GitHub Actions from version tags (`.github/workflows/release.yml`).

## Documentation

[ARCHITECTURE](ARCHITECTURE.md) · [Research and foundation choice](docs/RESEARCH.md) · [PERFORMANCE](PERFORMANCE.md) · [SECURITY](SECURITY.md) · [TESTING](TESTING.md) · [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md) · [ROADMAP](ROADMAP.md) · [PROGRESS](PROGRESS.md) · [CHANGELOG](CHANGELOG.md) · [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md)

## Legal

Arnav Xbox Streaming is open source under the [MIT license](LICENSE). It is an independent project and is **not affiliated with, endorsed by or sponsored by Microsoft**. Xbox is a trademark of Microsoft Corporation. Arnav Xbox Streaming only connects to consoles signed in with your own account, using the same services as Microsoft's own clients. It does not modify consoles or bypass any authentication, entitlement or DRM.
