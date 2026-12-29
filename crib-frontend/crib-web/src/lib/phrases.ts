// The catchphrases on the You page, which change with the transcript language.
// To change one, edit it here. Each has the language's own script first, then English letters.
import { AS_SPOKEN, languageName, withoutScript } from './languages'

type Pair = [ownScript: string, englishLetters: string]
type Phrases = { bubble: Pair; words: [Pair, Pair] }

const PHRASES: Record<string, Phrases> = {
    // "Hey, get me a tea, then we'll talk!"
    'hi-IN': {
        bubble: ['अरे यार, चाय पिला दो, फिर बात करते हैं!', 'Arre yaar, chai pila do, phir baat karte hain!'],
        words: [['अरे यार', 'arre yaar'], ['चलो', 'chalo']],
    },
    // "What's up boss, had your meal?"
    'kn-IN': {
        bubble: ['ಏನ್ ಗುರು, ಊಟ ಆಯ್ತಾ?', 'En guru, oota aayta?'],
        words: [['ಗುರು', 'guru'], ['ಸಕ್ಕತ್', 'sakkath']],
    },
    // "I'm here! Somebody open the door."
    'ta-IN': {
        bubble: ['நான் வந்துட்டேன்! யாராவது கதவ தொறந்து விடுங்க.', 'Naan vandhutten! Yaaravadhu kadhava thorandhu vidunga.'],
        words: [['ஏன்டா', 'yenda'], ['வாடா', 'vaada']],
    },
    // "What's up, had your meal?"
    'te-IN': {
        bubble: ['ఏంటి బాబు, భోజనం చేశావా?', 'Enti babu, bhojanam chesava?'],
        words: [['ఏంటి', 'enti'], ['అబ్బా', 'abba']],
    },
    // "Hey kiddo, had your tea?"
    'ml-IN': {
        bubble: ['എടാ മോനേ, ചായ കുടിച്ചോ?', 'Eda mone, chaya kudicho?'],
        words: [['എടാ മോനേ', 'eda mone'], ['അടിപൊളി', 'adipoli']],
    },
    // "So then, had your meal?"
    'mr-IN': {
        bubble: ['काय मग, जेवण झालं का?', 'Kay mag, jevan jhala ka?'],
        words: [['काय मग', 'kay mag'], ['भारी', 'bhaari']],
    },
    // "Hey you, had your rice?"
    'bn-IN': {
        bubble: ['কী রে, ভাত খেয়েছিস?', 'Ki re, bhaat kheyechhis?'],
        words: [['কী রে', 'ki re'], ['দারুণ', 'darun']],
    },
    // "How are you? Come on, let's have tea!"
    'gu-IN': {
        bubble: ['કેમ છો? ચાલો, ચા પીએ!', 'Kem chho? Chalo, cha piye!'],
        words: [['કેમ છો', 'kem chho'], ['મજામાં', 'majama']],
    },
}

export function phrasesFor(choice: string): { bubble: string; hint: string; lang?: string } {
    if (choice === AS_SPOKEN) {
        return {
            bubble: 'Arre machan, chai ready-aa? Naan vandhutten, guru!',
            hint: 'Everyone keeps their own words, in English letters. Expect "yaar", "machan" and "guru" in the same room.',
        }
    }

    const phrases = PHRASES[withoutScript(choice)]
    if (!phrases && choice !== 'en-IN') {
        return {
            bubble: "Guess who's home! Somebody put the kettle on.",
            hint: `Everything is translated into ${languageName(choice)}, in its own script.`,
            lang: 'en-IN',
        }
    }
    if (!phrases) {
        return {
            bubble: "Guess who's home! Somebody put the kettle on.",
            hint: 'Everything is translated into English, so nobody misses the gossip.',
            lang: 'en-IN',
        }
    }

    const name = languageName(withoutScript(choice))
    const inEnglishLetters = choice !== withoutScript(choice)
    const pick = (pair: Pair) => pair[inEnglishLetters ? 1 : 0]
    const [first, second] = phrases.words.map(pick)
    return {
        bubble: pick(phrases.bubble),
        hint: inEnglishLetters
            ? `Everything is translated into ${name} you can read in English letters, like "${first}" and "${second}".`
            : `Everything is translated into ${name}, in its own script. Get ready for "${first}" and "${second}".`,
        lang: choice,
    }
}
