// Works out when each word on screen is said, so the transcript lights up in step with the voice.
import type { Word } from '../types'

// Start and end, in seconds.
export type Span = [number, number]

type Token = { text: string; weight: number }
// A stretch of time and how much of the text belongs to it.
type Piece = { start: number; end: number; weight: number; endsSentence: boolean }

const SENTENCE_END = /[.?!।॥؟۔…]["'”’)]*$/u

// Longer words take longer to say. The extra bit is the breath between words.
const weightOf = (text: string) => text.length + 1.6

function toTokens(text: string): Token[] {
    return text.trim().split(/\s+/).filter(Boolean).map((token) => ({ text: token, weight: weightOf(token) }))
}

// Speech recognition usually times single words, but sometimes a whole phrase. Share a phrase's time between its words.
function singleWords(timed: Word[]): Word[] {
    return timed
        .filter((word) => Number.isFinite(word.start) && Number.isFinite(word.end) && word.end >= word.start)
        .flatMap((word) => {
            const tokens = toTokens(word.text)
            return tokens.length < 2 ? (tokens.length ? [word] : []) : spread(tokens, [toPiece(word)])
        })
        .sort((a, b) => a.start - b.start)
}

function toPiece({ text, start, end }: Word): Piece {
    return { start, end, weight: weightOf(text), endsSentence: SENTENCE_END.test(text) }
}

// Lay the tokens over the pieces in order, so that halfway through the text is halfway through the pieces.
// Nothing is laid over the gaps between pieces, which is where nobody is talking.
function spread(tokens: Token[], pieces: Piece[]): Word[] {
    const ofText = tokens.reduce((sum, token) => sum + token.weight, 0)
    const ofPieces = pieces.reduce((sum, piece) => sum + piece.weight, 0)

    // On the edge between two pieces, a word starts in the later one but ends in the earlier one.
    const timeAt = (share: number, starting: boolean) => {
        let left = share * ofPieces
        for (const [i, piece] of pieces.entries()) {
            const isLast = i === pieces.length - 1
            const inside = starting ? left < piece.weight - 1e-6 : left <= piece.weight + 1e-6
            if (inside || isLast) return piece.start + Math.min(1, left / piece.weight) * (piece.end - piece.start)
            left = Math.max(0, left - piece.weight)
        }
        return 0
    }

    let done = 0
    return tokens.map(({ text, weight }) => {
        const start = timeAt(done / ofText, true)
        done += weight
        return { text, start, end: Math.max(start, timeAt(done / ofText, false)) }
    })
}

function sentences<T>(items: T[], endsSentence: (item: T) => boolean): T[][] {
    const groups: T[][] = [[]]
    items.forEach((item, i) => {
        groups.at(-1)!.push(item)
        if (endsSentence(item) && i < items.length - 1) groups.push([])
    })
    return groups
}

const PUNCTUATION_END = /[.?!,;:।॥؟۔،…]["'”’)]*$/u

// Share the tokens out between stretches of speech, whole words only, so that no word lights up during a silence.
// Tries every sensible way to do it and keeps the one where each stretch gets about as many words as its length
// has room for. People pause at punctuation more than between other words, so breaking elsewhere counts against it.
function shareOut(tokens: Token[], spans: Span[]): Word[] | null {
    const lengths = spans.map(([start, end]) => end - start)
    const secondsPerWeight = lengths.reduce((sum, length) => sum + length, 0) / tokens.reduce((sum, token) => sum + token.weight, 0)

    // best[n]: the lowest cost of putting the first n tokens in the stretches so far.
    let best = tokens.map(() => Infinity).concat(Infinity)
    best[0] = 0
    const cameFrom: number[][] = []
    spans.forEach((span, s) => {
        const length = lengths[s]
        const pause = s < spans.length - 1 ? Math.min(1.5, spans[s + 1][0] - span[1]) : 0
        const next = best.map(() => Infinity)
        const from = best.map(() => -1)
        best.forEach((cost, first) => {
            if (cost === Infinity) return
            let needed = 0
            for (let last = first; last <= tokens.length; last++) {
                if (last > first) needed += tokens[last - 1].weight * secondsPerWeight
                // Far too many words for this stretch.
                if (needed > length * 3 + 2) break
                const breaksMidPhrase = last > first && last < tokens.length && !PUNCTUATION_END.test(tokens[last - 1].text)
                const total = cost + (needed - length) ** 2 / (length + 0.2) + (breaksMidPhrase ? 0.15 * pause : 0)
                if (total < next[last]) {
                    next[last] = total
                    from[last] = first
                }
            }
        })
        best = next
        cameFrom.push(from)
    })
    if (best[tokens.length] === Infinity) return null

    const words: Word[] = []
    let last = tokens.length
    for (let s = spans.length - 1; s >= 0; s--) {
        const first = cameFrom[s][last]
        if (last > first) {
            const piece = { start: spans[s][0], end: spans[s][1], weight: 1, endsSentence: false }
            words.unshift(...spread(tokens.slice(first, last), [piece]))
        }
        last = first
    }
    return words
}

type Timing = {
    // Words with real times from speech recognition, in whatever script it wrote them.
    timed?: Word[] | null
    // Where someone is talking, for recordings without timed words.
    speech?: Span[]
    // The whole recording, for when there is nothing better.
    whole: Span
}

export function timeWords(text: string, { timed, speech, whole }: Timing): Word[] {
    const tokens = toTokens(text)
    if (tokens.length === 0) return []

    const heard = singleWords(timed ?? [])
    if (heard.length > 0) {
        // The same words in another script: each one keeps its own time.
        if (heard.length === tokens.length) return heard.map((word, i) => ({ ...word, text: tokens[i].text }))

        // A translation has other words, but usually the same sentences, so at least those line up exactly.
        const pieces = heard.map(toPiece)
        const from = sentences(pieces, (piece) => piece.endsSentence)
        const to = sentences(tokens, (token) => SENTENCE_END.test(token.text))
        return from.length === to.length ? to.flatMap((group, i) => spread(group, from[i])) : spread(tokens, pieces)
    }

    return (speech?.length ? shareOut(tokens, speech) : null)
        ?? spread(tokens, [{ start: whole[0], end: whole[1], weight: 1, endsSentence: false }])
}
