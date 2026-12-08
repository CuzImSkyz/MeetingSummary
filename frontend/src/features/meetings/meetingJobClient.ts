export type MeetingJobStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'

export type MeetingProcessingStage =
  | 'reading_metadata'
  | 'transcribing'
  | 'summarizing'
  | 'exporting'
  | 'completed'

export type MeetingJobClientErrorCode =
  | 'unreachable'
  | 'request-failed'
  | 'invalid-response'

export interface MeetingJob {
  readonly jobId: string
  readonly status: MeetingJobStatus
  readonly stage: MeetingProcessingStage | null
  readonly errorMessage: string | null
  readonly resultAvailable: boolean
}

export interface MeetingAudio {
  readonly blob: Blob
  readonly filename: string
}

export type MeetingResultMode = 'download' | 'preview'

export interface MeetingJobClient {
  submit(audio: MeetingAudio): Promise<MeetingJob>
  get(jobId: string): Promise<MeetingJob>
  getResultUrl(jobId: string, mode?: MeetingResultMode): string
}

export class MeetingJobClientError extends Error {
  readonly code: MeetingJobClientErrorCode

  constructor(
    code: MeetingJobClientErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'MeetingJobClientError'
    this.code = code
  }
}

