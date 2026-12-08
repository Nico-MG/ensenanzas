import type { BibleReference } from '@/features/library/types'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function formatBibleReferenceHtml(reference: BibleReference): string {
  const label = `${reference.book} ${reference.chapter}:${reference.verseStart}${reference.verseEnd ? `-${reference.verseEnd}` : ''} — ${reference.translation}`
  const text = escapeHtml(reference.text).replace(/\r?\n/g, '<br>')

  return `<blockquote><p><strong>${escapeHtml(label)}</strong><br>${text}</p></blockquote>`
}
