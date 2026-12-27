export type TimedWord = {
    text: string
    start: number
    end: number
}

export type LyricsLine = {
    index: number
    words: TimedWord[]
    start: number
    end: number
    text: string
}

/**
 * Splits a transcript into well-paced Spotify-style lines with word-level timestamps.
 * Uses real word timestamps when available; otherwise distributes timestamps
 * proportionally by character weight across `durationSec`.
 */
export function buildLyricsLines(
    text: string,
    durationSec: number,
    rawWords?: { text: string; start: number; end: number }[] | null,
    maxCharsPerLine = 32,
): LyricsLine[] {
    const trimmed = text.trim()
    if (!trimmed) return []

    const tokens = trimmed.split(/\s+/).filter(Boolean)
    if (tokens.length === 0) return []

    const safeDuration = Math.max(durationSec, 0.5)
    let timedWords: TimedWord[]

    if (rawWords && rawWords.length > 0) {
        timedWords = tokens.map((word, i) => {
            const idx =
                rawWords.length === tokens.length
                    ? i
                    : Math.min(rawWords.length - 1, Math.floor((i / tokens.length) * rawWords.length))
            const src = rawWords[idx]
            const nextSrc = rawWords[Math.min(rawWords.length - 1, idx + 1)]
            const start = Math.max(0, src.start)
            const end = Math.max(start + 0.08, src.end > start ? src.end : nextSrc.start)
            return { text: word, start, end }
        })
    } else {
        const weights = tokens.map((word) => word.length + 1.6)
        const totalWeight = weights.reduce((sum, w) => sum + w, 0)
        let cursor = 0
        timedWords = tokens.map((word, i) => {
            const start = (cursor / totalWeight) * safeDuration
            cursor += weights[i]
            const end = (cursor / totalWeight) * safeDuration
            return { text: word, start, end }
        })
    }

    const lines: LyricsLine[] = []
    let currentWords: TimedWord[] = []
    let currentLen = 0

    const flush = () => {
        if (currentWords.length === 0) return
        lines.push({
            index: lines.length,
            words: currentWords,
            start: currentWords[0].start,
            end: currentWords[currentWords.length - 1].end,
            text: currentWords.map((w) => w.text).join(' '),
        })
        currentWords = []
        currentLen = 0
    }

    for (let i = 0; i < timedWords.length; i++) {
        const word = timedWords[i]
        const addedLen = currentLen === 0 ? word.text.length : word.text.length + 1
        const remainingWords = timedWords.length - i

        // Wrap before exceeding maxCharsPerLine, unless this is the very first word on the line
        if (currentWords.length > 0 && currentLen + addedLen > maxCharsPerLine) {
            flush()
        }

        currentWords.push(word)
        currentLen = currentLen === 0 ? word.text.length : currentLen + word.text.length + 1

        // Natural break on clause/sentence punctuation if the line has a comfortable length
        // and won't leave a tiny 1-word orphan at the very end.
        const endsPhrase = /[.!?;,]$/.test(word.text)
        if (endsPhrase && currentLen >= Math.floor(maxCharsPerLine * 0.48) && remainingWords > 2) {
            flush()
        }
    }
    flush()

    return lines
}

/**
 * Finds the currently active line index for a given playback time (in seconds).
 */
export function findActiveLineIndex(lines: LyricsLine[], elapsed: number): number {
    if (lines.length === 0) return 0
    if (elapsed <= lines[0].start) return 0

    let active = 0
    for (let i = 0; i < lines.length; i++) {
        if (elapsed >= lines[i].start - 0.04) {
            active = i
        } else {
            break
        }
    }
    return active
}

/**
 * Computes progress (0..1) and active word index within a single lyrics line.
 */
export function getLineProgress(
    line: LyricsLine,
    elapsed: number,
): { progress: number; activeWordIndex: number } {
    if (line.words.length === 0) return { progress: 0, activeWordIndex: 0 }

    const span = Math.max(0.05, line.end - line.start)
    const progress = Math.max(0, Math.min(1, (elapsed - line.start) / span))

    let activeWordIndex = 0
    for (let i = 0; i < line.words.length; i++) {
        if (elapsed >= line.words[i].start - 0.02) {
            activeWordIndex = i
        } else {
            break
        }
    }

    return { progress, activeWordIndex }
}
