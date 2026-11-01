import { describe, expect, it } from "vitest"

import { MeetingJobClientError } from "../../features/meetings/meetingJobClient"
import { parseMeetingJobResponse } from "./meetingJobResponse"

const queuedResponse = {
    job_id: '123e4567-e89b-42d3-a456-426614174000',
    status: 'queued',
    stage: null,
    error_message: null,
    result_available: false,
}

describe('parseMeetingJobResponse', () => {
    it('übersetzt eine gültige API-Antwort', () => {
        expect(parseMeetingJobResponse(queuedResponse)).toEqual({
            jobId: queuedResponse.job_id,
            status: 'queued',
            stage: null,
            errorMessage: null,
            resultAvailable: false,
        })
    })

    it.each([
        null,
        undefined,
        'queued',
        {},
        { ...queuedResponse, job_id: '' },
        { ...queuedResponse, job_id: 123 },
        { ...queuedResponse, status: 'unknown' },
        { ...queuedResponse, stage: 'uploading' },
        { ...queuedResponse, error_message: 42 },
        { ...queuedResponse, result_available: 'false' },
    ])('weist ungültige Antworten zurück: %j', (value) => {
        expect(() => parseMeetingJobResponse(value)).toThrow(
            MeetingJobClientError,
        )

        expect(() => parseMeetingJobResponse(value)).toThrow(
            expect.objectContaining({
                code: 'invalid-response',
            }),
        )
    })

    it('weist eine Antwort mit fehlendem Pflichtfeld zurück', () => {
        const { job_id: _jobId, ...withoutJobId } = queuedResponse

        expect(() => parseMeetingJobResponse(withoutJobId)).toThrow(
            MeetingJobClientError,
        )
    })
})