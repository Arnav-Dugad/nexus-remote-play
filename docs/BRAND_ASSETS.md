# Brand assets (official images and logos)

NEXUS ships with **original artwork only**. Official Microsoft/Xbox product images and logos are not
included in the repository or the release builds.

If you have a licence from Microsoft to use official assets, NEXUS can display them. Put the files in
`src/renderer/public/brand/` using the names below, then rebuild (`npm run dist`, or push a release tag).
Any slot left empty keeps the original NEXUS artwork. Each slot accepts `.svg`, `.png`, `.webp` or `.jpg`
(checked in that order).

| File name (without extension) | Where it appears | Recommended format |
|---|---|---|
| `console-series-x` | Home hero, console cards, connecting screen (Series X consoles) | Transparent PNG/WebP, about 800 px tall, product facing front-left |
| `console-series-s` | Same, for Series S consoles | Transparent PNG/WebP, about 800 px wide |
| `console-xbox-one` | Same, for Xbox One family consoles | Transparent PNG/WebP, about 900 px wide |
| `controller` | Controller tester and onboarding (shown faintly behind the live input diagram) | Transparent PNG/WebP, top view, about 900 px wide |
| `logo-platform` | Next to console names and on the Home hero | SVG preferred, monochrome white works best on the dark UI |
| `logo-account` | Inside the "Sign in with Microsoft" button | SVG, 20 px display size |
| `hero-background` | Home hero backdrop (darkened automatically for legibility) | JPG/WebP, at least 2400 × 900 |

Before publishing builds that contain official assets:

* Make sure your licence covers **public redistribution** in an open-source repository and in
  downloadable installers, not just use inside the app.
* Follow any placement, colour and clear-space rules in the licence or brand guidelines.
* Keep the independence notice in Settings › About and the README accurate. If your agreement changes
  the relationship (for example, an official endorsement), update that text to match what it actually allows.
