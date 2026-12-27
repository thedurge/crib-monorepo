import type { Memory } from '../../types'

const STORAGE_KEY = 'crib.savedMemories.v1'

export type DailyMemoriesFeed = {
    items: Memory[]
    dateKey: string
    totalPool: number
    refreshedLabel: string
}

/** Local calendar date key in YYYY-MM-DD format. */
export function getTodayDateKey(now: Date = new Date()): string {
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

/** 32-bit FNV-1a string hash. */
function hashString(input: string): number {
    let hash = 0x811c9dc5
    for (let i = 0; i < input.length; i++) {
        hash ^= input.charCodeAt(i)
        hash = Math.imul(hash, 0x01000193)
    }
    return hash >>> 0
}

/** Deterministic PRNG (mulberry32) yielding floats in [0, 1). */
function mulberry32(seed: number): () => number {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

/**
 * Deterministic per-user + per-day stochastic selection and ranking of memories.
 * Different users receive different orderings/subsets when pool > limit,
 * and the selection refreshes each calendar day.
 */
export function getDailyMemoriesFeed(
    memories: Memory[],
    userId: string,
    dateKey: string = getTodayDateKey(),
    limit = 6,
): DailyMemoriesFeed {
    const totalPool = memories.length
    if (totalPool === 0 || limit <= 0) {
        return {
            items: [],
            dateKey,
            totalPool,
            refreshedLabel: 'Refreshes tomorrow',
        }
    }

    // Canonicalize order by id so API ordering differences don't alter the daily spin.
    const pool = [...memories].sort((a, b) => a.id.localeCompare(b.id))
    const seed = hashString(`${userId}:${dateKey}`)
    const rand = mulberry32(seed)

    // Fisher-Yates shuffle driven by seeded PRNG.
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1))
        const tmp = pool[i]
        pool[i] = pool[j]
        pool[j] = tmp
    }

    return {
        items: pool.slice(0, Math.min(limit, totalPool)),
        dateKey,
        totalPool,
        refreshedLabel: 'Refreshes tomorrow',
    }
}

// ---------------------------------------------------------------------------
// LocalStorage persistence for memories saved/shared to rooms
// ---------------------------------------------------------------------------

type SavedMap = Record<string, string[]>

function readSavedMap(): SavedMap {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (!raw) return {}
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as SavedMap
        }
    } catch {
        // Ignore storage errors (private mode, quota, SSR).
    }
    return {}
}

function writeSavedMap(map: SavedMap): void {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
    } catch {
        // Ignore storage errors.
    }
}

export function getSavedMemoryIds(roomId: string): string[] {
    const map = readSavedMap()
    const ids = map[roomId]
    return Array.isArray(ids) ? [...ids] : []
}

export function saveMemoryToRoom(memoryId: string, roomId: string): void {
    const map = readSavedMap()
    const current = Array.isArray(map[roomId]) ? map[roomId] : []
    if (!current.includes(memoryId)) {
        map[roomId] = [...current, memoryId]
        writeSavedMap(map)
    }
}

export function unsaveMemoryFromRoom(memoryId: string, roomId: string): void {
    const map = readSavedMap()
    const current = Array.isArray(map[roomId]) ? map[roomId] : []
    if (current.includes(memoryId)) {
        map[roomId] = current.filter((id) => id !== memoryId)
        if (map[roomId].length === 0) {
            delete map[roomId]
        }
        writeSavedMap(map)
    }
}

export function getRoomsForSavedMemory(memoryId: string): string[] {
    const map = readSavedMap()
    const rooms: string[] = []
    for (const [roomId, ids] of Object.entries(map)) {
        if (Array.isArray(ids) && ids.includes(memoryId)) {
            rooms.push(roomId)
        }
    }
    return rooms
}

/** Merge API-provided `savedToRoomIds` with localStorage saved rooms. */
export function getMergedSavedRoomIds(memory: Memory): string[] {
    const set = new Set<string>(memory.savedToRoomIds ?? [])
    for (const roomId of getRoomsForSavedMemory(memory.id)) {
        set.add(roomId)
    }
    return Array.from(set)
}
