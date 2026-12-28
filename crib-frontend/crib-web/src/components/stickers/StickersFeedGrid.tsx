import { useEffect, useState } from 'react'
import { errorMessage } from '../../lib/api'
import { playStickerAudio, useActiveStickerKey } from '../../lib/stickers'
import type { Person, Room, Sticker } from '../../types'
import { DieCutSticker } from './DieCutSticker'
import './stickers.css'

export type StickersFeedGridProps = {
    stickers: Sticker[]
    rooms: Room[]
    people: Record<string, Person>
    onSaveToRoom: (stickerId: string, roomId: string) => Promise<void> | void
    onUnsaveFromRoom: (stickerId: string, roomId: string) => Promise<void> | void
    onReject: (stickerId: string) => Promise<void> | void
    onDelete: (stickerId: string) => Promise<void> | void
}

export function StickersFeedGrid({
    stickers,
    rooms,
    people,
    onSaveToRoom,
    onUnsaveFromRoom,
    onReject,
    onDelete,
}: StickersFeedGridProps) {
    const activeStickerKey = useActiveStickerKey()
    const [openPickerId, setOpenPickerId] = useState<string | null>(null)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        if (!openPickerId) return

        const onPointerDown = (e: globalThis.PointerEvent) => {
            if (!(e.target instanceof Element) || !e.target.closest('.memory-save-wrap')) {
                setOpenPickerId(null)
            }
        }

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setOpenPickerId(null)
            }
        }

        document.addEventListener('pointerdown', onPointerDown)
        window.addEventListener('keydown', onKeyDown)
        return () => {
            document.removeEventListener('pointerdown', onPointerDown)
            window.removeEventListener('keydown', onKeyDown)
        }
    }, [openPickerId])

    if (stickers.length === 0) {
        return (
            <section className="stickers-section" aria-label="This week's stickers">
                <div className="stickers-section-head">
                    <h2 className="stickers-section-title">This week&apos;s stickers</h2>
                </div>
                {error && (
                    <p className="stickers-inline-error error" role="alert">
                        {error}
                    </p>
                )}
                <p className="memories-feed-empty">
                    No voice stickers yet. Catchphrases and laughs from your rooms will drop here each week.
                </p>
            </section>
        )
    }

    async function handleToggleRoom(sticker: Sticker, roomId: string) {
        setBusyId(sticker.id)
        setError(null)
        try {
            const isSaved = sticker.savedToRoomIds.includes(roomId)
            if (isSaved) await onUnsaveFromRoom(sticker.id, roomId)
            else await onSaveToRoom(sticker.id, roomId)
        } catch (err) {
            setError(errorMessage(err))
        } finally {
            setBusyId(null)
        }
    }

    async function handleReject(stickerId: string) {
        setBusyId(stickerId)
        setError(null)
        try {
            await onReject(stickerId)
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
            await onDelete(stickerId)
        } catch (err) {
            setError(errorMessage(err))
        } finally {
            setBusyId(null)
        }
    }

    return (
        <section className="stickers-section" aria-label="This week's stickers">
            <div className="stickers-section-head">
                <h2 className="stickers-section-title">This week&apos;s stickers</h2>
                <span className="stickers-section-sub">
                    Tap any sticker to hear it &middot; Save to a room to stick on CDs
                </span>
            </div>

            {error && (
                <p className="stickers-inline-error error" role="alert">
                    {error}
                </p>
            )}

            <div className="stickers-grid">
                {stickers.map((sticker) => {
                    const speaker = sticker.speakerIds[0] ? people[sticker.speakerIds[0]] : undefined
                    const isSavedAnywhere = sticker.savedToRoomIds.length > 0
                    const isPickerOpen = openPickerId === sticker.id
                    const isBusy = busyId === sticker.id

                    return (
                        <div key={sticker.id} className="sticker-card">
                            {sticker.status === 'pending' && (
                                <span className="sticker-card-badge">New drop</span>
                            )}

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
                                {rooms.length > 0 && (
                                    <div className="memory-save-wrap">
                                        <button
                                            type="button"
                                            className={`memory-save-btn${isSavedAnywhere ? ' is-saved' : ''}`}
                                            aria-expanded={isPickerOpen}
                                            disabled={isBusy}
                                            onClick={() =>
                                                setOpenPickerId(isPickerOpen ? null : sticker.id)
                                            }
                                        >
                                            <span className="memory-save-icon" aria-hidden="true">
                                                {isSavedAnywhere ? '✓' : '+'}
                                            </span>
                                            <span>{isSavedAnywhere ? 'Saved' : 'Save to room'}</span>
                                        </button>

                                        {isPickerOpen && (
                                            <div
                                                className="memory-save-picker"
                                                role="group"
                                                aria-label="Save sticker to room"
                                            >
                                                <div className="memory-save-picker-head">
                                                    <span>Save to room</span>
                                                    <button
                                                        type="button"
                                                        className="memory-save-picker-close"
                                                        aria-label="Close room picker"
                                                        onClick={() => setOpenPickerId(null)}
                                                    >
                                                        ×
                                                    </button>
                                                </div>
                                                <ul className="memory-save-picker-list">
                                                    {rooms.map((room) => {
                                                        const saved = sticker.savedToRoomIds.includes(
                                                            room.id,
                                                        )
                                                        return (
                                                            <li key={room.id}>
                                                                <button
                                                                    type="button"
                                                                    className={`memory-save-picker-item${saved ? ' is-saved' : ''}`}
                                                                    aria-pressed={saved}
                                                                    disabled={isBusy}
                                                                    onClick={() =>
                                                                        void handleToggleRoom(
                                                                            sticker,
                                                                            room.id,
                                                                        )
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
                                )}

                                {sticker.canRejectOrDelete && sticker.status === 'pending' && (
                                    <button
                                        type="button"
                                        className="sticker-danger-btn"
                                        disabled={isBusy}
                                        onClick={() => void handleReject(sticker.id)}
                                    >
                                        Reject
                                    </button>
                                )}

                                {sticker.canRejectOrDelete && sticker.status === 'approved' && (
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
