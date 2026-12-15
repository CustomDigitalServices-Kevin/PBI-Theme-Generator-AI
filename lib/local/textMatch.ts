/**
 * Deterministic keyword/preset matching for the "Local" text-input mode.
 * This is intentionally NOT natural language understanding — it's a
 * lookup-table match against named colors, industry keywords, and mood
 * keywords. Free-form descriptions that don't hit these keywords fall
 * back to a generic preset; the UI is expected to honestly disclose that
 * free text is better served by the optional AI mode.
 */
import type { BrandAnalysis } from '../agents/types'

const ENGLISH_COLORS = {
  blue: '#2563EB', 'dark blue': '#1E3A5F', navy: '#1E3A5F', teal: '#0D9488',
  turquoise: '#14B8A6', cyan: '#06B6D4', sapphire: '#2563A6',
  red: '#DC2626', crimson: '#B91C1C', burgundy: '#7F1D1D', coral: '#F97066',
  green: '#16A34A', emerald: '#059669', mint: '#34D399', lime: '#84CC16',
  yellow: '#EAB308', gold: '#D4AF37', amber: '#D97706',
  orange: '#EA580C', bronze: '#92400E',
  purple: '#7C3AED', violet: '#8B5CF6', lavender: '#A78BFA', indigo: '#4F46E5', magenta: '#C026D3',
  pink: '#EC4899', rose: '#F43F5E',
  black: '#111111', charcoal: '#1F2937', gray: '#6B7280', grey: '#6B7280', silver: '#9CA3AF',
  white: '#F5F5F5', cream: '#FAF3E0', beige: '#E7DDC8',
  brown: '#78350F',
}

const NAMED_COLORS: Record<string, string> = {
  ...ENGLISH_COLORS,
  bleu: '#2563EB', bleue: '#2563EB', 'bleu fonce': '#1E3A5F', 'bleu marine': '#1E3A5F',
  'bleue foncee': '#1E3A5F', 'bleu sarcelle': '#0D9488', saphir: '#2563A6',
  rouge: '#DC2626', cramoisi: '#B91C1C', cramoisie: '#B91C1C', bordeaux: '#7F1D1D', corail: '#F97066',
  vert: '#16A34A', verte: '#16A34A', emeraude: '#059669', menthe: '#34D399',
  jaune: '#EAB308', or: '#D4AF37', dore: '#D4AF37', doree: '#D4AF37', dores: '#D4AF37', dorees: '#D4AF37',
  ambre: '#D97706', pourpre: '#7C3AED', lavande: '#A78BFA', noir: '#111111', noire: '#111111',
  gris: '#6B7280', argent: '#9CA3AF', blanc: '#F5F5F5', blanche: '#F5F5F5', creme: '#FAF3E0', marron: '#78350F',
  // Color names used by the other localized examples.
  blau: '#2563EB', blaues: '#2563EB', dunkelblau: '#1E3A5F', goldenen: '#D4AF37',
  azul: '#2563EB', 'azul oscuro': '#1E3A5F', 'azul escuro': '#1E3A5F', dorados: '#D4AF37', dourados: '#D4AF37',
  blu: '#2563EB', 'blu scuro': '#1E3A5F', dorati: '#D4AF37',
  'ازرق': '#2563EB', 'ازرق داكن': '#1E3A5F', 'وذهبي': '#D4AF37',
  'नीला': '#2563EB', 'गहरे नीले': '#1E3A5F', 'सुनहरे': '#D4AF37',
  '蓝色': '#2563EB', '深蓝色': '#1E3A5F', '金色': '#D4AF37',
}

