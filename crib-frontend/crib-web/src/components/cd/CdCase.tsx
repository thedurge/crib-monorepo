import { useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { dayLabel, timeOfDay } from '../../lib/format'
import type { Person, Room } from '../../types'
import { CdDisc } from './CdDisc'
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

    useEffect(() => {
        if (wasActiveRef.current && !active) {
            setReturning(true)
            const timer = window.setTimeout(() => setReturning(false), 380)
            wasActiveRef.current = active
            return () => window.clearTimeout(timer)
        }
        wasActiveRef.current = active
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
                {/* Transparent jewel case spine + hinged front acrylic lid */}
                <span className="cd-case-spine" aria-hidden="true" />
                <span className="cd-case-lid" aria-hidden="true">
                    <span className="cd-case-glare" />
                </span>

                {/* Top torn-paper handwritten label */}
                <span className="cd-torn-note cd-torn-note-top" title={topText}>
                    <span className="cd-torn-note-text">{topText}</span>
                </span>

                {/* CD tray + empty hub + disc */}
                <span className="cd-case-tray">
                    <span className="cd-case-tray-hub" aria-hidden="true" />
                    <span className="cd-case-disc-slot">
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

                {/* Bottom torn-paper handwritten label */}
                {bottomText && (
                    <span className="cd-torn-note cd-torn-note-bottom" title={bottomText}>
                        <span className="cd-torn-note-text">{bottomText}</span>
                    </span>
                )}

                {badge && <span className="cd-case-badge">{badge}</span>}
            </button>

            {actionSlot && <div className="cd-case-action">{actionSlot}</div>}
        </div>
    )
}
