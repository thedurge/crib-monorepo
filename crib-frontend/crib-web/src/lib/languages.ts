import type { VoiceNote } from '../types'

// The languages a person can choose to read in.
export const LANGUAGES = [
    { code: 'en-IN', name: 'English' },
    { code: 'hi-IN', name: 'Hindi' },
    { code: 'kn-IN', name: 'Kannada' },
    { code: 'ta-IN', name: 'Tamil' },
    { code: 'te-IN', name: 'Telugu' },
    { code: 'ml-IN', name: 'Malayalam' },
    { code: 'mr-IN', name: 'Marathi' },
    { code: 'bn-IN', name: 'Bengali' },
    { code: 'gu-IN', name: 'Gujarati' },
]

export function languageName(code: string): string {
    return LANGUAGES.find((language) => language.code === code)?.name ?? code
}

// "ta-IN" is Tamil in its own script, "ta-Latn-IN" is Tamil in English letters.
export function inEnglishLetters(code: string): string {
    return code.replace('-', '-Latn-')
}

export function withoutScript(code: string): string {
    return code.replace('-Latn-', '-')
}

// Every way to read a transcript: each language, then the same language in English letters.
export const TRANSCRIPT_CHOICES = LANGUAGES.flatMap(({ code, name }) =>
    code === 'en-IN'
        ? [{ code, name }]
        : [{ code, name }, { code: inEnglishLetters(code), name: `${name}, in English letters` }],
)

// Our own setting, not a language code: show the words as they were said, in English letters.
export const AS_SPOKEN = 'as-spoken'

// The words of a note in the reader's language. Undefined if it still has to be translated.
export function wordsIn(note: VoiceNote, lang: string): string | undefined {
    if (note.languageCode && lang === note.languageCode && note.transcript) return note.transcript
    if (lang === AS_SPOKEN || (note.languageCode && lang === inEnglishLetters(note.languageCode))) {
        return note.asSpoken ?? undefined
    }
    return note.translations?.[lang]
}
