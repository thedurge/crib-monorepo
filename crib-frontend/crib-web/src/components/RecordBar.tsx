import { useRef, useState } from 'react'
import { errorMessage } from '../lib/api'
import { clock } from '../lib/format'
import { sendNote } from '../lib/store'
import { useRecorder } from '../lib/useRecorder'
import type { Person, VoiceNote } from '../types'
import { Icon } from './Icon'
import { Waveform } from './Waveform'

type Props = {
    roomId: string
    replyTo: { note: VoiceNote; sender: Person } | null
    onCancelReply: () => void
}

export function RecordBar({ roomId, replyTo, onCancelReply }: Props) {
    const recorder = useRecorder()
    const previewRef = useRef<HTMLAudioElement>(null)
    const [previewing, setPreviewing] = useState(false)

    const [sending, setSending] = useState(false)
    const [sendError, setSendError] = useState<string | null>(null)

    async function send() {
        if (!recorder.recording) return
        previewRef.current?.pause()
        setSending(true)
        setSendError(null)
        try {
            await sendNote({ roomId, ...recorder.recording, replyToId: replyTo?.note.id })
        } catch (err) {
            // Keep the recording so they can try again.
            setSendError(errorMessage(err))
            setSending(false)
            return
        }
        setSending(false)
        recorder.reset(false)
        setPreviewing(false)
        onCancelReply()
    }

    return (
        <div className="record">
            {recorder.error && <p className="error" role="alert">{recorder.error}</p>}
            {sendError && <p className="error" role="alert">{sendError}</p>}
            {replyTo && (
                <p className="record-reply">
                    <Icon name="reply" size={16} />
                    Replying to {replyTo.sender.name}
                    <button type="button" className="text-button" onClick={onCancelReply}>Cancel</button>
                </p>
            )}

            {(recorder.status === 'idle' || recorder.status === 'starting') && (
                <button type="button" className="record-start" onClick={() => void recorder.start()} disabled={recorder.status === 'starting'}>
                    <Icon name="mic" size={22} />
                    {recorder.status === 'starting' ? 'Waiting for the microphone' : 'Record a voice note'}
                </button>
            )}

            {recorder.status === 'recording' && (
                <div className="record-row">
                    <button type="button" className="text-button" onClick={() => recorder.reset(true)}>Discard</button>
                    <span className="record-time" role="timer">{clock(recorder.seconds)}</span>
                    <Waveform peaks={recorder.levels.map((level) => Math.max(0.06, Math.min(1, level * 5)))} />
                    <button type="button" className="button" onClick={recorder.stop}>
                        <Icon name="stop" size={18} /> Stop
                    </button>
                </div>
            )}

            {recorder.status === 'ready' && recorder.recording && (
                <div className="record-row">
                    <button type="button" className="text-button" disabled={sending} onClick={() => { setPreviewing(false); setSendError(null); recorder.reset(true) }}>Discard</button>
                    <button
                        type="button"
                        className="round small"
                        aria-label={previewing ? 'Pause preview' : 'Listen before sending'}
                        onClick={() => (previewing ? previewRef.current?.pause() : void previewRef.current?.play())}
                    >
                        <Icon name={previewing ? 'pause' : 'play'} size={18} />
                    </button>
                    <Waveform peaks={recorder.recording.peaks} />
                    <span className="record-time">{clock(recorder.recording.durationSec)}</span>
                    <button type="button" className="button" disabled={sending} onClick={() => void send()}>{sending ? 'Sending' : 'Send'}</button>
                    <audio
                        ref={previewRef}
                        src={recorder.recording.audioUrl}
                        onPlay={() => setPreviewing(true)}
                        onPause={() => setPreviewing(false)}
                        onEnded={() => setPreviewing(false)}
                    />
                </div>
            )}
        </div>
    )
}
