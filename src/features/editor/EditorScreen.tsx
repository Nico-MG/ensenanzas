import Image from '@tiptap/extension-image'
import { Mark, mergeAttributes } from '@tiptap/core'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Teaching } from '@/features/library/types'
import type { SlideCustomization, SlideLayout } from '@/features/library/types'
import { getTheme, getThemeBackgroundStyle, resolveSlideBackground } from '@/features/designer/themes'
import {
  type DesignerTextCssVariables,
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
import { BiblePanel } from '@/features/bible/BiblePanel'
import { createBibleReferenceSuggestion } from '@/features/bible/referenceSuggestion'
import { formatBibleReferenceHtml } from '@/features/bible/referenceFormatter'
import type { BibleReference } from '@/features/library/types'
import { buildExportSlides, type ExportSlide } from '@/features/export/pptxGenerator'
import { DEFAULT_UNTIMED_SLIDE_SECONDS, formatTimecode, parseTimecode } from '@/features/slides/timing'
import { useImportedSlideImage } from '@/features/library/importedSlideImages'

interface EditorScreenProps {
  teaching: Teaching
  audioFile: File | null
  onAudioFileChange: (file: File | null) => void
  onChange: (changes: Partial<Teaching>) => void
  onBack: () => void
}

interface ToolButtonProps {
  label: string
  active?: boolean
  onClick: () => void
}

interface SlideTimingFieldProps {
  startTimeSeconds: number | null | undefined
  isContinuation: boolean
  onSave: (startTimeSeconds: number | null) => void
}

const slideLayouts: Array<{ value: SlideLayout; label: string }> = [
  { value: 'single', label: 'Una columna' },
  { value: 'text-left-quotes-right', label: 'Texto izquierda · citas derecha' },
  { value: 'quotes-left-text-right', label: 'Citas izquierda · texto derecha' },
  { value: 'two-columns', label: 'Dos columnas equilibradas' },
  { value: 'highlighted', label: 'Ideas en recuadros' },
  { value: 'concept', label: 'Concepto y explicación' },
  { value: 'verse', label: 'Cita bíblica destacada' },
  { value: 'question-answer', label: 'Preguntas y respuestas' },
]

const BibleVerse = Mark.create({
  name: 'bibleVerse',
  parseHTML() {
    return [{ tag: 'span[data-bible-verse="true"]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-bible-verse': 'true' }), 0]
  },
})

