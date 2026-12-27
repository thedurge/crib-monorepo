// Listens to a recording to find where someone is talking.
// Used for transcripts that came without word times: older voice notes and calls.
import { useEffect, useState } from 'react'
import type { VoiceNote } from '../types'
import type { Span } from './wordTiming'

const RATE = 8000
const FRAME_SEC = 0.02
// Shorter gaps than this are part of ordinary talking, and shorter sounds are clicks.
const MIN_GAP_SEC = 0.22
const MIN_SOUND_SEC = 0.08

// Loudness of every 20 ms of a file. Decoding takes a moment, so each file is done once.
const loudness = new Map<string, Promise<Float32Array>>()

function loudnessOf(audioUrl: string): Promise<Float32Array> {
    let known = loudness.get(audioUrl)
    if (!known) {
        known = measure(audioUrl)
        loudness.set(audioUrl, known)
        known.catch(() => loudness.delete(audioUrl))
    }
    return known
}

async function measure(audioUrl: string): Promise<Float32Array> {
    const file = await (await fetch(audioUrl)).arrayBuffer()
    const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(file)
    const samples = audio.getChannelData(0)
    const size = RATE * FRAME_SEC
    return Float32Array.from({ length: Math.floor(samples.length / size) }, (_, frame) => {
        let sum = 0
        for (let i = frame * size; i < (frame + 1) * size; i++) sum += samples[i] ** 2
        return Math.sqrt(sum / size)
    })
}

export function findSpeech(levels: Float32Array): Span[] {
    if (levels.length === 0) return []
    const sorted = Float32Array.from(levels).sort()
    const at = (share: number) => sorted[Math.floor(share * (sorted.length - 1))]
    // Well above the background hiss, but low enough to catch quiet endings.
    const loud = at(0.95)
    const threshold = Math.max(loud * 0.1, Math.min(at(0.1) * 2.5, loud * 0.4))
    if (loud < 0.001) return []

    const spans: Span[] = []
    levels.forEach((level, frame) => {
        if (level < threshold) return
        const start = frame * FRAME_SEC
        const last = spans.at(-1)
        if (last && start - last[1] < MIN_GAP_SEC) last[1] = start + FRAME_SEC
        else spans.push([start, start + FRAME_SEC])
    })
    return spans.filter(([start, end]) => end - start >= MIN_SOUND_SEC)
}

// Where someone is talking in each segment that needs it, by segment id, in seconds from the segment's start.
export function useSpeech(segments: VoiceNote[]): Record<string, Span[]> {
    const [found, setFound] = useState<Record<string, Span[]>>({})

    useEffect(() => {
        let gone = false
        setFound({})
        for (const { id, audioUrl, words, startSec = 0, durationSec } of segments) {
            if (!audioUrl || words?.length) continue
            loudnessOf(audioUrl)
                .then((levels) => {
                    if (gone) return
                    // A call clip is a slice of a longer file.
                    const from = Math.round(startSec / FRAME_SEC)
                    const slice = levels.slice(from, from + Math.round(durationSec / FRAME_SEC))
                    setFound((others) => ({ ...others, [id]: findSpeech(slice) }))
                })
                .catch(() => {
                    // The words are then spread over the whole recording.
                })
        }
        return () => {
            gone = true
        }
    }, [segments])

    return found
}
