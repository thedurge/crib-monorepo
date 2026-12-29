// One small store for everything on screen.
// It all comes from the .NET API, so it follows people to any device and their family sees it too.
import { useSyncExternalStore } from 'react'
import { DEFAULT_CD_SKIN, readCdSkin, writeCdSkin } from '../components/cd'
import { api, errorMessage } from './api'
import { defaultBubble } from './bubbles'
import { AS_SPOKEN, availableChoice, withoutScript, wordsIn } from './languages'
import { MOCK_MEMORIES, MOCK_PEOPLE, MOCK_ROOMS, MOCK_STICKERS, MOCK_VOICE_NOTES } from './mockData'
import { supabase } from './supabase'
import { deleteCallClip, fetchCallClips, saveClipToRoom, translateClipSegment, unsaveClipFromRoom } from './callClips'
import {
    deleteClipReaction,
    deleteNoteReaction,
    deleteSticker,
    fetchRoomStickers,
    fetchStickerFeed,
    putClipReaction,
    putNoteReaction,
    rejectSticker,
    saveStickerToRoom,
    unsaveStickerFromRoom,
} from './stickers'
import { downloadAudio, fetchNotes, fetchRoomNotes, markNoteHeard, markNotesRead, translateNote, uploadNote } from './voiceNotes'
import type { NewNote } from './voiceNotes'
import type { BubbleStyle, CdPlayerSkinId, Invite, Member, Memory, Person, Profile, ReactionEvent, ReactionSticker, Room, RoomDetail, RoomSummary, Sticker, Turn, VoiceNote } from '../types'

export type NowPlaying = {
    id?: string
    kind?: 'memory' | 'voice-note'
    roomId?: string
    personId?: string
    title?: string
    subtitle?: string
    segments: VoiceNote[]
    turns?: Turn[]
    reactions?: ReactionEvent[]
    transcriptOpen?: boolean
    // Where the click happened, so the player grows out of that spot.
    x: number
    y: number
}

export type RoomPagination = {
    hasMore: boolean
    nextBefore: string | null
    loading: boolean
}

type State = {
    // True once my profile and rooms have loaded.
    ready: boolean
    demo: boolean
    meId: string
    people: Record<string, Person>
    rooms: Room[]
    notes: VoiceNote[]
    roomPagination: Record<string, RoomPagination>
    memories: Memory[]
    stickerFeed: Sticker[]
    roomStickers: Record<string, Sticker[]>
    unheard: string[]
    // Why saved voice notes could not be loaded, if they could not.
    notesError: string | null
    // Why my latest bubble style could not be saved, if it could not.
    bubbleError: string | null
    transcriptLang: string
    cdSkin: CdPlayerSkinId
    nowPlaying: NowPlaying | null
    isPlaying: boolean
}

const EMPTY: State = {
    ready: false,
    demo: false,
    meId: '',
    people: {},
    rooms: [],
    notes: [],
    roomPagination: {},
    memories: [],
    stickerFeed: [],
    roomStickers: {},
    unheard: [],
    notesError: null,
    bubbleError: null,
    transcriptLang: AS_SPOKEN,
    cdSkin: DEFAULT_CD_SKIN,
    nowPlaying: null,
    isPlaying: false,
}

let state = EMPTY
const listeners = new Set<() => void>()

function set(patch: Partial<State>) {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener())
}

export function useStore(): State {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener)
            return () => listeners.delete(listener)
        },
        () => state,
    )
}

// --- Pictures ----------------------------------------------------------------------------

// The API makes a new link on every request, which would make the browser download the picture again.
// Links work for 24 hours, so keep using the first one for 12.
const links = new Map<string, { url: string; since: number }>()

function steadyLink(url: string | null): string | undefined {
    if (!url) return undefined
    const picture = url.split('?')[0]
    const known = links.get(picture)
    if (known && Date.now() - known.since < 12 * 60 * 60_000) return known.url
    links.set(picture, { url, since: Date.now() })
    return url
}

// --- Starting and stopping -------------------------------------------------------------

