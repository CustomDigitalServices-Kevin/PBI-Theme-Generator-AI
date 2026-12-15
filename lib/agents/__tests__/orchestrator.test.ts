import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { buildColorPalette } from '../../local/palette'
import { contrastRatio } from '../../local/contrast'
import { matchTextToBrand } from '../../local/textMatch'
import { buildLocalTheme } from '../../local/themeBuilder'
import { pickTypographyPreset } from '../../local/typography'
import type { AIExecutor } from '../../ai/types'
import { orchestrate } from '../orchestrator'
import type { AgentStatus, OrchestratorResult, ValidationResult } from '../types'

const brand = matchTextToBrand('blue fintech').analysis
const palette = buildColorPalette(brand)
const typography = pickTypographyPreset(brand.tone)
const theme = buildLocalTheme(brand, palette, typography)
const valid = { isValid: true, errors: [] }

function pipeline(validations: (Partial<ValidationResult> | { isValid: true; errors: null })[], built = theme, fonts = typography) {
  const responses = [
    brand, palette, fonts, built, ...validations,
    { summary: 'Summary', colorChoices: 'Blue', typographyChoices: 'Segoe UI', accessibilityNotes: 'AA' },
  ]
  const complete = vi.fn<AIExecutor['complete']>(async () => JSON.stringify(responses.shift()))
  const steps: AgentStatus[] = []
  async function run(): Promise<OrchestratorResult | undefined> {
    const request = { input: 'blue fintech', inputType: 'text', locale: 'fr' } as const
    for await (const event of orchestrate(() => ({ complete }), request)) {
      if ('type' in event) return event.data
      steps.push(event)
    }
  }
  return { complete, steps, run }
}

it('removes obsolete root colors even when the AI returns them', async () => {
  const legacy = { ...theme, header: '#FFFFFF', headerForeground: '#000000', selection: '#222222' }
  const result = await pipeline([valid], legacy).run()
  expect(result?.theme).toBeDefined()
  for (const key of ['header', 'headerForeground', 'selection']) {
    expect(result?.theme).not.toHaveProperty(key)
  }
})

it('filters unknown root keys from a correction before revalidation and download', async () => {
  const corrected = { ...theme, headerBackground: '#123456', extraColor: '#222222', visitedHyperlink: '#ABCDEF' }
  const { run, complete } = pipeline([{ isValid: false, errors: ['Invalid color'], fixedTheme: corrected }, valid])
  const result = await run()
  expect(result?.theme).toEqual({ ...theme, visitedHyperlink: '#ABCDEF' })
  expect(complete.mock.calls[5][0].userText).toContain(JSON.stringify(result?.theme, null, 2))
})

it('blocks delivery when validation fails without a correction', async () => {
  const { run, complete, steps } = pipeline([{ isValid: false, errors: ['Invalid color'] }])
  await expect(run()).rejects.toThrow('Invalid color')
  expect(steps.at(-1)).toMatchObject({ step: 'validation', status: 'error' })
  expect(steps).not.toContainEqual(expect.objectContaining({ step: 'validation', status: 'done' }))
  expect(complete).toHaveBeenCalledTimes(5)
})

it('blocks an unchanged correction with a missing name despite AI approval', async () => {
  const unnamed = { ...theme }
  Reflect.deleteProperty(unnamed, 'name')
  const { run, steps } = pipeline([{ isValid: false, errors: ['Nom manquant'], fixedTheme: unnamed }, valid], unnamed)
  await expect(run()).rejects.toThrow('Nom manquant')
  expect(steps.at(-1)).toMatchObject({ step: 'validation', status: 'error' })
  expect(steps).not.toContainEqual(expect.objectContaining({ messageKey: 'progress_fixed' }))
})

it('rejects a correction that only reorders keys', async () => {
  const { visualStyles, ...rest } = theme
  const { run } = pipeline([{ isValid: false, errors: ['Invalid color'], fixedTheme: { visualStyles, ...rest } }, valid])
  await expect(run()).rejects.toThrow('Invalid color')
})

it('requires a nonempty theme name even after a positive validation', async () => {
  const { run, steps } = pipeline([valid], { ...theme, name: '  ' })
  await expect(run()).rejects.toThrow()
  expect(steps.at(-1)).toMatchObject({ step: 'validation', status: 'error' })
})

