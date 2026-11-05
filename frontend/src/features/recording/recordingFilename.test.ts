import { describe, expect, it } from 'vitest'
import { getRecordingFilename } from './recordingFilename'


describe('test filename creation from recording', () => {
    it.each([
        ['audio/webm', 'meeting.webm'],
        ['audio/ogg', 'meeting.ogg'],
        ['audio/mp4', 'meeting.m4a'],
        ['not_exist', null],
      ])('testet fileendungen', (mediaType, expected) => {
        expect(getRecordingFilename(mediaType)).toBe(expected)
      })
})