export async function startLive() {
    const me = await api<Profile>('/api/me')
    const summaries = await api<RoomSummary[]>('/api/rooms')
    const details = await Promise.all(summaries.map((room) => api<RoomDetail>(`/api/rooms/${room.id}`)))

    const people = { [me.id]: toPerson({ ...me, userId: me.id }) }

    set({
        ...EMPTY,
        ready: true,
        meId: me.id,
        people,
        transcriptLang: me.transcriptLang ? availableChoice(me.transcriptLang) : AS_SPOKEN,
        cdSkin: readCdSkin(me.id),
    })
    details.forEach(putRoom)
    void moveOldChoices(me, details)
    await loadNotes()
}

export function startDemo() {
    const meId = 'user-me'
    set({
        ...EMPTY,
        ready: true,
        demo: true,
        meId,
        people: MOCK_PEOPLE,
        rooms: MOCK_ROOMS,
        notes: MOCK_VOICE_NOTES,
        memories: MOCK_MEMORIES,
        stickerFeed: MOCK_STICKERS,
        roomStickers: {
            'room-duo': MOCK_STICKERS.filter((s) => s.savedToRoomIds.includes('room-duo')),
            'room-family': MOCK_STICKERS.filter((s) => s.savedToRoomIds.includes('room-family')),
            'room-trio': MOCK_STICKERS.filter((s) => s.savedToRoomIds.includes('room-trio')),
        },
        unheard: ['vn-mock-1'],
        cdSkin: readCdSkin(meId),
    })
}

export function setCdSkin(skin: CdPlayerSkinId) {
    set({ cdSkin: skin })
    if (state.meId) writeCdSkin(state.meId, skin)
}

export function setIsPlaying(isPlaying: boolean) {
    if (state.isPlaying !== isPlaying) set({ isPlaying })
}

export async function leave() {
    await saveBubble()
    // Sign out first. Otherwise the app sees someone signed in with nothing loaded, and loads it all again.
    await supabase.auth.signOut()
    set(EMPTY)
}

// Signed out somewhere else, or the session expired.
export function clearLive() {
    // Whoever signs in next must not get this person's half-saved style.
    clearTimeout(bubbleTimer)
    unsavedBubble = null
    if (state.ready) set(EMPTY)
}

// Pictures and bubble styles used to be kept only in this browser. Send them to the API once, then forget them.
// This can go once everyone has opened the app again.
async function moveOldChoices(me: Profile, details: RoomDetail[]) {
    type Old = { bubble?: BubbleStyle; photo?: string; transcriptLang?: string; roomPhotos?: Record<string, string> }
    const key = `crib.live.${me.id}`
    try {
        const text = localStorage.getItem(key)
        if (!text) return
        const old = JSON.parse(text) as Old
        const toBlob = async (dataUrl: string) => (await fetch(dataUrl)).blob()

        // Anything already saved to the API is newer, so leave that alone.
        if (old.transcriptLang && !me.transcriptLang) await setTranscriptLang(old.transcriptLang)
        if (old.bubble && !me.bubble) {
            setBubble(old.bubble)
            await saveBubble()
            if (state.bubbleError) return
        }
        if (old.photo && !me.photoUrl) await setMyPhoto(await toBlob(old.photo))
        for (const room of details) {
            const photo = old.roomPhotos?.[room.id]
            if (photo && !room.photoUrl) await setRoomPhoto(room.id, await toBlob(photo))
        }
        localStorage.removeItem(key)
    } catch {
        // Still in this browser, so the next visit tries again.
    }
}

function bubbleFxKey(userId: string) {
    return `crib.bubble.fx.${userId}`
}

function readLocalBubbleFx(userId: string): Pick<BubbleStyle, 'transition' | 'karaoke'> {
    try {
        const raw = localStorage.getItem(bubbleFxKey(userId))
        if (!raw) return {}
        const parsed = JSON.parse(raw) as Pick<BubbleStyle, 'transition' | 'karaoke'>
        return {
            ...(parsed.transition ? { transition: parsed.transition } : {}),
            ...(parsed.karaoke ? { karaoke: parsed.karaoke } : {}),
        }
    } catch {
        return {}
    }
}

function writeLocalBubbleFx(userId: string, bubble: BubbleStyle) {
    try {
        localStorage.setItem(
            bubbleFxKey(userId),
            JSON.stringify({ transition: bubble.transition, karaoke: bubble.karaoke }),
        )
    } catch {
        // Ignore storage quota / private mode errors.
    }
}

