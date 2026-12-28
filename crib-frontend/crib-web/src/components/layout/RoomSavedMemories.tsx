import { useMemo, useState } from 'react'
import type { Memory, Person, Room } from '../../types'
import { dayLabel } from '../../lib/format'
import { CdCase } from '../cd'
import { getSavedMemoryIds, unsaveMemoryFromRoom } from './dailyFeed'
import './layout.css'

export type RoomSavedMemoriesProps = {
    room: Room
    memories: Memory[]
    people: Record<string, Person>
    meId?: string
    activeMemoryId?: string | null
    playing?: boolean
    onSelectMemory: (memory: Memory, triggerRect?: DOMRect) => void
    onUnsaveMemory?: (memoryId: string, roomId: string) => void
    onInspectMemory?: (memory: Memory) => void
}

export function RoomSavedMemories({
    room,
    memories,
    people,
    meId,
    activeMemoryId,
    playing = false,
    onSelectMemory,
    onUnsaveMemory,
    onInspectMemory,
}: RoomSavedMemoriesProps) {
    const [version, setVersion] = useState(0)

    const savedMemories = useMemo(() => {
        const localIds = new Set(getSavedMemoryIds(room.id))
        return memories.filter(
            (m) => localIds.has(m.id) || (m.savedToRoomIds?.includes(room.id) ?? false),
        )
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [memories, room.id, version])

    function handleUnsave(memoryId: string) {
        unsaveMemoryFromRoom(memoryId, room.id)
        setVersion((v) => v + 1)
        onUnsaveMemory?.(memoryId, room.id)
    }

    if (savedMemories.length === 0) {
        return (
            <section className="room-saved" aria-label={`Saved memories in ${room.name}`}>
                <div className="room-saved-empty">
                    <p className="room-saved-empty-title">No saved memories in {room.name} yet</p>
                    <p className="room-saved-empty-hint">
                        Open the Memories tab and tap &ldquo;Save to room&rdquo; on any memory CD to
                        keep it here for everyone in this room.
                    </p>
                </div>
            </section>
        )
    }

    return (
        <section className="room-saved" aria-label={`Saved memories in ${room.name}`}>
            <header className="memories-feed-header">
                <span className="memories-feed-title">
                    Saved in {room.name} &middot; {savedMemories.length}
                </span>
            </header>

            <div className="memories-grid">
                {savedMemories.map((memory) => {
                    const isActive = activeMemoryId === memory.id
                    return (
                        <div key={memory.id} className="memories-grid-cell">
                            <CdCase
                                variant="memory"
                                topLabel={memory.tagline}
                                bottomLabel={dayLabel(memory.createdAt)}
                                room={room}
                                people={people}
                                meId={meId}
                                active={isActive}
                                playing={isActive && playing}
                                reactions={memory.stickerReactions}
                                onClick={(e?: React.MouseEvent<HTMLElement>) => {
                                    const rect = e?.currentTarget?.getBoundingClientRect?.()
                                    onSelectMemory(memory, rect)
                                }}
                                onLongPress={onInspectMemory ? () => onInspectMemory(memory) : undefined}
                                actionSlot={
                                    <div
                                        className="memory-save-wrap"
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <button
                                            type="button"
                                            className="memory-save-btn is-saved"
                                            aria-label={`Remove ${memory.tagline} from ${room.name}`}
                                            onClick={() => handleUnsave(memory.id)}
                                        >
                                            <span className="memory-save-icon" aria-hidden="true">
                                                ✓
                                            </span>
                                            <span>Saved</span>
                                        </button>
                                    </div>
                                }
                            />
                        </div>
                    )
                })}
            </div>
        </section>
    )
}
