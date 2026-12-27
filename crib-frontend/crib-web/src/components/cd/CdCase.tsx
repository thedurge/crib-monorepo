import { useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { dayLabel, timeOfDay } from '../../lib/format'
import type { Person, Room } from '../../types'
import { CdDisc } from './CdDisc'
import { FLIGHT_MS, caseDiscBox, deckWellBox, flyDisc } from './cdFlight'
import './cd.css'

type CdCaseBaseProps = {
    createdAt?: string
    active?: boolean
    playing?: boolean
    onClick?: (e: MouseEvent<HTMLButtonElement>) => void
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
        badge,
        actionSlot,
        discSize = 90,
        className = '',
    } = props

    const [returning, setReturning] = useState(false)
    const wasActiveRef = useRef(active)
    const slotRef = useRef<HTMLSpanElement | null>(null)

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
                onClick={onClick}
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
