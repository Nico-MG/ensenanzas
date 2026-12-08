import type PptxGenJS from 'pptxgenjs'
import type { SlideCustomization, SlideLayout, Teaching } from '@/features/library/types'
import { getTheme } from '@/features/designer/themes'
import { processTeachingContent } from '@/features/editor/slideProcessor'
import { filenameFor } from './filename'
import { getImportedSlideImage } from '@/features/library/importedSlideImages'

const SLIDE_WIDTH = 13.333
const SIDE_MARGIN = 0.85
const COLUMN_GAP = 0.36
const COLUMN_WIDTH = (SLIDE_WIDTH - SIDE_MARGIN * 2 - COLUMN_GAP) / 2
const BODY_TOP = 1.9
const BODY_BOTTOM = 6.85
type SlideColumn = 'left' | 'right'

interface TextStyle {
  bold?: boolean
  italic?: boolean
  underline?: boolean
}

interface StyledToken {
  text: string
  style: TextStyle
}

export interface ExportTextBlock {
  kind: 'text'
  html: string
  prefix: string
  quoted: boolean
  fontSize?: number
  column?: SlideColumn
}

export interface ExportImageBlock {
  kind: 'image'
  source: string
  alt: string
  column?: SlideColumn
}

export interface ExportSlide {
  id: string
  sourceId: string
  title: string
  imageAssetKey?: string
  startTimeSeconds?: number | null
  fontSize: number
  showTitle: boolean
  layout: SlideLayout
  kind: 'title' | 'content'
  blocks: Array<ExportTextBlock | ExportImageBlock>
}

function colorValue(value: string, fallback: string): string {
  return /^#[\da-f]{6}$/i.test(value) ? value.slice(1).toUpperCase() : fallback.slice(1).toUpperCase()
}

function interpolateHexColor(start: string, end: string, amount: number): string {
  const startChannels = start.match(/[a-f\d]{2}/gi)?.map((channel) => Number.parseInt(channel, 16))
  const endChannels = end.match(/[a-f\d]{2}/gi)?.map((channel) => Number.parseInt(channel, 16))
  if (!startChannels || !endChannels || startChannels.length !== 3 || endChannels.length !== 3) {
    return start.slice(1).toUpperCase()
  }
  return startChannels
    .map((channel, index) => Math.round(channel + ((endChannels[index] - channel) * amount)).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
}

function addThemeDecoration(
  slide: PptxGenJS.Slide,
  pptx: PptxGenJS,
  theme: ReturnType<typeof getTheme>,
  background: string,
) {
  const accent = colorValue(theme.accentColor, '#1D4ED8')
  const rect = pptx.ShapeType.rect

  if (theme.decoration === 'blue-gradient' && background === colorValue(theme.background, '#2385A8')) {
    const bands = 36
    for (let index = 0; index < bands; index += 1) {
      const progress = index / (bands - 1)
      const color = interpolateHexColor('#51B8D2', '#1F739B', progress)
      slide.addShape(rect, {
        x: 0,
        y: (7.5 * index) / bands,
        w: SLIDE_WIDTH,
        h: 7.5 / bands + 0.01,
        line: { color, transparency: 100 },
        fill: { color },
      })
    }
  } else if (theme.decoration === 'side-stripe') {
    slide.addShape(rect, {
      x: 0,
      y: 0,
      w: 0.16,
      h: 7.5,
      line: { color: accent, transparency: 100 },
      fill: { color: accent },
    })
  } else if (theme.decoration === 'corner-orbs') {
    for (const orb of [
      { x: 11.55, y: 0.05, w: 1.65, h: 1.65, transparency: 82 },
      { x: 0.05, y: 5.8, w: 1.7, h: 1.7, transparency: 88 },
    ]) {
      slide.addShape(pptx.ShapeType.ellipse, {
        ...orb,
        line: { color: accent, transparency: 100 },
        fill: { color: accent, transparency: orb.transparency },
      })
    }
  } else if (theme.decoration === 'corner-bars') {
    for (const bar of [
      { x: 8.2, y: 7.18, w: 5.13, h: 0.18, transparency: 78 },
      { x: 9.5, y: 6.9, w: 3.83, h: 0.18, transparency: 84 },
      { x: 10.8, y: 6.62, w: 2.53, h: 0.18, transparency: 90 },
    ]) {
      slide.addShape(rect, {
        ...bar,
        line: { color: accent, transparency: 100 },
        fill: { color: accent, transparency: bar.transparency },
      })
    }
  } else if (theme.decoration === 'frame') {
    const frame = [
      { x: 0.35, y: 0.3, w: 12.63, h: 0.025 },
      { x: 0.35, y: 7.175, w: 12.63, h: 0.025 },
      { x: 0.35, y: 0.3, w: 0.025, h: 6.9 },
      { x: 12.955, y: 0.3, w: 0.025, h: 6.9 },
    ]
    for (const edge of frame) {
      slide.addShape(rect, {
        ...edge,
        line: { color: accent, transparency: 100 },
        fill: { color: accent, transparency: 25 },
      })
    }
  }
}

function runOptions(style: TextStyle): PptxGenJS.TextPropsOptions {
  return {
    ...(style.bold ? { bold: true } : {}),
    ...(style.italic ? { italic: true } : {}),
    ...(style.underline ? { underline: { style: 'sng' as const } } : {}),
  }
}

function collectRuns(node: Node, style: TextStyle = {}): PptxGenJS.TextProps[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? ''
    return text ? [{ text, options: runOptions(style) }] : []
  }

  if (!(node instanceof HTMLElement)) return []

  const nextStyle: TextStyle = {
    bold: style.bold || ['B', 'STRONG'].includes(node.tagName) || undefined,
    italic: style.italic || ['I', 'EM'].includes(node.tagName) || undefined,
    underline: style.underline || node.tagName === 'U' || undefined,
  }

  if (node.tagName === 'BR') {
    return [{ text: '\n', options: runOptions(nextStyle) }]
  }

  return Array.from(node.childNodes).flatMap((child) => collectRuns(child, nextStyle))
}

