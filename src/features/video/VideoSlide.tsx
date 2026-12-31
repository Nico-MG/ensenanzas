import { getThemeBackgroundStyle, resolveSlideBackground, type PresentationTheme } from '@/features/designer/themes'
import {
  getDesignerTextStyles,
  getCoverTextAppearance,
  getCoverTextPosition,
  getCoverTextRole,
  getEmphasisCssVariables,
  getDesignerSlideBackground,
  getTextStyle,
  getTextStyleCategory,
  getTextStyleScale,
} from '@/features/designer/textStyles'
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
  const designerTextStyles = getDesignerTextStyles(theme, teaching.designerTextStyles)
  const background = resolveSlideBackground(
    customization?.background,
    theme.background,
    getDesignerSlideBackground(designerTextStyles, slide),
  )
  const backgroundStyle = getThemeBackgroundStyle(theme, background)
  const requestedFontScale = customization?.fontScale
  const fontScale = typeof requestedFontScale === 'number' && Number.isFinite(requestedFontScale)
    ? Math.min(1.3, Math.max(0.8, requestedFontScale))
    : 1
  const alignment = customization?.alignment ?? (slide.kind === 'title' ? 'center' : 'left')
  const bodyTop = slide.isCover ? 0 : slide.kind === 'title' ? 384 : 182
  const usesColumns = slide.layout === 'text-left-quotes-right'
    || slide.layout === 'quotes-left-text-right'
    || slide.layout === 'two-columns'
  const firstTextBlock = slide.blocks.findIndex((block) => block.kind === 'text')
  const coverTitleBlock = slide.isCover
    ? slide.blocks.findIndex((block) => block.kind === 'text'
      && !/^logo$/i.test(`${block.prefix}${block.html.replace(/<[^>]+>/g, ' ')}`.trim())
      && !/bienvenidos|dios\s+les\s+bendiga/i.test(`${block.prefix}${block.html.replace(/<[^>]+>/g, ' ')}`))
    : -1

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
        if (slide.isCover) {
          const role = getCoverTextRole(plainText, index === coverTitleBlock)
          const appearance = getCoverTextAppearance(
            designerTextStyles.cover,
            plainText,
            role === 'title',
          )
          return (
            <div
              key={`${column ?? 'single'}-${index}`}
              className="designer-text"
              style={{
                ...getCoverTextPosition(role),
                marginBottom: 0,
                fontFamily: appearance.fontFamily,
                fontSize: role === 'logo' ? 10 : appearance.fontSize * fontScale * (4 / 3),
                color: appearance.color,
                fontWeight: appearance.bold ? 700 : 400,
                fontStyle: appearance.italic ? 'italic' : 'normal',
                ...(role === 'logo' ? { borderColor: appearance.color } : {}),
              }}
            >
              <span dangerouslySetInnerHTML={{ __html: block.html }} />
            </div>
          )
        }
        const isQuestion = slide.layout === 'question-answer'
          && (/^\d+[.)]\s/.test(plainText) || plainText.includes('¿') || plainText.includes('?'))
        const isCard = isConceptHeading || isHighlighted || isVerseCard || isQuestion
        const centeredCard = isConceptHeading || isHighlighted || isVerseCard
        const category = getTextStyleCategory(slide.layout, block)
        if (!category) return null
        const baseAppearance = getTextStyle(designerTextStyles, category)
        const appearance = baseAppearance
        const emphasisAppearance = category === 'body' ? designerTextStyles.content.emphasis : appearance
        const appearanceScale = getTextStyleScale(block, slide.fontScale, slide.fitScale)
        const fontSize = appearance.fontSize * appearanceScale * (4 / 3)
        const backgroundTransparency = designerTextStyles.content.body.backgroundTransparency
        return (
          <div
            key={`${column ?? 'single'}-${index}`}
            className="designer-text"
            style={{
              marginBottom: 14,
              padding: isCard ? '14px 22px' : block.quoted && !isVerseCard ? '0 0 0 14px' : 0,
              borderLeft: block.quoted && !isVerseCard ? `4px solid ${theme.accentColor}` : undefined,
              backgroundColor: isCard
                ? theme.surface
                : category === 'body'
                  ? `rgba(255, 255, 255, ${(100 - backgroundTransparency) / 100})`
                  : undefined,
              color: appearance.color,
              fontFamily: appearance.fontFamily,
              fontSize,
              lineHeight: 1.32,
              overflowWrap: 'anywhere',
              textAlign: slide.isCover || centeredCard ? 'center' : undefined,
              fontWeight: isHighlighted || isConceptHeading ? 700 : appearance.bold ? 700 : 400,
              fontStyle: appearance.italic || isVerseCard ? 'italic' : undefined,
              ...getEmphasisCssVariables(
                emphasisAppearance,
                `${emphasisAppearance.fontSize * appearanceScale * (4 / 3)}px`,
              ),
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
        fontFamily: designerTextStyles.global.fontFamily,
      }}
    >
      {slide.presentationHeader && slide.layout !== 'question-answer' && (
        <div
          style={{
            position: 'absolute',
            top: 28,
            right: 86,
            maxWidth: '55%',
            overflow: 'hidden',
            color: designerTextStyles.presentationHeader.color,
            fontFamily: designerTextStyles.presentationHeader.fontFamily,
            fontSize: designerTextStyles.presentationHeader.fontSize * (4 / 3),
            fontWeight: designerTextStyles.presentationHeader.bold ? 700 : 400,
            textAlign: 'right',
            whiteSpace: 'nowrap',
            textOverflow: 'ellipsis',
          }}
        >
          {slide.presentationHeader}
        </div>
      )}
      {slide.showTitle && !slide.isCover && (
        <div
          style={{
            position: 'absolute',
            top: slide.kind === 'title' ? 235 : 53,
            left: 91,
            right: 86,
            height: slide.kind === 'title' ? 120 : 92,
            display: 'flex',
            alignItems: 'center',
            color: slide.kind === 'title' ? designerTextStyles.cover.color : theme.titleColor,
            fontFamily: slide.kind === 'title' ? designerTextStyles.cover.fontFamily : designerTextStyles.global.fontFamily,
            fontSize: (slide.kind === 'title' ? designerTextStyles.cover.fontSize : 28) * fontScale * (4 / 3),
            fontWeight: slide.kind === 'title' && !designerTextStyles.cover.bold ? 400 : 700,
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
          left: slide.isCover ? 0 : 82,
          right: slide.isCover ? 0 : 82,
          bottom: slide.isCover ? 0 : 62,
          overflow: 'hidden',
          textAlign: alignment,
        }}
      >
        {!usesColumns ? (
          <div
            style={slide.isCover ? {
              position: 'relative',
              width: '100%',
              height: '100%',
            } : undefined}
          >
            {renderBlocks()}
          </div>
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
