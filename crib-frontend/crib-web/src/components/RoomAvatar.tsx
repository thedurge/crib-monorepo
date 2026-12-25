import type { Person, Room } from '../types'
import { isDuo } from '../lib/store'
import { Avatar } from './Avatar'

// Biggest equal circles that fit inside one circle, for 1 to 7 people.
const RADIUS = [0, 1, 0.5, 0.464, 0.414, 0.37, 0.333, 0.333]

function cells(count: number): { x: number; y: number; r: number }[] {
    const r = RADIUS[count]
    if (count === 1) return [{ x: 0, y: 0, r }]
    // Seven is a true honeycomb: one in the middle, six around it.
    const ring = count === 7 ? 6 : count
    const tilt = count === 2 ? Math.PI * 0.75 : -Math.PI / 2
    const around = Array.from({ length: ring }, (_, i) => {
        const angle = tilt + (i * 2 * Math.PI) / ring
        return { x: Math.cos(angle) * (1 - r), y: Math.sin(angle) * (1 - r), r }
    })
    return count === 7 ? [{ x: 0, y: 0, r }, ...around] : around
}

type Props = { room: Room; people: Record<string, Person>; meId: string; size: number }

export function RoomAvatar({ room, people, meId, size }: Props) {
    if (room.photo) {
        return (
            <span className="avatar" style={{ width: size, height: size }} aria-hidden="true">
                <img src={room.photo} alt="" />
            </span>
        )
    }

    const members = room.memberIds.map((id) => people[id]).filter(Boolean)
    if (isDuo(room)) {
        const other = members.find((person) => person.id !== meId)
        if (other) return <Avatar person={other} size={size} />
    }
    if (members.length === 1) return <Avatar person={members[0]} size={size} />

    const extra = members.length > 7 ? members.length - 6 : 0
    const shown = extra ? members.slice(0, 6) : members
    const spots = cells(shown.length + (extra ? 1 : 0))

    return (
        <span className="comb" style={{ width: size, height: size }} aria-hidden="true">
            {spots.map((spot, i) => (
                <span
                    key={i}
                    className="comb-cell"
                    style={{
                        left: `${(spot.x - spot.r + 1) * 50}%`,
                        top: `${(spot.y - spot.r + 1) * 50}%`,
                        width: `${spot.r * 100}%`,
                        height: `${spot.r * 100}%`,
                    }}
                >
                    {shown[i] ? <Avatar person={shown[i]} /> : <span className="comb-more" style={{ fontSize: size * 0.15 }}>+{extra}</span>}
                </span>
            ))}
        </span>
    )
}
