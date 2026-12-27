import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@progress/kendo-react-buttons'
import { DropDownList } from '@progress/kendo-react-dropdowns'
import type { DropDownListHandle } from '@progress/kendo-react-dropdowns'
import { Input } from '@progress/kendo-react-inputs'
import { Label } from '@progress/kendo-react-labels'
import { Avatar } from '../components/Avatar'
import { PhotoPicker } from '../components/PhotoPicker'
import { LyricsSpeechBubble } from '../components/SpeechBubble'
import { CdSkinPicker } from '../components/transcript'
import { errorMessage } from '../lib/api'
import {
    BUBBLE_COLOURS,
    BUBBLE_FONTS,
    BUBBLE_PATTERNS,
    KARAOKE_MARKERS,
    LYRICS_TRANSITIONS,
    bubbleVars,
    isReadable,
    resolveKaraoke,
    resolveTransition,
} from '../lib/bubbles'
import { AS_SPOKEN, TRANSCRIPT_CHOICES } from '../lib/languages'
import { buildLyricsLines } from '../lib/lyrics'
import { phrasesFor } from '../lib/phrases'
import { leave, rename, setBubble, setCdSkin, setMyPhoto, setTranscriptLang, useStore } from '../lib/store'
import type { BubbleStyle, KaraokeMarker, LyricsTransition } from '../types'

const CHEVRON = { name: 'chevron-down', viewBox: '0 0 16 16', content: '<path d="M4 5l4 4 4-4" />' }
const LANGUAGE_OPTIONS = [{ code: AS_SPOKEN, name: 'As spoken (no translation)' }, ...TRANSCRIPT_CHOICES]

const HERO_DURATION = 9.0
const MINI_DURATION = 4.2
// Representative paused frame: line 2 centered, mid-word karaoke highlight visible.
const MINI_PAUSED_ELAPSED = 1.85
const ENTRANCE_MS = 2400
const CLICK_PREVIEW_MS = 2600

const MINI_SAMPLE_TEXT =
    'Chai is ready now! Come sit by the window, everyone is waiting for your story.'

