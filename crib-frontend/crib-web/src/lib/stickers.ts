import { api } from './api'
import type { ReactionSticker, Sticker } from '../types'

export async function fetchStickerFeed(): Promise<Sticker[]> {
    return api<Sticker[]>('/api/stickers/feed')
}

export async function fetchRoomStickers(roomId: string): Promise<Sticker[]> {
    return api<Sticker[]>(`/api/rooms/${roomId}/stickers`)
}

export async function saveStickerToRoom(stickerId: string, roomId: string): Promise<Sticker> {
    return api<Sticker>(`/api/stickers/${stickerId}/rooms/${roomId}`, { method: 'POST' })
}

export async function unsaveStickerFromRoom(stickerId: string, roomId: string): Promise<void> {
    await api<undefined>(`/api/stickers/${stickerId}/rooms/${roomId}`, { method: 'DELETE' })
}

export async function rejectSticker(stickerId: string): Promise<void> {
    await api<undefined>(`/api/stickers/${stickerId}/reject`, { method: 'POST' })
}

export async function deleteSticker(stickerId: string): Promise<void> {
    await api<undefined>(`/api/stickers/${stickerId}`, { method: 'DELETE' })
}

export async function detectRoomStickers(roomId: string): Promise<Sticker[]> {
    return api<Sticker[]>(`/api/rooms/${roomId}/stickers/detect`, { method: 'POST' })
}

export async function putNoteReaction(
    noteId: string,
    stickerId: string,
    roomId: string,
    side?: 'front' | 'back',
): Promise<ReactionSticker> {
    return api<ReactionSticker>(`/api/notes/${noteId}/reaction`, {
        method: 'PUT',
        body: { stickerId, roomId, side },
    })
}

export async function deleteNoteReaction(noteId: string): Promise<void> {
    await api<undefined>(`/api/notes/${noteId}/reaction`, { method: 'DELETE' })
}

export async function putClipReaction(
    clipId: string,
    stickerId: string,
    roomId: string,
    side?: 'front' | 'back',
): Promise<ReactionSticker> {
    return api<ReactionSticker>(`/api/clips/${clipId}/reaction`, {
        method: 'PUT',
        body: { stickerId, roomId, side },
    })
}

export async function deleteClipReaction(clipId: string): Promise<void> {
    await api<undefined>(`/api/clips/${clipId}/reaction`, { method: 'DELETE' })
}

// ---------------------------------------------------------------------------
// Direct lightweight sticker audio playback (never touches the CD player)
// ---------------------------------------------------------------------------

let activeAudio: HTMLAudioElement | null = null
let activeStopTimer: number | null = null
let activePlayingUrl: string | null = null
const listeners = new Set<() => void>()

function notifyStickerAudio() {
    for (const fn of listeners) fn()
}

export function subscribeStickerAudio(fn: () => void): () => void {
    listeners.add(fn)
    return () => {
        listeners.delete(fn)
    }
}

export function isStickerAudioActive(): boolean {
    return activeAudio !== null && activePlayingUrl !== null
}

export function stopStickerAudio(): void {
    if (activeStopTimer !== null) {
        window.clearTimeout(activeStopTimer)
        activeStopTimer = null
    }
    if (activeAudio) {
        activeAudio.pause()
        activeAudio.removeAttribute('src')
        activeAudio = null
    }
    if (activePlayingUrl !== null) {
        activePlayingUrl = null
        notifyStickerAudio()
    }
}

export function playStickerAudio(
    sticker: Pick<Sticker | ReactionSticker, 'audioUrl' | 'startSec' | 'endSec'>,
): void {
    stopStickerAudio()
    if (!sticker.audioUrl) return

    const audio = new Audio()
    audio.preload = 'auto'
    audio.src = sticker.audioUrl
    activeAudio = audio
    activePlayingUrl = sticker.audioUrl
    notifyStickerAudio()

    const start = Math.max(0, sticker.startSec || 0)
    const end = sticker.endSec > start ? sticker.endSec : 0

    let seeked = false
    const applyStartSeek = () => {
        if (seeked || activeAudio !== audio || start <= 0) return
        try {
            audio.currentTime = start
            seeked = true
        } catch {
            // Will retry on loadedmetadata
        }
    }

    applyStartSeek()
    audio.addEventListener('loadedmetadata', applyStartSeek, { once: true })

    if (end > 0) {
        audio.addEventListener('timeupdate', () => {
            if (seeked && audio.currentTime >= end && activeAudio === audio) {
                stopStickerAudio()
            }
        })
        const maxMs = Math.ceil((end - start) * 1000) + 350
        activeStopTimer = window.setTimeout(() => {
            if (activeAudio === audio) stopStickerAudio()
        }, maxMs)
    }

    audio.addEventListener('ended', () => {
        if (activeAudio === audio) stopStickerAudio()
    })

    // Must invoke play() synchronously inside the user gesture so browser autoplay never blocks it
    void audio.play().catch(() => {
        if (activeAudio === audio) stopStickerAudio()
    })
}
