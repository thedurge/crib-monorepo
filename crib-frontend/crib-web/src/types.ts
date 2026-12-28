// These match the DTO records in Crib.Api/Models/Dtos.cs.
// The API sends camelCase JSON, and ids and dates arrive as strings.

export type Profile = {
    id: string
    displayName: string
    preferredLang: string
    // Null until they pick one.
    transcriptLang: string | null
    // Null until they style it.
    bubble: BubbleStyle | null
    // A private link that stops working after a day.
    photoUrl: string | null
}

export type RoomSummary = {
    id: string
    name: string
    memberCount: number
    createdAt: string
}

export type Member = {
    userId: string
    displayName: string
    preferredLang: string
    bubble: BubbleStyle | null
    photoUrl: string | null
}

export type RoomDetail = {
    id: string
    name: string
    createdAt: string
    photoUrl: string | null
    members: Member[]
}

export type Invite = {
    code: string
    expiresAt: string
}


// ---------------------------------------------------------------------------
// Shapes the UI needs that the API does not have yet.
// ---------------------------------------------------------------------------

export type BubbleFont = 'plain' | 'rounded' | 'handwritten' | 'poster'
export type BubblePattern = 'none' | 'kolam' | 'dots' | 'stripes' | 'checks'
export type LyricsTransition = 'glide' | 'spring' | 'focus' | 'cascade'
export type KaraokeMarker = 'sweep' | 'pill' | 'underline' | 'spotlight'
export type CdPlayerSkinId = 'silver-walkman' | 'translucent-y2k' | 'matte-obsidian' | 'warm-vinyl' | 'mint-pop'

export type BubbleStyle = {
    fill: string
    ink: string
    font: BubbleFont
    pattern: BubblePattern
    transition?: LyricsTransition
    karaoke?: KaraokeMarker
}

export type Word = {
    text: string
    start: number
    end: number
    /** True when hidden because it overlaps a detected laughter/reaction event (e.g. "ah"/"ha"). */
    suppressed?: boolean
}

export type ReactionKind = 'laughter' | 'giggle' | 'chuckle' | 'gasp' | 'applause'

export type ReactionEvent = {
    id: string
    kind: ReactionKind
    /** Start time in seconds relative to the segment or conversation timeline. */
    start: number
    /** End time in seconds relative to the segment or conversation timeline. */
    end: number
    /** Optional speaker who reacted (if known). */
    speakerId?: string
    /** Confidence score 0..1 from YAMNet or heuristic detector. */
    confidence: number
    /** Short display label, e.g. "laughter" or "haha". */
    label?: string
}

export type Turn = {
    id: string
    speakerId: string
    /** Start time in seconds on the conversation timeline. */
    start: number
    /** End time in seconds on the conversation timeline. */
    end: number
    text: string
    words: Word[]
    /** True for short interjections (e.g. "haan", "wait", "no way") rendered as pills. */
    isInterjection?: boolean
    /** Optional reaction event if this turn is a laughter/reaction pill. */
    reaction?: ReactionEvent
    languageCode?: string | null
    segmentId?: string
}

// How to draw a face. Only the sign-in page art uses this.
export type Look = {
    skin: string
    hair: string
    style: 'short' | 'bun' | 'long' | 'bald' | 'curly' | 'bob'
    top: string
    wall: string
    glasses?: boolean
    moustache?: boolean
    bindi?: boolean
}

export type Person = {
    id: string
    name: string
    bubble: BubbleStyle
    look?: Look
    photo?: string
}

export type Room = {
    id: string
    name: string
    createdAt: string
    memberIds: string[]
    photo?: string
}

export type AudioEventPayload = {
    kind: string
    startSec: number
    endSec: number
    confidence: number
}

export type Sticker = {
    id: string
    sourceRoomId: string
    phraseKey: string
    displayText: string
    type: 'phrase' | 'laugh'
    status: 'pending' | 'approved' | 'rejected'
    audioUrl: string | null
    startSec: number
    endSec: number
    durationSec: number
    accentColor: string | null
    speakerIds: string[]
    savedToRoomIds: string[]
    canRejectOrDelete: boolean
    createdAt: string
    approvedAt: string | null
}

export type ReactionSticker = {
    id: string
    stickerId: string
    roomId: string
    slotIndex: number
    isMine: boolean
    canSave: boolean
    displayText: string
    type: 'phrase' | 'laugh'
    speakerIds: string[]
    audioUrl: string | null
    startSec: number
    endSec: number
    durationSec: number
    accentColor: string | null
}

export type VoiceNote = {
    id: string
    roomId: string
    senderId: string
    createdAt: string
    durationSec: number
    // Loudness from 0 to 1, evenly spaced across the note.
    peaks: number[]
    // A private link to the saved audio. It stops working after an hour.
    audioLink?: string
    // Audio ready to play in this tab.
    audioUrl?: string
    // Optional trim bounds (seconds) when playing a clip slice from a longer call track.
    startSec?: number
    endSec?: number
    // Set when this segment belongs to a call clip rather than a standalone voice note.
    clipId?: string
    // Where the transcript has got to. Only saved notes have this.
    status?: 'pending' | 'done' | 'failed'
    replyToId?: string
    languageCode?: string | null
    // The same words in the language's own script.
    transcript?: string | null
    // The local language written in English letters ("Kanna, saaptiya?").
    asSpoken?: string | null
    translations?: Record<string, string>
    isHeard?: boolean
    words?: Word[] | null
    reactions?: ReactionEvent[]
    stickerReactions?: ReactionSticker[]
    turns?: Turn[]
}

export type Memory = {
    id: string
    roomId: string
    tagline: string
    reason: string
    vibe: string
    source: 'thread' | 'call'
    createdAt: string
    speakerIds?: string[]
    segments: VoiceNote[]
    /** Optional pre-built turns for multi-speaker or unified timeline playback. */
    turns?: Turn[]
    /** Optional detected reaction events across the memory timeline. */
    reactions?: ReactionEvent[]
    /** Attached voice sticker reactions on this memory's CD case. */
    stickerReactions?: ReactionSticker[]
    /** Rooms this memory has been saved/shared to. */
    savedToRoomIds?: string[]
}

// What POST /api/rooms/{id}/call-token answers.
export type CallToken = {
    url: string
    token: string
    sessionId: string
    startedAt: string
}
