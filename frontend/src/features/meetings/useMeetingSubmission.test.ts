// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type {
    MeetingAudio,
    MeetingJob,
    MeetingJobClient,
} from './meetingJobClient'
import { useMeetingSubmission } from './useMeetingSubmission'

const audio: MeetingAudio = {
    blob: new Blob(['audio'], { type: 'audio/webm' }),
    filename: 'meeting.webm',
}

const queuedJob: MeetingJob = {
    jobId: '123e4567-e89b-42d3-a456-426614174000',
    status: 'queued',
    stage: null,
    errorMessage: null,
    resultAvailable: false,
}

describe('useMeetingSubmission', () => {
    it('speichert den angenommenen Auftrag und gibt ihn zurück', async () => {
        const submit = vi.fn<MeetingJobClient['submit']>()
            .mockResolvedValue(queuedJob)
        const client: MeetingJobClient = {
            submit,
            get: vi.fn<MeetingJobClient['get']>(),
            getResultUrl: vi.fn<MeetingJobClient['getResultUrl']>(),
        }

        const { result } = renderHook(() => useMeetingSubmission(client),)

        expect(result.current.state).toEqual({ status: 'idle' })

        await act(async () => {
            await expect(
                result.current.submit(audio)
            ).resolves.toBe(queuedJob)
        })

        expect(result.current.state).toEqual({
            status: 'submitted',
            job: queuedJob,
        })
        expect(submit).toHaveBeenCalledExactlyOnceWith(audio)
    })

    it('stellt den Fehler bereit und erlaubt einen weiteren Aufruf', async () => {
        const error = new Error('Dienst nicht erreichbar.')
        const submit = vi.fn<MeetingJobClient['submit']>()
            .mockRejectedValueOnce(error)
            .mockResolvedValueOnce(queuedJob)
        const client: MeetingJobClient = {
            submit,
            get: vi.fn<MeetingJobClient['get']>(),
            getResultUrl: vi.fn<MeetingJobClient['getResultUrl']>(),
        }

        const { result } = renderHook(() => useMeetingSubmission(client))

        await act(async () => {
            await expect(
                result.current.submit(audio),
            ).resolves.toBeNull()
        })

        expect(result.current.state).toEqual({
            status: 'failed',
            error,
        })

        await act(async () => {
            await expect(
                result.current.submit(audio),
            ).resolves.toBe(queuedJob)
        })

        expect(result.current.state).toEqual({
            status: 'submitted',
            job: queuedJob,
        })
        expect(submit).toHaveBeenCalledTimes(2)
    })

    it('blockiert einen zweiten Upload während eines laufenden Uploads', async () => {
        let finishUpload!: (job: MeetingJob) => void

        const pendingUpload = new Promise<MeetingJob>((resolve) => {
            finishUpload = resolve
        })

        const submit = vi.fn<MeetingJobClient['submit']>()
            .mockReturnValue(pendingUpload)
        const client: MeetingJobClient = {
            submit,
            get: vi.fn<MeetingJobClient['get']>(),
            getResultUrl: vi.fn<MeetingJobClient['getResultUrl']>(),
        }

        const { result } = renderHook(() =>
            useMeetingSubmission(client),
        )

        let firstUpload!: Promise<MeetingJob | null>
        let secondUpload!: Promise<MeetingJob | null>

        act(() => {
            firstUpload = result.current.submit(audio)
            secondUpload = result.current.submit(audio)
        })

        expect(result.current.state).toEqual({
            status: 'submitting',
        })
        await expect(secondUpload).resolves.toBeNull()
        expect(submit).toHaveBeenCalledExactlyOnceWith(audio)

        await act(async () => {
            finishUpload(queuedJob)
            await expect(firstUpload).resolves.toBe(queuedJob)
        })

        expect(result.current.state).toEqual({
            status: 'submitted',
            job: queuedJob,
        })
    })
})
