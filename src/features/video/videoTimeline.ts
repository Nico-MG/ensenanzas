import type { ExportSlide } from '@/features/export/pptxGenerator'
import { DEFAULT_UNTIMED_SLIDE_SECONDS } from '@/features/slides/timing'

export interface VideoSegment {
  slide: ExportSlide
  slideNumber: number
  kind: 'default' | 'intro' | 'marked' | 'outro'
  startSeconds: number
  durationSeconds: number
  markerStartSeconds?: number
}

export interface VideoTimeline {
  segments: VideoSegment[]
  hasMarkers: boolean
  introDurationSeconds: number
  markedDurationSeconds: number
  outroDurationSeconds: number
  totalDurationSeconds: number
}

export function buildVideoTimeline(
  slides: ExportSlide[],
): VideoTimeline {
  if (slides.length === 0) {
    throw new Error('No hay diapositivas para exportar.')
  }

  const firstTimedIndex = slides.findIndex((slide) => typeof slide.startTimeSeconds === 'number')
  if (firstTimedIndex < 0) {
    const segments = slides.map((slide, index) => ({
      slide,
      slideNumber: index + 1,
      kind: 'default' as const,
      startSeconds: index * DEFAULT_UNTIMED_SLIDE_SECONDS,
      durationSeconds: DEFAULT_UNTIMED_SLIDE_SECONDS,
    }))
    const totalDurationSeconds = slides.length * DEFAULT_UNTIMED_SLIDE_SECONDS
    return {
      segments,
      hasMarkers: false,
      introDurationSeconds: 0,
      markedDurationSeconds: 0,
      outroDurationSeconds: 0,
      totalDurationSeconds,
    }
  }

  let lastTimedIndex = slides.length - 1
  while (lastTimedIndex > firstTimedIndex && typeof slides[lastTimedIndex].startTimeSeconds !== 'number') {
    lastTimedIndex -= 1
  }

  for (let index = firstTimedIndex; index <= lastTimedIndex; index += 1) {
    if (typeof slides[index].startTimeSeconds !== 'number') {
      throw new Error(
        `La diapositiva ${index + 1} está fuera del audio entre diapositivas sincronizadas. Asígnale un tiempo o muévela al inicio o al cierre.`,
      )
    }
  }

  const firstTime = slides[firstTimedIndex].startTimeSeconds
  if (typeof firstTime !== 'number' || firstTime !== 0) {
    throw new Error('La primera diapositiva sincronizada debe comenzar en 00:00.')
  }

  let previousTime = -1
  for (let index = firstTimedIndex; index <= lastTimedIndex; index += 1) {
    const time = slides[index].startTimeSeconds
    if (typeof time !== 'number' || !Number.isFinite(time) || time < 0) {
      throw new Error(`La marca de tiempo de la diapositiva ${index + 1} no es válida.`)
    }
    if (time <= previousTime) {
      throw new Error(
        `La diapositiva ${index + 1} debe tener una hora posterior a la diapositiva anterior. Ajusta el tiempo de las continuaciones en el editor.`,
      )
    }
    previousTime = time
  }

  const introDurationSeconds = firstTimedIndex * DEFAULT_UNTIMED_SLIDE_SECONDS
  const markedDurationSeconds = previousTime
  const outroSlideCount = slides.length - lastTimedIndex
  const outroDurationSeconds = outroSlideCount * DEFAULT_UNTIMED_SLIDE_SECONDS
  const segments: VideoSegment[] = []

  for (let index = 0; index < firstTimedIndex; index += 1) {
    segments.push({
      slide: slides[index],
      slideNumber: index + 1,
      kind: 'intro',
      startSeconds: index * DEFAULT_UNTIMED_SLIDE_SECONDS,
      durationSeconds: DEFAULT_UNTIMED_SLIDE_SECONDS,
    })
  }

  for (let index = firstTimedIndex; index < lastTimedIndex; index += 1) {
    const markerStartSeconds = slides[index].startTimeSeconds
    const nextMarkerSeconds = slides[index + 1].startTimeSeconds
    if (typeof markerStartSeconds !== 'number' || typeof nextMarkerSeconds !== 'number') {
      throw new Error(`No se pudo calcular la duración de la diapositiva ${index + 1}.`)
    }
    const startSeconds = introDurationSeconds + markerStartSeconds
    segments.push({
      slide: slides[index],
      slideNumber: index + 1,
      kind: 'marked',
      startSeconds,
      durationSeconds: nextMarkerSeconds - markerStartSeconds,
      markerStartSeconds,
    })
  }

  for (let index = lastTimedIndex; index < slides.length; index += 1) {
    segments.push({
      slide: slides[index],
      slideNumber: index + 1,
      kind: 'outro',
      startSeconds: introDurationSeconds + markedDurationSeconds +
        (index - lastTimedIndex) * DEFAULT_UNTIMED_SLIDE_SECONDS,
      durationSeconds: DEFAULT_UNTIMED_SLIDE_SECONDS,
      ...(index === lastTimedIndex ? { markerStartSeconds: markedDurationSeconds } : {}),
    })
  }

  return {
    segments,
    hasMarkers: true,
    introDurationSeconds,
    markedDurationSeconds,
    outroDurationSeconds,
    totalDurationSeconds:
      introDurationSeconds + markedDurationSeconds + outroDurationSeconds,
  }
}
