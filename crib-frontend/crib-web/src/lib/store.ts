// One small store for everything on screen.
// Profile, rooms and invites come from the .NET API. The rest is kept in the browser
// until the backend has endpoints for it; the functions below are where to plug those in.
import { useSyncExternalStore } from 'react'
import { api, errorMessage } from './api'
import { defaultBubble } from './bubbles'
import { AS_SPOKEN, inEnglishLetters, withoutScript } from './languages'
import { supabase } from './supabase'
import { downloadAudio, fetchNotes, translateNote, uploadNote } from './voiceNotes'
import type { NewNote } from './voiceNotes'
import type { BubbleStyle, Invite, Memory, Person, Profile, Room, RoomDetail, RoomSummary, VoiceNote } from '../types'

export type NowPlaying = {
    title?: string
    segments: VoiceNote[]
    // Where the click happened, so the player grows out of that spot.
    x: number
    y: number
}

type State = {
    // True once my profile and rooms have loaded.
    ready: boolean
    meId: string
    people: Record<string, Person>
    rooms: Room[]
    notes: VoiceNote[]
    memories: Memory[]
    unheard: string[]
    // Why saved voice notes could not be loaded, if they could not.
    notesError: string | null
    transcriptLang: string
    nowPlaying: NowPlaying | null
}

const EMPTY: State = {
    ready: false,
    meId: '',
    people: {},
    rooms: [],
    notes: [],
    memories: [],
    unheard: [],
    notesError: null,
    transcriptLang: AS_SPOKEN,
    nowPlaying: null,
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

// --- Choices saved in this browser ---------------------------------------------------

type Saved = { bubble?: BubbleStyle; photo?: string; transcriptLang?: string; roomPhotos?: Record<string, string> }

function savedKey() {
    return `crib.live.${state.meId}`
}

function readSaved(): Saved {
    try {
        return JSON.parse(localStorage.getItem(savedKey()) ?? '{}') as Saved
    } catch {
        return {}
    }
}

function save(patch: Saved) {
    try {
        localStorage.setItem(savedKey(), JSON.stringify({ ...readSaved(), ...patch }))
    } catch {
        // Storage is full or blocked. The choice still holds until the page is reloaded.
    }
}

function applySaved() {
    const saved = readSaved()
    const me = state.people[state.meId]
    set({
        transcriptLang: saved.transcriptLang ?? AS_SPOKEN,
        people: {
            ...state.people,
            [me.id]: { ...me, bubble: saved.bubble ?? me.bubble, photo: saved.photo },
        },
        rooms: state.rooms.map((room) => ({ ...room, photo: saved.roomPhotos?.[room.id] })),
    })
}

// --- Starting and stopping -------------------------------------------------------------

export async function startLive() {
    const me = await api<Profile>('/api/me')
    const summaries = await api<RoomSummary[]>('/api/rooms')
    const details = await Promise.all(summaries.map((room) => api<RoomDetail>(`/api/rooms/${room.id}`)))

    const people = { [me.id]: { id: me.id, name: me.displayName, bubble: defaultBubble(me.id) } }

    set({ ...EMPTY, ready: true, meId: me.id, people })
    details.forEach(putRoom)
    applySaved()
    await loadNotes()
}

export async function leave() {
    // Sign out first. Otherwise the app sees someone signed in with nothing loaded, and loads it all again.
    await supabase.auth.signOut()
    set(EMPTY)
}

// Signed out somewhere else, or the session expired.
export function clearLive() {
    if (state.ready) set(EMPTY)
}

function putRoom(detail: RoomDetail) {
    const people = { ...state.people }
    for (const member of detail.members) {
        people[member.userId] ??= { id: member.userId, name: member.displayName, bubble: defaultBubble(member.userId) }
    }
    const room: Room = {
        id: detail.id,
        name: detail.name,
        createdAt: detail.createdAt,
        memberIds: detail.members.map((member) => member.userId),
        photo: readSaved().roomPhotos?.[detail.id],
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

export function setRoomPhoto(roomId: string, photo: string | undefined) {
    const roomPhotos = { ...readSaved().roomPhotos }
    if (photo) roomPhotos[roomId] = photo
    else delete roomPhotos[roomId]
    save({ roomPhotos })
    set({ rooms: state.rooms.map((room) => (room.id === roomId ? { ...room, photo } : room)) })
}

// Two people in a room makes it a duo.
export function isDuo(room: Room): boolean {
    return room.memberIds.length === 2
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
    // The API only knows plain languages. "As spoken" and "in English letters" are remembered in this browser.
    if (transcriptLang !== AS_SPOKEN) {
        await api<Profile>('/api/me', {
            method: 'PUT',
            body: { displayName: state.people[state.meId].name, preferredLang: withoutScript(transcriptLang) },
        })
    }
    save({ transcriptLang })
    set({ transcriptLang })
}

export function setBubble(bubble: BubbleStyle) {
    save({ bubble })
    updateMe({ bubble })
}

export function setMyPhoto(photo: string | undefined) {
    save({ photo })
    updateMe({ photo })
}

// --- Voice notes and memories ----------------------------------------------------------------

// Get the latest saved notes.
export async function loadNotes() {
    if (!state.ready) return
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

        // Keep audio this tab already has, and anything sent while we were fetching.
        const current = new Map(state.notes.map((note) => [note.id, note]))
        const notes = fetched.map((note) => ({ ...note, audioUrl: current.get(note.id)?.audioUrl }))
        const fetchedIds = new Set(fetched.map((note) => note.id))
        const newest = fetched.at(-1)?.createdAt ?? ''
        const justSent = state.notes.filter((note) => !fetchedIds.has(note.id) && note.createdAt > newest)
        set({ people, notes: [...notes, ...justSent], notesError: null })
    } catch (err) {
        if (state.meId === meId) set({ notesError: errorMessage(err) })
    }
}

export async function sendNote({ audioUrl, ...note }: NewNote & { audioUrl: string }) {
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
        if (lang === AS_SPOKEN || !note.asSpoken || note.translations?.[lang]) return note.translations
        // Spoken in that language already, and we have it in English letters.
        if (note.languageCode && lang === inEnglishLetters(note.languageCode)) return note.translations
        try {
            return { ...note.translations, [lang]: await translateNote(note.id, lang) }
        } catch {
            // Still worth hearing. The player says there is no translation.
            return note.translations
        }
    }

    const [audioUrl, translated] = await Promise.all([audio(), translations()])
    return { ...note, audioUrl, translations: translated }
}

export async function play(nowPlaying: NowPlaying) {
    const segments = await Promise.all(nowPlaying.segments.map(prepare))
    const ready = new Map(segments.map((note) => [note.id, note]))
    set({
        notes: state.notes.map((note) => {
            const played = ready.get(note.id)
            return played ? { ...note, audioUrl: played.audioUrl, translations: played.translations } : note
        }),
        nowPlaying: { ...nowPlaying, segments },
    })
}

export function stopPlaying() {
    set({ nowPlaying: null })
}

export function markHeard(noteId: string) {
    if (state.unheard.includes(noteId)) set({ unheard: state.unheard.filter((id) => id !== noteId) })
}
