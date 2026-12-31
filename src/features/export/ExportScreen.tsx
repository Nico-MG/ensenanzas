import { useState } from 'react'
import type { Teaching } from '@/features/library/types'
import { getTheme, getThemeBackgroundStyle, resolveSlideBackground } from '@/features/designer/themes'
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
import { buildExportSlides, exportTeachingAsPptx } from './pptxGenerator'
import { exportTeachingAsWord } from './wordGenerator'
import { DEFAULT_UNTIMED_SLIDE_SECONDS, formatTimecode } from '@/features/slides/timing'
import { VideoExportPanel } from '@/features/video/VideoExportPanel'
import { useImportedSlideImage } from '@/features/library/importedSlideImages'

interface ExportScreenProps {
  teachings: Teaching[]
  initialTeachingId: string | null
  audioFilesByTeaching: Record<string, File | undefined>
  onAudioFileChange: (teachingId: string, file: File | null) => void
  onBack: () => void
}

export function ExportScreen({
  teachings,
  initialTeachingId,
  audioFilesByTeaching,
  onAudioFileChange,
  onBack,
}: ExportScreenProps) {
  const [selectedId, setSelectedId] = useState(
    initialTeachingId && teachings.some((item) => item.id === initialTeachingId)
      ? initialTeachingId
      : teachings[0]?.id ?? '',
  )
  const [exporting, setExporting] = useState<'pptx' | 'docx' | 'video' | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const teaching = teachings.find((item) => item.id === selectedId)
  const slides = teaching ? buildExportSlides(teaching) : []
  const theme = teaching ? getTheme(teaching.themeId ?? 'azul') : null
  const designerTextStyles = theme && teaching
    ? getDesignerTextStyles(theme, teaching.designerTextStyles)
    : null

  async function exportPresentation() {
    if (!teaching) return
    setExporting('pptx')
    setError('')
    setSuccess('')
    try {
      await exportTeachingAsPptx(teaching)
      setSuccess('La presentación PowerPoint se descargó correctamente.')
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : 'No se pudo generar el archivo PPTX.')
    } finally {
      setExporting(null)
    }
  }

  async function exportDocument() {
    if (!teaching) return
    setExporting('docx')
    setError('')
    setSuccess('')
    try {
      await exportTeachingAsWord(teaching.title, teaching.content)
      setSuccess('El documento Word se descargó correctamente.')
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : 'No se pudo generar el archivo Word.')
    } finally {
      setExporting(null)
    }
  }

  return (
    <div className="mx-auto min-h-[calc(100vh-4rem)] max-w-6xl px-6 py-8 lg:px-10">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-semibold text-blue-700">Presentación</p>
          <h1 className="mt-1 text-3xl font-bold text-slate-950">Exportar enseñanza</h1>
          <p className="mt-2 text-sm text-slate-500">Descarga la presentación, el documento o un video.</p>
        </div>
        <button type="button" onClick={onBack} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
          Volver
        </button>
      </div>

      {teachings.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="font-semibold text-slate-900">No hay enseñanzas para exportar</h2>
          <p className="mt-2 text-sm text-slate-500">Crea una enseñanza desde la biblioteca para continuar.</p>
        </div>
      ) : (
        <>
          <label className="mt-7 block max-w-lg">
            <span className="mb-2 block text-sm font-semibold text-slate-700">Enseñanza</span>
            <select
              value={selectedId}
              disabled={exporting !== null}
              onChange={(event) => {
                setSelectedId(event.target.value)
                setError('')
                setSuccess('')
              }}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
            >
              {teachings.map((item) => (
                <option key={item.id} value={item.id}>{item.title}</option>
              ))}
            </select>
          </label>

          {teaching && theme && (
            <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
              <section>
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-slate-900">Diapositivas incluidas</h2>
                  <span className="text-sm text-slate-500">{slides.length} diapositiva(s) PPTX</span>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {slides.map((slide, index) => {
                    const customization = teaching.slideCustomizations?.[slide.sourceId]
                    const firstTextBlock = slide.blocks.findIndex((block) => block.kind === 'text')
                    const coverTitleBlock = slide.isCover
                      ? slide.blocks.findIndex((block) => block.kind === 'text'
                        && !/^logo$/i.test(`${block.prefix}${block.html.replace(/<[^>]+>/g, ' ')}`.trim())
                        && !/bienvenidos|dios\s+les\s+bendiga/i.test(`${block.prefix}${block.html.replace(/<[^>]+>/g, ' ')}`))
                      : -1
                    const usesColumns = slide.layout === 'text-left-quotes-right'
                      || slide.layout === 'quotes-left-text-right'
                      || slide.layout === 'two-columns'
                    const renderBlock = (block: (typeof slide.blocks)[number], blockIndex: number) => {
                      const isConceptHeading = slide.layout === 'concept' && blockIndex === firstTextBlock
                      const isHighlighted = slide.layout === 'highlighted'
                      const isVerseCard = slide.layout === 'verse'
                        && block.kind === 'text'
                        && block.quoted
                      const plainText = block.kind === 'text'
                        ? `${block.prefix}${block.html.replace(/<[^>]+>/g, ' ')}`.replace(/\s+/g, ' ').trim()
                        : ''
                      if (slide.isCover && block.kind === 'text' && designerTextStyles) {
                        const role = getCoverTextRole(plainText, blockIndex === coverTitleBlock)
                        const appearance = getCoverTextAppearance(
                          designerTextStyles.cover,
                          plainText,
                          role === 'title',
                        )
                        return (
                          <div
                            key={`${block.column ?? 'single'}-${blockIndex}`}
                            className="designer-text"
                            style={{
                              ...getCoverTextPosition(role),
                              fontFamily: appearance.fontFamily,
                              fontSize: role === 'logo'
                                ? '0.2em'
                                : `${appearance.fontSize * slide.fontScale * 0.55}px`,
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
                      const category = designerTextStyles
                        ? getTextStyleCategory(slide.layout, block)
                        : null
                      const baseAppearance = category && designerTextStyles
                        ? getTextStyle(designerTextStyles, category)
                        : designerTextStyles?.content.body
                      const appearance = baseAppearance
                      const emphasisAppearance = category === 'body' && designerTextStyles
                        ? designerTextStyles.content.emphasis
                        : appearance
                      const appearanceScale = block.kind === 'text'
                        ? getTextStyleScale(block, slide.fontScale, slide.fitScale)
                        : 1
                      const backgroundTransparency = designerTextStyles?.content.body.backgroundTransparency ?? 90
                      return (
                        <p
                          key={`${block.column ?? 'single'}-${blockIndex}`}
                          className="designer-text"
                          style={{
                            ...(appearance ? {
                              fontFamily: appearance.fontFamily,
                              fontSize: `${appearance.fontSize * appearanceScale * 0.55}px`,
                              color: appearance.color,
                              fontWeight: appearance.bold ? 700 : 400,
                              fontStyle: appearance.italic ? 'italic' : 'normal',
                            } : {}),
                            ...(emphasisAppearance ? getEmphasisCssVariables(
                              emphasisAppearance,
                              `${emphasisAppearance.fontSize * appearanceScale * 0.55}px`,
                            ) : {}),
                            ...(isConceptHeading || isHighlighted || isVerseCard || isQuestion
                              ? {
                                  background: theme.surface,
                                  padding: '4px 6px',
                                  textAlign: isQuestion ? 'left' : 'center',
                                  fontWeight: 700,
                                }
                              : category === 'body'
                                ? { background: `rgba(255, 255, 255, ${(100 - backgroundTransparency) / 100})` }
                                : {}),
                          }}
                        >
                          {block.kind === 'image'
                            ? `[Imagen${block.alt ? `: ${block.alt}` : ''}]`
                            : (
                              <>
                                {block.prefix}
                                <span dangerouslySetInnerHTML={{ __html: block.html }} />
                              </>
                            )}
                        </p>
                      )
                    }

                    return (
                      <article key={slide.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                        <div
                          className="relative flex aspect-video flex-col justify-center p-6"
                          style={{
                            ...getThemeBackgroundStyle(
                              theme,
                              resolveSlideBackground(
                                customization?.background,
                                theme.background,
                                designerTextStyles
                                  ? getDesignerSlideBackground(designerTextStyles, slide)
                                  : theme.background,
                              ),
                            ),
                            padding: slide.isCover ? 0 : undefined,
                            color: theme.textColor,
                            fontFamily: designerTextStyles?.global.fontFamily ?? theme.fontFamily,
                            textAlign: customization?.alignment ?? (slide.kind === 'title' ? 'center' : 'left'),
                          }}
                        >
                          {slide.imageAssetKey ? (
                            <ExportSlideImage imageAssetKey={slide.imageAssetKey} />
                          ) : (
                            <>
                              {slide.presentationHeader && slide.layout !== 'question-answer' && designerTextStyles && (
                                <p
                                  style={{
                                    position: 'absolute',
                                    top: '3%',
                                    right: '5%',
                                    maxWidth: '55%',
                                    overflow: 'hidden',
                                    color: designerTextStyles.presentationHeader.color,
                                    fontFamily: designerTextStyles.presentationHeader.fontFamily,
                                    fontSize: `${designerTextStyles.presentationHeader.fontSize * 0.55}px`,
                                    fontWeight: designerTextStyles.presentationHeader.bold ? 700 : 400,
                                    textAlign: 'right',
                                    whiteSpace: 'nowrap',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {slide.presentationHeader}
                                </p>
                              )}
                              {slide.showTitle && !slide.isCover && (
                                <h3
                                  style={slide.kind === 'title' && designerTextStyles
                                    ? {
                                        color: designerTextStyles.cover.color,
                                        fontFamily: designerTextStyles.cover.fontFamily,
                                        fontSize: `${designerTextStyles.cover.fontSize * slide.fontScale * 0.55}px`,
                                        fontWeight: designerTextStyles.cover.bold ? 700 : 400,
                                      }
                                    : designerTextStyles
                                      ? { fontFamily: designerTextStyles.global.fontFamily }
                                      : undefined}
                                >
                                  {slide.title}
                                </h3>
                              )}
                              {slide.blocks.length > 0 && (
                            !usesColumns ? (
                              <div
                                className={slide.isCover
                                  ? 'relative flex flex-1 flex-col text-center'
                                  : 'mt-3 line-clamp-3 text-xs'}
                                style={{ color: theme.textColor }}
                              >
                                {slide.blocks.map(renderBlock)}
                              </div>
                            ) : (
                              <div className="mt-3 grid min-h-0 flex-1 grid-cols-2 gap-3 overflow-hidden text-xs" style={{ color: theme.textColor }}>
                                {(['left', 'right'] as const).map((column) => (
                                  <div key={column} className="min-w-0 space-y-1 overflow-hidden">
                                    {slide.blocks.map((block, blockIndex) =>
                                      block.column === column ? renderBlock(block, blockIndex) : null,
                                    )}
                                  </div>
                                ))}
                              </div>
                            )
                              )}
                            </>
                          )}
                        </div>
                        <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
                          Diapositiva {index + 1}
                          {slide.startTimeSeconds !== undefined && (
                            <span className="ml-2">
                              · {slide.startTimeSeconds === null
                                ? `${DEFAULT_UNTIMED_SLIDE_SECONDS}s fuera del audio`
                                : formatTimecode(slide.startTimeSeconds)}
                            </span>
                          )}
                        </p>
                      </article>
                    )
                  })}
                </div>
              </section>

              <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="font-semibold text-slate-900">Descargas</h2>
                <p className="mt-2 text-sm text-slate-600">PowerPoint editable · Word con texto y formato.</p>

                {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
                {success && <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}

                <button
                  type="button"
                  onClick={exportPresentation}
                  disabled={exporting !== null}
                  className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60"
                >
                  {exporting === 'pptx' ? 'Generando PPTX...' : 'Descargar PowerPoint'}
                </button>
                <button
                  type="button"
                  onClick={exportDocument}
                  disabled={exporting !== null}
                  className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
                >
                  {exporting === 'docx' ? 'Generando Word...' : 'Descargar Word'}
                </button>
                <p className="mt-3 text-center text-xs text-slate-400">El contenido no se envía a un servidor.</p>
              </aside>
              <VideoExportPanel
                key={teaching.id}
                teaching={teaching}
                slides={slides}
                audioFile={audioFilesByTeaching[teaching.id] ?? null}
                onAudioFileChange={(file) => onAudioFileChange(teaching.id, file)}
                busy={exporting !== null}
                onBusyChange={(busy) => setExporting(busy ? 'video' : null)}
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}

function ExportSlideImage({ imageAssetKey }: { imageAssetKey: string }) {
  const image = useImportedSlideImage(imageAssetKey)
  if (image.error) {
    return <p role="alert" className="text-xs text-red-700">{image.error}</p>
  }
  return image.url
    ? <img src={image.url} alt="" className="h-full w-full object-contain" />
    : <span className="text-xs text-slate-400">Cargando diapositiva…</span>
}
