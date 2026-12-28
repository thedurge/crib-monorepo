import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { CdPlayerSkinId, Person, Room } from '../../types'
import { CdDisc } from './CdDisc'
import { getCdSkin } from './cdSkins'
import './cd.css'

export type CdPlayerDeckProps = {
    skin: CdPlayerSkinId
    loaded?: boolean
    playing?: boolean
    trackKey?: string
    title?: string
    subtitle?: string
    person?: Person
    room?: Room
    people?: Record<string, Person>
    meId?: string
    onTogglePlay?: () => void
    onOpenTranscript?: () => void
    onEject?: () => void
    idlePrompt?: string
    className?: string
}

export function CdPlayerDeck({
    skin,
    loaded,
    playing = false,
    trackKey,
    title,
    subtitle,
    person,
    room,
    people,
    meId,
    onTogglePlay,
    onOpenTranscript,
    onEject,
    idlePrompt = 'Tap a CD to play',
    className = '',
}: CdPlayerDeckProps) {
    const skinConfig = getCdSkin(skin)
    const isLoaded = loaded ?? Boolean(title || person || room)
    const discKey = trackKey ?? title ?? person?.id ?? room?.id ?? 'loaded'

    const [ejecting, setEjecting] = useState<{
        key: string
        person?: Person
        room?: Room
    } | null>(null)
    const prevDiscRef = useRef<{ isLoaded: boolean; key: string; person?: Person; room?: Room }>({
        isLoaded,
        key: discKey,
        person,
        room,
    })

    useEffect(() => {
        const prev = prevDiscRef.current
        if (prev.isLoaded && !isLoaded) {
            setEjecting({ key: prev.key, person: prev.person, room: prev.room })
            const timer = window.setTimeout(() => setEjecting(null), 260)
            prevDiscRef.current = { isLoaded, key: discKey, person, room }
            return () => window.clearTimeout(timer)
        }
        if (isLoaded && ejecting) {
            setEjecting(null)
        }
        prevDiscRef.current = { isLoaded, key: discKey, person, room }
    }, [isLoaded, discKey, person, room])

    return (
        <section
            key={skin}
            data-skin={skin}
            className={`cd-deck ${skinConfig.className} ${isLoaded ? 'is-loaded' : 'is-idle'} ${playing ? 'is-playing' : ''} ${className}`.trim()}
            style={skinConfig.vars as CSSProperties}
            aria-label="CD Player"
        >
            {/* Clear / tinted lid window with spinning CD, flip-out eject, or empty spindle */}
            <div
                className={`cd-deck-window ${isLoaded && onEject ? 'is-ejectable' : ''}`}
                role={isLoaded && onEject ? 'button' : undefined}
                tabIndex={isLoaded && onEject ? 0 : undefined}
                aria-label={isLoaded && onEject ? 'Eject CD' : undefined}
                aria-hidden={!(isLoaded && onEject) ? true : undefined}
                title={isLoaded && onEject ? 'Eject CD' : undefined}
                onClick={isLoaded && onEject ? onEject : undefined}
                onKeyDown={
                    isLoaded && onEject
                        ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault()
                                  onEject()
                              }
                          }
                        : undefined
                }
            >
                <div className="cd-deck-well">
                    <div className="cd-deck-spindle">
                        <span className="cd-deck-spindle-ring" />
                        <span className="cd-deck-spindle-pin" />
                    </div>
                    {isLoaded ? (
                        <div key={discKey} className="cd-deck-disc-pop">
                            <CdDisc
                                person={person}
                                room={room}
                                people={people}
                                meId={meId}
                                size={74}
                                spinning={playing}
                            />
                        </div>
                    ) : ejecting ? (
                        <div key={`eject-${ejecting.key}`} className="cd-deck-disc-eject">
                            <CdDisc
                                person={ejecting.person}
                                room={ejecting.room}
                                people={people}
                                meId={meId}
                                size={74}
                                spinning={false}
                            />
                        </div>
                    ) : null}
                </div>
                <span className="cd-deck-lid-glare" />
            </div>

            {/* Track readout + controls */}
            <div className="cd-deck-body">
                <div className="cd-deck-meta">
                    <div className="cd-deck-status-row">
                        <span className={`cd-deck-led ${playing ? 'is-on' : ''}`} aria-hidden="true" />
                        <span className="cd-deck-skin-tag">{playing ? 'PLAYING' : isLoaded ? 'LOADED' : 'READY'}</span>
                    </div>

                    {isLoaded ? (
                        <>
                            <p className="cd-deck-title" title={title}>
                                {title || 'Untitled track'}
                            </p>
                            {subtitle && (
                                <p className="cd-deck-subtitle" title={subtitle}>
                                    {subtitle}
                                </p>
                            )}
                        </>
                    ) : (
                        <p className="cd-deck-idle">{idlePrompt}</p>
                    )}
                </div>

                <div className="cd-deck-controls">
                    <button
                        type="button"
                        className="cd-deck-play-btn"
                        onClick={onTogglePlay}
                        disabled={!isLoaded}
                        aria-label={playing ? 'Pause' : 'Play'}
                        title={playing ? 'Pause' : 'Play'}
                    >
                        {playing ? (
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                                <rect x="3" y="2.5" width="3.5" height="11" rx="1" />
                                <rect x="9.5" y="2.5" width="3.5" height="11" rx="1" />
                            </svg>
                        ) : (
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                                <path d="M4 2.8a.9.9 0 0 1 1.36-.77l8.2 5.2a.9.9 0 0 1 0 1.54l-8.2 5.2A.9.9 0 0 1 4 13.2V2.8Z" />
                            </svg>
                        )}
                    </button>

                    {isLoaded && onOpenTranscript && (
                        <button
                            type="button"
                            className="cd-deck-expand-btn"
                            onClick={onOpenTranscript}
                            aria-label="Open transcript"
                            title="Open transcript"
                        >
                            <span className="cd-deck-key-led" aria-hidden="true" />
                            <span>LYRICS</span>
                        </button>
                    )}
                </div>
            </div>
        </section>
    )
}
