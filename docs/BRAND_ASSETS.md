# Brand assets (official images and logos)

Arnav Xbox Streaming ships with **original artwork only**. Official Microsoft/Xbox product images and logos are not
included in the repository or the release builds.

If you have a licence to use official assets, Arnav Xbox Streaming can display them. Two locations are checked, in order:

1. **Your user folder (recommended):** `%APPDATA%/NEXUS/brand`. Open it from Settings › Display ›
   Custom console and brand images. Files here never become part of the repository or release builds,
   and they survive every update. Restart Arnav Xbox Streaming after changing them.
2. **Bundled at build time:** `src/renderer/public/brand/`. This folder is git-ignored, so files stay on
   the build machine; local builds include them, GitHub release builds do not.

Any slot left empty keeps the original Arnav Xbox Streaming artwork. Each slot accepts `.svg`, `.png`, `.webp` or `.jpg`
(checked in that order). Product photos shot on a backdrop look best cut out to a transparent background.

| File name (without extension) | Where it appears | Recommended format |
|---|---|---|
| `console-series-x` | Home hero, console cards, connecting screen (Series X consoles) | Transparent PNG/WebP, about 800 px tall, product facing front-left |
| `console-series-s` | Same, for Series S consoles | Transparent PNG/WebP, about 800 px wide |
| `console-xbox-one` | Same, for Xbox One family consoles | Transparent PNG/WebP, about 900 px wide |
| `controller` | Reserved for controller screens | Transparent PNG/WebP, about 900 px wide |
| `hero-series-x`, `hero-series-s` | Home stage photo for that console type (anchored right, darkened on the left for text) | JPG/WebP 16:9, 1920 px wide, product right of centre |
| `tile-controls`, `tile-quality`, `tile-network`, `tile-consoles` | Home tile images | JPG/WebP 4:3, 960 × 720 |
| `xbox-button` | The Xbox button's logo on the on-screen controller and controller diagrams; drawn in the button's colour from the image's transparency | PNG/SVG with transparency, square, 256 × 256 |
| `logo-platform` | Next to console names and on the Home hero | SVG preferred, monochrome white works best on the dark UI |
| `logo-account` | Inside the "Sign in with Microsoft" button | SVG, 20 px display size |
| `hero-background` | Home hero backdrop (darkened automatically for legibility) | JPG/WebP, at least 2400 × 900 |

Before publishing builds that contain official assets:

* Make sure your licence covers **public redistribution** in an open-source repository and in
  downloadable installers, not just use inside the app.
* Follow any placement, colour and clear-space rules in the licence or brand guidelines.
* Keep the independence notice in Settings › About and the README accurate. If your agreement changes
  the relationship (for example, an official endorsement), update that text to match what it actually allows.
