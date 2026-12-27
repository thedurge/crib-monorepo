import { useEffect, useMemo, useRef } from 'react'
import type { Person, ReactionEvent, Turn, VoiceNote } from '../../types'
import { bubbleVars, defaultBubble } from '../../lib/bubbles'
import { clock } from '../../lib/format'
import { Avatar } from '../Avatar'
import { buildConversationItems, type ConversationItem } from './turnBuilder'
import './transcript.css'

export type TranscriptPlayerProps = {
    title?: string
    segments: VoiceNote[]
    turns?: Turn[]
    reactions?: ReactionEvent[]
    transcriptLang?: string
    people: Record<string, Person>
    position: number
    total: number
    playing: boolean
    onTogglePlay: () => void
    onSeek: (sec: number) => void
    onClose: () => void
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
    people,
    position,
    total,
    playing,
    onTogglePlay,
    onSeek,
    onClose,
}: TranscriptPlayerProps) {
    const scrollRef = useRef<HTMLDivElement | null>(null)
    const itemRefs = useRef<Map<string, HTMLElement>>(new Map())

    const items = useMemo(
        () => buildConversationItems(segments, turns, reactions, transcriptLang),
        [segments, turns, reactions, transcriptLang],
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
            <div className="tp-card" onClick={(e) => e.stopPropagation()}>
                <header className="tp-header">
                    <div className="tp-header-titles">
                        <h2 className="tp-title">{title || 'Transcript'}</h2>
                    </div>
                    <button
                        type="button"
                        className="tp-close-btn"
                        aria-label="Close transcript player"
                        onClick={onClose}
                    >
                        ×
                    </button>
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
                                                    <span className="tp-pill-speaker">
                                                        {speaker.name}
                                                    </span>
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
                                        <div className="tp-avatar-col">
                                            <Avatar person={person} size={32} />
                                        </div>
                                        <div className="tp-bubble-col">
                                            <span className="tp-speaker-name">{person.name}</span>
                                            <div
                                                className="tp-bubble"
                                                style={bubbleVars(person.bubble)}
                                                data-pattern={person.bubble.pattern}
                                                lang={item.lang}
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
                    <button
                        type="button"
                        className="tp-play-btn"
                        aria-label={playing ? 'Pause' : 'Play'}
                        onClick={onTogglePlay}
                    >
                        {playing ? (
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                                <rect x="6" y="4" width="4" height="16" rx="1.5" />
                                <rect x="14" y="4" width="4" height="16" rx="1.5" />
                            </svg>
                        ) : (
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                                <path d="M7 4.5v15l13-7.5z" />
                            </svg>
                        )}
                    </button>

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

                    <span className="tp-clock" aria-live="off">
                        {clock(clampedPos)} / {clock(total)}
                    </span>
                </footer>
            </div>
        </div>
    )
}
