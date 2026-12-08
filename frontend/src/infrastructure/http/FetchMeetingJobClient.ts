import {
    MeetingJobClientError,
    type MeetingJob,
    type MeetingAudio,
    type MeetingJobClient,
    type MeetingResultMode,
} from '../../features/meetings/meetingJobClient'
import { parseMeetingJobResponse } from './meetingJobResponse'

export class FetchMeetingJobClient implements MeetingJobClient {
    private readonly baseUrl: string

    constructor(baseUrl = '/api') {
        this.baseUrl = baseUrl.replace(/\/$/, '')
    }

    async submit(audio: MeetingAudio): Promise<MeetingJob> {
        const form = new FormData()
        form.append('audio', audio.blob, audio.filename)

        let response: Response

        try {
            response = await fetch(`${this.baseUrl}/jobs`, {
                method: 'POST',
                body: form,
            })
        } catch (cause) {
            throw new MeetingJobClientError(
                'unreachable',
                'Der MeetMe-Dienst ist nicht erreichbar.',
                { cause },
            )
        }

        return this.readJobResponse(response, 'Der Audio-Upload')
    }

    async get(jobId: string): Promise<MeetingJob> {
        let response: Response

        try {
            response = await fetch(this.jobUrl(jobId))
        } catch (cause) {
            throw new MeetingJobClientError(
                'unreachable',
                'Der MeetMe-Dienst ist nicht erreichbar.',
                { cause },
            )
        }

        return this.readJobResponse(response, 'Die Statusabfrage')
    }

    getResultUrl(jobId: string, mode: MeetingResultMode = 'download'): string {
        const url = `${this.jobUrl(jobId)}/result`

        return mode === 'preview' ? `${url}?inline=true` : url
    }

    private jobUrl(jobId: string): string {
        return `${this.baseUrl}/jobs/${encodeURIComponent(jobId)}`
    }

    private async readJobResponse(
        response: Response,
        operation: string,
    ): Promise<MeetingJob> {
        if (!response.ok) {
            throw new MeetingJobClientError(
                'request-failed',
                `${operation} scheiterte mit HTTP ${response.status}.`,
            )
        }

        let body: unknown

        try {
            body = await response.json()
        } catch (cause) {
            throw new MeetingJobClientError(
                'invalid-response',
                'Der MeetMe-Dienst lieferte kein gültiges JSON.',
                { cause },
            )
        }

        return parseMeetingJobResponse(body)
    }
}
