import { useEffect, useRef, useState } from 'react'

export type Recording = { blob: Blob; audioUrl: string; durationSec: number; peaks: number[] }

const BARS = 44
const MAX_SECONDS = 600

// Squeeze any number of loudness samples into a fixed number of bars.
function toBars(levels: number[]): number[] {
    const loudest = Math.max(...levels, 0.01)
    return Array.from({ length: BARS }, (_, bar) => {
        const from = Math.floor((bar * levels.length) / BARS)
        const to = Math.max(from + 1, Math.floor(((bar + 1) * levels.length) / BARS))
        return Math.max(0.1, Math.max(...levels.slice(from, to), 0) / loudest)
    })
}

export function useRecorder() {
    const [status, setStatus] = useState<'idle' | 'starting' | 'recording' | 'ready'>('idle')
    const [seconds, setSeconds] = useState(0)
    const [levels, setLevels] = useState<number[]>([])
    const [recording, setRecording] = useState<Recording | null>(null)
    const [error, setError] = useState<string | null>(null)
    const finishRef = useRef<((keep: boolean) => void) | null>(null)
    const goneRef = useRef(false)

    // Leaving the room mid-recording must release the microphone.
    useEffect(() => {
        goneRef.current = false
        return () => {
            goneRef.current = true
            finishRef.current?.(false)
        }
    }, [])

    async function start() {
        setError(null)
        setStatus('starting')
        let stream: MediaStream
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        } catch (err) {
            const blocked = err instanceof DOMException && err.name === 'NotAllowedError'
            setError(
                blocked
                    ? 'Crib needs your microphone. Allow it from the icon in the address bar, then try again.'
                    : 'No microphone found. Plug one in and try again.',
            )
            setStatus('idle')
            return
        }
        if (goneRef.current) {
            stream.getTracks().forEach((track) => track.stop())
            return
        }

        const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 64_000 })
        const chunks: Blob[] = []
        const context = new AudioContext()
        const analyser = context.createAnalyser()
        context.createMediaStreamSource(stream).connect(analyser)
        const samples = new Uint8Array(analyser.fftSize)
        const collected: number[] = []
        const startedAt = performance.now()

        const timer = setInterval(() => {
            analyser.getByteTimeDomainData(samples)
            const power = samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / samples.length
            collected.push(Math.sqrt(power))
            setLevels(collected.slice(-BARS))
            const elapsed = (performance.now() - startedAt) / 1000
            setSeconds(elapsed)
            if (elapsed >= MAX_SECONDS) finishRef.current?.(true)
        }, 80)

        finishRef.current = (keep) => {
            finishRef.current = null
            clearInterval(timer)
            const durationSec = Math.max(0.5, (performance.now() - startedAt) / 1000)
            recorder.onstop = () => {
                stream.getTracks().forEach((track) => track.stop())
                void context.close()
                if (!keep) return
                const blob = new Blob(chunks, { type: recorder.mimeType })
                setRecording({ blob, audioUrl: URL.createObjectURL(blob), durationSec, peaks: toBars(collected) })
                setStatus('ready')
            }
            recorder.stop()
        }

        recorder.ondataavailable = (event) => chunks.push(event.data)
        recorder.start()
        setLevels([])
        setSeconds(0)
        setStatus('recording')
    }

    function stop() {
        finishRef.current?.(true)
    }

    // Back to the start. Pass false once the recording has been sent, so its audio stays alive.
    function reset(discard: boolean) {
        finishRef.current?.(false)
        if (discard && recording) URL.revokeObjectURL(recording.audioUrl)
        setRecording(null)
        setStatus('idle')
    }

    return { status, seconds, levels, recording, error, start, stop, reset }
}
