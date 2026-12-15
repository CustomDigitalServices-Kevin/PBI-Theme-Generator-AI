import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider, createTranslator } from 'next-intl'
import { expect, it } from 'vitest'
import type { AgentStatus } from '@/lib/agents/types'
import { generateLocalTheme } from '@/lib/local/generateLocalTheme'
import messages from '@/messages/fr.json'
import { PipelineTracker } from '../PipelineTracker'

function renderTracker(steps: AgentStatus[]) {
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <PipelineTracker steps={steps} />
    </NextIntlClientProvider>
  )
}

it('announces all four pipeline states in French', () => {
  renderTracker([
    { step: 'input-analysis', status: 'done' },
    { step: 'color-palette', status: 'running' },
    { step: 'typography', status: 'error' },
  ])
  expect(screen.getByText('Terminé')).toBeDefined()
  expect(screen.getByText('En cours')).toBeDefined()
  expect(screen.getByText('Erreur')).toBeDefined()
  expect(screen.getAllByText('En attente')).toHaveLength(3)
})

it('shows the industry alongside the translated local tone', async () => {
  const request = { input: 'blue fintech, corporate', inputType: 'text', locale: 'fr' } as const
  for await (const event of generateLocalTheme(request, key => key)) {
    if ('step' in event && event.step === 'input-analysis' && event.status === 'done') {
      renderTracker([event])
      break
    }
  }
  expect(screen.getByText('professionnel / fintech')).toBeDefined()
})

it.each([
  ['food', 'restauration'],
  ['general', 'général'],
])('translates the internal industry %s in French', (industry, label) => {
  renderTracker([{ step: 'input-analysis', status: 'done', messageKey: 'tone_corporate', industry }])
  expect(screen.getByText(`professionnel / ${label}`)).toBeDefined()
})

it('renders local progress details in French', async () => {
  const steps: AgentStatus[] = []
  const request = { input: 'playful', inputType: 'text', locale: 'fr' } as const
  const translations: Record<string, string> = messages
  const t = createTranslator({ locale: 'fr', messages: translations })
  for await (const event of generateLocalTheme(request, t)) {
    if ('step' in event && event.status === 'done') steps.push(event)
  }
  renderTracker(steps)
  expect(screen.getByText(/ludique/)).toBeDefined()
  expect(screen.getByText('8 couleurs')).toBeDefined()
  expect(screen.getByText('Valide')).toBeDefined()
})
