// @vitest-environment jsdom

import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { AudioRecorder } from '../features/recording/audioRecorder'
import type { HealthClient } from '../features/system/healthClient'
import type { MeetingJob, MeetingJobClient } from '../features/meetings/meetingJobClient'
import { App } from './App'

const audioInputLabel = 'Audiodatei auswählen oder hier ablegen'

describe('App recording flow', () => {
  const queuedJob: MeetingJob = {
    jobId: '123e4567-e89b-42d3-a456-426614174000',
    status: 'queued',
    stage: null,
    errorMessage: null,
    resultAvailable: false,
  }

  it('startet und beendet eine Aufnahme über die UI', async () => {
    const audioBlob = new Blob(['audio-data'], { type: 'audio/webm' })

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
      getResultUrl: vi.fn<MeetingJobClient['getResultUrl']>(),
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

    let finishUpload!: (job: MeetingJob) => void

    const pendingUpload = new Promise<MeetingJob>((resolve) => {
      finishUpload = resolve
    })

    const submit = vi.fn<MeetingJobClient['submit']>()
      .mockReturnValue(pendingUpload)

    const meetingJobClient: MeetingJobClient = {
      submit,
      get: vi.fn<MeetingJobClient['get']>().mockResolvedValue(queuedJob),
      getResultUrl: vi.fn<MeetingJobClient['getResultUrl']>(),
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
      screen.getByLabelText(audioInputLabel),
      file,
    )

    expect(
      screen.getByText('Audio wird übertragen …'),
    ).toBeInTheDocument()

    expect(
      screen.getByLabelText(audioInputLabel),
    ).toBeDisabled()
    expect(meetingJobClient.get).not.toHaveBeenCalled()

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
    expect(meetingJobClient.get).toHaveBeenCalledExactlyOnceWith(queuedJob.jobId)
    expect(screen.getByLabelText(audioInputLabel)).toBeEnabled()
    expect(screen.queryByText('Audio wird übertragen …')).not.toBeInTheDocument()
  })

  it.each([true, false])('zeigt PDF-Download und Vorschau bei verfügbarem Ergebnis: %s', async (resultAvailable) => {
    const file = new File(['audio-data'], 'meeting.webm', { type: 'audio/webm' })
    const completedJob: MeetingJob = {
      ...queuedJob,
      status: 'completed',
      stage: 'completed',
      resultAvailable,
    }
    const getResultUrl = vi.fn((_jobId: string, mode: 'download' | 'preview' = 'download') =>
      mode === 'preview' ? '/fake-api/preview.pdf' : '/fake-api/result.pdf',
    )
    const meetingJobClient: MeetingJobClient = {
      submit: vi.fn<MeetingJobClient['submit']>().mockResolvedValue(queuedJob),
      get: vi.fn<MeetingJobClient['get']>().mockResolvedValue(completedJob),
      getResultUrl,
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

    await user.upload(screen.getByLabelText(audioInputLabel), file)
    await screen.findByText('Die Verarbeitung ist abgeschlossen.')

    if (resultAvailable) {
      const link = screen.getByRole('link', { name: 'PDF herunterladen' })
      expect(getResultUrl).toHaveBeenCalledWith(completedJob.jobId)
      expect(link).toHaveAttribute('href', '/fake-api/result.pdf')
      const preview = screen.getByTitle('PDF-Vorschau')
      expect(preview).toHaveAttribute('src', '/fake-api/preview.pdf')
    } else {
      expect(screen.queryByRole('link', { name: 'PDF herunterladen' })).toBeNull()
      expect(screen.queryByTitle('PDF-Vorschau')).toBeNull()
      expect(getResultUrl).not.toHaveBeenCalled()
    }
  })

  it('fragt nach einem Statusfehler denselben Auftrag erneut ab', async () => {
    const file = new File(['audio-data'], 'meeting.webm', { type: 'audio/webm' })
    const completedJob: MeetingJob = {
      ...queuedJob,
      status: 'completed',
      stage: 'completed',
      resultAvailable: true,
    }
    const submit = vi.fn<MeetingJobClient['submit']>().mockResolvedValue(queuedJob)
    const get = vi.fn<MeetingJobClient['get']>()
      .mockRejectedValueOnce(new Error('Dienst vorübergehend nicht erreichbar.'))
      .mockResolvedValueOnce(completedJob)
    const user = userEvent.setup()

    render(
      <App
        audioRecorder={{ start: vi.fn(), stop: vi.fn() }}
        healthClient={{ check: vi.fn().mockResolvedValue(undefined) }}
        meetingJobClient={{
          submit,
          get,
          getResultUrl: vi.fn().mockReturnValue('/fake-api/result.pdf'),
        }}
      />,
    )

    await user.upload(screen.getByLabelText(audioInputLabel), file)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Statusabfrage fehlgeschlagen.',
    )
    expect(screen.queryByRole('link', { name: 'PDF herunterladen' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Status erneut abfragen' }))

    expect(await screen.findByRole('link', { name: 'PDF herunterladen' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(submit).toHaveBeenCalledOnce()
    expect(get).toHaveBeenCalledTimes(2)
    expect(get).toHaveBeenNthCalledWith(2, completedJob.jobId)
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
      getResultUrl: vi.fn<MeetingJobClient['getResultUrl']>(),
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
      screen.getByLabelText(audioInputLabel),
      file,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      error.message,
    )
    expect(
      screen.getByLabelText(audioInputLabel),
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

  it('lädt eine Aufnahme erst nach Klick auf Zusammenfassen hoch', async () => {
    const audioBlob = new Blob(['audio-data'], { type: 'audio/webm' })

    const recorder: AudioRecorder = {
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(audioBlob),
    }

    const healthClient: HealthClient = {
      check: vi.fn().mockResolvedValue(undefined),
    }

    const user = userEvent.setup()

    const submit = vi.fn<MeetingJobClient['submit']>()
      .mockResolvedValue(queuedJob)

    const meetingJobClient: MeetingJobClient = {
      submit,
      get: vi.fn<MeetingJobClient['get']>().mockResolvedValue({
        ...queuedJob,
        status: 'running',
        stage: 'transcribing',
      }),
      getResultUrl: vi.fn<MeetingJobClient['getResultUrl']>(),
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

    const submitButton = screen.getByRole('button', {
      name: /aufnahme zusammenfassen/i,
    })
    expect(submit).not.toHaveBeenCalled()

    await user.click(submitButton)

    expect(submit).toHaveBeenCalledExactlyOnceWith({
      blob: audioBlob,
      filename: 'meeting.webm',
    })
    expect(submit.mock.calls[0][0].blob).toBe(audioBlob)

    expect(meetingJobClient.get).toHaveBeenCalledExactlyOnceWith(queuedJob.jobId)
    expect(
      await screen.findByText('Audio wird transkribiert …'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'PDF herunterladen' })).toBeNull()
    expect(
      screen.queryByText('Die Aufnahme ist bereit für die Verarbeitung.'),
    ).not.toBeInTheDocument()
  })

  it('behält die Aufnahme nach einem Uploadfehler für einen erneuten Versuch', async () => {
    const audioBlob = new Blob(['audio-data'], { type: 'audio/webm' })
    const uploadError = new Error('Der MeetMe-Dienst ist nicht erreichbar.')

    const recorder: AudioRecorder = {
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(audioBlob),
    }

    const healthClient: HealthClient = {
      check: vi.fn().mockResolvedValue(undefined),
    }

    const user = userEvent.setup()

    const submit = vi.fn<MeetingJobClient['submit']>()
      .mockRejectedValueOnce(uploadError)
      .mockResolvedValueOnce(queuedJob)

    const meetingJobClient: MeetingJobClient = {
      submit,
      get: vi.fn<MeetingJobClient['get']>().mockResolvedValue(queuedJob),
      getResultUrl: vi.fn<MeetingJobClient['getResultUrl']>(),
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

    const submitButton = screen.getByRole('button', {
      name: /aufnahme zusammenfassen/i,
    })
    expect(submit).not.toHaveBeenCalled()

    await user.click(submitButton)

    expect(submit).toHaveBeenCalledOnce()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      uploadError.message,
    )

    const retryButton = screen.getByRole('button', {
      name: /aufnahme zusammenfassen/i,
    })
    expect(retryButton).toBeEnabled()

    await user.click(retryButton)

    expect(submit).toHaveBeenCalledTimes(2)
    expect(submit.mock.calls[0][0].blob).toBe(audioBlob)
    expect(submit.mock.calls[1][0].blob).toBe(audioBlob)

    expect(
      await screen.findByText('Auftrag angenommen. Die Verarbeitung folgt.'),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Die Aufnahme ist bereit für die Verarbeitung.'),
    ).not.toBeInTheDocument()
  })
})
