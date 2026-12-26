import { Button } from '@progress/kendo-react-buttons'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'
import { defaultBubble } from '../lib/bubbles'
import { clock } from '../lib/format'
import { useStore } from '../lib/store'
import { useCall } from '../lib/useCall'
import type { Room } from '../types'

export default function CallPage() {
    const { roomId } = useParams()
    const { rooms } = useStore()
    const room = rooms.find((candidate) => candidate.id === roomId)
    if (!room) return <main className="call"><p>This room doesn't exist. <Link to="/rooms">See your rooms</Link></p></main>
    return <Call room={room} />
}

function Call({ room }: { room: Room }) {
    const navigate = useNavigate()
    const { people, meId } = useStore()
    const call = useCall(room, meId, (id) => people[id]?.name ?? 'Someone')
    const [seconds, setSeconds] = useState(0)
    // Seconds into the call where someone tapped "Clip that".
    const [clips, setClips] = useState<number[]>([])
    const [ended, setEnded] = useState(false)

    const running = call.status === 'live' && !ended
    useEffect(() => {
        if (!running) return
        const timer = setInterval(() => setSeconds((value) => value + 1), 1000)
        return () => clearInterval(timer)
    }, [running])

    function hangUp() {
        if (clips.length === 0) {
            navigate(`/rooms/${room.id}`)
            return
        }
        setEnded(true)
    }

    if (ended) return <CallEnded room={room} clips={clips} />

    return (
        <main className="call">
            <header>
                <h1>{room.name}</h1>
                <p role="status">
                    {call.status === 'connecting' && 'Connecting'}
                    {call.status === 'live' && 'On a call'}
                    {call.status === 'live' && <span className="call-time">{clock(seconds)}</span>}
                </p>
            </header>

            {call.status === 'failed' ? (
                <div className="call-failed">
                    <p role="alert">Couldn't start the call. {call.error}</p>
                    <Link to={`/rooms/${room.id}`} className="button light">Back to {room.name}</Link>
                </div>
            ) : (
                <>
                    <ul className="call-people">
                        {call.people.map((person) => (
                            <li key={person.id} className={person.speaking ? 'speaking' : undefined}>
                                <span className="call-face" style={{ borderColor: person.speaking ? people[person.id]?.bubble.fill : undefined }}>
                                    <Avatar person={people[person.id] ?? { id: person.id, name: person.name, bubble: defaultBubble(person.id) }} />
                                </span>
                                <span>
                                    {person.id === meId ? 'You' : person.name}
                                    {person.muted && <> <Icon name="micOff" size={16} /><span className="sr-only">muted</span></>}
                                </span>
                            </li>
                        ))}
                    </ul>
                    <footer>
                        <Button type="button" className="button dark" aria-pressed={call.muted} disabled={!running} onClick={() => void call.toggleMute()}>
                            <Icon name={call.muted ? 'micOff' : 'mic'} /> {call.muted ? 'Unmute' : 'Mute'}
                        </Button>
                        <Button type="button" className="button clip" disabled={!running} onClick={() => setClips([...clips, seconds])}>
                            <Icon name="clip" /> Clip that
                        </Button>
                        <Button type="button" className="button leave" onClick={hangUp}>Leave</Button>
                    </footer>
                    <p className="call-clips" aria-live="polite">
                        {clips.length === 0
                            ? 'Heard something worth keeping? Clip it.'
                            : `Marked ${clips.map(clock).join(', ')}`}
                    </p>
                </>
            )}
        </main>
    )
}

function CallEnded({ room, clips }: { room: Room; clips: number[] }) {
    return (
        <main className="call">
            <div className="call-failed">
                <h1>You marked {clips.length === 1 ? 'one moment' : `${clips.length} moments`}</h1>
                <p>Calls aren't being recorded yet, so these can't become memories. That part is still being built.</p>
                <Link to={`/rooms/${room.id}`} className="button dark">Back to {room.name}</Link>
            </div>
        </main>
    )
}
