import type { CSSProperties, ReactNode } from 'react'
import type { Person, Room } from '../../types'
import { RoomDiscArt } from './RoomDiscArt'
import './cd.css'

export type CdDiscProps = {
    person?: Person
    room?: Room
    people?: Record<string, Person>
    meId?: string
    size?: number
    spinning?: boolean
    className?: string
    children?: ReactNode
}

function getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean)
    if (parts.length === 0) return '?'
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function CdDisc({
    person,
    room,
    people,
    meId,
    size = 96,
    spinning = false,
    className = '',
    children,
}: CdDiscProps) {
    const style: CSSProperties = {
        width: size,
        height: size,
    }

    const renderLabelArt = () => {
        if (children) return children
        if (room) return <RoomDiscArt room={room} people={people} meId={meId} />
        if (person) {
            if (person.photo) {
                return <img src={person.photo} alt={person.name} className="cd-disc-photo" draggable={false} />
            }
            return (
                <div
                    className="cd-disc-initials"
                    style={{
                        backgroundColor: person.bubble?.fill || '#e8e0d5',
                        color: person.bubble?.ink || '#2d251e',
                    }}
                >
                    <span>{getInitials(person.name)}</span>
                </div>
            )
        }
        return <div className="cd-disc-blank" />
    }

    return (
        <div
            className={`cd-disc ${spinning ? 'is-spinning' : ''} ${className}`.trim()}
            style={style}
            aria-hidden="true"
        >
            {/* Outer shiny metallic/iridescent rim (no pfp image on the rim) */}
            <div className="cd-disc-rim" />

            {/* Printed label ring (inset inside the metallic outer rim) */}
            <div className="cd-disc-label">{renderLabelArt()}</div>

            {/* Subtle optical grooves + specular sheen SVG */}
            <svg className="cd-disc-sheen" viewBox="0 0 100 100" fill="none">
                <circle cx="50" cy="50" r="48.5" stroke="rgba(255,255,255,0.65)" strokeWidth="0.9" />
                <circle cx="50" cy="50" r="44.5" stroke="rgba(255,255,255,0.28)" strokeWidth="0.6" />
                <circle cx="50" cy="50" r="41.5" stroke="rgba(0,0,0,0.14)" strokeWidth="0.6" />
                {/* Inner plastic clamping ring */}
                <circle cx="50" cy="50" r="18.5" stroke="rgba(255,255,255,0.72)" strokeWidth="1.2" fill="rgba(235, 240, 248, 0.24)" />
                <circle cx="50" cy="50" r="14.5" stroke="rgba(255,255,255,0.55)" strokeWidth="0.9" />
                <circle cx="50" cy="50" r="11.4" stroke="rgba(18,22,28,0.34)" strokeWidth="0.9" />
            </svg>
        </div>
    )
}
