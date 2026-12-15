/**
 * Local (no-AI) generation pipeline. Deterministic, zero network calls.
 * Mirrors the AgentStatus / OrchestratorResult contract of the AI
 * pipeline (lib/agents/orchestrator.ts) so PipelineTracker and the result
 * views in page.tsx work unchanged regardless of which mode produced the
 * theme. Small pacing delays between steps are purely cosmetic (the
 * underlying computation is already complete and instant) so the
 * pipeline UI reads the same way in both modes.
 */
import type { AgentStatus, GenerateRequest, OrchestratorResult, BrandAnalysis } from '../agents/types'
import { matchStyle, matchTextToBrand } from './textMatch'
import { extractDominantColors, getImageDataFromBase64, deriveBrandFromImageColors } from './imageColors'
import { buildColorPalette } from './palette'
import { pickTypographyPreset } from './typography'
import { buildLocalTheme } from './themeBuilder'

export type LocalTranslator = (key: string, params?: Record<string, string | number>) => string

function pace(ms = 120): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function toneLabel(t: LocalTranslator, tone: BrandAnalysis['tone']): string {
  return t(`tone_${tone}`)
}

export async function* generateLocalTheme(
  request: GenerateRequest,
  t: LocalTranslator
): AsyncGenerator<AgentStatus | { type: 'result'; data: OrchestratorResult }> {
  yield { step: 'input-analysis', status: 'running' }
  let brand: BrandAnalysis
  let source: 'image' | 'text_keywords' | 'text_default'
  try {
    if (request.inputType === 'image' && request.imageBase64) {
      const pixels = await getImageDataFromBase64(request.imageBase64).catch(() => {
        throw new Error(t('image_error'))
      })
      let dominant = extractDominantColors(pixels, 3)
      if (dominant.length === 0 && pixels.some((alpha, i) => i % 4 === 3 && alpha === 0)) {
        dominant = extractDominantColors(pixels, 3, false)
      }
      if (dominant.length === 0) throw new Error(t('image_no_colors'))
      brand = deriveBrandFromImageColors(dominant)
      const tone = matchStyle(request.input, request.locale)
      if (tone) brand = { ...brand, tone, mood: tone }
      source = 'image'
    } else {
      const { analysis, isLowConfidence } = matchTextToBrand(request.input, request.locale)
      brand = analysis
      source = isLowConfidence ? 'text_default' : 'text_keywords'
    }
    await pace()
    yield { step: 'input-analysis', status: 'done', messageKey: `tone_${brand.tone}`, industry: brand.industry }
  } catch (e) {
    yield { step: 'input-analysis', status: 'error', message: e instanceof Error ? e.message : t('image_error') }
    throw e
  }

  yield { step: 'color-palette', status: 'running' }
  const palette = buildColorPalette(brand)
  await pace()
  yield { step: 'color-palette', status: 'done', messageKey: 'progress_colors', count: palette.dataColors.length }

  yield { step: 'typography', status: 'running' }
  const typography = pickTypographyPreset(brand.tone)
  await pace()
  yield { step: 'typography', status: 'done', message: typography.fontFamily }

  yield { step: 'theme-building', status: 'running' }
  const theme = buildLocalTheme(brand, palette, typography)
  await pace()
  yield { step: 'theme-building', status: 'done', message: theme.name }

  yield { step: 'validation', status: 'running' }
  const requiredKeys: (keyof typeof theme)[] = [
    'name', 'dataColors', 'background', 'foreground', 'tableAccent',
    'maximum', 'center', 'minimum', 'hyperlink', 'good', 'neutral', 'bad', 'textClasses', 'visualStyles',
  ]
  const missing = requiredKeys.filter((key) => theme[key] === undefined || theme[key] === null)
  await pace()
  if (missing.length > 0) {
    const message = t('progress_missing', { count: missing.length })
    yield { step: 'validation', status: 'error', message }
    throw new Error(message)
  }
  yield { step: 'validation', status: 'done', messageKey: 'progress_valid' }

  yield { step: 'explanation', status: 'running' }
  const passCount = palette.contrastRatios.filter((c) => c.passesAA).length
  const explanation = {
    summary: t('local_explanation_summary', { tone: toneLabel(t, brand.tone), source: t(`source_${source}`) }),
    colorChoices: t('local_explanation_colors', { count: palette.dataColors.length, source: t(`source_${source}`) }),
    typographyChoices: t('local_explanation_typography', {
      fontFamily: typography.fontFamily,
      headerFontFamily: typography.headerFontFamily,
    }),
    accessibilityNotes: t('local_explanation_accessibility', {
      passCount,
      count: palette.contrastRatios.length,
    }),
  }
  await pace()
  yield { step: 'explanation', status: 'done' }

  yield { type: 'result', data: { theme, palette, explanation } }
}
