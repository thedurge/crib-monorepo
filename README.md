# Crib
A voice-first social app for your actual circle: family, friends and others scattered across cities and languages.

## How It Works
Imagine everyone in your circle has their own personal **CD player**.

When a family member or close friend records a voice note, it arrives on your shelf like a **CD**—ready to drop in and play whenever you have a quiet moment, hearing the laugh, the pause, and the warmth in their real voice. And when you hop on a live call together, an **invisible AI agent** listens quietly in the background. It never interrupts and never joins the conversation. Instead, after the call ends, it pulls out the funniest, warmest, and most memorable moments and presses them into **memory CDs** that you can spin back on your CD player anytime.

Your **memories refresh daily**, and every week Crib also turns your circle's signature catchphrases and laughs from voice notes into collectible **voice stickers** you can stick onto CD cases and play back anytime. These **weekly sticker drops** add a little sense of excitement that keeps you wanting to interact with the people you care about.

No algorithmic feed, no AI slop—just the voices of the people you actually care about, playable in whatever language you prefer to read.

## Motivation
- This video by Mrwhosetheboss: [Why the internet is dying](https://youtu.be/QGIY1frbVik). tldr: Feeds and chats are filling up with AI slop, and it's pushing people apart.
- In the age of the internet where everyone's so easy to contact, there exists the furthest gaps between people, especially families.
- Biggest detriments:
  - People are increasingly geographically separated.
  - Everyone is busy, and synchronising schedules is surprisingly difficult.
  - Conversations become transactional: "How are you?", "I'm good", "What's happening?"
  - People forget to share little things that would actually matter to someone close to them.
  - Language differences can create distance even within families.
  - Maintaining relationships requires effort, but that effort often feels like another chore.
- Everyone already use voice notes and calls for communication, it is candid and captures the little details. The laugh, the joy in someone's voice and every other emotion.

## Considerations
- Prioritise human-to-human interactions. Agents never become the middleman.
- AI is the infra, not the product. AI features will be non-obtrusive and work in the background.

## Languages Supported
Crib's language selector supports all **23 languages** covered by **Sarvam Translate**—English plus all 22 scheduled Indian languages. Each Indic language can also be read in English letters (transliterated), or you can view transcripts as they were spoken.

| Language | Code |
| --- | --- |
| English | `en-IN` |
| Hindi | `hi-IN` |
| Bengali | `bn-IN` |
| Marathi | `mr-IN` |
| Telugu | `te-IN` |
| Tamil | `ta-IN` |
| Gujarati | `gu-IN` |
| Urdu | `ur-IN` |
| Kannada | `kn-IN` |
| Malayalam | `ml-IN` |
| Odia | `od-IN` |
| Punjabi | `pa-IN` |
| Assamese | `as-IN` |
| Maithili | `mai-IN` |
| Santali | `sat-IN` |
| Kashmiri | `ks-IN` |
| Nepali | `ne-IN` |
| Sindhi | `sd-IN` |
| Dogri | `doi-IN` |
| Konkani | `kok-IN` |
| Manipuri (Meitei) | `mni-IN` |
| Bodo | `brx-IN` |
| Sanskrit | `sa-IN` |

## Sarvam AI — The Heart of Crib's Infra
Every voice note, live call, transcript, and memory CD in Crib is powered behind the scenes by **Sarvam AI** (`Crib.Api/Services/SarvamClient.cs`). Sarvam stays completely out of the user's way while doing the heavy lifting that bridges languages and turns everyday calls into lasting memories:

- **Speech-to-Text (`saaras:v4` & `saaras:v3`)**:
  - **Voice notes** are transcribed with **Saaras v4** (`/speech-to-text`) including word-level timestamps so lyrics-style transcripts stay synced to the audio as the CD spins.
  - **Live calls** are processed with the **Batch STT API** (`saaras:v3`, `/speech-to-text/job/v1`) with speaker diarization and timestamps, so Crib knows who said what and when.
- **Translation (`/translate` — `mayura:v1` / Sarvam Translate)**: Translates transcripts into any listener's preferred language in a natural, conversational style (`modern-colloquial`) so language barriers never get in the way of family conversations.
- **Transliteration (`/transliterate`)**: Converts native Indic scripts into Romanized English letters for people who understand a language fluently when spoken but prefer reading it in Latin script.
- **Invisible Highlight Editor (`sarvam-105b` via `/v1/chat/completions`)**: Works quietly after a call finishes to analyze the diarized transcript alongside moment signals (like laughter spikes, overlapping banter, and "Clip that!" taps). It snaps clip boundaries to natural sentences and writes short, playful titles for each memory CD.
- **Vibe & Memory Tagging (`sarvam-prism` via `/v2/systemone`)**: Classifies every voice note and call clip by vibe (`funny`, `warm`, `plans`, `story`, `chaotic`, `nostalgic`, `chill`), topic, conversational energy, and highlight-worthiness—helping the feed gently resurface the moments worth replaying.
- **Multilingual Semantic Search (`embeddinggemma-2` via Sarvam Token Factory `/v2/embeddings`)**: Generates 768-dimensional multilingual embeddings for every voice note and shared memory CD (stored in Supabase Postgres), letting anyone search a room in any language, rank results by semantic relevance, highlight matching phrases in the transcript, and jump straight back to that moment.
