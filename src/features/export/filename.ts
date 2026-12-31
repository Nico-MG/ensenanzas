export function filenameFor(title: string, extension: 'docx' | 'mp3' | 'mp4' | 'pptx', suffix = ''): string {
  const safeName = title
    .normalize('NFC')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\p{Cc}/gu, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
  return `${safeName || 'Ensenanza'}${suffix}.${extension}`
}
