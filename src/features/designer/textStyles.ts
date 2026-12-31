import type { CSSProperties } from 'react'
import type {
  DesignerTextAppearance,
  DesignerTextStyleOverrides,
  DesignerTextStyles,
  SlideLayout,
} from '@/features/library/types'
import type { PresentationTheme } from './themes'

export const designerFontFamilies = [
  'Arial, sans-serif',
  'Georgia, serif',
  'Lucida Sans, sans-serif',
  'Trebuchet MS, sans-serif',
  'Verdana, sans-serif',
  'Times New Roman, serif',
]

export type TextStyleCategory =
  | 'cover'
  | 'verse'
  | 'emphasis'
  | 'body'
  | 'questionHeading'
  | 'question'
  | 'answer'

export type CoverTextRole = 'logo' | 'title' | 'author' | 'greeting' | 'detail'

export interface DesignerTextCssVariables extends CSSProperties {
  '--designer-emphasis-font-family': string
  '--designer-emphasis-font-size': string
  '--designer-emphasis-color': string
  '--designer-emphasis-font-weight': string
}

function resolveAppearance(
  override: Partial<DesignerTextAppearance> | undefined,
  fallback: DesignerTextAppearance,
): DesignerTextAppearance {
  const fontSize = override?.fontSize
  const color = override?.color
  return {
    fontFamily: typeof override?.fontFamily === 'string' && override.fontFamily
      ? override.fontFamily
      : fallback.fontFamily,
    fontSize: typeof fontSize === 'number' && Number.isFinite(fontSize)
      ? Math.min(72, Math.max(8, fontSize))
      : fallback.fontSize,
    color: color && /^#[\da-f]{6}$/i.test(color) ? color : fallback.color,
    bold: typeof override?.bold === 'boolean' ? override.bold : fallback.bold,
    italic: typeof override?.italic === 'boolean' ? override.italic : fallback.italic,
  }
}

export function getDesignerTextStyles(
  theme: PresentationTheme,
  overrides?: DesignerTextStyleOverrides,
): DesignerTextStyles {
  const global = {
    fontFamily: typeof overrides?.global?.fontFamily === 'string' && overrides.global.fontFamily
      ? overrides.global.fontFamily
      : theme.fontFamily,
    background: overrides?.global?.background && /^#[\da-f]{6}$/i.test(overrides.global.background)
      ? overrides.global.background
      : theme.background,
  }
  const backgrounds = {
    cover: overrides?.backgrounds?.cover && /^#[\da-f]{6}$/i.test(overrides.backgrounds.cover)
      ? overrides.backgrounds.cover
      : theme.coverBackground ?? global.background,
    closingCover: overrides?.backgrounds?.closingCover && /^#[\da-f]{6}$/i.test(overrides.backgrounds.closingCover)
      ? overrides.backgrounds.closingCover
      : theme.closingCoverBackground ?? global.background,
    questionAnswer: overrides?.backgrounds?.questionAnswer && /^#[\da-f]{6}$/i.test(overrides.backgrounds.questionAnswer)
      ? overrides.backgrounds.questionAnswer
      : theme.questionAnswerBackground ?? theme.surface,
  }
  const questionFontFamily = theme.questionAnswerFontFamily ?? global.fontFamily
  const base: DesignerTextAppearance = {
    fontFamily: global.fontFamily,
    fontSize: 21,
    color: theme.textColor,
    bold: false,
    italic: false,
  }
  const bodyDefaults = { ...base, backgroundTransparency: 90 }

  const transparency = overrides?.content?.body?.backgroundTransparency

  return {
    global,
    backgrounds,
    cover: resolveAppearance(overrides?.cover, {
      ...base,
      fontSize: 48,
      color: theme.titleColor,
      bold: true,
    }),
    presentationHeader: resolveAppearance(overrides?.presentationHeader, {
      ...base,
      fontSize: 12,
      color: theme.titleColor,
      italic: true,
    }),
    content: {
      verse: resolveAppearance(overrides?.content?.verse, { ...base, color: theme.accentColor }),
      emphasis: resolveAppearance(overrides?.content?.emphasis, base),
      body: {
        ...resolveAppearance(overrides?.content?.body, { ...bodyDefaults, fontSize: 18 }),
        backgroundTransparency: typeof transparency === 'number' && Number.isFinite(transparency)
          ? Math.min(100, Math.max(0, transparency))
          : bodyDefaults.backgroundTransparency,
      },
    },
    questionAnswer: {
      heading: resolveAppearance(overrides?.questionAnswer?.heading, {
        ...base,
        fontFamily: questionFontFamily,
        fontSize: 26,
        color: '#000000',
        bold: true,
      }),
      question: resolveAppearance(overrides?.questionAnswer?.question, {
        ...base,
        fontFamily: questionFontFamily,
        fontSize: 19,
        color: '#000000',
      }),
      answer: resolveAppearance(overrides?.questionAnswer?.answer, {
        ...base,
        fontFamily: questionFontFamily,
        fontSize: 19,
        color: '#000000',
      }),
    },
  }
}