function toPerson(member: Member): Person {
    const base = member.bubble ?? defaultBubble(member.userId)
    const localFx = readLocalBubbleFx(member.userId)
    return {
        id: member.userId,
        name: member.displayName,
        bubble: {
            ...defaultBubble(member.userId),
            ...base,
            transition: base.transition ?? localFx.transition ?? 'glide',
            karaoke: base.karaoke ?? localFx.karaoke ?? 'sweep',
        },
        photo: steadyLink(member.photoUrl),
    }
}

function putRoom(detail: RoomDetail) {
    const people = { ...state.people }
    for (const member of detail.members) {
        // What I just changed here is newer than what the API may have answered.
        if (member.userId !== state.meId) people[member.userId] = toPerson(member)
    }
    const room: Room = {
        id: detail.id,
        name: detail.name,
        createdAt: detail.createdAt,
        memberIds: detail.members.map((member) => member.userId),
        photo: steadyLink(detail.photoUrl),
    }
    set({ people, rooms: [room, ...state.rooms.filter((other) => other.id !== room.id)] })
}

// --- Rooms -----------------------------------------------------------------------------

export async function createRoom(name: string): Promise<string> {
    const room = await api<RoomSummary>('/api/rooms', { method: 'POST', body: { name } })
    putRoom(await api<RoomDetail>(`/api/rooms/${room.id}`))
    return room.id
}

export async function joinRoom(code: string): Promise<string> {
    const room = await api<RoomSummary>(`/api/invites/${encodeURIComponent(code.trim())}/accept`, { method: 'POST' })
    putRoom(await api<RoomDetail>(`/api/rooms/${room.id}`))
    return room.id
}

export async function createInvite(roomId: string): Promise<Invite> {
    return api<Invite>(`/api/rooms/${roomId}/invites`, { method: 'POST' })
}

export async function leaveRoom(roomId: string): Promise<void> {
    if (!state.demo) {
        await api<undefined>(`/api/rooms/${roomId}/leave`, { method: 'POST' })
    }
    const { [roomId]: _removed, ...restPagination } = state.roomPagination
    const { [roomId]: _rs, ...restStickers } = state.roomStickers
    const notes = state.notes.filter((note) => note.roomId !== roomId)
    set({
        rooms: state.rooms.filter((room) => room.id !== roomId),
        notes,
        unheard: unreadIn(notes),
        memories: state.memories.filter((memory) => memory.roomId !== roomId),
        roomPagination: restPagination,
        roomStickers: restStickers,
        stickerFeed: state.stickerFeed.map((sticker) =>
            sticker.savedToRoomIds.includes(roomId)
                ? { ...sticker, savedToRoomIds: sticker.savedToRoomIds.filter((id) => id !== roomId) }
                : sticker,
        ),
    })
}

// See what others have changed: names, pictures, bubbles, and who is here.
export async function refreshRoom(roomId: string) {
    if (state.demo) return
    const meId = state.meId
    try {
        const detail = await api<RoomDetail>(`/api/rooms/${roomId}`)
        if (state.ready && state.meId === meId) putRoom(detail)
    } catch {
        // What is on screen still works. The next look may get through.
    }
}

async function sendPhoto(path: string, photo: Blob | undefined): Promise<string | undefined> {
    if (!photo) return api<undefined>(path, { method: 'DELETE' })
    return steadyLink((await api<{ photoUrl: string | null }>(path, { method: 'PUT', body: photo })).photoUrl)
}

// Changes it for everyone in the room.
export async function setRoomPhoto(roomId: string, file: Blob | undefined) {
    const photo = await sendPhoto(`/api/rooms/${roomId}/photo`, file)
    set({ rooms: state.rooms.map((room) => (room.id === roomId ? { ...room, photo } : room)) })
}

// --- Me ----------------------------------------------------------------------------------

function updateMe(patch: Partial<Person>) {
    set({ people: { ...state.people, [state.meId]: { ...state.people[state.meId], ...patch } } })
}

export async function rename(displayName: string) {
    const me = await api<Profile>('/api/me')
    await api<Profile>('/api/me', { method: 'PUT', body: { displayName, preferredLang: me.preferredLang } })
    updateMe({ name: displayName })
}

