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

export type BubbleStyle = {
    fill: string
    ink: string
    font: BubbleFont
    pattern: BubblePattern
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
    // The local language written in English letters ("Kanna, saaptiya?").
    asSpoken?: string | null
    translations?: Record<string, string>
    isHeard?: boolean
    words?: { text: string; start: number; end: number }[] | null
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
}

// What POST /api/rooms/{id}/call-token answers.
export type CallToken = {
    url: string
    token: string
    sessionId: string
    startedAt: string
}
