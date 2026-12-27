import { Button } from '@progress/kendo-react-buttons'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { CdDisc } from '../components/cd'
import { ParticipantDisc } from '../components/call/ParticipantDisc'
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
    const demoSearch = useLocation().search.includes('demo=1') ? '?demo=1' : ''
    const { rooms } = useStore()
    const room = rooms.find((candidate) => candidate.id === roomId)
    const [ended, setEnded] = useState<EndState | null>(null)
    if (!room) return <main className="call"><p>This room doesn't exist. <Link to={`/rooms${demoSearch}`}>See your rooms</Link></p></main>
    if (ended) return <CallEnded room={room} state={ended} />
    return <Call room={room} onEnd={setEnded} />
}

function Call({ room, onEnd }: { room: Room; onEnd: (state: EndState) => void }) {
    const demoSearch = useLocation().search.includes('demo=1') ? '?demo=1' : ''
    const { people, meId } = useStore()
    const call = useCall(room)
    const [seconds, setSeconds] = useState(0)
    const [clips, setClips] = useState<number[]>([])
    const [leaving, setLeaving] = useState(false)
    const [toast, setToast] = useState<string | null>(null)
    const joinedAt = useRef(0)

    const running = call.status === 'live' || call.status === 'reconnecting'
    useEffect(() => {
        if (!running) return
        joinedAt.current ||= call.sessionStartedAt ? Date.parse(call.sessionStartedAt) : Date.now()
        const timer = setInterval(() => setSeconds(Math.max(0, Math.floor((Date.now() - joinedAt.current) / 1000))), 1000)
        return () => clearInterval(timer)
    }, [running, call.sessionStartedAt])

    useEffect(() => {
        if (!toast) return
        const t = setTimeout(() => setToast(null), 2200)
        return () => clearTimeout(t)
    }, [toast])

    function clipNow() {
        setClips([...clips, seconds])
        setToast(`Clipped at ${clock(seconds)}`)
    }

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

    const me = people[meId ?? '']
    const backdrop = me?.bubble.fill ?? '#2a5445'
    return (
        <main className="call" style={{ ['--tint' as string]: backdrop }}>
            <div className="call-backdrop" aria-hidden="true" />
            <header className="call-top">
                <h1>{room.name}</h1>
                <div className="call-pills">
                    <p role="status" className="call-pill">
                        {call.status === 'connecting' && 'Connecting'}
                        {call.status === 'live' && 'On a call'}
                        {call.status === 'reconnecting' && 'Reconnecting'}
                        {call.status === 'failed' && 'Disconnected'}
                        {running && <span className="call-time">{clock(seconds)}</span>}
                    </p>
                    {running && (
                        <p className={`call-pill rec${call.recording ? ' on' : ''}`}>
                            <span className="rec-dot" aria-hidden="true" />
                            {call.recording ? 'REC' : 'Not recording'}
                        </p>
                    )}
                </div>
                {running && (
                    <button type="button" className="call-consent" aria-pressed={call.recordingConsent} onClick={call.toggleRecordingConsent}>
                        {call.recording ? 'Recording your mic for AI clips (visible consent). ' : 'Recording paused for your mic. '}
                        <strong>{call.recordingConsent ? 'Stop recording me' : 'Allow recording'}</strong>
                    </button>
                )}
            </header>

            {call.status === 'failed' ? (
                <div className="call-failed">
                    <p role="alert">{call.error}</p>
                    <Button type="button" className="button clip" onClick={call.joinAgain}>Join again</Button>
                    <Link to={`/rooms/${room.id}${demoSearch}`} className="button light">Back to {room.name}</Link>
                </div>
            ) : (
                <>
                    <ul className="call-people">
                        {call.people.map((person) => (
                            <ParticipantDisc
                                key={person.id}
                                person={people[person.id] ?? { id: person.id, name: person.name, bubble: defaultBubble(person.id) }}
                                speaking={!!person.speaking}
                                muted={!!person.muted}
                                label={person.id === meId ? 'You' : person.name}
                            />
                        ))}
                    </ul>
                    <div className="call-messages">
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
                        <p className="call-clips" aria-live="polite">
                            {clips.length === 0
                                ? 'Crib will pick the best moments when the call ends. Tap the clip button to flag a specific moment.'
                                : `Marked ${clips.map(clock).join(', ')}`}
                        </p>
                    </div>
                    {toast && <div className="call-toast" role="status">{toast}</div>}
                    <footer className="call-dock">
                        <Button type="button" className="dock-btn" aria-label={call.muted ? 'Unmute' : 'Mute'} title={call.muted ? 'Unmute' : 'Mute'} aria-pressed={call.muted} disabled={call.status !== 'live' || call.micBusy || leaving} onClick={call.toggleMute}>
                            <Icon name={call.muted ? 'micOff' : 'mic'} size={24} />
                        </Button>
                        <Button type="button" className="dock-btn clip" aria-label="Clip that" title="Clip that" disabled={!running || leaving} onClick={clipNow}>
                            <Icon name="clip" size={24} />
                        </Button>
                        <Button type="button" className="dock-btn leave" disabled={leaving} onClick={() => void hangUp()}>Leave</Button>
                    </footer>
                </>
            )}
        </main>
    )
}

function CallEnded({ room, state }: { room: Room; state: EndState }) {
    const demoSearch = useLocation().search.includes('demo=1') ? '?demo=1' : ''
    return (
        <main className="call ended">
            <div className="call-backdrop" aria-hidden="true" />
            <div className="call-failed call-ended-card">
                <CdDisc room={room} size={120} spinning={state.phase === 'uploading'} />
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
                            <Link to={`/${demoSearch}`} className="button clip">Go to Memories</Link>
                            <Link to={`/rooms/${room.id}${demoSearch}`} className="button dark">Back to {room.name}</Link>
                        </div>
                    </>
                )}
                {state.phase === 'error' && (
                    <>
                        <h1>Couldn't save your recording</h1>
                        <p role="alert">{state.message}</p>
                        <Link to={`/rooms/${room.id}${demoSearch}`} className="button dark">Back to {room.name}</Link>
                    </>
                )}
            </div>
        </main>
    )
}
