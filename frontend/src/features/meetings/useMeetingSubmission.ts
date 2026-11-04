import { useCallback, useRef, useState } from "react"

import type {
    MeetingAudio,
    MeetingJob,
    MeetingJobClient,
} from './meetingJobClient'


export type MeetingSubmissionState = 
    | { status: 'idle' }
    | { status: 'submitting' }
    | { status: 'submitted'; job: MeetingJob }
    | { status: 'failed', error: Error }

export function useMeetingSubmission(client: MeetingJobClient) {
    const [state, setState] = useState<MeetingSubmissionState>({
        status: 'idle',
    })
    const inFlight = useRef(false)

    const submit = useCallback(async (
        audio: MeetingAudio,
    ): Promise<MeetingJob | null> => {
        if (inFlight.current) {
            return null
        }

        inFlight.current = true
        setState({ status: 'submitting' })

        try {
            const job = await client.submit(audio)

            setState({ status: 'submitted', job: job })
            return job
        } catch(cause) {
            const error = cause instanceof Error ? cause : new Error('Der Upload ist unerwartet fehlgeschlagen.', {
                cause,
            })

            setState({ status: 'failed', error: error})
            return null
        } finally {
            inFlight.current = false
        }
    }, [client])

    return { state, submit }
}