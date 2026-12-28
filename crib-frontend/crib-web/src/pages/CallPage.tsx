import { Button } from '@progress/kendo-react-buttons'
import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { CdDisc, getCdSkin } from '../components/cd'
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
    const { people, meId, cdSkin } = useStore()
    const skin = getCdSkin(cdSkin)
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
    const callById = new Map(call.people.map((person) => [person.id, person]))
    const spindleIds = Array.from(new Set([...room.memberIds, ...call.people.map((person) => person.id)]))
    const callStyle = {
        ...skin.vars,
        '--tint': backdrop,
    } as CSSProperties

    return (
        <main className={`call ${skin.className}`} style={callStyle}>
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
                        {call.recording ? 'Recording your mic for AI clips. ' : 'Recording paused for your mic. '}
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
                        {spindleIds.map((memberId) => {
                            const active = callById.get(memberId)
                            if (active) {
                                return (
                                    <ParticipantDisc
                                        key={memberId}
                                        person={people[memberId] ?? { id: memberId, name: active.name, bubble: defaultBubble(memberId) }}
                                        speaking={!!active.speaking}
                                        muted={!!active.muted}
                                        label={memberId === meId ? 'You' : active.name}
                                    />
                                )
                            }
                            const member = people[memberId]
                            const name = memberId === meId ? 'You' : (member?.name ?? 'Member')
                            return (
                                <li key={memberId} className="call-person is-empty">
                                    <span className="call-spindle" aria-hidden="true">
                                        <span className="call-spindle-ring" />
                                        <span className="call-spindle-hub" />
                                    </span>
                                    <span className="call-name">
                                        {name}
                                        <span className="sr-only"> (not on call)</span>
                                    </span>
                                </li>
                            )
                        })}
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
                            <span className="dock-btn-led" aria-hidden="true" />
                            <Icon name={call.muted ? 'micOff' : 'mic'} size={20} />
                            <span className="dock-btn-label">{call.muted ? 'MUTED' : 'MIC'}</span>
                        </Button>
                        <Button type="button" className="dock-btn clip" aria-label="Clip that" title="Clip that" disabled={!running || leaving} onClick={clipNow}>
                            <span className="dock-btn-led" aria-hidden="true" />
                            <Icon name="clip" size={20} />
                            <span className="dock-btn-label">CLIP</span>
                        </Button>
                        <Button type="button" className="dock-btn leave" disabled={leaving} onClick={() => void hangUp()}>
                            <span className="dock-btn-led" aria-hidden="true" />
                            <span className="dock-btn-label">LEAVE</span>
                        </Button>
                    </footer>
                </>
            )}
        </main>
    )
}

function CallEnded({ room, state }: { room: Room; state: EndState }) {
    const demoSearch = useLocation().search.includes('demo=1') ? '?demo=1' : ''
    const { cdSkin, people, meId } = useStore()
    const skin = getCdSkin(cdSkin)
    return (
        <main className={`call ended ${skin.className}`} style={{ ...skin.vars } as CSSProperties}>
            <div className="call-backdrop" aria-hidden="true" />
            <div className="call-failed call-ended-card">
                <CdDisc room={room} people={people} meId={meId} size={120} spinning={state.phase === 'uploading'} />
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
                                ? 'Crib is listening for the best moments (including anything you clipped). New clips will show up in Memories.'
                                : 'Your mic was not recorded, so no audio was uploaded from this device.'}
                        </p>
                        <div className="call-ended-actions">
                            <Link to={`/${demoSearch}`} className="dock-btn clip">
                                <span className="dock-btn-led" aria-hidden="true" />
                                <span className="dock-btn-label">Go to Memories</span>
                            </Link>
                            <Link to={`/rooms/${room.id}${demoSearch}`} className="dock-btn">
                                <span className="dock-btn-label">Back to {room.name}</span>
                            </Link>
                        </div>
                    </>
                )}
                {state.phase === 'error' && (
                    <>
                        <h1>Couldn't save your recording</h1>
                        <p role="alert">{state.message}</p>
                        <Link to={`/rooms/${room.id}${demoSearch}`} className="dock-btn">
                            <span className="dock-btn-label">Back to {room.name}</span>
                        </Link>
                    </>
                )}
            </div>
        </main>
    )
}
