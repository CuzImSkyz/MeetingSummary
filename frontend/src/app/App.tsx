import { useState } from 'react'
import { HomePage } from '../features/home/HomePage'
import { RecordingPage } from '../features/recording/RecordingPage'
import type { AudioRecorder } from '../features/recording/audioRecorder'
import { useAudioRecording } from '../features/recording/useAudioRecording'
import { SystemStatus } from '../features/system/SystemStatus'
import type { HealthClient } from '../features/system/healthClient'
import { AppShell } from './AppShell'
import type { MeetingJobClient } from '../features/meetings/meetingJobClient'
import { useMeetingSubmission } from '../features/meetings/useMeetingSubmission'

type AppScreen = 'home' | 'recording'

type AppProps = {
  audioRecorder: AudioRecorder
  healthClient: HealthClient
  meetingJobClient: MeetingJobClient
}

export function App({
  audioRecorder,
  healthClient,
  meetingJobClient,
}: AppProps) {
  const [screen, setScreen] = useState<AppScreen>('home')
  const [pendingRecording, setPendingRecording] =
    useState<Blob | null>(null)

  const {
    status,
    error,
    start,
    stop,
  } = useAudioRecording(audioRecorder)

  const {
    state: submissionState,
    submit,
  } = useMeetingSubmission(meetingJobClient)

  async function handleAudioSelected(file: File): Promise<void> {
    await submit({
      blob: file,
      filename: file.name,
    })
  }

  async function handleStartMeeting(): Promise<void> {
    const didStart = await start()

    if (didStart) {
      setPendingRecording(null)
      setScreen('recording')
    }
  }

  async function handleStopMeeting(): Promise<void> {
    const blob = await stop()

    if (blob === null) {
      return
    }

    setPendingRecording(blob)
    setScreen('home')
  }

  return (
    <AppShell
      sidebarStatus={<SystemStatus healthClient={healthClient} />}
    >
      {submissionState.status === 'submitting' && (
        <p role="status">Audio wird übertragen …</p>
      )}

      {submissionState.status === 'submitted' && (
        <p role="status">
          Auftrag angenommen. Die Verarbeitung folgt.
        </p>
      )}

      {submissionState.status === 'failed' && (
        <p role="alert">{submissionState.error.message}</p>
      )}
      {screen === 'home' ? (
        <HomePage
          onStartMeeting={handleStartMeeting}
          isStarting={status === 'starting'}
          errorMessage={error?.message ?? null}
          hasPendingRecording={pendingRecording !== null}
          onAudioSelected={handleAudioSelected}
          isSubmitting={submissionState.status === 'submitting'}
        />
      ) : (
        <RecordingPage
          onStop={handleStopMeeting}
          isStopping={status === 'stopping'}
          errorMessage={error?.message ?? null}
        />
      )}
    </AppShell>
  )
}