function textContent(runs: PptxGenJS.TextProps[]): string {
  return runs.map((run) => run.text ?? '').join('').replace(/\s+/g, ' ').trim()
}

function estimateHeight(text: string, fontSize: number, widthScale = 1): number {
  const approximateCharactersPerLine = Math.max(
    widthScale < 1 ? 18 : 35,
    Math.floor(98 * (22 / fontSize) * widthScale),
  )
  const lines = Math.max(1, Math.ceil(text.length / approximateCharactersPerLine))
  return Math.max(0.42, lines * (fontSize / 72) * 1.45 + 0.12)
}

function tokenizeRuns(runs: PptxGenJS.TextProps[]): StyledToken[] {
  const tokens: StyledToken[] = []

  for (const run of runs) {
    const text = (run.text ?? '').replace(/\s+/g, ' ')
    const style: TextStyle = {
      bold: run.options?.bold === true,
      italic: run.options?.italic === true,
      underline: Boolean(run.options?.underline),
    }

    for (const part of text.match(/\S+| /g) ?? []) {
      if (part === ' ' && (tokens.length === 0 || tokens[tokens.length - 1].text === ' ')) {
        continue
      }
      tokens.push({ text: part, style })
    }
  }

  return tokens
}

function tokensToHtml(tokens: StyledToken[]): string {
  return tokens.map(({ text, style }) => {
    let html = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
    if (style.underline) html = `<u>${html}</u>`
    if (style.italic) html = `<em>${html}</em>`
    if (style.bold) html = `<strong>${html}</strong>`
    return html
  }).join('')
}

