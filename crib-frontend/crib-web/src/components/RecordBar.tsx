import { Button } from '@progress/kendo-react-buttons'
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { errorMessage } from '../lib/api'
import { clock, timeOfDay } from '../lib/format'
import { sendNote, useStore } from '../lib/store'
import { type Recording, useRecorder } from '../lib/useRecorder'
import type { Person, VoiceNote } from '../types'
import { CdCase, CdDisc, getCdSkin } from './cd'
import { Icon } from './Icon'

type Props = {
    roomId: string
    replyTo: { note: VoiceNote; sender: Person } | null
    onCancelReply: () => void
}

type BurnPhase = 'idle' | 'starting' | 'burning' | 'stamping' | 'flying' | 'scrapping'

const MAX_SECONDS = 30
const LIFT_PX = 28
const TRAVEL_MS = 760

type Traveller = { from: DOMRect; dx: number; dy: number }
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

    const trashRef = useRef<HTMLDivElement>(null)
    const wellRef = useRef<HTMLDivElement>(null)
    const caseRef = useRef<HTMLDivElement>(null)
    const [caseVec, setCaseVec] = useState({ x: 210, y: 60 })
    const [isPack, setIsPack] = useState(false)
    const [traveller, setTraveller] = useState<Traveller | null>(null)
    const [lidShut, setLidShut] = useState(false)
    const [startedAtLabel, setStartedAtLabel] = useState('')
    const [thrown, setThrown] = useState(false)
    const [dragScale, setDragScale] = useState(1)
    const isPackRef = useRef(false)
    const [trashVec, setTrashVec] = useState({ x: -150, y: 60 })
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
        setIsScrap(false)
        isScrapRef.current = false
        setIsPack(false)
        isPackRef.current = false

        if (!recording || recording.durationSec < MIN_DURATION_SEC) {
            recorder.reset(Boolean(recording))
            setDrag({ x: 0, y: 0 }); setDragScale(1)
            setPhase('idle')
            finalizingRef.current = false
            return
        }

        setStampedDuration(recording.durationSec)
        setSendError(null)

        // Aim the disc at the (lifted) top case.
        const alreadyLifted = Boolean(caseRef.current?.classList.contains('is-lifted'))
        const slot = caseRef.current?.querySelector('.cd-case-disc-slot')?.getBoundingClientRect()
        const w = wellRef.current?.getBoundingClientRect()
        if (slot && w) {
            setCaseVec({
                x: slot.left + slot.width / 2 - (w.left + w.width / 2),
                y: slot.top + slot.height / 2 - (alreadyLifted ? 0 : LIFT_PX) - (w.top + w.height / 2),
            })
        }
        setLidShut(false)
        document.documentElement.classList.add('cd-sending')
        setPhase('stamping')

        const startedAt = performance.now()
        const currentReplyToId = replyToRef.current?.note.id
        const uploadPromise = sendNote({
            roomId,
            ...recording,
            replyToId: currentReplyToId,
        })

        // 1. top case lifts + disc drops in (540ms). 2. lid snaps shut.
        queueTimer(() => {
            setPhase('flying')
            setLidShut(true)
        }, 560)

        // 3. the closed case crosses the fourth wall into the chat window.
        queueTimer(() => {
            const from = caseRef.current?.querySelector('.cd-case-wrap')?.getBoundingClientRect()
            const notes = document.querySelector('.notes')?.getBoundingClientRect()
            if (!from || !notes) return
            // Land exactly where the real note's case sits (clamped inside the visible chat).
            const real = Array.from(document.querySelectorAll('.notes .note.mine .cd-case-wrap')).pop()?.getBoundingClientRect()
            const toLeft = real ? real.left : notes.right - from.width - 28
            const toTop = Math.min(real ? real.top : Infinity, notes.bottom - from.height - 16)
            setTraveller({ from, dx: toLeft - from.left, dy: toTop - from.top })
        }, 840)

        try {
            await uploadPromise
            const wait = Math.max(0, 840 + TRAVEL_MS + 120 - (performance.now() - startedAt))
            queueTimer(() => {
                setTraveller(null)
                document.documentElement.classList.remove('cd-sending')
                recorder.reset(false)
                setDrag({ x: 0, y: 0 }); setDragScale(1)
                setLidShut(false)
                setPhase('idle')
                finalizingRef.current = false
                onCancelReply()
            }, wait)
        } catch (err) {
            clearTimers()
            document.documentElement.classList.remove('cd-sending')
            setTraveller(null)
            setLidShut(false)
            setSendError(errorMessage(err))
            recorder.reset(true)
            setDrag({ x: 0, y: 0 }); setDragScale(1)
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
        queueTimer(() => setThrown(true), 380)
        queueTimer(() => {
            setThrown(false)
            setDrag({ x: 0, y: 0 }); setDragScale(1)
            setIsScrap(false)
            isScrapRef.current = false
            setIsPack(false)
            isPackRef.current = false
            setPhase('idle')
            finalizingRef.current = false
        }, 600)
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
        setStartedAtLabel(timeOfDay(new Date().toISOString()))
        holdingRef.current = true
        startPointRef.current = { x: event.clientX, y: event.clientY }
        isScrapRef.current = false
        setIsScrap(false)
        setDrag({ x: 0, y: 0 }); setDragScale(1)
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
        const w = wellRef.current?.getBoundingClientRect()
        const t = trashRef.current?.getBoundingClientRect()
        const c = caseRef.current?.getBoundingClientRect()
        let tv = trashVec
        let cv = caseVec
        if (w && t && c) {
            const wx = w.left + w.width / 2
            const wy = w.top + w.height / 2
            tv = { x: t.left + t.width / 2 - wx, y: t.top + t.height * 0.32 - wy }
            cv = { x: c.left + c.width / 2 - wx, y: c.top + c.height / 2 - wy }
            setTrashVec(tv)
            setCaseVec(cv)
        }
        const reachL = Math.max(80, -tv.x)
        const reachR = Math.max(80, cv.x)
        const scrapping = dx <= -Math.min(reachL * 0.7, 200)
        const packing = dx >= Math.min(reachR * 0.7, 200)

        isScrapRef.current = scrapping
        isPackRef.current = packing
        setIsScrap(scrapping)
        setIsPack(packing)

        // Only the disc follows the thumb: left towards the bin, right towards the cases.
        const pull = dx < 0 ? Math.min(1, -dx / reachL) : Math.min(1, dx / reachR)
        setDragScale(dx < 0 ? 1 - 0.5 * pull : 1)
        setDrag({ x: Math.max(-reachL, Math.min(reachR, dx)), y: (dx < 0 ? tv.y : cv.y) * pull })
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
            setDrag({ x: 0, y: 0 }); setDragScale(1)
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
        '--drag-scale': String(dragScale),
        '--drag-x': `${drag.x}px`,
        '--drag-y': `${drag.y}px`,
        '--trash-x': `${trashVec.x}px`,
        '--trash-y': `${trashVec.y}px`,
        '--case-x': `${caseVec.x}px`,
        '--case-y': `${caseVec.y}px`,
        '--drag-rot': `${(drag.x / 72) * -8}deg`,
    } as CSSProperties

    const statusLabel =
        phase === 'starting'
            ? 'Opening mic…'
            : phase === 'scrapping' || isScrap
              ? 'Discarding'
              : phase === 'stamping'
                ? 'Stamped!'
                : phase === 'flying'
                  ? 'Sending to room'
                  : 'Burning CD'

    const swipingLeft = phase === 'burning' && drag.x < -18
    const swipingRight = phase === 'burning' && drag.x > 18
    const caseIsOpen = !lidShut && (swipingRight || isPack || phase === 'stamping')
    const caseIsLifted = swipingRight || isPack || phase === 'stamping' || phase === 'flying'
    const binIsOpen = swipingLeft || isScrap || phase === 'scrapping'
    const stageClass = `cd-burn-stage ${isScrap ? 'is-scrap' : ''} ${isPack ? 'is-pack' : ''} ${phase === 'scrapping' ? 'is-scrapping' : ''} ${phase === 'stamping' ? 'is-stamping' : ''} ${phase === 'flying' ? 'is-flying' : ''}`

    return (
        <div className={`cd-burn-bar ${showBurner ? 'is-active' : ''}`} style={{ ...skin.vars, ...stageStyle } as CSSProperties}>
            {recorder.error && <p className="error" role="alert">{recorder.error}</p>}
            {sendError && <p className="error" role="alert">{sendError}</p>}

            {replyTo && (
                <p className="record-reply">
                    <Icon name="reply" size={16} />
                    Replying to {replyTo.sender.name}
                    <Button type="button" className="text-button" onClick={onCancelReply}>Cancel</Button>
                </p>
            )}


            <div className={`cd-burn-pile ${showBurner ? 'is-active' : ''} ${isPack ? 'is-target' : ''}`} aria-hidden="true">
                <div className="cd-burn-pile-item cd-burn-pile-3">
                    <CdCase variant="voice-note" sender={me} topLabel="" bottomLabel="" />
                </div>
                <div className="cd-burn-pile-item cd-burn-pile-2">
                    <CdCase variant="voice-note" sender={me} topLabel="" bottomLabel="" />
                </div>
                <div
                    ref={caseRef}
                    className={`cd-burn-pile-item cd-burn-pile-1 ${caseIsOpen ? 'is-open' : ''} ${lidShut ? 'has-disc' : ''} ${caseIsLifted ? 'is-lifted' : ''} ${traveller ? 'is-gone' : ''}`}
                >
                    <CdCase variant="voice-note" sender={me} topLabel={me?.name ?? 'You'} bottomLabel={startedAtLabel || 'Now'} />
                </div>
            </div>

            {traveller && <CaseTraveller traveller={traveller} name={me?.name ?? 'You'} timeLabel={startedAtLabel || 'Now'} person={me} vars={{ ...skin.vars }} />}

            <div className="cd-burn-dock-wrap">
                {showBurner && (
                    <div className={stageClass} aria-live="polite">
                        <span className="cd-burn-sr">{statusLabel}</span>

                        <div className="cd-burn-lcd">
                            <span className="cd-burn-led" aria-hidden="true" />
                            <span className="cd-burn-skin-name">{skin.name}</span>
                            <span className="cd-burn-timer" role="timer">
                                {clock(isFinished ? stampedDuration : recorder.seconds)}
                                <span className="cd-burn-timer-max"> / {clock(MAX_SECONDS)}</span>
                            </span>
                        </div>

                        <div ref={wellRef} className="cd-burn-well" aria-hidden="true">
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

                            <div className="cd-burn-disc-pack">
                                <span className="cd-burn-disc-shell">
                                    {isFinished ? (
                                        <CdDisc person={me} size={94} spinning={false} />
                                    ) : (
                                        <CdDisc size={94} spinning={phase === 'burning'} className="cd-burn-disc-blank" />
                                    )}
                                </span>
                            </div>
                        </div>

                        <div ref={trashRef} className={`cd-burn-bin ${binIsOpen ? 'is-open' : ''} ${thrown ? 'is-thrown' : ''}`} aria-hidden="true">
                            <svg viewBox="0 0 64 80" width="64" height="80">
                                <defs>
                                    <linearGradient id="bin-body" x1="0" x2="1">
                                        <stop offset="0" stopColor="#7c8791" />
                                        <stop offset="0.35" stopColor="#c9d1d8" />
                                        <stop offset="0.7" stopColor="#9aa5af" />
                                        <stop offset="1" stopColor="#66717b" />
                                    </linearGradient>
                                    <linearGradient id="bin-lid" x1="0" x2="1">
                                        <stop offset="0" stopColor="#59636c" />
                                        <stop offset="0.4" stopColor="#8b96a0" />
                                        <stop offset="1" stopColor="#4d575f" />
                                    </linearGradient>
                                </defs>
                                <ellipse cx="32" cy="76" rx="24" ry="3.2" fill="rgba(0,0,0,0.25)" />
                                <path d="M11 22h42l-3.6 50a4 4 0 0 1-4 3.7H18.6a4 4 0 0 1-4-3.7z" fill="url(#bin-body)" stroke="#505a63" strokeWidth="1.2" strokeLinejoin="round" />
                                <path d="M21 28l1.6 42M32 28v42M43 28l-1.6 42" stroke="#59636c" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />
                                <rect x="10" y="20" width="44" height="4" rx="2" fill="#7d8892" stroke="#505a63" strokeWidth="1" />
                                <g className="cd-burn-bin-lid">
                                    <rect x="12" y="11" width="40" height="8" rx="4" fill="url(#bin-lid)" stroke="#434c53" strokeWidth="1.2" />
                                    <rect x="26" y="6" width="12" height="6" rx="3" fill="none" stroke="#434c53" strokeWidth="2" />
                                </g>
                            </svg>
                        </div>

                        <div className="cd-burn-keys" aria-hidden="true">
                            <span className={`cd-burn-key ${phase === 'burning' ? 'is-lit is-rec' : ''}`}>
                                <i className="cd-burn-key-dot" />REC
                            </span>
                            <span className="cd-burn-key">PAUSE</span>
                            <span className={`cd-burn-key ${isFinished ? 'is-lit' : ''}`}>STOP</span>
                            <span className="cd-burn-key">HOLD</span>
                            <span className="cd-burn-vu">
                                {[0.25, 0.45, 0.65, 0.85].map((t) => (
                                    <i key={t} className={phase === 'burning' && recorder.level * 5 > t ? 'is-on' : ''} />
                                ))}
                            </span>
                        </div>
                    </div>
                )}

                <div className={`cd-burn-dock ${skin.className}`}>
                    <div className="cd-burn-side" />

                    <button
                        type="button"
                        className={`cd-burn-mic-btn ${phase === 'burning' || phase === 'starting' ? 'is-holding' : ''} ${isScrap ? 'is-scrap' : ''}`}
                        onPointerDown={(event) => void handlePointerDown(event)}
                        onPointerMove={handlePointerMove}
                        onPointerUp={(event) => void handlePointerUpOrCancel(event)}
                        onPointerCancel={(event) => void handlePointerUpOrCancel(event)}
                        onContextMenu={(event) => event.preventDefault()}
                        disabled={phase === 'stamping' || phase === 'flying' || phase === 'scrapping'}
                        aria-label={isScrap ? 'Release to scrap' : 'Hold to record a CD voice note'}
                    >
                        <Icon name={isScrap ? 'close' : 'mic'} size={24} />
                    </button>

                    <div className="cd-burn-side" />
                </div>
            </div>
        </div>
    )
}

