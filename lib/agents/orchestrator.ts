/**
 * AI (BYOK) generation pipeline. Runs entirely in the browser: the caller
 * builds an ExecutorFactory (lib/ai/createExecutor.ts) from the user's
 * own session-stored API key and passes it in — this module never reads
 * any server-side env var and never talks to a CDS server. Each step
 * requests its own executor from the factory so Anthropic's per-agent
 * model tiering (Haiku vs Sonnet) is honored; Mistral's factory just
 * returns the same single-model executor every time. See
 * lib/local/generateLocalTheme.ts for the no-AI default pipeline this
 * mirrors the shape of.
 */
import type { ExecutorFactory } from '../ai/createExecutor'
import type { AgentStatus, GenerateRequest, OrchestratorResult, PowerBITheme } from './types'
import { runInputAnalyzer } from './inputAnalyzer'
import { paletteFromTheme, prepareThemeColors, runColorPaletteAgent } from './colorPalette'
import { runTypographyAgent } from './typography'
import { runThemeBuilder } from './themeBuilder'
import { runValidator } from './validator'
import { runExplainer } from './explainer'

export class ThemeValidationError extends Error {}

function comparableTheme(theme: PowerBITheme) {
  return JSON.stringify(theme, (_, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
  })
}

export async function* orchestrate(
  getExecutor: ExecutorFactory,
  request: GenerateRequest
): AsyncGenerator<AgentStatus | { type: 'result'; data: OrchestratorResult }> {
  // Step 1: Input Analysis
  yield { step: 'input-analysis', status: 'running' }
  let brand
  try {
    brand = await runInputAnalyzer(getExecutor('inputAnalyzer'), request.input, request.inputType, request.imageBase64)
    yield { step: 'input-analysis', status: 'done', messageKey: `tone_${brand.tone}`, industry: brand.industry }
  } catch (e) {
    yield { step: 'input-analysis', status: 'error', messageKey: 'generation_error' }
    throw e
  }

  // Step 2: Color Palette
  yield { step: 'color-palette', status: 'running' }
  let palette
  try {
    palette = await runColorPaletteAgent(getExecutor('colorPalette'), brand)
    yield { step: 'color-palette', status: 'done', messageKey: 'progress_colors', count: palette.dataColors.length }
  } catch (e) {
    yield { step: 'color-palette', status: 'error', messageKey: 'generation_error' }
    throw e
  }

  // Step 3: Typography
  yield { step: 'typography', status: 'running' }
  let typography
  try {
    typography = await runTypographyAgent(getExecutor('typography'), brand)
    yield { step: 'typography', status: 'done', message: typography.fontFamily }
  } catch (e) {
    yield { step: 'typography', status: 'error', messageKey: 'generation_error' }
    throw e
  }

  // Step 4: Theme Building
  yield { step: 'theme-building', status: 'running' }
  let theme
  try {
    theme = await runThemeBuilder(getExecutor('themeBuilder'), brand, palette, typography)
    prepareThemeColors(theme)
    yield { step: 'theme-building', status: 'done', message: theme.name }
  } catch (e) {
    yield { step: 'theme-building', status: 'error', messageKey: 'generation_error' }
    throw e
  }

  // Step 5: Validation
  yield { step: 'validation', status: 'running' }
  try {
    const originalName = theme.name
    const validation = await runValidator(getExecutor('validator'), theme, request.locale)
    if (!validation.isValid) {
      const corrected = validation.fixedTheme
      if (!corrected || typeof corrected !== 'object') {
        throw new ThemeValidationError(validation.errors.join(', '))
      }
      prepareThemeColors(corrected)
      if (comparableTheme(corrected) === comparableTheme(theme)) {
        throw new ThemeValidationError(validation.errors.join(', '))
      }
      theme = corrected
      const checked = await runValidator(getExecutor('validator'), theme, request.locale)
      if (checked.isValid !== true) throw new ThemeValidationError(checked.errors.join(', '))
    }
    if (typeof theme.name !== 'string' || !theme.name.trim()) {
      throw new ThemeValidationError(validation.errors.join(', '))
    }
    const previousCount = palette.dataColors.length
    palette = paletteFromTheme(theme)
    if (palette.dataColors.length !== previousCount) {
      yield { step: 'color-palette', status: 'done', messageKey: 'progress_colors', count: palette.dataColors.length }
    }
    const fontFamily = theme.textClasses?.label?.fontFace ?? typography.fontFamily
    const headerFontFamily = theme.textClasses?.header?.fontFace ?? typography.headerFontFamily
    if (fontFamily !== typography.fontFamily) {
      yield { step: 'typography', status: 'done', message: fontFamily }
    }
    if (theme.name !== originalName) {
      yield { step: 'theme-building', status: 'done', message: theme.name }
    }
    typography = { ...typography, fontFamily, headerFontFamily }
    yield {
      step: 'validation',
      status: 'done',
      messageKey: validation.isValid ? 'progress_valid' : 'progress_fixed',
      count: validation.errors.length,
    }
  } catch (e) {
    yield { step: 'validation', status: 'error', messageKey: e instanceof ThemeValidationError ? 'theme_invalid' : 'generation_error' }
    throw e
  }

  // Step 6: Explanation
  yield { step: 'explanation', status: 'running' }
  let explanation
  try {
    explanation = await runExplainer(getExecutor('explainer'), brand, palette, typography, request.locale)
    yield { step: 'explanation', status: 'done' }
  } catch (e) {
    yield { step: 'explanation', status: 'error', messageKey: 'generation_error' }
    throw e
  }

  yield { type: 'result', data: { theme, palette, explanation } }
}
