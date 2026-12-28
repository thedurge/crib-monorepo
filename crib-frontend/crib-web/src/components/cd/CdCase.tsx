import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react'
import { dayLabel, timeOfDay } from '../../lib/format'
import type { Person, ReactionSticker, Room } from '../../types'
import { DieCutSticker } from '../stickers/DieCutSticker'
import { CdDisc } from './CdDisc'
import { FLIGHT_MS, caseDiscBox, deckWellBox, flyDisc } from './cdFlight'
import './cd.css'

type CdCaseBaseProps = {
    createdAt?: string
    active?: boolean
    playing?: boolean
    onClick?: (e: MouseEvent<HTMLButtonElement>) => void
    onLongPress?: () => void
    reactions?: ReactionSticker[]
    people?: Record<string, Person>
    badge?: string
    actionSlot?: ReactNode
    discSize?: number
    className?: string
    topLabel?: string
    bottomLabel?: string
}

export type VoiceNoteCdCaseProps = CdCaseBaseProps & {
    variant: 'voice-note'
    sender?: Person
}

export type MemoryCdCaseProps = CdCaseBaseProps & {
    variant: 'memory'
    tagline?: string
    room?: Room
    people?: Record<string, Person>
    meId?: string
}

export type CdCaseProps = VoiceNoteCdCaseProps | MemoryCdCaseProps