export async function setTranscriptLang(transcriptLang: string) {
    const me = await api<Profile>('/api/me')
    // preferredLang is always a plain language, so "as spoken" leaves it alone.
    const preferredLang = transcriptLang === AS_SPOKEN ? me.preferredLang : withoutScript(transcriptLang)
    await api<Profile>('/api/me', { method: 'PUT', body: { displayName: me.displayName, preferredLang, transcriptLang } })
    set({ transcriptLang })
}

let unsavedBubble: BubbleStyle | null = null
let bubbleTimer: ReturnType<typeof setTimeout> | undefined
let bubbleSaving: Promise<void> | null = null

// Shows at once. Dragging in the colour picker changes it many times a second, so save after a short pause.
export function setBubble(bubble: BubbleStyle) {
    updateMe({ bubble })
    if (state.meId) writeLocalBubbleFx(state.meId, bubble)
    unsavedBubble = bubble
    clearTimeout(bubbleTimer)
    bubbleTimer = setTimeout(() => void saveBubble(), 400)
}

// One request at a time, so an older style can never land after a newer one.
function saveBubble(): Promise<void> {
    clearTimeout(bubbleTimer)
    if (!unsavedBubble && !bubbleSaving) return Promise.resolve()
    bubbleSaving ??= (async () => {
        try {
            while (unsavedBubble) {
                const body = unsavedBubble
                unsavedBubble = null
                await api('/api/me/bubble', { method: 'PUT', body })
            }
            if (state.bubbleError) set({ bubbleError: null })
        } catch (err) {
            set({ bubbleError: `Your bubble wasn't saved, so others won't see it yet. ${errorMessage(err)}` })
        } finally {
            bubbleSaving = null
        }
    })()
    return bubbleSaving
}

export async function setMyPhoto(file: Blob | undefined) {
    updateMe({ photo: await sendPhoto('/api/me/photo', file) })
}

// --- Voice notes and memories ----------------------------------------------------------------

// A newer copy of a note from the API, with the audio and translations this tab already has.
function keepLocal(fetched: VoiceNote, mine: VoiceNote | undefined): VoiceNote {
    return {
        ...fetched,
        audioUrl: mine?.audioUrl,
        translations: { ...mine?.translations, ...fetched.translations },
        // This answer may have left the server before it heard that I read the note.
        isHeard: fetched.isHeard || mine?.isHeard,
        stickerReactions: fetched.stickerReactions ?? mine?.stickerReactions,
    }
}

function unreadIn(notes: VoiceNote[]): string[] {
    return notes.filter((note) => !note.isHeard && note.senderId !== state.meId).map((note) => note.id)
}

// Get the latest saved notes.
export async function loadNotes() {
    if (!state.ready || state.demo) return
    const meId = state.meId
    try {
        const fetched = await fetchNotes()

        // Someone may have joined since the rooms were loaded.
        const known = new Set(state.rooms.flatMap((room) => room.memberIds))
        const stale = new Set(fetched.filter((note) => !known.has(note.senderId)).map((note) => note.roomId))
        const details = await Promise.all([...stale].map((id) => api<RoomDetail>(`/api/rooms/${id}`)))
        if (!state.ready || state.meId !== meId) return
        details.forEach(putRoom)

        const people = { ...state.people }
        for (const { senderId } of fetched) {
            people[senderId] ??= { id: senderId, name: 'Someone who left', bubble: defaultBubble(senderId) }
        }

        // Keep audio and translations this tab already has, and anything sent while we were fetching.
        const current = new Map(state.notes.map((note) => [note.id, note]))
        const notes = fetched.map((note) => keepLocal(note, current.get(note.id)))
        const fetchedIds = new Set(fetched.map((note) => note.id))
        const newest = fetched.at(-1)?.createdAt ?? ''
        const justSent = state.notes.filter((note) => !fetchedIds.has(note.id) && note.createdAt > newest)
        const all = [...notes, ...justSent]
        set({ people, notes: all, unheard: unreadIn(all), notesError: null })
    } catch (err) {
        if (state.meId === meId) set({ notesError: errorMessage(err) })
    }
}

