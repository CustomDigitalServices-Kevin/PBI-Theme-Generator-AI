import type { AIExecutor } from '../ai/types'
import type { BrandAnalysis, ColorPalette, PowerBITheme, PreviewPalette } from './types'
import { measureContrasts } from '../local/palette'
import { adjustForContrast, contrastRatio } from '../local/contrast'
import { parseJsonResponse } from './utils'
import { colorPaletteSchema } from './schemas'

// reportThemeSchema-2.160.json disallows additional root properties.
const ROOT_KEYS = new Set([
  '$schema', 'name', 'baseTheme', 'visualStyles', 'dataColors', 'icons', 'textClasses', 'foreground',
  'firstLevelElements', 'secondLevelElements', 'thirdLevelElements', 'fourthLevelElements',
  'background', 'secondaryBackground', 'good', 'neutral', 'bad', 'maximum', 'center', 'minimum',
  'null', 'accent', 'tableAccent', 'foregroundLight', 'foregroundDark', 'foregroundNeutralLight',
  'foregroundNeutralDark', 'foregroundNeutralSecondary', 'foregroundNeutralSecondaryAlt',
  'foregroundNeutralSecondaryAlt2', 'foregroundNeutralTertiary', 'foregroundNeutralTertiaryAlt',
  'foregroundSelected', 'foregroundButton', 'backgroundLight', 'backgroundNeutral', 'backgroundDark',
  'hyperlink', 'visitedHyperlink', 'shapeStroke', 'disabledText', 'mapPushpin',
])

type Fill = { solid?: { color?: unknown } }
type SlicerText = { background?: Fill; fontColor?: Fill }
const TEXT_GROUPS = ['items', 'header', 'date', 'numericInputStyle', '*'] as const
type SlicerStyle = Partial<Record<typeof TEXT_GROUPS[number], SlicerText[]>> & {
  selectionIcon?: { color?: Fill }[]
}

function slicerStyles(theme: PowerBITheme) {
  return (theme.visualStyles?.slicer ?? {}) as Record<string, SlicerStyle>
}

// Resolve static theme references. Leave dynamic expressions for Power BI.
function hexColor(theme: PowerBITheme, fill?: Fill) {
  const color = fill?.solid?.color
  if (typeof color !== 'string') return undefined
  const value = ROOT_KEYS.has(color) ? theme[color as keyof PowerBITheme] : color
  return typeof value === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value) ? value : undefined
}

function adjustSlicer(theme: PowerBITheme, style: SlicerStyle, defaults?: SlicerStyle) {
  for (const group of TEXT_GROUPS) {
    const entries = style[group]
    if (!Array.isArray(entries)) continue
    for (const [index, entry] of entries.entries()) {
      if (!entry || typeof entry !== 'object') continue
      const base = defaults?.[group]?.[index] ?? defaults?.[group]?.[0]
      const background = hexColor(theme, entry.background ?? base?.background)
      const foreground = hexColor(theme, entry.fontColor ?? base?.fontColor)
      if (background && foreground && contrastRatio(foreground, background) < 4.5) {
        entry.fontColor = { solid: { color: adjustForContrast(foreground, background, 4.5) } }
      }
    }
  }
  if (style.selectionIcon !== undefined && !Array.isArray(style.selectionIcon)) return
  const itemBackground = hexColor(theme, style.items?.[0]?.background ?? defaults?.items?.[0]?.background)
  const icon = hexColor(theme, style.selectionIcon?.[0]?.color ?? defaults?.selectionIcon?.[0]?.color)
  if (itemBackground && icon && contrastRatio(icon, itemBackground) < 3) {
    const color = { solid: { color: adjustForContrast(icon, itemBackground, 3) } }
    if (style.selectionIcon?.[0] && typeof style.selectionIcon[0] === 'object') style.selectionIcon[0].color = color
    else if (!style.selectionIcon) style.selectionIcon = [{ color }]
  }
}

