import type { Memory, Person, ReactionEvent, ReactionSticker, Room, Sticker, Turn, VoiceNote, Word } from '../types'

function makeWords(text: string, start: number, end: number): Word[] {
    const tokens = text.split(/\s+/).filter(Boolean)
    if (tokens.length === 0) return []
    const step = (end - start) / tokens.length
    return tokens.map((token, i) => ({
        text: token,
        start: Number((start + i * step).toFixed(2)),
        end: Number((start + (i + 1) * step).toFixed(2)),
    }))
}

export const MOCK_PEOPLE: Record<string, Person> = {
    'user-me': {
        id: 'user-me',
        name: 'Kevin',
        bubble: { fill: '#2f5d8a', ink: '#ffffff', font: 'rounded', pattern: 'none', transition: 'glide', karaoke: 'sweep' },
    },
    'user-ananya': {
        id: 'user-ananya',
        name: 'Ananya',
        bubble: { fill: '#b0275a', ink: '#ffffff', font: 'handwritten', pattern: 'dots', transition: 'spring', karaoke: 'pill' },
    },
    'user-rohan': {
        id: 'user-rohan',
        name: 'Rohan',
        bubble: { fill: '#f4bf3f', ink: '#33240a', font: 'plain', pattern: 'kolam', transition: 'focus', karaoke: 'underline' },
    },
    'user-meera': {
        id: 'user-meera',
        name: 'Meera',
        bubble: { fill: '#1f6b52', ink: '#ffffff', font: 'poster', pattern: 'stripes', transition: 'cascade', karaoke: 'spotlight' },
    },
    'user-dev': {
        id: 'user-dev',
        name: 'Dev',
        bubble: { fill: '#dd7444', ink: '#2a0f04', font: 'rounded', pattern: 'checks', transition: 'glide', karaoke: 'sweep' },
    },
}

export const MOCK_ROOMS: Room[] = [
    {
        id: 'room-family',
        name: 'Sunday Chai Club',
        createdAt: '2026-11-10T10:00:00.000Z',
        memberIds: ['user-me', 'user-ananya', 'user-rohan', 'user-meera', 'user-dev'],
    },
    {
        id: 'room-trio',
        name: 'Late Night Trio',
        createdAt: '2026-12-01T18:30:00.000Z',
        memberIds: ['user-me', 'user-ananya', 'user-rohan'],
    },
    {
        id: 'room-duo',
        name: 'Ananya',
        createdAt: '2026-12-12T09:15:00.000Z',
        memberIds: ['user-me', 'user-ananya'],
    },
]

const todayIso = new Date().toISOString()
const yesterdayIso = new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString()
const lastWeekIso = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString()

export const MOCK_VOICE_NOTE: VoiceNote = {
    id: 'vn-mock-1',
    roomId: 'room-duo',
    senderId: 'user-ananya',
    createdAt: todayIso,
    durationSec: 12.4,
    audioUrl: '/demo-audio/vn-1.mp3',
    peaks: [0.2, 0.45, 0.7, 0.85, 0.6, 0.3, 0.15, 0.1, 0.55, 0.9, 0.75, 0.65, 0.4, 0.8, 0.5, 0.25],
    status: 'done',
    languageCode: 'en-IN',
    asSpoken:
        'Okay wait, you will not believe what happened at the bakery today. The uncle literally saved the last warm puff just for us and refused to sell it to anyone else!',
    words: [
        ...makeWords('Okay wait, you will not believe what happened at the bakery today.', 0.0, 5.0),
        // 0.9s pause here (>0.7s) to test bubble splitting
        ...makeWords('The uncle literally saved the last warm puff just for us and refused to sell it to anyone else!', 5.9, 12.2),
    ],
    reactions: [
        {
            id: 'rx-vn-1',
            kind: 'laughter',
            start: 5.1,
            end: 5.8,
            speakerId: 'user-ananya',
            confidence: 0.86,
            label: 'laughter',
        },
    ],
    stickerReactions: [
        {
            id: 'nr-mock-vn-1',
            stickerId: 'stk-mock-2',
            roomId: 'room-duo',
            slotIndex: 0,
            isMine: false,
            canSave: true,
            displayText: 'ahaha',
            type: 'laugh',
            speakerIds: ['user-rohan'],
            audioUrl: '/demo-audio/vn-2.mp3',
            startSec: 0.2,
            endSec: 1.4,
            durationSec: 1.2,
            accentColor: '#f4bf3f',
        },
    ],
}

export const MOCK_VOICE_NOTES: VoiceNote[] = [
    MOCK_VOICE_NOTE,
    {
        id: 'vn-mock-2',
        roomId: 'room-duo',
        senderId: 'user-me',
        createdAt: yesterdayIso,
        durationSec: 6.2,
        audioUrl: '/demo-audio/vn-2.mp3',
        peaks: [0.3, 0.6, 0.8, 0.5, 0.7, 0.4, 0.2, 0.65, 0.5, 0.3],
        status: 'done',
        languageCode: 'en-IN',
        asSpoken: 'Haan, I am literally leaving right now. Save half of it for me!',
        words: makeWords('Haan, I am literally leaving right now. Save half of it for me!', 0.0, 6.0),
    },
]

