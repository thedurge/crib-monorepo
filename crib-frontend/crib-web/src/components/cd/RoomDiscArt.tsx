import type { CSSProperties } from 'react'
import type { Person, Room } from '../../types'
import './cd.css'

export type RoomDiscArtProps = {
    room?: Room
    people?: Record<string, Person>
    meId?: string
    size?: number
    className?: string
}

function getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean)
    if (parts.length === 0) return '?'
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function MemberCircle({ person, className = '' }: { person: Person; className?: string }) {
    if (person.photo) {
        return (
            <span className={`cd-room-bubble ${className}`.trim()} title={person.name}>
                <img src={person.photo} alt={person.name} className="cd-room-bubble-img" draggable={false} />
            </span>
        )
    }

    const style: CSSProperties = {
        backgroundColor: person.bubble?.fill || '#e6dfd5',
        color: person.bubble?.ink || '#2d2620',
    }

    return (
        <span className={`cd-room-bubble cd-room-bubble-initials ${className}`.trim()} style={style} title={person.name}>
            {getInitials(person.name)}
        </span>
    )
}

export function RoomDiscArt({ room, people, meId, size, className = '' }: RoomDiscArtProps) {
    const sizeStyle: CSSProperties | undefined = size ? { width: size, height: size } : undefined

    if (room?.photo) {
        return (
            <div className={`cd-room-art cd-room-art-photo ${className}`.trim()} style={sizeStyle}>
                <img src={room.photo} alt={room.name} className="cd-room-art-img" draggable={false} />
            </div>
        )
    }

    const memberIds = room?.memberIds ?? []
    const members: Person[] = memberIds
        .map((id) => people?.[id])
        .filter((p): p is Person => Boolean(p))

    // Duo: if 2 members and one of them is meId, show the other person full-bleed
    if (members.length === 2 && meId && members.some((m) => m.id === meId)) {
        const other = members.find((m) => m.id !== meId) ?? members[0]
        return (
            <div className={`cd-room-art cd-room-art-single ${className}`.trim()} style={sizeStyle}>
                <MemberCircle person={other} className="cd-room-bubble-full" />
            </div>
        )
    }

    // Single member
    if (members.length === 1) {
        return (
            <div className={`cd-room-art cd-room-art-single ${className}`.trim()} style={sizeStyle}>
                <MemberCircle person={members[0]} className="cd-room-bubble-full" />
            </div>
        )
    }

    // Empty fallback
    if (members.length === 0) {
        const label = room?.name ? getInitials(room.name) : '♪'
        return (
            <div className={`cd-room-art cd-room-art-empty ${className}`.trim()} style={sizeStyle}>
                <span>{label}</span>
            </div>
        )
    }

    // 2..4 members, or >4 members (3 circles + "+N")
    const overflow = members.length > 4 ? members.length - 3 : 0
    const visible = overflow > 0 ? members.slice(0, 3) : members.slice(0, 4)
    const slotCount = visible.length + (overflow > 0 ? 1 : 0)

    return (
        <div
            className={`cd-room-art cd-room-art-collage ${className}`.trim()}
            data-count={slotCount}
            style={sizeStyle}
            aria-label={room?.name ?? 'Room members'}
        >
            {visible.map((member) => (
                <MemberCircle key={member.id} person={member} />
            ))}
            {overflow > 0 && (
                <span className="cd-room-bubble cd-room-bubble-overflow" aria-label={`and ${overflow} more`}>
                    +{overflow}
                </span>
            )}
        </div>
    )
}
