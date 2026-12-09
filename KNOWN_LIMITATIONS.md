# Known limitations

Honest list of what Arnav Xbox Streaming 0.3 does not do, does not do yet, or cannot do.

## Verification status

* Verified with real hardware (2026-12-08): Xbox app sign-in, console discovery, and a LAN Remote Play session with an Xbox Series X (video, keepalive, clean disconnect).
* Verified with the user's console (2026-12-08, v0.24.0): a 1080p stream (H.264 level 4.2 in the answer, 1920x1080 for the whole session at 13-15 Mb/s on LAN); title history, friends and achievements requests succeed; the launch command is accepted (HTTP 200).
* Resolution is still the console's choice: an earlier session with the same level-4.2 answer stayed at 1280x720 and about 6 Mb/s.
* Not yet verified: internet streaming across countries, rumble, power commands, whether a launched game actually opens, sleep/resume, reconnection, microphone. See [TESTING.md](TESTING.md).

## Resolution observed in the first real session

* Second report (0.2.0): the 1080p HQ tier also decoded at 1280×720 while the console reported a 1920×1080 stream, which points at negotiation rather than the tier. 0.3.1 advertises H.264 level 4.2 for receiving (Chromium's default level 3.1 limits a sender to 720p). Whether this unlocks 1080p is **not yet verified**.
* First report: with the 1080p tier requested over 5 GHz Wi-Fi, the console sent **1280×720 at about 6 Mb/s**. Arnav Xbox Streaming requests the tier exactly as Better xCloud and XStreaming do (device profile + `osName`); the Xbox encoder then picks the resolution from its own bandwidth estimate and can change it during a session. From 0.2.0 every session records the requested tier and all resolutions received so this can be diagnosed. Try the **1080p HQ** tier and Ethernet to compare.

## Limits of the Xbox Remote Play service

* **Resolution**: Remote Play sends at most 1080p at 60 fps. Arnav Xbox Streaming can request 720p, 1080p or 1080p HQ (a higher bitrate tier). It can **upscale** for display but never labels the stream as anything other than its measured resolution. There is no native 1440p/4K Remote Play stream.
* **Codec**: H.264 is what consoles negotiate for this client type today. HEVC is offered only if both Chromium and the console support it; Arnav Xbox Streaming shows the negotiated codec. AV1 is not offered by Xbox Remote Play.
* **Bitrate**: chosen by the console's encoder. Arnav Xbox Streaming can only send an advisory ceiling (`b=AS`) at negotiation and pick the device tier.
* **Mid-session resolution changes** need a new session; the Adaptive Engine recommends them instead of applying them silently.
* **Low starts**: the console sometimes starts a stream at 720p and stays there. When the connection is healthy, the app restarts the stream once (at most once every 10 minutes per console) and otherwise offers a button; a restart takes a few seconds and cannot be avoided because the resolution is fixed for a session.
* **Xbox Cloud Gaming** (xCloud) is out of scope for this release.
* **Game Network Mode** changes Windows' power mode to Best performance during a stream and restores it afterwards; if the app is force-closed mid-stream the power mode stays at Best performance (the Wi-Fi changes are always undone by Windows).
* **Latency Lab** measures everything on this PC and the network round trip; the console's capture and encode time is a fixed typical value (8 ms) because the console does not report it.
* **Record that** runs two staggered recorders (10 Mb/s each) for as long as it is on, using the GPU video encoder and up to about 150 MB of memory; saved moments are 30 to 60 seconds long because recordings can only be cut where a recorder started.
* **Night mode** routes stream audio through WebAudio (a compressor), which adds a few milliseconds of audio latency while it is on.
* **Opening games** needs the console to be on with Remote features enabled, and only works for games that have a Microsoft Store product ID in your title history. Otherwise the stream still starts and you open the game from the console's Home.
* **Messages** are read-only and show each conversation's newest message. Images, clips and invites only show on Xbox, and sending needs Xbox's chat service, which this app does not use.
* **Party chat** status isn't shown: Xbox's party service returned nothing to check against on the test account, so it can't be verified.
* **Remote downloads** (watching or starting installs on the console) aren't possible: Xbox's remote-management service exposes the installed list and launching games, but none of its download or install-queue lists (eight list names were tried; all are rejected as invalid).

## Platform / engine limits

* **Exclusive-mode WASAPI audio** is not available inside Chromium. Audio uses shared-mode WASAPI with WebRTC's own A/V synchronisation.
* **Controller battery level** is not exposed by the Windows Gamepad API, so it is not shown.
* **Xbox (Guide) button**: Windows/XInput hides it from applications; use the View + Menu hold (configurable), or the Home key in keyboard & mouse play.
* **Keyboard & mouse are translated to a virtual controller.** A console in Remote Play receives controller input, so games see a gamepad: mouse look is stick-based (with tunable curve and anti-deadzone), not 1:1 pointer aiming, and in-game prompts show controller buttons. Native mouse/keyboard reports exist in the streaming protocol for some cloud titles but are not supported for console Remote Play by Arnav Xbox Streaming.
* **Windows-reserved keys**: the Windows key, Alt+Tab and Ctrl+Alt+Del cannot be captured. Esc always releases the mouse. Pressing Shift five times can open the Windows Sticky Keys prompt; turn that shortcut off in Windows Settings › Accessibility › Keyboard.
* **Impulse-trigger rumble** depends on Chromium/Windows support for `trigger-rumble` on that controller.
* **DualSense adaptive triggers / touchpad / gyro** are not forwarded (the Xbox protocol has no equivalent).
* **Xbox Wireless Adapter** works when Windows exposes the controller as a standard gamepad (normal case).
* **NVIDIA RTX Video Super Resolution / RTX HDR** are applied by the NVIDIA driver to video elements and must be enabled in NVIDIA settings. They can only act in **Direct** presentation and Arnav Xbox Streaming cannot detect or measure when the driver applies them.
* **DLSS / frame generation** require motion vectors and depth from the game engine; a compressed video stream has neither, so they are not offered.
* **Motion interpolation** is not implemented. A credible implementation needs optical flow and adds at least one frame of latency; it is on the roadmap as an experimental, off-by-default option.
* **Enhanced presentation** adds about one display refresh of latency compared with Direct presentation (≈6 ms at 165 Hz).
* **GPU selection** applies at launch only (Chromium command-line switch), so changing it requires a restart.
* **True input-to-photon latency** cannot be measured from inside the client; Arnav Xbox Streaming shows network RTT, decode time and client pipeline latency separately and documents a camera-based method in PERFORMANCE.md.

## Networking

* Internet propagation delay cannot be reduced by client software. Jubail ↔ Manipal is about 3,000 km, so about 30 ms RTT is the physical floor even on a perfectly straight fibre; real routes are longer.
* An optional user-controlled TURN relay is supported, but it can add latency as easily as remove it. Measure with Network Lab before keeping it. Arnav Xbox Streaming never uses a relay by default and runs no servers of its own.
* Route tracing uses `tracert` to the streaming region (Microsoft's servers), not to the console, because the console's address is only known inside a session.

## Distribution

* Releases are **not code-signed** yet, so SmartScreen warns on first run. Updates are still verified by SHA-512.
* The portable build does not auto-update.
* Uninstalling keeps settings in `%APPDATA%\NEXUS`; use Settings › Privacy › Delete all local data first for a complete removal.