const threeSpeakerReactions: ReactionEvent[] = [
    {
        id: 'rx-3s-1',
        kind: 'laughter',
        start: 6.1,
        end: 7.0,
        speakerId: 'user-rohan',
        confidence: 0.91,
        label: 'laughter',
    },
    {
        id: 'rx-3s-2',
        kind: 'chuckle',
        start: 14.8,
        end: 15.5,
        speakerId: 'user-me',
        confidence: 0.78,
        label: 'chuckle',
    },
]

const threeSpeakerTurns: Turn[] = [
    {
        id: 'turn-1',
        speakerId: 'user-ananya',
        start: 0.0,
        end: 4.8,
        text: 'So Rohan tried to parallel park the scooter in front of the whole cafe and knocked over two potted plants.',
        words: makeWords(
            'So Rohan tried to parallel park the scooter in front of the whole cafe and knocked over two potted plants.',
            0.0,
            4.8,
        ),
        segmentId: 'seg-3s-1',
    },
    {
        id: 'turn-2',
        speakerId: 'user-me',
        start: 5.0,
        end: 5.9,
        text: 'No way!',
        words: makeWords('No way!', 5.0, 5.9),
        isInterjection: true,
        segmentId: 'seg-3s-2',
    },
    {
        id: 'turn-3',
        speakerId: 'user-rohan',
        start: 7.1,
        end: 13.6,
        text: 'Haan okay listen, the pavement was slanted! And the waiter clapped when I finally straightened it out.',
        words: makeWords(
            'Haan okay listen, the pavement was slanted! And the waiter clapped when I finally straightened it out.',
            7.1,
            13.6,
        ),
        segmentId: 'seg-3s-3',
    },
    {
        id: 'turn-4',
        speakerId: 'user-ananya',
        start: 13.8,
        end: 14.6,
        text: 'He really did.',
        words: makeWords('He really did.', 13.8, 14.6),
        isInterjection: true,
        segmentId: 'seg-3s-4',
    },
    {
        id: 'turn-5',
        speakerId: 'user-me',
        start: 15.6,
        end: 20.4,
        text: 'Next time we are taking an auto, I am not surviving another grand entrance like that.',
        words: makeWords(
            'Next time we are taking an auto, I am not surviving another grand entrance like that.',
            15.6,
            20.4,
        ),
        segmentId: 'seg-3s-5',
    },
]

export const MOCK_THREE_SPEAKER_MEMORY: Memory = {
    id: 'mem-mock-3speaker',
    roomId: 'room-trio',
    tagline: 'Scooter parking vs two potted plants',
    reason: 'From your Sunday call',
    vibe: 'chaotic',
    source: 'call',
    createdAt: yesterdayIso,
    speakerIds: ['user-ananya', 'user-me', 'user-rohan'],
    turns: threeSpeakerTurns,
    reactions: threeSpeakerReactions,
    savedToRoomIds: ['room-trio'],
    segments: [
        {
            id: 'seg-3s-1',
            roomId: 'room-trio',
            senderId: 'user-ananya',
            createdAt: yesterdayIso,
            durationSec: 5.0,
            audioUrl: '/demo-audio/seg-3s-1.mp3',
            peaks: [0.3, 0.7, 0.85, 0.6, 0.9, 0.5, 0.4, 0.75],
            status: 'done',
            asSpoken: threeSpeakerTurns[0].text,
            words: makeWords(threeSpeakerTurns[0].text, 0, 4.8),
        },
        {
            id: 'seg-3s-2',
            roomId: 'room-trio',
            senderId: 'user-me',
            createdAt: yesterdayIso,
            durationSec: 2.1,
            audioUrl: '/demo-audio/seg-3s-2.mp3',
            peaks: [0.6, 0.9, 0.4, 0.2],
            status: 'done',
            asSpoken: 'No way!',
            words: makeWords('No way!', 0, 0.9),
            reactions: [
                {
                    id: 'rx-3s-1',
                    kind: 'laughter',
                    start: 1.1,
                    end: 2.0,
                    speakerId: 'user-rohan',
                    confidence: 0.91,
                    label: 'laughter',
                },
            ],
        },
        {
            id: 'seg-3s-3',
            roomId: 'room-trio',
            senderId: 'user-rohan',
            createdAt: yesterdayIso,
            durationSec: 6.7,
            audioUrl: '/demo-audio/seg-3s-3.mp3',
            peaks: [0.5, 0.8, 0.75, 0.9, 0.6, 0.85, 0.4, 0.55],
            status: 'done',
            asSpoken: threeSpeakerTurns[2].text,
            words: makeWords(threeSpeakerTurns[2].text, 0, 6.5),
        },
        {
            id: 'seg-3s-4',
            roomId: 'room-trio',
            senderId: 'user-ananya',
            createdAt: yesterdayIso,
            durationSec: 1.8,
            audioUrl: '/demo-audio/seg-3s-4.mp3',
            peaks: [0.4, 0.65, 0.3],
            status: 'done',
            asSpoken: 'He really did.',
            words: makeWords('He really did.', 0, 0.8),
            reactions: [
                {
                    id: 'rx-3s-2',
                    kind: 'chuckle',
                    start: 1.0,
                    end: 1.7,
                    speakerId: 'user-me',
                    confidence: 0.78,
                    label: 'chuckle',
                },
            ],
        },
        {
            id: 'seg-3s-5',
            roomId: 'room-trio',
            senderId: 'user-me',
            createdAt: yesterdayIso,
            durationSec: 4.8,
            audioUrl: '/demo-audio/seg-3s-5.mp3',
            peaks: [0.45, 0.75, 0.8, 0.65, 0.7, 0.35],
            status: 'done',
            asSpoken: threeSpeakerTurns[4].text,
            words: makeWords(threeSpeakerTurns[4].text, 0, 4.8),
        },
    ],
}

