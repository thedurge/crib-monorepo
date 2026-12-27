import { useEffect, useRef, useState } from 'react'

export type Recording = { blob: Blob; audioUrl: string; durationSec: number; peaks: number[] }

type UseRecorderOptions = {
    maxSeconds?: number
    onAutoStop?: (recording: Recording) => void
}

const BARS = 44
const DEFAULT_MAX_SECONDS = 30

// Squeeze any number of loudness samples into a fixed number of bars.
function toBars(levels: number[]): number[] {
    const loudest = Math.max(...levels, 0.01)
    return Array.from({ length: BARS }, (_, bar) => {
        const from = Math.floor((bar * levels.length) / BARS)
        const to = Math.max(from + 1, Math.floor(((bar + 1) * levels.length) / BARS))
        return Math.max(0.1, Math.max(...levels.slice(from, to), 0) / loudest)
    })
}

export function useRecorder(options: UseRecorderOptions = {}) {
    const maxSeconds = options.maxSeconds ?? DEFAULT_MAX_SECONDS
    const onAutoStopRef = useRef(options.onAutoStop)
    onAutoStopRef.current = options.onAutoStop

    const [status, setStatus] = useState<'idle' | 'starting' | 'recording' | 'ready'>('idle')
    const [seconds, setSeconds] = useState(0)
    const [level, setLevel] = useState(0)
    const [levels, setLevels] = useState<number[]>([])
    const [recording, setRecording] = useState<Recording | null>(null)
    const [error, setError] = useState<string | null>(null)
    const finishRef = useRef<((keep: boolean, fromAuto?: boolean) => Promise<Recording | null>) | null>(null)
    const cancelStartRef = useRef(false)
    const goneRef = useRef(false)

    // Leaving the room mid-recording must release the microphone.
    useEffect(() => {
        goneRef.current = false
        return () => {
            goneRef.current = true
            cancelStartRef.current = true
            void finishRef.current?.(false)
        }
    }, [])

    async function start(): Promise<boolean> {
        setError(null)
        cancelStartRef.current = false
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
            return false
        }
        if (goneRef.current || cancelStartRef.current) {
            stream.getTracks().forEach((track) => track.stop())
            setStatus('idle')
            return false
        }

        const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 64_000 })
        const chunks: Blob[] = []
        const context = new AudioContext()
        const analyser = context.createAnalyser()
        analyser.fftSize = 512
        context.createMediaStreamSource(stream).connect(analyser)
        const samples = new Uint8Array(analyser.fftSize)
        const collected: number[] = []
        const startedAt = performance.now()
        let smoothedLevel = 0

        const timer = setInterval(() => {
            analyser.getByteTimeDomainData(samples)
            const power = samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / samples.length
            const rms = Math.sqrt(power)
            collected.push(rms)
            const normalized = Math.min(1, rms * 5.2)
            smoothedLevel = normalized > smoothedLevel
                ? smoothedLevel * 0.35 + normalized * 0.65
                : smoothedLevel * 0.72 + normalized * 0.28
            setLevel(smoothedLevel)
            setLevels(collected.slice(-BARS))
            const elapsed = Math.min(maxSeconds, (performance.now() - startedAt) / 1000)
            setSeconds(elapsed)
            if (elapsed >= maxSeconds) {
                void finishRef.current?.(true, true)
            }
        }, 50)

        finishRef.current = (keep, fromAuto = false) =>
            new Promise<Recording | null>((resolve) => {
                finishRef.current = null
                clearInterval(timer)
                const durationSec = Math.min(maxSeconds, Math.max(0.5, (performance.now() - startedAt) / 1000))
                recorder.onstop = () => {
                    stream.getTracks().forEach((track) => track.stop())
                    void context.close()
                    setLevel(0)
                    if (!keep) {
                        resolve(null)
                        return
                    }
                    const blob = new Blob(chunks, { type: recorder.mimeType })
                    const result: Recording = {
                        blob,
                        audioUrl: URL.createObjectURL(blob),
                        durationSec,
                        peaks: toBars(collected),
                    }
                    setRecording(result)
                    setStatus('ready')
                    if (fromAuto) onAutoStopRef.current?.(result)
                    resolve(result)
                }
                if (recorder.state !== 'inactive') {
                    recorder.stop()
                } else {
                    recorder.onstop(new Event('stop'))
                }
            })

        recorder.ondataavailable = (event) => {
            if (event.data.size > 0) chunks.push(event.data)
        }
        recorder.start()
        setLevels([])
        setLevel(0)
        setSeconds(0)
        setStatus('recording')
        return true
    }

    function stop(): Promise<Recording | null> {
        if (!finishRef.current) return Promise.resolve(recording)
        return finishRef.current(true, false)
    }

    // Back to the start. Pass false once the recording has been sent, so its audio stays alive.
    function reset(discard: boolean) {
        cancelStartRef.current = true
        void finishRef.current?.(false)
        if (discard && recording) URL.revokeObjectURL(recording.audioUrl)
        setRecording(null)
        setLevel(0)
        setSeconds(0)
        setStatus('idle')
    }

    return { status, seconds, level, levels, recording, error, maxSeconds, start, stop, reset }
}
