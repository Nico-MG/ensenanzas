import type { ExportSlide } from '@/features/export/pptxGenerator'
import { parseTimecode } from '@/features/slides/timing'

export interface AudioRange {
  startSeconds: number
  endSeconds: number
}

export interface MiddleCutInput {
  id: string
  from: string
  to: string
}

export interface AudioCutInput {
  trimStart: string
  trimEnd: string
  middle: MiddleCutInput[]
}

export interface AudioCutResult {
  cuts: AudioRange[]
  keptRanges: AudioRange[]
  keptDurationSeconds: number
  removedSeconds: number
  error: string
}

// Accepts plain seconds ("15") or a mm:ss timecode ("05:30").
export function parseCutTime(value: string): number | undefined {
  const text = value.trim()
  if (/^\d{1,5}$/.test(text)) return Number(text)
  return parseTimecode(text)
}

function normalizeCuts(cuts: AudioRange[], duration: number): AudioRange[] {
  const sorted = cuts
    .map((cut) => ({
      startSeconds: Math.max(0, Math.min(cut.startSeconds, duration)),
      endSeconds: Math.max(0, Math.min(cut.endSeconds, duration)),
    }))
    .filter((cut) => cut.endSeconds > cut.startSeconds)
    .sort((a, b) => a.startSeconds - b.startSeconds)

  const merged: AudioRange[] = []
  for (const cut of sorted) {
    const last = merged[merged.length - 1]
    if (last && cut.startSeconds <= last.endSeconds) {
      last.endSeconds = Math.max(last.endSeconds, cut.endSeconds)
    } else {
      merged.push({ ...cut })
    }
  }
  return merged
}

export function resolveAudioCuts(input: AudioCutInput, audioDurationSeconds: number): AudioCutResult {
  const duration = Math.floor(audioDurationSeconds)
  const raw: AudioRange[] = []
  const empty = (error: string): AudioCutResult => ({
    cuts: [],
    keptRanges: [{ startSeconds: 0, endSeconds: audioDurationSeconds }],
    keptDurationSeconds: audioDurationSeconds,
    removedSeconds: 0,
    error,
  })

  if (input.trimStart.trim()) {
    const seconds = parseCutTime(input.trimStart)
    if (seconds === undefined) return empty('El tiempo a quitar al inicio no es válido (usa segundos o mm:ss).')
    raw.push({ startSeconds: 0, endSeconds: seconds })
  }
  if (input.trimEnd.trim()) {
    const seconds = parseCutTime(input.trimEnd)
    if (seconds === undefined) return empty('El tiempo a quitar al final no es válido (usa segundos o mm:ss).')
    raw.push({ startSeconds: audioDurationSeconds - seconds, endSeconds: audioDurationSeconds })
  }
  for (const [index, row] of input.middle.entries()) {
    if (!row.from.trim() && !row.to.trim()) continue
    const from = parseCutTime(row.from)
    const to = parseCutTime(row.to)
    if (from === undefined || to === undefined) {
      return empty(`El recorte ${index + 1} necesita tiempos válidos (mm:ss).`)
    }
    if (to <= from) return empty(`En el recorte ${index + 1}, «hasta» debe ser posterior a «desde».`)
    if (from >= duration) return empty(`El recorte ${index + 1} empieza después del final del audio.`)
    raw.push({ startSeconds: from, endSeconds: to })
  }

  const cuts = normalizeCuts(raw, audioDurationSeconds)
  const removedSeconds = cuts.reduce((sum, cut) => sum + cut.endSeconds - cut.startSeconds, 0)
  const keptRanges: AudioRange[] = []
  let cursor = 0
  for (const cut of cuts) {
    if (cut.startSeconds > cursor) keptRanges.push({ startSeconds: cursor, endSeconds: cut.startSeconds })
    cursor = cut.endSeconds
  }
  if (cursor < audioDurationSeconds) keptRanges.push({ startSeconds: cursor, endSeconds: audioDurationSeconds })

  if (cuts.length > 0 && keptRanges.length === 0) {
    return empty('Los recortes eliminan todo el audio.')
  }
  return {
    cuts,
    keptRanges,
    keptDurationSeconds: audioDurationSeconds - removedSeconds,
    removedSeconds,
    error: '',
  }
}

// Position of an original audio time once the cut ranges are removed.
export function mapTimeAfterCuts(seconds: number, cuts: AudioRange[]): number {
  let removed = 0
  for (const cut of cuts) {
    if (cut.startSeconds >= seconds) break
    removed += Math.min(cut.endSeconds, seconds) - cut.startSeconds
  }
  return seconds - removed
}

// Recalculates the slide marks for the edited audio. Marks that fall inside a
// removed range land on the cut point; marks that would collide are pushed one
// second apart so the timeline stays strictly increasing.
export function applyCutsToSlides(
  slides: ExportSlide[],
  cuts: AudioRange[],
): { slides: ExportSlide[]; adjustedCount: number } {
  if (cuts.length === 0) return { slides, adjustedCount: 0 }

  let previous = -1
  let adjustedCount = 0
  const mapped = slides.map((slide) => {
    if (typeof slide.startTimeSeconds !== 'number') return slide
    let time = Math.round(mapTimeAfterCuts(slide.startTimeSeconds, cuts))
    if (time <= previous) {
      time = previous + 1
      adjustedCount += 1
    }
    previous = time
    return time === slide.startTimeSeconds ? slide : { ...slide, startTimeSeconds: time }
  })
  return { slides: mapped, adjustedCount }
}
