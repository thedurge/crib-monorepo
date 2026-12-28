import { api } from './api'

export type RoomSearchResult = {
    id: string
    kind: 'voice-note' | 'memory'
    senderId: string
    title: string | null
    createdAt: string
    durationSec: number
    score: number
    snippet: string
    matchedPhrases: string[]
    languageCode: string | null
    vibe: string | null
}

export type RoomSearchResponse = {
    query: string
    results: RoomSearchResult[]
}

const CACHE_TTL_MS = 5 * 60_000 // Keep previous search results for 5 minutes

type CachedSearch = {
    query: string
    results: RoomSearchResult[]
    savedAt: number
}

const searchCache = new Map<string, CachedSearch>()

export function getCachedRoomSearch(roomId: string): CachedSearch | null {
    const entry = searchCache.get(roomId)
    if (!entry) return null
    if (Date.now() - entry.savedAt > CACHE_TTL_MS) {
        searchCache.delete(roomId)
        return null
    }
    return entry
}

export function setCachedRoomSearch(roomId: string, query: string, results: RoomSearchResult[]) {
    searchCache.set(roomId, { query, results, savedAt: Date.now() })
}

export function clearCachedRoomSearch(roomId: string) {
    searchCache.delete(roomId)
}

export async function searchRoomApi(roomId: string, query: string, limit = 15): Promise<RoomSearchResponse> {
    const params = new URLSearchParams({ q: query, limit: String(limit) })
    return api<RoomSearchResponse>(`/api/rooms/${roomId}/search?${params.toString()}`)
}
