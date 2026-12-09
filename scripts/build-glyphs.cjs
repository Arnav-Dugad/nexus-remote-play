// Builds src/renderer/src/components/glyphs.ts from the NEXUS-Xbox-Icons pack: node scripts/build-glyphs.cjs <pack folder> src/renderer/src/components/glyphs.ts
const fs = require('fs'), path = require('path')
const [src, out] = process.argv.slice(2)
const files = []
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : p.endsWith('.svg') && files.push(p) } }
walk(path.join(src, 'svg'))
const entries = []
for (const f of files.sort()) {
  const base = path.basename(f, '.svg')
  if (base === 'microsoft-xbox') continue // the Xbox logo is a trademark: it only ever comes from the user's brand folder
  const set = f.includes(`${path.sep}mdi${path.sep}`) ? 'mdi' : 'fluent'
  const name = (set === 'mdi' ? base.replace(/^microsoft-xbox-/, '') : base).replace(/_/g, '-')
  const svg = fs.readFileSync(f, 'utf8').trim()
  const vb = /viewBox="([^"]+)"/.exec(svg)[1]
  const body = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
  if (/<script|on\w+=|href="(?!#)/i.test(body)) throw new Error('unexpected content in ' + f)
  entries.push([name, vb, body, set])
}
const lines = entries.map(([n, vb, b, set]) => `  ${JSON.stringify(n)}: { viewBox: ${JSON.stringify(vb)}, set: '${set}', body: ${JSON.stringify(b)} }`)
fs.writeFileSync(out, `/* Generated from the NEXUS-Xbox-Icons pack. Do not edit by hand.
 * Fluent UI System Icons: MIT, Copyright (c) 2020 Microsoft Corporation (github.com/microsoft/fluentui-system-icons).
 * Material Design Icons: Apache 2.0, Pictogrammers (pictogrammers.com). See THIRD_PARTY_NOTICES.md.
 * The Xbox logo itself is not included (it comes only from the user's brand folder). */
export const GLYPHS = {
${lines.join(',\n')}
} as const

export type GlyphName = keyof typeof GLYPHS
`)
console.log(entries.length, 'glyphs', fs.statSync(out).size, 'bytes')
