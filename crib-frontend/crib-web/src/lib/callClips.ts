import { api } from './api'
import { supabase } from './supabase'
import type { Memory, ReactionSticker } from '../types'

const BUCKET = 'voice-notes'

export type CallMarkerInput = {
    kind: 'clip_that' | 'volume_spike'
    offsetSec: number
    intensity?: number
}

export type TrackUpload = {
    blob: Blob
    startedAt: string
    durationSec: number
    peaks: number[]
    markers: CallMarkerInput[]
    endSession?: boolean
}

export async function uploadCallTrack(sessionId: string, track: TrackUpload): Promise<{ status: string }> {
    const contentType = track.blob.type.split(';')[0] || 'audio/webm'
    const ticket = await api<{ id: string; path: string; token: string }>(`/api/calls/${sessionId}/tracks`, {
        method: 'POST',
        body: { contentType, startedAt: track.startedAt },
    })

    const { error } = await supabase.storage
        .from(BUCKET)
        .uploadToSignedUrl(ticket.path, ticket.token, new Blob([track.blob], { type: contentType }), { contentType })
    if (error) throw new Error(`Could not upload call recording. ${error.message}`)

    return api<{ status: string }>(`/api/calls/${sessionId}/tracks/${ticket.id}/complete`, {
        method: 'POST',
        body: {
            durationSec: track.durationSec,
            peaks: track.peaks,
            markers: track.markers,
            endSession: track.endSession ?? false,
        },
    })
}

type ApiClipSegment = {
    id: string
    senderId: string
    audioUrl: string | null
    startSec: number
    endSec: number
    durationSec: number
    peaks: number[]
    languageCode: string | null
    asSpoken: string | null
    translations?: Record<string, string> | null
}

type ApiClip = {
    id: string
    sessionId: string
    roomId: string
    title: string
    reason: string
    vibe: string
    highlightType: string
    score: number
    startSec: number
    endSec: number
    speakerIds: string[]
    createdAt: string
    segments: ApiClipSegment[]
    savedToRoomIds?: string[]
    reactions?: ReactionSticker[]
}

export async function fetchCallClips(): Promise<Memory[]> {
    const clips = await api<ApiClip[]>('/api/clips')
    return clips.map((clip) => ({
        id: clip.id,
        roomId: clip.roomId,
        tagline: clip.title,
        reason: clip.reason,
        vibe: clip.vibe,
        source: 'call',
        createdAt: new Date(clip.createdAt).toISOString(),
        speakerIds: clip.speakerIds,
        savedToRoomIds: clip.savedToRoomIds ?? [],
        stickerReactions: clip.reactions ?? [],
        segments: clip.segments.map((seg) => ({
            id: seg.id,
            roomId: clip.roomId,
            senderId: seg.senderId,
            createdAt: new Date(clip.createdAt).toISOString(),
            durationSec: seg.durationSec,
            peaks: seg.peaks,
            audioLink: seg.audioUrl ?? undefined,
            startSec: seg.startSec,
            endSec: seg.endSec,
            clipId: clip.id,
            status: 'done',
            languageCode: seg.languageCode,
            asSpoken: seg.asSpoken,
            translations: seg.translations ?? undefined,
        })),
    }))
}

export async function translateClipSegment(clipId: string, segmentId: string, language: string): Promise<string> {
    return (await api<{ text: string }>(`/api/clips/${clipId}/segments/${segmentId}/translations/${language}`, { method: 'POST' })).text
}

export async function deleteCallClip(clipId: string): Promise<void> {
    await api(`/api/clips/${clipId}`, { method: 'DELETE' })
}

export async function saveClipToRoom(clipId: string, roomId: string): Promise<void> {
    await api<undefined>(`/api/clips/${clipId}/rooms/${roomId}`, { method: 'POST' })
}

export async function unsaveClipFromRoom(clipId: string, roomId: string): Promise<void> {
    await api<undefined>(`/api/clips/${clipId}/rooms/${roomId}`, { method: 'DELETE' })
}