function runsToHtml(runs: PptxGenJS.TextProps[]): string {
  return runs.map((run) => {
    let html = (run.text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br>')
    if (run.options?.underline) html = `<u>${html}</u>`
    if (run.options?.italic) html = `<em>${html}</em>`
    if (run.options?.bold) html = `<strong>${html}</strong>`
    return html
  }).join('')
}

function sliceRuns(
  runs: PptxGenJS.TextProps[],
  start: number,
  end: number,
): PptxGenJS.TextProps[] {
  let offset = 0
  const result: PptxGenJS.TextProps[] = []

  for (const run of runs) {
    const text = run.text ?? ''
    const runStart = offset
    const runEnd = runStart + text.length
    const sliceStart = Math.max(start, runStart)
    const sliceEnd = Math.min(end, runEnd)
    if (sliceEnd > sliceStart) {
      result.push({ ...run, text: text.slice(sliceStart - runStart, sliceEnd - runStart) })
    }
    offset = runEnd
  }

  return result
}

function splitBibleVerses(runs: PptxGenJS.TextProps[]): PptxGenJS.TextProps[][] | null {
  const text = runs.map((run) => run.text ?? '').join('')
  const versionIndex = text.indexOf('RVR1960')
  if (versionIndex < 0) return null

  const reference = text.slice(0, versionIndex).match(/:\s*(\d+)(?:\s*-\s*\d+)?\s*[—-]\s*$/)
  if (!reference) return null

  const markers = Array.from(text.matchAll(/\b(\d{1,3})\.\s+/g))
    .filter((match) => {
      const index = match.index ?? 0
      return index > versionIndex && !/\S/.test(text[index - 1] ?? '')
    })
  if (markers.length === 0 || Number(markers[0][1]) !== Number(reference[1])) return [runs]

  for (let index = 1; index < markers.length; index += 1) {
    if (Number(markers[index][1]) !== Number(markers[index - 1][1]) + 1) return [runs]
  }

  return markers.map((marker, index) => {
    const start = index === 0 ? 0 : marker.index ?? 0
    const end = markers[index + 1]?.index ?? text.length
    return sliceRuns(runs, start, end)
  })
}

function fontSizeToFit(
  text: string,
  requestedSize: number,
  maxHeight: number,
  widthScale = 1,
): number {
  let minimum = 8
  let maximum = requestedSize
  if (estimateHeight(text, minimum, widthScale) > maxHeight) return minimum

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const candidate = (minimum + maximum) / 2
    if (estimateHeight(text, candidate, widthScale) <= maxHeight) minimum = candidate
    else maximum = candidate
  }
  return minimum
}

function fitFontSizeToContent(
  blocks: Element[],
  requestedSize: number,
  availableHeight: number,
): number {
  function estimatedHeight(fontSize: number): number {
    let height = 0
    for (const block of blocks) {
      const isList = block.tagName === 'UL' || block.tagName === 'OL'
      const items = isList ? Array.from(block.querySelectorAll(':scope > li')) : [block]
      const quoted = block.tagName === 'BLOCKQUOTE'

      for (const item of items) {
        const clone = item.cloneNode(true) as HTMLElement
        clone.querySelectorAll('img').forEach((image) => image.remove())
        const runs = collectRuns(clone)
        const verseParts = quoted ? splitBibleVerses(runs) : null
        const parts = verseParts ?? [runs]
        for (const part of parts) {
          const text = textContent(part)
          if (text) height += estimateHeight(text, quoted ? fontSize * 0.94 : fontSize) + 0.18
        }
      }

      const images = (block.tagName === 'IMG' ? 1 : 0) + block.querySelectorAll('img').length
      height += images * 2.45
    }
    return height
  }

  if (estimatedHeight(requestedSize) <= availableHeight) return requestedSize
  let minimum = 8
  let maximum = requestedSize
  if (estimatedHeight(minimum) > availableHeight) return minimum

  for (let attempt = 0; attempt < 16; attempt += 1) {
    const candidate = (minimum + maximum) / 2
    if (estimatedHeight(candidate) <= availableHeight) minimum = candidate
    else maximum = candidate
  }
  return minimum
}

