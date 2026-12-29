import { Button } from '@progress/kendo-react-buttons'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'
import { NoteRow } from '../components/NoteRow'
import { PhotoPicker } from '../components/PhotoPicker'
import { RecordBar } from '../components/RecordBar'
import { RoomAvatar } from '../components/RoomAvatar'
import { RoomSearchPanel } from '../components/RoomSearchPanel'
import { RoomSavedMemories } from '../components/layout'
import { CdCaseInspectorModal, RoomSavedStickers } from '../components/stickers'
import { errorMessage } from '../lib/api'
import { dayLabel, nameList } from '../lib/format'
import type { RoomSearchResult } from '../lib/roomSearch'
import {
    attachMemorySticker,
    attachNoteSticker,
    createInvite,
    deleteStickerAction,
    leaveRoom,
    loadClips,
    loadRoomNotes,
    loadRoomStickers,
    markRoomRead,
    play,
    refreshRoom,
    removeMemorySticker,
    removeNoteSticker,
    setMemorySavedInRoom,
    setRoomPhoto,
    unsaveStickerFromRoomAction,
    useStore,
} from '../lib/store'
import { useWhoIsOnCall } from '../lib/useWhoIsOnCall'
import type { Invite, Memory, Room, VoiceNote } from '../types'

export default function RoomPage() {
    // The ":roomId" part of the address, as set up in App.tsx.
    const { roomId } = useParams()
    const location = useLocation()
    const { rooms, notes, roomPagination, memories, roomStickers, people, meId, unheard, nowPlaying, notesError, demo } = useStore()
    const demoSearch = demo || new URLSearchParams(location.search).get('demo') === '1' ? '?demo=1' : ''
    const [replyToId, setReplyToId] = useState<string | null>(null)
    const [showDetails, setShowDetails] = useState(false)
    const [searchOpen, setSearchOpen] = useState(false)
    const [jumpNoteId, setJumpNoteId] = useState<string | null>(null)
    const [inspectedTarget, setInspectedTarget] = useState<
        { kind: 'note'; id: string } | { kind: 'memory'; id: string } | null
    >(null)
    const scrollRef = useRef<HTMLDivElement>(null)
    const prevScrollHeightRef = useRef<number | null>(null)
    const lastNewestNoteIdRef = useRef<string | null>(null)
    const onCallIds = useWhoIsOnCall(roomId)

    const room = rooms.find((candidate) => candidate.id === roomId)
    const inRoom = notes.filter((note) => note.roomId === roomId)
    const pagination = roomId ? roomPagination[roomId] : undefined

    // Pick up what others have said (paginated), and any new names, pictures and bubbles,
    // when the room opens and on coming back to this tab.
    useEffect(() => {
        const refresh = () => {
            if (roomId) {
                void loadRoomNotes(roomId)
                void loadRoomStickers(roomId)
                void refreshRoom(roomId)
            }
            void loadClips()
        }
        refresh()
        window.addEventListener('focus', refresh)
        return () => window.removeEventListener('focus', refresh)
    }, [roomId])

    // Looking at the room is reading it. What was unread keeps its "New" label until it is played or I leave.
    const [newHere, setNewHere] = useState<string[]>([])
    const unreadHere = inRoom.filter((note) => unheard.includes(note.id)).map((note) => note.id).join()
    useEffect(() => {
        if (!roomId || !unreadHere) return
        const read = () => {
            if (document.hidden) return
            setNewHere((ids) => [...ids, ...unreadHere.split(',')])
            markRoomRead(roomId)
        }
        read()
        document.addEventListener('visibilitychange', read)
        return () => document.removeEventListener('visibilitychange', read)
    }, [roomId, unreadHere])
    const playingId = nowPlaying?.id
    useEffect(() => {
        if (playingId) setNewHere((ids) => ids.filter((id) => id !== playingId))
    }, [playingId])

    // A transcript takes a few seconds. Look again while one is on its way, but not forever.
    const waiting = inRoom.some(
        (note) => note.status === 'pending' && Date.now() - Date.parse(note.createdAt) < 5 * 60_000,
    )
    useEffect(() => {
        if (!waiting || !roomId) return
        const timer = setInterval(() => void loadRoomNotes(roomId), 6000)
        return () => clearInterval(timer)
    }, [waiting, roomId])

    // Start at the newest note, and follow along when a new note arrives at the bottom.
    // When older notes are prepended via pagination, preserve the user's scroll position.
    useEffect(() => {
        const el = scrollRef.current
        if (!el) return

        if (prevScrollHeightRef.current !== null) {
            const delta = el.scrollHeight - prevScrollHeightRef.current
            el.scrollTop += delta
            prevScrollHeightRef.current = null
            return
        }

        const newestId = inRoom.at(-1)?.id ?? null
        if (newestId !== lastNewestNoteIdRef.current) {
            lastNewestNoteIdRef.current = newestId
            el.scrollTo({ top: el.scrollHeight })
        }
    }, [inRoom])

    // Jump to a voice note after closing search results.
    useEffect(() => {
        if (searchOpen || !jumpNoteId) return
        const el = document.getElementById(`note-${jumpNoteId}`)
        if (!el) return
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.classList.add('note-jump-highlight')
        const timer = window.setTimeout(() => {
            el.classList.remove('note-jump-highlight')
            setJumpNoteId(null)
        }, 2200)
        return () => window.clearTimeout(timer)
    }, [searchOpen, jumpNoteId, inRoom])

    function handleSelectSearchResult(result: RoomSearchResult) {
        setSearchOpen(false)
        setJumpNoteId(result.id)
    }

    async function handleLoadOlder() {
        if (!roomId || !pagination?.nextBefore || pagination.loading) return
        const el = scrollRef.current
        prevScrollHeightRef.current = el ? el.scrollHeight : null
        await loadRoomNotes(roomId, { before: pagination.nextBefore })
    }

    if (!room) {
        return (
            <main className="rooms-empty">
                <p>This room doesn't exist, or you're not in it. <Link to={`/rooms${demoSearch}`}>See your rooms</Link></p>
            </main>
        )
    }

    const withSender = (id?: string | null) => {
        const note = inRoom.find((candidate) => candidate.id === id)
        return note && { note, sender: people[note.senderId] }
    }
    const others = room.memberIds.filter((id) => id !== meId).map((id) => people[id]?.name ?? 'Someone')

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
                    <Link to={`/rooms${demoSearch}`} className="room-back" aria-label="All rooms"><Icon name="back" /></Link>
                    <RoomAvatar room={room} people={people} meId={meId} size={44} />
                    <div className="room-title">
                        <h1>{room.name}</h1>
                        <p>{others.length ? `You, ${nameList(others)}` : 'Only you so far'}</p>
                    </div>
                    <Button
                        type="button"
                        className={`text-button room-search-btn ${searchOpen ? 'is-active' : ''}`}
                        aria-label={searchOpen ? 'Close search' : 'Search room'}
                        aria-expanded={searchOpen}
                        onClick={() => setSearchOpen((open) => !open)}
                        title="Search voice notes & memories"
                    >
                        <Icon name="search" size={18} />
                    </Button>
                    <Button type="button" className="text-button room-details-btn" aria-label="Details" aria-expanded={showDetails} onClick={() => setShowDetails(!showDetails)}>
                        <span className="btn-label">Details</span>
                        <span className="btn-icon" aria-hidden="true">⋯</span>
                    </Button>
                    <span className="sr-only" role="status">{callNews}</span>
                    <Link to={`/rooms/${room.id}/call${demoSearch}`} aria-label={callNews ? 'Join call' : 'Call'} className={callNews ? 'button room-call' : 'button quiet room-call'} title={callNews || undefined}>
                        {callNews ? (
                            <>
                                <span className="on-call">{onCall.slice(0, 3).map((person) => <Avatar key={person.id} person={person} size={26} />)}</span>
                                <span className="btn-label">Join call</span>
                                <span className="btn-icon" aria-hidden="true"><Icon name="phone" size={18} /></span>
                            </>
                        ) : (
                            <><Icon name="phone" size={18} /> <span className="btn-label">Call</span></>
                        )}
                    </Link>
                </header>

                {searchOpen ? (
                    <RoomSearchPanel
                        room={room}
                        people={people}
                        meId={meId}
                        onClose={() => setSearchOpen(false)}
                        onSelectResult={handleSelectSearchResult}
                    />
                ) : (
                    <>
                        <div className="notes" ref={scrollRef}>
                            {pagination?.hasMore && (
                                <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 0' }}>
                                    <Button
                                        type="button"
                                        className="button quiet"
                                        disabled={pagination.loading}
                                        onClick={() => void handleLoadOlder()}
                                    >
                                        {pagination.loading ? 'Loading...' : 'Load older notes'}
                                    </Button>
                                </div>
                            )}
                            {inRoom.length === 0 && !notesError && !pagination?.loading && (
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
                                                unheard={newHere.includes(note.id)}
                                                repliedTo={withSender(note.replyToId)}
                                                onReply={() => setReplyToId(note.id)}
                                                onInspect={() => setInspectedTarget({ kind: 'note', id: note.id })}
                                            />
                                        ))}
                                    </ul>
                                </section>
                            ))}
                        </div>

                        {notesError && <p className="room-warning error" role="alert">{notesError}</p>}
                        <RecordBar key={room.id} roomId={room.id} replyTo={withSender(replyToId) ?? null} onCancelReply={() => setReplyToId(null)} />
                    </>
                )}
            </main>
            {showDetails && (
                <RoomDetails
                    room={room}
                    demoSearch={demoSearch}
                    onClose={() => setShowDetails(false)}
                    onInspectMemory={(memory) => setInspectedTarget({ kind: 'memory', id: memory.id })}
                />
            )}
            {(() => {
                if (!inspectedTarget) return null
                const stickersInRoom = roomStickers[room.id] ?? []
                if (inspectedTarget.kind === 'note') {
                    const note = inRoom.find((n) => n.id === inspectedTarget.id)
                    if (!note) return null
                    const sender = people[note.senderId]
                    return (
                        <CdCaseInspectorModal
                            open
                            onClose={() => setInspectedTarget(null)}
                            variant="voice-note"
                            title={sender?.name ?? 'Voice note'}
                            createdAt={note.createdAt}
                            sender={sender}
                            people={people}
                            meId={meId}
                            reactions={note.stickerReactions ?? []}
                            roomStickers={stickersInRoom}
                            onAttachSticker={(stickerId, side) => attachNoteSticker(note.id, stickerId, room.id, side)}
                            onRemoveMySticker={() => removeNoteSticker(note.id)}
                        />
                    )
                }
                const memory = memories.find((m) => m.id === inspectedTarget.id)
                if (!memory) return null
                return (
                    <CdCaseInspectorModal
                        open
                        onClose={() => setInspectedTarget(null)}
                        variant="memory"
                        title={memory.tagline}
                        createdAt={memory.createdAt}
                        room={room}
                        people={people}
                        meId={meId}
                        reactions={memory.stickerReactions ?? []}
                        roomStickers={stickersInRoom}
                        onAttachSticker={(stickerId, side) => attachMemorySticker(memory.id, stickerId, room.id, side)}
                        onRemoveMySticker={() => removeMemorySticker(memory.id)}
                    />
                )
            })()}
        </>
    )
}

