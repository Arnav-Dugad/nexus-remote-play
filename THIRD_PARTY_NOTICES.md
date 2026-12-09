# Third-party notices

Arnav Xbox Streaming is MIT-licensed. It builds on the following work. No GPL or AGPL code is included.

## Protocol knowledge (independent re-implementation, no files copied)

The Xbox home-streaming protocol is not publicly documented by Microsoft. Arnav Xbox Streaming's implementation of authentication, session signaling, data-channel messages and the input packet format follows the behaviour documented in these MIT-licensed projects:

| Project | Copyright | License |
|---|---|---|
| [Greenlight](https://github.com/unknownskl/greenlight) | Copyright (c) 2019 UnknownSKL (Jim Kroon) | MIT |
| [xbox-xcloud-player](https://github.com/unknownskl/xbox-xcloud-player) | Copyright (c) UnknownSKL (Jim Kroon) | MIT |
| [xal-node](https://github.com/unknownskl/xal-node) | Copyright (c) 2023 UnknownSKL (Jim Kroon) | MIT |
| [XStreamingDesktop](https://github.com/Geocld/XStreamingDesktop) and [xstreaming-player](https://github.com/Geocld/xstreaming-player) | Copyright (c) 2024 Geocld | MIT |
| [Better xCloud](https://github.com/redphx/better-xcloud) | Copyright (c) 2023 redphx | MIT |
| [prismarine-auth](https://github.com/PrismarineJS/prismarine-auth) (request-signing scheme) | Copyright (c) PrismarineJS | MIT |

```
MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## Image-processing algorithms

`src/engine/render/shaders.ts` contains WGSL implementations of algorithms published by AMD:

* **AMD FidelityFX Super Resolution 1.0** (EASU and RCAS): Copyright (c) 2021 Advanced Micro Devices, Inc. MIT License.
* **AMD FidelityFX Contrast Adaptive Sharpening**: Copyright (c) 2020 Advanced Micro Devices, Inc. MIT License.

AMD, FidelityFX and FSR are trademarks of Advanced Micro Devices, Inc. Arnav Xbox Streaming is not endorsed by AMD.

## Icons

`src/renderer/src/components/glyphs.ts` is generated from these icon sets (the Xbox logo is not included; it is only ever loaded from the user's own brand folder):

| Icons | Copyright | License |
|---|---|---|
| [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons): trophies, medals, ribbons, stars, locks, controller buttons, bumpers, triggers, consoles, controllers, games, chat | Copyright (c) 2020 Microsoft Corporation | MIT |
| [Material Design Icons](https://pictogrammers.com/library/mdi/): controller battery, View and Menu buttons, trophy variants | Copyright (c) Pictogrammers | Apache License 2.0 |

The Apache License 2.0 text is at https://www.apache.org/licenses/LICENSE-2.0.

The controller drawing (`ControllerDiagram`) is original artwork made for this app.

## Runtime and build dependencies

| Component | License |
|---|---|
| Electron (includes Chromium, Node.js, libwebrtc, FFmpeg components) | MIT; Chromium and bundled components under their own licenses, shipped as `LICENSES.chromium.html` inside the installed app |
| electron-updater, electron-builder | MIT |
| React, React DOM | MIT |
| koffi (calls Windows XInput for controller battery levels) | MIT |
| qrcode-generator (QR codes for the phone companion), Kazuhiko Arase | MIT |
| Vite, electron-vite, Vitest, TypeScript | MIT / Apache-2.0 (TypeScript) |
| axe-core (development only: accessibility audit; not shipped in the app) | MPL-2.0 |

## Reviewed but not used

* **Distalink** (AGPL-3.0) and **moonlight-qt** (GPL-3.0) were reviewed for architecture comparison only. No code was used.

## Trademarks

Xbox, Xbox Series X|S and Xbox One are trademarks of Microsoft Corporation. DualSense and DualShock are trademarks of Sony Interactive Entertainment. NVIDIA, RTX and DLSS are trademarks of NVIDIA Corporation. Arnav Xbox Streaming is independent and not affiliated with or endorsed by any of these companies.
