import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { expect, it } from 'vitest'
import { paletteFromTheme } from '@/lib/agents/colorPalette'
import { buildColorPalette } from '@/lib/local/palette'
import { matchTextToBrand } from '@/lib/local/textMatch'
import { buildLocalTheme } from '@/lib/local/themeBuilder'
import { pickTypographyPreset } from '@/lib/local/typography'
import messages from '@/messages/fr.json'
import { ColorPreview } from '../ColorPreview'

function renderPreview(visualBackground?: string) {
  const brand = matchTextToBrand('blue fintech').analysis
  const theme = buildLocalTheme(brand, buildColorPalette(brand), pickTypographyPreset(brand.tone))
  theme.visualStyles.slicer = { '*': {} }
  theme.tableAccent = '#ABADEF'
  theme.dataColors[0] = '#959595'
  if (visualBackground) {
    theme.visualStyles['*'] = { '*': { background: [{ show: true, color: { solid: { color: visualBackground } }, transparency: 0 }] } }
  }
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <ColorPreview palette={paletteFromTheme(theme)} />
    </NextIntlClientProvider>
  )
}

it('hides swatches for inherited slicer colors', () => {
  renderPreview()
  expect(screen.getByText(messages.color_accent)).toBeDefined()
  expect(screen.queryByText(messages.color_selection)).toBeNull()
  expect(screen.queryByText(messages.color_header_bg)).toBeNull()
  expect(screen.queryByText(messages.color_header_fg)).toBeNull()
})

it('shows a below-threshold ratio even when rounding would display 3.0', () => {
  renderPreview()
  expect(screen.getByText('#959595 < 3:1')).toBeDefined()
})

it('identifies the visual background used to measure contrast', () => {
  renderPreview('#101010')
  expect(screen.getByText('Contraste WCAG AA / #101010')).toBeDefined()
})
