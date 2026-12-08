export const DEFAULT_UNTIMED_SLIDE_SECONDS = 5

export function formatTimecode(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`
}

export function parseTimecode(value: string): number | undefined {
  const match = value.trim().match(/^(\d{1,3}):([0-5]\d)$/)
  if (!match) return undefined
  return Number(match[1]) * 60 + Number(match[2])
}
