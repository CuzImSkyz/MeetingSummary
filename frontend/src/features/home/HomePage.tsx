import { Mic, Upload } from 'lucide-react'
import styles from './HomePage.module.css'
import { useState, type DragEvent } from 'react'

type HomePageProps = {
  onStartMeeting: () => Promise<void>
  isStarting: boolean
  errorMessage: string | null
  hasPendingRecording: boolean
  onAudioSelected: (file: File) => Promise<void>
  isSubmitting: boolean
  onSubmitRecording: () => Promise<void>
  canSubmitRecording: boolean
}

export function HomePage({
  onStartMeeting,
  isStarting,
  errorMessage,
  hasPendingRecording,
  onAudioSelected,
  isSubmitting,
  onSubmitRecording,
  canSubmitRecording,
}: HomePageProps) {
  const [uploadError, setUploadError] = useState<string | null>(null)

  function selectAudio(file: File): void {
    setUploadError(null)
    void onAudioSelected(file)
  }

  function handleAudioDragOver(event: DragEvent<HTMLLabelElement>): void {
    if (!event.dataTransfer.types.includes('Files')) {
      return
    }

    event.preventDefault()
    event.dataTransfer.dropEffect = isSubmitting ? 'none' : 'copy'
  }

  function handleAudioDrop(event: DragEvent<HTMLLabelElement>): void {
    event.preventDefault()

    if (isSubmitting) {
      return
    }

    const { files } = event.dataTransfer

    if (files.length > 1) {
      setUploadError('Bitte lege jeweils nur eine Audiodatei ab.')
      return
    }

    const file = files[0]

    if (file !== undefined) {
      selectAudio(file)
    }
  }

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <p className={styles.kicker}>Meeting Assistant</p>
        <h1 className={styles.title}>Bereit für ein unvergessliches Meeting?</h1>
        <p className={styles.description}>
          Meetings lokal aufnehmen, transkribieren und strukturiert zusammenfassen.
        </p>
      </header>

      {errorMessage !== null && (
        <p className={styles.error} role="alert">
          {errorMessage}
        </p>
      )}

      {hasPendingRecording && (
        <div>
          <p className={styles.pendingRecording} role="status">
            {canSubmitRecording
              ? 'Die Aufnahme ist bereit für die Verarbeitung.'
              : 'Dieses Aufnahmeformat wird nicht unterstützt.'}
          </p>
          {canSubmitRecording && (
            <button
              type="button"
              onClick={onSubmitRecording}
              disabled={isSubmitting}
            >
              Aufnahme zusammenfassen
            </button>
          )}
        </div>
      )}

      <div className={styles.actions}>
        <button
          className={styles.primaryAction}
          type="button"
          onClick={onStartMeeting}
          disabled={isStarting}
          aria-busy={isStarting}
        >
          <Mic aria-hidden="true" size={28} />
          <span>
            <strong>
              {isStarting ? 'Mikrofon wird vorbereitet …' : 'Starte Meeting'}
            </strong>
            <small>Aufnahme direkt beginnen</small>
          </span>
        </button>

        <label
          className={styles.uploadAction}
          onDragOver={handleAudioDragOver}
          onDrop={handleAudioDrop}
        >
          <input
            className={styles.fileInput}
            type="file"
            accept="audio/*"
            aria-label="Audiodatei auswählen oder hier ablegen"
            disabled={isSubmitting}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]

              event.currentTarget.value = ''

              if (file !== undefined) {
                selectAudio(file)
              }
            }}
          />

          <Upload aria-hidden="true" size={24} />

          <span>
            <strong>Aufgenommenes Meeting zusammenfassen</strong>
            <small>Audiodatei auswählen oder später hier ablegen</small>
          </span>
        </label>
        {uploadError !== null && (
          <p className={styles.uploadError} role="alert">
            {uploadError}
          </p>
        )}
      </div>
    </section>
  )
}
