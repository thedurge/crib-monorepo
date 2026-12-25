import { useState } from 'react'
import { Avatar } from '../components/Avatar'
import { PhotoPicker } from '../components/PhotoPicker'
import { SpeechBubble } from '../components/SpeechBubble'
import { errorMessage } from '../lib/api'
import { BUBBLE_COLOURS, BUBBLE_FONTS, BUBBLE_PATTERNS, bubbleVars, isReadable } from '../lib/bubbles'
import { AS_SPOKEN, TRANSCRIPT_CHOICES } from '../lib/languages'
import { phrasesFor } from '../lib/phrases'
import { leave, rename, setBubble, setMyPhoto, setTranscriptLang, useStore } from '../lib/store'
import type { BubbleStyle } from '../types'

export default function YouPage() {
    const { people, meId, transcriptLang } = useStore()
    const me = people[meId]
    const phrases = phrasesFor(transcriptLang)
    const [name, setName] = useState(me.name)
    const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null)
    const change = (patch: Partial<BubbleStyle>) => setBubble({ ...me.bubble, ...patch })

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
                <div className="you-preview">
                    <Avatar person={me} size={88} />
                    <SpeechBubble style={me.bubble}>
                        <p className="player-words" lang={phrases.lang}><span className="said">{phrases.bubble}</span></p>
                    </SpeechBubble>
                </div>
                <p className="hint">This is how you look when someone plays your voice.</p>

                <fieldset>
                    <legend>Colour</legend>
                    <div className="swatches">
                        {BUBBLE_COLOURS.map((colour) => (
                            <button
                                key={colour.name}
                                type="button"
                                style={{ background: colour.fill, color: colour.ink }}
                                aria-label={colour.name}
                                title={colour.name}
                                aria-pressed={me.bubble.fill === colour.fill && me.bubble.ink === colour.ink}
                                onClick={() => change({ fill: colour.fill, ink: colour.ink })}
                            >
                                Aa
                            </button>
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
                            <button key={font.id} type="button" style={{ fontFamily: font.css }} aria-pressed={me.bubble.font === font.id} onClick={() => change({ font: font.id })}>
                                {font.name}
                            </button>
                        ))}
                    </div>
                </fieldset>

                <fieldset>
                    <legend>Pattern</legend>
                    <div className="choices">
                        {BUBBLE_PATTERNS.map((pattern) => (
                            <button
                                key={pattern.id}
                                type="button"
                                className={`tile pattern-${pattern.id}`}
                                style={bubbleVars(me.bubble)}
                                aria-pressed={me.bubble.pattern === pattern.id}
                                onClick={() => change({ pattern: pattern.id })}
                            >
                                {pattern.name}
                            </button>
                        ))}
                    </div>
                </fieldset>
            </section>

            <section className="you-settings">
                <PhotoPicker hasPhoto={Boolean(me.photo)} onChange={setMyPhoto} />

                <form onSubmit={(event) => { event.preventDefault(); void attempt(() => rename(name.trim())) }}>
                    <label htmlFor="my-name">Your name</label>
                    <div className="field-row">
                        <input id="my-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} pattern=".*\S.*" required />
                        <button type="submit" className="button quiet" disabled={name.trim() === me.name}>Save</button>
                    </div>
                </form>

                <div>
                    <label htmlFor="my-lang">Show transcripts in</label>
                    <select id="my-lang" value={transcriptLang} onChange={(event) => void attempt(() => setTranscriptLang(event.target.value))}>
                        <option value={AS_SPOKEN}>As spoken (no translation)</option>
                        {TRANSCRIPT_CHOICES.map((choice) => <option key={choice.code} value={choice.code}>{choice.name}</option>)}
                    </select>
                    <p className="hint">{phrases.hint}</p>
                </div>

                {message && <p className={message.bad ? 'error' : 'hint'} role="status">{message.text}</p>}
                <button type="button" className="text-button" onClick={() => void leave()}>Sign out</button>
            </section>
        </main>
    )
}
