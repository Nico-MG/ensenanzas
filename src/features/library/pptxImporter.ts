import { PptxViewer, RECOMMENDED_ZIP_LIMITS } from '@aiden0z/pptx-renderer'
import { toBlob } from 'html-to-image'
import { storeImportedSlideImages } from './importedSlideImages'

const DRAWING_ML_NAMESPACE = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const SHAPE_FILL_NAMES = new Set(['solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill', 'noFill'])
// Matches the exported video width so slides are not upscaled in the MP4.
const IMPORTED_IMAGE_WIDTH = 1920

export interface ImportedPptx {
  slideImageKeys: string[]
  slideSize: { width: number; height: number }
}

function getTitlePlaceholder(shape: Element | null): Element | null {
  if (!shape) return null

  const nonVisualShapeProperties = Array.from(shape.children).find((child) => child.localName === 'nvSpPr')
  const nonVisualProperties = Array.from(nonVisualShapeProperties?.children ?? [])
    .find((child) => child.localName === 'nvPr')
  const placeholder = Array.from(nonVisualProperties?.children ?? [])
    .find((child) => child.localName === 'ph') ?? null
  const type = placeholder?.getAttribute('type')
  return type === 'title' || type === 'ctrTitle' ? placeholder : null
}

function clearTitlePlaceholderFill(shape: Element): boolean {
  if (shape.localName !== 'sp' || !getTitlePlaceholder(shape)) return false

  clearShapeFill(shape)

  const style = Array.from(shape.children).find((child) => child.localName === 'style')
  const fillReference = Array.from(style?.children ?? []).find((child) => child.localName === 'fillRef')
  fillReference?.setAttribute('idx', '0')
  return true
}

function clearShapeFill(shape: Element): void {
  let shapeProperties = Array.from(shape.children).find((child) => child.localName === 'spPr')
  if (!shapeProperties) {
    shapeProperties = document.createElementNS(shape.namespaceURI, `${shape.prefix ?? 'p'}:spPr`)
    const insertionPoint = Array.from(shape.children).find((child) =>
      child.localName === 'style' || child.localName === 'txBody',
    )
    shape.insertBefore(shapeProperties, insertionPoint ?? null)
  }

  for (const child of Array.from(shapeProperties.children)) {
    if (SHAPE_FILL_NAMES.has(child.localName)) {
      shapeProperties.removeChild(child)
    }
  }
  shapeProperties.appendChild(document.createElementNS(DRAWING_ML_NAMESPACE, 'a:noFill'))
}

function getShapeBounds(shape: Element): number[] | null {
  const properties = Array.from(shape.children).find((child) => child.localName === 'spPr')
  const transform = Array.from(properties?.children ?? []).find((child) => child.localName === 'xfrm')
  const offset = Array.from(transform?.children ?? []).find((child) => child.localName === 'off')
  const extent = Array.from(transform?.children ?? []).find((child) => child.localName === 'ext')
  if (!offset || !extent) return null

  return ['x', 'y'].map((name) => Number(offset.getAttribute(name)))
    .concat(['cx', 'cy'].map((name) => Number(extent.getAttribute(name))))
}

// An image fill with 0% opacity is invisible in PowerPoint, but the viewer ignores
// the alpha and paints the picture (e.g. the light-blue box behind Q&A titles).
function hasInvisibleImageFill(shape: Element): boolean {
  const properties = Array.from(shape.children).find((child) => child.localName === 'spPr')
  const imageFill = Array.from(properties?.children ?? []).find((child) => child.localName === 'blipFill')
  const blip = Array.from(imageFill?.children ?? []).find((child) => child.localName === 'blip')
  return Array.from(blip?.children ?? []).some((child) =>
    child.localName === 'alphaModFix' && Number(child.getAttribute('amt')) === 0,
  )
}

function hasFill(shape: Element): boolean {
  const properties = Array.from(shape.children).find((child) => child.localName === 'spPr')
  return Array.from(properties?.children ?? []).some((child) =>
    SHAPE_FILL_NAMES.has(child.localName) && child.localName !== 'noFill',
  )
}

