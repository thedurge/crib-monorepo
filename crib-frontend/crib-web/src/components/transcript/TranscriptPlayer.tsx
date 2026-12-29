import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import type { Person, ReactionEvent, Turn, VoiceNote } from '../../types'
import { bubbleVars, defaultBubble } from '../../lib/bubbles'
import { clock } from '../../lib/format'
import { directionOf } from '../../lib/languages'
import { useStore } from '../../lib/store'
import type { Span } from '../../lib/wordTiming'
import { CdDisc } from '../cd/CdDisc'
import { getCdSkin } from '../cd/cdSkins'
import { buildConversationItems, type ConversationItem } from './turnBuilder'
import './transcript.css'

export type TranscriptPlayerProps = {
    title?: string
    segments: VoiceNote[]
    turns?: Turn[]
    reactions?: ReactionEvent[]
    transcriptLang?: string
    /** Where someone is talking in each segment without timed words, by segment id. */
    speech?: Record<string, Span[]>
    people: Record<string, Person>
    position: number
    total: number
    playing: boolean
    onTogglePlay: () => void
    onSeek: (sec: number) => void
    onClose: () => void
    /** Optional: user id used to look up the persisted CD skin. */
    meId?: string
}

type FocusTarget = {
    id: string
    start: number
    end: number
}

function collectFocusTargets(items: ConversationItem[]): FocusTarget[] {
    const targets: FocusTarget[] = []
    for (const item of items) {
        if (item.kind === 'bubble') {
            for (const line of item.lines) {
                targets.push({ id: line.id, start: line.start, end: line.end })
            }
        } else {
            targets.push({ id: item.id, start: item.start, end: item.end })
        }
    }
    return targets
}

function findActiveTargetId(targets: FocusTarget[], position: number): string | null {
    if (targets.length === 0) return null
    for (const target of targets) {
        if (position >= target.start && position <= target.end) {
            return target.id
        }
    }
    // Fall back to the most recently started line/pill, or the first one if before all
    let latest: FocusTarget | null = null
    for (const target of targets) {
        if (target.start <= position) {
            latest = target
        } else {
            break
        }
    }
    return (latest ?? targets[0]).id
}

function resolvePerson(people: Record<string, Person>, speakerId?: string): Person {
    if (speakerId && people[speakerId]) return people[speakerId]
    const id = speakerId ?? 'speaker'
    return {
        id,
        name: id,
        bubble: defaultBubble(id),
    }
}

