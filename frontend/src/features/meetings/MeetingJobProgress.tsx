import type { MeetingJob, MeetingProcessingStage } from './meetingJobClient'
import styles from './MeetingJobProgress.module.css'

type MeetingJobProgressProps = {
  job: MeetingJob
  statusError: Error | null
  onRetryStatus: () => void
  resultUrls: {
    download: string
    preview: string
  } | null
}

const statusMessages = {
  queued: 'Auftrag angenommen. Die Verarbeitung folgt.',
  running: 'Meeting wird verarbeitet …',
  completed: 'Die Verarbeitung ist abgeschlossen.',
}

const stageMessages: Record<MeetingProcessingStage, string> = {
  reading_metadata: 'Audio-Metadaten werden gelesen …',
  transcribing: 'Audio wird transkribiert …',
  summarizing: 'Meeting wird zusammengefasst …',
  exporting: 'PDF wird erstellt …',
  completed: statusMessages.running,
}

export function MeetingJobProgress({ job, statusError, onRetryStatus, resultUrls }: MeetingJobProgressProps) {
    if (statusError !== null) {
    return (
      <>
        <p role="alert">Statusabfrage fehlgeschlagen. {statusError.message}</p>
        <button type="button" onClick={onRetryStatus}>
          Status erneut abfragen
        </button>
      </>
    )
  }

  if (job.status === 'failed') {
    return <p role="alert">{job.errorMessage ?? 'Die Verarbeitung ist fehlgeschlagen.'}</p>
  }

  const message = job.status === 'running' && job.stage !== null
    ? stageMessages[job.stage]
    : statusMessages[job.status]

  return (
    <>
      <p role="status">{message}</p>
      {resultUrls !== null && (
        <div className={styles.result}>
          <a href={resultUrls.download}>PDF herunterladen</a>
          <iframe
            className={styles.preview}
            title="PDF-Vorschau"
            src={resultUrls.preview}
          />
        </div>
      )}
    </>
  )
}
