import type { ReactionEvent, Word } from '../../types'

const LAUGH_REACTION_KINDS = new Set<ReactionEvent['kind']>([
    'laughter',
    'giggle',
    'chuckle',
])

/**
 * Strict, conservative patterns for unmistakable laugh-filler vocalizations.
 *
 * Intentionally excludes real English/Hindi/Hinglish words such as:
 * "haan", "han", "hand", "have", "has", "had", "happy", "hard", "hat",
 * "he's", "her", "here", "him", "his", "hi" (greeting), "ho" (Hindi "be/are").
 */
const LAUGH_FILLER_PATTERNS: readonly RegExp[] = [
    /^ah+$/,           // ah, ahh, ahhh
    /^ha{1,2}$/,       // ha, haa (never "haan", "han", "had", "has", "hat", "hand", "have")
    /^(ha){2,}h?$/,    // haha, hahaha, hahah, hahahah
    /^heh+$/,          // heh, hehh, hehhh
    /^(he){2,}h?$/,    // hehe, hehehe, heheh
    /^(hi){2,}h?$/,    // hihi, hihihi (never standalone "hi")
    /^(ho){2,}h?$/,    // hoho, hohoho (never standalone "ho")
    /^a+(h+a+)+h*$/,   // aha, ahaha, aahaa, ahahah
    /^uh+$/,           // uh, uhh, uhhh
    /^kh+$/,           // kh, khh, khhh
]

/**
 * Normalizes a word token for laugh-filler matching by lowercasing and
 * stripping only leading/trailing punctuation (preserving internal apostrophes
 * like "he's").
 */
export function normalizeTokenText(text: string): string {
    return text
        .trim()
        .toLowerCase()
        .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
}

/**
 * Returns true ONLY if the token is an unmistakable laugh-filler vocalization.
 */
export function isLaughFillerToken(text: string): boolean {
    const normalized = normalizeTokenText(text)
    if (!normalized) return false
    return LAUGH_FILLER_PATTERNS.some((pattern) => pattern.test(normalized))
}

/**
 * Pure, deterministic token suppression.
 *
 * Marks a word `suppressed: true` ONLY if:
 *   1. It overlaps a laughter-type `ReactionEvent` window `[start - padSec, end + padSec]`, AND
 *   2. Its normalized text matches a strict laugh-filler pattern.
 *
 * Never mutates the input array or word objects.
 */
export function suppressLaughTokens(
    words: Word[],
    reactions: ReactionEvent[],
    padSec = 0.25,
): Word[] {
    if (words.length === 0 || reactions.length === 0) {
        return words.map((w) => ({ ...w }))
    }

    const laughWindows = reactions
        .filter((r) => LAUGH_REACTION_KINDS.has(r.kind))
        .map((r) => ({
            start: r.start - padSec,
            end: r.end + padSec,
        }))

    if (laughWindows.length === 0) {
        return words.map((w) => ({ ...w }))
    }

    return words.map((word) => {
        if (word.suppressed) {
            return { ...word }
        }

        const overlaps = laughWindows.some(
            (win) => word.start <= win.end && word.end >= win.start,
        )

        if (overlaps && isLaughFillerToken(word.text)) {
            return { ...word, suppressed: true }
        }

        return { ...word }
    })
}
