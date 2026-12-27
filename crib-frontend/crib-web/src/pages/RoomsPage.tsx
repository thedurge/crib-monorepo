import { Button } from '@progress/kendo-react-buttons'
import { Input } from '@progress/kendo-react-inputs'
import { Label } from '@progress/kendo-react-labels'
import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router'
import { RoomAvatar } from '../components/RoomAvatar'
import { errorMessage } from '../lib/api'
import { clock, dayLabel, timeOfDay } from '../lib/format'
import { createRoom, isDuo, joinRoom, useStore } from '../lib/store'
import type { Room } from '../types'

export default function RoomsPage() {
    const { roomId } = useParams()
    const { rooms, notes } = useStore()
    const [adding, setAdding] = useState(false)

    const lastActive = (room: Room) =>
        notes.reduce((latest, note) => (note.roomId === room.id && note.createdAt > latest ? note.createdAt : latest), room.createdAt)
    const sorted = [...rooms].sort((a, b) => lastActive(b).localeCompare(lastActive(a)))
    const groups = sorted.filter((room) => !isDuo(room))
    const duos = sorted.filter(isDuo)

    return (
        <div className={`rooms ${roomId ? 'has-room' : ''}`}>
            <section className="room-list" aria-label="Your rooms">
                <header>
                    <h1>Rooms</h1>
                    <Button type="button" className="text-button" aria-expanded={adding} onClick={() => setAdding(!adding)}>
                        {adding ? 'Cancel' : 'New or join'}
                    </Button>
                </header>
                {adding && <AddRoom onDone={() => setAdding(false)} />}
                {rooms.length === 0 && !adding && (
                    <p className="notice">No rooms yet. Start one for your family, or join with a code someone sent you.</p>
                )}
                {groups.length > 0 && <ul>{groups.map((room) => <RoomLink key={room.id} room={room} />)}</ul>}
                {duos.length > 0 && (
                    <>
                        <h2>Duos</h2>
                        <ul>{duos.map((room) => <RoomLink key={room.id} room={room} />)}</ul>
                    </>
                )}
            </section>
            {roomId ? <Outlet key={roomId} /> : <p className="rooms-empty">Pick a room to hear what's been said.</p>}
        </div>
    )
}

function RoomLink({ room }: { room: Room }) {
    const { people, meId, notes, unheard, demo } = useStore()
    const location = useLocation()
    const demoSearch = demo || new URLSearchParams(location.search).get('demo') === '1' ? '?demo=1' : ''
    const inRoom = notes.filter((note) => note.roomId === room.id)
    const last = inRoom.at(-1)
    const fresh = inRoom.filter((note) => unheard.includes(note.id)).length
    const when = last && (dayLabel(last.createdAt) === 'Today' ? timeOfDay(last.createdAt) : dayLabel(last.createdAt))

    return (
        <li>
            <NavLink to={`/rooms/${room.id}${demoSearch}`} className="room-link">
                <RoomAvatar room={room} people={people} meId={meId} size={56} />
                <span className="room-link-text">
                    <strong>{room.name}</strong>
                    <span>
                        {last
                            ? `${last.senderId === meId ? 'You' : people[last.senderId].name}, ${clock(last.durationSec)}`
                            : 'Nothing said yet'}
                    </span>
                </span>
                <span className="room-link-side">
                    <span>{when}</span>
                    {fresh > 0 && <span className="count" aria-label={`${fresh} new`}>{fresh}</span>}
                </span>
            </NavLink>
        </li>
    )
}

function AddRoom({ onDone }: { onDone: () => void }) {
    const navigate = useNavigate()
    const location = useLocation()
    const { demo } = useStore()
    const demoSearch = demo || new URLSearchParams(location.search).get('demo') === '1' ? '?demo=1' : ''
    const [name, setName] = useState('')
    const [code, setCode] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)

    async function go(action: () => Promise<string>) {
        setBusy(true)
        setError(null)
        try {
            const id = await action()
            onDone()
            navigate(`/rooms/${id}${demoSearch}`)
        } catch (err) {
            setError(errorMessage(err))
            setBusy(false)
        }
    }

    return (
        <div className="add-room">
            <form onSubmit={(event) => { event.preventDefault(); void go(() => createRoom(name.trim())) }}>
                <Label editorId="room-name">Start a room</Label>
                <div className="field-row">
                    <Input id="room-name" value={name} onChange={(event) => setName(event.value)} validityStyles={false} placeholder="Name it" maxLength={80} pattern=".*\S.*" required />
                    <Button type="submit" className="button" disabled={busy}>Start</Button>
                </div>
            </form>
            <form onSubmit={(event) => { event.preventDefault(); void go(() => joinRoom(code)) }}>
                <Label editorId="room-code">Join with a code</Label>
                <div className="field-row">
                    <Input id="room-code" value={code} onChange={(event) => setCode(event.value)} validityStyles={false} placeholder="8 characters" maxLength={12} autoComplete="off" required />
                    <Button type="submit" className="button quiet" disabled={busy}>Join</Button>
                </div>
            </form>
            {error && <p className="error" role="alert">{error}</p>}
        </div>
    )
}
