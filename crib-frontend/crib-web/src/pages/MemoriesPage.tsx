import { useEffect } from 'react'
import { Link } from 'react-router'
import { MemoriesGrid } from '../components/layout'
import { loadClips, play, setMemorySavedInRoom, useStore } from '../lib/store'
import type { Memory } from '../types'

export default function MemoriesPage() {
    const { memories, rooms, people, meId, nowPlaying, isPlaying } = useStore()

    useEffect(() => {
        void loadClips()
    }, [])

    function handleSelectMemory(memory: Memory, rect?: DOMRect) {
        const room = rooms.find((candidate) => candidate.id === memory.roomId)
        void play({
            id: memory.id,
            kind: 'memory',
            roomId: memory.roomId,
            title: memory.tagline,
            subtitle: room?.name,
            segments: memory.segments,
            turns: memory.turns,
            reactions: memory.reactions,
            transcriptOpen: false,
            x: rect ? rect.x + rect.width / 2 : 0,
            y: rect ? rect.y + rect.height / 2 : 0,
        })
    }

    return (
        <main className="memories">
            <h1>Memories</h1>
            {memories.length === 0 ? (
                <p className="notice">
                    Nothing here yet. The best bits of your voice notes and calls will show up here. Until then,{' '}
                    <Link to="/rooms">say something in a room</Link>.
                </p>
            ) : (
                <MemoriesGrid
                    memories={memories}
                    userId={meId}
                    rooms={rooms}
                    people={people}
                    meId={meId}
                    activeMemoryId={nowPlaying?.kind === 'memory' ? (nowPlaying.id ?? null) : null}
                    playing={isPlaying}
                    onSelectMemory={handleSelectMemory}
                    onSaveToRoom={(memoryId, roomId, saved) => void setMemorySavedInRoom(memoryId, roomId, saved)}
                />
            )}
        </main>
    )
}