export default function YouPage() {
    const { people, meId, transcriptLang, bubbleError, cdSkin } = useStore()
    const me = people[meId]
    const phrases = phrasesFor(transcriptLang)
    const [name, setName] = useState(me.name)
    const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null)
    const langRef = useRef<DropDownListHandle>(null)

    const currentTransition = resolveTransition(me.bubble)
    const currentKaraoke = resolveKaraoke(me.bubble)

    // Live hero preview clock (loops smoothly; user can also scrub or pause).
    const [heroPlaying, setHeroPlaying] = useState(true)
    const [heroElapsed, setHeroElapsed] = useState(0.4)

    // Playful entrance: all option cards animate together for ~2.4s on mount, then pause cleanly.
    const [entrancePlaying, setEntrancePlaying] = useState(true)
    const [activeTransitionPreview, setActiveTransitionPreview] = useState<LyricsTransition | null>(null)
    const [activeKaraokePreview, setActiveKaraokePreview] = useState<KaraokeMarker | null>(null)
    const [miniClock, setMiniClock] = useState(0.2)

    const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const karaokeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

    const heroLines = useMemo(() => {
        const fullSample = `${phrases.bubble} Put the kettle on, we have so much to catch up on tonight!`
        return buildLyricsLines(fullSample, HERO_DURATION, null, 28)
    }, [phrases.bubble])

    const miniLines = useMemo(() => buildLyricsLines(MINI_SAMPLE_TEXT, MINI_DURATION, null, 22), [])

    // End the playful entrance animation after ~2.4s.
    useEffect(() => {
        const timer = setTimeout(() => setEntrancePlaying(false), ENTRANCE_MS)
        return () => {
            clearTimeout(timer)
            clearTimeout(transitionTimerRef.current)
            clearTimeout(karaokeTimerRef.current)
        }
    }, [])

    // Drive the live hero preview timeline.
    useEffect(() => {
        if (!heroPlaying) return
        let frame = 0
        let last = performance.now()
        const tick = (now: number) => {
            const dt = (now - last) / 1000
            last = now
            setHeroElapsed((prev) => (prev + dt) % HERO_DURATION)
            frame = requestAnimationFrame(tick)
        }
        frame = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(frame)
    }, [heroPlaying])

    // Drive the option-card mini preview timeline whenever entrance or a clicked option is animating.
    const anyMiniAnimating = entrancePlaying || activeTransitionPreview !== null || activeKaraokePreview !== null
    useEffect(() => {
        if (!anyMiniAnimating) return
        let frame = 0
        let last = performance.now()
        const tick = (now: number) => {
            const dt = (now - last) / 1000
            last = now
            setMiniClock((prev) => (prev + dt * 1.15) % MINI_DURATION)
            frame = requestAnimationFrame(tick)
        }
        frame = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(frame)
    }, [anyMiniAnimating])

    const change = (patch: Partial<BubbleStyle>) => setBubble({ ...me.bubble, ...patch })

    const selectTransition = (id: LyricsTransition) => {
        change({ transition: id })
        setMiniClock(0.1)
        setActiveTransitionPreview(id)
        setHeroElapsed(0.1)
        setHeroPlaying(true)
        clearTimeout(transitionTimerRef.current)
        transitionTimerRef.current = setTimeout(() => {
            setActiveTransitionPreview(null)
        }, CLICK_PREVIEW_MS)
    }

    const selectKaraoke = (id: KaraokeMarker) => {
        change({ karaoke: id })
        setMiniClock(0.6)
        setActiveKaraokePreview(id)
        setHeroElapsed(0.1)
        setHeroPlaying(true)
        clearTimeout(karaokeTimerRef.current)
        karaokeTimerRef.current = setTimeout(() => {
            setActiveKaraokePreview(null)
        }, CLICK_PREVIEW_MS)
    }

    async function attempt(action: () => Promise<void>) {
        setMessage(null)
        try {
            await action()
            setMessage({ text: 'Saved.', bad: false })
        } catch (err) {
            setMessage({ text: errorMessage(err), bad: true })
        }
    }

    return (
        <main className="you">
            <h1>You</h1>

            <section className="you-bubble">
                <div className="you-preview-wrap">
                    <div className="you-preview">
                        <Avatar person={me} size={80} />
                        <LyricsSpeechBubble
                            style={me.bubble}
                            lines={heroLines}
                            elapsed={heroElapsed}
                            lang={phrases.lang}
                            onSeek={(sec) => setHeroElapsed(sec)}
                            compact
                        />
                    </div>
                    <div className="you-preview-bar">
                        <p className="hint">Scroll or tap a line to scrub. This is how your voice notes play.</p>
                        <Button
                            type="button"
                            className="text-button"
                            onClick={() => setHeroPlaying((playing) => !playing)}
                        >
                            {heroPlaying ? 'Pause preview' : 'Play preview'}
                        </Button>
                    </div>
                </div>
                {bubbleError && <p className="error" role="alert">{bubbleError}</p>}

                <fieldset>
                    <legend>Next-line transition</legend>
                    <div className="fx-grid">
                        {LYRICS_TRANSITIONS.map((item) => {
                            const isSelected = currentTransition === item.id
                            const isAnimating = entrancePlaying || activeTransitionPreview === item.id
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    className="fx-card"
                                    aria-pressed={isSelected}
                                    onClick={() => selectTransition(item.id)}
                                >
                                    <div className="fx-card-preview" style={bubbleVars(me.bubble)} aria-hidden="true">
                                        <LyricsSpeechBubble
                                            style={{ ...me.bubble, transition: item.id }}
                                            lines={miniLines}
                                            elapsed={isAnimating ? miniClock : MINI_PAUSED_ELAPSED}
                                            compact
                                            interactive={false}
                                        />
                                    </div>
                                    <div className="fx-card-meta">
                                        <strong>
                                            {isAnimating && <span className="fx-playing-dot" aria-hidden="true" />}
                                            {item.name}
                                        </strong>
                                        <span>{item.tagline}</span>
                                    </div>
                                </button>
                            )
                        })}
                    </div>
                </fieldset>

                <fieldset>
                    <legend>Karaoke marker</legend>
                    <div className="fx-grid">
                        {KARAOKE_MARKERS.map((item) => {
                            const isSelected = currentKaraoke === item.id
                            const isAnimating = entrancePlaying || activeKaraokePreview === item.id
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    className="fx-card"
                                    aria-pressed={isSelected}
                                    onClick={() => selectKaraoke(item.id)}
                                >
                                    <div className="fx-card-preview" style={bubbleVars(me.bubble)} aria-hidden="true">
                                        <LyricsSpeechBubble
                                            style={{ ...me.bubble, karaoke: item.id }}
                                            lines={miniLines}
                                            elapsed={isAnimating ? miniClock : MINI_PAUSED_ELAPSED}
                                            compact
                                            interactive={false}
                                        />
                                    </div>
                                    <div className="fx-card-meta">
                                        <strong>
                                            {isAnimating && <span className="fx-playing-dot" aria-hidden="true" />}
                                            {item.name}
                                        </strong>
                                        <span>{item.tagline}</span>
                                    </div>
                                </button>
                            )
                        })}
                    </div>
                </fieldset>

                <fieldset>
                    <legend>Colour</legend>
                    <div className="swatches">
                        {BUBBLE_COLOURS.map((colour) => (
                            <Button
                                key={colour.name}
                                type="button"
                                style={{ background: colour.fill, color: colour.ink }}
                                aria-label={colour.name}
                                title={colour.name}
                                aria-pressed={me.bubble.fill === colour.fill && me.bubble.ink === colour.ink}
                                onClick={() => change({ fill: colour.fill, ink: colour.ink })}
                            >
                                Aa
                            </Button>
                        ))}
                    </div>
                    <div className="own-colours">
                        <label><input type="color" value={me.bubble.fill} onChange={(event) => change({ fill: event.target.value })} /> Bubble</label>
                        <label><input type="color" value={me.bubble.ink} onChange={(event) => change({ ink: event.target.value })} /> Words</label>
                    </div>
                    {!isReadable(me.bubble) && (
                        <p className="error" role="status">These two are close in shade. Your family may struggle to read it.</p>
                    )}
                </fieldset>

                <fieldset>
                    <legend>Lettering</legend>
                    <div className="choices">
                        {BUBBLE_FONTS.map((font) => (
                            <Button key={font.id} type="button" style={{ fontFamily: font.css }} aria-pressed={me.bubble.font === font.id} onClick={() => change({ font: font.id })}>
                                {font.name}
                            </Button>
                        ))}
                    </div>
                </fieldset>

                <fieldset>
                    <legend>Pattern</legend>
                    <div className="choices">
                        {BUBBLE_PATTERNS.map((pattern) => (
                            <Button
                                key={pattern.id}
                                type="button"
                                className={`tile pattern-${pattern.id}`}
                                style={bubbleVars(me.bubble)}
                                aria-pressed={me.bubble.pattern === pattern.id}
                                onClick={() => change({ pattern: pattern.id })}
                            >
                                {pattern.name}
                            </Button>
                        ))}
                    </div>
                </fieldset>

                <fieldset>
                    <legend>CD player skin</legend>
                    <CdSkinPicker value={cdSkin} onChange={setCdSkin} />
                </fieldset>
            </section>

            <section className="you-settings">
                <PhotoPicker hasPhoto={Boolean(me.photo)} onChange={setMyPhoto} />

                <form onSubmit={(event) => { event.preventDefault(); void attempt(() => rename(name.trim())) }}>
                    <Label editorId="my-name">Your name</Label>
                    <div className="field-row">
                        <Input id="my-name" value={name} onChange={(event) => setName(event.value)} validityStyles={false} maxLength={80} pattern=".*\S.*" required />
                        <Button type="submit" className="button quiet" disabled={name.trim() === me.name}>Save</Button>
                    </div>
                </form>

                <div>
                    <Label id="my-lang-label" editorRef={langRef}>Show transcripts in</Label>
                    <DropDownList
                        ref={langRef}
                        id="my-lang"
                        className="select"
                        ariaLabelledBy="my-lang-label"
                        data={LANGUAGE_OPTIONS}
                        svgIcon={CHEVRON}
                        textField="name"
                        dataItemKey="code"
                        value={LANGUAGE_OPTIONS.find((option) => option.code === transcriptLang)}
                        onChange={(event) => void attempt(() => setTranscriptLang(event.value.code))}
                        popupSettings={{ animate: false, height: '340px' }}
                    />
                    <p className="hint">{phrases.hint}</p>
                </div>

                {message && <p className={message.bad ? 'error' : 'hint'} role="status">{message.text}</p>}
                <Button type="button" className="text-button" onClick={() => void leave()}>Sign out</Button>
            </section>
        </main>
    )
}
