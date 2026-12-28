import { Button } from '@progress/kendo-react-buttons'
import { useState } from 'react'
import { errorMessage } from '../lib/api'
import { clock } from '../lib/format'
import { play, useStore } from '../lib/store'
import type { Person, VoiceNote } from '../types'
import { CdCase } from './cd'
import { Icon } from './Icon'

type Props = {
    note: VoiceNote
    sender: Person
    mine: boolean
    unheard: boolean
    repliedTo?: { note: VoiceNote; sender: Person }
    onReply: () => void
    onInspect?: () => void
}

export function NoteRow({ note, sender, mine, unheard, repliedTo, onReply, onInspect }: Props) {
    const { nowPlaying, isPlaying, people } = useStore()
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const isActive = nowPlaying?.id === note.id

    async function listen(button: HTMLElement) {
        if (loading) return
        const box = button.getBoundingClientRect()
        setLoading(true)
        setError(null)
        try {
            await play({
                id: note.id,
                kind: 'voice-note',
                personId: note.senderId,
                roomId: note.roomId,
                title: sender.name,
                subtitle: clock(note.durationSec),
                segments: [note],
                turns: note.turns,
                reactions: note.reactions,
                transcriptOpen: false,
                x: box.x + box.width / 2,
                y: box.y + box.height / 2,
            })
        } catch (err) {
            setError(errorMessage(err))
        }
        setLoading(false)
    }

    return (
        <li id={`note-${note.id}`} className={`note ${mine ? 'mine' : ''}`}>
            <div className="note-main">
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
                <CdCase
                    variant="voice-note"
                    sender={sender}
                    people={people}
                    createdAt={note.createdAt}
                    active={isActive}
                    playing={isActive && isPlaying}
                    reactions={note.stickerReactions}
                    badge={unheard ? 'New' : clock(note.durationSec)}
                    onClick={(event) => void listen(event.currentTarget)}
                    onLongPress={onInspect}
                />
                {error && <p className="error" role="alert">{error}</p>}
            </div>
            <Button
                type="button"
                className="note-reply"
                onClick={onReply}
                aria-label={`Reply to ${mine ? 'your own' : `${sender.name}'s`} voice note`}
            >
                <Icon name="reply" size={18} />
                Reply
            </Button>
        </li>
    )
}
