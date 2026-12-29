import { type MutableRefObject, type ReactElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useLocation, useOutlet } from 'react-router'
import { CallNotifications } from './CallNotifications'
import {
    markHeard,
    closeTranscript,
    openTranscript,
    stopPlaying,
    translatePlaying,
    setIsPlaying,
    useStore,
    type NowPlaying,
} from '../lib/store'
import { badgeCount } from '../lib/format'
import { useSpeech } from '../lib/speech'
import { usePlayback } from '../lib/usePlayback'
import '../styles/liquid-glass.css'
import { Avatar } from './Avatar'
import { CdPlayerDeck } from './cd'
import { SharedCdLayout } from './layout'
import { TranscriptPlayer } from './transcript'

function getTabIndex(pathname: string): number {
    if (pathname.endsWith('/call')) return -1
    if (pathname === '/' || pathname === '') return 0
    if (pathname.startsWith('/rooms')) return 1
    if (pathname.startsWith('/you')) return 2
    return -1
}

type SlideDirection = 'forward' | 'backward'

interface TransitionState {
    leaving: ReactElement
    leavingKey: string
    direction: SlideDirection
}

function PlaybackController({
    item,
    toggleRef,
}: {
    item: NowPlaying
    toggleRef: MutableRefObject<(() => void) | null>
}) {
    const { people, transcriptLang, notes } = useStore()
    const playback = usePlayback(item.segments)
    const speech = useSpeech(item.segments)

    const liveSegments = useMemo(
        () =>
            item.segments.map((seg) => notes.find((other) => other.id === seg.id) ?? seg),
        [item.segments, notes],
    )

    // Notes that were still being written down when they started playing.
    const arrivedLate = item.segments
        .filter((seg, i) => !seg.asSpoken && liveSegments[i].asSpoken)
        .map((seg) => seg.id)
        .join()
    useEffect(() => {
        if (arrivedLate) arrivedLate.split(',').forEach((id) => void translatePlaying(id))
    }, [arrivedLate])

    toggleRef.current = playback.toggle

    useEffect(() => {
        setIsPlaying(playback.playing)
    }, [playback.playing])

    useEffect(() => {
        return () => {
            toggleRef.current = null
            setIsPlaying(false)
        }
    }, [toggleRef])

    const activeSegment = item.segments[playback.index]
    useEffect(() => {
        if (activeSegment?.id) markHeard(activeSegment.id)
    }, [activeSegment?.id])

    if (!item.transcriptOpen) return null

    return (
        <TranscriptPlayer
            title={item.kind === 'voice-note' ? `Voice note from ${item.title}` : item.title}
            segments={liveSegments}
            turns={item.turns}
            reactions={item.reactions}
            transcriptLang={transcriptLang}
            speech={speech}
            people={people}
            position={playback.position}
            total={playback.total}
            playing={playback.playing}
            onTogglePlay={playback.toggle}
            onSeek={playback.seek}
            onClose={closeTranscript}
        />
    )
}

