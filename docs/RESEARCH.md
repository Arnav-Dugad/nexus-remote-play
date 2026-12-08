# Phase 1 research: existing implementations and foundation choice

Research date: 2026-12-08. Repositories were cloned and read (not executed). Licenses were verified with the GitHub API.

## Projects reviewed

| Project | License | Last push | Approach | Xbox home streaming status | Notes |
|---|---|---|---|---|---|
| unknownskl/greenlight | MIT | 2026-12-07 | Electron + Next.js; new modular `player` (TypeScript, browser WebRTC, WebGPU render) and `platform` packages | Working in releases; new player is mid-rewrite | Best documentation of the xHome WebRTC data-channel protocol (input packet layout, message/control channels, Teredo handling). |
| unknownskl/xal-node | MIT | 2026-12-07 | Node library for Xbox app (XAL/SISU) authentication | Working | Proof-of-possession signing, SISU authenticate/authorize, XSTS, gssv login. |
| unknownskl/xbox-xcloud-player | MIT | 2025-11 | Original TypeScript WebRTC player | Superseded by Greenlight `player` | Historical reference. |
| Geocld/XStreamingDesktop | MIT | 2026-11-02 | Electron + Nextron; uses `xstreaming-player` | Working, actively maintained, widely used | Most complete *currently working* session flow: `/v5/sessions/home/play`, state polling, SDP/ICE exchange with 204 polling, keepalive every 30 s, SmartGlass power commands, XAL (default) and MSAL device-code sign-in. |
| Geocld/xstreaming-player | MIT | 2026-06 | TypeScript WebRTC player | Working | Data channel configuration, vibration report parsing (offset layout), codec preference by H.264 profile, bitrate SDP munging. |
| redphx/better-xcloud | MIT | 2026-11-18 | Userscript for xbox.com | Working (xCloud and Remote Play in the browser) | Device-profile tiers (`android` 720p, `windows` 1080p, `tizen` 1080p HQ). |
| DJJunova/Distalink | AGPL-3.0 | 2026-12-07 | Native C++ (libdatachannel, FFmpeg D3D11VA, SDL3, WebView2 UI) | README states Xbox support was "checked end to end against a pretend console", not a real one | Shows a native path is possible, but its Xbox path is unverified on hardware and AGPL would force NEXUS to be AGPL. **No code used.** |
| moonlight-stream/moonlight-qt | GPL-3.0 | 2026-12-06 | Native Qt/C++ | Not applicable (NVIDIA GameStream/Sunshine protocol, not Xbox) | Reference for low-latency presentation ideas only. **No code used.** |
| Chucker/chiaki | — | — | — | Repository does not exist (HTTP 404) | The active PlayStation client is chiaki-ng (AGPL); not relevant to Xbox. |
| kirtarget/jadebox | — | — | — | Repository does not exist (HTTP 404) | — |

## What the Xbox home streaming protocol actually is

Established from the MIT sources above:

1. **Authentication**: Microsoft account → Xbox Live user token → XSTS tokens for `http://xboxlive.com` (console list, power) and `http://gssv.xboxlive.com/` (streaming) → `POST https://xhome.gssv-play-prod.xboxlive.com/v2/login/user` returns a `gsToken` plus a list of streaming regions.
2. **Session signaling (HTTPS REST)** against the region `baseUri`: `POST /v5/sessions/home/play` → poll `/state` until `Provisioned` → `POST/GET /sdp` (offer/answer) → `POST/GET /ice` (candidates) → `POST /keepalive` every 30 s → `DELETE` to end.
3. **Media and input (WebRTC)**: DTLS-SRTP video (H.264) and Opus audio; four SCTP data channels: `input` (binary reports, protocol `1.0`), `control` (`controlV1`, JSON), `message` (`messageV1`, JSON handshake/transactions), `chat` (`chatV1`).
4. **Resolution tier** is selected through the device profile (`X-MS-Device-Info` header and `settings.osName`), not through SDP. Remote Play delivers at most 1080p60.

## Options evaluated

| Option | Protocol compatibility | Latency / quality | Effort and risk | Verdict |
|---|---|---|---|---|
| A. Native C++ (libdatachannel + FFmpeg/NVDEC + D3D11 + Qt) | Must re-implement SRTP/RTCP feedback, NACK, PLI, jitter buffer, A/V sync and congestion feedback that libwebrtc already does; only verified against a mock console by the one project that tried it | Potentially lowest overhead, but loss recovery on a lossy 3,000 km link depends on exactly the parts that would be rewritten | Months; high risk of subtle incompatibility | Rejected for v0.x |
| B. Native app embedding a full libwebrtc build | Excellent | Excellent | libwebrtc build is a multi-hour, multi-GB toolchain; heavy maintenance | Rejected (cost/benefit) |
| **C. Electron (Chromium libwebrtc) + TypeScript engine + WebGPU renderer** | **Same WebRTC stack Microsoft's own browser client uses** | Chromium decodes H.264 on the GPU (D3D11/DXVA, NVDEC on NVIDIA), adaptive jitter buffer with `jitterBufferTarget`, NACK/PLI/FEC, zero-copy `importExternalTexture` into WebGPU | Fast to build, proven by Greenlight/XStreaming | **Chosen** |

## Decision

NEXUS uses option C, with these structural rules:

* REST signaling and authentication run in the Electron **main process** (Node), never in the renderer, so tokens never reach web content and there are no CORS workarounds.
* The streaming **engine** (`src/engine`) is plain TypeScript with no Electron or React imports. It talks to signaling through an injected `SignalingTransport` interface so it can be hosted elsewhere (for example an Android WebView shell) later.
* Code reuse: NEXUS re-implements the documented protocol behaviour in its own code rather than copying files. The MIT projects above are credited in `THIRD_PARTY_NOTICES.md`. No GPL/AGPL code was used.
