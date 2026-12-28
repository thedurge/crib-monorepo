import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { MemoriesGrid } from '../components/layout'
import { CdCaseInspectorModal, StickersFeedGrid } from '../components/stickers'
import {
    attachMemorySticker,
    deleteStickerAction,
    loadClips,
    loadRoomStickers,
    loadStickerFeed,
    play,
    rejectStickerAction,
    removeMemorySticker,
    saveStickerToRoomAction,
    setMemorySavedInRoom,
    unsaveStickerFromRoomAction,
    useStore,
} from '../lib/store'
import type { Memory } from '../types'

export default function MemoriesPage() {
    const { memories, stickerFeed, roomStickers, rooms, people, meId, nowPlaying, isPlaying } = useStore()
    const [inspectedMemoryId, setInspectedMemoryId] = useState<string | null>(null)

    useEffect(() => {
        void loadClips()
        void loadStickerFeed()
    }, [])

    const inspectedMemory = inspectedMemoryId
        ? memories.find((m) => m.id === inspectedMemoryId) ?? null
        : null

    useEffect(() => {
        if (inspectedMemory?.roomId) {
            void loadRoomStickers(inspectedMemory.roomId)
        }
    }, [inspectedMemory?.roomId])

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

            <section aria-label="Memories">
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
                        onInspectMemory={(memory) => setInspectedMemoryId(memory.id)}
                        onSaveToRoom={(memoryId, roomId, saved) => void setMemorySavedInRoom(memoryId, roomId, saved)}
                    />
                )}
            </section>

            <StickersFeedGrid
                stickers={stickerFeed}
                rooms={rooms}
                people={people}
                onSaveToRoom={(stickerId, roomId) => saveStickerToRoomAction(stickerId, roomId)}
                onUnsaveFromRoom={(stickerId, roomId) => unsaveStickerFromRoomAction(stickerId, roomId)}
                onReject={(stickerId) => rejectStickerAction(stickerId)}
                onDelete={(stickerId) => deleteStickerAction(stickerId)}
            />

            {inspectedMemory && (() => {
                const sourceRoom = rooms.find((r) => r.id === inspectedMemory.roomId)
                const stickersInRoom = roomStickers[inspectedMemory.roomId] ?? []
                return (
                    <CdCaseInspectorModal
                        open
                        onClose={() => setInspectedMemoryId(null)}
                        variant="memory"
                        title={inspectedMemory.tagline}
                        createdAt={inspectedMemory.createdAt}
                        room={sourceRoom}
                        people={people}
                        meId={meId}
                        reactions={inspectedMemory.stickerReactions ?? []}
                        roomStickers={stickersInRoom}
                        onAttachSticker={
                            sourceRoom
                                ? (stickerId, side) =>
                                      attachMemorySticker(inspectedMemory.id, stickerId, sourceRoom.id, side)
                                : undefined
                        }
                        onRemoveMySticker={() => removeMemorySticker(inspectedMemory.id)}
                    />
                )
            })()}
        </main>
    )
}
