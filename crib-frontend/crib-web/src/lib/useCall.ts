import { useEffect, useRef, useState } from 'react'
import type { Room as LiveKitRoom } from 'livekit-client'
import { api, errorMessage } from './api'
import type { CallToken, Room } from '../types'

export type CallPerson = { id: string; name: string; speaking: boolean; muted: boolean }

type CallState = {
    status: 'connecting' | 'live' | 'reconnecting' | 'failed'
    // Why the call failed or ended.
    error: string | null
    people: CallPerson[]
    muted: boolean
    // Some browsers keep a page silent until it is clicked.
    soundBlocked: boolean
}

const JOINING: CallState = { status: 'connecting', error: null, people: [], muted: true, soundBlocked: false }

// Joins the room's audio call. The sound goes through LiveKit; our API only hands out the pass to get in.
export function useCall(room: Room) {
    const [state, setState] = useState<CallState>(JOINING)
    // While the browser is asking for the microphone, or turning it on or off.
    const [micBusy, setMicBusy] = useState(false)
    const [micError, setMicError] = useState<string | null>(null)
    // Goes up by one to join again after the call failed.
    const [attempt, setAttempt] = useState(0)
    const callRef = useRef<LiveKitRoom | null>(null)

    async function setMic(call: LiveKitRoom, on: boolean) {
        setMicBusy(true)
        setMicError(null)
        try {
            await call.localParticipant.setMicrophoneEnabled(on)
        } catch (err) {
            // Without a microphone they can still listen. If they have left meanwhile, there is nothing to say.
            if (callRef.current === call) setMicError(micProblem(err))
        }
        if (callRef.current === call) setMicBusy(false)
    }

    useEffect(() => {
        let cancelled = false
        let cleanUp = () => {}
        setState(JOINING)
        setMicBusy(false)
        setMicError(null)

        async function join() {
            const [{ url, token }, { DisconnectReason, Room: LiveKit, RoomEvent, Track }] = await Promise.all([
                api<CallToken>(`/api/rooms/${room.id}/call-token`, { method: 'POST' }),
                import('livekit-client'),
            ])
            if (cancelled) return

            const call = new LiveKit()
            const speakers = new Set<HTMLMediaElement>()
            callRef.current = call
            cleanUp = () => {
                callRef.current = null
                speakers.forEach((element) => element.remove())
                void call.disconnect()
            }

            let status: CallState['status'] = 'connecting'
            const refresh = () => {
                if (cancelled || status === 'failed') return
                setState({
                    status,
                    error: null,
                    // Our API uses each person's own id as their LiveKit identity.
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
            })
            call.on(RoomEvent.TrackUnsubscribed, (track) =>
                track.detach().forEach((element) => {
                    speakers.delete(element)
                    element.remove()
                }),
            )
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
                // A first connection that fails lands here too, but the catch below reports that one.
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
    }, [room.id, attempt])

    return {
        ...state,
        micBusy,
        micError,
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
