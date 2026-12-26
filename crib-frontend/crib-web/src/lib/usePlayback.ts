import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { VoiceNote } from '../types'

// Plays a list of voice notes back to back as one timeline.
export function usePlayback(segments: VoiceNote[]) {
    const [position, setPosition] = useState(0)
    const [playing, setPlaying] = useState(true)
    const positionRef = useRef(0)
    const loadedRef = useRef(-1)

    const { offsets, total } = useMemo(() => {
        let sum = 0
        const starts = segments.map((segment) => {
            const start = sum
            sum += segment.durationSec
            return start
        })
        return { offsets: starts, total: sum }
    }, [segments])

    const indexAt = useCallback(
        (time: number) => {
            let index = 0
            while (index < offsets.length - 1 && time >= offsets[index + 1]) index++
            return index
        },
        [offsets],
    )

    useEffect(() => {
        if (!playing) return
        const audio = new Audio()
        let frame = 0
        loadedRef.current = -1

        function tick() {
            const index = indexAt(positionRef.current)
            const segment = segments[index]

            if (loadedRef.current !== index) {
                loadedRef.current = index
                audio.src = segment.audioUrl ?? ''
                audio.currentTime = (segment.startSec ?? 0) + (positionRef.current - offsets[index])
                audio.play().catch(() => {
                    if (audio.error) setPlaying(false)
                })
            }
            const segStart = segment.startSec ?? 0
            const segElapsed = Math.max(0, audio.currentTime - segStart)
            const next = audio.ended || segElapsed >= segment.durationSec
                ? offsets[index] + segment.durationSec
                : offsets[index] + Math.min(segElapsed, segment.durationSec - 0.01)

            positionRef.current = Math.min(next, total)
            setPosition(positionRef.current)
            if (next >= total) setPlaying(false)
            else frame = requestAnimationFrame(tick)
        }

        frame = requestAnimationFrame(tick)
        return () => {
            cancelAnimationFrame(frame)
            audio.pause()
        }
    }, [playing, segments, offsets, total, indexAt])

    function seek(time: number) {
        positionRef.current = Math.max(0, Math.min(time, total))
        loadedRef.current = -1
        setPosition(positionRef.current)
    }

    function toggle() {
        if (!playing && positionRef.current >= total) seek(0)
        setPlaying(!playing)
    }

    const index = indexAt(position)
    return { position, total, offsets, index, elapsed: position - offsets[index], playing, toggle, seek }
}