it('previews Power BI defaults without adding missing colors to the approved JSON', async () => {
  const defaults = ['#118DFF', '#12239E', '#E66C37', '#6B007B', '#E044A7', '#744EC2', '#D9B300', '#D64550']
  for (const missing of ['background', 'dataColors']) {
    const built = { ...theme, background: '#000000', dataColors: ['#FFFFFF'] }
    Reflect.deleteProperty(built, missing)
    const result = await pipeline([valid], built).run()
    expect(result?.theme).toEqual(built)
    expect(result?.theme).not.toHaveProperty(missing)
    expect(result?.palette.background).toBe(missing === 'background' ? '#FFFFFF' : '#000000')
    expect(result?.palette.dataColors).toEqual(missing === 'dataColors' ? defaults : ['#FFFFFF'])
    expect(result?.palette.contrastRatios).toHaveLength(missing === 'dataColors' ? defaults.length : 1)
  }
})

it('accepts a positive validator response with null errors', async () => {
  const { run, steps } = pipeline([{ isValid: true, errors: null }])
  expect((await run())?.theme).toEqual(theme)
  expect(steps).toContainEqual(expect.objectContaining({ messageKey: 'progress_valid', count: 0 }))
})

it('accepts a positive validator response without an errors array', async () => {
  const { run, steps } = pipeline([{ isValid: true }])
  expect((await run())?.theme).toEqual(theme)
  expect(steps).toContainEqual(expect.objectContaining({ messageKey: 'progress_valid', status: 'done' }))
})

it('adjusts AI slicer text against the item background before validation', async () => {
  const items = [{ fontColor: { solid: { color: '#262626' } }, background: { solid: { color: '#000000' } } }]
  const built = { ...theme, visualStyles: { ...theme.visualStyles, slicer: { '*': { items } } } }
  const { run, complete } = pipeline([valid], built)
  const result = await run()
  const slicer = result?.theme.visualStyles.slicer as typeof built.visualStyles.slicer
  const item = slicer['*'].items[0]
  expect(contrastRatio(item.fontColor.solid.color, item.background.solid.color)).toBeGreaterThanOrEqual(4.5)
  expect(complete.mock.calls[4][0].userText).toContain(JSON.stringify(result?.theme, null, 2))
})

it('adjusts text contrast in named slicer styles', async () => {
  const items = [{ fontColor: { solid: { color: '#262626' } }, background: { solid: { color: '#000000' } } }]
  const built = { ...theme, visualStyles: { ...theme.visualStyles, slicer: { Compact: { items } } } }
  const result = await pipeline([valid], built).run()
  const slicer = result?.theme.visualStyles.slicer as typeof built.visualStyles.slicer
  const item = slicer.Compact.items[0]
  expect(item.background.solid.color).toBe('#000000')
  expect(contrastRatio(item.fontColor.solid.color, item.background.solid.color)).toBeGreaterThanOrEqual(4.5)
})

it.each(['date', 'numericInputStyle'])('keeps slicer %s text readable', async field => {
  const entries = [{ fontColor: { solid: { color: '#262626' } }, background: { solid: { color: '#000000' } } }]
  const built = { ...theme, visualStyles: { ...theme.visualStyles, slicer: { '*': { [field]: entries } } } }
  const result = await pipeline([valid], built).run()
  const slicer = result?.theme.visualStyles.slicer as typeof built.visualStyles.slicer
  const entry = slicer['*'][field][0]
  expect(contrastRatio(entry.fontColor.solid.color, entry.background.solid.color)).toBeGreaterThanOrEqual(4.5)
})

it('resolves inherited slicer backgrounds and text before adjusting named styles', async () => {
  const black = { solid: { color: '#000000' } }
  const white = { solid: { color: '#FFFFFF' } }
  const slicer = {
    Compact: { items: [{ fontColor: { solid: { color: '#262626' } } }] },
    Light: { items: [{ background: white }] },
    '*': { items: [{ fontColor: white, background: black }] },
  }
  const result = await pipeline([valid], { ...theme, visualStyles: { ...theme.visualStyles, slicer } }).run()
  const styles = result?.theme.visualStyles.slicer as Record<string, { items: { fontColor: typeof white }[] }>
  expect(contrastRatio(styles.Compact.items[0].fontColor.solid.color, '#000000')).toBeGreaterThanOrEqual(4.5)
  expect(contrastRatio(styles.Light.items[0].fontColor.solid.color, '#FFFFFF')).toBeGreaterThanOrEqual(4.5)
  expect(styles['*']).toEqual(slicer['*'])
})

