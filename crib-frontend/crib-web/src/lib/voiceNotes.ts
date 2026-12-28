// Voice notes: our API decides who may send and hear what, and hands out short-lived links.
// The audio itself goes straight between the browser and Supabase, never through our API.
import { api } from './api'
import { detectLaughter } from './laughter'
import { supabase } from './supabase'
import type { AudioEventPayload, ReactionSticker, VoiceNote } from '../types'

const BUCKET = 'voice-notes'

// The newest notes across all my rooms, oldest first.
export async function fetchNotes(): Promise<VoiceNote[]> {
    return (await api<ApiNote[]>('/api/notes')).map(toNote)
}

export type PaginatedNotes = {
    items: VoiceNote[]
    hasMore: boolean
    nextBefore: string | null
}

// Paginated notes for a single room, oldest first within each page.
export async function fetchRoomNotes(
    roomId: string,
    options?: { before?: string; limit?: number },
): Promise<PaginatedNotes> {
    const params = new URLSearchParams()
    if (options?.before) params.set('before', options.before)
    if (options?.limit) params.set('limit', String(options.limit))
    const query = params.toString() ? `?${params.toString()}` : ''
    const res = await api<{ items: ApiNote[]; hasMore: boolean; nextBefore: string | null }>(
        `/api/rooms/${roomId}/notes${query}`,
    )
    return {
        items: res.items.map(toNote),
        hasMore: res.hasMore,
        nextBefore: res.nextBefore,
    }
}

// Matches VoiceNoteDto in the API.
type ApiNote = Omit<VoiceNote, 'audioUrl' | 'audioLink' | 'replyToId' | 'reactions' | 'stickerReactions'> & {
    audioUrl: string | null
    replyToId: string | null
    reactions?: ReactionSticker[]
}

function toNote({ audioUrl, replyToId, reactions, ...note }: ApiNote): VoiceNote {
    return {
        ...note,
        // Same format as our own timestamps, so they sort together as text.
        createdAt: new Date(note.createdAt).toISOString(),
        audioLink: audioUrl ?? undefined,
        replyToId: replyToId ?? undefined,
        stickerReactions: reactions ?? [],
    }
}

export type NewNote = {
    roomId: string
    blob: Blob
    durationSec: number
    peaks: number[]
    replyToId?: string
    audioEvents?: AudioEventPayload[]
}

async function detectAudioEventsSafe(blob: Blob): Promise<AudioEventPayload[]> {
    try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!AudioCtx) return []
        const ctx = new AudioCtx()
        try {
            const arrayBuf = await blob.arrayBuffer()
            const audioBuffer = await ctx.decodeAudioData(arrayBuf)
            const result = await detectLaughter(audioBuffer)
            return result.events.map((ev) => ({
                kind: ev.kind,
                startSec: ev.start,
                endSec: ev.end,
                confidence: ev.confidence,
            }))
        } finally {
            void ctx.close().catch(() => undefined)
        }
    } catch {
        return []
    }
}

export async function uploadNote(note: NewNote): Promise<VoiceNote> {
    // "audio/webm;codecs=opus" becomes "audio/webm", which is what the API and bucket check for.
    const contentType = note.blob.type.split(';')[0] || 'audio/webm'

    const ticket = await api<{ id: string; path: string; token: string }>(`/api/rooms/${note.roomId}/notes`, {
        method: 'POST',
        body: { contentType, durationSec: note.durationSec, peaks: note.peaks, replyToId: note.replyToId },
    })
    const { error } = await supabase.storage
        .from(BUCKET)
        .uploadToSignedUrl(ticket.path, ticket.token, new Blob([note.blob], { type: contentType }), { contentType })
    if (error) throw new Error(`Your voice note wasn't sent. ${error.message}`)

    const audioEvents = note.audioEvents ?? (await detectAudioEventsSafe(note.blob))
    const completeBody = audioEvents.length > 0 ? { audioEvents } : undefined

    return toNote(
        await api<ApiNote>(`/api/notes/${ticket.id}/complete`, {
            method: 'POST',
            body: completeBody,
        }),
    )
}

// Fetch the whole file rather than stream it: notes are small, and scrubbing works properly.
export async function downloadAudio(link: string | undefined): Promise<string> {
    const response = link ? await fetch(link).catch(() => null) : null
    if (!response?.ok) throw new Error("Couldn't load this voice note. Try again.")
    return URL.createObjectURL(await response.blob())
}

export async function translateNote(noteId: string, language: string): Promise<string> {
    return (await api<{ text: string }>(`/api/notes/${noteId}/translations/${language}`, { method: 'POST' })).text
}

// Everything in the room up to and including this note.
export async function markNotesRead(roomId: string, lastNoteId: string): Promise<void> {
    await api<undefined>(`/api/rooms/${roomId}/notes/read`, { method: 'POST', body: { lastNoteId }, keepalive: true })
}

export async function markNoteHeard(noteId: string): Promise<void> {
    await api<undefined>(`/api/notes/${noteId}/heard`, { method: 'POST' })
}
