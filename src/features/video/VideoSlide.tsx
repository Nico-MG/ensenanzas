import { getThemeBackgroundStyle, type PresentationTheme } from '@/features/designer/themes'
import type { ExportSlide } from '@/features/export/pptxGenerator'
import type { Teaching } from '@/features/library/types'

const VIDEO_WIDTH = 1280
const VIDEO_HEIGHT = 720

interface VideoSlideProps {
  slide: ExportSlide
  teaching: Teaching
  theme: PresentationTheme
  importedSlideImageSource?: string
}

export function VideoSlide({
  slide,
  teaching,
  theme,
  importedSlideImageSource,
}: VideoSlideProps) {
  if (importedSlideImageSource) {
    return (
      <img
        src={importedSlideImageSource}
        alt={slide.title}
        style={{
          display: 'block',
          width: VIDEO_WIDTH,
          height: VIDEO_HEIGHT,
          objectFit: 'contain',
          backgroundColor: '#ffffff',
        }}
      />
    )
  }

  const customization =
    teaching.slideCustomizations?.[slide.id] ??
    teaching.slideCustomizations?.[slide.sourceId]
  const background = customization?.background ?? theme.background
  const backgroundStyle = getThemeBackgroundStyle(theme, background)
  const requestedFontScale = customization?.fontScale
  const fontScale = typeof requestedFontScale === 'number' && Number.isFinite(requestedFontScale)
    ? Math.min(1.3, Math.max(0.8, requestedFontScale))
    : 1
  const alignment = customization?.alignment ?? (slide.kind === 'title' ? 'center' : 'left')
  const bodyTop = slide.kind === 'title' ? 384 : 182
  const usesColumns = slide.layout === 'text-left-quotes-right'
    || slide.layout === 'quotes-left-text-right'
    || slide.layout === 'two-columns'
  const firstTextBlock = slide.blocks.findIndex((block) => block.kind === 'text')

  function renderBlocks(column?: 'left' | 'right') {
    return slide.blocks
      .map((block, index) => {
        if (block.column !== column) return null
        if (block.kind === 'image') {
          return (
            <img
              key={`${column ?? 'single'}-${index}`}
              src={block.source}
              alt={block.alt}
              style={{
                display: 'block',
                maxWidth: '100%',
                maxHeight: 190,
                objectFit: 'contain',
                objectPosition: 'left center',
                marginBottom: 14,
              }}
            />
          )
        }

        const isConceptHeading = slide.layout === 'concept' && firstTextBlock === index
        const isHighlighted = slide.layout === 'highlighted'
        const isVerseCard = slide.layout === 'verse' && block.quoted
        const plainText = `${block.prefix}${block.html.replace(/<[^>]+>/g, ' ')}`
          .replace(/\s+/g, ' ')
          .trim()
        const isQuestion = slide.layout === 'question-answer'
          && (/^\d+[.)]\s/.test(plainText) || plainText.includes('¿') || plainText.includes('?'))
        const isAnswer = slide.layout === 'question-answer' && /^respuesta\s*:/i.test(plainText)
        const isCard = isConceptHeading || isHighlighted || isVerseCard || isQuestion
        const centeredCard = isConceptHeading || isHighlighted || isVerseCard
        const fontSize = (block.fontSize ?? slide.fontSize * (block.quoted ? 0.94 : 1))
          * (isVerseCard ? 1.08 : 1)
          * (4 / 3)
        return (
          <div
            key={`${column ?? 'single'}-${index}`}
            style={{
              marginBottom: 14,
              padding: isCard ? '14px 22px' : block.quoted || isAnswer ? '0 0 0 14px' : 0,
              borderLeft: (block.quoted && !isVerseCard) || isAnswer ? `4px solid ${theme.accentColor}` : undefined,
              backgroundColor: isCard ? theme.surface : undefined,
              color: theme.textColor,
              fontSize,
              lineHeight: 1.32,
              overflowWrap: 'anywhere',
              textAlign: centeredCard ? 'center' : undefined,
              fontWeight: isHighlighted || isConceptHeading || isQuestion ? 700 : undefined,
              fontStyle: isVerseCard ? 'italic' : undefined,
            }}
          >
            {block.prefix && <span>{block.prefix}</span>}
            <span dangerouslySetInnerHTML={{ __html: block.html }} />
          </div>
        )
      })
      .filter((block) => block !== null)
  }

  return (
    <div
      style={{
        position: 'relative',
        width: VIDEO_WIDTH,
        height: VIDEO_HEIGHT,
        overflow: 'hidden',
        backgroundColor: backgroundStyle.backgroundColor,
        backgroundImage: backgroundStyle.backgroundImage,
        color: theme.titleColor,
        fontFamily: theme.fontFamily,
      }}
    >
      {slide.showTitle && (
        <div
          style={{
            position: 'absolute',
            top: slide.kind === 'title' ? 235 : 53,
            left: 91,
            right: 86,
            height: slide.kind === 'title' ? 120 : 92,
            display: 'flex',
            alignItems: 'center',
            color: theme.titleColor,
            fontSize: (slide.kind === 'title' ? 45 : 37) * fontScale,
            fontWeight: 700,
            textAlign: alignment,
            lineHeight: 1.12,
            overflow: 'hidden',
          }}
        >
          {slide.title}
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          top: bodyTop,
          left: 82,
          right: 82,
          bottom: 62,
          overflow: 'hidden',
          textAlign: alignment,
        }}
      >
        {!usesColumns ? (
          <div>{renderBlocks()}</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 35 }}>
            <div>{renderBlocks('left')}</div>
            <div>{renderBlocks('right')}</div>
          </div>
        )}
      </div>
    </div>
  )
}