export function prepareThemeColors(theme: PowerBITheme) {
  for (const key of Object.keys(theme)) {
    if (!ROOT_KEYS.has(key)) Reflect.deleteProperty(theme, key)
  }
  const styles = slicerStyles(theme)
  const defaults = styles['*']
  if (defaults) adjustSlicer(theme, defaults)
  for (const [name, style] of Object.entries(styles)) {
    if (name !== '*' && style && typeof style === 'object') adjustSlicer(theme, style, defaults)
  }
}

export function paletteFromTheme(theme: PowerBITheme): PreviewPalette {
  const {
    dataColors = ['#118DFF', '#12239E', '#E66C37', '#6B007B', '#E044A7', '#744EC2', '#D9B300', '#D64550'],
    background = '#FFFFFF', foreground, tableAccent, hyperlink,
  } = theme
  const style = slicerStyles(theme)['*']
  const header = style?.header?.[0]
  type Background = { show?: boolean; transparency?: number; color?: Fill }
  const visuals = theme.visualStyles?.['*'] as { '*'?: { background?: Background[] } } | undefined
  const visual = visuals?.['*']?.background?.[0]
  const contrastBackground = visual?.show && (visual.transparency ?? 0) === 0
    ? hexColor(theme, visual.color) ?? background
    : background
  return {
    dataColors, background, foreground, tableAccent, hyperlink, contrastBackground,
    headerBackground: hexColor(theme, header?.background),
    headerForeground: hexColor(theme, header?.fontColor),
    selectionColor: hexColor(theme, style?.selectionIcon?.[0]?.color),
    contrastRatios: measureContrasts(dataColors, contrastBackground),
  }
}

const systemPrompt = `You are an expert color designer specializing in data visualization and accessibility. Given brand attributes, generate a complete color palette for a Power BI theme.

Requirements:
- Generate exactly 8 data colors that work well together for charts (distinguishable from each other, not just tints of one hue — vary hue as well as lightness so colorblind users can still tell series apart)
- background/foreground must reach at least 7:1 contrast (WCAG AAA for body text); headerBackground/headerForeground must reach at least 4.5:1 (WCAG AA)
- Each of the 8 dataColors must reach at least 3:1 contrast against background (WCAG AA for graphical objects / large-scale chart elements). If a color that fits the brand's hue family would fail this, adjust its lightness until it passes — do not abandon the brand hue.
- Colors should reflect the brand's tone and industry: corporate/elegant brands should lean toward more restrained saturation, playful/bold brands can use more saturated, energetic colors
- Include background, foreground, tableAccent, hyperlink, headerBackground, headerForeground, selectionColor
- hyperlink must be visually distinct from both foreground and tableAccent so links are recognizable
- Compute the actual WCAG contrast ratio (relative luminance formula) for each data color against background — do not estimate or round generously

Return ONLY valid JSON with this exact structure:
{
  "dataColors": ["#hex1", "#hex2", "#hex3", "#hex4", "#hex5", "#hex6", "#hex7", "#hex8"],
  "background": "#hex",
  "foreground": "#hex",
  "tableAccent": "#hex",
  "hyperlink": "#hex",
  "headerBackground": "#hex",
  "headerForeground": "#hex",
  "selectionColor": "#hex",
  "contrastRatios": [{"color": "#hex", "ratio": 4.5, "passesAA": true}, ...]
}`

export async function runColorPaletteAgent(executor: AIExecutor, brand: BrandAnalysis): Promise<ColorPalette> {
  const text = await executor.complete({
    system: systemPrompt,
    userText: `Generate an accessible 8-color palette for this brand:\n\nPrimary: ${brand.primaryColor}\nSecondary: ${brand.secondaryColor}\nAccent: ${brand.accentColor}\nTone: ${brand.tone}\nIndustry: ${brand.industry}\nMood: ${brand.mood}`,
    maxTokens: 1200,
    schema: colorPaletteSchema,
    schemaName: 'color_palette',
  })

  return parseJsonResponse<ColorPalette>(text)
}
