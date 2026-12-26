import { Button } from '@progress/kendo-react-buttons'
import { useState } from 'react'
import { errorMessage } from '../lib/api'
import { bubbleVars } from '../lib/bubbles'
import { clock, timeOfDay } from '../lib/format'
import { play } from '../lib/store'
import type { Person, VoiceNote } from '../types'
import { Avatar } from './Avatar'
import { Icon } from './Icon'
import { Waveform } from './Waveform'

type Props = {
    note: VoiceNote
    sender: Person
    mine: boolean
    unheard: boolean
    repliedTo?: { note: VoiceNote; sender: Person }
    onReply: () => void
}

export function NoteRow({ note, sender, mine, unheard, repliedTo, onReply }: Props) {
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    async function listen(button: HTMLElement) {
        const box = button.getBoundingClientRect()
        setLoading(true)
        setError(null)
        try {
            await play({ segments: [note], x: box.x + box.width / 2, y: box.y + box.height / 2 })
        } catch (err) {
            setError(errorMessage(err))
        }
        setLoading(false)
    }

    return (
        <li id={`note-${note.id}`} className={`note ${mine ? 'mine' : ''}`}>
            {!mine && <Avatar person={sender} size={40} />}
            <div className="note-main">
                <div className="note-meta">
                    {!mine && <strong>{sender.name}</strong>}
                    <time dateTime={note.createdAt}>{timeOfDay(note.createdAt)}</time>
                    {unheard && <span className="new">New</span>}
                </div>
                <div className={`note-bubble pattern-${sender.bubble.pattern}`} style={bubbleVars(sender.bubble)}>
                    {repliedTo && (
                        <Button
                            type="button"
                            className="note-quote"
                            onClick={() =>
                                document
                                    .getElementById(`note-${repliedTo.note.id}`)
                                    ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                            }
                        >
                            <Icon name="reply" size={14} />
                            {repliedTo.sender.name}, {clock(repliedTo.note.durationSec)}
                        </Button>
                    )}
                    <div className="note-audio">
                        <Button
                            type="button"
                            className="note-play"
                            aria-label={`Play ${mine ? 'your' : `${sender.name}'s`} voice note, ${clock(note.durationSec)}`}
                            disabled={loading}
                            onClick={(event) => void listen(event.currentTarget)}
                        >
                            <Icon name="play" />
                        </Button>
                        <Waveform peaks={note.peaks} />
                        <span className="note-length">{clock(note.durationSec)}</span>
                    </div>
                </div>
                {error && <p className="error" role="alert">{error}</p>}
            </div>
            <Button type="button" className="note-reply" onClick={onReply} aria-label={`Reply to ${mine ? 'your own' : `${sender.name}'s`} voice note`}>
                <Icon name="reply" size={18} />
                Reply
            </Button>
        </li>
    )
}
