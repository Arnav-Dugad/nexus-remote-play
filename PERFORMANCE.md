# Performance

All numbers below were **measured** on the primary development machine unless marked as a target. Nothing here is synthesized.

Test machine: ASUS ROG Strix G16 (G614JV) · Intel Core i7-13650HX (20 threads) · NVIDIA GeForce RTX 4060 Laptop GPU (driver 621.47) · 16 GB DDR5 · Windows 11 (build 26300) · 165 Hz internal display · Arnav Xbox Streaming 0.1.0, Electron 45.6.1.

## Measured results (2026-12-08)

### GPU enhancement cost per frame

Full chain enabled (range/colour + artifact reduction + deband → FSR 1 EASU → RCAS at 50 %), 1280×720 animated source, WebGPU timestamp queries (unquantized), median of 10 samples, each sample averaging the most recent frames:

| Output resolution | Total | Prepare | Upscale (EASU) | Sharpen (RCAS) |
|---|---|---|---|---|
| 1920×1080 | **0.36 ms** | 0.13 ms | 0.19 ms | 0.04 ms |
| 2560×1440 | **0.85 ms** | 0.19 ms | 0.50 ms | 0.12 ms |
| 3840×2160 | **1.76 ms** | 0.23 ms | 1.30 ms | 0.29 ms |

Target "basic GPU processing under 2 ms": met at every output, including 4K. A 1080p source (the real stream) adds cost mainly to the prepare pass (≈2.25× the pixels of 720p).

Enhanced presentation also adds roughly **one display refresh** of latency (≈6 ms at 165 Hz, ≈16.7 ms at 60 Hz), because the processed frame is presented on the compositor frame after the decoded frame arrives. The Competitive profile uses Direct presentation to avoid this.

### Application

| Metric | Result | Target |
|---|---|---|
| Cold start to visible window (packaged build) | 2.0–2.1 s before 0.43.0 (installed copy: 0.7 s typical, 1–2.2 s right after an update) | < 3 s ✔ |
| Window visible / first paint (development build, 0.43.0) | 240 ms / 500 ms after process start (was 500 ms / 500 ms: the window waited for the GPU process's first paint) | — |
| Idle CPU on Home (all Arnav Xbox Streaming processes, 30 s window) | 0.03 % of the machine (0.68 % of one core) | < 2 % ✔ |
| Idle private memory (5 processes) | ≈ 292 MB | — |
| Gamepad polling | 4 ms timer (≈ 250 Hz); measured live in Settings › Controller › Input tester | — |
| Installer size | 122 MB (NSIS), 111 MB (portable) | — |

### Time to real data after launch (real account, development build, 2026-12-08)

Measured from the main-process log (`starting` → first successful response):

| | Before 0.39.0 | 0.39.0 |
|---|---|---|
| Token requests to Xbox sign-in per launch | 6 (5 identical ones in parallel) | 0 (saved tokens still valid) |
| Console found | 3.8–4.7 s | 1.4 s |
| Recently played games from Xbox Live | 3.1–3.6 s | 1.6–2.7 s |
| First game tile on screen | 4.9 s | 0.17 s (cached answer, refreshed in the background; since 0.37.0) |

Renderer start (demo data, `startup` and `profile` capture flows): bundle evaluated about 40 ms after navigation, first React commit about 150 ms on a cold process launch and 25–50 ms on a reload; a reload with code and HTTP caches cleared paints in about 76 ms. Minifying the renderer bundle halved it (1.19 MB → 0.6 MB) but changed none of these numbers, so it stays unminified to keep log stack traces readable.

### Memory (development build, demo data, `memory` and `memorypages` capture flows, 2026-12-08)

* JavaScript heap stays at about 10 MB after visiting every page five times and starting and stopping three loopback streams (no growth: no leak in the interface).
* The GPU process grows with image and GPU caches and levels off. Picture (the live enhancement preview) was the largest contributor: each visit created a new WebGPU device. Since 0.59.0 one device is shared by the whole app and every GPU resource is released explicitly when a preview or stream ends; after 12 visits to Picture the GPU process levels off at about 400 MB instead of about 465 MB.
* Game pages keep only three of their up-to-eight full-size hero pictures in the page at a time.

### Not yet measured (requires a real console)

Decode time, client pipeline latency (receive → display), dropped frames, network RTT and multi-hour stability are measured **live** by the app (overlay and Network Lab) but have not been recorded in this document yet because no console was reachable during development. Fill in using the methodology below.

| Metric | Target | How Arnav Xbox Streaming measures it |
|---|---|---|
| Hardware decode time at 1080p60 | < 3 ms | `totalDecodeTime / framesDecoded` (WebRTC stats) |
| Client pipeline latency | < 10 ms added by Arnav Xbox Streaming where achievable | per frame: `expectedDisplayTime − receiveTime` (requestVideoFrameCallback); median and p95 |
| Dropped frames, healthy LAN | < 0.1 % | `framesDropped / (framesDecoded + framesDropped)` |
| Streaming stability | multi-hour | session history, stability score, reconnection count |

## Methodology

* **Never** report end-to-end input-to-photon latency from inside the app; it cannot be measured there. Arnav Xbox Streaming reports network RTT (ICE candidate pair), jitter-buffer delay, decode time, client pipeline latency and GPU cost separately.
* Report median, p95 and p99. Session summaries store median and p95 RTT; the engine keeps rolling windows for all metrics.
* GPU cost: Quality Studio (or the Engineering overlay) with the target profile; WebGPU timestamps per pass.
* Startup: the log line `Window ready N ms after process start`.
* Idle CPU: sum `TotalProcessorTime` of all `Arnav Xbox Streaming` processes over 30 s after the Home screen settles (PowerShell snippet in TESTING.md).

## Benchmarking Arnav Xbox Streaming against the official app and other clients (manual)

1. Same console, same network, same game scene (a static menu and a fast camera pan), same 1080p tier.
2. **Input-to-photon**: film the controller and the laptop screen with a 240 fps phone camera; count frames from button press to on-screen reaction; 20 presses per client; report median and p95.
3. **Image quality**: screenshots of the same paused frame; compare at 100 % zoom.
4. **Stability**: 60-minute session each; record freezes, reconnections and the stability score.
5. Repeat on LAN and on the Jubail → Manipal internet path, on Ethernet and on 5 GHz Wi-Fi.

## Optimizations in place

* Hardware decode and zero-copy GPU import (no CPU readback in the video path).
* Jitter buffer minimum = 0 in Competitive; the Adaptive Engine only adds buffering when measured jitter p95 exceeds 4 ms (verified by tests on clean 5–200 ms links).
* Renderer background throttling disabled; dedicated 4 ms input loop; state sent on change plus 32 ms heartbeat.
* `force_high_performance_gpu` by default so decode and render stay on the RTX GPU (no cross-adapter copy on Optimus laptops).
* Host ICE candidates are exposed (mDNS obfuscation off) so LAN sessions can connect directly.
* Overlay updates at 1 Hz with `contain: layout paint`; graphs drawn on small canvases.