function ToolButton({ label, active, onClick }: ToolButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-8 min-w-8 rounded-md px-2 text-sm font-semibold transition ${
        active ? 'bg-blue-100 text-blue-700' : 'text-slate-600 hover:bg-slate-100'
      }`}
    >
      {label}
    </button>
  )
}

function SlideTimingField({
  startTimeSeconds,
  isContinuation,
  onSave,
}: SlideTimingFieldProps) {
  const [draft, setDraft] = useState(
    startTimeSeconds == null ? '' : formatTimecode(startTimeSeconds),
  )
  const [error, setError] = useState('')

  function save() {
    const timecode = draft.trim()
    if (!timecode) {
      onSave(null)
      setError('')
      return
    }

    const parsed = parseTimecode(timecode)
    if (parsed === undefined) {
      setError('Usa el formato mm:ss, por ejemplo 03:35.')
      return
    }

    onSave(parsed)
    setError('')
  }

  return (
    <div className="border-b border-slate-200 bg-white px-4 py-2">
      <label className="flex items-center gap-2 text-xs text-slate-600">
        Cambio en audio (mm:ss)
        <input
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              save()
              event.currentTarget.blur()
            }
          }}
          placeholder={`Sin audio · ${DEFAULT_UNTIMED_SLIDE_SECONDS}s`}
          aria-label="Tiempo de entrada en el audio"
          className="h-8 w-24 rounded-md border border-slate-200 px-2 text-xs text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
        />
        {isContinuation && <span className="text-amber-700">Continuación; ajusta su tiempo.</span>}
      </label>
      {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
      {startTimeSeconds === null && (
        <p className="mt-1 text-xs text-slate-400">
          Sin tiempo: se mostrará {DEFAULT_UNTIMED_SLIDE_SECONDS} segundos fuera del audio.
        </p>
      )}
    </div>
  )
}

export function EditorScreen({
  teaching,
  audioFile,
  onAudioFileChange,
  onChange,
  onBack,
}: EditorScreenProps) {
  const [slideIndex, setSlideIndex] = useState(0)
  const [bibleOpen, setBibleOpen] = useState(false)
  const [imageOpen, setImageOpen] = useState(false)
  const [imageUrl, setImageUrl] = useState('')
  const [audioTime, setAudioTime] = useState(0)
  const [audioError, setAudioError] = useState('')
  const audioRef = useRef<HTMLAudioElement>(null)
  const bibleReferenceSuggestion = useMemo(
    () => createBibleReferenceSuggestion(teaching.id),
    [teaching.id],
  )
  const editorExtensions = useMemo(
    () => [StarterKit, Image, BibleVerse, bibleReferenceSuggestion],
    [bibleReferenceSuggestion],
  )

  const editor = useEditor({
    extensions: editorExtensions,
    content: teaching.content,
    editorProps: {
      attributes: {
        class: 'min-h-[560px] px-7 py-6 outline-none text-slate-800 text-[15px] leading-7',
      },
    },
    onUpdate: ({ editor: updatedEditor }) => {
      onChange({
        content: updatedEditor.getHTML(),
        updatedAt: new Date().toISOString(),
      })
    },
  })

  useEffect(() => {
    if (editor && teaching.content !== editor.getHTML()) {
      editor.commands.setContent(teaching.content, { emitUpdate: false })
    }
  }, [editor, teaching.content])

  const slides = useMemo(
    () => buildExportSlides({
      title: teaching.title,
      content: teaching.content,
      slideCustomizations: teaching.slideCustomizations,
      presentationHeader: teaching.presentationHeader,
      slideStartTimes: teaching.slideStartTimes,
      importedSlideImageKeys: teaching.importedSlideImageKeys,
    }),
    [
      teaching.content,
      teaching.title,
      teaching.slideCustomizations,
      teaching.presentationHeader,
      teaching.slideStartTimes,
      teaching.importedSlideImageKeys,
    ],
  )
  const isImportedPresentation = Boolean(teaching.importedSlideImageKeys?.length)

  const repeatedTimecodes = useMemo(() => {
    const counts = new Map<number, number>()
    for (const slide of slides) {
      if (typeof slide.startTimeSeconds !== 'number') continue
      counts.set(slide.startTimeSeconds, (counts.get(slide.startTimeSeconds) ?? 0) + 1)
    }
    return new Set(
      [...counts.entries()]
        .filter(([, count]) => count > 1)
        .map(([timecode]) => timecode),
    )
  }, [slides])

  const safeSlideIndex = Math.min(slideIndex, slides.length - 1)
  const activeSlide = slides[safeSlideIndex] ?? slides[0]
  const importedSlideImage = useImportedSlideImage(activeSlide?.imageAssetKey)
  const theme = getTheme(teaching.themeId ?? 'azul')
  const designerTextStyles = getDesignerTextStyles(theme, teaching.designerTextStyles)
  const slideCustomizations = teaching.slideCustomizations ?? {}
  const sourceCustomization: SlideCustomization = slideCustomizations[activeSlide.sourceId] ?? {
    background: getDesignerSlideBackground(designerTextStyles, activeSlide),
    fontScale: 1,
    alignment: 'left',
  }
  const individualCustomization = slideCustomizations[activeSlide.id]
  const slideCustomization: SlideCustomization = {
    ...sourceCustomization,
    ...individualCustomization,
    layout: individualCustomization?.layout ?? sourceCustomization.layout ?? 'single',
  }

  useEffect(() => {
    if (!audioFile) return
    const audio = audioRef.current
    if (!audio) return

    const url = URL.createObjectURL(audioFile)
    audio.src = url
    audio.load()
    return () => {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
    }
  }, [audioFile])

  if (!editor) {
    return null
  }

  function updateSlideCustomization(changes: Partial<SlideCustomization>) {
    onChange({
      slideCustomizations: {
        ...slideCustomizations,
        [activeSlide.id]: { ...slideCustomization, ...changes },
      },
      updatedAt: new Date().toISOString(),
    })
  }

  function saveSlideTimecode(startTimeSeconds: number | null) {
    onChange({
      slideStartTimes: {
        ...teaching.slideStartTimes,
        [activeSlide.id]: startTimeSeconds ?? null,
      },
      updatedAt: new Date().toISOString(),
    })
  }

  function selectAudio(file: File | undefined) {
    setAudioError('')
    if (!file) return

    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!['mp3', 'wav', 'm4a', 'mpeg', 'mpg', 'mp2'].includes(extension ?? '')) {
      setAudioError('Selecciona un archivo MP3, WAV, M4A o MPEG.')
      return
    }
    setAudioTime(0)
    onAudioFileChange(file)
  }

  function removeAudio() {
    setAudioTime(0)
    setAudioError('')
    onAudioFileChange(null)
  }

  function markActiveSlideAtAudioTime() {
    if (!audioRef.current) return
    saveSlideTimecode(Math.floor(audioRef.current.currentTime))
  }

  function updateSlideLayout(value: string) {
    const layout = slideLayouts.find((option) => option.value === value)
    if (layout) updateSlideCustomization({ layout: layout.value })
  }

  function addImage() {
    setImageOpen(true)
  }

  function insertImage() {
    if (!imageUrl.trim()) return
    editor?.chain().focus().setImage({ src: imageUrl.trim() }).run()
    setImageUrl('')
    setImageOpen(false)
  }

  function incorporateBibleReference(reference: BibleReference) {
    editor?.chain().focus().insertContent(formatBibleReferenceHtml(reference)).run()
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col bg-slate-100 lg:h-screen">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 lg:px-6">
        <button
          type="button"
          onClick={onBack}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Volver"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <input
          value={teaching.title}
          onChange={(event) => onChange({ title: event.target.value, updatedAt: new Date().toISOString() })}
          className="min-w-0 flex-1 rounded-lg border border-transparent px-2 py-1.5 text-base font-semibold text-slate-900 outline-none hover:border-slate-200 focus:border-blue-300 focus:ring-4 focus:ring-blue-100"
        />
        <span className="hidden text-xs text-slate-400 sm:inline">Guardado localmente</span>
      </header>

      <div className="flex min-h-0 flex-1">
        <section className="flex min-w-0 flex-1 flex-col border-r border-slate-200 bg-white">
          <div className="shrink-0 border-b border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-800">Audio de trabajo</p>
                <p className="text-xs text-slate-500">Se conservará para la exportación durante esta sesión.</p>
              </div>
              <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                {audioFile ? 'Cambiar audio' : 'Cargar audio'}
                <input
                  type="file"
                  accept=".mp3,.wav,.m4a,.mpeg,.mpg,.mp2,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a"
                  className="sr-only"
                  onChange={(event) => {
                    selectAudio(event.currentTarget.files?.[0])
                    event.currentTarget.value = ''
                  }}
                  aria-label="Cargar audio para sincronizar"
                />
              </label>
            </div>
            {audioFile && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <audio
                  ref={audioRef}
                  controls
                  preload="metadata"
                  onTimeUpdate={(event) => setAudioTime(event.currentTarget.currentTime)}
                  onError={() => setAudioError('El navegador no pudo reproducir este archivo de audio.')}
                  className="min-w-[220px] flex-1"
                />
                <span className="text-xs tabular-nums text-slate-500">
                  {formatTimecode(Math.floor(audioTime))}
                </span>
                <button
                  type="button"
                  onClick={markActiveSlideAtAudioTime}
                  className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Marcar diapositiva actual
                </button>
                <button
                  type="button"
                  onClick={removeAudio}
                  className="rounded-lg px-2 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-200"
                >
                  Quitar
                </button>
              </div>
            )}
            {audioError && <p role="alert" className="mt-2 text-xs text-red-700">{audioError}</p>}
          </div>

          {!isImportedPresentation && (
            <div className="flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-200 px-3">
              <ToolButton label="H1" active={editor.isActive('heading', { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} />
              <ToolButton label="H2" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} />
              <ToolButton label="N" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()} />
              <ToolButton label="K" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()} />
              <ToolButton label="S" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()} />
              <span className="mx-1 h-5 w-px bg-slate-200" />
              <ToolButton label="1." active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()} />
              <ToolButton label="•" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()} />
              <ToolButton
                label="Cita bíblica"
                active={editor.isActive('bibleVerse')}
                onClick={() => editor.chain().focus().toggleMark('bibleVerse').run()}
              />
              <ToolButton label="“”" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()} />
              <ToolButton label="—" onClick={() => editor.chain().focus().setHorizontalRule().run()} />
              <ToolButton label="IMG" onClick={addImage} />
              <ToolButton label="Biblia" onClick={() => setBibleOpen(true)} />
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-3xl bg-white">
              {isImportedPresentation ? (
                <div className="m-6 rounded-xl border border-blue-100 bg-blue-50 p-5 text-sm leading-6 text-blue-900">
                  <p className="font-semibold">Diapositivas importadas como imágenes</p>
                  <p className="mt-1">
                    El diseño se conserva tal como viene en el PPTX. Usa el reproductor para escuchar
                    el audio y marcar el tiempo de cada diapositiva; para editar su contenido, abre
                    el archivo original en PowerPoint.
                  </p>
                </div>
              ) : (
                <EditorContent editor={editor} />
              )}
            </div>
          </div>
        </section>

        <section className="hidden w-[46%] min-w-0 flex-col bg-slate-100 md:flex">
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-5">
            <p className="text-sm font-semibold text-slate-700">Vista previa</p>
            <p className="text-xs text-slate-400">{isImportedPresentation ? 'Diseño original' : '16:9'}</p>
          </div>
          {!isImportedPresentation && (
            <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-2">
              <label className="flex items-center gap-2 text-xs text-slate-600">
                Fondo
                <input
                  type="color"
                  value={slideCustomization.background}
                  onChange={(event) => updateSlideCustomization({ background: event.target.value })}
                  className="h-7 w-8 cursor-pointer rounded border border-slate-200"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                Texto
                <input
                  type="range"
                  min="0.8"
                  max="1.3"
                  step="0.1"
                  value={slideCustomization.fontScale}
                  onChange={(event) => updateSlideCustomization({ fontScale: Number(event.target.value) })}
                />
              </label>
              {(['left', 'center', 'right'] as const).map((alignment) => (
                <button
                  key={alignment}
                  type="button"
                  onClick={() => updateSlideCustomization({ alignment })}
                  className={`h-7 rounded px-2 text-xs ${
                    slideCustomization.alignment === alignment ? 'bg-blue-100 text-blue-700' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {alignment === 'left' ? 'Izq.' : alignment === 'center' ? 'Centro' : 'Der.'}
                </button>
              ))}
            </div>
          )}
          {!isImportedPresentation && (
            <label className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
              Formato
              <select
                value={slideCustomization.layout ?? 'single'}
                onChange={(event) => updateSlideLayout(event.target.value)}
                className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs"
              >
                {slideLayouts.map((layout) => (
                  <option key={layout.value} value={layout.value}>{layout.label}</option>
                ))}
              </select>
            </label>
          )}
          <SlideTimingField
            key={`${activeSlide.id}:${activeSlide.startTimeSeconds ?? 'none'}`}
            startTimeSeconds={activeSlide.startTimeSeconds}
            isContinuation={activeSlide.id !== activeSlide.sourceId}
            onSave={saveSlideTimecode}
          />
          <div className="flex min-h-0 flex-1 items-center justify-center p-8">
            <div className="aspect-video w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
              <SlidePreview
                slide={activeSlide}
                theme={theme}
                customization={slideCustomization}
                designerTextStyles={designerTextStyles}
                importedImageUrl={importedSlideImage.url}
                importedImageError={importedSlideImage.error}
              />
            </div>
          </div>
        </section>
      </div>

      <nav className="flex h-16 shrink-0 items-center gap-3 border-t border-slate-200 bg-white px-4" aria-label="Diapositivas">
        <button
          type="button"
          disabled={safeSlideIndex === 0}
          onClick={() => setSlideIndex((current) => Math.max(0, current - 1))}
          className="h-9 rounded-lg border border-slate-200 px-3 text-sm disabled:opacity-40"
        >
          Anterior
        </button>
        <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
          {slides.map((slide, index) => {
            const isRepeatedTimecode = typeof slide.startTimeSeconds === 'number'
              && repeatedTimecodes.has(slide.startTimeSeconds)
            const isActive = index === safeSlideIndex
            const repeatedTimeLabel = isRepeatedTimecode && typeof slide.startTimeSeconds === 'number'
              ? formatTimecode(slide.startTimeSeconds)
              : ''

            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => setSlideIndex(index)}
                aria-label={`Diapositiva ${index + 1}${isRepeatedTimecode ? `, marca repetida ${repeatedTimeLabel}` : ''}`}
                title={isRepeatedTimecode ? `Marca repetida: ${repeatedTimeLabel}` : undefined}
                className={`flex h-10 shrink-0 flex-col items-center justify-center rounded-lg px-3 text-xs font-semibold ${
                  isRepeatedTimecode
                    ? isActive
                      ? 'border border-amber-500 bg-amber-200 text-amber-950 ring-2 ring-amber-400'
                      : 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : isActive
                      ? 'bg-blue-700 text-white'
                      : 'border border-slate-200 bg-white text-slate-600'
                }`}
              >
                {index + 1}
                {slide.startTimeSeconds !== undefined && (
                  <span className="text-[9px] font-normal opacity-80">
                    {slide.startTimeSeconds === null
                      ? `${DEFAULT_UNTIMED_SLIDE_SECONDS}s`
                      : formatTimecode(slide.startTimeSeconds)}
                  </span>
                )}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          disabled={safeSlideIndex >= slides.length - 1}
          onClick={() => setSlideIndex((current) => Math.min(slides.length - 1, current + 1))}
          className="h-9 rounded-lg border border-slate-200 px-3 text-sm disabled:opacity-40"
        >
          Siguiente
        </button>
      </nav>

      <BiblePanel
        teaching={teaching}
        open={bibleOpen}
        onClose={() => setBibleOpen(false)}
        onReferencesChange={(bibleReferences) =>
          onChange({ bibleReferences, updatedAt: new Date().toISOString() })
        }
        onInsert={incorporateBibleReference}
      />

      {imageOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 px-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl" role="dialog" aria-modal="true" aria-label="Insertar imagen">
            <h2 className="text-lg font-bold text-slate-950">Insertar imagen</h2>
            <label className="mt-4 block">
              <span className="mb-2 block text-sm font-semibold text-slate-700">URL</span>
              <input
                autoFocus
                value={imageUrl}
                onChange={(event) => setImageUrl(event.target.value)}
                placeholder="https://..."
                className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setImageOpen(false)} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                Cancelar
              </button>
              <button type="button" onClick={insertImage} disabled={!imageUrl.trim()} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                Insertar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SlidePreview({
  slide,
  theme,
  customization,
  designerTextStyles,
  importedImageUrl,
  importedImageError,
}: {
  slide: ExportSlide
  theme: ReturnType<typeof getTheme>
  customization: SlideCustomization
  designerTextStyles: ReturnType<typeof getDesignerTextStyles>
  importedImageUrl?: string
  importedImageError?: string
}) {
  if (slide.imageAssetKey) {
    if (importedImageError) {
      return <div role="alert" className="p-4 text-sm text-red-700">{importedImageError}</div>
    }
    return importedImageUrl
      ? <img src={importedImageUrl} alt={slide.title} className="h-full w-full object-contain" />
      : <div className="flex h-full items-center justify-center text-sm text-slate-400">Cargando diapositiva…</div>
  }

  const firstTextBlock = slide.blocks.findIndex((block) => block.kind === 'text')
  const coverTitleBlock = slide.isCover
    ? slide.blocks.findIndex((block) => block.kind === 'text'
      && !/^logo$/i.test(`${block.prefix}${block.html.replace(/<[^>]+>/g, ' ')}`.trim())
      && !/bienvenidos|dios\s+les\s+bendiga/i.test(`${block.prefix}${block.html.replace(/<[^>]+>/g, ' ')}`))
    : -1
  const usesColumns = slide.layout === 'text-left-quotes-right'
    || slide.layout === 'quotes-left-text-right'
    || slide.layout === 'two-columns'

  function renderBlock(block: ExportSlide['blocks'][number], index: number) {
    if (block.kind === 'image') {
      return <img key={index} src={block.source} alt={block.alt} className="mx-auto max-h-[30%] max-w-full object-contain" />
    }

    const isConceptHeading = slide.layout === 'concept' && firstTextBlock === index
    const isHighlighted = slide.layout === 'highlighted'
    const isVerseCard = slide.layout === 'verse' && block.quoted
    const plainText = `${block.prefix}${block.html.replace(/<[^>]+>/g, ' ')}`
      .replace(/\s+/g, ' ')
      .trim()
    if (slide.isCover) {
      const role = getCoverTextRole(plainText, index === coverTitleBlock)
      const appearance = getCoverTextAppearance(designerTextStyles.cover, plainText, role === 'title')
      return (
        <div
          key={index}
          className="designer-text"
          style={{
            ...getCoverTextPosition(role),
            fontFamily: appearance.fontFamily,
            fontSize: role === 'logo'
              ? '0.2em'
              : `${appearance.fontSize * slide.fontScale * 0.10417}cqw`,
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
    const baseAppearance = category ? getTextStyle(designerTextStyles, category) : designerTextStyles.content.body
    const appearance = baseAppearance
    const emphasisAppearance = category === 'body' ? designerTextStyles.content.emphasis : appearance
    const appearanceScale = getTextStyleScale(block, slide.fontScale, slide.fitScale)
    const blockFontSize = appearance.fontSize * appearanceScale
    const backgroundTransparency = designerTextStyles.content.body.backgroundTransparency
    const blockStyle: DesignerTextCssVariables = {
      fontSize: `${blockFontSize * 0.10417}cqw`,
      fontFamily: appearance.fontFamily,
      color: appearance.color,
      fontWeight: appearance.bold ? 700 : 400,
      fontStyle: appearance.italic ? 'italic' : 'normal',
      ...getEmphasisCssVariables(
        emphasisAppearance,
        `${emphasisAppearance.fontSize * appearanceScale * 0.10417}cqw`,
      ),
      ...(block.quoted && !isVerseCard ? { borderColor: theme.accentColor } : {}),
      ...(isCard ? {
        backgroundColor: theme.surface,
        padding: '1.4% 2%',
        textAlign: slide.isCover || centeredCard ? 'center' : customization.alignment,
      } : category === 'body' ? {
        backgroundColor: `rgba(255, 255, 255, ${(100 - backgroundTransparency) / 100})`,
        padding: '1% 1.5%',
      } : {}),
      ...(isHighlighted || isConceptHeading ? { fontWeight: 700 } : {}),
      ...(isVerseCard ? { fontStyle: 'italic' } : {}),
    }

    return (
      <div
        key={index}
        className={`preview-block ${block.quoted && !isVerseCard ? 'border-l-2 pl-[2%] italic' : ''}`}
        style={blockStyle}
      >
        {block.prefix && <span>{block.prefix}</span>}
        <div className="designer-text" dangerouslySetInnerHTML={{ __html: block.html }} />
      </div>
    )
  }

  return (
    <div
      className="relative flex h-full flex-col overflow-hidden p-[7%]"
      style={{
      ...getThemeBackgroundStyle(
        theme,
        resolveSlideBackground(
          customization.background,
          theme.background,
          getDesignerSlideBackground(designerTextStyles, slide),
        ),
      ),
        padding: slide.isCover ? 0 : undefined,
        color: theme.textColor,
      fontFamily: designerTextStyles.global.fontFamily,
        textAlign: customization.alignment,
        containerType: 'inline-size',
      }}
    >
    {slide.presentationHeader && slide.layout !== 'question-answer' && (
      <p
        style={{
          position: 'absolute',
          top: '2%',
          right: '5%',
          maxWidth: '55%',
          overflow: 'hidden',
          color: designerTextStyles.presentationHeader.color,
          fontFamily: designerTextStyles.presentationHeader.fontFamily,
          fontSize: `${designerTextStyles.presentationHeader.fontSize * 0.10417}cqw`,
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
        <h2
          className={`font-bold leading-tight ${slide.kind === 'title' ? 'mt-[12%]' : ''}`}
          style={{
            color: slide.kind === 'title' ? designerTextStyles.cover.color : theme.titleColor,
            fontFamily: slide.kind === 'title' ? designerTextStyles.cover.fontFamily : designerTextStyles.global.fontFamily,
            fontWeight: slide.kind === 'title' ? (designerTextStyles.cover.bold ? 700 : 400) : 700,
            fontSize: `${(slide.kind === 'title' ? designerTextStyles.cover.fontSize : 28) * 0.10417 * slide.fontScale}cqw`,
          }}
        >
          {slide.title}
        </h2>
      )}
      {slide.blocks.length > 0 && (
        !usesColumns ? (
          <div className={slide.isCover
            ? 'relative flex min-h-0 flex-1 flex-col leading-relaxed'
            : 'mt-[5%] space-y-[2%] leading-relaxed'}>
            {slide.blocks.map(renderBlock)}
          </div>
        ) : (
          <div className="mt-[5%] grid min-h-0 flex-1 grid-cols-2 gap-[4%] leading-relaxed">
            {(['left', 'right'] as const).map((column) => (
              <div key={column} className="min-w-0 space-y-[2%] overflow-hidden">
                {slide.blocks.map((block, index) =>
                  block.column === column ? renderBlock(block, index) : null,
                )}
              </div>
            ))}
          </div>
        )
      )}
    </div>
  )
}
