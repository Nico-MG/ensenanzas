import { FFmpeg } from '@ffmpeg/ffmpeg'
import coreURL from '@ffmpeg/core?url'
import wasmURL from '@ffmpeg/core/wasm?url'
import { toBlob } from 'html-to-image'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { getTheme } from '@/features/designer/themes'
import type { Teaching } from '@/features/library/types'
import { getImportedSlideImage } from '@/features/library/importedSlideImages'
import { VideoSlide } from './VideoSlide'
import type { VideoTimeline } from './videoTimeline'

const VIDEO_WIDTH = 1280
const VIDEO_HEIGHT = 720
const VIDEO_FRAME_RATE = 1

export interface VideoExportProgress {
  progress: number
  message: string
}

let ffmpegLoading: Promise<FFmpeg> | null = null

async function getFFmpeg(): Promise<FFmpeg> {
  if (!ffmpegLoading) {
    const instance = new FFmpeg()
    ffmpegLoading = instance
      .load({ coreURL, wasmURL })
      .then(() => instance)
      .catch((error: unknown) => {
        ffmpegLoading = null
        throw error
      })
  }
  return ffmpegLoading
}

function audioExtension(file: File): string {
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (typeof extension !== 'string' || !['mp3', 'wav', 'm4a', 'mpeg', 'mpg', 'mp2'].includes(extension)) {
    throw new Error('El audio debe estar en formato MP3, WAV, M4A o MPEG.')
  }
  return extension
}

function secondsForFFmpeg(seconds: number): string {
  return seconds.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')
}

