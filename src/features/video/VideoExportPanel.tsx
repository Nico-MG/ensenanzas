import { useEffect, useMemo, useState } from 'react'
import type { ExportSlide } from '@/features/export/pptxGenerator'
import { filenameFor } from '@/features/export/filename'
import type { Teaching } from '@/features/library/types'
import { formatTimecode } from '@/features/slides/timing'
import { buildVideoTimeline } from './videoTimeline'
import type { VideoExportProgress } from './videoGenerator'

interface VideoExportPanelProps {
  teaching: Teaching
  slides: ExportSlide[]
  audioFile: File | null
  onAudioFileChange: (file: File | null) => void
  busy: boolean
  onBusyChange: (busy: boolean) => void
}

export function VideoExportPanel({
  teaching,
  slides,
  audioFile,
  onAudioFileChange,
  busy,
  onBusyChange,
}: VideoExportPanelProps) {
  const [audioDuration, setAudioDuration] = useState<number | null>(null)
  const [includeAudio, setIncludeAudio] = useState(Boolean(audioFile))
  const [audioError, setAudioError] = useState('')
  const [exportError, setExportError] = useState('')
  const [success, setSuccess] = useState('')
  const [progress, setProgress] = useState<VideoExportProgress | null>(null)

  useEffect(() => {
    if (!audioFile) return

    const audioUrl = URL.createObjectURL(audioFile)
    const audio = new Audio()
    audio.preload = 'metadata'
    audio.src = audioUrl

    function handleLoadedMetadata() {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
        setAudioError('No se pudo determinar la duración del audio.')
        return
      }
      setAudioDuration(audio.duration)
      setAudioError('')
    }

    function handleAudioError() {
      setAudioDuration(null)
      setAudioError('El navegador no pudo leer los metadatos de este audio.')
    }

    audio.addEventListener('loadedmetadata', handleLoadedMetadata)
    audio.addEventListener('error', handleAudioError)
    audio.load()

    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata)
      audio.removeEventListener('error', handleAudioError)
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(audioUrl)
    }
  }, [audioFile])

  const timelineResult = useMemo(() => {
    try {
      return { timeline: buildVideoTimeline(slides), error: '' }
    } catch (error) {
      return {
        timeline: null,
        error: error instanceof Error ? error.message : 'No se pudo validar la línea de tiempo.',
      }
    }
  }, [slides])

  const audioTooShort = Boolean(
    includeAudio &&
      audioDuration !== null &&
      timelineResult?.timeline?.hasMarkers &&
      audioDuration + 0.05 < timelineResult.timeline.markedDurationSeconds,
  )
  const audioLengthError = audioTooShort && timelineResult?.timeline && audioDuration !== null
    ? `El audio dura ${formatTimecode(Math.round(audioDuration))}, pero la última marca indica ${formatTimecode(timelineResult.timeline.markedDurationSeconds)}. Selecciona un audio más largo o desactiva la pista de audio.`
    : ''

  function selectAudio(file: File | undefined) {
    setExportError('')
    setSuccess('')
    setProgress(null)
    setAudioDuration(null)
    setAudioError('')
    if (!file) {
      onAudioFileChange(null)
      setIncludeAudio(false)
      return
    }

    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!['mp3', 'wav', 'm4a', 'mpeg', 'mpg', 'mp2'].includes(extension ?? '')) {
      onAudioFileChange(null)
      setIncludeAudio(false)
      setAudioError('Selecciona un archivo MP3, WAV, M4A o MPEG.')
      return
    }
    onAudioFileChange(file)
    setIncludeAudio(true)
  }

  async function exportVideo() {
    if (!timelineResult?.timeline || busy) return
    if (includeAudio && (!audioFile || audioDuration === null || audioError || audioLengthError)) return
    const shouldIncludeAudio = includeAudio && audioFile !== null
    setExportError('')
    setSuccess('')
    setProgress({ progress: 0, message: 'Preparando el video…' })
    onBusyChange(true)

    try {
      const { exportTeachingAsVideo } = await import('./videoGenerator')
      const video = await exportTeachingAsVideo(
        teaching,
        timelineResult.timeline,
        audioFile,
        shouldIncludeAudio,
        setProgress,
      )
      const url = URL.createObjectURL(video)
      const link = document.createElement('a')
      link.href = url
      link.download = filenameFor(teaching.title, 'mp4')
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setSuccess(
        `Video MP4 descargado${shouldIncludeAudio ? '' : ' sin audio'} (${formatTimecode(Math.round(timelineResult.timeline.totalDurationSeconds))}).`,
      )
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'No se pudo generar el video MP4.')
    } finally {
      onBusyChange(false)
    }
  }

  const canExport = Boolean(
    timelineResult?.timeline &&
      !busy &&
      (!includeAudio || (audioFile && audioDuration !== null && !audioError && !audioLengthError)),
  )

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
      <div>
        <p className="text-sm font-semibold text-blue-700">Video sincronizado</p>
        <h2 className="mt-1 text-xl font-bold text-slate-950">Crear video MP4</h2>
        <p className="mt-2 text-sm text-slate-500">Sincroniza con las marcas del editor. Las diapositivas sin marca duran 5 segundos.</p>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-700">Audio opcional (MP3, WAV, M4A o MPEG)</span>
            <input
              type="file"
              accept=".mp3,.wav,.m4a,.mpeg,.mpg,.mp2,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a"
              disabled={busy}
              onChange={(event) => {
                selectAudio(event.currentTarget.files?.[0])
                event.currentTarget.value = ''
              }}
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:font-semibold file:text-blue-700 hover:file:bg-blue-100 disabled:opacity-60"
            />
          </label>

          <label className="mt-4 flex items-start gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={includeAudio}
              onChange={(event) => setIncludeAudio(event.currentTarget.checked)}
              disabled={busy || !audioFile}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>
              <span className="block font-medium">Incluir audio en el MP4</span>
            </span>
          </label>

          {audioFile && audioDuration !== null && (
            <p className="mt-3 text-sm text-slate-600">
              {audioFile.name} · audio {formatTimecode(Math.round(audioDuration))}
            </p>
          )}

          {audioError && (!audioFile || includeAudio) && (
            <p role="alert" className="mt-3 text-sm text-red-700">{audioError}</p>
          )}
          {audioLengthError && (
            <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{audioLengthError}</p>
          )}

          {timelineResult?.timeline && (
            <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
              <p className="font-semibold text-slate-800">
                {timelineResult.timeline.segments.length} diapositivas · video de{' '}
                {formatTimecode(Math.round(timelineResult.timeline.totalDurationSeconds))}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {timelineResult.timeline.hasMarkers
                  ? `Última marca de audio: ${formatTimecode(timelineResult.timeline.markedDurationSeconds)}`
                  : '5 segundos por diapositiva'}
              </p>
            </div>
          )}

          {timelineResult?.error && (
            <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              {timelineResult.error}
            </p>
          )}
          {exportError && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{exportError}</p>}
          {success && <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}
          {progress && busy && (
            <div className="mt-3" role="status" aria-live="polite">
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-blue-700 transition-[width]"
                  style={{ width: `${Math.round(progress.progress * 100)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-slate-500">{progress.message}</p>
            </div>
          )}
        </div>

        <div className="flex flex-col justify-end">
          <button
            type="button"
            onClick={() => void exportVideo()}
            disabled={!canExport}
            className="flex h-11 items-center justify-center rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Generando video…' : 'Generar y descargar MP4'}
          </button>
          <p className="mt-3 text-center text-xs text-slate-400">
            La primera exportación descarga el codificador local (~32 MB).
          </p>
        </div>
      </div>
    </section>
  )
}
