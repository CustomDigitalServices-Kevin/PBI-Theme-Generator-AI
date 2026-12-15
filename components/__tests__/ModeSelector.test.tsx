import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { clearCredentials, loadCredentials, saveCredentials } from '@/lib/ai/storage'
import messages from '@/messages/en.json'
import { ModeSelector } from '../ModeSelector'

afterEach(clearCredentials)

it('clears the key and blocks applying it to another provider', () => {
  const onApply = vi.fn()
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ModeSelector mode="ai" provider="mistral" apiKey="test-mistral" onApply={onApply} />
    </NextIntlClientProvider>
  )
  fireEvent.click(screen.getByRole('button'))
  const key = screen.getByLabelText<HTMLInputElement>('API key')
  expect(key.value).toBe('test-mistral')
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'anthropic' } })
  expect(key.value).toBe('')
  fireEvent.click(screen.getByText('Apply'))
  expect(onApply).not.toHaveBeenCalled()
  fireEvent.change(key, { target: { value: 'test-anthropic' } })
  fireEvent.click(screen.getByText('Apply'))
  expect(onApply).toHaveBeenCalledWith('ai', 'anthropic', 'test-anthropic')
})

it('keeps a legacy session key attached to its original provider', () => {
  const original = { provider: 'mistral', apiKey: 'test-mistral' }
  sessionStorage.setItem('pbi-theme-generator:ai-credentials', JSON.stringify(original))
  expect(loadCredentials('anthropic')).toBeNull()
  saveCredentials('anthropic', 'test-anthropic')
  expect(loadCredentials('mistral')).toEqual(original)
  expect(loadCredentials()).toEqual({ provider: 'anthropic', apiKey: 'test-anthropic' })
})

it('reuses only the selected provider key when both keys are saved', () => {
  saveCredentials('anthropic', 'test-anthropic')
  saveCredentials('mistral', 'test-mistral')
  const onApply = vi.fn()
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ModeSelector mode="ai" provider="mistral" apiKey="test-mistral" onApply={onApply} />
    </NextIntlClientProvider>
  )
  fireEvent.click(screen.getByRole('button'))
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'anthropic' } })
  expect(screen.getByLabelText<HTMLInputElement>('API key').value).toBe('')
  fireEvent.click(screen.getByText('Apply'))
  expect(onApply).toHaveBeenCalledWith('ai', 'anthropic', 'test-anthropic')
})
