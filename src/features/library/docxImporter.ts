export interface ImportedTimedTeaching {
  content: string
  presentationHeader: string
  slideStartTimes: Record<string, number | null>
}

interface SourceSlide {
  number: number
  startTimeSeconds: number | null
  blocks: string[]
}

const allowedTags = new Set([
  'p',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'br',
  'ul',
  'ol',
  'li',
  'blockquote',
  'img',
])

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function sanitizeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeHtml(node.nodeValue ?? '')
  }
  if (!(node instanceof HTMLElement)) return ''

  const tag = node.tagName.toLowerCase()
  if (tag === 'img') {
    const source = node.getAttribute('src') ?? ''
    const alt = node.getAttribute('alt') ?? ''
    if (!/^data:image\/(?:png|jpeg|gif);base64,/i.test(source)) return ''
    return `<img src="${source}" alt="${escapeHtml(alt)}">`
  }

  const children = Array.from(node.childNodes).map(sanitizeNode).join('')
  const outputTag = tag === 'h1' || tag === 'h2' ? 'p' : tag
  return allowedTags.has(outputTag) ? `<${outputTag}>${children}</${outputTag}>` : children
}

function textFromHtml(html: string): string {
  const document = new DOMParser().parseFromString(html, 'text/html')
  return (document.body.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('es')
}

function parseStartTime(minutes: string | undefined, seconds: string | undefined): number | null {
  if (minutes === undefined || seconds === undefined) return null
  const secondValue = Number(seconds)
  if (secondValue > 59) {
    throw new Error(`La marca de tiempo ${minutes}:${seconds} no es válida.`)
  }
  return Number(minutes) * 60 + secondValue
}

function paragraphText(element: Element): string {
  return (element.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function removeRepeatedHeader(slides: SourceSlide[]): string {
  const instruction = '(ponerlo siempre como cabecera en la pagina)'
  let header = ''

  for (const slide of slides) {
    for (let index = 0; index < slide.blocks.length; index += 1) {
      if (normalizeText(textFromHtml(slide.blocks[index])) !== instruction) continue

      const previousIndex = index - 1
      const previousBlock = slide.blocks[previousIndex]
      const candidate = previousBlock ? textFromHtml(previousBlock) : ''
      if (!candidate) {
        throw new Error('El documento indica una cabecera, pero no se encontró el texto que debe repetirse.')
      }
      if (header && normalizeText(candidate) !== normalizeText(header)) {
        throw new Error('El documento contiene más de una cabecera indicada como fija; unifica la cabecera antes de importarlo.')
      }

      header = candidate
      slide.blocks.splice(index - 1, 2)
      index -= 2
    }
  }

  if (header) {
    for (const slide of slides) {
      slide.blocks = slide.blocks.filter(
        (block) => normalizeText(textFromHtml(block)) !== normalizeText(header),
      )
    }
  }

  return header
}

export async function importTimedTeachingDocx(file: File): Promise<ImportedTimedTeaching> {
  if (!file.name.toLocaleLowerCase('es').endsWith('.docx')) {
    throw new Error('Selecciona un documento de Word con extensión .docx.')
  }

  const { default: mammoth } = await import('mammoth')
  const { value, messages } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
  const conversionError = messages.find((message) => message.type === 'error')
  if (conversionError) {
    throw new Error(`No se pudo leer el documento de Word: ${conversionError.message}`)
  }

  const body = new DOMParser().parseFromString(value, 'text/html').body
  const slides: SourceSlide[] = []
  let currentSlide: SourceSlide | null = null

  function finishSlide() {
    if (!currentSlide) return
    slides.push(currentSlide)
    currentSlide = null
  }

  for (const element of Array.from(body.children)) {
    const text = paragraphText(element)
    const marker = text.match(/^\s*slide\s+(\d+)\b\s*(?:(\d{1,3}):(\d{2}))?/i)

    if (marker) {
      finishSlide()
      const number = Number(marker[1])
      const expectedNumber = slides.length + 1
      if (number !== expectedNumber) {
        throw new Error(`Se esperaba "Slide ${expectedNumber}", pero se encontró "Slide ${number}".`)
      }
      currentSlide = {
        number,
        startTimeSeconds: parseStartTime(marker[2], marker[3]),
        blocks: [],
      }
      continue
    }

    if (/^[-–—]{5,}$/.test(text)) {
      finishSlide()
      continue
    }

    if (currentSlide && text) {
      const sanitized = sanitizeNode(element)
      if (sanitized) currentSlide.blocks.push(sanitized)
    }
  }
  finishSlide()

  if (slides.length === 0) {
    throw new Error('No se encontraron rótulos "Slide 1", "Slide 2", etc. en el documento.')
  }

  const presentationHeader = removeRepeatedHeader(slides)
  const slideStartTimes: Record<string, number | null> = {}
  const content = slides.map((slide) => {
    slideStartTimes[`slide-${slide.number}`] = slide.startTimeSeconds
    return slide.blocks.join('')
  }).join('<hr>')

  return {
    content,
    presentationHeader,
    slideStartTimes,
  }
}