it('resolves structural color names without replacing the referenced background', async () => {
  const items = [{ fontColor: { solid: { color: '#262626' } }, background: { solid: { color: 'background' } } }]
  const slicer = { '*': { items } }
  const built = { ...theme, background: '#000000', visualStyles: { ...theme.visualStyles, slicer } }
  const result = await pipeline([valid], built).run()
  const styles = result?.theme.visualStyles.slicer as typeof slicer
  const entry = styles['*'].items[0]
  expect(entry.background.solid.color).toBe('background')
  expect(contrastRatio(entry.fontColor.solid.color, built.background)).toBeGreaterThanOrEqual(4.5)
})

it('leaves malformed slicer groups for the validator to repair', async () => {
  const slicer = { '*': { items: { fontColor: { solid: { color: '#262626' } } } } }
  const built = { ...theme, visualStyles: { ...theme.visualStyles, slicer } }
  const { run, complete } = pipeline([{ isValid: false, errors: ['Invalid items'], fixedTheme: theme }, valid], built)
  expect((await run())?.theme).toEqual(theme)
  expect(complete.mock.calls[4][0].userText).toContain(JSON.stringify(built, null, 2))
})

it('passes malformed named selection icons to the validator unchanged', async () => {
  const black = { solid: { color: '#000000' } }
  const slicer = {
    '*': { selectionIcon: [{ color: black }] },
    Compact: { items: [{ background: black }], selectionIcon: 'invalid' },
  }
  const built = { ...theme, visualStyles: { ...theme.visualStyles, slicer } }
  const { run, complete } = pipeline([{ isValid: false, errors: ['Invalid icon'], fixedTheme: theme }, valid], built)
  expect((await run())?.theme).toEqual(theme)
  expect(complete.mock.calls[4][0].userText).toContain(JSON.stringify(built, null, 2))
})

it('keeps AI selection icons visible against the item background', async () => {
  const black = { solid: { color: '#000000' } }
  const slicer = { '*': { items: [{ background: black }], selectionIcon: [{ color: black }] } }
  const result = await pipeline([valid], { ...theme, visualStyles: { ...theme.visualStyles, slicer } }).run()
  const styles = result?.theme.visualStyles.slicer as typeof slicer
  const icon = styles['*'].selectionIcon[0].color.solid.color
  expect(contrastRatio(icon, '#000000')).toBeGreaterThanOrEqual(3)
  expect(result?.palette.selectionColor).toBe(icon)
})

it('preserves slicer color references through AI validation', async () => {
  const reference = { expr: { ThemeDataColor: { ColorId: 2, Percent: 0 } } }
  const items = [{ fontColor: { solid: { color: '#262626' } }, background: { solid: { color: reference } } }]
  const header = [{ fontColor: { solid: { color: 'foreground' } }, background: { solid: { color: 'background' } } }]
  const built = { ...theme, visualStyles: { ...theme.visualStyles, slicer: { '*': { items, header } } } }
  const { run, complete } = pipeline([valid], built)
  const result = await run()
  expect(complete.mock.calls[4][0].userText).toContain(JSON.stringify(built, null, 2))
  expect(result?.theme).toEqual(built)
})

it('documents the preview palette with optional slicer colors', () => {
  const readme = readFileSync('README.md', 'utf8')
  expect(readme).toContain('`PreviewPalette`')
  expect(readme).toMatch(/optional.*slicer|slicer.*optional/i)
})

it('omits inherited slicer colors from the corrected preview palette', async () => {
  const corrected = { ...theme, tableAccent: '#ABADEF', visualStyles: { ...theme.visualStyles, slicer: { '*': {} } } }
  const result = await pipeline([{ isValid: false, errors: ['Invalid color'], fixedTheme: corrected }, valid]).run()
  expect(result?.palette.tableAccent).toBe('#ABADEF')
  expect(result?.palette.selectionColor).toBeUndefined()
  expect(result?.palette.headerForeground).toBeUndefined()
  expect(result?.palette.headerBackground).toBeUndefined()
})

it('validates the corrected theme and stops if it is still invalid', async () => {
  const corrected = { ...theme, name: 'Revised' }
  const { run, complete, steps } = pipeline([
    { isValid: false, errors: ['Invalid name'], fixedTheme: corrected },
    { isValid: false, errors: ['Invalid color'], fixedTheme: theme },
  ])
  await expect(run()).rejects.toThrow('Invalid color')
  expect(complete).toHaveBeenCalledTimes(6)
  expect(complete.mock.calls[5][0].userText).toContain(JSON.stringify(corrected, null, 2))
  expect(steps.at(-1)).toMatchObject({ step: 'validation', status: 'error' })
})