export const MOCK_STICKERS: Sticker[] = [
    {
        id: 'stk-mock-1',
        sourceRoomId: 'room-duo',
        phraseKey: 'okay wait',
        displayText: 'Okay wait!!',
        type: 'phrase',
        status: 'approved',
        audioUrl: '/demo-audio/vn-1.mp3',
        startSec: 0,
        endSec: 1.5,
        durationSec: 1.5,
        accentColor: '#b0275a',
        speakerIds: ['user-ananya'],
        savedToRoomIds: ['room-duo', 'room-family'],
        canRejectOrDelete: false,
        createdAt: todayIso,
        approvedAt: todayIso,
    },
    {
        id: 'stk-mock-2',
        sourceRoomId: 'room-family',
        phraseKey: '__laugh__',
        displayText: 'ahaha',
        type: 'laugh',
        status: 'approved',
        audioUrl: '/demo-audio/vn-2.mp3',
        startSec: 0.2,
        endSec: 1.4,
        durationSec: 1.2,
        accentColor: '#f4bf3f',
        speakerIds: ['user-rohan'],
        savedToRoomIds: ['room-duo', 'room-family', 'room-trio'],
        canRejectOrDelete: false,
        createdAt: yesterdayIso,
        approvedAt: yesterdayIso,
    },
    {
        id: 'stk-mock-3',
        sourceRoomId: 'room-duo',
        phraseKey: 'literally leaving right now',
        displayText: 'literally leaving rn',
        type: 'phrase',
        status: 'pending',
        audioUrl: '/demo-audio/vn-2.mp3',
        startSec: 0.5,
        endSec: 2.3,
        durationSec: 1.8,
        accentColor: '#2f5d8a',
        speakerIds: ['user-me'],
        savedToRoomIds: [],
        canRejectOrDelete: true,
        createdAt: todayIso,
        approvedAt: null,
    },
]

const mockVoiceNoteStickers: ReactionSticker[] = [
    {
        id: 'nr-mock-1',
        stickerId: 'stk-mock-1',
        roomId: 'room-duo',
        slotIndex: 0,
        isMine: false,
        canSave: true,
        displayText: 'Okay wait!!',
        type: 'phrase',
        speakerIds: ['user-ananya'],
        audioUrl: '/demo-audio/vn-1.mp3',
        startSec: 0,
        endSec: 1.5,
        durationSec: 1.5,
        accentColor: '#b0275a',
    },
]

export const MOCK_MEMORIES: Memory[] = [
    { ...MOCK_THREE_SPEAKER_MEMORY, stickerReactions: mockVoiceNoteStickers },
    {
        id: 'mem-mock-2',
        roomId: 'room-family',
        tagline: 'Filter coffee recipe debate at midnight',
        reason: 'Picked for today',
        vibe: 'cozy',
        source: 'thread',
        createdAt: lastWeekIso,
        speakerIds: ['user-meera', 'user-dev', 'user-me'],
        segments: [
            {
                id: 'seg-f-1',
                roomId: 'room-family',
                senderId: 'user-meera',
                createdAt: lastWeekIso,
                durationSec: 6.0,
                audioUrl: '/demo-audio/seg-f-1.mp3',
                peaks: [0.3, 0.6, 0.7, 0.8, 0.5, 0.4],
                status: 'done',
                asSpoken: 'You have to let the decoction drip slowly, never press it down with a spoon!',
                words: makeWords('You have to let the decoction drip slowly, never press it down with a spoon!', 0, 5.8),
            },
        ],
    },
    {
        id: 'mem-mock-3',
        roomId: 'room-duo',
        tagline: 'The last warm bakery puff',
        reason: 'Fresh from today',
        vibe: 'sweet',
        source: 'thread',
        createdAt: todayIso,
        speakerIds: ['user-ananya'],
        segments: [MOCK_VOICE_NOTE],
    },
]
