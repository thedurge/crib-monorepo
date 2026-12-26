import { useCallback, useEffect, useRef, useState } from 'react'
import type { Room as LiveKitRoom } from 'livekit-client'
import { api, errorMessage } from './api'
import { uploadCallTrack } from './callClips'
import type { CallMarkerInput } from './callClips'
import type { CallToken, Room } from '../types'

export type CallPerson = { id: string; name: string; speaking: boolean; muted: boolean }

type CallState = {
    status: 'connecting' | 'live' | 'reconnecting' | 'failed'
    error: string | null
    people: CallPerson[]
    muted: boolean
    soundBlocked: boolean
    sessionId: string | null
    sessionStartedAt: string | null
}

const JOINING: CallState = {
    status: 'connecting',
    error: null,
    people: [],
    muted: true,
    soundBlocked: false,
    sessionId: null,
    sessionStartedAt: null,
}

type LocalRecording = {
    recorder: MediaRecorder
    stream: MediaStream
    audioCtx: AudioContext
    mixDest: MediaStreamAudioDestinationNode
    remoteSources: Map<string, MediaStreamAudioSourceNode>
    chunks: Blob[]
    startedAt: string
    startedMs: number
    peaks: number[]
    spikes: CallMarkerInput[]
    stopAnalyser: () => void
}

function pickMimeType(): string {
    for (const type of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
        if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) return type
    }
    return ''
}

function downsamplePeaks(raw: number[], target = 80): number[] {
    if (raw.length === 0) return [0.3, 0.4, 0.3]
    if (raw.length <= target) return raw.map((v) => Math.max(0.05, Math.min(1, v)))
    const step = raw.length / target
    return Array.from({ length: target }, (_, i) => {
        const slice = raw.slice(Math.floor(i * step), Math.ceil((i + 1) * step))
        const max = slice.reduce((a, b) => Math.max(a, b), 0)
        return Math.max(0.05, Math.min(1, max))
    })
}

