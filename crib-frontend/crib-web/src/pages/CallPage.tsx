import { Button } from '@progress/kendo-react-buttons'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'
import { errorMessage } from '../lib/api'
import { defaultBubble } from '../lib/bubbles'
import { clock } from '../lib/format'
import { loadClips, useStore } from '../lib/store'
import { useCall } from '../lib/useCall'
import type { Room } from '../types'

type EndState =
    | { phase: 'uploading'; clips: number[] }
    | { phase: 'done'; clips: number[]; uploaded: boolean }
    | { phase: 'error'; clips: number[]; message: string }

export default function CallPage() {
    const { roomId } = useParams()
    const { rooms } = useStore()
    const room = rooms.find((candidate) => candidate.id === roomId)
    const [ended, setEnded] = useState<EndState | null>(null)
    if (!room) return <main className="call"><p>This room doesn't exist. <Link to="/rooms">See your rooms</Link></p></main>
    if (ended) return <CallEnded room={room} state={ended} />
    return <Call room={room} onEnd={setEnded} />
}

function Call({ room, onEnd }: { room: Room; onEnd: (state: EndState) => void }) {
    const { people, meId } = useStore()
    const call = useCall(room)
    const [seconds, setSeconds] = useState(0)
    const [clips, setClips] = useState<number[]>([])
    const [leaving, setLeaving] = useState(false)
    const joinedAt = useRef(0)

    const running = call.status === 'live' || call.status === 'reconnecting'
    useEffect(() => {
        if (!running) return
        joinedAt.current ||= call.sessionStartedAt ? Date.parse(call.sessionStartedAt) : Date.now()
        const timer = setInterval(() => setSeconds(Math.max(0, Math.floor((Date.now() - joinedAt.current) / 1000))), 1000)
        return () => clearInterval(timer)
    }, [running, call.sessionStartedAt])

    async function hangUp() {
        setLeaving(true)
        onEnd({ phase: 'uploading', clips })
        try {
            const result = await call.finishAndUpload(clips)
            if (result.uploaded) void loadClips()
            onEnd({ phase: 'done', clips, uploaded: result.uploaded })
        } catch (err) {
            onEnd({ phase: 'error', clips, message: errorMessage(err) })
        }
    }

    return (
        <main className="call">
            <header>
                <h1>{room.name}</h1>
                <p role="status">
                    {call.status === 'connecting' && 'Connecting'}
                    {call.status === 'live' && 'On a call'}
                    {call.status === 'reconnecting' && 'Reconnecting'}
                    {running && <span className="call-time">{clock(seconds)}</span>}
                </p>
                {running && (
                    <p className="call-note">
                        {call.recording ? 'Recording your mic for AI clips (visible consent).' : 'Recording paused for your mic.'}{' '}
                        <button type="button" className="text-button" onClick={call.toggleRecordingConsent}>
                            {call.recordingConsent ? 'Stop recording me' : 'Allow recording'}
                        </button>
                    </p>
                )}
            </header>

            {call.status === 'failed' ? (
                <div className="call-failed">
                    <p role="alert">{call.error}</p>
                    <Button type="button" className="button clip" onClick={call.joinAgain}>Join again</Button>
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
                    {call.soundBlocked && (
                        <p className="call-note">
                            Your browser is keeping this page silent.
                            <Button type="button" className="button light" onClick={call.turnOnSound}>Turn on sound</Button>
                        </p>
                    )}
                    {call.micError && <p className="call-note" role="alert">{call.micError}</p>}
                    {call.status === 'live' && call.people.length === 1 && (
                        <p className="call-note">Only you so far. Anyone who opens {room.name} will see they can join.</p>
                    )}
                    <footer>
                        <Button type="button" className="button dark" aria-pressed={call.muted} disabled={call.status !== 'live' || call.micBusy || leaving} onClick={call.toggleMute}>
                            <Icon name={call.muted ? 'micOff' : 'mic'} /> {call.muted ? 'Unmute' : 'Mute'}
                        </Button>
                        <Button type="button" className="button clip" disabled={!running || leaving} onClick={() => setClips([...clips, seconds])}>
                            <Icon name="clip" /> Clip that
                        </Button>
                        <Button type="button" className="button leave" disabled={leaving} onClick={() => void hangUp()}>Leave</Button>
                    </footer>
                    <p className="call-clips" aria-live="polite">
                        {clips.length === 0
                            ? 'Crib will pick the best moments when the call ends. Tap "Clip that" to flag a specific moment.'
                            : `Marked ${clips.map(clock).join(', ')}`}
                    </p>
                </>
            )}
        </main>
    )
}

function CallEnded({ room, state }: { room: Room; state: EndState }) {
    return (
        <main className="call">
            <div className="call-failed">
                {state.phase === 'uploading' && (
                    <>
                        <h1>Saving your call track</h1>
                        <p>Uploading your audio so Crib can transcribe and pick the best clips...</p>
                    </>
                )}
                {state.phase === 'done' && (
                    <>
                        <h1>{state.uploaded ? 'Call saved' : 'Call ended'}</h1>
                        <p>
                            {state.uploaded
                                ? 'Crib is listening for the best moments (including anything you clipped). New clips will show up in Memories shortly.'
                                : 'Your mic was not recorded, so no audio was uploaded from this device.'}
                        </p>
                        <div className="field-row">
                            <Link to="/" className="button clip">Go to Memories</Link>
                            <Link to={`/rooms/${room.id}`} className="button dark">Back to {room.name}</Link>
                        </div>
                    </>
                )}
                {state.phase === 'error' && (
                    <>
                        <h1>Couldn't save your recording</h1>
                        <p role="alert">{state.message}</p>
                        <Link to={`/rooms/${room.id}`} className="button dark">Back to {room.name}</Link>
                    </>
                )}
            </div>
        </main>
    )
}