function CaseTraveller({ traveller, name, timeLabel, person, vars }: { traveller: Traveller; name: string; timeLabel: string; person: Person | undefined; vars: Record<string, string> }) {
    const ref = useRef<HTMLDivElement>(null)

    useLayoutEffect(() => {
        const el = ref.current
        if (!el) return
        el.animate(
            [
                { transform: 'translate(0, 0) scale(1)', filter: 'drop-shadow(0 6px 10px rgba(30,40,50,0.25))' },
                { transform: `translate(${traveller.dx * 0.45}px, ${traveller.dy * 0.45 - 70}px) scale(1.12)`, filter: 'drop-shadow(0 14px 18px rgba(30,40,50,0.3))', offset: 0.45 },
                { transform: `translate(${traveller.dx}px, ${traveller.dy}px) scale(1)`, filter: 'drop-shadow(0 0 0 transparent)' },
            ],
            { duration: TRAVEL_MS, easing: 'cubic-bezier(0.3, 0.1, 0.2, 1)', fill: 'forwards' },
        )
    }, [traveller])

    return createPortal(
        <div
            ref={ref}
            className="cd-burn-traveller"
            style={{ left: traveller.from.left, top: traveller.from.top, ...vars } as CSSProperties}
        >
            <CdCase variant="voice-note" sender={person} topLabel={name} bottomLabel={timeLabel} />
        </div>,
        document.body,
    )
}