function imageToDataUrl(source: string): Promise<string> {
  if (source.startsWith('data:image/png;') || source.startsWith('data:image/jpeg;') || source.startsWith('data:image/gif;')) {
    return Promise.resolve(source)
  }

  let url: URL
  try {
    url = new URL(source, document.baseURI)
  } catch {
    return Promise.reject(new Error('La presentación contiene una imagen con una URL no válida.'))
  }

  if (url.protocol !== 'https:') {
    return Promise.reject(new Error('Las imágenes de la presentación deben usar una URL HTTPS o ser PNG/JPEG/GIF incrustadas.'))
  }

  return fetch(url)
    .then((response) => {
      if (!response.ok) {
        throw new Error(`No se pudo cargar una imagen de la presentación (${response.status}).`)
      }
      const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
      if (!contentType || !['image/png', 'image/jpeg', 'image/gif'].includes(contentType)) {
        throw new Error('Solo se pueden exportar imágenes PNG, JPEG o GIF.')
      }
      return response.blob()
    })
    .then((blob) => new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result)
        else reject(new Error('No se pudo preparar una imagen para PowerPoint.'))
      }
      reader.onerror = () => reject(new Error('No se pudo leer una imagen para PowerPoint.'))
      reader.readAsDataURL(blob)
    }))
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('No se pudo preparar una imagen para PowerPoint.'))
    }
    reader.onerror = () => reject(new Error('No se pudo leer una imagen para PowerPoint.'))
    reader.readAsDataURL(blob)
  })
}