export async function exportTeachingAsVideo(
  teaching: Teaching,
  timeline: VideoTimeline,
  audioFile: File | null,
  includeAudio: boolean,
  onProgress: (progress: VideoExportProgress) => void,
): Promise<Blob> {
  if (includeAudio && !audioFile) {
    throw new Error('Selecciona un audio para incluirlo en el video.')
  }
  const extension = includeAudio && audioFile ? audioExtension(audioFile) : null
  onProgress({ progress: 0.02, message: 'Preparando el codificador local…' })
  const encoder = await getFFmpeg()
  const workDirectory = `/video-${crypto.randomUUID()}`
  let directoryCreated = false
  const progressListener = ({ progress }: { progress: number }) => {
    const normalized = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0
    onProgress({
      progress: 0.35 + normalized * 0.64,
      message: `Codificando el video: ${Math.round(normalized * 100)}%`,
    })
  }
  let lastEncoderMessage = ''
  const logListener = ({ message }: { message: string }) => {
    if (message.trim()) lastEncoderMessage = message.trim()
  }

  try {
    await encoder.createDir(workDirectory)
    directoryCreated = true
    const audioPath = extension ? `${workDirectory}/audio.${extension}` : null
    if (audioFile && audioPath) {
      await encoder.writeFile(audioPath, new Uint8Array(await audioFile.arrayBuffer()))
    }

    const mount = document.createElement('div')
    mount.style.position = 'fixed'
    mount.style.left = '-10000px'
    mount.style.top = '0'
    mount.style.width = `${VIDEO_WIDTH}px`
    mount.style.height = `${VIDEO_HEIGHT}px`
    mount.style.pointerEvents = 'none'
    document.body.appendChild(mount)
    const renderRoot = createRoot(mount)

    try {
      await document.fonts.ready
      const theme = getTheme(teaching.themeId ?? 'azul')
      for (const [index, segment] of timeline.segments.entries()) {
        onProgress({
          progress: 0.05 + (index / timeline.segments.length) * 0.28,
          message: `Renderizando diapositiva ${index + 1} de ${timeline.segments.length}…`,
        })
        const importedImageUrl = segment.slide.imageAssetKey
          ? URL.createObjectURL(await getImportedSlideImage(segment.slide.imageAssetKey))
          : undefined
        try {
          flushSync(() => {
            renderRoot.render(
              <VideoSlide
                slide={segment.slide}
                teaching={teaching}
                theme={theme}
                importedSlideImageSource={importedImageUrl}
              />,
            )
          })
          const slideElement = mount.firstElementChild
          if (!(slideElement instanceof HTMLElement)) {
            throw new Error(`No se pudo preparar la diapositiva ${index + 1}.`)
          }
          const image = await toBlob(slideElement, {
            width: VIDEO_WIDTH,
            height: VIDEO_HEIGHT,
            canvasWidth: VIDEO_WIDTH,
            canvasHeight: VIDEO_HEIGHT,
            pixelRatio: 1,
            skipFonts: true,
          })
          if (!image) {
            throw new Error(`No se pudo renderizar la diapositiva ${index + 1} como imagen.`)
          }
          await encoder.writeFile(
            `${workDirectory}/slide-${String(index).padStart(3, '0')}.png`,
            new Uint8Array(await image.arrayBuffer()),
          )
        } finally {
          if (importedImageUrl) URL.revokeObjectURL(importedImageUrl)
        }
      }
    } finally {
      renderRoot.unmount()
      mount.remove()
    }

    const manifest = ['ffconcat version 1.0']
    for (const [index, segment] of timeline.segments.entries()) {
      manifest.push(
        `file 'slide-${String(index).padStart(3, '0')}.png'`,
        `duration ${secondsForFFmpeg(segment.durationSeconds)}`,
      )
    }
    const lastImage = `slide-${String(timeline.segments.length - 1).padStart(3, '0')}.png`
    manifest.push(`file '${lastImage}'`)
    await encoder.writeFile(
      `${workDirectory}/slides.ffconcat`,
      new TextEncoder().encode(`${manifest.join('\n')}\n`),
    )

    const audioContentDurationSeconds = timeline.hasMarkers
      ? timeline.markedDurationSeconds
      : timeline.totalDurationSeconds
    if (includeAudio && audioContentDurationSeconds <= 0) {
      throw new Error('La marca final está en 00:00; no hay un tramo de audio que se pueda incluir.')
    }
    const audioDelayMilliseconds = Math.round(timeline.introDurationSeconds * 1000)
    const audioFilters = includeAudio
      ? [
          `atrim=duration=${secondsForFFmpeg(audioContentDurationSeconds)}`,
          'asetpts=PTS-STARTPTS',
          ...(audioDelayMilliseconds > 0
            ? [`adelay=delays=${audioDelayMilliseconds}:all=1`]
            : []),
          `apad=pad_dur=${secondsForFFmpeg(timeline.totalDurationSeconds)}`,
          `atrim=duration=${secondsForFFmpeg(timeline.totalDurationSeconds)}`,
          'asetpts=PTS-STARTPTS',
        ].join(',')
      : null
    const outputPath = `${workDirectory}/output.mp4`
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      `${workDirectory}/slides.ffconcat`,
      ...(audioPath && audioFilters
        ? ['-i', audioPath, '-filter_complex', `[1:a]${audioFilters}[audio]`]
        : []),
      '-map',
      '0:v:0',
      ...(audioPath ? ['-map', '[audio]'] : ['-an']),
      '-vf',
      `fps=${VIDEO_FRAME_RATE},scale=${VIDEO_WIDTH}:${VIDEO_HEIGHT}:force_original_aspect_ratio=decrease,pad=${VIDEO_WIDTH}:${VIDEO_HEIGHT}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p`,
      '-fps_mode',
      'cfr',
      '-r',
      String(VIDEO_FRAME_RATE),
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '25',
      '-threads',
      '1',
      ...(audioPath ? ['-c:a', 'aac', '-b:a', '128k'] : []),
      '-t',
      secondsForFFmpeg(timeline.totalDurationSeconds),
      '-movflags',
      '+faststart',
      outputPath,
    ]

    encoder.on('progress', progressListener)
    encoder.on('log', logListener)
    onProgress({ progress: 0.35, message: 'Iniciando la codificación MP4…' })
    try {
      const exitCode = await encoder.exec(args)
      if (exitCode !== 0) {
        throw new Error(
          `El codificador terminó con el código ${exitCode}.${lastEncoderMessage ? ` ${lastEncoderMessage}` : ''}`,
        )
      }
    } finally {
      encoder.off('progress', progressListener)
      encoder.off('log', logListener)
    }

    const output = await encoder.readFile(outputPath)
    if (typeof output === 'string') {
      throw new Error('El codificador no devolvió un archivo MP4 válido.')
    }
    onProgress({ progress: 1, message: 'Video listo para descargar.' })
    const outputBuffer = new ArrayBuffer(output.byteLength)
    new Uint8Array(outputBuffer).set(output)
    return new Blob([outputBuffer], { type: 'video/mp4' })
  } finally {
    if (directoryCreated) {
      const entries = await encoder.listDir(workDirectory)
      for (const entry of entries) {
        if (!entry.isDir) await encoder.deleteFile(`${workDirectory}/${entry.name}`)
      }
      await encoder.deleteDir(workDirectory)
    }
  }
}
