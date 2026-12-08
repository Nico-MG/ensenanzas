import type { BibleReference } from '@/features/library/types'

const BOOKS = [
  'Génesis', 'Éxodo', 'Levítico', 'Números', 'Deuteronomio', 'Josué', 'Jueces',
  'Rut', 'Samuel', 'Reyes', 'Crónicas', 'Esdras', 'Nehemías', 'Ester', 'Job',
  'Salmos', 'Proverbios', 'Eclesiastés', 'Cantares', 'Isaías', 'Jeremías',
  'Lamentaciones', 'Ezequiel', 'Daniel', 'Oseas', 'Joel', 'Amós', 'Abdías',
  'Jonás', 'Miqueas', 'Nahum', 'Habacuc', 'Sofonías', 'Hageo', 'Zacarías',
  'Malaquías', 'Mateo', 'Marcos', 'Lucas', 'Juan', 'Hechos', 'Romanos',
  'Corintios', 'Gálatas', 'Efesios', 'Filipenses', 'Colosenses',
  'Tesalonicenses', 'Timoteo', 'Tito', 'Filemón', 'Hebreos', 'Santiago',
  'Pedro', 'Juan', 'Judas', 'Apocalipsis',
]

const BOOK_PATTERN = BOOKS.map(escapeRegex).join('|')

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function findBibleReferenceAtEnd(text: string): { query: string; start: number } | null {
  const pattern = new RegExp(
    `(?:^|\\s)((?:${BOOK_PATTERN})\\s+\\d{1,3}\\s*[:.,]\\s*\\d{1,3}(?:\\s*-\\s*\\d{1,3})?)$`,
    'i',
  )
  const match = pattern.exec(text)
  if (!match || match.index === undefined) return null

  const query = match[1].trim()
  return {
    query,
    start: match.index + match[0].lastIndexOf(query),
  }
}

export function parseBibleReferenceQuery(
  query: string,
  teachingId: string,
): BibleReference | null {
  const pattern = new RegExp(
    `^(${BOOK_PATTERN})\\s+(\\d{1,3})\\s*[:.,]\\s*(\\d{1,3})(?:\\s*-\\s*(\\d{1,3}))?$`,
    'i',
  )
  const match = pattern.exec(query.trim())
  if (!match) return null

  const chapter = Number(match[2])
  const verseStart = Number(match[3])
  const verseEnd = match[4] ? Number(match[4]) : null
  if (chapter < 1 || verseStart < 1 || (verseEnd !== null && verseEnd < verseStart)) {
    return null
  }

  const book = BOOKS.find(
    (item) => item.toLocaleLowerCase('es') === match[1].toLocaleLowerCase('es'),
  )
  if (!book) return null

  return {
    id: crypto.randomUUID(),
    teachingId,
    book,
    chapter,
    verseStart,
    verseEnd,
    translation: 'RVR1960',
    text: '',
    sourceUrl: '',
  }
}

export function detectBibleReferences(html: string, teachingId: string): BibleReference[] {
  const element = document.createElement('div')
  element.innerHTML = html
    .replace(/<br\b[^>]*>/gi, ' ')
    .replace(/<\/(?:p|h[1-6]|blockquote|ul|ol|li|div|section|article|pre)>/gi, ' ')
  const text = element.textContent ?? ''
  const pattern = new RegExp(`\\b(${BOOK_PATTERN})\\s+(\\d{1,3})(?:[:.,]\\s*(\\d{1,3})(?:\\s*-\\s*(\\d{1,3}))?)?`, 'gi')
  const matches = new Map<string, BibleReference>()

  for (const match of text.matchAll(pattern)) {
    const book = match[1]
    const chapter = Number(match[2])
    const verseStart = match[3] ? Number(match[3]) : 1
    const verseEnd = match[4] ? Number(match[4]) : null
    const key = `${book.toLocaleLowerCase('es')}-${chapter}-${verseStart}-${verseEnd ?? ''}`

    matches.set(key, {
      id: crypto.randomUUID(),
      teachingId,
      book,
      chapter,
      verseStart,
      verseEnd,
      translation: 'RVR1960',
      text: '',
      sourceUrl: '',
    })
  }

  return Array.from(matches.values())
}
