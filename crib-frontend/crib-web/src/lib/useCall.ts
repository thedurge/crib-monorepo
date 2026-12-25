import { useEffect, useRef, useState } from 'react'
import type { Room as LiveKitRoom } from 'livekit-client'
import { api, errorMessage } from './api'
import type { CallToken, Room } from '../types'

export type CallPerson = { id: string; name: string; speaking: boolean; muted: boolean }

type CallState = { status: 'connecting' | 'live' | 'failed'; error: string | null; people: CallPerson[] }

// Joins the room's audio call. Calls go through LiveKit.
// Expects the backend to use our user id as the LiveKit identity.
export function useCall(room: Room, meId: string, nameOf: (id: string) => string) {
    const [state, setState] = useState<CallState>({ status: 'connecting', error: null, people: [] })
    const [muted, setMuted] = useState(false)
    const liveRef = useRef<LiveKitRoom | null>(null)
    const nameRef = useRef(nameOf)
    nameRef.current = nameOf

    useEffect(() => {
        let cancelled = false
        let cleanUp = () => {}

        async function joinLive() {
            const { url, token } = await api<CallToken>(`/api/rooms/${room.id}/call-token`, { method: 'POST' })
            const { Room: LiveKit, RoomEvent, Track } = await import('livekit-client')
            if (cancelled) return

            const call = new LiveKit()
            const speakers: HTMLMediaElement[] = []
            cleanUp = () => {
                liveRef.current = null
                speakers.forEach((element) => element.remove())
                void call.disconnect()
            }

            const refresh = () => {
                if (cancelled) return
                setState({
                    status: 'live',
                    error: null,
                    people: [call.localParticipant, ...call.remoteParticipants.values()].map((person) => ({
                        id: person.identity,
                        name: person.name || nameRef.current(person.identity),
                        speaking: person.isSpeaking,
                        muted: !person.isMicrophoneEnabled,
                    })),
                })
            }

            call.on(RoomEvent.TrackSubscribed, (track) => {
                if (track.kind !== Track.Kind.Audio) return
                const element = track.attach()
                speakers.push(element)
                document.body.append(element)
            })
            call.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((element) => element.remove()))
            call.on(RoomEvent.ParticipantConnected, refresh)
            call.on(RoomEvent.ParticipantDisconnected, refresh)
            call.on(RoomEvent.ActiveSpeakersChanged, refresh)
            call.on(RoomEvent.TrackMuted, refresh)
            call.on(RoomEvent.TrackUnmuted, refresh)
            call.on(RoomEvent.TrackPublished, refresh)
            call.on(RoomEvent.LocalTrackPublished, refresh)
            call.on(RoomEvent.Disconnected, () => {
                if (!cancelled) setState({ status: 'failed', error: 'The call dropped.', people: [] })
            })

            await call.connect(url, token)
            if (cancelled) return
            await call.localParticipant.setMicrophoneEnabled(true)
            liveRef.current = call
            refresh()
        }

        joinLive().catch((err: unknown) => {
            cleanUp()
            if (!cancelled) setState({ status: 'failed', error: errorMessage(err), people: [] })
        })

        return () => {
            cancelled = true
            cleanUp()
        }
    }, [room.id])

    async function toggleMute() {
        await liveRef.current?.localParticipant.setMicrophoneEnabled(muted)
        setMuted(!muted)
    }

    const people = state.people.map((person) => (person.id === meId ? { ...person, muted } : person))
    return { ...state, people, muted, toggleMute }
}
