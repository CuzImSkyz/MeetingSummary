/** Liefert einen Upload-Dateinamen für einen bekannten Aufnahme-MIME-Typ. */
export function getRecordingFilename(mimeType: string): string | null {
  const mediaType = mimeType.split(';', 1)[0].trim().toLowerCase()

  switch (mediaType) {
    case 'audio/webm':
      return 'meeting.webm'
    case 'audio/ogg':
      return 'meeting.ogg'
    case 'audio/mp4':
      return 'meeting.m4a'

    default:
      return null
  }
}
