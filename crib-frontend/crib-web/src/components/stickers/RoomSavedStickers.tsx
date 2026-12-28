import { useState } from 'react'
import { errorMessage } from '../../lib/api'
import { playStickerAudio, useActiveStickerKey } from '../../lib/stickers'
import type { Person, Room, Sticker } from '../../types'
import { DieCutSticker } from './DieCutSticker'
import './stickers.css'

export type RoomSavedStickersProps = {
    room: Room
    stickers: Sticker[]
    people: Record<string, Person>
    onUnsaveSticker: (stickerId: string, roomId: string) => Promise<void> | void
    onDeleteSticker: (stickerId: string) => Promise<void> | void
}

export function RoomSavedStickers({
    room,
    stickers,
    people,
    onUnsaveSticker,
    onDeleteSticker,
}: RoomSavedStickersProps) {
    const activeStickerKey = useActiveStickerKey()
    const [busyId, setBusyId] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)

    async function handleUnsave(stickerId: string) {
        setBusyId(stickerId)
        setError(null)
        try {
            await onUnsaveSticker(stickerId, room.id)
        } catch (err) {
            setError(errorMessage(err))
        } finally {
            setBusyId(null)
        }
    }

    async function handleDelete(stickerId: string) {
        setBusyId(stickerId)
        setError(null)
        try {
            await onDeleteSticker(stickerId)
        } catch (err) {
            setError(errorMessage(err))
        } finally {
            setBusyId(null)
        }
    }

    if (stickers.length === 0) {
        return (
            <section className="room-saved" aria-label={`Saved stickers in ${room.name}`}>
                {error && (
                    <p className="stickers-inline-error error" role="alert">
                        {error}
                    </p>
                )}
                <div className="room-saved-empty">
                    <p className="room-saved-empty-title">No stickers in {room.name} yet</p>
                    <p className="room-saved-empty-hint">
                        Open the Feed tab and save stickers to {room.name} so everyone here can stick them on CD cases.
                    </p>
                </div>
            </section>
        )
    }

    return (
        <section className="room-saved" aria-label={`Saved stickers in ${room.name}`}>
            <header className="memories-feed-header">
                <span className="memories-feed-title">
                    Stickers in {room.name} &middot; {stickers.length}
                </span>
            </header>

            {error && (
                <p className="stickers-inline-error error" role="alert">
                    {error}
                </p>
            )}

            <div className="stickers-grid">
                {stickers.map((sticker) => {
                    const speaker = sticker.speakerIds[0] ? people[sticker.speakerIds[0]] : undefined
                    const isBusy = busyId === sticker.id
                    return (
                        <div key={sticker.id} className="sticker-card">
                            <DieCutSticker
                                displayText={sticker.displayText}
                                type={sticker.type}
                                accentColor={sticker.accentColor}
                                speaker={speaker}
                                size="md"
                                playing={activeStickerKey === sticker.id}
                                onClick={() => playStickerAudio(sticker, sticker.id)}
                            />
                            <div className="sticker-card-actions">
                                <button
                                    type="button"
                                    className="memory-save-btn is-saved"
                                    disabled={isBusy}
                                    aria-label={`Remove ${sticker.displayText} from ${room.name}`}
                                    onClick={() => void handleUnsave(sticker.id)}
                                >
                                    <span className="memory-save-icon" aria-hidden="true">
                                        ✓
                                    </span>
                                    <span>Saved</span>
                                </button>
                                {sticker.canRejectOrDelete && (
                                    <button
                                        type="button"
                                        className="sticker-danger-btn"
                                        disabled={isBusy}
                                        onClick={() => void handleDelete(sticker.id)}
                                    >
                                        Delete
                                    </button>
                                )}
                            </div>
                        </div>
                    )
                })}
            </div>
        </section>
    )
}
