export type SlideAlignment = 'left' | 'center' | 'right'
export type SlideLayout =
  | 'single'
  | 'text-left-quotes-right'
  | 'quotes-left-text-right'
  | 'two-columns'
  | 'highlighted'
  | 'concept'
  | 'verse'
  | 'question-answer'

export interface SlideCustomization {
  background: string
  fontScale: number
  alignment: SlideAlignment
  layout?: SlideLayout
}

export interface DesignerTextAppearance {
  fontFamily: string
  fontSize: number
  color: string
  bold: boolean
  italic: boolean
}

export interface DesignerGlobalStyles {
  fontFamily: string
  background: string
}

export interface DesignerTextStyles {
  global: DesignerGlobalStyles
  backgrounds: {
    cover: string
    closingCover: string
    questionAnswer: string
  }
  cover: DesignerTextAppearance
  presentationHeader: DesignerTextAppearance
  content: {
    verse: DesignerTextAppearance
    emphasis: DesignerTextAppearance
    body: DesignerTextAppearance & { backgroundTransparency: number }
  }
  questionAnswer: {
    heading: DesignerTextAppearance
    question: DesignerTextAppearance
    answer: DesignerTextAppearance
  }
}

export type DesignerTextStyleOverrides = {
  global?: Partial<DesignerGlobalStyles>
  backgrounds?: Partial<DesignerTextStyles['backgrounds']>
  cover?: Partial<DesignerTextAppearance>
  presentationHeader?: Partial<DesignerTextAppearance>
  content?: {
    verse?: Partial<DesignerTextAppearance>
    emphasis?: Partial<DesignerTextAppearance>
    body?: Partial<DesignerTextAppearance & { backgroundTransparency: number }>
  }
  questionAnswer?: {
    heading?: Partial<DesignerTextAppearance>
    question?: Partial<DesignerTextAppearance>
    answer?: Partial<DesignerTextAppearance>
  }
}

export interface Teaching {
  id: string
  title: string
  content: string
  themeId: string
  slideCustomizations: Record<string, SlideCustomization>
  designerTextStyles?: DesignerTextStyleOverrides
  presentationHeader?: string
  slideStartTimes?: Record<string, number | null>
  importedSlideImageKeys?: string[]
  importedSlideSize?: { width: number; height: number }
  bibleReferences: BibleReference[]
  createdAt: string
  updatedAt: string
}

export interface BibleReference {
  id: string
  teachingId: string
  book: string
  chapter: number
  verseStart: number
  verseEnd: number | null
  translation: 'RVR1960'
  text: string
  sourceUrl: string
}
