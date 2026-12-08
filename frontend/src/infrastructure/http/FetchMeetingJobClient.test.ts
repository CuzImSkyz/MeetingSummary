import { afterEach, describe, expect, it, vi } from "vitest"

import { FetchMeetingJobClient } from "./FetchMeetingJobClient"

const jobId = '123e4567-e89b-42d3-a456-426614174000'

describe('FetchMeetingJobClient', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('fragt den Job ab und übersetzt die Antwort', async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            new Response(JSON.stringify({
                job_id: jobId,
                status: 'queued',
                stage: null,
                error_message: null,
                result_available: false,
            })),
        )
        vi.stubGlobal('fetch', fetchMock)

        const client = new FetchMeetingJobClient('/api/')

        await expect(client.get(jobId)).resolves.toEqual({
            jobId,
            status: 'queued',
            stage: null,
            errorMessage: null,
            resultAvailable: false,
        })
        expect(fetchMock).toHaveBeenCalledWith(`/api/jobs/${jobId}`)
    })

    it('übersetzt einen Netzwerkfehler und erhält dessen Ursache', async () => {
        const cause = new TypeError('Failed to fetch')
        vi.stubGlobal(
            'fetch',
            vi.fn().mockRejectedValue(cause)
        )

        await expect(
            new FetchMeetingJobClient().get(jobId),
        ).rejects.toMatchObject({
            name: 'MeetingJobClientError',
            code: 'unreachable',
            cause,
        })
    })

    it('meldet den HTTP-Status bei einer abgelehnten Anfrage', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(
                new Response(null, { status: 404 }),
            ),
        )

        await expect(
            new FetchMeetingJobClient().get(jobId),
        ).rejects.toMatchObject({
            code: 'request-failed',
            message: 'Die Statusabfrage scheiterte mit HTTP 404.',
        })
    })

    it('weist ungültiges JSON zurück', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(new Response('kein Json')),
        )

        await expect(
            new FetchMeetingJobClient().get(jobId),
        ).rejects.toMatchObject({
            code: 'invalid-response',
        })
    })

    it('erhält den Fehlercode bei einer ungültigen Antwortstruktur', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(
                new Response(JSON.stringify({ status: 'unknown' })),
            ),
        )

        await expect(
            new FetchMeetingJobClient().get(jobId),
        ).rejects.toMatchObject({
            code: 'invalid-response',
        })
    })


    it('prüft den Aufruf von backend jobs', async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            new Response(JSON.stringify({
                job_id: jobId,
                status: 'queued',
                stage: null,
                error_message: null,
                result_available: false,
            })),
        )
        vi.stubGlobal('fetch', fetchMock)

        const client = new FetchMeetingJobClient('/backend')

        await expect(client.get(jobId)).resolves.toEqual({
            jobId,
            status: 'queued',
            stage: null,
            errorMessage: null,
            resultAvailable: false,
        })
        expect(fetchMock).toHaveBeenCalledWith(`/backend/jobs/${jobId}`)
    })

    it('bildet die PDF-Adresse mit der konfigurierten Basis und kodierter Job-ID', () => {
        const client = new FetchMeetingJobClient('/backend/')

        const resultUrl = client.getResultUrl('job/mit leerzeichen')

        expect(resultUrl).toBe('/backend/jobs/job%2Fmit%20leerzeichen/result')
    })

    it('ergänzt den Inline-Parameter für die PDF-Vorschau', () => {
        const client = new FetchMeetingJobClient('/backend/')

        expect(client.getResultUrl('job/mit leerzeichen', 'preview')).toBe(
            '/backend/jobs/job%2Fmit%20leerzeichen/result?inline=true',
        )
    })

    it('sendet die Audiodatei als Multipart-Upload', async () => {
        const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
            new Response(JSON.stringify({
                job_id: jobId,
                status: 'queued',
                stage: null,
                error_message: null,
                result_available: false,
            }), {status: 202 }),
        )
        vi.stubGlobal('fetch', fetchMock)

        const blob = new Blob(['audio'], { type: 'audio/webm' })
        const client = new FetchMeetingJobClient()

        const job = await client.submit({
            blob,
            filename: 'meeting.webm',
        })

        expect(job).toEqual({
            jobId,
            status: 'queued',
            stage: null,
            errorMessage: null,
            resultAvailable: false,
        })
        expect(fetchMock).toHaveBeenCalledTimes(1)

        const [url, options] = fetchMock.mock.calls[0]
        expect(url).toBe('/api/jobs')
        expect(options?.method).toBe('POST')
        expect(options?.headers).toBeUndefined()

        const form = options?.body
        expect(form).toBeInstanceOf(FormData)

        if (!(form instanceof FormData)) {
            throw new Error('Multipart-Formular erwartet.')
        }

        const file = form.get('audio')
        expect(file).toBeInstanceOf(File)

        if (!(file instanceof File)) {
            throw new Error('Audiodatei erwartet.')
        }

        expect(file.name).toBe('meeting.webm')
        expect(file.type).toBe('audio/webm')
        expect(file.size).toBe(blob.size)
    })

    it.each([
        {
            scenario: 'HTTP-Fehler',
            status: 413,
            body: '',
            expectedCode: 'request-failed',
        },
        {
            scenario: 'ungültiges JSON',
            status: 202,
            body: 'kein Json',
            expectedCode: 'invalid-response',
        },
        {
            scenario: 'ungültige Antwortstruktur',
            status: 202,
            body: JSON.stringify({ status: 'unknown' }),
            expectedCode: 'invalid-response',
        },
    ])('übersetzt beim Upload: $scenario', async ({
        status,
        body,
        expectedCode,
    }) => {

        const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
            new Response(body, { status }),
        )
        vi.stubGlobal('fetch', fetchMock)

        const client = new FetchMeetingJobClient()

        await expect(client.submit({
            blob: new Blob(['audio'], { type: 'audio/webm'}),
            filename: 'meeting.webm',
        })).rejects.toMatchObject({
            name: 'MeetingJobClientError',
            code: expectedCode,
        })

        expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('übersetzt einen Netzwerkfehler beim Upload', async () => {
        const cause = new TypeError('Failed to fetch')
        const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(cause)
        vi.stubGlobal(
            'fetch',
            fetchMock
        )

        const client = new FetchMeetingJobClient()

        await expect(client.submit({
            blob: new Blob(['audio'], { type: 'audio/webm' }),
            filename: 'meeting.webm',
        })).rejects.toMatchObject({
            name: 'MeetingJobClientError',
            code: 'unreachable',
            cause,
        })
        
        expect(fetchMock).toHaveBeenCalledTimes(1)
    })
})
