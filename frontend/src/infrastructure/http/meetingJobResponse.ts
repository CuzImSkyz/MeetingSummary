import {
    MeetingJobClientError,
    type MeetingJob,
    type MeetingJobStatus,
    type MeetingProcessingStage,
} from '../../features/meetings/meetingJobClient'

function isJobStatus(value: unknown): value is MeetingJobStatus {
    return (
        value === 'queued' ||
        value === 'running' ||
        value === 'completed' ||
        value === 'failed'
    )
}

function isProcessingStage(
    value: unknown,
): value is MeetingProcessingStage {
    return (
        value === 'reading_metadata' ||
        value === 'transcribing' ||
        value === 'summarizing' ||
        value === 'exporting' ||
        value === 'completed'
    )
}

/** Prüft den HTTP-Vertrag und übersetzt API-Feldnamen in das Feature-Modell. */
export function parseMeetingJobResponse(value: unknown): MeetingJob {
    if (
        typeof value !== 'object' ||
        value === null ||
        !('job_id' in value) ||
        typeof value.job_id !== 'string' ||
        value.job_id.length === 0 ||
        !('status' in value) ||
        !isJobStatus(value.status) ||
        !('stage' in value) ||
        !(value.stage === null || isProcessingStage(value.stage)) ||
        !('error_message' in value) ||
        !(
            value.error_message === null ||
            typeof value.error_message === 'string'
        ) ||
        !('result_available' in value) ||
        typeof value.result_available !== 'boolean'
    ) {
        throw new MeetingJobClientError(
            'invalid-response',
            'Der MeetMe-Dienst lieferte einen ungültigen Jobzustand.',
        )
    }

    return {
        jobId: value.job_id,
        status: value.status,
        stage: value.stage,
        errorMessage: value.error_message,
        resultAvailable: value.result_available,
    }
}
