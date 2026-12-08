# Roadmap

## 0.1.x: hardening (next)

- Validate the full session flow on a real Xbox Series X over LAN and over the internet (Saudi Arabia → India); fix any protocol differences.
- Record real decode and client-pipeline latency figures in PERFORMANCE.md.
- Microphone: verify voice chat end to end; promote from experimental.
- Verify HEVC negotiation if consoles offer it to this client profile.

## 0.2: quality and comfort

- Code-signed releases (removes the SmartScreen warning; enables publisher verification of updates).
- Per-console profile memory and automatic profile choice by measured RTT.
- Optional experimental frame interpolation (optical flow, off by default, clearly labelled with its latency cost).
- HDR output path where the stream and display allow it.
- Localization of the interface.

## 0.3: platform

- Android client reusing `src/engine` with a native `SignalingTransport`.
- Optional Xbox Cloud Gaming support.
- In-app guided A/B test: direct vs. user-relay sessions with a statistical summary.

## Not planned

- Gameplay automation, macros, anti-recoil or anything that gives unfair advantages.
- Bypassing any Microsoft authentication, entitlement, region or DRM mechanism.
- Mandatory cloud services or telemetry.
