// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { MeetingJob, MeetingJobClient } from './meetingJobClient'
import { useMeetingJobStatus } from './useMeetingJobStatus'

const queuedJob: MeetingJob = {
  jobId: '123e4567-e89b-42d3-a456-426614174000',
  status: 'queued',
  stage: null,
  errorMessage: null,
  resultAvailable: false,
}

const runningJob: MeetingJob = {
  ...queuedJob,
  status: 'running',
  stage: 'transcribing',
}

describe('useMeetingJobStatus', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('fragt die angenommene Job-ID ab und übernimmt den neuen Status', async () => {
    const get = vi.fn<MeetingJobClient['get']>().mockResolvedValue(runningJob)
    const client: MeetingJobClient = {
      submit: vi.fn<MeetingJobClient['submit']>(),
      get,
      getResultUrl: vi.fn<MeetingJobClient['getResultUrl']>(),
    }

    const { result } = renderHook(() => useMeetingJobStatus(client, queuedJob))

    expect(get).toHaveBeenCalledExactlyOnceWith(queuedJob.jobId)
    await waitFor(() => {
      expect(result.current.job?.status).toBe('running')
    })
    expect(result.current.job).toEqual(runningJob)
    expect(result.current.error).toBeNull()
  })

  it('fragt nach running erneut ab und stoppt nach completed', async () => {
    vi.useFakeTimers()

    const completedJob: MeetingJob = {
      ...queuedJob,
      status: 'completed',
      stage: 'completed',
      resultAvailable: true,
    }
    const get = vi.fn<MeetingJobClient['get']>()
      .mockResolvedValueOnce(runningJob)
      .mockResolvedValueOnce(completedJob)
    const client: MeetingJobClient = {
      submit: vi.fn<MeetingJobClient['submit']>(),
      get,
      getResultUrl: vi.fn<MeetingJobClient['getResultUrl']>(),
    }

    const { result } = renderHook(() => useMeetingJobStatus(client, queuedJob))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.job).toEqual(runningJob)
    expect(get).toHaveBeenCalledExactlyOnceWith(queuedJob.jobId)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(999)
    })
    expect(get).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(get).toHaveBeenNthCalledWith(2, queuedJob.jobId)
    expect(result.current.job).toEqual(completedJob)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })
    expect(get).toHaveBeenCalledTimes(2)
  })
})