export function CdCase(props: CdCaseProps) {
    const {
        createdAt,
        active = false,
        playing = false,
        onClick,
        onLongPress,
        reactions,
        people,
        badge,
        actionSlot,
        discSize = 90,
        className = '',
    } = props

    const [returning, setReturning] = useState(false)
    const wasActiveRef = useRef(active)
    const slotRef = useRef<HTMLSpanElement | null>(null)
    const longPressTimerRef = useRef<number | null>(null)
    const longPressTriggeredRef = useRef(false)
    const pointerStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null)

    useEffect(() => {
        return () => {
            if (longPressTimerRef.current !== null) {
                window.clearTimeout(longPressTimerRef.current)
            }
        }
    }, [])

    function clearLongPress() {
        if (longPressTimerRef.current !== null) {
            window.clearTimeout(longPressTimerRef.current)
            longPressTimerRef.current = null
        }
        pointerStartRef.current = null
    }

    function handlePointerDown(e: PointerEvent<HTMLButtonElement>) {
        if (!onLongPress) return
        if (e.pointerType === 'mouse' && e.button !== 0) return
        longPressTriggeredRef.current = false
        clearLongPress()
        pointerStartRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY }
        longPressTimerRef.current = window.setTimeout(() => {
            longPressTriggeredRef.current = true
            longPressTimerRef.current = null
            pointerStartRef.current = null
            onLongPress()
        }, 400)
    }

    function handlePointerMove(e: PointerEvent<HTMLButtonElement>) {
        const start = pointerStartRef.current
        if (!start || start.pointerId !== e.pointerId) return
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
            clearLongPress()
        }
    }

    function handleContextMenu(e: MouseEvent<HTMLButtonElement>) {
        if (longPressTriggeredRef.current || longPressTimerRef.current !== null) {
            e.preventDefault()
        }
    }

    function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
        if (onLongPress && e.shiftKey && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            clearLongPress()
            onLongPress()
        }
    }

    function handleClick(e: MouseEvent<HTMLButtonElement>) {
        if (longPressTriggeredRef.current) {
            longPressTriggeredRef.current = false
            e.preventDefault()
            e.stopPropagation()
            return
        }
        if (e.shiftKey && onLongPress) {
            e.preventDefault()
            e.stopPropagation()
            clearLongPress()
            onLongPress()
            return
        }
        onClick?.(e)
    }

    // Snappy, playful sequence:
    //  open:  lid pops open -> CD hops out -> flies into the deck
    //  close: CD flips out of the deck -> pops into the tray -> lid snaps shut
    useEffect(() => {
        const was = wasActiveRef.current
        wasActiveRef.current = active
        if (was === active) return
        const slot = slotRef.current
        const well = deckWellBox()

        if (active) {
            if (slot && well) void flyDisc(slot, caseDiscBox(slot), well, false)
            return
        }

        setReturning(true)
        const root = document.documentElement
        if (slot && well) {
            root.classList.add('cd-flight-return')
            void flyDisc(slot, well, caseDiscBox(slot), true).finally(() => root.classList.remove('cd-flight-return'))
        }
        const timer = window.setTimeout(() => setReturning(false), FLIGHT_MS + 300)
        return () => window.clearTimeout(timer)
    }, [active])

    const day = createdAt ? dayLabel(createdAt) : ''

    const topText =
        props.topLabel ??
        (props.variant === 'voice-note' ? props.sender?.name ?? 'Voice note' : props.tagline ?? 'Memory')

    const bottomText =
        props.bottomLabel ??
        (createdAt
            ? props.variant === 'voice-note'
                ? day === 'Today'
                    ? timeOfDay(createdAt)
                    : day
                : day
            : '')

    const ariaLabel = `${topText}, ${bottomText}${playing ? ', playing' : active ? ', loaded' : ''}`

    return (
        <div
            className={`cd-case-wrap ${active ? 'is-active' : ''} ${returning ? 'is-returning' : ''} ${playing ? 'is-playing' : ''} ${className}`.trim()}
        >
            <button
                type="button"
                className={`cd-case ${active ? 'is-active' : ''} ${returning ? 'is-returning' : ''} ${playing ? 'is-playing' : ''}`}
                onClick={handleClick}
                onKeyDown={handleKeyDown}
                onContextMenu={handleContextMenu}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={clearLongPress}
                onPointerLeave={clearLongPress}
                onPointerCancel={clearLongPress}
                aria-label={ariaLabel}
                aria-pressed={active}
            >
                {/* Transparent jewel case spine + hinged acrylic lid carrying both paper notes */}
                <span className="cd-case-spine" aria-hidden="true" />
                <span className="cd-case-lid">
                    <span className="cd-case-glare" aria-hidden="true" />
                    <span className="cd-torn-note cd-torn-note-top" title={topText}>
                        <span className="cd-torn-note-text">{topText}</span>
                    </span>
                    {bottomText && (
                        <span className="cd-torn-note cd-torn-note-bottom" title={bottomText}>
                            <span className="cd-torn-note-text">{bottomText}</span>
                        </span>
                    )}

                    {/* Persistent attached voice stickers on front lid (move with lid when it hinges open; non-interactive in normal view) */}
                    {reactions && reactions.some((r) => r.slotIndex < 6) && (
                        <span className="cd-case-stickers" aria-hidden="true">
                            {reactions
                                .filter((r) => r.slotIndex < 6)
                                .slice(0, 6)
                                .map((reaction) => {
                                    const speaker =
                                        reaction.speakerIds[0] && people
                                            ? people[reaction.speakerIds[0]]
                                            : undefined
                                    const slot = reaction.slotIndex % 6
                                    return (
                                        <span
                                            key={reaction.id}
                                            className={`cd-case-sticker-slot cd-case-sticker-slot--${slot}`}
                                        >
                                            <DieCutSticker
                                                displayText={reaction.displayText}
                                                type={reaction.type}
                                                accentColor={reaction.accentColor}
                                                speaker={speaker}
                                                size="sm"
                                                interactive={false}
                                            />
                                        </span>
                                    )
                                })}
                        </span>
                    )}
                </span>

                {/* CD tray + empty hub + disc */}
                <span className="cd-case-tray">
                    <span className="cd-case-tray-hub" aria-hidden="true" />
                    <span className="cd-case-disc-slot" ref={slotRef}>
                        {props.variant === 'voice-note' ? (
                            <CdDisc person={props.sender} size={discSize} spinning={false} />
                        ) : (
                            <CdDisc
                                room={props.room}
                                people={props.people}
                                meId={props.meId}
                                size={discSize}
                                spinning={false}
                            />
                        )}
                    </span>
                </span>

                {badge && <span className="cd-case-badge">{badge}</span>}
            </button>

            {actionSlot && <div className="cd-case-action">{actionSlot}</div>}
        </div>
    )
}
