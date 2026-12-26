import { Button } from '@progress/kendo-react-buttons'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'
import { NoteRow } from '../components/NoteRow'
import { PhotoPicker } from '../components/PhotoPicker'
import { RecordBar } from '../components/RecordBar'
import { RoomAvatar } from '../components/RoomAvatar'
import { errorMessage } from '../lib/api'
import { dayLabel, nameList } from '../lib/format'
import { createInvite, isDuo, loadNotes, refreshRoom, setRoomPhoto, useStore } from '../lib/store'
import { useWhoIsOnCall } from '../lib/useWhoIsOnCall'
import type { Invite, Room, VoiceNote } from '../types'

export default function RoomPage() {
    // The ":roomId" part of the address, as set up in App.tsx.
    const { roomId } = useParams()
    const { rooms, notes, people, meId, unheard, notesError } = useStore()
    const [replyToId, setReplyToId] = useState<string | null>(null)
    const [showDetails, setShowDetails] = useState(false)
    const scrollRef = useRef<HTMLDivElement>(null)
    const onCallIds = useWhoIsOnCall(roomId)

    const room = rooms.find((candidate) => candidate.id === roomId)
    const inRoom = notes.filter((note) => note.roomId === roomId)

    // Pick up what others have said, and any new names, pictures and bubbles,
    // when the room opens and on coming back to this tab.
    useEffect(() => {
        const refresh = () => {
            void loadNotes()
            if (roomId) void refreshRoom(roomId)
        }
        refresh()
        window.addEventListener('focus', refresh)
        return () => window.removeEventListener('focus', refresh)
    }, [roomId])

    // A transcript takes a few seconds. Look again while one is on its way, but not forever.
    const waiting = inRoom.some(
        (note) => note.status === 'pending' && Date.now() - Date.parse(note.createdAt) < 5 * 60_000,
    )
    useEffect(() => {
        if (!waiting) return
        const timer = setInterval(() => void loadNotes(), 6000)
        return () => clearInterval(timer)
    }, [waiting])

    // Start at the newest note, and follow along when one is sent.
    useEffect(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
    }, [inRoom.length])

    if (!room) {
        return (
            <main className="rooms-empty">
                <p>This room doesn't exist, or you're not in it. <Link to="/rooms">See your rooms</Link></p>
            </main>
        )
    }

    const withSender = (id?: string | null) => {
        const note = inRoom.find((candidate) => candidate.id === id)
        return note && { note, sender: people[note.senderId] }
    }
    const others = room.memberIds.filter((id) => id !== meId).map((id) => people[id].name)

    // Not me: right after I hang up, I can still be on the list for a moment.
    const onCall = onCallIds.filter((id) => id !== meId && people[id]).map((id) => people[id])
    const callNews = onCall.length > 0 && `${nameList(onCall.map((person) => person.name))} ${onCall.length === 1 ? 'is' : 'are'} on a call`

    const days: { label: string; notes: VoiceNote[] }[] = []
    for (const note of inRoom) {
        const label = dayLabel(note.createdAt)
        if (days.at(-1)?.label === label) days.at(-1)!.notes.push(note)
        else days.push({ label, notes: [note] })
    }

    return (
        <>
            <main className="room">
                <header className="room-head">
                    <Link to="/rooms" className="room-back" aria-label="All rooms"><Icon name="back" /></Link>
                    <RoomAvatar room={room} people={people} meId={meId} size={52} />
                    <div className="room-title">
                        <h1>{room.name}</h1>
                        {!isDuo(room) && <p>{others.length ? `You, ${nameList(others)}` : 'Only you so far'}</p>}
                    </div>
                    <Button type="button" className="text-button" aria-expanded={showDetails} onClick={() => setShowDetails(!showDetails)}>
                        Details
                    </Button>
                    <span className="sr-only" role="status">{callNews}</span>
                    <Link to={`/rooms/${room.id}/call`} className={callNews ? 'button' : 'button quiet'} title={callNews || undefined}>
                        {callNews ? (
                            <>
                                <span className="on-call">{onCall.slice(0, 3).map((person) => <Avatar key={person.id} person={person} size={26} />)}</span>
                                Join call
                            </>
                        ) : (
                            <><Icon name="phone" size={18} /> Call</>
                        )}
                    </Link>
                </header>

                <div className="notes" ref={scrollRef}>
                    {inRoom.length === 0 && !notesError && (
                        <p className="rooms-empty">Nobody has said anything here yet. Go first.</p>
                    )}
                    {days.map((day) => (
                        <section key={day.label}>
                            <h2 className="day">{day.label}</h2>
                            <ul>
                                {day.notes.map((note) => (
                                    <NoteRow
                                        key={note.id}
                                        note={note}
                                        sender={people[note.senderId]}
                                        mine={note.senderId === meId}
                                        unheard={unheard.includes(note.id)}
                                        repliedTo={withSender(note.replyToId)}
                                        onReply={() => setReplyToId(note.id)}
                                    />
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>

                {notesError && <p className="room-warning error" role="alert">{notesError}</p>}
                <RecordBar roomId={room.id} replyTo={withSender(replyToId) ?? null} onCancelReply={() => setReplyToId(null)} />
            </main>
            {showDetails && <RoomDetails room={room} onClose={() => setShowDetails(false)} />}
        </>
    )
}

function RoomDetails({ room, onClose }: { room: Room; onClose: () => void }) {
    const { people, meId } = useStore()
    const [invite, setInvite] = useState<Invite | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    async function invitePeople() {
        setBusy(true)
        setError(null)
        try {
            setInvite(await createInvite(room.id))
        } catch (err) {
            setError(errorMessage(err))
        }
        setBusy(false)
    }

    return (
        <aside className="details" aria-label="Room details">
            <Button type="button" className="details-close" onClick={onClose} aria-label="Close details"><Icon name="close" /></Button>
            <RoomAvatar room={room} people={people} meId={meId} size={168} />
            <PhotoPicker hasPhoto={Boolean(room.photo)} onChange={(photo) => setRoomPhoto(room.id, photo)} />

            <h2>Who's here</h2>
            <ul>
                {room.memberIds.map((id) => (
                    <li key={id}><Avatar person={people[id]} size={34} /> {people[id].name}{id === meId && ' (you)'}</li>
                ))}
            </ul>

            <Button type="button" className="button quiet" onClick={() => void invitePeople()} disabled={busy}>Invite someone</Button>
            {invite && (
                <p aria-live="polite">Share this code: <strong className="code">{invite.code}</strong> It works for 7 days.</p>
            )}
            {error && <p className="error" role="alert">{error}</p>}
        </aside>
    )
}
