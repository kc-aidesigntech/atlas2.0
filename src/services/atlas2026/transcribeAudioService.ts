/**
 * The authorized Atlas relay receives one base64 audio segment per request.
 */
import { callProcessor } from './processorRelay'

export interface TranscribeAudioResult {
  text: string
  model: string
}

/**
 * Convert a recorded audio blob to base64 without exceeding the call-stack
 * limits of String.fromCharCode on large buffers.
 */
async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

/**
 * Transcribe one recorded chunk. Throws on network/contract failure so the
 * caller can mark the chunk as failed and keep the rest of the transcript.
 */
export async function transcribeAudioChunk(blob: Blob, language?: string, expectedUserId?: string): Promise<TranscribeAudioResult> {
  const data = await callProcessor('transcribe', async () => ({
    audioBase64: await blobToBase64(blob),
    mimeType: blob.type || 'audio/webm',
    ...(language ? { language } : {})
  }), expectedUserId)
  if (typeof data?.text !== 'string') throw new Error('Transcription unavailable.')
  return {
    text: data.text.trim(),
    model: typeof data?.model === 'string' ? data.model : ''
  }
}
