import { AS_SPOKEN, inEnglishLetters } from '../../lib/languages'
import { suppressLaughTokens } from '../../lib/laughter'
import type { ReactionEvent, ReactionKind, Turn, VoiceNote, Word } from '../../types'

export type BubbleLine = {
    id: string
    text: string
    start: number
    end: number
    words: Word[]
}

export type BubbleItem = {
    kind: 'bubble'
    id: string
    speakerId: string
    side: 'left' | 'right'
    start: number
    end: number
    lang?: string
    lines: BubbleLine[]
}

export type PillItem = {
    kind: 'pill'
    id: string
    pillType: 'interjection' | 'reaction'
    speakerId?: string
    side: 'left' | 'right'
    start: number
    end: number
    text: string
    reactionKind?: ReactionKind
}

export type ConversationItem = BubbleItem | PillItem

const PAUSE_SPLIT_SEC = 0.7
const MAX_LINES_PER_BUBBLE = 3
const MAX_CHARS_PER_LINE = 34
const INTERJECTION_MAX_WORDS = 3
const INTERJECTION_MAX_DURATION_SEC = 1.2

const REACTION_META: Record<ReactionKind, { emoji: string; label: string }> = {
    laughter: { emoji: '😂', label: 'laughter' },
    giggle: { emoji: '😆', label: 'giggle' },
    chuckle: { emoji: '🤭', label: 'chuckle' },
    gasp: { emoji: '😮', label: 'gasp' },
    applause: { emoji: '👏', label: 'applause' },
}

type RawTurn = {
    id: string
    speakerId: string
    start: number
    end: number
    lang?: string
    words: Word[]
    isInterjection?: boolean
    reaction?: ReactionEvent
}

function formatReactionText(reaction: ReactionEvent): string {
    const meta = REACTION_META[reaction.kind] ?? { emoji: '😂', label: reaction.kind }
    const label = reaction.label?.trim() || meta.label
    return `${meta.emoji} ${label}`
}

function synthesizeWords(text: string, start: number, end: number): Word[] {
    const tokens = text
        .trim()
        .split(/\s+/)
        .filter(Boolean)
    if (tokens.length === 0) return []
    const duration = Math.max(0.2, end - start)
    const weights = tokens.map((token) => token.length + 1.6)
    const totalWeight = weights.reduce((sum, w) => sum + w, 0)
    let cursor = 0
    return tokens.map((token, idx) => {
        const wStart = start + (cursor / totalWeight) * duration
        cursor += weights[idx]
        const wEnd = start + (cursor / totalWeight) * duration
        return {
            text: token,
            start: Number(wStart.toFixed(3)),
            end: Number(wEnd.toFixed(3)),
        }
    })
}

function resolveSegmentTranscript(
    seg: VoiceNote,
    transcriptLang?: string,
): { text: string; isOriginal: boolean; lang?: string } {
    const lang = transcriptLang ?? AS_SPOKEN
    const asSpoken = seg.asSpoken?.trim() ?? ''

    if (asSpoken) {
        if (lang === AS_SPOKEN || (seg.languageCode && lang === inEnglishLetters(seg.languageCode))) {
            return {
                text: asSpoken,
                isOriginal: true,
                lang: seg.languageCode ? `${seg.languageCode.slice(0, 2)}-Latn` : undefined,
            }
        }
        const translated = seg.translations?.[lang]?.trim()
        if (translated) {
            return { text: translated, isOriginal: false, lang }
        }
        return {
            text: asSpoken,
            isOriginal: true,
            lang: seg.languageCode ? `${seg.languageCode.slice(0, 2)}-Latn` : undefined,
        }
    }

    if (seg.translations) {
        const preferred = lang !== AS_SPOKEN ? seg.translations[lang]?.trim() : undefined
        if (preferred) return { text: preferred, isOriginal: false, lang }
        for (const [code, val] of Object.entries(seg.translations)) {
            if (val && val.trim()) return { text: val.trim(), isOriginal: false, lang: code }
        }
    }
    return { text: '', isOriginal: true }
}

function wrapWordsIntoLines(words: Word[], bubbleId: string): BubbleLine[] {
    const lines: BubbleLine[] = []
    let currentWords: Word[] = []
    let currentLen = 0

    const flush = () => {
        if (currentWords.length === 0) return
        const idx = lines.length
        lines.push({
            id: `${bubbleId}-l${idx}`,
            text: currentWords.map((w) => w.text).join(' '),
            start: currentWords[0].start,
            end: currentWords[currentWords.length - 1].end,
            words: currentWords,
        })
        currentWords = []
        currentLen = 0
    }

    for (const word of words) {
        const token = word.text.trim()
        if (!token) continue
        const nextLen = currentLen === 0 ? token.length : currentLen + 1 + token.length
        if (currentWords.length > 0 && nextLen > MAX_CHARS_PER_LINE) {
            flush()
        }
        currentWords.push(word)
        currentLen = currentLen === 0 ? token.length : currentLen + 1 + token.length
    }
    flush()
    return lines
}