// Joins the room's audio call on LiveKit and records this participant's mic locally (with consent)
// so the AI can find highlight clips after the call.
export function useCall(room: Room) {
    const [state, setState] = useState<CallState>(JOINING)
    const [micBusy, setMicBusy] = useState(false)
    const [micError, setMicError] = useState<string | null>(null)
    const [recordingConsent, setRecordingConsent] = useState(true)
    const [recording, setRecording] = useState(false)
    const [attempt, setAttempt] = useState(0)

    const callRef = useRef<LiveKitRoom | null>(null)
    const recRef = useRef<LocalRecording | null>(null)
    const sessionRef = useRef<{ id: string; startedMs: number } | null>(null)
    const consentRef = useRef(true)

    const stopLocalRecorder = useCallback((): Promise<{ blob: Blob; startedAt: string; durationSec: number; peaks: number[]; spikes: CallMarkerInput[] } | null> => {
        const rec = recRef.current
        if (!rec) return Promise.resolve(null)
        recRef.current = null
        setRecording(false)
        rec.stopAnalyser()

        return new Promise((resolve) => {
            const finish = () => {
                rec.stream.getTracks().forEach((t) => t.stop())
                const durationSec = Math.max(0.5, (Date.now() - rec.startedMs) / 1000)
                const blob = new Blob(rec.chunks, { type: rec.recorder.mimeType || 'audio/webm' })
                resolve(blob.size > 0 ? { blob, startedAt: rec.startedAt, durationSec, peaks: downsamplePeaks(rec.peaks), spikes: rec.spikes } : null)
            }
            if (rec.recorder.state === 'inactive') {
                finish()
                return
            }
            rec.recorder.addEventListener('stop', finish, { once: true })
            rec.recorder.stop()
        })
    }, [])

    const startLocalRecorder = useCallback(async () => {
        if (recRef.current || !consentRef.current || typeof MediaRecorder === 'undefined') return
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
            if (!consentRef.current || !callRef.current) {
                stream.getTracks().forEach((t) => t.stop())
                return
            }
            const mimeType = pickMimeType()
            const audioCtx = new AudioContext()
            const mixDest = audioCtx.createMediaStreamDestination()
            const localSource = audioCtx.createMediaStreamSource(stream)
            const analyser = audioCtx.createAnalyser()
            analyser.fftSize = 256

            // Mix local mic + any remote LiveKit audio tracks into mixDest, and sample loudness via analyser.
            localSource.connect(mixDest)
            localSource.connect(analyser)

            const remoteSources = new Map<string, MediaStreamAudioSourceNode>()
            if (callRef.current) {
                for (const participant of callRef.current.remoteParticipants.values()) {
                    for (const pub of participant.audioTrackPublications.values()) {
                        const mediaTrack = pub.track?.mediaStreamTrack
                        if (mediaTrack) {
                            const src = audioCtx.createMediaStreamSource(new MediaStream([mediaTrack]))
                            src.connect(mixDest)
                            src.connect(analyser)
                            remoteSources.set(mediaTrack.id, src)
                        }
                    }
                }
            }

            const recorder = mimeType ? new MediaRecorder(mixDest.stream, { mimeType }) : new MediaRecorder(mixDest.stream)
            const chunks: Blob[] = []
            const peaks: number[] = []
            const spikes: CallMarkerInput[] = []
            const startedMs = Date.now()
            const startedAt = new Date(startedMs).toISOString()

            recorder.ondataavailable = (event) => {
                if (event.data.size > 0) chunks.push(event.data)
            }

            const data = new Uint8Array(analyser.frequencyBinCount)
            let lastSpikeMs = 0

            const timer = window.setInterval(() => {
                analyser.getByteTimeDomainData(data)
                let sum = 0
                for (let i = 0; i < data.length; i++) {
                    const norm = (data[i] - 128) / 128
                    sum += norm * norm
                }
                const rms = Math.sqrt(sum / data.length)
                const level = Math.min(1, rms * 3.5)
                peaks.push(level)

                // Loud laughter or excited moment -> candidate volume_spike (at most once every 10s).
                const now = Date.now()
                if (level > 0.72 && now - lastSpikeMs > 10_000 && sessionRef.current) {
                    lastSpikeMs = now
                    spikes.push({
                        kind: 'volume_spike',
                        offsetSec: Math.max(0, (now - sessionRef.current.startedMs) / 1000),
                        intensity: Number(level.toFixed(2)),
                    })
                }
            }, 250)

            const stopAnalyser = () => {
                clearInterval(timer)
                remoteSources.forEach((src) => src.disconnect())
                remoteSources.clear()
                void audioCtx.close().catch(() => {})
            }

            recorder.start(1000)
            recRef.current = { recorder, stream, audioCtx, mixDest, remoteSources, chunks, startedAt, startedMs, peaks, spikes, stopAnalyser }
            setRecording(true)
        } catch {
            // Mic permission denied or unavailable; LiveKit handles its own mic error message.
        }
    }, [])

    async function setMic(call: LiveKitRoom, on: boolean) {
        setMicBusy(true)
        setMicError(null)
        try {
            await call.localParticipant.setMicrophoneEnabled(on)
            if (on && consentRef.current) await startLocalRecorder()
        } catch (err) {
            if (callRef.current === call) setMicError(micProblem(err))
        }
        if (callRef.current === call) setMicBusy(false)
    }

    const toggleRecordingConsent = useCallback(() => {
        const next = !consentRef.current
        consentRef.current = next
        setRecordingConsent(next)
        if (!next) {
            void stopLocalRecorder()
        } else if (callRef.current) {
            void startLocalRecorder()
        }
    }, [startLocalRecorder, stopLocalRecorder])

    const finishAndUpload = useCallback(async (clipThatOffsets: number[]) => {
        const session = sessionRef.current
        const recorded = await stopLocalRecorder()
        const call = callRef.current
        const wasLastPerson = call ? call.remoteParticipants.size === 0 : true
        if (call) {
            callRef.current = null
            void call.disconnect()
        }
        if (!session || !recorded || recorded.durationSec < 1) {
            return { uploaded: false, status: 'skipped' }
        }

        const markers: CallMarkerInput[] = [
            ...clipThatOffsets.map((offsetSec) => ({ kind: 'clip_that' as const, offsetSec, intensity: 1.0 })),
            ...recorded.spikes,
        ]

        const result = await uploadCallTrack(session.id, {
            blob: recorded.blob,
            startedAt: recorded.startedAt,
            durationSec: recorded.durationSec,
            peaks: recorded.peaks,
            markers,
            endSession: wasLastPerson,
        })
        return { uploaded: true, status: result.status }
    }, [stopLocalRecorder])

    useEffect(() => {
        let cancelled = false
        let cleanUp = () => {}
        setState(JOINING)
        setMicBusy(false)
        setMicError(null)

        async function join() {
            const [{ url, token, sessionId, startedAt }, { DisconnectReason, Room: LiveKit, RoomEvent, Track }] = await Promise.all([
                api<CallToken>(`/api/rooms/${room.id}/call-token`, { method: 'POST' }),
                import('livekit-client'),
            ])
            if (cancelled) return

            sessionRef.current = { id: sessionId, startedMs: Date.parse(startedAt) || Date.now() }

            const call = new LiveKit()
            const speakers = new Set<HTMLMediaElement>()
            callRef.current = call
            cleanUp = () => {
                callRef.current = null
                void stopLocalRecorder()
                speakers.forEach((element) => element.remove())
                void call.disconnect()
            }

            let status: CallState['status'] = 'connecting'
            const refresh = () => {
                if (cancelled || status === 'failed') return
                setState({
                    status,
                    error: null,
                    sessionId,
                    sessionStartedAt: startedAt,
                    people: [call.localParticipant, ...call.remoteParticipants.values()].map((person) => ({
                        id: person.identity,
                        name: person.name || 'Someone',
                        speaking: person.isSpeaking,
                        muted: !person.isMicrophoneEnabled,
                    })),
                    muted: !call.localParticipant.isMicrophoneEnabled,
                    soundBlocked: !call.canPlaybackAudio,
                })
            }
            const become = (next: CallState['status']) => () => {
                status = next
                refresh()
            }

            call.on(RoomEvent.TrackSubscribed, (track) => {
                if (track.kind !== Track.Kind.Audio) return
                const element = track.attach()
                speakers.add(element)
                document.body.append(element)

                // Also route remote audio into the live call mix so overlaps & laughter are recorded together.
                const rec = recRef.current
                const mediaTrack = track.mediaStreamTrack
                if (rec && mediaTrack && !rec.remoteSources.has(mediaTrack.id)) {
                    const src = rec.audioCtx.createMediaStreamSource(new MediaStream([mediaTrack]))
                    src.connect(rec.mixDest)
                    rec.remoteSources.set(mediaTrack.id, src)
                }
            })
            call.on(RoomEvent.TrackUnsubscribed, (track) => {
                const rec = recRef.current
                const mediaTrack = track.mediaStreamTrack
                if (rec && mediaTrack) {
                    rec.remoteSources.get(mediaTrack.id)?.disconnect()
                    rec.remoteSources.delete(mediaTrack.id)
                }
                track.detach().forEach((element) => {
                    speakers.delete(element)
                    element.remove()
                })
            })
            for (const event of [
                RoomEvent.ParticipantConnected,
                RoomEvent.ParticipantDisconnected,
                RoomEvent.ActiveSpeakersChanged,
                RoomEvent.TrackMuted,
                RoomEvent.TrackUnmuted,
                RoomEvent.TrackPublished,
                RoomEvent.TrackUnpublished,
                RoomEvent.LocalTrackPublished,
                RoomEvent.LocalTrackUnpublished,
                RoomEvent.AudioPlaybackStatusChanged,
            ] as const) {
                call.on(event, refresh)
            }
            call.on(RoomEvent.Reconnecting, become('reconnecting'))
            call.on(RoomEvent.SignalReconnecting, become('reconnecting'))
            call.on(RoomEvent.Reconnected, become('live'))
            call.on(RoomEvent.Disconnected, (reason) => {
                if (cancelled || status === 'connecting') return
                status = 'failed'
                cleanUp()
                setState({
                    ...JOINING,
                    status,
                    error: reason === DisconnectReason.DUPLICATE_IDENTITY
                        ? 'You joined this call in another tab or on another device.'
                        : 'The call dropped. Check your internet and join again.',
                })
            })

            try {
                await call.connect(url, token)
            } catch (err) {
                console.error('Could not connect to LiveKit.', err)
                throw new Error("Couldn't connect to the call. Check your internet and try again.")
            }
            if (cancelled) return
            become('live')()
            await setMic(call, true)
        }

        join().catch((err: unknown) => {
            cleanUp()
            if (!cancelled) setState({ ...JOINING, status: 'failed', error: errorMessage(err) })
        })

        return () => {
            cancelled = true
            cleanUp()
        }
    }, [room.id, attempt, stopLocalRecorder])

    return {
        ...state,
        micBusy,
        micError,
        recording,
        recordingConsent,
        toggleRecordingConsent,
        finishAndUpload,
        toggleMute: () => callRef.current && void setMic(callRef.current, state.muted),
        turnOnSound: () => void callRef.current?.startAudio(),
        joinAgain: () => setAttempt(attempt + 1),
    }
}

function micProblem(err: unknown): string {
    const name = err instanceof Error ? err.name : ''
    if (name === 'NotAllowedError') {
        return "You can listen, but nobody can hear you. Allow the microphone from the icon in the address bar, then unmute."
    }
    if (name === 'NotFoundError') return 'You can listen, but no microphone was found. Plug one in, then unmute.'
    return "Your microphone didn't respond. Another app may be using it. Try again."
}
