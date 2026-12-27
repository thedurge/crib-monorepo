import type { Person, Room } from '../types'
import { RoomDiscArt } from './cd'

type Props = { room: Room; people: Record<string, Person>; meId: string; size: number }

export function RoomAvatar({ room, people, meId, size }: Props) {
    return (
        <span
            className="avatar room-avatar-disc"
            style={{ width: size, height: size, overflow: 'hidden', borderRadius: '50%', display: 'inline-flex', flexShrink: 0 }}
            aria-hidden="true"
        >
            <RoomDiscArt room={room} people={people} meId={meId} size={size} />
        </span>
    )
}