function splitWordsByPause(words: Word[]): Word[][] {
    if (words.length === 0) return []
    const groups: Word[][] = []
    let current: Word[] = [words[0]]
    for (let i = 1; i < words.length; i++) {
        const prev = words[i - 1]
        const next = words[i]
        const gap = next.start - prev.end
        if (gap >= PAUSE_SPLIT_SEC) {
            groups.push(current)
            current = [next]
        } else {
            current.push(next)
        }
    }
    if (current.length > 0) groups.push(current)
    return groups
}

function extractRawTurns(
    segments: VoiceNote[],
    turns: Turn[] | undefined,
    reactions: ReactionEvent[],
    transcriptLang?: string,
): RawTurn[] {
    const wantsTranslation =
        Boolean(transcriptLang && transcriptLang !== AS_SPOKEN) &&
        segments.some((seg) => !resolveSegmentTranscript(seg, transcriptLang).isOriginal)

    if (turns && turns.length > 0 && !wantsTranslation) {
        return turns.map((t) => {
            const baseWords =
                t.words && t.words.length > 0
                    ? t.words
                    : synthesizeWords(t.text, t.start, t.end)
            const visibleWords = suppressLaughTokens(baseWords, reactions).filter(
                (w) => !w.suppressed && w.text.trim().length > 0,
            )
            return {
                id: t.id,
                speakerId: t.speakerId,
                start: t.start,
                end: t.end,
                words: visibleWords,
                isInterjection: t.isInterjection,
                reaction: t.reaction,
            }
        })
    }

    const raw: RawTurn[] = []
    let offset = 0

    for (const seg of segments) {
        const segDur = Math.max(0, seg.durationSec || 0)
        const resolved = resolveSegmentTranscript(seg, transcriptLang)

        if (seg.turns && seg.turns.length > 0 && resolved.isOriginal) {
            for (const t of seg.turns) {
                const start = offset + t.start
                const end = offset + t.end
                const baseWords =
                    t.words && t.words.length > 0
                        ? t.words.map((w) => ({
                              ...w,
                              start: offset + w.start,
                              end: offset + w.end,
                          }))
                        : synthesizeWords(t.text, start, end)
                const visibleWords = suppressLaughTokens(baseWords, reactions).filter(
                    (w) => !w.suppressed && w.text.trim().length > 0,
                )
                raw.push({
                    id: `${seg.id}-${t.id}`,
                    speakerId: t.speakerId,
                    start,
                    end,
                    lang: resolved.lang,
                    words: visibleWords,
                    isInterjection: t.isInterjection,
                    reaction: t.reaction
                        ? {
                              ...t.reaction,
                              start: offset + t.reaction.start,
                              end: offset + t.reaction.end,
                          }
                        : undefined,
                })
            }
        } else {
            const hasRealWords = Boolean(seg.words && seg.words.length > 0)
            let baseWords: Word[]
            if (resolved.isOriginal && hasRealWords) {
                baseWords = seg.words!.map((w) => ({
                    ...w,
                    start: offset + w.start,
                    end: offset + w.end,
                }))
            } else {
                const speechStart = hasRealWords ? offset + seg.words![0].start : offset
                const speechEnd = hasRealWords
                    ? offset + seg.words![seg.words!.length - 1].end
                    : offset + segDur
                baseWords = synthesizeWords(resolved.text, speechStart, Math.max(speechStart + 0.2, speechEnd))
            }
            const visibleWords = suppressLaughTokens(baseWords, reactions).filter(
                (w) => !w.suppressed && w.text.trim().length > 0,
            )
            if (visibleWords.length > 0) {
                raw.push({
                    id: seg.id,
                    speakerId: seg.senderId,
                    start: visibleWords[0].start,
                    end: visibleWords[visibleWords.length - 1].end,
                    lang: resolved.lang,
                    words: visibleWords,
                })
            }
        }

        offset += segDur
    }

    return raw
}

function collectReactions(segments: VoiceNote[], reactions?: ReactionEvent[]): ReactionEvent[] {
    const seen = new Set<string>()
    const all: ReactionEvent[] = []

    const pushUnique = (r: ReactionEvent) => {
        const key = r.id || `${r.kind}-${Math.round(r.start * 10)}`
        if (seen.has(key)) return
        seen.add(key)
        all.push(r)
    }

    if (reactions && reactions.length > 0) {
        for (const r of reactions) pushUnique(r)
    }

    let offset = 0
    for (const seg of segments) {
        if (seg.reactions && seg.reactions.length > 0) {
            for (const r of seg.reactions) {
                pushUnique({
                    ...r,
                    start: offset + r.start,
                    end: offset + r.end,
                })
            }
        }
        offset += Math.max(0, seg.durationSec || 0)
    }

    return all
}