export function Shell() {
    const { people, rooms, meId, unheard, nowPlaying, isPlaying, cdSkin, demo } = useStore()
    const me = people[meId]
    const location = useLocation()
    const demoSearch = demo || new URLSearchParams(location.search).get('demo') === '1' ? '?demo=1' : ''
    const outlet = useOutlet()
    const isCall = location.pathname.endsWith('/call')

    const tabIndex = getTabIndex(location.pathname)
    const showCdDeck = !isCall && (tabIndex === 0 || tabIndex === 1)
    const toggleRef = useRef<(() => void) | null>(null)

    const prevTabRef = useRef<{ index: number; outlet: ReactElement | null; key: string }>({
        index: tabIndex,
        outlet,
        key: `${tabIndex}-${location.key}`,
    })

    const [transition, setTransition] = useState<TransitionState | null>(null)
    const clearTimerRef = useRef<number | null>(null)

    useLayoutEffect(() => {
        const prev = prevTabRef.current
        const currentKey = `${tabIndex}-${location.key}`

        if (
            prev.index !== -1 &&
            tabIndex !== -1 &&
            prev.index !== tabIndex &&
            prev.outlet
        ) {
            const direction: SlideDirection = tabIndex > prev.index ? 'forward' : 'backward'
            setTransition({
                leaving: prev.outlet,
                leavingKey: prev.key,
                direction,
            })

            if (clearTimerRef.current !== null) {
                window.clearTimeout(clearTimerRef.current)
            }
            clearTimerRef.current = window.setTimeout(() => {
                setTransition(null)
                clearTimerRef.current = null
            }, 380)
        } else if (prev.index !== tabIndex) {
            setTransition(null)
        }

        prevTabRef.current = {
            index: tabIndex,
            outlet,
            key: currentKey,
        }
    }, [tabIndex, location.key, outlet])

    useEffect(() => {
        return () => {
            if (clearTimerRef.current !== null) {
                window.clearTimeout(clearTimerRef.current)
            }
        }
    }, [])

    const finishTransition = useCallback(() => {
        if (clearTimerRef.current !== null) {
            window.clearTimeout(clearTimerRef.current)
            clearTimerRef.current = null
        }
        setTransition(null)
    }, [])

    const dockRef = useRef<HTMLElement>(null)
    const [pill, setPill] = useState<{ left: number; width: number; ready: boolean }>({
        left: 0,
        width: 0,
        ready: false,
    })

    const measureActivePill = useCallback(() => {
        const dock = dockRef.current
        if (!dock) return
        const active = dock.querySelector<HTMLElement>('.lg-tab.active')
        if (!active) {
            setPill((prev) => (prev.ready ? { ...prev, ready: false } : prev))
            return
        }
        setPill({
            left: active.offsetLeft,
            width: active.offsetWidth,
            ready: true,
        })
    }, [])

    useLayoutEffect(() => {
        if (isCall) return
        measureActivePill()
    }, [location.pathname, unheard.length, me.name, isCall, measureActivePill])

    useEffect(() => {
        if (isCall) return
        const onResize = () => measureActivePill()
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
    }, [isCall, measureActivePill])

    const activePerson =
        nowPlaying?.kind === 'voice-note' && nowPlaying.personId
            ? people[nowPlaying.personId]
            : undefined
    const activeRoom =
        nowPlaying?.kind !== 'voice-note' && nowPlaying?.roomId
            ? rooms.find((r) => r.id === nowPlaying.roomId)
            : undefined

    const tabStage = (
        <div className="tab-stage">
            {transition && (
                <div
                    key={transition.leavingKey}
                    className={`tab-pane tab-pane-leaving tab-leave-${transition.direction}`}
                    aria-hidden="true"
                >
                    {transition.leaving}
                </div>
            )}
            <div
                key={`tab-${tabIndex}`}
                className={`tab-pane ${transition ? `tab-pane-entering tab-enter-${transition.direction}` : ''}`}
                onAnimationEnd={transition ? finishTransition : undefined}
            >
                {outlet}
            </div>
        </div>
    )

    return (
        <div className={`shell ${isCall ? 'shell-call' : 'has-dock'}`}>
            {/* Call notifications */}
            {!isCall && <CallNotifications />}
            {isCall ? (
                outlet
            ) : showCdDeck ? (
                <SharedCdLayout
                    playerSlot={
                        <CdPlayerDeck
                            skin={cdSkin}
                            loaded={Boolean(nowPlaying)}
                            playing={Boolean(nowPlaying) && isPlaying}
                            trackKey={nowPlaying?.id ?? nowPlaying?.segments[0]?.id}
                            title={nowPlaying?.kind === 'voice-note' ? `Voice note from ${nowPlaying.title}` : nowPlaying?.title}
                            subtitle={nowPlaying?.subtitle}
                            person={activePerson}
                            room={activeRoom}
                            people={people}
                            meId={meId}
                            onTogglePlay={() => toggleRef.current?.()}
                            onOpenTranscript={nowPlaying ? openTranscript : undefined}
                            onEject={nowPlaying && !nowPlaying.transcriptOpen ? stopPlaying : undefined}
                        />
                    }
                >
                    {tabStage}
                </SharedCdLayout>
            ) : (
                tabStage
            )}
            {!isCall && (
                <div className="lg-dock-wrap">
                    <nav ref={dockRef} className="lg-dock" aria-label="Main">
                        <span
                            className="lg-pill"
                            aria-hidden="true"
                            style={{
                                transform: `translateX(${pill.left}px)`,
                                width: `${pill.width}px`,
                                opacity: pill.ready ? 1 : 0,
                            }}
                        />
                        <NavLink to={`/${demoSearch}`} end className="lg-tab">
                            <span className="lg-tab-icon" aria-hidden="true">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
                                    <path d="M18.5 16.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
                                </svg>
                            </span>
                            <span className="lg-tab-label">Memories</span>
                        </NavLink>
                        <NavLink to={`/rooms${demoSearch}`} className="lg-tab">
                            <span className="lg-tab-icon" aria-hidden="true">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                                </svg>
                            </span>
                            <span className="lg-tab-label">Rooms</span>
                            {unheard.length > 0 && (
                                <span className="lg-count" aria-label={`${badgeCount(unheard.length)} new`}>
                                    {badgeCount(unheard.length)}
                                </span>
                            )}
                        </NavLink>
                        <NavLink to={`/you${demoSearch}`} className="lg-tab lg-tab-me">
                            <Avatar person={me} size={26} />
                            <span className="lg-tab-label">You</span>
                        </NavLink>
                    </nav>
                </div>
            )}
            {nowPlaying && (
                <PlaybackController
                    key={nowPlaying.id ?? nowPlaying.segments[0]?.id ?? 'playing'}
                    item={nowPlaying}
                    toggleRef={toggleRef}
                />
            )}
        </div>
    )
}
