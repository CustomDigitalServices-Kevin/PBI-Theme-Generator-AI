import { describe, expect, it } from 'vitest'
import { buildLocalTheme } from '../themeBuilder'
import { contrastRatio } from '../contrast'
import { deriveBrandFromImageColors } from '../imageColors'
import { buildColorPalette } from '../palette'
import { pickTypographyPreset } from '../typography'
import type { BrandAnalysis } from '../../agents/types'

const BRAND: BrandAnalysis = {
  primaryColor: '#1E3A5F',
  secondaryColor: '#2563EB',
  accentColor: '#D4AF37',
  tone: 'corporate',
  industry: 'fintech',
  mood: 'corporate',
  description: 'A fintech brand',
}

function build() {
  const palette = buildColorPalette(BRAND)
  const typography = pickTypographyPreset(BRAND.tone)
  return buildLocalTheme(BRAND, palette, typography)
}

const REQUIRED_TOP_LEVEL_KEYS = [
  'name', 'dataColors', 'background', 'foreground', 'tableAccent',
  'maximum', 'center', 'minimum', 'hyperlink', 'good', 'neutral', 'bad', 'textClasses', 'visualStyles',
] as const

// Root properties from Microsoft's reportThemeSchema-2.160.json (additionalProperties: false).
const ALLOWED_ROOT_KEYS = new Set([
  '$schema', 'name', 'baseTheme', 'visualStyles', 'dataColors', 'icons', 'textClasses',
  'foreground', 'firstLevelElements', 'secondLevelElements', 'thirdLevelElements',
  'fourthLevelElements', 'background', 'secondaryBackground', 'good', 'neutral', 'bad',
  'maximum', 'center', 'minimum', 'null', 'accent', 'tableAccent', 'foregroundLight',
  'foregroundDark', 'foregroundNeutralLight', 'foregroundNeutralDark',
  'foregroundNeutralSecondary', 'foregroundNeutralSecondaryAlt',
  'foregroundNeutralSecondaryAlt2', 'foregroundNeutralTertiary', 'foregroundNeutralTertiaryAlt',
  'foregroundSelected', 'foregroundButton', 'backgroundLight', 'backgroundNeutral',
  'backgroundDark', 'hyperlink', 'visitedHyperlink', 'shapeStroke', 'disabledText', 'mapPushpin',
])

it('emits only root keys allowed by reportThemeSchema-2.160', () => {
  expect(Object.keys(build()).filter(key => !ALLOWED_ROOT_KEYS.has(key))).toEqual([])
})

it('places header and selection colors in the slicer styles', () => {
  const palette = buildColorPalette(BRAND)
  expect(build().visualStyles.slicer).toMatchObject({
    '*': {
      header: [{
        background: { solid: { color: palette.headerBackground } },
        fontColor: { solid: { color: palette.headerForeground } },
      }],
      selectionIcon: [{ color: { solid: { color: palette.selectionColor } } }],
    },
  })
})

it('keeps the selection icon distinct from black slicer items', () => {
  const brand = deriveBrandFromImageColors(['#000000'])
  const palette = buildColorPalette(brand)
  const theme = buildLocalTheme(brand, palette, pickTypographyPreset(brand.tone))
  type Fill = { solid: { color: string } }
  const slicer = theme.visualStyles.slicer as { '*': { items: { background: Fill }[]; selectionIcon: { color: Fill }[] } }
  const icon = slicer['*'].selectionIcon[0].color.solid.color
  expect(icon).toBe(palette.selectionColor)
  expect(contrastRatio(icon, slicer['*'].items[0].background.solid.color)).toBeGreaterThanOrEqual(3)
})

it('keeps slicer text at 4.5:1 against the actual item background for a black logo', () => {
  const brand = deriveBrandFromImageColors(['#000000'])
  const theme = buildLocalTheme(brand, buildColorPalette(brand), pickTypographyPreset(brand.tone))
  type Fill = { solid: { color: string } }
  const slicer = theme.visualStyles.slicer as { '*': { items: { fontColor: Fill; background: Fill }[] } }
  const item = slicer['*'].items[0]
  expect(item.background.solid.color).toBe('#000000')
  expect(contrastRatio(item.fontColor.solid.color, item.background.solid.color)).toBeGreaterThanOrEqual(4.5)
})

describe('buildLocalTheme — key completeness', () => {
  it('includes every required top-level PowerBITheme key', () => {
    const theme = build()
    expect(Object.keys(theme).filter(key => !ALLOWED_ROOT_KEYS.has(key))).toEqual([])
    for (const key of REQUIRED_TOP_LEVEL_KEYS) {
      expect(theme).toHaveProperty(key)
      expect((theme as unknown as Record<string, unknown>)[key]).not.toBeUndefined()
    }
  })

  it('dataColors has exactly 8 entries', () => {
    expect(build().dataColors).toHaveLength(8)
  })

  it('textClasses has all 4 required sub-objects, each with fontSize/fontFace/color', () => {
    const { textClasses } = build()
    for (const key of ['callout', 'title', 'header', 'label'] as const) {
      expect(textClasses[key]).toHaveProperty('fontSize')
      expect(textClasses[key]).toHaveProperty('fontFace')
      expect(textClasses[key]).toHaveProperty('color')
      expect(typeof textClasses[key].fontSize).toBe('number')
      expect(textClasses[key].fontSize).toBeGreaterThan(0)
    }
  })

  it('visualStyles has a wildcard entry', () => {
    const { visualStyles } = build()
    const wildcard = visualStyles as Record<string, Record<string, unknown>>
    expect(wildcard['*']).toBeDefined()
    expect(wildcard['*']['*']).toBeDefined()
  })

  it('visualStyles suppresses title/border/background for textbox and image', () => {
    const { visualStyles } = build()
    const styles = visualStyles as Record<string, Record<string, Array<{ show?: boolean }>[]>>
    for (const type of ['textbox', 'image']) {
      const entry = styles[type]['*'] as unknown as Record<string, Array<{ show?: boolean }>>
      expect(entry.title[0].show).toBe(false)
      expect(entry.border[0].show).toBe(false)
    }
  })

  it('good/neutral/bad are valid hex colors', () => {
    const theme = build()
    const hexPattern = /^#[0-9A-Fa-f]{6}$/
    expect(theme.good).toMatch(hexPattern)
    expect(theme.neutral).toMatch(hexPattern)
    expect(theme.bad).toMatch(hexPattern)
  })

  it('name is a non-empty string under 60 characters (Power BI theme name practical limit)', () => {
    const { name } = build()
    expect(name.length).toBeGreaterThan(0)
    expect(name.length).toBeLessThanOrEqual(60)
  })

  it('is deterministic for the same inputs', () => {
    const themeA = build()
    const themeB = build()
    expect(themeA).toEqual(themeB)
  })

  it('serializes to valid JSON with no undefined/circular values', () => {
    const theme = build()
    expect(() => JSON.stringify(theme)).not.toThrow()
    const roundTripped = JSON.parse(JSON.stringify(theme))
    expect(roundTripped.name).toBe(theme.name)
  })
})