it('uses the final theme colors and measured contrasts for preview and explanation', async () => {
  const corrected = {
    ...theme, background: '#000000', foreground: '#FFFFFF', tableAccent: '#ABADEF', hyperlink: '#FFFF00',
    dataColors: ['#FFFFFF', '#000000', '#111111', '#222222', '#333333', '#444444'],
    visualStyles: {
      ...theme.visualStyles,
      slicer: { '*': {
        header: [{ background: { solid: { color: '#222222' } }, fontColor: { solid: { color: '#EEEEEE' } } }],
        selectionIcon: [{ color: { solid: { color: '#ABCDEF' } } }],
      } },
    },
  }
  const { run, complete } = pipeline([{ isValid: false, errors: ['Invalid color'], fixedTheme: corrected }, valid])
  const result = await run()
  expect(result?.theme).toEqual(corrected)
  expect(result?.palette).toMatchObject({
    dataColors: corrected.dataColors, background: '#000000', foreground: '#FFFFFF',
    tableAccent: '#ABADEF', hyperlink: '#FFFF00',
    headerBackground: '#222222', headerForeground: '#EEEEEE', selectionColor: '#ABCDEF',
  })
  expect(result?.palette.contrastRatios.slice(0, 2)).toEqual([
    { color: '#FFFFFF', ratio: 21, passesAA: true },
    { color: '#000000', ratio: 1, passesAA: false },
  ])
  const explanation = complete.mock.calls.at(-1)?.[0].userText
  expect(explanation).toContain(JSON.stringify(corrected.dataColors))
  expect(explanation).toContain('1/6 colors pass WCAG AA')
})

it('measures series against an enabled opaque visual background', async () => {
  const background = [{ show: true, color: { solid: { color: '#FFFFFF' } }, transparency: 0 }]
  const built = {
    ...theme, background: '#000000', dataColors: ['#FFFFFF', ...theme.dataColors.slice(1)],
    visualStyles: { ...theme.visualStyles, '*': { '*': { background } } },
  }
  const { run, complete } = pipeline([valid], built)
  const result = await run()
  expect(result?.palette.background).toBe('#000000')
  expect(result?.palette.contrastRatios[0]).toEqual({ color: '#FFFFFF', ratio: 1, passesAA: false })
  expect(complete.mock.calls.at(-1)?.[0].userText).toContain('Contrast background: #FFFFFF')
})

it('measures the built theme even when validation needs no correction', async () => {
  const built = { ...theme, dataColors: ['#FFFFFF', ...theme.dataColors.slice(1)] }
  const result = await pipeline([valid], built).run()
  expect(result?.palette.contrastRatios[0]).toEqual({ color: '#FFFFFF', ratio: 1, passesAA: false })
})

it('refreshes progress and explanation from corrected colors, fonts and name', async () => {
  const original = { ...typography, fontFamily: 'Arial', headerFontFamily: 'Arial' }
  const built = buildLocalTheme(brand, palette, original)
  const corrected = buildLocalTheme(brand, palette, { ...original, fontFamily: 'Cambria', headerFontFamily: 'Cambria' })
  corrected.name = 'Final'
  corrected.dataColors = corrected.dataColors.slice(0, 6)
  const { run, steps, complete } = pipeline([{ isValid: false, errors: ['Invalid theme'], fixedTheme: corrected }, valid], built, original)
  await run()
  expect(steps.findLast(s => s.step === 'color-palette')?.count).toBe(6)
  expect(steps.findLast(s => s.step === 'typography')?.message).toBe('Cambria')
  expect(steps.findLast(s => s.step === 'theme-building')?.message).toBe('Final')
  expect(complete.mock.calls.at(-1)?.[0].userText).toContain('Cambria (body), Cambria (headers)')
})

it('keeps the AI industry alongside the translatable tone', async () => {
  const { run, steps } = pipeline([valid])
  await run()
  expect(steps).toContainEqual({
    step: 'input-analysis', status: 'done', messageKey: 'tone_corporate', industry: 'fintech',
  })
})

it('provides translatable counts for AI colors and validated fixes', async () => {
  const { run, steps } = pipeline([{ isValid: false, errors: ['Invalid name'], fixedTheme: { ...theme, name: 'Revised' } }, valid])
  await run()
  expect(steps).toContainEqual({ step: 'color-palette', status: 'done', messageKey: 'progress_colors', count: 8 })
  expect(steps).toContainEqual({ step: 'validation', status: 'done', messageKey: 'progress_fixed', count: 1 })
})
