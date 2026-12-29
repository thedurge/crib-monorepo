import { Button } from '@progress/kendo-react-buttons'
import { Dialog } from '@progress/kendo-react-dialogs'
import { Slider } from '@progress/kendo-react-inputs'
import type { SliderHandle } from '@progress/kendo-react-inputs'
import { useEffect, useMemo, useRef } from 'react'
import type { CSSProperties } from 'react'
import { clock } from '../lib/format'
import { AS_SPOKEN, asSpokenLang, inEnglishLetters, languageName, withoutScript } from '../lib/languages'
import { buildLyricsLines } from '../lib/lyrics'
import { markHeard, stopPlaying, useStore } from '../lib/store'
import type { NowPlaying } from '../lib/store'
import { usePlayback } from '../lib/usePlayback'
import type { VoiceNote } from '../types'
import { Avatar } from './Avatar'
import { Icon } from './Icon'
import { LyricsSpeechBubble, SpeechBubble } from './SpeechBubble'

function transcriptFor(note: VoiceNote, lang: string): { text: string | null; hint: string | null; lang?: string; isOriginal: boolean } {
    if (!note.asSpoken) {
        if (note.status === 'pending') return { text: null, hint: 'Still writing this one down. Have a listen.', isOriginal: false }
        if (note.status === 'done') return { text: null, hint: "We couldn't make out any words. Have a listen.", isOriginal: false }
        return { text: null, hint: "We couldn't write this one down. Have a listen.", isOriginal: false }
    }
    if (lang === AS_SPOKEN || (note.languageCode && lang === inEnglishLetters(note.languageCode))) {
        return { text: note.asSpoken, hint: null, lang: note.languageCode ? asSpokenLang(note.languageCode) : undefined, isOriginal: true }
    }
    const translated = note.translations?.[lang]
    if (translated) return { text: translated, hint: null, lang, isOriginal: false }
    return { text: note.asSpoken, hint: `No ${languageName(withoutScript(lang))} translation yet, so this is as spoken.`, isOriginal: true }
}

export function Player({ item }: { item: NowPlaying }) {
    const { people, transcriptLang, notes } = useStore()
    const sliderRef = useRef<SliderHandle>(null)
    const { segments } = item
    const playback = usePlayback(segments)
    const playbackRef = useRef(playback)
    playbackRef.current = playback
    const note = segments[playback.index]
    const speaker = people[note.senderId]
    // The transcript can arrive while the note is playing, so look for a newer copy.
    const currentNote = notes.find((other) => other.id === note.id) ?? note
    const transcript = transcriptFor(currentNote, transcriptLang)
    const noteWords = transcript.isOriginal && currentNote.words && currentNote.words.length > 0 ? currentNote.words : null

    // Split the transcript into well-paced Spotify-style lines with word-level timestamps.
    const lyricsLines = useMemo(() => {
        if (!transcript.text) return []
        return buildLyricsLines(transcript.text, note.durationSec, noteWords, 30)
    }, [transcript.text, note.durationSec, noteWords])

    const handleLyricsSeek = (secondsInSegment: number) => {
        playback.seek(playback.offsets[playback.index] + secondsInSegment)
    }

    // Mouse wheel anywhere outside the lyrics scroller scrubs playback smoothly.
    useEffect(() => {
        const onWheel = (event: WheelEvent) => {
            const target = event.target as HTMLElement | null
            if (target?.closest('.lyrics-viewport')) return
            event.preventDefault()
            const current = playbackRef.current
            if (current.total <= 0) return
            const deltaSec = event.deltaY * 0.015
            const next = Math.max(0, Math.min(current.total, current.position + deltaSec))
            current.seek(next)
        }
        window.addEventListener('wheel', onWheel, { passive: false })
        return () => window.removeEventListener('wheel', onWheel)
    }, [])

    const cast = [...new Set(segments.map((segment) => segment.senderId))]

    // Kendo's slider only announces seconds. Say it the way the clock beside it reads.
    const spokenPosition = `${clock(playback.position)} of ${clock(playback.total)}`
    useEffect(() => {
        sliderRef.current?.sliderTrack?.querySelector('[role=slider]')?.setAttribute('aria-valuetext', spokenPosition)
    }, [spokenPosition])

    useEffect(() => {
        markHeard(note.id)
    }, [note.id])

    return (
        <Dialog
            className="player"
            title={item.title ?? `Voice note from ${speaker.name}`}
            closeIcon={false}
            autoFocusedElement=".round"
            style={{ '--from': `${item.x}px ${item.y}px` } as CSSProperties}
            onClose={stopPlaying}
        >
            <div
                className="player-room"
                onClick={(event) => {
                    const target = event.target as HTMLElement | null
                    if (!target?.closest('.speech, .player-controls')) {
                        stopPlaying()
                    }
                }}
            >
                <div className="player-body">
                    {item.title && <h2>{item.title}</h2>}

                    <div className="player-stage" key={note.id}>
                        <div className="player-speaker">
                            <Avatar person={speaker} size={104} />
                            <span>{speaker.name}</span>
                        </div>
                        {transcript.text && lyricsLines.length > 0 ? (
                            <LyricsSpeechBubble
                                style={speaker.bubble}
                                lines={lyricsLines}
                                elapsed={playback.elapsed}
                                lang={transcript.lang}
                                hint={transcript.hint}
                                onSeek={handleLyricsSeek}
                            />
                        ) : (
                            <SpeechBubble style={speaker.bubble}>
                                <p className="player-hint">{transcript.hint}</p>
                            </SpeechBubble>
                        )}
                    </div>

                    <div className="player-controls">
                        <Button
                            type="button"
                            className="round"
                            onClick={playback.toggle}
                            aria-label={playback.playing ? 'Pause' : 'Play'}
                        >
                            <Icon name={playback.playing ? 'pause' : 'play'} />
                        </Button>
                        <div className="scrub">
                            <div className="scrub-track" aria-hidden="true">
                                {segments.map((segment, i) => {
                                    const filled = (playback.position - playback.offsets[i]) / segment.durationSec
                                    return (
                                        <span key={segment.id} style={{ flexGrow: segment.durationSec }}>
                                            <i
                                                style={{
                                                    width: `${Math.max(0, Math.min(1, filled)) * 100}%`,
                                                    background: people[segment.senderId].bubble.fill,
                                                }}
                                            />
                                        </span>
                                    )
                                })}
                            </div>
                            <Slider
                                ref={sliderRef}
                                min={0}
                                max={playback.total}
                                step={0.1}
                                largeStep={playback.total / 10}
                                value={playback.position}
                                onChange={(event) => playback.seek(event.value)}
                                ariaLabel="Playback position"
                            />
                        </div>
                        <span className="player-time">
                            {clock(playback.position)} / {clock(playback.total)}
                        </span>
                    </div>

                    {cast.length > 1 && (
                        <div className="player-foot">
                            <div className="player-cast" aria-hidden="true">
                                {cast.map((id) => (
                                    <span key={id} className={id === speaker.id ? 'on' : undefined}>
                                        <Avatar person={people[id]} size={34} />
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </Dialog>
    )
}
