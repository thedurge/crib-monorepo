import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PointerEvent } from 'react'
import { errorMessage } from '../../lib/api'
import { dayLabel, timeOfDay } from '../../lib/format'
import { playStickerAudio, stopStickerAudio, useActiveStickerKey } from '../../lib/stickers'
import type { Person, ReactionSticker, Room, Sticker } from '../../types'
import { CdDisc } from '../cd/CdDisc'
import { DieCutSticker } from './DieCutSticker'
import '../cd/cd.css'
import './stickers.css'

export type CdCaseInspectorModalProps = {
    open: boolean
    onClose: () => void
    variant: 'voice-note' | 'memory'
    title: string
    createdAt?: string
    sender?: Person
    room?: Room
    people: Record<string, Person>
    meId?: string
    reactions: ReactionSticker[]
    roomStickers: Sticker[]
    onAttachSticker?: (stickerId: string, side: 'front' | 'back') => Promise<void> | void
    onRemoveMySticker?: () => Promise<void> | void
}

function getFacingSide(rotY: number): 'front' | 'back' {
    const norm = ((rotY % 360) + 360) % 360
    return norm > 90 && norm < 270 ? 'back' : 'front'
}

function computeCaseScale(baseWidth: number, baseHeight: number): number {
    if (typeof window === 'undefined') return 2.8
    const availH = Math.max(260, window.innerHeight - 175)
    const availW = Math.max(240, window.innerWidth - 56)
    return Math.max(1.85, Math.min(availH / baseHeight, availW / baseWidth, 3.6))
}

