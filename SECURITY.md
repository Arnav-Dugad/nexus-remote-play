# Security and privacy

## Reporting a vulnerability

Please open a private security advisory on GitHub (Security › Report a vulnerability) rather than a public issue.

## Authentication

* Sign-in always happens on Microsoft's own pages: either an isolated `BrowserWindow` (separate session partition, sandboxed, no preload, no Node, only Microsoft login domains, pop-ups denied) or the OAuth device-code flow at microsoft.com/link. Arnav Xbox Streaming never asks for, receives or stores a password.
* The Xbox app flow uses PKCE (S256) and a random `state` that is checked on return, plus ECDSA P-256 proof-of-possession signatures on device/SISU/XSTS requests.
* Client identifiers are Microsoft's public Xbox client IDs, as used by other open-source Xbox clients. They are not secrets; Arnav Xbox Streaming contains no private secrets.

## Credential storage

* Only what is needed to stay signed in is persisted: refresh token, the device signing key, the latest SISU token, gamertag and XUID, plus the current Xbox Live web token and streaming token (both short-lived; kept so a restart needn't fetch new ones, dropped on sign-out, refresh, or when a service rejects them).
* Stored in `%APPDATA%\NEXUS\credentials.bin` (the data folder keeps the app's original name so data survives the rename), encrypted with Electron `safeStorage`, which uses **Windows DPAPI** bound to the current Windows user.
* If OS encryption is unavailable, Arnav Xbox Streaming refuses to persist credentials instead of writing plain text.
* Short-lived service tokens (XSTS, gssv) live only in main-process memory.
* "Sign out" and "Delete all local data" remove the credential file and clear the sign-in partition.

## Process and IPC hardening

* Renderer: `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`. The preload exposes a fixed, typed API (`window.nexus`) and nothing else.
* Tokens never cross into the renderer: all Xbox REST calls happen in the main process.
* Every IPC handler validates argument types and sizes; power commands are allow-listed; external links are limited to `https:`.
* Content Security Policy: `script-src 'self'`, no remote content, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`.
* Main-window navigation is locked to the bundled UI; new windows are denied (https links open in the default browser).
* Permissions: only microphone (`media`), fullscreen and sanitized clipboard writes are granted; everything else is denied. The sign-in partition is denied all permissions.
* TLS certificate validation is never disabled.

## Messages

* The Messages view reads the Xbox inbox (`xblmessaging.xboxlive.com`, read-only) and looks up the gamertags of people who aren't on your friends list (`profile.xboxlive.com` batch). Nothing is sent.
* Message text is kept only in memory (30 seconds in the main process, the open window's memory in the renderer). It is never written to disk, logged or included in diagnostics. Signing out clears it with the other cached account data.
* Links inside messages open in the browser only when they are `https://` web links; app links and other schemes are dropped.

## Auto sharpness

* Every few seconds during a stream the renderer copies a 256×144 crop of the decoded frame to an in-memory canvas and computes three numbers (detail, contrast, blockiness). Pixels are never saved or sent; only the chosen strength per game (a number and the game's name, keyed by title ID) is stored in settings.

## Away-from-home check

* Runs only when the user clicks **Check my connection** in Settings › Help. One WebRTC connection asks two public STUN servers (`stun.l.google.com:19302`, `stun.cloudflare.com:3478`) for this network's outside address and port, to tell direct-friendly ("cone") NATs from symmetric ones. The servers see the public IP address, as any website does; the app sends nothing else, and the addresses are not stored, logged or shown.

## Phone companion (second screen)

* Off by default. When the user turns it on, a small HTTP server listens on this PC's **private** IPv4 address only (10/8, 172.16/12, 192.168/16; never a public or virtual-adapter address), on a free port.
* Every request must carry a 144-bit random key (from the QR code), compared in constant time; anything else gets 404. The key is new each time the companion is turned on and each time the app starts. GET only; no cookies or CORS; `Content-Security-Policy: default-src 'none'` with inline script/style only, images only from Xbox and Microsoft Store image hosts; `X-Frame-Options: DENY`; `Referrer-Policy: no-referrer`.
* It serves only the game in front, stream statistics, the console's name and the next locked achievements. No tokens, account IDs, gamertags of friends or network addresses. Values pushed from the stream screen are type-checked and length-limited, and game art must be an `https://` URL.
* Plain HTTP on the home network: anyone who can see that Wi-Fi traffic could read these statistics. Windows asks for firewall permission the first time; allowing **private networks only** is enough.

## Logging and diagnostics

* All log lines and diagnostic reports pass through `src/shared/redact.ts`: JWTs, bearer/XBL3.0 headers, MSA tokens, long opaque blobs, OAuth `code`/`state`, e-mail addresses, public IP addresses, Xbox user IDs inside service addresses (`xuid(…)`) and 16-hex-digit console IDs are removed; sensitive keys (token, gamertag, xuid, credential…) are masked in structured data. Unit tests cover this.
* **Report a problem** sends nothing by itself: it saves the redacted report to Documents and opens a pre-filled GitHub issue in the user's browser, where they read and edit everything before posting. The issue text holds only the redacted description, app version, OS, GPU, display and a one-line summary of the last session.
* Updater errors are logged as one line (HTTP headers including cookies are dropped).
* Logs rotate daily and keep 7 days. Crash minidumps are stored locally and **never uploaded**.
* Arnav Xbox Streaming has **no telemetry**. It contacts only Microsoft/Xbox Live services, your console, GitHub (update checks, which can be turned off) and any STUN/TURN server you configure yourself.
* Xbox Live data shown in the app (your title history from titlehub, your friends' presence from peoplehub, your profile's gamertag, Gamerscore and gamerpic, achievements) is fetched with your own token and never written to logs or reports beyond counts. So screens can draw instantly, the last answers (your games, profile, friends and their recent games, consoles, achievements) are cached on this PC in the app's own storage, separately for each account and removed when you sign out; a daily snapshot of per-game play minutes (title IDs, names and minute counts only, kept 60 days) gives the "this week on Xbox" figure; and box art and gamerpics are loaded only over HTTPS from Xbox image hosts allowed by the renderer's Content-Security-Policy.
* Game pages and the library read the public Microsoft Store catalog (displaycatalog.mp.microsoft.com) without signing in; only public Store product IDs are sent.
* Setup files (Settings › Other PCs) contain settings, profiles, key maps, per-game and per-network setups and, optionally, brand images and play history. They never contain sign-in tokens. On import every part is validated: settings go through the normal sanitizer, images must be allow-listed names with matching PNG/JPEG/WebP signatures or script-free SVG under 8 MB, and history records are type-checked and capped at 100.
* Taskbar jump-list launches accept only `--nx-action=play:<console id>` or `--nx-action=page:<known page>`; any other value is ignored.

## Updates

* electron-updater downloads from GitHub Releases over HTTPS and verifies the **SHA-512** in `latest.yml` before installing.
* Releases are currently **unsigned** (no code-signing certificate). When a certificate is configured (`CSC_LINK`/`CSC_KEY_PASSWORD` secrets in CI), electron-builder signs the installer and electron-updater additionally verifies the Authenticode publisher. Unsigned builds are never described as signed.
* Updates are downloaded only when the user chooses and installed on restart, never during a session.

## Dependencies

* Runtime dependency: `electron-updater` only (plus Electron itself). `npm audit --omit=dev` reported 0 vulnerabilities at release time.
* `package-lock.json` pins exact versions; CI uses `npm ci`.

## Platform rules Arnav Xbox Streaming follows

No console modification, developer mode or jailbreaking. No bypassing of authentication, entitlement, region or DRM checks. Only consoles linked to the signed-in account are listed and streamed.
