import { PptxViewer, RECOMMENDED_ZIP_LIMITS } from '@aiden0z/pptx-renderer'
import { toBlob } from 'html-to-image'
import { storeImportedSlideImages } from './importedSlideImages'

export interface ImportedPptx {
  slideImageKeys: string[]
  slideSize: { width: number; height: number }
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

  try {
    viewer = await PptxViewer.open(await file.arrayBuffer(), mount, {
      renderMode: 'slide',
      externalMedia: 'block',
      fitMode: 'none',
      zipLimits: RECOMMENDED_ZIP_LIMITS,
    })

    if (viewer.slideCount === 0) {
      throw new Error('La presentación no contiene diapositivas.')
    }
    if (viewer.slideWidth <= 0 || viewer.slideHeight <= 0) {
      throw new Error('No se pudieron determinar las dimensiones de las diapositivas.')
    }

    const aspectRatio = viewer.slideWidth / viewer.slideHeight
    let outputWidth = 1280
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
    viewer?.destroy()
    mount.remove()
  }
}
