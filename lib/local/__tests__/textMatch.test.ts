import { describe, expect, it } from 'vitest'
import { matchStyle, matchTextToBrand } from '../textMatch'
import { buildColorPalette } from '../palette'
import { pickTypographyPreset } from '../typography'

describe('matchTextToBrand', () => {
  it('keeps the third English color with or without a comma before or in French', () => {
    for (const input of ['Red, yellow, or blue', 'Red, yellow or blue']) {
      const { analysis } = matchTextToBrand(input, 'fr')
      expect(buildColorPalette(analysis).dataColors[2]).toBe('#2964E7')
    }
  })

  it('matches industry prefixes of at least five letters without matching color fragments', () => {
    for (const [business, industry, first] of [
      ['an online storefront', 'retail', '#EB4798'], ['a pharmacy', 'healthcare', '#12A698'], ['bookstores', 'retail', '#EB4798'],
    ]) {
      const { analysis } = matchTextToBrand(`A dashboard for ${business}`, 'en')
      expect(analysis.industry).toBe(industry)
      expect(buildColorPalette(analysis).dataColors[0]).toBe(first)
    }
    for (const word of ['corporate', 'fleurs', 'shopping', 'greenery']) {
      expect(matchTextToBrand(word, 'fr').analysis).toMatchObject({ industry: 'general', primaryColor: '#4F46E5' })
    }
  })

  it('recognizes the English conjunction before a light blue on the French interface', () => {
    const { analysis } = matchTextToBrand('Red or a light blue', 'fr')
    expect(analysis.secondaryColor).toBe('#2563EB')
    expect(buildColorPalette(analysis).dataColors[1]).toBe('#2964E7')
  })

  it('keeps the retail preset for bookstores', () => {
    const { analysis } = matchTextToBrand('A dashboard for bookstores', 'en')
    expect(analysis.industry).toBe('retail')
    expect(buildColorPalette(analysis).dataColors[0]).toBe('#EB4798')
  })

  it('keeps industry presets for schools, banks, hospitals and hotels', () => {
    for (const [plural, industry] of [
      ['schools', 'education'], ['banks', 'fintech'], ['hospitals', 'healthcare'], ['hotels', 'travel'],
    ]) {
      const { analysis } = matchTextToBrand(`A dashboard for ${plural}`, 'en')
      expect(analysis.industry).toBe(industry)
      if (plural === 'schools') expect(buildColorPalette(analysis).dataColors[0]).toBe('#2964E7')
    }
  })

  it('treats or between light and dark as a conjunction on the French interface', () => {
    const { analysis } = matchTextToBrand('Light or dark blue', 'fr')
    expect(buildColorPalette(analysis).dataColors[0]).toBe('#2E5E9E')
  })

  it('keeps gold in a comma-separated French color list', () => {
    expect(matchTextToBrand('Violet, or, turquoise', 'fr').analysis).toMatchObject({
      primaryColor: '#8B5CF6', secondaryColor: '#D4AF37', accentColor: '#14B8A6',
    })
  })

  it('preserves elegant typography when sobre is a Spanish preposition', () => {
    const input = 'Un informe elegante sobre ventas'
    const { analysis } = matchTextToBrand(input, 'es')
    expect(pickTypographyPreset(analysis.tone)).toMatchObject({
      fontFamily: 'Cambria', headerFontFamily: 'Georgia',
    })
    expect(matchStyle(input, 'es')).toBe('elegant')
    expect(matchStyle('Um relatório elegante sobre vendas', 'pt')).toBe('elegant')
    expect(matchStyle('sobre', 'fr')).toBe('corporate')
  })

  it('keeps the food preset for restaurants in the plural', () => {
    const { analysis } = matchTextToBrand('A dashboard for restaurants')
    expect(analysis.industry).toBe('food')
    expect(buildColorPalette(analysis).dataColors[0]).toBe('#DC2626')
  })

  it('keeps dark blue after an English article on the French interface', () => {
    const { analysis } = matchTextToBrand('Red or a dark blue', 'fr')
    expect(analysis.secondaryColor).toBe('#1E3A5F')
    expect(buildColorPalette(analysis).dataColors[1]).toBe('#2E5E9E')
  })

  it('matches French colors and accented style words from the local examples', () => {
    const example = matchTextToBrand('Startup fintech moderne avec bleu foncé et accents dorés, professionnel et épuré')
    expect(example.analysis).toMatchObject({
      primaryColor: '#1E3A5F', secondaryColor: '#D4AF37', tone: 'corporate',
    })
    for (const [fr, en] of [['bleu', 'blue'], ['rouge', 'red'], ['vert', 'green'], ['jaune', 'yellow']]) {
      expect(matchTextToBrand(fr).analysis.primaryColor).toBe(matchTextToBrand(en).analysis.primaryColor)
    }
    expect(matchTextToBrand('E\u0301LE\u0301GANTE').analysis.tone).toBe('elegant')
    expect(matchTextToBrand('épuré').isLowConfidence).toBe(false)
    expect(matchTextToBrand('ludique').analysis.tone).toBe('playful')
    expect(matchTextToBrand('audacieux').analysis.tone).toBe('bold')
  })

  it('ignores embedded industry, tone and color fragments', () => {
    expect(matchTextToBrand('air heureux recouvert dysfunction happy').isLowConfidence).toBe(true)
    expect(matchTextToBrand('constructor').isLowConfidence).toBe(true)
  })

  it('distinguishes French gold from the English conjunction', () => {
    expect(matchTextToBrand('bleu et or', 'fr').analysis.secondaryColor).toBe('#D4AF37')
    expect(matchTextToBrand('blue or green', 'en').analysis.secondaryColor).toBe('#16A34A')
    expect(matchTextToBrand('blue or green', 'fr').analysis.secondaryColor).toBe('#16A34A')
    expect(matchTextToBrand('red or dark blue', 'fr').analysis.secondaryColor).toBe('#1E3A5F')
  })

  it('recognizes plural French colors and styles as whole words', () => {
    expect(matchTextToBrand('cramoisis et sophistiqués', 'fr').analysis).toMatchObject({
      primaryColor: '#B91C1C', tone: 'elegant',
    })
    const plural = matchTextToBrand('rouges et épurés', 'fr')
    expect(plural.analysis.primaryColor).toBe('#DC2626')
    expect(plural.analysis.tone).toBe('minimal')
    expect(matchTextToBrand('épurés', 'fr').isLowConfidence).toBe(false)
    expect(matchTextToBrand('bleues foncées et élégantes', 'fr').analysis).toMatchObject({
      primaryColor: '#1E3A5F', tone: 'elegant',
    })
    expect(matchTextToBrand('infrarouges', 'fr').isLowConfidence).toBe(true)
  })

  it('keeps mixed-language input usable without Intl.Segmenter', () => {
    const descriptor = Object.getOwnPropertyDescriptor(Intl, 'Segmenter')
    try {
      Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: undefined })
      expect(matchTextToBrand('blue 蓝色').analysis.primaryColor).toBe('#2563EB')
      expect(matchTextToBrand('blue蓝色').analysis.primaryColor).toBe('#2563EB')
      expect(matchTextToBrand('red蓝色').analysis).toMatchObject({
        primaryColor: '#DC2626', secondaryColor: '#2563EB',
      })
    } finally {
      if (descriptor) Object.defineProperty(Intl, 'Segmenter', descriptor)
      else Reflect.deleteProperty(Intl, 'Segmenter')
    }
  })

  it('recognizes blue in the other localized input hints', () => {
    for (const hint of ['blaues Fintech', 'azul fintech', 'blu fintech', 'أزرق تقنية مالية', 'नीला फिनटेक', '蓝色金融科技']) {
      expect(matchTextToBrand(hint).analysis.primaryColor).toBe('#2563EB')
    }
  })

  it('extracts explicitly named colors in order (primary, secondary, accent)', () => {
    const { analysis } = matchTextToBrand('Modern fintech startup with dark blue and gold accents')
    expect(analysis.primaryColor).toBe('#1E3A5F') // "dark blue" wins over "blue" alone
    expect(analysis.secondaryColor).toBe('#D4AF37') // gold
  })

  it('prefers multi-word color names over their single-word substring', () => {
    const { analysis } = matchTextToBrand('A dark blue and navy brand')
    expect(analysis.primaryColor).toBe('#1E3A5F')
  })

  it('matches an industry keyword and applies its preset colors when no color is named', () => {
    const { analysis } = matchTextToBrand('A healthcare clinic focused on patient trust')
    expect(analysis.industry).toBe('healthcare')
    expect(analysis.primaryColor).toBe('#0D9488')
  })

  it('matches a tone keyword', () => {
    const { analysis } = matchTextToBrand('A playful and fun brand for kids')
    expect(analysis.tone).toBe('playful')
  })

  it('defaults tone to corporate when an industry matched but no explicit tone keyword did', () => {
    const { analysis } = matchTextToBrand('A legal firm')
    expect(analysis.tone).toBe('corporate')
  })

  it('defaults tone to minimal when nothing matched at all', () => {
    const { analysis } = matchTextToBrand('xyz qwerty blah')
    expect(analysis.tone).toBe('minimal')
  })

  it('flags low confidence when no color, industry, or tone keyword matched', () => {
    const { isLowConfidence } = matchTextToBrand('asdkjfh qwoeiru')
    expect(isLowConfidence).toBe(true)
  })

  it('does not flag low confidence when at least a named color matched', () => {
    const { isLowConfidence } = matchTextToBrand('I like red')
    expect(isLowConfidence).toBe(false)
  })

  it('always returns a value from the fixed BrandAnalysis.tone enum', () => {
    const validTones = ['corporate', 'playful', 'minimal', 'bold', 'elegant']
    const inputs = ['tech startup', 'random gibberish zzz', 'elegant luxury brand', 'bold and strong']
    for (const input of inputs) {
      const { analysis } = matchTextToBrand(input)
      expect(validTones).toContain(analysis.tone)
    }
  })

  it('falls back to the generic preset when nothing matches', () => {
    const { analysis } = matchTextToBrand('lorem ipsum dolor sit amet')
    expect(analysis.primaryColor).toBe('#4F46E5')
    expect(analysis.industry).toBe('general')
  })

  it('truncates an overly long description to 140 characters', () => {
    const longInput = 'a'.repeat(300)
    const { analysis } = matchTextToBrand(longInput)
    expect(analysis.description.length).toBeLessThanOrEqual(140)
  })
})
