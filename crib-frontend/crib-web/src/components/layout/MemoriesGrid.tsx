import { useMemo, useState } from 'react'
import type { Memory, Person, Room } from '../../types'
import { dayLabel } from '../../lib/format'
import { CdCase } from '../cd'
import {
    getDailyMemoriesFeed,
    getMergedSavedRoomIds,
    saveMemoryToRoom,
    unsaveMemoryFromRoom,
} from './dailyFeed'
import './layout.css'

export type MemoriesGridProps = {
    memories: Memory[]
    userId: string
    rooms: Room[]
    people: Record<string, Person>
    meId?: string
    activeMemoryId?: string | null
    playing?: boolean
    dateKey?: string
    limit?: number
    onSelectMemory: (memory: Memory, triggerRect?: DOMRect) => void
    onInspectMemory?: (memory: Memory) => void
    onSaveToRoom?: (memoryId: string, roomId: string, saved: boolean) => void
}

export function MemoriesGrid({
    memories,
    userId,
    rooms,
    people,
    meId,
    activeMemoryId,
    playing = false,
    dateKey,
    limit = 6,
    onSelectMemory,
    onInspectMemory,
    onSaveToRoom,
}: MemoriesGridProps) {
    const [openPickerMemoryId, setOpenPickerMemoryId] = useState<string | null>(null)
    // Bump counter to re-read localStorage after save/unsave mutations.
    const [savedVersion, setSavedVersion] = useState(0)

    const feed = useMemo(
        () => getDailyMemoriesFeed(memories, userId, dateKey, limit),
        [memories, userId, dateKey, limit],
    )

    const roomById = useMemo(() => {
        const map: Record<string, Room> = {}
        for (const r of rooms) map[r.id] = r
        return map
    }, [rooms])

    const savedByMemory = useMemo(() => {
        const map: Record<string, string[]> = {}
        for (const m of feed.items) {
            map[m.id] = getMergedSavedRoomIds(m)
        }
        return map
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [feed.items, savedVersion])

    function toggleSave(memoryId: string, roomId: string) {
        const current = savedByMemory[memoryId] ?? []
        const isSaved = current.includes(roomId)
        if (isSaved) {
            unsaveMemoryFromRoom(memoryId, roomId)
        } else {
            saveMemoryToRoom(memoryId, roomId)
        }
        setSavedVersion((v) => v + 1)
        onSaveToRoom?.(memoryId, roomId, !isSaved)
    }

    if (feed.totalPool === 0) {
        return (
            <section className="memories-feed" aria-label="Daily memories">
                <p className="memories-feed-empty">
                    No memories yet. Moments from your rooms and calls will appear here as CDs.
                </p>
            </section>
        )
    }

    return (
        <section className="memories-feed" aria-label="Daily memories">
            <header className="memories-feed-header">
                <span className="memories-feed-title">
                    Today&apos;s spin &middot; {feed.items.length} of {feed.totalPool}
                </span>
                <span className="memories-feed-refresh">{feed.refreshedLabel}</span>
            </header>

            <div className="memories-grid">
                {feed.items.map((memory) => {
                    const savedRoomIds = savedByMemory[memory.id] ?? []
                    const isSavedAnywhere = savedRoomIds.length > 0
                    const isPickerOpen = openPickerMemoryId === memory.id
                    const isActive = activeMemoryId === memory.id
                    const sourceRoom =
                        roomById[memory.roomId] ??
                        savedRoomIds.map((id) => roomById[id]).find(Boolean)

                    return (
                        <div key={memory.id} className="memories-grid-cell">
                            <CdCase
                                variant="memory"
                                topLabel={memory.tagline}
                                bottomLabel={dayLabel(memory.createdAt)}
                                room={sourceRoom}
                                people={people}
                                meId={meId}
                                active={isActive}
                                playing={isActive && playing}
                                reactions={memory.stickerReactions}
                                onLongPress={onInspectMemory ? () => onInspectMemory(memory) : undefined}
                                onClick={(e?: React.MouseEvent<HTMLElement>) => {
                                    const rect = e?.currentTarget?.getBoundingClientRect?.()
                                    onSelectMemory(memory, rect)
                                }}
                                actionSlot={
                                    rooms.length > 0 ? (
                                        <div
                                            className="memory-save-wrap"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            <button
                                                type="button"
                                                className={`memory-save-btn${isSavedAnywhere ? ' is-saved' : ''}`}
                                                aria-expanded={isPickerOpen}
                                                aria-label={
                                                    isSavedAnywhere
                                                        ? `Saved to ${savedRoomIds.length} room${savedRoomIds.length === 1 ? '' : 's'}`
                                                        : 'Save to room'
                                                }
                                                onClick={() =>
                                                    setOpenPickerMemoryId(isPickerOpen ? null : memory.id)
                                                }
                                            >
                                                <span className="memory-save-icon" aria-hidden="true">
                                                    {isSavedAnywhere ? '✓' : '+'}
                                                </span>
                                                <span>
                                                    {isSavedAnywhere ? 'Saved' : 'Save to room'}
                                                </span>
                                            </button>

                                            {isPickerOpen && (
                                                <div
                                                    className="memory-save-picker"
                                                    role="group"
                                                    aria-label="Save memory to room"
                                                >
                                                    <div className="memory-save-picker-head">
                                                        <span>Save to room</span>
                                                        <button
                                                            type="button"
                                                            className="memory-save-picker-close"
                                                            aria-label="Close room picker"
                                                            onClick={() => setOpenPickerMemoryId(null)}
                                                        >
                                                            ×
                                                        </button>
                                                    </div>
                                                    <ul className="memory-save-picker-list">
                                                        {rooms.map((room) => {
                                                            const saved = savedRoomIds.includes(room.id)
                                                            return (
                                                                <li key={room.id}>
                                                                    <button
                                                                        type="button"
                                                                        className={`memory-save-picker-item${saved ? ' is-saved' : ''}`}
                                                                        aria-pressed={saved}
                                                                        onClick={() =>
                                                                            toggleSave(memory.id, room.id)
                                                                        }
                                                                    >
                                                                        <span className="memory-save-picker-name">
                                                                            {room.name}
                                                                        </span>
                                                                        <span
                                                                            className="memory-save-picker-check"
                                                                            aria-hidden="true"
                                                                        >
                                                                            {saved ? '✓' : '+'}
                                                                        </span>
                                                                    </button>
                                                                </li>
                                                            )
                                                        })}
                                                    </ul>
                                                </div>
                                            )}
                                        </div>
                                    ) : null
                                }
                            />
                        </div>
                    )
                })}
            </div>
        </section>
    )
}
