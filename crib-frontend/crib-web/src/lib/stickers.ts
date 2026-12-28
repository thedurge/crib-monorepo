import { useSyncExternalStore } from 'react'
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

const NETWORK_STALL_TIMEOUT_MS = 10_000

let activeAudio: HTMLAudioElement | null = null
let activeStopTimer: number | null = null
let activeStallTimer: number | null = null
let activePlayingUrl: string | null = null
let activeStickerKey: string | null = null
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

export function getActiveStickerKey(): string | null {
    return activeStickerKey
}

export function useActiveStickerKey(): string | null {
    return useSyncExternalStore(subscribeStickerAudio, getActiveStickerKey, () => null)
}

export function stopStickerAudio(): void {
    if (activeStopTimer !== null) {
        window.clearTimeout(activeStopTimer)
        activeStopTimer = null
    }
    if (activeStallTimer !== null) {
        window.clearTimeout(activeStallTimer)
        activeStallTimer = null
    }
    if (activeAudio) {
        activeAudio.pause()
        activeAudio.removeAttribute('src')
        activeAudio = null
    }
    if (activePlayingUrl !== null || activeStickerKey !== null) {
        activePlayingUrl = null
        activeStickerKey = null
        notifyStickerAudio()
    }
}

export function playStickerAudio(
    sticker: Pick<Sticker | ReactionSticker, 'audioUrl' | 'startSec' | 'endSec'> & { id?: string },
    key?: string,
): void {
    stopStickerAudio()
    if (!sticker.audioUrl) return

    const resolvedKey = key ?? sticker.id ?? sticker.audioUrl
    const audio = new Audio()
    audio.preload = 'auto'
    audio.src = sticker.audioUrl
    activeAudio = audio
    activePlayingUrl = sticker.audioUrl

    const start = Math.max(0, sticker.startSec || 0)
    const end = sticker.endSec > start ? sticker.endSec : 0

    // If start === 0, no initial seek is required; mark seeked immediately so timeupdate
    // and slice stop logic still enforce `end` accurately.
    let seeked = start <= 0
    let playbackStarted = false

    const applyStartSeek = () => {
        if (seeked || activeAudio !== audio) return
        // Wait until HAVE_METADATA (readyState >= 1) before assigning currentTime so browsers
        // neither throw InvalidStateError nor silently clamp currentTime to 0.
        if (audio.readyState < 1) return
        try {
            if (Number.isFinite(audio.duration) && audio.duration > 0 && start >= audio.duration) {
                seeked = true
                return
            }
            audio.currentTime = start
            seeked = true
        } catch {
            // Will retry on loadedmetadata / canplay
        }
    }

    const onPlaybackActive = () => {
        if (playbackStarted || activeAudio !== audio || !seeked || audio.seeking || audio.paused) {
            return
        }
        playbackStarted = true
        if (activeStallTimer !== null) {
            window.clearTimeout(activeStallTimer)
            activeStallTimer = null
        }
        if (activeStickerKey !== resolvedKey) {
            activeStickerKey = resolvedKey
            notifyStickerAudio()
        }
        if (end > 0) {
            const remainingSec = Math.max(0, end - Math.max(start, audio.currentTime))
            const maxMs = Math.ceil(remainingSec * 1000) + 350
            activeStopTimer = window.setTimeout(() => {
                if (activeAudio === audio) stopStickerAudio()
            }, maxMs)
        }
    }

    // Safety net if a cold signed URL hangs indefinitely without ever starting playback
    activeStallTimer = window.setTimeout(() => {
        if (activeAudio === audio) stopStickerAudio()
    }, NETWORK_STALL_TIMEOUT_MS)

    applyStartSeek()
    if (!seeked) {
        audio.addEventListener('loadedmetadata', applyStartSeek, { once: true })
        audio.addEventListener('canplay', applyStartSeek, { once: true })
    }

    audio.addEventListener('playing', onPlaybackActive)
    audio.addEventListener('seeked', onPlaybackActive)

    audio.addEventListener('timeupdate', () => {
        if (activeAudio !== audio) return
        if (!playbackStarted) onPlaybackActive()
        if (end > 0 && seeked && !audio.seeking && audio.currentTime >= end) {
            stopStickerAudio()
        }
    })

    audio.addEventListener('ended', () => {
        if (activeAudio === audio) stopStickerAudio()
    })

    audio.addEventListener('error', () => {
        if (activeAudio === audio) stopStickerAudio()
    })

    // Must invoke play() synchronously inside the user gesture so browser autoplay never blocks it
    void audio.play().catch(() => {
        if (activeAudio === audio) stopStickerAudio()
    })
}
