import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { accentPalette, contrast, SURFACES } from '../src/renderer/src/lib/accent'

// Every Xbox profile colour (primaryColor of dlassets-ssl.xboxlive.com/public/content/ppl/colors/000NN.json).
const XBOX = JSON.parse(readFileSync(new URL('./fixtures/xbox-profile-colors.json', import.meta.url), 'utf8')) as string[]

describe('accent from the Xbox profile colour', () => {
  it('covers the full set of profile colours', () => expect(XBOX.length).toBe(21))

  it.each(XBOX)('#%s: white on buttons and accent text on every surface reach WCAG AA', (hex) => {
    const p = accentPalette(hex)!
    expect(contrast('#ffffff', p.accent)).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#ffffff', p.hover)).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#ffffff', p.press)).toBeGreaterThanOrEqual(4.5)
    for (const s of SURFACES) expect(contrast(p.text, s)).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps colours that already work close to the original', () => {
    expect(accentPalette('1081ca')!.accent).toMatch(/^#[0-9a-f]{6}$/)
    expect(contrast(accentPalette('a21025')!.accent, '#a21025')).toBeLessThan(1.25) // already dark enough: barely changed
  })

  it('rejects anything that is not a hex colour', () => {
    expect(accentPalette('red')).toBeNull()
    expect(accentPalette('#12345')).toBeNull()
  })
})
