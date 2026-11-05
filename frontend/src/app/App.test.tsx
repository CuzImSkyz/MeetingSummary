// @vitest-environment jsdom

import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { AudioRecorder } from '../features/recording/audioRecorder'
import type { HealthClient } from '../features/system/healthClient'
import type { MeetingJob, MeetingJobClient } from '../features/meetings/meetingJobClient'
import { App } from './App'

describe('App recording flow', () => {
  it('startet und beendet eine Aufnahme über die UI', async () => {
    const audioBlob = new Blob(['audio-data'])

    const recorder: AudioRecorder = {
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(audioBlob),
    }

    const healthClient: HealthClient = {
      check: vi.fn().mockResolvedValue(undefined),
    }

    const user = userEvent.setup()

    const meetingJobClient: MeetingJobClient = {
      submit: vi.fn<MeetingJobClient['submit']>(),
      get: vi.fn<MeetingJobClient['get']>(),
    }

    render(
      <App
        audioRecorder={recorder}
        healthClient={healthClient}
        meetingJobClient={meetingJobClient}
      />,
    )

    await user.click(
      screen.getByRole('button', {
        name: /starte meeting/i,
      }),
    )

    expect(recorder.start).toHaveBeenCalledOnce()

    expect(
      await screen.findByRole('heading', {
        name: 'Meeting wird aufgenommen',
      }),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', {
        name: /aufnahme beenden/i,
      }),
    )

    expect(recorder.stop).toHaveBeenCalledOnce()
    expect(
      screen.getByText(
        'Die Aufnahme ist bereit für die Verarbeitung.',
      ),
    ).toBeInTheDocument()
  })

  it('übergibt eine ausgewählte Audiodatei an den Job-Client', async () => {
    const file = new File(['audio-data'], 'meeting.webm', {
      type: 'audio/webm',
    })

    const queuedJob: MeetingJob = {
      jobId: '123e4567-e89b-42d3-a456-426614174000',
      status: 'queued',
      stage: null,
      errorMessage: null,
      resultAvailable: false,
    }

    let finishUpload!: (job: MeetingJob) => void

    const pendingUpload = new Promise<MeetingJob>((resolve) => {
      finishUpload = resolve
    })

    const submit = vi.fn<MeetingJobClient['submit']>()
      .mockReturnValue(pendingUpload)

    const meetingJobClient: MeetingJobClient = {
      submit,
      get: vi.fn<MeetingJobClient['get']>(),
    }

    const recorder: AudioRecorder = {
      start: vi.fn< AudioRecorder['start']>(),
      stop: vi.fn<AudioRecorder['stop']>(),
    }

    const healthClient: HealthClient = {
      check: vi.fn().mockResolvedValue(undefined),
    }

    const user = userEvent.setup()

    render(
      <App
        audioRecorder={recorder}
        healthClient={healthClient}
        meetingJobClient={meetingJobClient}
      />,
    )

    await user.upload(
      screen.getByLabelText('Audiodatei auswählen'),
      file,
    )

    expect(
      screen.getByText('Audio wird übertragen …'),
    ).toBeInTheDocument()

    expect(
      screen.getByLabelText('Audiodatei auswählen'),
    ).toBeDisabled()

    await act(async () => {
      finishUpload(queuedJob)
      await pendingUpload
    })

    expect(
      await screen.findByText(
        'Auftrag angenommen. Die Verarbeitung folgt.',
      ),
    ).toBeInTheDocument()

    expect(submit).toHaveBeenCalledExactlyOnceWith({
      blob: file,
      filename: 'meeting.webm',
    })
    expect(submit.mock.calls[0][0].blob).toBe(file)
    expect(recorder.start).not.toHaveBeenCalled()
    expect(meetingJobClient.get).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Audiodatei auswählen'),).toBeEnabled()
    expect(screen.queryByText('Audio wird übertragen …')).not.toBeInTheDocument()
  })

  it('zeigt einen Uploadfehler und gibt die Dateiauswahl frei', async () => {
    const file = new File(['audio-data'], 'meeting.webm', {
      type: 'audio/webm',
    })
    const error = new Error('Der MeetMe-Dienst ist nicht erreichbar.')

    const submit = vi.fn<MeetingJobClient['submit']>()
      .mockRejectedValue(error)

    const meetingJobClient: MeetingJobClient = {
      submit,
      get: vi.fn<MeetingJobClient['get']>(),
    }

    const recorder: AudioRecorder = {
      start: vi.fn<AudioRecorder['start']>(),
      stop: vi.fn<AudioRecorder['stop']>(),
    }

    const healthClient: HealthClient = {
      check: vi.fn().mockResolvedValue(undefined),
    }

    const user = userEvent.setup()

    render(
      <App
        audioRecorder={recorder}
        healthClient={healthClient}
        meetingJobClient={meetingJobClient}
      />,
    )

    await user.upload(
      screen.getByLabelText('Audiodatei auswählen'),
      file,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      error.message,
    )
    expect(
      screen.getByLabelText('Audiodatei auswählen'),
    ).toBeEnabled()
    expect(
      screen.queryByText('Audio wird übertragen …'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('Auftrag angenommen. Die Verarbeitung folgt.'),
    ).not.toBeInTheDocument()

    expect(submit).toHaveBeenCalledExactlyOnceWith({
      blob: file,
      filename: file.name,
    })
  })
})
