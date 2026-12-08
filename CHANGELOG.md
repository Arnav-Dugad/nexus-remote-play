# Changelog

## 0.2.0 (2026-12-08)

First release after a real-console test (sign-in, console discovery and a LAN session with an Xbox Series X all worked).

**Fixes from the first real session**
- Sign-in is now remembered between launches. Credentials were read before Windows DPAPI was ready, so the saved sign-in was ignored at startup.
- Keyboard & mouse: mouse capture (pointer lock) was blocked by the permission policy; it is now allowed and uses raw, unaccelerated mouse input where Windows supports it.
- Touch-layout messages from the console are ignored silently instead of being logged.
- Diagnostic reports now also mask console IDs and Wi-Fi network names.

**Visuals**
- Redesigned Home: full-width console hero, live status, request chips, stats strip (last session, round trip, resolution received, stability) and recent sessions with RTT sparklines.
- Console cards with large visuals, storage bars and status badges; grouped sidebar with a one-click console status card.
- Connecting screen with the console visual and pulse animation (respects reduced motion).
- Live interactive controller diagram in the input tester and onboarding.
- New original console illustrations, ambient lighting and refined card surfaces.
- Brand-asset slots: licensed official product images and logos can be dropped into `src/renderer/public/brand/` (see docs/BRAND_ASSETS.md); original artwork is used otherwise.

**Diagnostics**
- Sessions now record the requested resolution tier, every resolution actually received (with time spent at each) and the size reported by the console. Network Lab explains when the console sent less than requested.

## 0.1.0 (2026-12-08)

First public release.

**Streaming**
- Xbox Remote Play (xHome) over LAN and internet: WebRTC video (hardware-decoded H.264), stereo Opus audio, controller input with rumble, console message dialogs.
- Automatic reconnection with backoff; neutral input on any interruption; sleep/resume handling; keyframe recovery.
- Four tuned profiles (Competitive, Balanced, Cinematic, Long Distance) plus custom profiles with import/export.
- NEXUS Adaptive: jitter-buffer control, keyframe recovery and GPU-load management with explanations.

**Image**
- WebGPU enhancement: FSR 1 (EASU + RCAS), CAS, Lanczos, debanding, artifact reduction, colour controls, output up to 4K, before/after split, measured GPU cost. Full chain costs 0.36 ms at 1080p and 1.76 ms at 4K on an RTX 4060 Laptop GPU.

**Tools**
- Performance overlay (Minimal / Detailed / Engineering), Network Lab, input tester, controller remapping, keyboard & mouse mapping, diagnostics export with redaction.

**App**
- Microsoft sign-in (browser or device code), DPAPI-encrypted credentials, console power controls, onboarding, searchable settings, controller-navigable UI, auto-update from GitHub Releases.

**Known limitations**: not yet verified against a real console; unsigned build. See KNOWN_LIMITATIONS.md.
