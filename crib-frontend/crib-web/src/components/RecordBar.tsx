import { Button } from '@progress/kendo-react-buttons'
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../lib/api'
import { clock } from '../lib/format'
import { sendNote, useStore } from '../lib/store'
import { type Recording, useRecorder } from '../lib/useRecorder'
import type { Person, VoiceNote } from '../types'
import { CdDisc, getCdSkin } from './cd'
import { Icon } from './Icon'

type Props = {
    roomId: string
    replyTo: { note: VoiceNote; sender: Person } | null
    onCancelReply: () => void
}

type BurnPhase = 'idle' | 'starting' | 'burning' | 'stamping' | 'flying' | 'scrapping'

const MAX_SECONDS = 30
const SCRAP_THRESHOLD_PX = 78
const RING_RADIUS = 64
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS
const MIN_DURATION_SEC = 0.35

export function RecordBar({ roomId, replyTo, onCancelReply }: Props) {
    const { people, meId, cdSkin } = useStore()
    const me = people[meId]
    const skin = getCdSkin(cdSkin)

    const [phase, setPhase] = useState<BurnPhase>('idle')
    const [drag, setDrag] = useState({ x: 0, y: 0 })
    const [isScrap, setIsScrap] = useState(false)
    const [stampedDuration, setStampedDuration] = useState(0)
    const [sendError, setSendError] = useState<string | null>(null)

    const holdingRef = useRef(false)
    const startPointRef = useRef<{ x: number; y: number } | null>(null)
    const isScrapRef = useRef(false)
    const finalizingRef = useRef(false)
    const timersRef = useRef<number[]>([])
    const replyToRef = useRef(replyTo)
    replyToRef.current = replyTo

    function clearTimers() {
        timersRef.current.forEach((id) => window.clearTimeout(id))
        timersRef.current = []
    }

    useEffect(() => {
        return () => clearTimers()
    }, [])

    function queueTimer(fn: () => void, ms: number) {
        const id = window.setTimeout(fn, ms)
        timersRef.current.push(id)
    }

    async function completeBurn(recording: Recording | null) {
        if (finalizingRef.current) return
        finalizingRef.current = true
        holdingRef.current = false
        startPointRef.current = null
        setDrag({ x: 0, y: 0 })
        setIsScrap(false)
        isScrapRef.current = false

        if (!recording || recording.durationSec < MIN_DURATION_SEC) {
            recorder.reset(Boolean(recording))
            setPhase('idle')
            finalizingRef.current = false
            return
        }

        setStampedDuration(recording.durationSec)
        setPhase('stamping')
        setSendError(null)

        const currentReplyToId = replyToRef.current?.note.id
        const uploadPromise = sendNote({
            roomId,
            ...recording,
            replyToId: currentReplyToId,
        })

        // Pause briefly so the user sees the pfp and torn labels snap onto the disc.
        queueTimer(() => {
            setPhase('flying')
        }, 420)

        try {
            await uploadPromise
            queueTimer(() => {
                recorder.reset(false)
                setPhase('idle')
                finalizingRef.current = false
                onCancelReply()
            }, 960)
        } catch (err) {
            clearTimers()
            setSendError(errorMessage(err))
            recorder.reset(true)
            setPhase('idle')
            finalizingRef.current = false
        }
    }

    function scrapBurn() {
        if (finalizingRef.current) return
        finalizingRef.current = true
        holdingRef.current = false
        startPointRef.current = null
        recorder.reset(true)
        setPhase('scrapping')
        queueTimer(() => {
            setDrag({ x: 0, y: 0 })
            setIsScrap(false)
            isScrapRef.current = false
            setPhase('idle')
            finalizingRef.current = false
        }, 340)
    }

    const recorder = useRecorder({
        maxSeconds: MAX_SECONDS,
        onAutoStop: (recording) => {
            if (!holdingRef.current) return
            if (isScrapRef.current) {
                scrapBurn()
            } else {
                void completeBurn(recording)
            }
        },
    })

    async function handlePointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
        if (event.button !== 0 || phase !== 'idle' || finalizingRef.current) return
        event.preventDefault()
        setSendError(null)
        holdingRef.current = true
        startPointRef.current = { x: event.clientX, y: event.clientY }
        isScrapRef.current = false
        setIsScrap(false)
        setDrag({ x: 0, y: 0 })
        setPhase('starting')

        try {
            event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
            // Pointer capture may fail on synthetic events.
        }

        const started = await recorder.start()
        if (!started) {
            holdingRef.current = false
            startPointRef.current = null
            setPhase('idle')
            return
        }

        if (!holdingRef.current) {
            recorder.reset(true)
            setPhase('idle')
            return
        }

        setPhase('burning')
    }

    function handlePointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
        if (!holdingRef.current || !startPointRef.current) return
        if (phase !== 'burning' && phase !== 'starting') return

        const dx = event.clientX - startPointRef.current.x
        const dy = event.clientY - startPointRef.current.y
        const distance = Math.hypot(dx, dy)
        const scrapping = distance >= SCRAP_THRESHOLD_PX

        isScrapRef.current = scrapping
        setIsScrap(scrapping)

        // Dampen drag visually so the burner feels tethered to the thumb.
        const maxOffset = 72
        const clampedX = Math.max(-maxOffset, Math.min(maxOffset, dx * 0.48))
        const clampedY = Math.max(-44, Math.min(20, dy * 0.35))
        setDrag({ x: clampedX, y: clampedY })
    }

    async function handlePointerUpOrCancel(event: ReactPointerEvent<HTMLButtonElement>) {
        if (!holdingRef.current) return
        holdingRef.current = false

        try {
            event.currentTarget.releasePointerCapture(event.pointerId)
        } catch {
            // Ignore if not captured.
        }

        if (phase === 'starting') {
            recorder.reset(true)
            startPointRef.current = null
            setDrag({ x: 0, y: 0 })
            setIsScrap(false)
            isScrapRef.current = false
            setPhase('idle')
            return
        }

        if (phase !== 'burning') return

        if (isScrapRef.current) {
            scrapBurn()
            return
        }

        const recording = await recorder.stop()
        await completeBurn(recording)
    }

    const progress = Math.min(1, recorder.seconds / MAX_SECONDS)
    const dashOffset = RING_CIRCUMFERENCE * (1 - progress)
    const showBurner = phase !== 'idle'
    const isFinished = phase === 'stamping' || phase === 'flying'

    const stageStyle = {
        ...skin.vars,
        '--voice-level': String(phase === 'burning' ? recorder.level : 0),
        '--drag-x': `${drag.x}px`,
        '--drag-y': `${drag.y}px`,
        '--drag-rot': `${(drag.x / 72) * -8}deg`,
    } as CSSProperties

    const statusLabel =
        phase === 'starting'
            ? 'Opening mic…'
            : phase === 'scrapping' || isScrap
              ? 'Scrapping disc'
              : phase === 'stamping'
                ? 'Stamped!'
                : phase === 'flying'
                  ? 'Sending to room'
                  : 'Burning CD'

    return (
        <div className="cd-burn-bar">
            {recorder.error && <p className="error" role="alert">{recorder.error}</p>}
            {sendError && <p className="error" role="alert">{sendError}</p>}

            {replyTo && (
                <p className="record-reply">
                    <Icon name="reply" size={16} />
                    Replying to {replyTo.sender.name}
                    <Button type="button" className="text-button" onClick={onCancelReply}>Cancel</Button>
                </p>
            )}

            {showBurner && (
                <div
                    className={`cd-burn-stage ${isScrap ? 'is-scrap' : ''} ${phase === 'scrapping' ? 'is-scrapping' : ''} ${phase === 'stamping' ? 'is-stamping' : ''} ${phase === 'flying' ? 'is-flying' : ''}`}
                    style={stageStyle}
                    aria-live="polite"
                >
                    <div className="cd-burn-header">
                        <span className="cd-burn-status">
                            <span className="cd-burn-led" aria-hidden="true" />
                            <span>{statusLabel}</span>
                        </span>
                        <span className="cd-burn-timer" role="timer">
                            {clock(isFinished ? stampedDuration : recorder.seconds)}
                            <span className="cd-burn-timer-max"> / {clock(MAX_SECONDS)}</span>
                        </span>
                    </div>

                    <div className="cd-burn-well" aria-hidden="true">
                        <span className="cd-burn-voice-halo" />

                        <svg className="cd-burn-ring" viewBox="0 0 138 138">
                            <circle className="cd-burn-ring-track" cx="69" cy="69" r={RING_RADIUS} />
                            <circle
                                className="cd-burn-ring-fill"
                                cx="69"
                                cy="69"
                                r={RING_RADIUS}
                                strokeDasharray={RING_CIRCUMFERENCE}
                                strokeDashoffset={dashOffset}
                            />
                        </svg>

                        <div
                            className={`cd-burn-disc-pack ${phase === 'stamping' ? 'is-stamping' : ''} ${phase === 'flying' ? 'is-flying' : ''}`}
                        >
                            {isFinished && me?.name && (
                                <span className="cd-torn-note cd-torn-note-top cd-burn-label-top">
                                    <span className="cd-torn-note-text">{me.name}</span>
                                </span>
                            )}

                            <span className="cd-burn-disc-shell">
                                {isFinished ? (
                                    <CdDisc person={me} size={94} spinning={false} />
                                ) : (
                                    <CdDisc
                                        size={94}
                                        spinning={phase === 'burning'}
                                        className="cd-burn-disc-blank"
                                    />
                                )}
                            </span>

                            {isFinished && (
                                <span className="cd-torn-note cd-torn-note-bottom cd-burn-label-bottom">
                                    <span className="cd-torn-note-text">{clock(stampedDuration)}</span>
                                </span>
                            )}
                        </div>
                    </div>

                    {phase === 'burning' && (
                        <span className={`cd-burn-hint ${isScrap ? 'is-scrap' : ''}`}>
                            {isScrap ? (
                                <>
                                    <Icon name="close" size={14} /> Release to scrap
                                </>
                            ) : (
                                <>← Slide away to scrap • Release to send</>
                            )}
                        </span>
                    )}
                </div>
            )}

            <div className="cd-burn-trigger-row">
                <button
                    type="button"
                    className={`cd-burn-mic-btn ${phase === 'burning' || phase === 'starting' ? 'is-holding' : ''} ${isScrap ? 'is-scrap' : ''}`}
                    onPointerDown={(event) => void handlePointerDown(event)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={(event) => void handlePointerUpOrCancel(event)}
                    onPointerCancel={(event) => void handlePointerUpOrCancel(event)}
                    onContextMenu={(event) => event.preventDefault()}
                    disabled={phase === 'stamping' || phase === 'flying' || phase === 'scrapping'}
                    aria-label={isScrap ? 'Release to scrap' : 'Hold to burn a CD voice note'}
                >
                    <Icon name={isScrap ? 'close' : 'mic'} size={24} />
                </button>
            </div>
        </div>
    )
}
