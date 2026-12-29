import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { bubbleVars, resolveKaraoke, resolveTransition } from '../lib/bubbles'
import { clock } from '../lib/format'
import { directionOf } from '../lib/languages'
import { findActiveLineIndex, getLineProgress } from '../lib/lyrics'
import type { LyricsLine } from '../lib/lyrics'
import type { BubbleStyle } from '../types'
import '../styles/lyrics-bubble.css'

export function SpeechBubble({ style, children }: { style: BubbleStyle; children: ReactNode }) {
    return (
        <div className={`speech pattern-${style.pattern}`} style={bubbleVars(style)}>
            <svg className="speech-tail" viewBox="0 0 30 34" aria-hidden="true">
                <path d="M30 2C22 14 12 20 0 22c10 6 21 7 30 5z" fill="var(--fill)" />
            </svg>
            {children}
        </div>
    )
}

type LyricsBubbleProps = {
    style: BubbleStyle
    lines: LyricsLine[]
    elapsed: number
    lang?: string
    hint?: string | null
    onSeek?: (seconds: number) => void
    compact?: boolean
    interactive?: boolean
}

export function LyricsSpeechBubble({
    style,
    lines,
    elapsed,
    lang,
    hint,
    onSeek,
    compact = false,
    interactive = true,
}: LyricsBubbleProps) {
    const viewportRef = useRef<HTMLDivElement>(null)
    const lineRefs = useRef<(HTMLElement | null)[]>([])
    const wordRefs = useRef<Map<string, HTMLSpanElement>>(new Map())

    const programmaticScrollRef = useRef(false)
    const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const scrubSettleTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const mountedRef = useRef(false)

    const [isUserScrolling, setIsUserScrolling] = useState(false)
    const [scrubTargetIndex, setScrubTargetIndex] = useState<number | null>(null)
    const [sliderBox, setSliderBox] = useState<{ x: number; y: number; w: number; h: number; ready: boolean }>({
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        ready: false,
    })

    const transition = resolveTransition(style)
    const karaoke = resolveKaraoke(style)

    const playbackLineIndex = findActiveLineIndex(lines, elapsed)
    const displayedLineIndex = isUserScrolling && scrubTargetIndex !== null ? scrubTargetIndex : playbackLineIndex

    const activeLine = lines[displayedLineIndex]
    const { activeWordIndex } = activeLine
        ? getLineProgress(activeLine, isUserScrolling ? activeLine.start : elapsed)
        : { activeWordIndex: 0 }

    // Scroll the target line cleanly to the vertical center of the viewport.
    const centerLine = useCallback((index: number, behavior: ScrollBehavior) => {
        const viewport = viewportRef.current
        const lineEl = lineRefs.current[index]
        if (!viewport || !lineEl) return

        const targetTop = lineEl.offsetTop - viewport.clientHeight / 2 + lineEl.offsetHeight / 2
        programmaticScrollRef.current = true
        clearTimeout(programmaticTimerRef.current)
        viewport.scrollTo({ top: Math.max(0, targetTop), behavior })
        programmaticTimerRef.current = setTimeout(() => {
            programmaticScrollRef.current = false
        }, behavior === 'smooth' ? 420 : 60)
    }, [])

    // Auto-scroll when playback advances to a new line (unless the user is manually scrolling).
    useEffect(() => {
        if (isUserScrolling || lines.length === 0) return
        const behavior: ScrollBehavior = mountedRef.current ? 'smooth' : 'auto'
        mountedRef.current = true
        centerLine(playbackLineIndex, behavior)
    }, [playbackLineIndex, isUserScrolling, lines.length, centerLine])

    // Clean up timers on unmount.
    useEffect(() => {
        return () => {
            clearTimeout(programmaticTimerRef.current)
            clearTimeout(scrubSettleTimerRef.current)
        }
    }, [])

    // Measure the active word's bounding box relative to its `.lyrics-line-inner` for the sliding karaoke marker.
    useLayoutEffect(() => {
        if (!activeLine) return
        const key = `${displayedLineIndex}:${activeWordIndex}`
        const wordEl = wordRefs.current.get(key)
        if (!wordEl) {
            setSliderBox((prev) => (prev.ready ? { ...prev, ready: false } : prev))
            return
        }
        setSliderBox({
            x: wordEl.offsetLeft,
            y: wordEl.offsetTop,
            w: wordEl.offsetWidth,
            h: wordEl.offsetHeight,
            ready: true,
        })
    }, [displayedLineIndex, activeWordIndex, activeLine, style.font, compact])

    // Detect manual scrolling and scrub audio playback to the centered line on settle.
    const handleScroll = () => {
        if (!interactive || programmaticScrollRef.current) return
        const viewport = viewportRef.current
        if (!viewport || lines.length === 0) return

        const centerY = viewport.scrollTop + viewport.clientHeight / 2
        let closestIdx = 0
        let closestDist = Infinity
        for (let i = 0; i < lines.length; i++) {
            const el = lineRefs.current[i]
            if (!el) continue
            const mid = el.offsetTop + el.offsetHeight / 2
            const dist = Math.abs(mid - centerY)
            if (dist < closestDist) {
                closestDist = dist
                closestIdx = i
            }
        }

        setIsUserScrolling(true)
        setScrubTargetIndex(closestIdx)

        clearTimeout(scrubSettleTimerRef.current)
        scrubSettleTimerRef.current = setTimeout(() => {
            const targetLine = lines[closestIdx]
            setIsUserScrolling(false)
            setScrubTargetIndex(null)
            if (targetLine && onSeek) {
                onSeek(targetLine.start)
            }
            centerLine(closestIdx, 'smooth')
        }, 170)
    }

    const handleLineClick = (line: LyricsLine) => {
        if (!interactive) return
        clearTimeout(scrubSettleTimerRef.current)
        setIsUserScrolling(false)
        setScrubTargetIndex(null)
        onSeek?.(line.start)
        centerLine(line.index, 'smooth')
    }

    const sliderVars = {
        '--kx': `${sliderBox.x}px`,
        '--ky': `${sliderBox.y}px`,
        '--kw': `${sliderBox.w}px`,
        '--kh': `${sliderBox.h}px`,
    } as CSSProperties

    const scrubLine = scrubTargetIndex !== null ? lines[scrubTargetIndex] : null

    return (
        <div
            className={`speech speech-lyrics pattern-${style.pattern}${compact ? ' is-compact' : ''}`}
            style={bubbleVars(style)}
        >
            <svg className="speech-tail" viewBox="0 0 30 34" aria-hidden="true">
                <path d="M30 2C22 14 12 20 0 22c10 6 21 7 30 5z" fill="var(--fill)" />
            </svg>

            {interactive && (
                <div className={`lyrics-scrub-pill${isUserScrolling && scrubLine ? ' is-visible' : ''}`} aria-hidden="true">
                    {scrubLine ? clock(scrubLine.start) : ''}
                </div>
            )}

            <div
                ref={viewportRef}
                className={`lyrics-viewport lyrics-transition-${transition} lyrics-karaoke-${karaoke}${interactive ? ' is-interactive' : ''}`}
                onScroll={handleScroll}
                lang={lang}
                dir={directionOf(lang)}
                aria-label="Transcript lyrics"
            >
                <div className="lyrics-track">
                    {lines.map((line, i) => {
                        const isActive = i === displayedLineIndex
                        const isPast = i < displayedLineIndex
                        const lineClass = `lyrics-line${isActive ? ' is-active' : ''}${isPast ? ' is-past' : ''}`

                        const lineContent = (
                            <span className="lyrics-line-inner" style={isActive ? sliderVars : undefined}>
                                {isActive && (
                                    <span
                                        className={`karaoke-slider${sliderBox.ready ? ' is-ready' : ''}`}
                                        aria-hidden="true"
                                    />
                                )}
                                {line.words.map((word, wIdx) => {
                                    const isSaid = isActive && !isUserScrolling && wIdx < activeWordIndex
                                    const isCurrent = isActive && wIdx === activeWordIndex
                                    const wordClass = `lyrics-word${isSaid ? ' is-said' : ''}${isCurrent ? ' is-current' : ''}`
                                    return (
                                        <span
                                            key={wIdx}
                                            ref={(el) => {
                                                const mapKey = `${i}:${wIdx}`
                                                if (el) wordRefs.current.set(mapKey, el)
                                                else wordRefs.current.delete(mapKey)
                                            }}
                                            className={wordClass}
                                        >
                                            {word.text}
                                        </span>
                                    )
                                })}
                            </span>
                        )

                        if (!interactive) {
                            return (
                                <div
                                    key={i}
                                    ref={(el) => {
                                        lineRefs.current[i] = el
                                    }}
                                    className={lineClass}
                                    aria-current={isActive ? 'true' : undefined}
                                >
                                    {lineContent}
                                </div>
                            )
                        }

                        return (
                            <button
                                key={i}
                                ref={(el) => {
                                    lineRefs.current[i] = el
                                }}
                                type="button"
                                className={lineClass}
                                onClick={() => handleLineClick(line)}
                                aria-current={isActive ? 'true' : undefined}
                            >
                                {lineContent}
                            </button>
                        )
                    })}
                </div>
            </div>

            {hint && <p className="lyrics-hint">{hint}</p>}
        </div>
    )
}
