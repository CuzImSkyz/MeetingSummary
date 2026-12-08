import { useEffect, useState } from 'react'

import type { MeetingJob, MeetingJobClient } from './meetingJobClient'

const POLL_INTERVAL_MS = 1_000

type JobStatusResult = {
  job: MeetingJob | null
  error: Error | null
  retry: () => void
}

type JobStatusSnapshot = {
  sourceJob: MeetingJob
  job: MeetingJob
  error: Error | null
  attempt: number
}

/** Fragt den Status eines aktiven Auftrags bis zum Abschluss ab. */
export function useMeetingJobStatus(
  client: MeetingJobClient,
  initialJob: MeetingJob | null,
): JobStatusResult {
  const [snapshot, setSnapshot] = useState<JobStatusSnapshot | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (
      initialJob === null ||
      initialJob.status === 'completed' ||
      initialJob.status === 'failed'
    ) {
      return
    }

    let isCurrent = true
    let nextPoll: ReturnType<typeof setTimeout> | undefined

    const refreshStatus = async (): Promise<void> => {
      try {
        const job = await client.get(initialJob.jobId)

        if (!isCurrent) {
          return
        }

        setSnapshot({ sourceJob: initialJob, job, error: null, attempt })

        if (job.status === 'queued' || job.status === 'running' ) {
          nextPoll = setTimeout(() => {
            void refreshStatus()
          }, POLL_INTERVAL_MS)
        }
      } catch (cause) {
        if (!isCurrent) {
          return
        }

        const error = cause instanceof Error
          ? cause
          : new Error('Der Auftragsstatus konnte nicht geladen werden.', { cause })

        setSnapshot((previous) => ({
          sourceJob: initialJob,
          job: previous?.sourceJob === initialJob ? previous.job : initialJob,
          error,
          attempt,
        }))
      }
    }

    void refreshStatus()

    return () => {
      isCurrent = false
      clearTimeout(nextPoll)
    }
  }, [client, initialJob, attempt])

  const current = snapshot?.sourceJob === initialJob ? snapshot : null
  const error = current?.attempt === attempt ? current.error : null

  function retry() : void {
    if (error !== null) {
      setAttempt(attempt + 1)
    }
  }

  return { job: current?.job ?? initialJob, error, retry }
}