export function buildExportSlides(
  teaching: Pick<Teaching, 'title' | 'content' | 'slideCustomizations'>
    & Partial<Pick<Teaching, 'slideStartTimes' | 'includeAllSlideText' | 'importedSlideImageKeys'>>,
): ExportSlide[] {
  const customizations = teaching.slideCustomizations ?? {}
  const result: ExportSlide[] = []

  if (teaching.importedSlideImageKeys?.length) {
    return teaching.importedSlideImageKeys.map((imageAssetKey, index) => {
      const id = `imported-slide-${index + 1}`
      const startTimeSeconds = teaching.slideStartTimes?.[id]
      return {
        id,
        sourceId: id,
        title: `Diapositiva ${index + 1}`,
        imageAssetKey,
        ...(startTimeSeconds !== undefined ? { startTimeSeconds } : {}),
        fontSize: 21,
        showTitle: false,
        layout: customizations[id]?.layout ?? 'single',
        kind: 'content',
        blocks: [],
      }
    })
  }

  for (const sourceSlide of processTeachingContent(teaching.content)) {
    const customization = customizations[sourceSlide.id]
    const fontScale = Number.isFinite(customization?.fontScale)
      ? Math.min(1.3, Math.max(0.8, customization.fontScale))
      : 1
    let fontSize = Math.min(30, Math.max(14, 21 * fontScale))
    const initialY = sourceSlide.kind === 'title' ? 4.0 : BODY_TOP
    const contentRoot = document.createElement('div')
    contentRoot.innerHTML = sourceSlide.blocks.join('')
    if (teaching.includeAllSlideText) {
      fontSize = fitFontSizeToContent(
        Array.from(contentRoot.children),
        fontSize,
        BODY_BOTTOM - initialY,
      )
    }
    let y = initialY
    let leftY = initialY
    let rightY = initialY
    let continuation = 0

    function columnFor(quoted: boolean, slideLayout = current.layout): SlideColumn | undefined {
      if (slideLayout === 'single' || slideLayout === 'highlighted' || slideLayout === 'concept' || slideLayout === 'verse' || slideLayout === 'question-answer') {
        return undefined
      }
      if (slideLayout === 'text-left-quotes-right') return quoted ? 'right' : 'left'
      if (slideLayout === 'quotes-left-text-right') return quoted ? 'left' : 'right'
      if (slideLayout === 'two-columns') return leftY <= rightY ? 'left' : 'right'
      return undefined
    }

    function newSlide(isContinuation: boolean): ExportSlide {
      const id = isContinuation ? `${sourceSlide.id}-continuation-${continuation}` : sourceSlide.id
      const startTimeSeconds = teaching.slideStartTimes
        ? Object.prototype.hasOwnProperty.call(teaching.slideStartTimes, id)
          ? teaching.slideStartTimes[id]
          : teaching.slideStartTimes[sourceSlide.id]
        : undefined
      return {
        id,
        sourceId: sourceSlide.id,
        title: isContinuation ? '' : sourceSlide.title,
        ...(startTimeSeconds !== undefined ? { startTimeSeconds } : {}),
        fontSize,
        showTitle: !isContinuation && Boolean(sourceSlide.title),
        layout: customizations[id]?.layout
          ?? customization?.layout
          ?? 'single',
        kind: isContinuation ? 'content' : sourceSlide.kind,
        blocks: [],
      }
    }

    function yFor(column: SlideColumn | undefined): number {
      if (!column) return y
      return column === 'left' ? leftY : rightY
    }

    function advance(column: SlideColumn | undefined, amount: number) {
      if (!column) {
        y += amount
      } else if (column === 'left') {
        leftY += amount
      } else {
        rightY += amount
      }
    }

    let current = newSlide(false)
    result.push(current)

    function startContinuation() {
      continuation += 1
      current = newSlide(true)
      result.push(current)
      y = BODY_TOP
      leftY = BODY_TOP
      rightY = BODY_TOP
    }

    for (const block of Array.from(contentRoot.children)) {
      const images = [
        ...(block.tagName === 'IMG' ? [block as HTMLImageElement] : []),
        ...Array.from(block.querySelectorAll('img')),
      ]
      const textClone = block.cloneNode(true) as HTMLElement
      textClone.querySelectorAll('img').forEach((image) => image.remove())
      const plain = textContent(collectRuns(textClone))

      if (plain) {
        const isList = block.tagName === 'UL' || block.tagName === 'OL'
        const items = isList ? Array.from(block.querySelectorAll(':scope > li')) : [block]
        for (const [index, item] of items.entries()) {
          const itemNode = isList ? item : textClone
          const quoted = block.tagName === 'BLOCKQUOTE'
          const allRuns = collectRuns(itemNode)
          const runs = quoted
            ? allRuns
            : teaching.includeAllSlideText
              ? allRuns
              : allRuns.filter((run) => run.options?.bold === true)
          const itemText = textContent(runs)
          if (!itemText) continue
          const blockFontSize = quoted ? fontSize * 0.94 : fontSize
          const prefix = isList
            ? block.tagName === 'OL' ? `${index + 1}. ` : '• '
            : ''
          const verseParts = quoted ? splitBibleVerses(runs) : null

          if (verseParts) {
            for (const verseRuns of verseParts) {
              const verseText = textContent(verseRuns)
              let column = columnFor(true)
              let widthScale = column ? 0.48 : 1
              let verseFontSize = blockFontSize
              let verseHeight = estimateHeight(verseText, verseFontSize, widthScale)

              if (verseHeight > BODY_BOTTOM - BODY_TOP) {
                if (yFor(column) > BODY_TOP) {
                  startContinuation()
                  column = columnFor(true)
                  widthScale = column ? 0.48 : 1
                }
                verseFontSize = fontSizeToFit(
                  verseText,
                  blockFontSize,
                  BODY_BOTTOM - BODY_TOP,
                  widthScale,
                )
                verseHeight = Math.min(
                  estimateHeight(verseText, verseFontSize, widthScale),
                  BODY_BOTTOM - BODY_TOP,
                )
              } else if (yFor(column) + verseHeight > BODY_BOTTOM) {
                if (yFor(column) > BODY_TOP) {
                  startContinuation()
                  column = columnFor(true)
                  widthScale = column ? 0.48 : 1
                }
              }
              verseHeight = Math.min(
                estimateHeight(verseText, verseFontSize, widthScale),
                BODY_BOTTOM - BODY_TOP,
              )

              current.blocks.push({
                kind: 'text',
                html: runsToHtml(verseRuns),
                prefix: '',
                quoted: true,
                column,
                ...(verseFontSize < blockFontSize ? { fontSize: verseFontSize } : {}),
              })
              advance(column, verseHeight + 0.18)
            }
            continue
          }

          let column = columnFor(quoted)
          let widthScale = column ? 0.48 : 1
          let height = estimateHeight(`${prefix}${itemText}`, blockFontSize, widthScale)

          if (height <= BODY_BOTTOM - BODY_TOP) {
            if (yFor(column) + height > BODY_BOTTOM && yFor(column) > BODY_TOP) {
              startContinuation()
              column = columnFor(quoted)
              widthScale = column ? 0.48 : 1
              height = estimateHeight(`${prefix}${itemText}`, blockFontSize, widthScale)
            }
            if (height <= BODY_BOTTOM - BODY_TOP) {
              current.blocks.push({
                kind: 'text',
                html: runsToHtml(runs),
                prefix,
                quoted,
                column,
              })
              advance(column, height + 0.18)
              continue
            }
          }

          const tokens = tokenizeRuns(runs)
          let tokenIndex = 0
          let firstFragment = true

          while (tokenIndex < tokens.length) {
            column = columnFor(quoted)
            widthScale = column ? 0.48 : 1
            const availableHeight = BODY_BOTTOM - yFor(column)
            let fragmentEnd = tokenIndex
            let fragmentText = ''

            while (fragmentEnd < tokens.length) {
              const nextText = `${fragmentText}${tokens[fragmentEnd].text}`.trim()
              const fragmentPrefix = firstFragment ? prefix : ''
              const fragmentHeight = estimateHeight(`${fragmentPrefix}${nextText}`, blockFontSize, widthScale)

              if (fragmentHeight > availableHeight && nextText) {
                if (fragmentEnd === tokenIndex && yFor(column) > BODY_TOP) {
                  startContinuation()
                  break
                }
                if (fragmentEnd > tokenIndex) break
              }

              fragmentText += tokens[fragmentEnd].text
              fragmentEnd += 1
            }

            if (fragmentEnd === tokenIndex) {
              continue
            }

            const fragment = tokens.slice(tokenIndex, fragmentEnd)
            const fragmentPlain = fragment.map((token) => token.text).join('').trim()
            if (fragmentPlain) {
              const fragmentPrefix = firstFragment ? prefix : ''
              const fragmentHeight = estimateHeight(`${fragmentPrefix}${fragmentPlain}`, blockFontSize, widthScale)
              current.blocks.push({
                kind: 'text',
                html: tokensToHtml(fragment),
                prefix: fragmentPrefix,
                quoted,
                column,
              })
              advance(column, fragmentHeight + 0.18)
              firstFragment = false
            }

            tokenIndex = fragmentEnd
            if (tokenIndex < tokens.length) {
              startContinuation()
            }
          }

        }
      }

      for (const _image of images) {
        const imageHeight = 2.25
        const column = columnFor(false)
        if (yFor(column) + imageHeight > BODY_BOTTOM && yFor(column) > BODY_TOP) {
          startContinuation()
        }
        current.blocks.push({
          kind: 'image',
          source: _image.getAttribute('src') ?? '',
          alt: _image.getAttribute('alt') ?? '',
          column,
        })
        advance(column, imageHeight + 0.2)
      }
    }
  }

  return result
}