function hasSameBounds(first: Element, second: Element): boolean {
  const firstBounds = getShapeBounds(first)
  const secondBounds = getShapeBounds(second)
  if (!firstBounds || !secondBounds) return false

  return firstBounds.every((value, index) =>
    Number.isFinite(value)
    && Number.isFinite(secondBounds[index])
    && Math.abs(value - secondBounds[index]) <= 15000,
  )
}

function clearTitlePlaceholderFills(
  element: Element | null,
  clearedShapes = new Set<Element>(),
): Set<Element> {
  if (!element) return clearedShapes

  const container = element.localName === 'sp' ? element.parentElement : element
  const shapes = Array.from(container?.children ?? [])
    .filter((child) => child.localName === 'sp')
  for (const shape of shapes) {
    if (clearTitlePlaceholderFill(shape)) clearedShapes.add(shape)
    else if (hasInvisibleImageFill(shape)) {
      clearShapeFill(shape)
      clearedShapes.add(shape)
    }
  }

  const textShapes = shapes.filter((shape) =>
    Array.from(shape.getElementsByTagNameNS(DRAWING_ML_NAMESPACE, 't'))
      .some((text) => Boolean(text.textContent?.trim())),
  )
  const filledShapes = shapes.filter(hasFill)
  for (const textShape of textShapes) {
    for (const filledShape of filledShapes) {
      if (filledShape !== textShape && hasSameBounds(textShape, filledShape)) {
        clearShapeFill(filledShape)
        clearedShapes.add(filledShape)
      }
    }
  }

  for (const child of Array.from(element.children)) {
    clearTitlePlaceholderFills(child, clearedShapes)
  }
  return clearedShapes
}

function clearTitleFills(viewer: PptxViewer): void {
  const presentation = viewer.presentationData
  if (!presentation) {
    throw new Error('No se pudo acceder a la presentación importada.')
  }

  for (const slide of presentation.slides) {
    const clearedShapes = new Set<Element>()
    for (const node of slide.nodes) {
      clearTitlePlaceholderFills(node.source.element, clearedShapes)
      if (node.nodeType === 'shape' && node.source.element && clearedShapes.has(node.source.element)) {
        node.fill = undefined
        node.useBackgroundFill = false
      }
    }
  }

  for (const layout of presentation.layouts.values()) {
    clearTitlePlaceholderFills(layout.spTree.element)
  }
  for (const master of presentation.masters.values()) {
    clearTitlePlaceholderFills(master.spTree.element)
  }
}

interface CapturedFont {
  family: string
  weight: string
  style: string
  bytes: ArrayBuffer | ArrayBufferView
  css?: string
}

// The renderer registers embedded fonts only through the FontFace API, which
// html-to-image cannot serialize into the slide image. Capturing the decoded
// bytes lets us embed them so the original typeface is kept.
function captureFontFaces(): { fonts: CapturedFont[]; restore: () => void } {
  const OriginalFontFace = window.FontFace
  const fonts: CapturedFont[] = []

  class CapturingFontFace extends OriginalFontFace {
    constructor(family: string, source: string | ArrayBuffer | ArrayBufferView, descriptors?: FontFaceDescriptors) {
      super(family, source as string | BufferSource, descriptors)
      if (typeof source !== 'string') {
        const font: CapturedFont = {
          family,
          weight: String(descriptors?.weight ?? '400'),
          style: descriptors?.style ?? 'normal',
          bytes: source,
        }
        const existing = fonts.findIndex((item) =>
          item.family === font.family && item.weight === font.weight && item.style === font.style)
        if (existing >= 0) fonts[existing] = font
        else fonts.push(font)
      }
    }
  }

  window.FontFace = CapturingFontFace
  return { fonts, restore: () => { window.FontFace = OriginalFontFace } }
}

const GENERIC_FONT_FAMILIES = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'inherit',
])
const FONT_STYLE_SUFFIX = /[\s-]+(semi[\s-]?bold|extra[\s-]?bold|demi[\s-]?bold|bold|italics?|oblique|light|medium|black|heavy|thin|regular|book)$/i