const INDUSTRY_KEYWORDS: Record<string, { keywords: string[]; primary: string; secondary: string; accent: string }> = {
  fintech: { keywords: ['fintech', 'finance', 'banking', 'bank', 'investment', 'trading'], primary: '#1E3A5F', secondary: '#2563EB', accent: '#D4AF37' },
  healthcare: { keywords: ['health', 'healthcare', 'medical', 'clinic', 'hospital', 'pharma'], primary: '#0D9488', secondary: '#2563EB', accent: '#F97066' },
  tech: { keywords: ['tech', 'technology', 'software', 'saas', 'startup', 'app', 'ai', 'data'], primary: '#4F46E5', secondary: '#6C63FF', accent: '#14B8A6' },
  retail: { keywords: ['retail', 'ecommerce', 'shop', 'store', 'bookstore', 'fashion'], primary: '#EC4899', secondary: '#7C3AED', accent: '#EAB308' },
  education: { keywords: ['education', 'school', 'university', 'learning', 'academy'], primary: '#2563EB', secondary: '#F97066', accent: '#EAB308' },
  legal: { keywords: ['legal', 'law', 'attorney', 'lawyer', 'firm'], primary: '#1F2937', secondary: '#7F1D1D', accent: '#D4AF37' },
  realestate: { keywords: ['realestate', 'realty', 'property', 'housing'], primary: '#78350F', secondary: '#16A34A', accent: '#D4AF37' },
  food: { keywords: ['food', 'restaurant', 'cafe', 'catering', 'culinary'], primary: '#DC2626', secondary: '#EA580C', accent: '#16A34A' },
  travel: { keywords: ['travel', 'tourism', 'hotel', 'airline', 'hospitality'], primary: '#06B6D4', secondary: '#EA580C', accent: '#EAB308' },
  energy: { keywords: ['energy', 'solar', 'renewable', 'utility', 'power'], primary: '#16A34A', secondary: '#EAB308', accent: '#1E3A5F' },
  media: { keywords: ['media', 'entertainment', 'gaming', 'game', 'studio', 'film'], primary: '#7C3AED', secondary: '#EC4899', accent: '#EAB308' },
  nonprofit: { keywords: ['nonprofit', 'charity', 'ngo', 'foundation'], primary: '#0D9488', secondary: '#2563EB', accent: '#F97066' },
}

const TONE_KEYWORDS: Record<BrandAnalysis['tone'], string[]> = {
  corporate: ['corporate', 'professional', 'formal', 'serious', 'traditional', 'business',
    'professionnel', 'professionnelle', 'formel', 'serieux', 'sobre', 'professionell', 'corporativo',
    'profesional', 'professionale', 'profissional', 'احترافي', 'احترافية', 'कॉर्पोरेट', 'पेशेवर', '专业', '企业'],
  playful: ['playful', 'fun', 'energetic', 'vibrant', 'youthful', 'friendly', 'colorful',
    'ludique', 'amusant', 'energique', 'colore', 'coloree', 'verspielt', 'divertido', 'giocoso', 'مرح', 'चंचल', '活泼'],
  minimal: ['minimal', 'minimalist', 'clean', 'simple', 'modern', 'sleek',
    'minimaliste', 'epure', 'epuree', 'moderne', 'minimalistisch', 'minimalista', 'بسيط', 'न्यूनतम', '简约'],
  bold: ['bold', 'strong', 'dynamic', 'confident', 'powerful', 'striking',
    'audacieux', 'audacieuse', 'dynamique', 'puissant', 'kuhn', 'audaz', 'audace', 'ousado', 'جريء', 'साहसिक', '大胆'],
  elegant: ['elegant', 'luxury', 'luxurious', 'sophisticated', 'premium', 'refined', 'classy',
    'elegante', 'luxe', 'luxueux', 'sophistique', 'sophistiquee', 'raffine', 'raffinee', 'انيق', 'सुरुचिपूर्ण', '优雅'],
}

const FRENCH_SINGULARS = new Set([
  'cramoisi', 'cramoisie', 'sophistique', 'sophistiquee', 'formel', 'saphir', 'emeraude', 'pourpre',
  'bleu', 'bleue', 'fonce', 'foncee', 'rouge', 'vert', 'verte', 'jaune', 'noir', 'noire',
  'blanc', 'blanche', 'rose', 'violet', 'beige', 'professionnel', 'professionnelle', 'sobre',
  'ludique', 'amusant', 'energique', 'colore', 'coloree', 'minimaliste', 'epure', 'epuree',
  'moderne', 'audacieuse', 'dynamique', 'puissant', 'elegant', 'elegante', 'raffine', 'raffinee',
])

function tokenize(text: string): string[] {
  const normalized = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u0654]/g, '')
  let tokens: string[]
  if (typeof Intl.Segmenter === 'function' && /\p{Script=Han}/u.test(normalized)) {
    const words = new Intl.Segmenter('zh', { granularity: 'word' }).segment(normalized)
    tokens = Array.from(words).filter(word => word.isWordLike || word.segment === ',').map(word => word.segment)
  } else {
    tokens = normalized.replace(/\p{Script=Han}+/gu, ' $& ').match(/[\p{L}\p{M}\p{N}]+|,/gu) ?? []
  }
  return tokens.map(word => {
    const singular = word.endsWith('s') ? word.slice(0, -1) : word
    return FRENCH_SINGULARS.has(singular) ? singular : word
  })
}

