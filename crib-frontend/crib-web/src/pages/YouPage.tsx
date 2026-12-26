import { useRef, useState } from 'react'
import { Button } from '@progress/kendo-react-buttons'
import { DropDownList } from '@progress/kendo-react-dropdowns'
import type { DropDownListHandle } from '@progress/kendo-react-dropdowns'
import { Input } from '@progress/kendo-react-inputs'
import { Label } from '@progress/kendo-react-labels'
import { Avatar } from '../components/Avatar'
import { PhotoPicker } from '../components/PhotoPicker'
import { SpeechBubble } from '../components/SpeechBubble'
import { errorMessage } from '../lib/api'
import { BUBBLE_COLOURS, BUBBLE_FONTS, BUBBLE_PATTERNS, bubbleVars, isReadable } from '../lib/bubbles'
import { AS_SPOKEN, TRANSCRIPT_CHOICES } from '../lib/languages'
import { phrasesFor } from '../lib/phrases'
import { leave, rename, setBubble, setMyPhoto, setTranscriptLang, useStore } from '../lib/store'
import type { BubbleStyle } from '../types'

const CHEVRON = { name: 'chevron-down', viewBox: '0 0 16 16', content: '<path d="M4 5l4 4 4-4" />' }
const LANGUAGE_OPTIONS = [{ code: AS_SPOKEN, name: 'As spoken (no translation)' }, ...TRANSCRIPT_CHOICES]

export default function YouPage() {
    const { people, meId, transcriptLang, bubbleError } = useStore()
    const me = people[meId]
    const phrases = phrasesFor(transcriptLang)
    const [name, setName] = useState(me.name)
    const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null)
    const langRef = useRef<DropDownListHandle>(null)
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
                {bubbleError && <p className="error" role="alert">{bubbleError}</p>}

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
