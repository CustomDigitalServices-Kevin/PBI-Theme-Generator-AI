import { expect, it, vi } from 'vitest'
import { runInputAnalyzer } from '../../agents/inputAnalyzer'
import { prepareImage } from '../../image'
import { createAnthropicExecutor } from '../anthropicClient'
import { createMistralExecutor } from '../mistralClient'

const { anthropic, mistral } = vi.hoisted(() => ({
  anthropic: vi.fn().mockResolvedValue({ content: [{ type: 'text', text: '{}' }] }),
  mistral: vi.fn().mockResolvedValue({ choices: [{ message: { content: '{}' } }] }),
}))

vi.mock('@anthropic-ai/sdk', () => ({
  default: class { messages = { create: anthropic } },
}))
vi.mock('@mistralai/mistralai', () => ({
  Mistral: class { chat = { complete: mistral } },
}))

const singleFrameGif = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

it('preserves a single-frame GIF without re-encoding it', async () => {
  const data = atob(singleFrameGif)
  // A comma inside a comment is not an image descriptor.
  const withComment = btoa(data.slice(0, -1) + '\x21\xfe\x01,\x00;')
  for (const gif of [singleFrameGif, withComment]) {
    expect(await prepareImage(`data:image/gif;base64,${gif}`)).toBe(gif)
  }
})

it.each([
  ['image/gif', singleFrameGif],
  ['image/jpeg', '/9j/4AAQSkZJRgAB'],
  ['image/webp', 'UklGRjEyMzRXRUJQ'],
])('sends %s bytes with the correct MIME type to both providers', async (mime, data) => {
  await runInputAnalyzer(createAnthropicExecutor('test-anthropic', 'test'), '', 'image', data)
  expect(anthropic.mock.lastCall?.[0].messages[0].content[0]).toEqual({
    type: 'image', source: { type: 'base64', media_type: mime, data },
  })
  await runInputAnalyzer(createMistralExecutor('test-mistral', 'test'), '', 'image', data)
  expect(mistral.mock.lastCall?.[0].messages[1].content[0]).toEqual({
    type: 'image_url', imageUrl: `data:${mime};base64,${data}`,
  })
})