/**
 * Matches named colors against a token stream, preferring two-word phrases
 * ("dark blue") over their single-word component ("blue") when both would
 * otherwise match at the same position, and returning colors in the order
 * they appear in the input.
 */
function findNamedColors(tokens: string[], locale: string): string[] {
  const hexes: string[] = []
  let i = 0
  while (i < tokens.length && hexes.length < 3) {
    const twoWord = i + 1 < tokens.length ? `${tokens[i]} ${tokens[i + 1]}` : null
    if (twoWord && NAMED_COLORS[twoWord]) {
      if (!hexes.includes(NAMED_COLORS[twoWord])) hexes.push(NAMED_COLORS[twoWord])
      i += 2
      continue
    }
    const oneWord = tokens[i++]
    if (oneWord === 'or') {
      const next = tokens[i] === 'a' ? i + 1 : i
      const color = tokens[next] === 'light' || tokens[next] === 'dark' ? next + 1 : next
      const nextIsColor = Object.hasOwn(ENGLISH_COLORS, tokens[color])
      const previous = tokens[i - 2] === ',' ? tokens[i - 3] : tokens[i - 2]
      const conjunction = nextIsColor && (previous === 'light' || previous === 'dark' || Object.hasOwn(ENGLISH_COLORS, previous))
      if (locale !== 'fr' || conjunction) continue
    }
    if (Object.hasOwn(NAMED_COLORS, oneWord) && !hexes.includes(NAMED_COLORS[oneWord])) {
      hexes.push(NAMED_COLORS[oneWord])
    }
  }
  return hexes
}

function findIndustry(tokens: string[]): { key: string; primary: string; secondary: string; accent: string } | null {
  for (const [key, entry] of Object.entries(INDUSTRY_KEYWORDS)) {
    if (entry.keywords.some(kw => tokens.some(word =>
      kw.length >= 5 ? word.startsWith(kw) : word === kw || word === kw + 's'
    ))) {
      return { key, ...entry }
    }
  }
  return null
}

function findTone(tokens: string[], locale: string): BrandAnalysis['tone'] | null {
  const ignoreSobre = locale === 'es' || locale === 'pt'
  for (const [tone, keywords] of Object.entries(TONE_KEYWORDS) as [BrandAnalysis['tone'], string[]][]) {
    if (keywords.some((kw) => !(ignoreSobre && kw === 'sobre') && tokens.includes(kw))) return tone
  }
  return null
}

export function matchStyle(input: string, locale = 'en') {
  return findTone(tokenize(input), locale)
}

export interface TextMatchResult {
  analysis: BrandAnalysis
  /** True when neither a named color, an industry, nor a tone keyword matched — the UI should suggest AI mode for this input. */
  isLowConfidence: boolean
}

const DEFAULT_PRESET = { primary: '#4F46E5', secondary: '#6C63FF', accent: '#14B8A6' }

export function matchTextToBrand(input: string, locale = 'en'): TextMatchResult {
  const tokens = tokenize(input)

  const namedColors = findNamedColors(tokens, locale)
  const industry = findIndustry(tokens)
  const matchedTone = findTone(tokens, locale)
  const tone = matchedTone ?? (industry ? 'corporate' : 'minimal')

  const primary = namedColors[0] ?? industry?.primary ?? DEFAULT_PRESET.primary
  const secondary = namedColors[1] ?? industry?.secondary ?? DEFAULT_PRESET.secondary
  const accent = namedColors[2] ?? industry?.accent ?? DEFAULT_PRESET.accent

  const isLowConfidence = namedColors.length === 0 && industry === null && matchedTone === null

  const analysis: BrandAnalysis = {
    primaryColor: primary,
    secondaryColor: secondary,
    accentColor: accent,
    tone,
    industry: industry?.key ?? 'general',
    mood: tone,
    description: input.trim().slice(0, 140) || 'A theme generated from keyword matching.',
  }

  return { analysis, isLowConfidence }
}
