import { Button } from '@progress/kendo-react-buttons'
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { errorMessage } from '../lib/api'
import { clock, timeOfDay } from '../lib/format'
import { sendNote, stopPlaying, useStore } from '../lib/store'
import { type Recording, useRecorder } from '../lib/useRecorder'
import type { Person, VoiceNote } from '../types'
import { CdCase, CdDisc, getCdSkin } from './cd'
import { Icon } from './Icon'

type Props = {
    roomId: string
    replyTo: { note: VoiceNote; sender: Person } | null
    onCancelReply: () => void
}

type BurnPhase = 'idle' | 'starting' | 'burning' | 'review' | 'stamping' | 'flying' | 'scrapping'

const MAX_SECONDS = 30
const LIFT_PX = 28
const TRAVEL_MS = 760

type Traveller = { from: DOMRect; dx: number; dy: number }
const RING_RADIUS = 64
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS
// Anything shorter is a tap, not a message.
const MIN_HOLD_MS = 500
const TIP_MS = 2600

export function RecordBar({ roomId, replyTo, onCancelReply }: Props) {
    const { people, meId, cdSkin, isPlaying } = useStore()
    const me = people[meId]
    const skin = getCdSkin(cdSkin)

    const [phase, setPhase] = useState<BurnPhase>('idle')
    const [drag, setDrag] = useState({ x: 0, y: 0 })
    const [isScrap, setIsScrap] = useState(false)
    // Recorded and waiting for a listen, then Send or Discard.
    const [take, setTake] = useState<Recording | null>(null)
    const [showTip, setShowTip] = useState(false)
    const preview = usePreview(take, isPlaying)
    const [sendError, setSendError] = useState<string | null>(null)

    const trashRef = useRef<HTMLDivElement>(null)
    const wellRef = useRef<HTMLDivElement>(null)
    const caseRef = useRef<HTMLDivElement>(null)
    const [caseVec, setCaseVec] = useState({ x: 210, y: 60 })
    const [traveller, setTraveller] = useState<Traveller | null>(null)
    const [lidShut, setLidShut] = useState(false)
    const [startedAtLabel, setStartedAtLabel] = useState('')
    const [thrown, setThrown] = useState(false)
    const [dragScale, setDragScale] = useState(1)
    const [trashVec, setTrashVec] = useState({ x: -150, y: 60 })
    const holdingRef = useRef(false)
    const burnStartedRef = useRef(0)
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
        return () => {
            clearTimers()
            document.documentElement.classList.remove('cd-sending')
        }
    }, [])

    function queueTimer(fn: () => void, ms: number) {
        const id = window.setTimeout(fn, ms)
        timersRef.current.push(id)
    }

    // Let go of the button: nothing is sent yet. Listen first, then choose.
    function reviewBurn(recording: Recording | null) {
        holdingRef.current = false
        startPointRef.current = null
        setIsScrap(false)
        isScrapRef.current = false
        setDrag({ x: 0, y: 0 }); setDragScale(1)

        if (!recording || performance.now() - burnStartedRef.current < MIN_HOLD_MS) {
            if (recording) URL.revokeObjectURL(recording.audioUrl)
            recorder.reset(false)
            setPhase('idle')
            remindToHold()
            return
        }

        setTake(recording)
        setPhase('review')
    }

    // A quick tap records nothing, so say how it works.
    function remindToHold() {
        setShowTip(true)
        queueTimer(() => setShowTip(false), TIP_MS)
    }

    async function sendTake() {
        if (!take || phase !== 'review' || finalizingRef.current) return
        finalizingRef.current = true
        preview.pause()
        setSendError(null)

        // Aim the disc at the (lifted) top case.
        const slot = caseRef.current?.querySelector('.cd-case-disc-slot')?.getBoundingClientRect()
        const w = wellRef.current?.getBoundingClientRect()
        if (slot && w) {
            setCaseVec({
                x: slot.left + slot.width / 2 - (w.left + w.width / 2),
                y: slot.top + slot.height / 2 - LIFT_PX - (w.top + w.height / 2),
            })
        }
        setLidShut(false)
        document.documentElement.classList.add('cd-sending')
        setPhase('stamping')

        const startedAt = performance.now()
        const currentReplyToId = replyToRef.current?.note.id
        const uploadPromise = sendNote({
            roomId,
            ...take,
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
                setTake(null)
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
            // Keep the recording, so it can be sent again.
            setPhase('review')
            finalizingRef.current = false
        }
    }

    function binFromWell() {
        const w = wellRef.current?.getBoundingClientRect()
        const t = trashRef.current?.getBoundingClientRect()
        if (!w || !t) return null
        return { x: t.left + t.width / 2 - (w.left + w.width / 2), y: t.top + t.height * 0.32 - (w.top + w.height / 2) }
    }

    function scrapBurn() {
        if (finalizingRef.current) return
        finalizingRef.current = true
        holdingRef.current = false
        startPointRef.current = null
        preview.pause()
        const aim = binFromWell()
        if (aim) setTrashVec(aim)
        if (take) URL.revokeObjectURL(take.audioUrl)
        recorder.reset(true)
        setTake(null)
        setPhase('scrapping')
        queueTimer(() => setThrown(true), 380)
        queueTimer(() => {
            setThrown(false)
            setDrag({ x: 0, y: 0 }); setDragScale(1)
            setIsScrap(false)
            isScrapRef.current = false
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
                reviewBurn(recording)
            }
        },
    })

    async function handlePointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
        if (event.button !== 0 || phase !== 'idle' || finalizingRef.current) return
        event.preventDefault()
        setSendError(null)
        setShowTip(false)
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
            remindToHold()
            return
        }

        burnStartedRef.current = performance.now()
        setPhase('burning')
    }

    function handlePointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
        if (!holdingRef.current || !startPointRef.current) return
        if (phase !== 'burning' && phase !== 'starting') return

        const dx = event.clientX - startPointRef.current.x
        const tv = binFromWell() ?? trashVec
        setTrashVec(tv)
        const reach = Math.max(80, -tv.x)
        const scrapping = dx <= -Math.min(reach * 0.7, 200)
        isScrapRef.current = scrapping
        setIsScrap(scrapping)

        // Only the disc follows the thumb, left towards the bin.
        const pull = dx < 0 ? Math.min(1, -dx / reach) : 0
        setDragScale(1 - 0.5 * pull)
        setDrag({ x: Math.max(-reach, Math.min(0, dx)), y: tv.y * pull })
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
        reviewBurn(recording)
    }

    const reviewing = phase === 'review' && take !== null
    const progress = reviewing
        ? Math.min(1, preview.position / take.durationSec)
        : Math.min(1, recorder.seconds / MAX_SECONDS)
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
              : phase === 'review'
                ? 'Recorded. Listen, then send or discard.'
                : phase === 'stamping'
                  ? 'Stamped!'
                  : phase === 'flying'
                    ? 'Sending to room'
                    : 'Burning CD'

    const swipingLeft = phase === 'burning' && drag.x < -18
    const caseIsOpen = !lidShut && phase === 'stamping'
    const caseIsLifted = phase === 'stamping' || phase === 'flying'
    const binIsOpen = swipingLeft || isScrap || phase === 'scrapping'
    const stageClass = `cd-burn-stage ${isScrap ? 'is-scrap' : ''} ${phase === 'scrapping' ? 'is-scrapping' : ''} ${phase === 'stamping' ? 'is-stamping' : ''} ${phase === 'flying' ? 'is-flying' : ''}`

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


            <div className={`cd-burn-pile ${showBurner ? 'is-active' : ''}`} aria-hidden="true">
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
                            <span className="cd-burn-skin-name">{reviewing ? 'Preview' : skin.name}</span>
                            <span className="cd-burn-timer" role="timer">
                                {clock(reviewing ? preview.position : take ? take.durationSec : recorder.seconds)}
                                <span className="cd-burn-timer-max"> / {clock(reviewing ? take.durationSec : MAX_SECONDS)}</span>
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
                                        <CdDisc size={94} spinning={phase === 'burning' || preview.playing} className="cd-burn-disc-blank" />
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
                            <span className={`cd-burn-key ${isFinished || (reviewing && !preview.playing) ? 'is-lit' : ''}`}>STOP</span>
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
                    {reviewing ? (
                        <>
                            <button key="discard" type="button" className="cd-burn-choice" onClick={scrapBurn}>
                                Discard
                            </button>
                            <button
                                key="listen"
                                type="button"
                                className="cd-burn-mic-btn cd-burn-listen"
                                onClick={preview.toggle}
                                aria-label={preview.playing ? 'Pause' : 'Listen to your recording'}
                                autoFocus
                            >
                                <Icon name={preview.playing ? 'pause' : 'play'} size={24} />
                            </button>
                            <button key="send" type="button" className="cd-burn-choice is-send" onClick={() => void sendTake()}>
                                Send
                            </button>
                        </>
                    ) : (
                        <>
                            <div className="cd-burn-side" />
                            <span className={`cd-burn-mic-wrap ${showTip ? 'is-tipped' : ''}`}>
                                <button
                                    key="mic"
                                    type="button"
                                    className={`cd-burn-mic-btn ${phase === 'burning' || phase === 'starting' ? 'is-holding' : ''} ${isScrap ? 'is-scrap' : ''}`}
                                    onPointerDown={(event) => void handlePointerDown(event)}
                                    onPointerMove={handlePointerMove}
                                    onPointerUp={(event) => void handlePointerUpOrCancel(event)}
                                    onPointerCancel={(event) => void handlePointerUpOrCancel(event)}
                                    onContextMenu={(event) => event.preventDefault()}
                                    disabled={phase === 'stamping' || phase === 'flying' || phase === 'scrapping'}
                                    aria-label={isScrap ? 'Release to scrap' : 'Push and hold to speak'}
                                >
                                    <Icon name={isScrap ? 'close' : 'mic'} size={24} />
                                </button>
                                {phase === 'idle' && <span className="cd-burn-tip" role="tooltip">Push and hold to speak</span>}
                            </span>
                            <div className="cd-burn-side" />
                        </>
                    )}
                </div>
            </div>
        </div>
    )
}

