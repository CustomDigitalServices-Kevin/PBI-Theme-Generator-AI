import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { createExecutorFactory } from '@/lib/ai/createExecutor'
import { clearCredentials } from '@/lib/ai/storage'
import type { AIExecutor } from '@/lib/ai/types'
import * as image from '@/lib/image'
import { buildColorPalette } from '@/lib/local/palette'
import { matchTextToBrand } from '@/lib/local/textMatch'
import { buildLocalTheme } from '@/lib/local/themeBuilder'
import { pickTypographyPreset } from '@/lib/local/typography'
import messages from '@/messages/fr.json'
import HomePage from '../page'

vi.mock('@/components/LanguageSelector')
vi.mock('@/lib/ai/createExecutor', () => ({ createExecutorFactory: vi.fn() }))
afterEach(() => {
  clearCredentials()
  vi.restoreAllMocks()
})

it('keeps the latest upload when an earlier conversion finishes after a tab switch', async () => {
  const slow = Promise.withResolvers<string>()
  const prepare = vi.spyOn(image, 'prepareImage').mockReturnValueOnce(slow.promise)
  const complete = vi.fn<AIExecutor['complete']>().mockResolvedValue('not JSON')
  vi.mocked(createExecutorFactory).mockReturnValue(() => ({ complete }))
  const { container } = render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <HomePage />
    </NextIntlClientProvider>
  )
  function upload(file: File) {
    fireEvent.click(screen.getByRole('tab', { name: messages.input_image }))
    const field = container.querySelector('input[type="file"]')
    if (!field) throw new Error('Missing file input')
    fireEvent.change(field, { target: { files: [file] } })
  }
  upload(new File(['GIF89a'], 'first.gif', { type: 'image/gif' }))
  await waitFor(() => expect(prepare).toHaveBeenCalledTimes(1))
  fireEvent.click(screen.getByRole('tab', { name: messages.input_text }))
  const png = 'iVBORw0KGgoAAAAN'
  upload(new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], 'second.png', { type: 'image/png' }))
  await screen.findByText('second.png')
  await act(async () => {
    slow.resolve('iVBORw0KGgoAAAAB')
    await slow.promise
  })
  expect(screen.getByText('second.png')).toBeDefined()
  expect(screen.getByRole('img').getAttribute('src')).toBe(`data:image/png;base64,${png}`)
  fireEvent.click(screen.getByText(messages.mode_local))
  fireEvent.click(screen.getByText(messages.mode_ai, { exact: false }))
  fireEvent.change(screen.getByLabelText(messages.mode_api_key_label), { target: { value: 'test-mistral' } })
  fireEvent.click(screen.getByText(messages.mode_apply))
  fireEvent.click(screen.getByText(messages.generate))
  await screen.findByRole('alert')
  expect(complete.mock.calls[0][0].imageBase64).toBe(png)
})

it('shows a French alert when the AI validator returns invalid JSON', async () => {
  const brand = matchTextToBrand('blue fintech')
  const palette = buildColorPalette(brand.analysis)
  const typography = pickTypographyPreset(brand.analysis.tone)
  const theme = buildLocalTheme(brand.analysis, palette, typography)
  const responses = [brand.analysis, palette, typography, theme].map(value => JSON.stringify(value))
  const complete = vi.fn(async () => responses.shift() ?? 'not JSON')
  vi.mocked(createExecutorFactory).mockReturnValue(() => ({ complete }))
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <HomePage />
    </NextIntlClientProvider>
  )
  fireEvent.click(screen.getByText(messages.mode_local))
  fireEvent.click(screen.getByText(messages.mode_ai, { exact: false }))
  fireEvent.change(screen.getByLabelText(messages.mode_api_key_label), { target: { value: 'test-mistral' } })
  fireEvent.click(screen.getByText(messages.mode_apply))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'blue fintech' } })
  fireEvent.click(screen.getByText(messages.generate))
  const alert = await screen.findByRole('alert')
  expect(complete).toHaveBeenCalledTimes(5)
  expect(alert.textContent).toBe('La réponse de l’IA ne contient pas de JSON valide.')
  expect(screen.queryByText(messages.download)).toBeNull()
})
