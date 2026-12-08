# Progress log

Living state of the project, kept so work can resume after a context reset. Newest first.

## 2026-12-08: v0.1.0

### Phase status

| Phase | Status | Notes |
|---|---|---|
| 1 Research | ✅ Done | `docs/RESEARCH.md`. Chose Electron/libwebrtc + portable TS engine + WebGPU. |
| 2 Functional vertical slice | ✅ Implemented, ⚠ unverified on hardware | Auth (XAL + device code), consoles, power, session signaling, WebRTC, 4 data channels, input, audio, video. Integration-tested against a mock backend only. |
| 3 Performance | ✅ Done | HW decode path, zero-copy WebGPU, jitter-buffer control, rVFC frame timing, GPU timestamps, NEXUS Adaptive, reconnection. |
| 4 Premium interface | ✅ Done | Design tokens, all screens, overlay, controller navigation. Visually checked via capture mode. |
| 5 Advanced | ✅ Done (except interpolation) | Profiles, Quality Studio, Network Lab, remap/KBM/tester, diagnostics export. Frame interpolation deliberately not implemented (see limitations). |
| 6 Validation | ✅ Automated / ⚠ manual pending | 72 tests passing, typecheck clean, GPU bench, startup, idle CPU. Manual console checklist in TESTING.md not yet executed. |
| 7 Distribution | ✅ Done | NSIS installer + portable, GitHub Actions release on tags, auto-update via GitHub Releases. Unsigned. |

### Key facts for the next session

* Repo: https://github.com/Arnav-Dugad/nexus-remote-play (public). Release by pushing a tag `vX.Y.Z` after bumping `package.json` version; the `Release` workflow builds and publishes installer, portable, `latest.yml` and blockmap.
* Dev visual check: `NEXUS_CAPTURE=<dir> NEXUS_USERDATA=<tmp> npx electron .` after `npm run build`.
* Engine entry: `src/engine/streamSession.ts`; signaling: `src/main/xbox/xhome.ts`; auth: `src/main/auth/xboxAuth.ts`.
* Python edits on Windows write CRLF: use `newline=''`, and avoid `\n` escapes inside Python strings that are meant for TypeScript.

### Next steps

1. Run the TESTING.md manual checklist with the real Series X (Jubail) from India; fix any protocol differences found.
2. Record decode time, client pipeline latency and dropped frames in PERFORMANCE.md.
3. Code-signing certificate → signed releases.
4. Experimental optical-flow frame interpolation behind a flag.
5. Microphone verification; HEVC negotiation test.
