import type { VoiceNote } from '../types'

// The languages a person can choose to read in (all 23 languages supported by Sarvam Translate).
export const LANGUAGES = [
    { code: 'en-IN', name: 'English' },
    { code: 'hi-IN', name: 'Hindi' },
    { code: 'bn-IN', name: 'Bengali' },
    { code: 'mr-IN', name: 'Marathi' },
    { code: 'te-IN', name: 'Telugu' },
    { code: 'ta-IN', name: 'Tamil' },
    { code: 'gu-IN', name: 'Gujarati' },
    { code: 'ur-IN', name: 'Urdu' },
    { code: 'kn-IN', name: 'Kannada' },
    { code: 'ml-IN', name: 'Malayalam' },
    { code: 'od-IN', name: 'Odia' },
    { code: 'pa-IN', name: 'Punjabi' },
    { code: 'as-IN', name: 'Assamese' },
    { code: 'mai-IN', name: 'Maithili' },
    { code: 'sat-IN', name: 'Santali' },
    { code: 'ks-IN', name: 'Kashmiri' },
    { code: 'ne-IN', name: 'Nepali' },
    { code: 'sd-IN', name: 'Sindhi' },
    { code: 'doi-IN', name: 'Dogri' },
    { code: 'kok-IN', name: 'Konkani' },
    { code: 'mni-IN', name: 'Manipuri (Meitei)' },
    { code: 'brx-IN', name: 'Bodo' },
    { code: 'sa-IN', name: 'Sanskrit' },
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