export function getTextStyleCategory(
  layout: SlideLayout,
  block: { kind: string; html?: string; prefix?: string; quoted?: boolean },
): TextStyleCategory | null {
  if (block.kind !== 'text') return null

  if (block.quoted) return 'verse'

  if (layout === 'question-answer') {
    const text = `${block.prefix ?? ''}${(block.html ?? '').replace(/<[^>]+>/g, ' ')}`
      .replace(/\s+/g, ' ')
      .trim()
    if (/^PREGUNTAS(?:\s+Y\s+RESPUESTAS)?\b/i.test(text)) return 'questionHeading'
    return /^\d+[.)]\s/.test(text) || text.includes('¿') || text.includes('?')
      ? 'question'
      : 'answer'
  }

  return 'body'
}

export function getTextStyle(
  styles: DesignerTextStyles,
  category: TextStyleCategory,
): DesignerTextAppearance {
  if (category === 'cover') return styles.cover
  if (category === 'verse' || category === 'emphasis' || category === 'body') {
    return styles.content[category]
  }
  return styles.questionAnswer[category === 'questionHeading' ? 'heading' : category]
}

export function getDesignerSlideBackground(
  styles: DesignerTextStyles,
  slide: { isCover?: boolean; coverPosition?: 'opening' | 'closing'; layout: SlideLayout },
): string {
  if (slide.isCover) {
    return slide.coverPosition === 'closing'
      ? styles.backgrounds.closingCover
      : styles.backgrounds.cover
  }
  return slide.layout === 'question-answer'
    ? styles.backgrounds.questionAnswer
    : styles.global.background
}

export function getCoverTextRole(text: string, isTitleCandidate: boolean): CoverTextRole {
  if (/^logo$/i.test(text.trim())) return 'logo'
  if (/bienvenidos|dios\s+les\s+bendiga/i.test(text)) return 'greeting'
  return isTitleCandidate ? 'title' : 'author'
}

export function getCoverTextPosition(role: CoverTextRole): CSSProperties {
  const shared: CSSProperties = {
    position: 'absolute',
    display: 'flex',
    alignItems: 'center',
    overflow: 'hidden',
    lineHeight: 1.05,
  }
  if (role === 'logo') {
    return {
      ...shared,
      top: '5%',
      right: '8%',
      width: '12%',
      aspectRatio: '1',
      justifyContent: 'center',
      border: '2px solid currentColor',
      borderRadius: '50%',
      fontSize: '0.2em',
    }
  }
  if (role === 'title') {
    return { ...shared, top: 0, left: 0, width: '87.5%', height: '19.4%' }
  }
  if (role === 'author') {
    return { ...shared, top: '38.1%', left: '4.3%', width: '51.5%', height: '5%' }
  }
  if (role === 'greeting') {
    return {
      ...shared,
      right: 0,
      bottom: '8%',
      width: '45%',
      height: '9%',
      justifyContent: 'flex-end',
      textAlign: 'right',
    }
  }
  return { ...shared, left: '5%', top: '47%', width: '90%', height: '8%', justifyContent: 'center' }
}

export function getCoverTextAppearance(
  appearance: DesignerTextAppearance,
  text: string,
  isTitle: boolean,
): DesignerTextAppearance {
  const role = getCoverTextRole(text, isTitle)
  return {
    ...appearance,
    fontSize: appearance.fontSize * ({
      logo: 0.2,
      title: 1,
      author: 0.44,
      greeting: 0.83,
      detail: 0.4,
    }[role]),
    bold: role === 'title' && appearance.bold,
  }
}

export function getTextStyleScale(
  block: { quoted: boolean; fontSize?: number },
  slideFontScale: number,
  slideFitScale: number,
): number {
  if (!block.quoted || block.fontSize === undefined) {
    return slideFontScale * slideFitScale
  }

  const quoteFitScale = block.fontSize / (21 * 0.94 * slideFontScale)
  return slideFontScale * Math.min(1, quoteFitScale)
}

export function getEmphasisCssVariables(
  appearance: DesignerTextAppearance,
  fontSize: string,
): DesignerTextCssVariables {
  return {
    '--designer-emphasis-font-family': appearance.fontFamily,
    '--designer-emphasis-font-size': fontSize,
    '--designer-emphasis-color': appearance.color,
    '--designer-emphasis-font-weight': appearance.bold ? '700' : '400',
  }
}
