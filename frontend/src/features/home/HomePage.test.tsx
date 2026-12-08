// @vitest-environment jsdom

import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { HomePage } from './HomePage'

function renderHomePage(isSubmitting = false) {
  const onAudioSelected = vi.fn<(file: File) => Promise<void>>()
    .mockResolvedValue(undefined)

  render(
    <HomePage
      onStartMeeting={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
      isStarting={false}
      errorMessage={null}
      hasPendingRecording={false}
      onAudioSelected={onAudioSelected}
      isSubmitting={isSubmitting}
      onSubmitRecording={vi.fn<() => Promise<void>>().mockResolvedValue(undefined)}
      canSubmitRecording={false}
    />,
  )

  return {
    onAudioSelected,
    dropTarget: screen.getByText('Aufgenommenes Meeting zusammenfassen'),
  }
}

describe('HomePage audio drop', () => {
  it('akzeptiert einen Datei-Drag und reicht die abgelegte Datei weiter', () => {
    const file = new File(['audio'], 'meeting.webm', { type: 'audio/webm' })
    const { onAudioSelected, dropTarget } = renderHomePage()
    const dragOver = createEvent.dragOver(dropTarget, {
      dataTransfer: { types: ['Files'], dropEffect: 'none' },
    })

    fireEvent(dropTarget, dragOver)
    expect(dragOver.defaultPrevented).toBe(true)
    fireEvent.drop(dropTarget, { dataTransfer: { files: [file] } })

    expect(onAudioSelected).toHaveBeenCalledOnce()
    expect(onAudioSelected.mock.calls[0]?.[0]).toBe(file)
  })

  it('zeigt einen Hinweis, wenn mehrere Dateien abgelegt werden', () => {
    const { onAudioSelected, dropTarget } = renderHomePage()
    const files = [
      new File(['first'], 'first.webm', { type: 'audio/webm' }),
      new File(['second'], 'second.webm', { type: 'audio/webm' }),
    ]

    fireEvent.drop(dropTarget, { dataTransfer: { files } })

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Bitte lege jeweils nur eine Audiodatei ab.',
    )
    expect(onAudioSelected).not.toHaveBeenCalled()
  })

  it('sperrt die Dateiauswahl und den Drop während eines Uploads', () => {
    const { onAudioSelected, dropTarget } = renderHomePage(true)
    const file = new File(['audio'], 'meeting.webm', { type: 'audio/webm' })

    fireEvent.drop(dropTarget, { dataTransfer: { files: [file] } })

    expect(screen.getByLabelText('Audiodatei auswählen oder hier ablegen')).toBeDisabled()
    expect(onAudioSelected).not.toHaveBeenCalled()
  })
})