export function TranscriptPlayer({
    title,
    segments,
    turns,
    reactions,
    transcriptLang,
    speech,
    people,
    position,
    total,
    playing,
    onTogglePlay,
    onSeek,
    onClose,
}: TranscriptPlayerProps) {
    const { cdSkin } = useStore()
    const skin = getCdSkin(cdSkin)
    const scrollRef = useRef<HTMLDivElement | null>(null)
    const itemRefs = useRef<Map<string, HTMLElement>>(new Map())

    const items = useMemo(
        () => buildConversationItems(segments, turns, reactions, transcriptLang, speech),
        [segments, turns, reactions, transcriptLang, speech],
    )

    const focusTargets = useMemo(() => collectFocusTargets(items), [items])
    const activeId = useMemo(
        () => findActiveTargetId(focusTargets, position),
        [focusTargets, position],
    )

    // Escape key closes the overlay
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [onClose])

    // Auto-scroll the single scroll container so the active line is centered vertically
    useEffect(() => {
        if (!activeId) return
        const container = scrollRef.current
        const targetEl = itemRefs.current.get(activeId)
        if (!container || !targetEl) return

        const containerRect = container.getBoundingClientRect()
        const targetRect = targetEl.getBoundingClientRect()
        const currentScrollTop = container.scrollTop
        const targetOffsetTop = targetRect.top - containerRect.top + currentScrollTop
        const desiredScrollTop =
            targetOffsetTop - container.clientHeight / 2 + targetRect.height / 2

        container.scrollTo({
            top: Math.max(0, desiredScrollTop),
            behavior: 'smooth',
        })
    }, [activeId])

    const registerRef = (id: string) => (el: HTMLElement | null) => {
        if (el) {
            itemRefs.current.set(id, el)
        } else {
            itemRefs.current.delete(id)
        }
    }

    const safeTotal = Math.max(total, 0.01)
    const clampedPos = Math.min(Math.max(position, 0), safeTotal)

    const activeIdx = activeId ? focusTargets.findIndex((t) => t.id === activeId) : -1
    const stepLine = (dir: -1 | 1) => {
        if (focusTargets.length === 0) return
        const next = Math.min(
            Math.max(activeIdx < 0 ? 0 : activeIdx + dir, 0),
            focusTargets.length - 1,
        )
        onSeek(focusTargets[next].start)
    }

    const speakerTicks = useMemo(() => {
        const ticks: number[] = []
        let prev: string | null = null
        for (const item of items) {
            if (item.kind !== 'bubble' || item.lines.length === 0) continue
            if (prev !== null && item.speakerId !== prev) ticks.push(item.lines[0].start)
            prev = item.speakerId
        }
        return ticks
    }, [items])

    const heroPerson = useMemo(() => {
        const first = items.find((i) => i.kind === 'bubble')
        return first && first.kind === 'bubble' ? resolvePerson(people, first.speakerId) : undefined
    }, [items, people])

    return (
        <div
            className="tp-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={title || 'Transcript player'}
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose()
            }}
        >
            <div
                className={`tp-card ${skin.className}`}
                style={skin.vars as CSSProperties}
                onClick={(e) => e.stopPropagation()}
            >
                <header className="tp-header">
                    <CdDisc person={heroPerson} size={96} spinning={playing} className="tp-hero-disc" />
                    <div className="tp-header-titles">
                        <span className="tp-kicker">Now playing</span>
                        <h2 className="tp-title">{title || 'Transcript'}</h2>
                    </div>
                </header>

                <div className="tp-scroll" ref={scrollRef}>
                    <div className="tp-timeline">
                        {items.length === 0 ? (
                            <p className="tp-empty">No transcript lines available yet.</p>
                        ) : (
                            items.map((item) => {
                                if (item.kind === 'pill') {
                                    const isActive = activeId === item.id
                                    const speaker = item.speakerId
                                        ? resolvePerson(people, item.speakerId)
                                        : null
                                    return (
                                        <div
                                            key={item.id}
                                            className={`tp-row tp-row-${item.side} tp-row-pill`}
                                        >
                                            <button
                                                type="button"
                                                ref={registerRef(item.id)}
                                                className={`tp-pill tp-pill-${item.pillType} ${
                                                    isActive ? 'is-active' : 'is-dimmed'
                                                }`}
                                                onClick={() => onSeek(item.start)}
                                            >
                                                {speaker && item.pillType === 'interjection' && (
                                                    <span className="tp-pill-speaker">{speaker.name}</span>
                                                )}
                                                <span className="tp-pill-text">{item.text}</span>
                                            </button>
                                        </div>
                                    )
                                }

                                const person = resolvePerson(people, item.speakerId)
                                const hasActiveLine = item.lines.some((l) => l.id === activeId)

                                return (
                                    <div
                                        key={item.id}
                                        className={`tp-row tp-row-${item.side} ${
                                            hasActiveLine ? 'has-active-line' : ''
                                        }`}
                                    >
                                        <div className="tp-bubble-col">
                                            <span className="tp-speaker-chip">
                                                <span
                                                    className="tp-chip-dot"
                                                    style={{ background: person.bubble.fill }}
                                                />
                                                {person.name}
                                            </span>
                                            <div
                                                className="tp-bubble"
                                                style={bubbleVars(person.bubble)}
                                                data-pattern={person.bubble.pattern}
                                                lang={item.lang}
                                                dir={directionOf(item.lang)}
                                            >
                                                {item.lines.map((line) => {
                                                    const isActive = activeId === line.id
                                                    let activeWordIdx = -1
                                                    if (isActive && line.words.length > 0) {
                                                        activeWordIdx = 0
                                                        for (let wi = 0; wi < line.words.length; wi++) {
                                                            if (position >= line.words[wi].start - 0.02) {
                                                                activeWordIdx = wi
                                                            } else {
                                                                break
                                                            }
                                                        }
                                                    }
                                                    return (
                                                        <button
                                                            key={line.id}
                                                            type="button"
                                                            ref={registerRef(line.id)}
                                                            className={`tp-line ${
                                                                isActive ? 'is-active' : 'is-dimmed'
                                                            }`}
                                                            onClick={() => onSeek(line.start)}
                                                        >
                                                            {line.words.length > 0
                                                                ? line.words.map((w, wi) => {
                                                                      const isCurrent = isActive && wi === activeWordIdx
                                                                      const isSaid = isActive && wi < activeWordIdx
                                                                      return (
                                                                          <span
                                                                              key={`${line.id}-w${wi}`}
                                                                              className={`tp-word${
                                                                                  isCurrent
                                                                                      ? ' is-current'
                                                                                      : isSaid
                                                                                        ? ' is-said'
                                                                                        : ''
                                                                              }`}
                                                                          >
                                                                              {w.text}
                                                                              {wi < line.words.length - 1 ? ' ' : ''}
                                                                          </span>
                                                                      )
                                                                  })
                                                                : line.text}
                                                        </button>
                                                    )
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                )
                            })
                        )}
                    </div>
                </div>

                <footer className="tp-controls">
                    <div className="tp-scrub-wrap">
                        <input
                            type="range"
                            className="tp-scrub"
                            min={0}
                            max={safeTotal}
                            step={0.05}
                            value={clampedPos}
                            aria-label="Seek playback position"
                            onChange={(e) => onSeek(Number(e.target.value))}
                        />
                        <div className="tp-ticks" aria-hidden="true">
                            {speakerTicks.map((t, i) => (
                                <span
                                    key={`${t}-${i}`}
                                    className="tp-tick"
                                    style={{ left: `${Math.min(100, (t / safeTotal) * 100)}%` }}
                                />
                            ))}
                        </div>
                    </div>
                    <div className="tp-deck">
                        <button
                            type="button"
                            className="tp-deck-btn"
                            aria-label="Previous line"
                            onClick={() => stepLine(-1)}
                        >
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                                <path d="M6 5h2v14H6zM20 5v14L9 12z" />
                            </svg>
                        </button>
                        <button
                            type="button"
                            className="tp-deck-btn tp-play-btn"
                            aria-label={playing ? 'Pause' : 'Play'}
                            onClick={onTogglePlay}
                        >
                            {playing ? (
                                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                                    <rect x="6" y="4" width="4" height="16" rx="1.5" />
                                    <rect x="14" y="4" width="4" height="16" rx="1.5" />
                                </svg>
                            ) : (
                                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                                    <path d="M7 4.5v15l13-7.5z" />
                                </svg>
                            )}
                        </button>
                        <button
                            type="button"
                            className="tp-deck-btn"
                            aria-label="Next line"
                            onClick={() => stepLine(1)}
                        >
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                                <path d="M16 5h2v14h-2zM4 5l11 7-11 7z" />
                            </svg>
                        </button>
                        <span className="tp-lcd tp-clock" aria-live="off">
                            {clock(clampedPos)} / {clock(total)}
                        </span>
                    </div>
                </footer>
            </div>
        </div>
    )
}