// Load a page of notes for a specific room.
// Without `before`, fetches the newest page. With `before`, prepends older notes.
export async function loadRoomNotes(roomId: string, options?: { before?: string; limit?: number }) {
    if (!state.ready || state.demo) return
    const meId = state.meId
    const prev = state.roomPagination[roomId] ?? { hasMore: false, nextBefore: null, loading: false }
    if (prev.loading) return

    set({
        roomPagination: {
            ...state.roomPagination,
            [roomId]: { ...prev, loading: true },
        },
    })

    try {
        const page = await fetchRoomNotes(roomId, { before: options?.before, limit: options?.limit ?? 30 })
        if (!state.ready || state.meId !== meId) return

        const people = { ...state.people }
        for (const { senderId } of page.items) {
            people[senderId] ??= { id: senderId, name: 'Someone who left', bubble: defaultBubble(senderId) }
        }

        // Merge with existing notes for this room, keeping audio and translations already downloaded.
        const currentById = new Map(state.notes.map((n) => [n.id, n]))
        const merged = new Map<string, VoiceNote>()
        for (const n of state.notes) {
            if (n.roomId !== roomId) merged.set(n.id, n)
        }
        for (const n of page.items) {
            merged.set(n.id, keepLocal(n, currentById.get(n.id)))
        }
        for (const n of state.notes) {
            if (n.roomId === roomId && !merged.has(n.id)) merged.set(n.id, n)
        }

        const allNotes = [...merged.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))

        // If this was a refresh of the newest page and we already had older notes loaded, keep the older pagination cursor.
        const isOlderPage = Boolean(options?.before)
        const nextHasMore = isOlderPage ? page.hasMore : (prev.nextBefore ? prev.hasMore : page.hasMore)
        const nextBefore = isOlderPage ? page.nextBefore : (prev.nextBefore ?? page.nextBefore)

        set({
            people,
            notes: allNotes,
            unheard: unreadIn(allNotes),
            notesError: null,
            roomPagination: {
                ...state.roomPagination,
                [roomId]: { hasMore: nextHasMore, nextBefore, loading: false },
            },
        })
    } catch (err) {
        if (state.meId === meId) {
            set({
                notesError: errorMessage(err),
                roomPagination: {
                    ...state.roomPagination,
                    [roomId]: { ...prev, loading: false },
                },
            })
        }
    }
}

export async function sendNote({ audioUrl, ...note }: NewNote & { audioUrl: string }) {
    if (state.demo) {
        const saved: VoiceNote = {
            id: `vn-demo-${Date.now()}`,
            roomId: note.roomId,
            senderId: state.meId,
            createdAt: new Date().toISOString(),
            durationSec: note.durationSec,
            peaks: note.peaks,
            replyToId: note.replyToId,
            audioUrl,
            status: 'done',
        }
        set({ notes: [...state.notes, saved] })
        return
    }
    const saved = await uploadNote(note)
    const others = state.notes.filter((other) => other.id !== saved.id)
    set({ notes: [...others, { ...saved, audioUrl }] })
}

// Fetch whatever a saved note still needs before it can play: its audio, and maybe a translation.
async function prepare(note: VoiceNote): Promise<VoiceNote> {
    if (!note.audioLink) return note
    const lang = state.transcriptLang

    async function audio() {
        if (note.audioUrl) return note.audioUrl
        try {
            return await downloadAudio(note.audioLink)
        } catch {
            // The link has probably expired. Get new ones and try once more.
            await loadNotes()
            return downloadAudio(state.notes.find((other) => other.id === note.id)?.audioLink)
        }
    }

    async function translations() {
        if (!note.asSpoken || wordsIn(note, lang)) return note.translations
        try {
            const text = note.clipId
                ? await translateClipSegment(note.clipId, note.id, lang)
                : await translateNote(note.id, lang)
            return { ...note.translations, [lang]: text }
        } catch {
            // Still worth hearing. The player says there is no translation.
            return note.translations
        }
    }

    const [audioUrl, translated] = await Promise.all([audio(), translations()])
    return { ...note, audioUrl, translations: translated }
}