// Plays a recording back before it is sent.
function usePreview(take: Recording | null, somethingElsePlaying: boolean) {
    const [playing, setPlaying] = useState(false)
    const [position, setPosition] = useState(0)
    const audioRef = useRef<HTMLAudioElement | null>(null)

    useEffect(() => {
        if (!take) return
        const audio = new Audio(take.audioUrl)
        audioRef.current = audio
        audio.onplay = () => setPlaying(true)
        audio.onpause = () => setPlaying(false)
        audio.onended = () => {
            setPlaying(false)
            setPosition(0)
        }
        return () => {
            audio.onplay = audio.onpause = audio.onended = null
            audio.pause()
            audioRef.current = null
            setPlaying(false)
            setPosition(0)
        }
    }, [take])

    useEffect(() => {
        if (!playing) return
        let frame = requestAnimationFrame(function tick() {
            setPosition(audioRef.current?.currentTime ?? 0)
            frame = requestAnimationFrame(tick)
        })
        return () => cancelAnimationFrame(frame)
    }, [playing])

    // One sound at a time: starting a CD in the room pauses the preview.
    useEffect(() => {
        if (somethingElsePlaying) audioRef.current?.pause()
    }, [somethingElsePlaying])

    function toggle() {
        const audio = audioRef.current
        if (!audio) return
        if (!audio.paused) return audio.pause()
        stopPlaying()
        void audio.play().catch(() => setPlaying(false))
    }

    return { playing, position, toggle, pause: () => audioRef.current?.pause() }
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