export function buildConversationItems(
    segments: VoiceNote[],
    turns?: Turn[],
    reactions?: ReactionEvent[],
    transcriptLang?: string,
): ConversationItem[] {
    const collectedReactions = collectReactions(segments, reactions)
    const rawTurns = extractRawTurns(segments, turns, collectedReactions, transcriptLang).sort(
        (a, b) => a.start - b.start,
    )

    const items: ConversationItem[] = []
    const speakerSideMap = new Map<string, 'left' | 'right'>()
    let lastBubbleSpeakerId: string | null = null
    let currentBubbleSide: 'left' | 'right' = 'left'

    const resolveBubbleSide = (speakerId: string): 'left' | 'right' => {
        if (lastBubbleSpeakerId === null) {
            lastBubbleSpeakerId = speakerId
            currentBubbleSide = 'left'
        } else if (speakerId !== lastBubbleSpeakerId) {
            currentBubbleSide = currentBubbleSide === 'left' ? 'right' : 'left'
            lastBubbleSpeakerId = speakerId
        }
        speakerSideMap.set(speakerId, currentBubbleSide)
        return currentBubbleSide
    }

    const resolvePillSide = (speakerId: string): 'left' | 'right' => {
        const known = speakerSideMap.get(speakerId)
        if (known) return known
        return currentBubbleSide === 'left' ? 'right' : 'left'
    }

    const usedReactionIds = new Set<string>()

    for (let i = 0; i < rawTurns.length; i++) {
        const turn = rawTurns[i]

        if (turn.reaction) {
            usedReactionIds.add(turn.reaction.id)
            const pillSpeaker = turn.reaction.speakerId ?? turn.speakerId
            items.push({
                kind: 'pill',
                id: `pill-react-${turn.id}`,
                pillType: 'reaction',
                speakerId: pillSpeaker,
                side: resolvePillSide(pillSpeaker),
                start: turn.reaction.start,
                end: turn.reaction.end,
                text: formatReactionText(turn.reaction),
                reactionKind: turn.reaction.kind,
            })
            continue
        }

        if (turn.words.length === 0) continue

        const prevSpeaker = i > 0 ? rawTurns[i - 1].speakerId : null
        const nextSpeaker = i < rawTurns.length - 1 ? rawTurns[i + 1].speakerId : null
        const adjacentOtherSpeaker =
            (prevSpeaker !== null && prevSpeaker !== turn.speakerId) ||
            (nextSpeaker !== null && nextSpeaker !== turn.speakerId)

        const duration = Math.max(0, turn.end - turn.start)
        const isShortInterjection =
            turn.isInterjection === true ||
            (adjacentOtherSpeaker &&
                turn.words.length <= INTERJECTION_MAX_WORDS &&
                duration <= INTERJECTION_MAX_DURATION_SEC)

        if (isShortInterjection) {
            items.push({
                kind: 'pill',
                id: `pill-int-${turn.id}`,
                pillType: 'interjection',
                speakerId: turn.speakerId,
                side: resolvePillSide(turn.speakerId),
                start: turn.words[0].start,
                end: turn.words[turn.words.length - 1].end,
                text: turn.words.map((w) => w.text).join(' '),
            })
            continue
        }

        const side = resolveBubbleSide(turn.speakerId)

        const pauseGroups = splitWordsByPause(turn.words)
        let chunkIndex = 0

        for (const group of pauseGroups) {
            const tempId = `${turn.id}-g${chunkIndex}`
            const allLines = wrapWordsIntoLines(group, tempId)

            for (let l = 0; l < allLines.length; l += MAX_LINES_PER_BUBBLE) {
                const slice = allLines.slice(l, l + MAX_LINES_PER_BUBBLE)
                if (slice.length === 0) continue
                const bubbleId = `bubble-${turn.id}-${chunkIndex}`
                const reindexedLines = slice.map((line, idx) => ({
                    ...line,
                    id: `${bubbleId}-l${idx}`,
                }))
                items.push({
                    kind: 'bubble',
                    id: bubbleId,
                    speakerId: turn.speakerId,
                    side,
                    start: reindexedLines[0].start,
                    end: reindexedLines[reindexedLines.length - 1].end,
                    lang: turn.lang,
                    lines: reindexedLines,
                })
                chunkIndex += 1
            }
        }
    }

    // Insert standalone ReactionEvents at their timestamps
    for (const reaction of collectedReactions) {
        if (usedReactionIds.has(reaction.id)) continue
        const side: 'left' | 'right' =
            (reaction.speakerId && speakerSideMap.get(reaction.speakerId)) || 'left'
        items.push({
            kind: 'pill',
            id: `pill-react-${reaction.id}`,
            pillType: 'reaction',
            speakerId: reaction.speakerId,
            side,
            start: reaction.start,
            end: reaction.end,
            text: formatReactionText(reaction),
            reactionKind: reaction.kind,
        })
    }

    items.sort((a, b) => a.start - b.start)
    return items
}
