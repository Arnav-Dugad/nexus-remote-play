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

**Your Xbox, at a glance**
- **Starts instantly**: your games, friends and consoles appear straight away from the last visit and refresh in the background. The window opens at once.
- **What's running on your Xbox right now**, with the game's own status line, and a **Resume** button.
- **Game pages**: Store art and screenshots, what the game supports on Xbox (4K, 120 fps, HDR, couch co-op…), your progress and playtime, **friends who play it**, and an **achievement hunter** that lists the locked achievements most players already have first.
- **Profile**: real achievement numbers and Xbox playtime (checked against Xbox Live), **recent unlocks** by day, **easy wins**, your next Gamerscore milestone, rarest achievements, and a **share card** image you can paste anywhere.
- **Phone as a second screen**: scan a QR code and your phone shows the game, live stream stats and the next achievements over your home Wi-Fi (read-only, secret link).
- **Friends**: who's online and what they play, **popular with your friends**, a **head to head** with each friend (Gamerscore, games led, closest race), side-by-side progress in games you both play, a read-only **Messages** inbox, optional **Windows notifications** when friends come online, and an option to keep running in the notification area.
- **Library**: everything installed on the console, with your progress and playtime; open any game on the console and stream it in one step.
- **Consoles**: what each console is running, and a **setup check** that tells you exactly what to change on the Xbox when Remote Play can't work. Home also warns you when **Xbox Live itself** has problems.
- **This week on Xbox**: your real playtime this week, per game, plus **achievements unlocked during each stream**.
- **Your colours**: the interface can take your **Xbox profile colour** (made readable automatically), and each game page takes its own colour from the box art.

**Streaming**
- **Microsoft sign-in** on Microsoft's own page (browser window or a code at microsoft.com/link). Arnav Xbox Streaming never sees your password; tokens are encrypted with Windows DPAPI and refreshed automatically.
- **Console management**: all consoles on the account, power state, storage, favourites, wake/turn off/restart, one-click streaming of the last console.
- **Remote Play** over LAN or the internet: video, stereo audio, controllers with rumble (including impulse triggers where Windows exposes them), fullscreen or windowed, automatic reconnection, graceful sleep/resume.
- **Streaming profiles**: Competitive, Balanced, Cinematic, Long Distance (tuned for international links such as Saudi Arabia → India), plus unlimited custom profiles you can duplicate, rename, import and export.
- **the Adaptive Engine**: a deterministic engine that watches RTT, jitter, loss, bitrate, decode and GPU time, and adjusts the jitter buffer, requests recovery keyframes and steps enhancement down, with an explanation for every change.
- **GPU enhancement** (WebGPU): FSR 1 (EASU + RCAS), CAS, Lanczos, debanding, compression-artifact reduction, colour controls, render at native/1080p/1440p/1600p/4K, live before/after split, **auto sharpness** judged from each game's picture and learned per game (with A/B), **measured** per-pass GPU cost.
- **Performance overlay**: Minimal / Detailed / Engineering (frame-interval, RTT and jitter-buffer graphs), movable and scalable.
- **Network Lab**: Wi-Fi and link details, latency to your Xbox streaming region, route trace, per-session RTT/jitter/loss/bitrate history, automatic diagnosis, direct-vs-relay comparison, an **away-from-home check** (NAT type, relay or direct, the profile to use), privacy-safe diagnostic export.
- **No controller needed**: full keyboard & mouse play. Keys and mouse drive a virtual Xbox controller, so every game works. Raw mouse input, tunable mouse look (sensitivity, curve, anti-deadzone, smoothing), remappable keys, mouse buttons and wheel, a walk modifier, an F1 key guide, and Auto mode that turns it on whenever no controller is connected.
- **Controllers**: Xbox, Elite, DualSense, DualShock 4 and standard gamepads; deadzones, remapping, live input diagram with measured polling rate, Xbox-button chord.
- **Mini player** (F3): the stream in a small always-on-top window in a corner of the screen.
- **Game network mode**: Wi-Fi streaming mode, best-performance power and priority while you play, all put back afterwards.
- **Captures**: screenshots, clips and **Record that** (save the last moments), plus a shareable card for each session.
- **On-screen controller** for menus, and an **on-screen keyboard** so you can search with just a controller.
- **Auto-update** from GitHub Releases, verified by SHA-512, never mid-session.
- Controller, keyboard and screen-reader friendly UI (every screen passes an automated accessibility audit), reduced-motion support.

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

See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) and the manual test checklist in [TESTING.md](TESTING.md). Bug reports are very welcome: **Report a problem** (Settings › About, Network Lab or Ctrl K) opens a pre-filled issue and saves a privacy-safe diagnostics file to attach.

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

Everything is remappable in Settings › Controller.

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