export function CdCaseInspectorModal({
    open,
    onClose,
    variant,
    title,
    createdAt,
    sender,
    room,
    people,
    meId,
    reactions,
    roomStickers,
    onAttachSticker,
    onRemoveMySticker,
}: CdCaseInspectorModalProps) {
    // Match exact native width & height of normal view CdCase so zero text truncation mismatch can occur
    const baseWidth = variant === 'memory' ? 172 : 132
    const baseHeight = 180

    const activeStickerKey = useActiveStickerKey()
    const [rotY, setRotY] = useState(0)
    const [rotX, setRotX] = useState(0)
    const [isRotating, setIsRotating] = useState(false)
    const [dragOverCase, setDragOverCase] = useState(false)
    const [draggingMineId, setDraggingMineId] = useState<string | null>(null)
    const [inspectorError, setInspectorError] = useState<string | null>(null)
    const [caseScale, setCaseScale] = useState(() => computeCaseScale(baseWidth, baseHeight))
    const [pointerDrag, setPointerDrag] = useState<{
        displayText: string
        type: 'phrase' | 'laugh'
        accentColor: string | null
        speakerId?: string
        x: number
        y: number
    } | null>(null)

    const caseRef = useRef<HTMLDivElement | null>(null)
    const trayRef = useRef<HTMLDivElement | null>(null)
    const rotDragRef = useRef<{
        pointerId: number
        startX: number
        startY: number
        baseRotY: number
        baseRotX: number
        moved: boolean
        startedOutside: boolean
    } | null>(null)

    useEffect(() => {
        if (!open) return
        setRotY(0)
        setRotX(0)
        setInspectorError(null)
        setCaseScale(computeCaseScale(baseWidth, baseHeight))

        const onResize = () => setCaseScale(computeCaseScale(baseWidth, baseHeight))
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose()
        }
        window.addEventListener('resize', onResize)
        window.addEventListener('keydown', onKeyDown)
        return () => {
            window.removeEventListener('resize', onResize)
            window.removeEventListener('keydown', onKeyDown)
            stopStickerAudio()
        }
    }, [open, onClose, baseWidth, baseHeight])

    useEffect(() => {
        if (!inspectorError) return
        const timer = window.setTimeout(() => setInspectorError(null), 4500)
        return () => window.clearTimeout(timer)
    }, [inspectorError])

    if (!open) return null

    const day = createdAt ? dayLabel(createdAt) : ''
    const bottomText = createdAt
        ? variant === 'voice-note'
            ? day === 'Today'
                ? timeOfDay(createdAt)
                : day
            : day
        : ''

    const frontReactions = reactions.filter((r) => r.slotIndex < 6).slice(0, 6)
    const backReactions = reactions.filter((r) => r.slotIndex >= 6).slice(0, 6)
    const facingSide = getFacingSide(rotY)

    // Hide the sticker currently attached by me on THIS CD case from its tray
    const myAttachedStickerId = reactions.find((r) => r.isMine)?.stickerId ?? null
    const availableTrayStickers = myAttachedStickerId
        ? roomStickers.filter((s) => s.id !== myAttachedStickerId)
        : roomStickers

    async function handleAttach(stickerId: string) {
        if (!onAttachSticker) return
        setInspectorError(null)
        try {
            await onAttachSticker(stickerId, getFacingSide(rotY))
        } catch (err) {
            setInspectorError(errorMessage(err))
        }
    }

    async function handleRemoveMine() {
        if (!onRemoveMySticker) return
        setInspectorError(null)
        try {
            await onRemoveMySticker()
        } catch (err) {
            setInspectorError(errorMessage(err))
        }
    }

    // Holding & dragging anywhere on the screen (outside tray / my interactive sticker) rotates the CD case.
    // A simple click outside the CD case and tray closes the view.
    // On release after rotating, the case smoothly settles onto its front or back.
    function handleBackdropPointerDown(e: PointerEvent<HTMLDivElement>) {
        const target = e.target as HTMLElement
        if (target.closest('.cd-inspector-tray, .cd-inspector-clickable-slot, .cd-inspector-close, .cd-inspector-error')) {
            return
        }
        e.currentTarget.setPointerCapture(e.pointerId)
        const startedOutside = !target.closest('.cd-inspector-3d')
        rotDragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            baseRotY: rotY,
            baseRotX: rotX,
            moved: false,
            startedOutside,
        }
    }

    function handleBackdropPointerMove(e: PointerEvent<HTMLDivElement>) {
        const drag = rotDragRef.current
        if (!drag || drag.pointerId !== e.pointerId) return
        const dx = e.clientX - drag.startX
        const dy = e.clientY - drag.startY
        if (!drag.moved && Math.hypot(dx, dy) >= 6) {
            drag.moved = true
            setIsRotating(true)
        }
        if (drag.moved) {
            setRotY(drag.baseRotY + dx * 0.65)
            setRotX(Math.max(-20, Math.min(20, drag.baseRotX - dy * 0.22)))
        }
    }

    function handleBackdropPointerUp(e: PointerEvent<HTMLDivElement>) {
        const drag = rotDragRef.current
        if (!drag || drag.pointerId !== e.pointerId) return
        rotDragRef.current = null

        if (!drag.moved) {
            if (drag.startedOutside) onClose()
            return
        }

        // Smoothly settle to nearest front (0, 360...) or back (180, -180...)
        setIsRotating(false)
        setRotY((curr) => Math.round(curr / 180) * 180)
        setRotX(0)
    }

    // Dragging a sticker out of the tray and releasing anywhere outside the tray attaches it to the CD case.
    // Clicking it without dragging plays it.
    function handleTrayPointerDown(e: PointerEvent<HTMLDivElement>, sticker: Sticker) {
        if (e.pointerType === 'mouse' && e.button !== 0) return
        e.stopPropagation()

        const startX = e.clientX
        const startY = e.clientY
        let moved = false

        const isOutsideTray = (clientX: number, clientY: number) => {
            const rect = trayRef.current?.getBoundingClientRect()
            if (!rect) return true
            return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom
        }

        const onMove = (ev: globalThis.PointerEvent) => {
            if (!onAttachSticker) return
            const dx = ev.clientX - startX
            const dy = ev.clientY - startY
            if (!moved && Math.hypot(dx, dy) > 7) moved = true
            if (moved) {
                setPointerDrag({
                    displayText: sticker.displayText,
                    type: sticker.type,
                    accentColor: sticker.accentColor,
                    speakerId: sticker.speakerIds[0],
                    x: ev.clientX,
                    y: ev.clientY,
                })
                setDragOverCase(isOutsideTray(ev.clientX, ev.clientY))
            }
        }

        const cleanup = () => {
            window.removeEventListener('pointermove', onMove)
            window.removeEventListener('pointerup', onUp)
            window.removeEventListener('pointercancel', onCancel)
            setPointerDrag(null)
            setDragOverCase(false)
        }

        const onUp = (ev: globalThis.PointerEvent) => {
            const wasMoved = moved
            cleanup()
            if (!wasMoved) {
                playStickerAudio(sticker, `tray:${sticker.id}`)
                return
            }
            if (onAttachSticker && isOutsideTray(ev.clientX, ev.clientY)) {
                void handleAttach(sticker.id)
            }
        }

        const onCancel = () => {
            cleanup()
        }

        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
        window.addEventListener('pointercancel', onCancel)
    }

    // Clicking ANY sticker attached to the enlarged CD case plays it.
    // Dragging is only enabled on the sticker YOU attached (isMine), and releasing outside the CD case returns it to the tray.
    function handleAttachedStickerPointerDown(e: PointerEvent<HTMLDivElement>, reaction: ReactionSticker) {
        if (e.pointerType === 'mouse' && e.button !== 0) return
        e.stopPropagation()

        const startX = e.clientX
        const startY = e.clientY
        let moved = false
        const canDragRemove = Boolean(reaction.isMine && onRemoveMySticker)

        const isOutsideCase = (clientX: number, clientY: number) => {
            const rect = caseRef.current?.getBoundingClientRect()
            if (!rect) return true
            return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom
        }

        const onMove = (ev: globalThis.PointerEvent) => {
            const dx = ev.clientX - startX
            const dy = ev.clientY - startY
            if (!moved && Math.hypot(dx, dy) > 7) {
                moved = true
                if (canDragRemove) setDraggingMineId(reaction.id)
            }
            if (moved && canDragRemove) {
                setPointerDrag({
                    displayText: reaction.displayText,
                    type: reaction.type,
                    accentColor: reaction.accentColor,
                    speakerId: reaction.speakerIds[0],
                    x: ev.clientX,
                    y: ev.clientY,
                })
            }
        }

        const cleanup = () => {
            window.removeEventListener('pointermove', onMove)
            window.removeEventListener('pointerup', onUp)
            window.removeEventListener('pointercancel', onCancel)
            setPointerDrag(null)
            setDraggingMineId(null)
        }

        const onUp = (ev: globalThis.PointerEvent) => {
            const wasMoved = moved
            cleanup()
            if (!wasMoved) {
                playStickerAudio(reaction, `reaction:${reaction.id}`)
                return
            }
            if (canDragRemove && isOutsideCase(ev.clientX, ev.clientY)) {
                void handleRemoveMine()
            }
        }

        const onCancel = () => {
            cleanup()
        }

        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
        window.addEventListener('pointercancel', onCancel)
    }

    function renderStickers(list: ReactionSticker[]) {
        return list.map((reaction) => {
            const speaker = reaction.speakerIds[0] ? people[reaction.speakerIds[0]] : undefined
            const slot = reaction.slotIndex % 6
            const isBeingDragged = draggingMineId === reaction.id
            const reactionKey = `reaction:${reaction.id}`
            return (
                <div
                    key={reaction.id}
                    className={[
                        'cd-case-sticker-slot',
                        `cd-case-sticker-slot--${slot}`,
                        'cd-inspector-clickable-slot',
                        reaction.isMine ? 'cd-inspector-sticker-slot' : '',
                        isBeingDragged ? 'is-peeling' : '',
                    ]
                        .filter(Boolean)
                        .join(' ')}
                    onPointerDown={(e) => handleAttachedStickerPointerDown(e, reaction)}
                >
                    <DieCutSticker
                        displayText={reaction.displayText}
                        type={reaction.type}
                        accentColor={reaction.accentColor}
                        speaker={speaker}
                        size="sm"
                        isMine={reaction.isMine}
                        playing={activeStickerKey === reactionKey}
                        interactive={true}
                        draggable={reaction.isMine && Boolean(onRemoveMySticker)}
                        onClick={(e) => {
                            if (!e.detail) playStickerAudio(reaction, reactionKey)
                        }}
                    />
                </div>
            )
        })
    }

    const discElement =
        variant === 'voice-note' ? (
            <CdDisc person={sender} size={90} spinning={false} />
        ) : (
            <CdDisc room={room} people={people} meId={meId} size={90} spinning={false} />
        )

    const emptyTrayHint =
        myAttachedStickerId && roomStickers.length > 0
            ? 'Your sticker is on the case — drag it off to remove'
            : 'No stickers saved in this room yet'

    const modal = (
        <div
            className="cd-inspector-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`Inspect ${title} CD case`}
            onPointerDown={handleBackdropPointerDown}
            onPointerMove={handleBackdropPointerMove}
            onPointerUp={handleBackdropPointerUp}
            onPointerCancel={handleBackdropPointerUp}
        >
            <button
                type="button"
                className="cd-inspector-close"
                aria-label="Close CD case inspector"
                onClick={onClose}
            >
                ×
            </button>

            <div className="cd-inspector-layout">
                {/* Top: Enlarged exact-match 3D rotatable CD case */}
                <div className="cd-inspector-viewport">
                    <div
                        className="cd-inspector-scale-wrap"
                        style={{
                            width: `${baseWidth}px`,
                            height: `${baseHeight}px`,
                            transform: `scale(${caseScale})`,
                        }}
                    >
                        <div
                            ref={caseRef}
                            className={`cd-inspector-3d ${isRotating ? 'is-rotating' : ''} ${dragOverCase ? 'is-drop-target' : ''}`}
                            data-facing={facingSide}
                            style={{
                                width: `${baseWidth}px`,
                                height: `${baseHeight}px`,
                                transform: `rotateX(${rotX}deg) rotateY(${rotY}deg)`,
                            }}
                        >
                            {/* Front face: exact same .cd-case markup & .cd-case-stickers placement as normal view */}
                            <div className="cd-inspector-face cd-inspector-face--front cd-case">
                                <span className="cd-case-spine" aria-hidden="true" />
                                <span className="cd-case-lid">
                                    <span className="cd-case-glare" aria-hidden="true" />
                                    <span className="cd-torn-note cd-torn-note-top" title={title}>
                                        <span className="cd-torn-note-text">{title}</span>
                                    </span>
                                    {bottomText && (
                                        <span className="cd-torn-note cd-torn-note-bottom" title={bottomText}>
                                            <span className="cd-torn-note-text">{bottomText}</span>
                                        </span>
                                    )}
                                    <div className="cd-case-stickers">{renderStickers(frontReactions)}</div>
                                </span>
                                <span className="cd-case-tray">
                                    <span className="cd-case-tray-hub" aria-hidden="true" />
                                    <span className="cd-case-disc-slot">{discElement}</span>
                                </span>
                            </div>

                            {/* Back face: exact same .cd-case markup, NO torn notes */}
                            <div className="cd-inspector-face cd-inspector-face--back cd-case">
                                <span className="cd-case-spine" aria-hidden="true" />
                                <span className="cd-case-lid">
                                    <span className="cd-case-glare" aria-hidden="true" />
                                    <div className="cd-case-stickers">{renderStickers(backReactions)}</div>
                                </span>
                                <span className="cd-case-tray">
                                    <span className="cd-case-tray-hub" aria-hidden="true" />
                                    <span className="cd-case-disc-slot">{discElement}</span>
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {inspectorError && (
                    <p className="cd-inspector-error" role="alert">
                        {inspectorError}
                    </p>
                )}

                {/* Bottom: Sleek Sticker Tray */}
                <div ref={trayRef} className="cd-inspector-tray" aria-label="Sticker tray">
                    {availableTrayStickers.length === 0 ? (
                        <span className="cd-inspector-tray-empty">{emptyTrayHint}</span>
                    ) : (
                        availableTrayStickers.map((sticker) => {
                            const speaker = sticker.speakerIds[0] ? people[sticker.speakerIds[0]] : undefined
                            const trayKey = `tray:${sticker.id}`
                            return (
                                <div
                                    key={sticker.id}
                                    className="cd-inspector-tray-item"
                                    onPointerDown={(e) => handleTrayPointerDown(e, sticker)}
                                >
                                    <DieCutSticker
                                        displayText={sticker.displayText}
                                        type={sticker.type}
                                        accentColor={sticker.accentColor}
                                        speaker={speaker}
                                        size="md"
                                        playing={activeStickerKey === trayKey}
                                        draggable={Boolean(onAttachSticker)}
                                        onClick={(e) => {
                                            if (!e.detail) playStickerAudio(sticker, trayKey)
                                        }}
                                    />
                                </div>
                            )
                        })
                    )}
                </div>
            </div>

            {pointerDrag && (
                <div
                    className="cd-inspector-drag-ghost"
                    style={{ left: pointerDrag.x, top: pointerDrag.y }}
                    aria-hidden="true"
                >
                    <DieCutSticker
                        displayText={pointerDrag.displayText}
                        type={pointerDrag.type}
                        accentColor={pointerDrag.accentColor}
                        speaker={pointerDrag.speakerId ? people[pointerDrag.speakerId] : undefined}
                        size="lg"
                        interactive={false}
                    />
                </div>
            )}
        </div>
    )

    return createPortal(modal, document.body)
}
