# Arnav Xbox Streaming architecture

See [docs/RESEARCH.md](docs/RESEARCH.md) for the project comparison and why this architecture was chosen.

## Process model

```
┌──────────────────────────── Electron main process (Node) ────────────────────────────┐
│ auth/xboxAuth.ts   Microsoft sign-in (XAL/SISU + device code), token refresh, XSTS     │
│ auth/signer.ts     ECDSA P-256 proof-of-possession request signing                    │
│ xbox/xhome.ts      gssv xHome REST: consoles, session play/state/sdp/ice/keepalive    │
│                    SmartGlass (xccs): device list, WakeUp / TurnOff / Reboot          │
│ stores.ts          DPAPI credential store · settings.json · session history          │
│ diagnostics.ts     interfaces, Wi-Fi (netsh), TCP latency probe, tracert, GPU info    │
│ updater.ts         electron-updater against GitHub Releases                           │
│ log.ts             redacted rotating logs (7 days)                                    │
│ index.ts           GPU switches, security policy, IPC, crash recovery, lifecycle      │
└──────────────▲────────────────────────────────────────────────────────────────────────┘
               │ typed IPC (contextBridge, sandboxed preload, IpcResult envelopes)
┌──────────────┴───────────────── Renderer (Chromium, sandboxed) ──────────────────────┐
│ src/engine  (no Electron / React imports — portable)                                  │
│   streamSession.ts   state machine, RTCPeerConnection, 4 data channels, reconnection  │
│   protocol/          input packet codec · Teredo/ICE · SDP munging · channel messages │
│   input/             Gamepad API @250 Hz, deadzones, remap, Guide chord, KBM, rumble  │
│   render/            direct <video> path · WebGPU enhancement pipeline (WGSL)         │
│   audio/             output routing, device fallback, experimental microphone        │
│   stats/             getStats() → per-second snapshot, rolling percentiles           │
│   adaptive/          the Adaptive Engine (deterministic, hysteresis + cooldowns)          │
│ src/renderer (React UI) design tokens · screens · overlay · charts                   │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

`src/shared` holds types, settings schema/validation, profiles and redaction. It has no platform dependencies and is used by both sides.

## Streaming pipeline

```
Xbox Series X ── internet ──► NIC ──► Chromium libwebrtc
                                       ├─ SRTP/RTCP, NACK + RTX, PLI, (ULP/Flex)FEC
                                       ├─ adaptive jitter buffer  ◄── jitterBufferTarget (the Adaptive Engine)
                                       ├─ H.264 hardware decode (D3D11 / DXVA → NVDEC on NVIDIA)
                                       ▼
                         <video> element (GPU texture, no CPU copy)
                 ┌─────────────────────┴─────────────────────┐
         Direct presentation                        Enhanced presentation
   compositor / overlay plane (lowest latency;      requestVideoFrameCallback →
   driver RTX VSR can apply here)                   importExternalTexture (zero-copy) →
                                                     prepare (range, artifacts, deband, colour) →
                                                     upscale (bilinear | Lanczos2 | FSR1 EASU) →
                                                     sharpen (RCAS | CAS) → canvas (output res)
```

Per-frame measurements: `requestVideoFrameCallback` gives `receiveTime` and `expectedDisplayTime` for every frame, so **client pipeline latency** (network receive → expected on-screen) is measured, not estimated. GPU cost per pass uses WebGPU timestamp queries.

Frame metadata (RTP timestamp, receive/decode/render times) is reported back to the console on the input channel, as the official client does.

## Session state machine

`idle → starting → provisioning → negotiating → connecting → streaming`

* `connecting → streaming` happens on the first presented frame, not merely on ICE success.
* Loss detection: ICE `failed`, ICE `disconnected` for more than 5 s, message channel closed, or keepalive 404.
* Recovery: neutral input sent immediately (no stuck buttons) → old session deleted → new session with exponential backoff (1, 2, 4, 8 … 15 s), up to the configured attempts. Authentication and console-side failures are not retried.
* Windows sleep: the session is released on `suspend` and re-established on `resume`.

## Input path

Gamepad API polled every 4 ms (independent of display refresh). Each physical pad gets a virtual slot 0–3. State is sent immediately on change and as a 32 ms heartbeat, so a lost report can never leave a button held. Keyboard/mouse merge into slot 0. On disconnect, focus loss or session end, a neutral report is sent.

## the Adaptive Engine

Inputs (1 Hz): RTT, jitter, loss, bitrate, decode time, dropped frames, inter-frame σ, GPU pass cost, link type, display refresh.
Conditions: healthy, bandwidth congestion, latency spike, sustained loss, Wi-Fi interference, decoder overload, GPU overload, unstable pacing.
Controls it owns: jitter buffer target (within the profile's ceiling, raised quickly, lowered slowly after 30 s stable), keyframe requests, enhancement level (full → light → direct).
Recommendations only: resolution tier (needs a new session; never applied silently). Bitrate is controlled by the console encoder using WebRTC congestion feedback; Arnav Xbox Streaming can only set an advisory `b=AS` ceiling at negotiation.
Every action produces a plain-language explanation shown in the UI.

## Settings and profiles

All persisted data is validated by `sanitizeSettings` / `sanitizeProfileSettings` on load and import (clamped ranges, enum checks, unknown keys dropped). Built-in profiles are immutable; custom profiles can be duplicated, renamed, imported and exported (`.nexus-profile.json`).

## Security boundaries

See [SECURITY.md](SECURITY.md). In short: sandboxed renderer, context isolation, no Node in web content, strict CSP, navigation lock, IPC argument validation, tokens only in the main process, DPAPI at rest, redacted logs.

## Portability (Android later)

`src/engine` and `src/shared` only depend on web platform APIs. An Android host needs to provide a `SignalingTransport` and port `auth`/`xhome` (pure HTTPS + ECDSA).
