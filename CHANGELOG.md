# Changelog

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