export async function play(nowPlaying: NowPlaying) {
    // Tapping the CD that's already in the player ejects it
    if (nowPlaying.id && state.nowPlaying?.id === nowPlaying.id) {
        stopPlaying()
        return
    }
    const segments = await Promise.all(nowPlaying.segments.map(prepare))
    const ready = new Map(segments.map((note) => [note.id, note]))
    set({
        notes: state.notes.map((note) => {
            const played = ready.get(note.id)
            return played ? { ...note, audioUrl: played.audioUrl, translations: { ...note.translations, ...played.translations } } : note
        }),
        memories: state.memories.map((memory) => ({
            ...memory,
            segments: memory.segments.map((seg) => {
                const played = ready.get(seg.id)
                return played ? { ...seg, audioUrl: played.audioUrl, translations: played.translations } : seg
            }),
        })),
        nowPlaying: { ...nowPlaying, segments, transcriptOpen: nowPlaying.transcriptOpen ?? false },
        isPlaying: true,
    })
}

// For a transcript that arrived after its note started playing, when there was nothing to translate yet.
export async function translatePlaying(noteId: string) {
    const lang = state.transcriptLang
    const note = state.notes.find((other) => other.id === noteId)
    if (state.demo || !note?.asSpoken || wordsIn(note, lang)) return
    try {
        const text = await translateNote(noteId, lang)
        set({
            notes: state.notes.map((other) =>
                other.id === noteId ? { ...other, translations: { ...other.translations, [lang]: text } } : other,
            ),
        })
    } catch {
        // The words are then shown as they were spoken.
    }
}

export function openTranscript() {
    if (!state.nowPlaying) return
    set({ nowPlaying: { ...state.nowPlaying, transcriptOpen: true } })
}

export function closeTranscript() {
    if (!state.nowPlaying) return
    set({ nowPlaying: { ...state.nowPlaying, transcriptOpen: false } })
}

export function stopPlaying() {
    set({ nowPlaying: null, isPlaying: false })
}

export function markHeard(noteId: string) {
    if (!state.unheard.includes(noteId)) return
    set({
        unheard: state.unheard.filter((id) => id !== noteId),
        notes: state.notes.map((note) => (note.id === noteId ? { ...note, isHeard: true } : note)),
    })
    if (state.demo) return
    void markNoteHeard(noteId).catch(() => {
        // Best-effort; next loadNotes() will reconcile with the server.
    })
}

// I have the room open, so everything in it counts as read.
export function markRoomRead(roomId: string) {
    const inRoom = state.notes.filter((note) => note.roomId === roomId)
    const read = new Set(inRoom.map((note) => note.id))
    if (!state.unheard.some((id) => read.has(id))) return
    set({
        unheard: state.unheard.filter((id) => !read.has(id)),
        notes: state.notes.map((note) => (read.has(note.id) ? { ...note, isHeard: true } : note)),
    })
    if (state.demo) return
    void markNotesRead(roomId, inRoom.at(-1)!.id).catch(() => {
        // They will show as unread again after a reload, and opening the room tries again.
    })
}

export async function loadClips() {
    if (!state.ready || state.demo) return
    const meId = state.meId
    try {
        const clips = await fetchCallClips()
        if (!state.ready || state.meId !== meId) return
        const people = { ...state.people }
        for (const clip of clips) {
            for (const seg of clip.segments) {
                people[seg.senderId] ??= { id: seg.senderId, name: 'Someone', bubble: defaultBubble(seg.senderId) }
            }
        }
        set({ people, memories: clips })
    } catch {
        // Clips are optional; keep existing memories if fetch fails.
    }
}

export async function removeClip(clipId: string) {
    await deleteCallClip(clipId)
    set({ memories: state.memories.filter((memory) => memory.id !== clipId) })
}

export async function setMemorySavedInRoom(memoryId: string, roomId: string, saved: boolean) {
    const prevMemories = state.memories
    set({
        memories: state.memories.map((memory) => {
            if (memory.id !== memoryId) return memory
            const current = memory.savedToRoomIds ?? []
            const next = saved
                ? current.includes(roomId)
                    ? current
                    : [...current, roomId]
                : current.filter((id) => id !== roomId)
            return { ...memory, savedToRoomIds: next }
        }),
    })
    if (state.demo) return
    try {
        if (saved) await saveClipToRoom(memoryId, roomId)
        else await unsaveClipFromRoom(memoryId, roomId)
    } catch {
        set({ memories: prevMemories })
    }
}

