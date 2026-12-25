import { useEffect, useMemo, useRef } from 'react'
import { clock } from '../lib/format'
import { AS_SPOKEN, inEnglishLetters, languageName, withoutScript } from '../lib/languages'
import { markHeard, stopPlaying, useStore } from '../lib/store'
import type { NowPlaying } from '../lib/store'
import { usePlayback } from '../lib/usePlayback'
import type { VoiceNote } from '../types'
import { Avatar } from './Avatar'
import { Icon } from './Icon'
import { SpeechBubble } from './SpeechBubble'

function transcriptFor(note: VoiceNote, lang: string): { text: string | null; hint: string | null; lang?: string } {
    if (!note.asSpoken) {
        if (note.status === 'pending') return { text: null, hint: 'Still writing this one down. Have a listen.' }
        if (note.status === 'done') return { text: null, hint: "We couldn't make out any words. Have a listen." }
        return { text: null, hint: "We couldn't write this one down. Have a listen." }
    }
    if (lang === AS_SPOKEN || (note.languageCode && lang === inEnglishLetters(note.languageCode))) return { text: note.asSpoken, hint: null, lang: `${note.languageCode?.slice(0, 2)}-Latn` }
    const translated = note.translations?.[lang]
    if (translated) return { text: translated, hint: null, lang }
    return { text: note.asSpoken, hint: `No ${languageName(withoutScript(lang))} translation yet, so this is as spoken.` }
}

export function Player({ item }: { item: NowPlaying }) {
    const { people, transcriptLang, notes } = useStore()
    const dialogRef = useRef<HTMLDialogElement>(null)
    const { segments } = item
    const playback = usePlayback(segments)
    const note = segments[playback.index]
    const speaker = people[note.senderId]
    // The transcript can arrive while the note is playing, so look for a newer copy.
    const transcript = transcriptFor(notes.find((other) => other.id === note.id) ?? note, transcriptLang)

    // Show whole words lighting up in step with the voice. Longer words take longer to say.
    const words = useMemo(() => {
        const list = transcript.text?.split(' ') ?? []
        const totalWeight = list.reduce((sum, word) => sum + word.length + 1, 0)
        let sum = 0
        return list.map((word) => {
            const startsAt = sum / totalWeight
            sum += word.length + 1
            return { word, startsAt }
        })
    }, [transcript.text])
    const progress = playback.elapsed / note.durationSec

    const cast = [...new Set(segments.map((segment) => segment.senderId))]

    useEffect(() => {
        dialogRef.current?.showModal()
    }, [])

    useEffect(() => {
        markHeard(note.id)
    }, [note.id])

    return (
        <dialog
            ref={dialogRef}
            className="player"
            aria-label={item.title ?? `Voice note from ${speaker.name}`}
            style={{ transformOrigin: `${item.x}px ${item.y}px` }}
            onClose={stopPlaying}
            onClick={(event) => {
                // The dialog fills the window, so a click that lands on it missed the content.
                if (event.target === event.currentTarget) dialogRef.current?.close()
            }}
        >
            <div className="player-body">
                {item.title && <h2>{item.title}</h2>}

                <div className="player-stage" key={note.id}>
                    <div className="player-speaker">
                        <Avatar person={speaker} size={104} />
                        <span>{speaker.name}</span>
                    </div>
                    <SpeechBubble style={speaker.bubble}>
                        {transcript.text ? (
                            <p className="player-words" lang={transcript.lang}>
                                {words.map(({ word, startsAt }, i) => (
                                    <span key={i} className={startsAt <= progress ? 'said' : undefined}>
                                        {word}{' '}
                                    </span>
                                ))}
                            </p>
                        ) : (
                            <p className="player-hint">{transcript.hint}</p>
                        )}
                        {transcript.text && transcript.hint && <p className="player-hint">{transcript.hint}</p>}
                    </SpeechBubble>
                </div>

                <div className="player-controls">
                    <button
                        type="button"
                        className="round"
                        autoFocus
                        onClick={playback.toggle}
                        aria-label={playback.playing ? 'Pause' : 'Play'}
                    >
                        <Icon name={playback.playing ? 'pause' : 'play'} />
                    </button>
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
                        <input
                            type="range"
                            min={0}
                            max={playback.total}
                            step={0.1}
                            value={playback.position}
                            onChange={(event) => playback.seek(Number(event.target.value))}
                            aria-label="Playback position"
                            aria-valuetext={`${clock(playback.position)} of ${clock(playback.total)}`}
                        />
                    </div>
                    <span className="player-time">
                        {clock(playback.position)} / {clock(playback.total)}
                    </span>
                </div>

                <div className="player-foot">
                    {cast.length > 1 && (
                        <div className="player-cast" aria-hidden="true">
                            {cast.map((id) => (
                                <span key={id} className={id === speaker.id ? 'on' : undefined}>
                                    <Avatar person={people[id]} size={34} />
                                </span>
                            ))}
                        </div>
                    )}
                    <button type="button" className="text-button" onClick={() => dialogRef.current?.close()}>
                        Close
                    </button>
                </div>
            </div>
        </dialog>
    )
}