export async function exportTeachingAsPptx(teaching: Teaching): Promise<void> {
  const { default: PptxGenJSRuntime } = await import('pptxgenjs')
  const pptx = new PptxGenJSRuntime()
  pptx.layout = 'LAYOUT_WIDE'
  let outputSlideWidth = SLIDE_WIDTH
  let outputSlideHeight = 7.5
  const importedSlideSize = teaching.importedSlideSize
  if (
    teaching.importedSlideImageKeys?.length &&
    importedSlideSize &&
    Number.isFinite(importedSlideSize.width) &&
    Number.isFinite(importedSlideSize.height) &&
    importedSlideSize.width > 0 &&
    importedSlideSize.height > 0
  ) {
    outputSlideHeight = outputSlideWidth * (importedSlideSize.height / importedSlideSize.width)
    pptx.defineLayout({
      name: 'IMPORTED_SLIDES',
      width: outputSlideWidth,
      height: outputSlideHeight,
    })
    pptx.layout = 'IMPORTED_SLIDES'
  }
  pptx.author = 'EnseñaPPT'
  pptx.subject = 'Enseñanza bíblica'
  pptx.title = teaching.title
  const theme = getTheme(teaching.themeId ?? 'azul')
  pptx.theme = {
    headFontFace: theme.fontFamily.split(',')[0],
    bodyFontFace: theme.fontFamily.split(',')[0],
  }

  const exportSlides = buildExportSlides(teaching)
  const customizations = teaching.slideCustomizations ?? {}

  function addDesignedSlide(
    sourceId: string,
    slideId: string,
    title: string,
    startTimeSeconds: number | null | undefined,
    kind: 'title' | 'content',
    showTitle: boolean,
    layout: SlideLayout,
  ) {
    const customization: SlideCustomization = customizations[slideId] ?? customizations[sourceId] ?? {
      background: theme.background,
      fontScale: 1,
      alignment: 'left',
    }
    const fontScale = Number.isFinite(customization.fontScale)
      ? Math.min(1.3, Math.max(0.8, customization.fontScale))
      : 1
    const slide = pptx.addSlide()
    const background = colorValue(customization.background, theme.background)
    const textAlignment = customization.alignment
    const accent = colorValue(theme.accentColor, '#1D4ED8')
    const titleColor = colorValue(theme.titleColor, '#0F172A')
    const textColor = colorValue(theme.textColor, '#475569')
    const fontFace = theme.fontFamily.split(',')[0]

    slide.background = { color: background }
    addThemeDecoration(slide, pptx, theme, background)
    if (startTimeSeconds !== undefined) {
      slide.addNotes(
        startTimeSeconds === null
          ? 'Fuera del audio; duración predeterminada: 5 segundos.'
          : `Inicio en el audio: ${String(Math.floor(startTimeSeconds / 60)).padStart(2, '0')}:${String(startTimeSeconds % 60).padStart(2, '0')}.`,
      )
    }
    if (showTitle) {
      slide.addText(title, {
        x: 0.95,
        y: kind === 'title' ? 2.45 : 0.55,
        w: SLIDE_WIDTH - 1.8,
        h: kind === 'title' ? 1.25 : 0.95,
        fontFace,
        fontSize: (kind === 'title' ? 34 : 28) * fontScale,
        bold: true,
        color: titleColor,
        align: textAlignment,
        valign: 'middle',
        margin: 0,
        breakLine: false,
        fit: 'shrink',
      })
    }

    return {
      slide,
      y: kind === 'title' ? 4.0 : BODY_TOP,
      leftY: kind === 'title' ? 4.0 : BODY_TOP,
      rightY: kind === 'title' ? 4.0 : BODY_TOP,
      layout,
      fontFace,
      fontSize: Math.min(30, Math.max(14, 21 * fontScale)),
      textColor,
      alignment: textAlignment,
      accent,
      sourceId,
      surface: colorValue(theme.surface, '#FFFFFF'),
      hasContentBlock: false,
    }
  }

  for (const exportSlide of exportSlides) {
    if (exportSlide.imageAssetKey) {
      const image = await getImportedSlideImage(exportSlide.imageAssetKey)
      const slide = pptx.addSlide()
      slide.background = { color: 'FFFFFF' }
      if (exportSlide.startTimeSeconds !== undefined) {
        slide.addNotes(
          exportSlide.startTimeSeconds === null
            ? 'Fuera del audio; duración predeterminada: 5 segundos.'
            : `Inicio en el audio: ${String(Math.floor(exportSlide.startTimeSeconds / 60)).padStart(2, '0')}:${String(exportSlide.startTimeSeconds % 60).padStart(2, '0')}.`,
        )
      }
      slide.addImage({
        data: await blobToDataUrl(image),
        x: 0,
        y: 0,
        w: outputSlideWidth,
        h: outputSlideHeight,
        sizing: { type: 'contain', w: outputSlideWidth, h: outputSlideHeight },
      })
      continue
    }

    const active = addDesignedSlide(
      exportSlide.sourceId,
      exportSlide.id,
      exportSlide.title,
      exportSlide.startTimeSeconds,
      exportSlide.kind,
      exportSlide.showTitle,
      exportSlide.layout,
    )

    for (const block of exportSlide.blocks) {
      if (block.kind === 'image') {
        if (!block.source) continue
        const data = await imageToDataUrl(block.source)
        const blockY = block.column === 'left'
          ? active.leftY
          : block.column === 'right'
            ? active.rightY
            : active.y
        const x = block.column === 'left'
          ? SIDE_MARGIN
          : block.column === 'right'
            ? SIDE_MARGIN + COLUMN_WIDTH + COLUMN_GAP
            : 2.4
        const width = block.column ? COLUMN_WIDTH : SLIDE_WIDTH - 4.8
        active.slide.addImage({
          data,
          x,
          y: blockY,
          w: width,
          h: 2.25,
          sizing: { type: 'contain', w: width, h: 2.25 },
          altText: block.alt,
        })
        if (block.column === 'left') active.leftY += 2.45
        else if (block.column === 'right') active.rightY += 2.45
        else active.y += 2.45
        continue
      }

      const element = document.createElement('div')
      element.innerHTML = block.html
      const runs = collectRuns(element)
      const plain = textContent(runs)
      if (!plain) continue
      const textRuns: PptxGenJS.TextProps[] = block.prefix
        ? [{ text: block.prefix, options: { bold: /^\d/.test(block.prefix) } }, ...runs]
        : runs
      const fontSize = block.fontSize ?? (block.quoted ? active.fontSize * 0.94 : active.fontSize)
      const blockY = block.column === 'left'
        ? active.leftY
        : block.column === 'right'
          ? active.rightY
          : active.y
      const widthScale = block.column ? 0.48 : 1
      const blockX = block.column === 'left'
        ? SIDE_MARGIN
        : block.column === 'right'
          ? SIDE_MARGIN + COLUMN_WIDTH + COLUMN_GAP
          : SIDE_MARGIN
      const blockWidth = block.column ? COLUMN_WIDTH : SLIDE_WIDTH - SIDE_MARGIN * 2
      const isConceptHeading = active.layout === 'concept' && !active.hasContentBlock
      const isHighlighted = active.layout === 'highlighted'
      const isVerseCard = active.layout === 'verse' && block.quoted
      const isQuestion = active.layout === 'question-answer'
        && (/^\d+[.)]\s/.test(`${block.prefix}${plain}`) || plain.includes('¿') || plain.includes('?'))
      const isAnswer = active.layout === 'question-answer' && /^respuesta\s*:/i.test(plain)
      const isCard = isConceptHeading || isHighlighted || isVerseCard || isQuestion
      const centeredCard = isConceptHeading || isHighlighted || isVerseCard
      const quoteInset = (block.quoted && !isVerseCard) || isAnswer ? 0.22 : 0
      const height = Math.min(
        estimateHeight(`${block.prefix}${plain}`, fontSize, widthScale),
        Math.max(0.35, BODY_BOTTOM - blockY),
      )

      if (isCard) {
        active.slide.addShape(pptx.ShapeType.rect, {
          x: blockX,
          y: blockY,
          w: blockWidth,
          h: Math.min(BODY_BOTTOM - blockY, height + 0.14),
          line: { color: active.surface, transparency: 100 },
          fill: { color: active.surface },
        })
      } else if (block.quoted || isAnswer) {
        active.slide.addShape(pptx.ShapeType.rect, {
          x: blockX,
          y: blockY + 0.03,
          w: 0.055,
          h: Math.max(0.35, height - 0.06),
          line: { color: active.accent, transparency: 100 },
          fill: { color: active.accent },
        })
      }

      const formattedRuns = block.quoted
        ? textRuns.map((run) => ({
            ...run,
            options: { ...run.options, italic: true },
          }))
        : textRuns
      const emphasisRuns = isHighlighted || isConceptHeading || isQuestion
        ? formattedRuns.map((run) => ({
            ...run,
            options: { ...run.options, bold: true },
          }))
        : formattedRuns
      active.slide.addText(emphasisRuns, {
        x: blockX + quoteInset + (isCard ? 0.16 : 0),
        y: blockY + (isCard ? 0.07 : 0),
        w: blockWidth - quoteInset - (isCard ? 0.32 : 0),
        h: height,
        fontFace: active.fontFace,
        fontSize: fontSize * (isVerseCard ? 1.08 : 1),
        color: active.textColor,
        align: centeredCard ? 'center' : active.alignment,
        valign: 'top',
        margin: 0,
        fit: 'shrink',
        paraSpaceAfter: 0,
      })
      active.hasContentBlock = true
      const verticalGap = isCard ? 0.3 : 0.18
      if (block.column === 'left') active.leftY += height + verticalGap
      else if (block.column === 'right') active.rightY += height + verticalGap
      else active.y += height + verticalGap
    }
  }

  await pptx.writeFile({ fileName: filenameFor(teaching.title, 'pptx'), compression: true })
}
