import { afterEach, expect, it, vi } from 'vitest'
import { generateLocalTheme } from '../generateLocalTheme'
import * as imageColors from '../imageColors'
import * as themeBuilder from '../themeBuilder'

afterEach(() => {
  vi.restoreAllMocks()
})

const request = { input: '', inputType: 'image', imageBase64: 'AAAA', locale: 'fr' } as const

it('uses the image context for typography while preserving the extracted colors', async () => {
  vi.spyOn(imageColors, 'getImageDataFromBase64').mockResolvedValue(new Uint8ClampedArray([10, 20, 30, 255]))
  async function generate(input: string) {
    for await (const event of generateLocalTheme({ ...request, input }, key => key)) {
      if ('type' in event) return event.data.theme
    }
  }
  const corporate = await generate('corporate')
  const playful = await generate('playful')
  expect(corporate?.textClasses.label.fontFace).toBe('Segoe UI')
  expect(playful?.textClasses.label.fontFace).toBe('Trebuchet MS')
  expect(playful?.dataColors).toEqual(corporate?.dataColors)
})

it.each([
  { shade: 'white', channel: 255, hex: '#FFFFFF' },
  { shade: 'off-white', channel: 250, hex: '#FAFAFA' },
])('uses visible $shade logo pixels on a transparent background', async ({ channel, hex }) => {
  vi.spyOn(imageColors, 'getImageDataFromBase64').mockResolvedValue(
    new Uint8ClampedArray([10, 20, 30, 0, channel, channel, channel, 255])
  )
  const derive = vi.spyOn(imageColors, 'deriveBrandFromImageColors')
  for await (const event of generateLocalTheme(request, key => key)) {
    if ('type' in event) {
      expect(derive).toHaveBeenCalledWith([hex])
      expect(event.data.theme.dataColors).toHaveLength(8)
      return
    }
  }
  throw new Error('No theme generated')
})

it('stops local generation when the image has no usable pixels', async () => {
  vi.spyOn(imageColors, 'getImageDataFromBase64').mockResolvedValue(
    new Uint8ClampedArray([10, 20, 30, 0, 250, 250, 250, 0])
  )
  const events = generateLocalTheme(request, key => key)
  expect((await events.next()).value).toEqual({ step: 'input-analysis', status: 'running' })
  expect((await events.next()).value).toMatchObject({
    step: 'input-analysis', status: 'error', message: 'image_no_colors',
  })
  await expect(events.next()).rejects.toThrow('image_no_colors')
})

it('blocks local delivery when a required theme field is missing', async () => {
  const build = themeBuilder.buildLocalTheme
  vi.spyOn(themeBuilder, 'buildLocalTheme').mockImplementation((...args) => {
    const incomplete = build(...args)
    Reflect.deleteProperty(incomplete, 'foreground')
    return incomplete
  })
  const events = generateLocalTheme({ input: 'blue', inputType: 'text', locale: 'en' }, key => key)
  for await (const event of events) {
    if ('step' in event && event.step === 'validation' && event.status !== 'running') {
      expect(event.status).toBe('error')
      await expect(events.next()).rejects.toThrow('progress_missing')
      return
    }
  }
  throw new Error('No validation status received')
})