// --- Voice Stickers ----------------------------------------------------------------------

export async function loadStickerFeed() {
    if (!state.ready || state.demo) return
    const meId = state.meId
    try {
        const feed = await fetchStickerFeed()
        if (!state.ready || state.meId !== meId) return
        set({ stickerFeed: feed })
    } catch {
        // Stickers are optional; keep existing feed if fetch fails.
    }
}

export async function loadRoomStickers(roomId: string) {
    if (!state.ready || state.demo) return
    const meId = state.meId
    try {
        const stickers = await fetchRoomStickers(roomId)
        if (!state.ready || state.meId !== meId) return
        set({
            roomStickers: {
                ...state.roomStickers,
                [roomId]: stickers,
            },
        })
    } catch {
        // Keep existing room stickers if fetch fails.
    }
}

function purgeStickerFromState(stickerId: string) {
    const nextRoomStickers: Record<string, Sticker[]> = {}
    for (const [rId, list] of Object.entries(state.roomStickers)) {
        nextRoomStickers[rId] = list.filter((s) => s.id !== stickerId)
    }
    set({
        stickerFeed: state.stickerFeed.filter((s) => s.id !== stickerId),
        roomStickers: nextRoomStickers,
        notes: state.notes.map((n) => ({
            ...n,
            stickerReactions: n.stickerReactions?.filter((r) => r.stickerId !== stickerId),
        })),
        memories: state.memories.map((m) => ({
            ...m,
            stickerReactions: m.stickerReactions?.filter((r) => r.stickerId !== stickerId),
        })),
    })
}

export async function saveStickerToRoomAction(stickerId: string, roomId: string) {
    let updated: Sticker
    if (state.demo) {
        const existing =
            state.stickerFeed.find((s) => s.id === stickerId) ??
            Object.values(state.roomStickers)
                .flat()
                .find((s) => s.id === stickerId)
        if (!existing) return
        const nextRoomIds = existing.savedToRoomIds.includes(roomId)
            ? existing.savedToRoomIds
            : [...existing.savedToRoomIds, roomId]
        updated = {
            ...existing,
            status: existing.status === 'pending' ? 'approved' : existing.status,
            approvedAt:
                existing.status === 'pending'
                    ? (existing.approvedAt ?? new Date().toISOString())
                    : existing.approvedAt,
            savedToRoomIds: nextRoomIds,
        }
    } else {
        updated = await saveStickerToRoom(stickerId, roomId)
    }

    const nextFeed = state.stickerFeed.map((s) => (s.id === stickerId ? updated : s))
    const nextRoomStickers: Record<string, Sticker[]> = {}
    for (const [rId, list] of Object.entries(state.roomStickers)) {
        nextRoomStickers[rId] = list.map((s) => (s.id === updated.id ? updated : s))
    }
    const currentRoom = nextRoomStickers[roomId] ?? []
    nextRoomStickers[roomId] = currentRoom.some((s) => s.id === updated.id)
        ? currentRoom.map((s) => (s.id === updated.id ? updated : s))
        : [updated, ...currentRoom]

    set({
        stickerFeed: nextFeed,
        roomStickers: nextRoomStickers,
    })
}

export async function unsaveStickerFromRoomAction(stickerId: string, roomId: string) {
    if (!state.demo) {
        await unsaveStickerFromRoom(stickerId, roomId)
    }
    const nextFeed = state.stickerFeed.map((s) =>
        s.id === stickerId
            ? { ...s, savedToRoomIds: s.savedToRoomIds.filter((id) => id !== roomId) }
            : s,
    )
    const nextRoomStickers: Record<string, Sticker[]> = {}
    for (const [rId, list] of Object.entries(state.roomStickers)) {
        if (rId === roomId) {
            nextRoomStickers[rId] = list.filter((s) => s.id !== stickerId)
        } else {
            nextRoomStickers[rId] = list.map((s) =>
                s.id === stickerId
                    ? { ...s, savedToRoomIds: s.savedToRoomIds.filter((id) => id !== roomId) }
                    : s,
            )
        }
    }
    set({
        stickerFeed: nextFeed,
        roomStickers: nextRoomStickers,
    })
}

