import { Button } from '@progress/kendo-react-buttons'
import { useEffect } from 'react'
import { Link } from 'react-router'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'
import { clock, dayLabel, nameList } from '../lib/format'
import { loadClips, play, removeClip, useStore } from '../lib/store'
import type { Memory } from '../types'

export default function MemoriesPage() {
    const { memories } = useStore()

    useEffect(() => {
        void loadClips()
    }, [])

    return (
        <main className="memories">
            <h1>Memories</h1>
            {memories.length === 0 ? (
                <p className="notice">
                    Nothing here yet. The best bits of your voice notes and calls will show up here. Until then,{' '}
                    <Link to="/rooms">say something in a room</Link>.
                </p>
            ) : (
                <>
                    <ol>
                        {memories.map((memory) => <MemoryEntry key={memory.id} memory={memory} />)}
                    </ol>
                    <p className="memories-end">You're all caught up with your circle.</p>
                </>
            )}
        </main>
    )
}

function MemoryEntry({ memory }: { memory: Memory }) {
    const { people, rooms, meId } = useStore()
    const room = rooms.find((candidate) => candidate.id === memory.roomId)
    const speakers = [...new Set(memory.segments.map((segment) => segment.senderId))].map((id) => people[id]).filter(Boolean)
    const total = memory.segments.reduce((sum, segment) => sum + segment.durationSec, 0)
    const canDelete = memory.source === 'call' && memory.speakerIds?.includes(meId)

    return (
        <li className="memory">
            <p className="memory-when">
                <span>{memory.reason}</span>
                <time dateTime={memory.createdAt}>{dayLabel(memory.createdAt)}</time>
            </p>
            <div>
                <h2>{memory.tagline}</h2>
                <Button
                    type="button"
                    className="memory-play"
                    aria-label={`Play "${memory.tagline}", ${clock(total)}`}
                    onClick={(event) => {
                        const box = event.currentTarget.getBoundingClientRect()
                        void play({ title: memory.tagline, segments: memory.segments, x: box.x + 28, y: box.y + box.height / 2 })
                    }}
                >
                    <span className="round"><Icon name="play" /></span>
                    <span className="memory-strip" aria-hidden="true">
                        {memory.segments.map((segment) => (
                            <span key={segment.id} style={{ flexGrow: segment.durationSec }}>
                                <span className="wave" style={{ color: people[segment.senderId].bubble.fill }}>
                                    {segment.peaks.slice(0, segment.durationSec * 3).map((peak, i) => (
                                        <i key={i} style={{ height: `${Math.round(peak * 100)}%` }} />
                                    ))}
                                </span>
                                <Avatar person={people[segment.senderId]} size={26} />
                            </span>
                        ))}
                    </span>
                    <span className="memory-length">{clock(total)}</span>
                </Button>
                <p className="memory-who">
                    {nameList(speakers.map((person) => person.name))}
                    {room && <> in <Link to={`/rooms/${room.id}`}>{room.name}</Link></>}
                    {memory.source === 'call' ? ', from a call' : ''}
                    <span className="vibe">{memory.vibe}</span>
                    {canDelete && (
                        <>
                            {' '}
                            <button type="button" className="text-button" onClick={() => void removeClip(memory.id)}>
                                Delete
                            </button>
                        </>
                    )}
                </p>
            </div>
        </li>
    )
}