function isFontInstalled(name: string): boolean {
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return true
  const sample = 'mmmmmmmmmmlli'
  const measure = (family: string) => {
    context.font = `72px ${family}`
    return context.measureText(sample).width
  }
  return ['monospace', 'serif', 'sans-serif']
    .some((generic) => measure(`"${name}", ${generic}`) !== measure(generic))
}

function baseFontName(name: string): string {
  let base = name.trim()
  while (FONT_STYLE_SUFFIX.test(base)) base = base.replace(FONT_STYLE_SUFFIX, '')
  return base
}

function collectFontNames(element: HTMLElement, names: Set<string>): void {
  element.querySelectorAll<HTMLElement>('[style*="font-family"]').forEach((node) => {
    for (const part of node.style.fontFamily.split(',')) {
      const name = part.trim().replace(/^["']|["']$/g, '')
      if (name) names.add(name)
    }
  })
}

// Decks often name a style variant (e.g. "Lucida Sans Semi-Bold") that is neither
// embedded nor installed, so the browser would pick a serif. Reuse the embedded
// base family under that name instead.
async function registerFontAliases(
  viewer: PptxViewer,
  capturedFonts: CapturedFont[],
  names: Set<string>,
): Promise<FontFace[]> {
  const embeddedFamilies = viewer.presentationData?.embeddedFontFamilies
  const aliases: FontFace[] = []
  if (!embeddedFamilies?.size) return aliases

  for (const name of names) {
    const lowerName = name.toLowerCase()
    if (
      name.startsWith('__pptx_embedded')
      || embeddedFamilies.has(lowerName)
      || GENERIC_FONT_FAMILIES.has(lowerName)
      || isFontInstalled(name)
    ) continue

    const renderFamily = embeddedFamilies.get(baseFontName(name).toLowerCase())
    if (!renderFamily) continue
    for (const font of capturedFonts.filter((item) => item.family === renderFamily)) {
      const alias = new FontFace(name, font.bytes as BufferSource, {
        weight: font.weight,
        style: font.style,
      })
      document.fonts.add(alias)
      aliases.push(alias)
      await alias.load().catch(() => undefined)
    }
  }
  return aliases
}

function bytesToBase64(bytes: ArrayBuffer | ArrayBufferView): string {
  const view = bytes instanceof ArrayBuffer
    ? new Uint8Array(bytes)
    : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let binary = ''
  for (let offset = 0; offset < view.length; offset += 0x8000) {
    binary += String.fromCharCode(...view.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

function buildFontEmbedCss(fonts: CapturedFont[], slideMarkup: string): string {
  return fonts
    .filter((font) => slideMarkup.includes(font.family))
    .map((font) => {
      font.css ??= `@font-face{font-family:"${font.family}";font-weight:${font.weight};`
        + `font-style:${font.style};src:url(data:font/ttf;base64,${bytesToBase64(font.bytes)});}`
      return font.css
    })
    .join('\n')
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('No se pudo preparar una imagen incrustada.'))
    }
    reader.onerror = () => reject(new Error('No se pudo leer una imagen incrustada.'))
    reader.readAsDataURL(blob)
  })
}

async function inlineBlobImages(element: HTMLElement): Promise<void> {
  const imageNodes = element.querySelectorAll('img, image')
  for (const imageNode of imageNodes) {
    const isSvgImage = imageNode.tagName.toLowerCase() === 'image'
    const source = isSvgImage
      ? imageNode.getAttribute('href')
        ?? imageNode.getAttribute('xlink:href')
        ?? imageNode.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
      : imageNode.getAttribute('src')
    if (!source?.startsWith('blob:')) continue

    const response = await fetch(source)
    if (!response.ok) {
      throw new Error(`No se pudo leer una imagen incrustada (${response.status}).`)
    }
    const dataUrl = await blobToDataUrl(await response.blob())
    if (isSvgImage) {
      imageNode.setAttribute('href', dataUrl)
      imageNode.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', dataUrl)
    } else {
      imageNode.setAttribute('src', dataUrl)
    }
  }
}

export async function importPptxAsImages(file: File): Promise<ImportedPptx> {
  if (!file.name.toLowerCase().endsWith('.pptx')) {
    throw new Error('Selecciona una presentación PPTX.')
  }
  if (file.size === 0) {
    throw new Error('El archivo PPTX está vacío.')
  }

  const mount = document.createElement('div')
  mount.style.cssText = 'position:fixed;left:-10000px;top:0;pointer-events:none;'
  document.body.appendChild(mount)
  let viewer: PptxViewer | undefined
  const renderedImages: Blob[] = []
  const capturedFonts = captureFontFaces()
  const usedFontNames = new Set<string>()
  let fontAliases: FontFace[] = []

  try {
    viewer = await PptxViewer.open(await file.arrayBuffer(), mount, {
      renderMode: 'slide',
      externalMedia: 'block',
      fitMode: 'none',
      zipLimits: RECOMMENDED_ZIP_LIMITS,
    })

    clearTitleFills(viewer)

    if (viewer.slideCount === 0) {
      throw new Error('La presentación no contiene diapositivas.')
    }
    if (viewer.slideWidth <= 0 || viewer.slideHeight <= 0) {
      throw new Error('No se pudieron determinar las dimensiones de las diapositivas.')
    }

    const aspectRatio = viewer.slideWidth / viewer.slideHeight
    let outputWidth = IMPORTED_IMAGE_WIDTH
    let outputHeight = Math.round(outputWidth / aspectRatio)
    if (outputHeight > 4096) {
      outputHeight = 4096
      outputWidth = Math.max(1, Math.round(outputHeight * aspectRatio))
    }
    if (outputWidth > 4096) {
      outputWidth = 4096
      outputHeight = Math.max(1, Math.round(outputWidth / aspectRatio))
    }

    for (let index = 0; index < viewer.slideCount; index += 1) {
      const probeMount = document.createElement('div')
      mount.appendChild(probeMount)
      const probe = viewer.renderSlideToContainer(index, probeMount, 1)
      if (probe) {
        try {
          await probe.ready
          collectFontNames(probe.element, usedFontNames)
        } finally {
          probe.dispose()
        }
      }
      probeMount.remove()
    }
    fontAliases = await registerFontAliases(viewer, capturedFonts.fonts, usedFontNames)

    for (let index = 0; index < viewer.slideCount; index += 1) {
      const slideMount = document.createElement('div')
      slideMount.style.width = `${viewer.slideWidth}px`
      slideMount.style.height = `${viewer.slideHeight}px`
      mount.appendChild(slideMount)

      const handle = viewer.renderSlideToContainer(index, slideMount, 1)
      if (!handle) {
        slideMount.remove()
        throw new Error(`No se pudo renderizar la diapositiva ${index + 1}.`)
      }

      try {
        await handle.ready
        await document.fonts.ready
        await inlineBlobImages(handle.element)
        const image = await toBlob(handle.element, {
          width: viewer.slideWidth,
          height: viewer.slideHeight,
          canvasWidth: outputWidth,
          canvasHeight: outputHeight,
          pixelRatio: 1,
          skipFonts: true,
          fontEmbedCSS: buildFontEmbedCss(capturedFonts.fonts, handle.element.outerHTML),
        })
        if (!image) {
          throw new Error(`No se pudo guardar la diapositiva ${index + 1} como imagen.`)
        }
        renderedImages.push(image)
      } finally {
        handle.dispose()
        slideMount.remove()
      }
    }

    return {
      slideImageKeys: await storeImportedSlideImages(renderedImages),
      slideSize: { width: viewer.slideWidth, height: viewer.slideHeight },
    }
  } catch (error) {
    throw new Error(
      error instanceof Error
        ? `No se pudo importar el PPTX: ${error.message}`
        : 'No se pudo importar el PPTX.',
    )
  } finally {
    capturedFonts.restore()
    for (const alias of fontAliases) document.fonts.delete(alias)
    viewer?.destroy()
    mount.remove()
  }
}