function RoomDetails({
    room,
    demoSearch,
    onClose,
    onInspectMemory,
}: {
    room: Room
    demoSearch: string
    onClose: () => void
    onInspectMemory: (memory: Memory) => void
}) {
    const navigate = useNavigate()
    const { people, meId, memories, roomStickers, nowPlaying, isPlaying } = useStore()
    const [invite, setInvite] = useState<Invite | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)
    const [confirmLeave, setConfirmLeave] = useState(false)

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

    async function handleLeaveRoom() {
        setBusy(true)
        setError(null)
        try {
            await leaveRoom(room.id)
            navigate(`/rooms${demoSearch}`)
        } catch (err) {
            setError(errorMessage(err))
            setBusy(false)
        }
    }

    return (
        <aside className="details" aria-label="Room details">
            <Button type="button" className="details-close" onClick={onClose} aria-label="Close details"><Icon name="close" /></Button>
            <RoomAvatar room={room} people={people} meId={meId} size={168} />
            <PhotoPicker hasPhoto={Boolean(room.photo)} onChange={(photo) => setRoomPhoto(room.id, photo)} />

            <h2>Who's here</h2>
            <ul>
                {room.memberIds.map((id) => (
                    <li key={id}><Avatar person={people[id]} size={34} /> {people[id]?.name ?? 'Someone'}{id === meId && ' (you)'}</li>
                ))}
            </ul>

            <Button type="button" className="button quiet" onClick={() => void invitePeople()} disabled={busy}>Add to room</Button>
            {invite && (
                <p aria-live="polite">Share this code: <strong className="code">{invite.code}</strong> It works for 7 days.</p>
            )}

            <h2>Memories</h2>
            <RoomSavedMemories
                room={room}
                memories={memories}
                people={people}
                meId={meId}
                activeMemoryId={nowPlaying?.kind === 'memory' ? (nowPlaying.id ?? null) : null}
                playing={isPlaying}
                onSelectMemory={(memory: Memory, rect?: DOMRect) => {
                    void play({
                        id: memory.id,
                        kind: 'memory',
                        roomId: memory.roomId,
                        title: memory.tagline,
                        subtitle: room.name,
                        segments: memory.segments,
                        turns: memory.turns,
                        reactions: memory.reactions,
                        transcriptOpen: false,
                        x: rect ? rect.x + rect.width / 2 : 0,
                        y: rect ? rect.y + rect.height / 2 : 0,
                    })
                }}
                onUnsaveMemory={(memoryId, roomId) => void setMemorySavedInRoom(memoryId, roomId, false)}
                onInspectMemory={onInspectMemory}
            />

            <h2>Stickers</h2>
            <RoomSavedStickers
                room={room}
                stickers={roomStickers[room.id] ?? []}
                people={people}
                onUnsaveSticker={(stickerId, roomId) => unsaveStickerFromRoomAction(stickerId, roomId)}
                onDeleteSticker={(stickerId) => deleteStickerAction(stickerId)}
            />

            <div style={{ marginTop: 16 }}>
                {confirmLeave ? (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span>Leave this room?</span>
                        <Button type="button" className="button" onClick={() => void handleLeaveRoom()} disabled={busy}>
                            Yes, leave
                        </Button>
                        <Button type="button" className="button quiet" onClick={() => setConfirmLeave(false)} disabled={busy}>
                            Cancel
                        </Button>
                    </div>
                ) : (
                    <Button type="button" className="button quiet" onClick={() => setConfirmLeave(true)} disabled={busy}>
                        Leave room
                    </Button>
                )}
            </div>

            {error && <p className="error" role="alert">{error}</p>}
        </aside>
    )
}