export async function rejectStickerAction(stickerId: string) {
    if (!state.demo) {
        await rejectSticker(stickerId)
    }
    purgeStickerFromState(stickerId)
}

export async function deleteStickerAction(stickerId: string) {
    if (!state.demo) {
        await deleteSticker(stickerId)
    }
    purgeStickerFromState(stickerId)
}

function upsertReaction(list: ReactionSticker[] | undefined, reaction: ReactionSticker): ReactionSticker[] {
    const existing = list ?? []
    const filtered = existing.filter((r) => !r.isMine && r.id !== reaction.id)
    return [...filtered, reaction].sort((a, b) => a.slotIndex - b.slotIndex)
}

function makeDemoReaction(
    existing: ReactionSticker[] | undefined,
    stickerId: string,
    roomId: string,
    side?: 'front' | 'back',
): ReactionSticker | null {
    const sticker =
        (state.roomStickers[roomId] ?? []).find((s) => s.id === stickerId) ??
        state.stickerFeed.find((s) => s.id === stickerId)
    if (!sticker) return null
    const list = existing ?? []
    const used = new Set(list.filter((r) => !r.isMine).map((r) => r.slotIndex))
    const start = side === 'back' ? 6 : 0
    let slotIndex = start
    for (let i = start; i < start + 6; i++) {
        if (!used.has(i)) {
            slotIndex = i
            break
        }
    }
    return {
        id: `demo-rx-${Date.now()}`,
        stickerId: sticker.id,
        roomId,
        slotIndex,
        isMine: true,
        canSave: true,
        displayText: sticker.displayText,
        type: sticker.type,
        speakerIds: sticker.speakerIds,
        audioUrl: sticker.audioUrl,
        startSec: sticker.startSec,
        endSec: sticker.endSec,
        durationSec: sticker.durationSec,
        accentColor: sticker.accentColor,
    }
}

export async function attachNoteSticker(noteId: string, stickerId: string, roomId: string, side?: 'front' | 'back') {
    if (state.demo) {
        const note = state.notes.find((n) => n.id === noteId)
        const demoRx = makeDemoReaction(note?.stickerReactions, stickerId, roomId, side)
        if (!demoRx) return
        set({
            notes: state.notes.map((n) =>
                n.id === noteId ? { ...n, stickerReactions: upsertReaction(n.stickerReactions, demoRx) } : n,
            ),
        })
        return
    }
    const reaction = await putNoteReaction(noteId, stickerId, roomId, side)
    set({
        notes: state.notes.map((n) =>
            n.id === noteId ? { ...n, stickerReactions: upsertReaction(n.stickerReactions, reaction) } : n,
        ),
    })
}

export async function removeNoteSticker(noteId: string) {
    if (!state.demo) await deleteNoteReaction(noteId)
    set({
        notes: state.notes.map((n) =>
            n.id === noteId
                ? { ...n, stickerReactions: (n.stickerReactions ?? []).filter((r) => !r.isMine) }
                : n,
        ),
    })
}

export async function attachMemorySticker(clipId: string, stickerId: string, roomId: string, side?: 'front' | 'back') {
    if (state.demo) {
        const mem = state.memories.find((m) => m.id === clipId)
        const demoRx = makeDemoReaction(mem?.stickerReactions, stickerId, roomId, side)
        if (!demoRx) return
        set({
            memories: state.memories.map((m) =>
                m.id === clipId ? { ...m, stickerReactions: upsertReaction(m.stickerReactions, demoRx) } : m,
            ),
        })
        return
    }
    const reaction = await putClipReaction(clipId, stickerId, roomId, side)
    set({
        memories: state.memories.map((m) =>
            m.id === clipId ? { ...m, stickerReactions: upsertReaction(m.stickerReactions, reaction) } : m,
        ),
    })
}

export async function removeMemorySticker(clipId: string) {
    if (!state.demo) await deleteClipReaction(clipId)
    set({
        memories: state.memories.map((m) =>
            m.id === clipId
                ? { ...m, stickerReactions: (m.stickerReactions ?? []).filter((r) => !r.isMine) }
                : m,
        ),
    })
}
