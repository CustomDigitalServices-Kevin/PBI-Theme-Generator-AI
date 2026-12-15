import type { AIExecutor } from '../ai/types'
import type { PowerBITheme, ValidationResult } from './types'
import { parseJsonResponse } from './utils'

const systemPrompt = `You are a Power BI theme JSON validator. Check the provided theme JSON against the official Power BI theme specification.

Validate:
1. All required top-level fields exist and are non-empty: name, foreground, tableAccent, maximum, center, minimum, hyperlink, good, neutral, bad
2. Leave omitted background and dataColors absent. If present, dataColors is an array of 6 to 10 hex strings.
3. Check hex colors (#RRGGBB or #RGB). Preserve schema-supported structural color names and ThemeDataColor expressions in visualStyles fills.
4. Font families in textClasses are from Power BI's Windows-installed font set (Segoe UI, Segoe UI Semibold, Arial, Calibri, Cambria, Georgia, Tahoma, Verdana, Trebuchet MS, Courier New, Consolas, DIN, Helvetica Neue) — flag and replace any custom/web font with the closest match from this list
5. Font sizes are reasonable (8-72) and textClasses.title >= textClasses.header >= textClasses.callout is not required, but no fontSize should be 0, negative, or missing
6. textClasses has callout, title, header, label sub-objects, each with fontSize, fontFace, color
7. visualStyles is present and includes at least a visualStyles["*"]["*"] wildcard entry
8. Reject unknown root keys under reportThemeSchema-2.160. Keep slicer header and selection icon colors in visualStyles.slicer["*"].

If there are errors, fix them in place (adjust the minimal number of fields needed) and return the corrected theme. Do not fabricate an entirely new theme — preserve every field that already passes validation.

Return ONLY valid JSON:
{
  "isValid": true/false,
  "errors": ["error1", "error2"],
  "fixedTheme": { ... include only when invalid and a correction is available ... }
}`

export async function runValidator(executor: AIExecutor, theme: PowerBITheme, locale: string): Promise<ValidationResult> {
  const text = await executor.complete({
    system: `${systemPrompt}\nWrite error descriptions in the language of locale ${locale}.`,
    userText: `Validate this Power BI theme JSON and fix any issues:\n\n${JSON.stringify(theme, null, 2)}`,
    maxTokens: 4000,
    schemaName: 'validation_result',
    // No `schema`: fixedTheme embeds a full PowerBITheme, same open-ended
    // visualStyles issue as themeBuilder — see lib/agents/schemas.ts.
  })

  const result = parseJsonResponse<ValidationResult>(text)
  if (result?.isValid === true && result.errors == null) return { ...result, errors: [] }
  if (typeof result?.isValid !== 'boolean' || !Array.isArray(result.errors) ||
      !result.errors.every(error => typeof error === 'string')) {
    throw new SyntaxError('Invalid validation response')
  }
  return result
}
