# Crib
Welcome to **Crib**—a cosy digital home built for the people who actually feel like home.

A voice-first social app for your actual circle: family, friends, and loved ones scattered across cities, time zones, and languages.

## Welcome Home (How It Works)
Think of Crib less like another app to scroll and more like a warm, lived-in home you can always drop by. Inside, you can create **rooms** for each of your most important circles—a Sunday room for family, a late-night hangout for your closest friends, a quiet corner for the cousins scattered across cities.

In this household, everyone has their own personal **audio gear**—their very own **CD player**—to record and leave voice messages for each other whenever the moment strikes.

When a family member or close friend records a voice note, it arrives on your room's shelf like a **CD**—ready to drop in and play whenever you have a quiet moment, hearing the laugh, the pause, and the warmth in their real voice. And when you hop on a live call together, an **invisible AI agent** listens quietly in the background. It never interrupts and never joins the conversation. Instead, after the call ends, it pulls out the funniest, warmest, and most memorable moments and presses them into **memory CDs** that stay on the shelf for you to spin back on your CD player anytime.

Your **memories refresh daily**, and every week Crib also turns your circle's signature catchphrases and laughs from voice notes into collectible **voice stickers** you can stick onto CD cases and play back anytime. These **weekly sticker drops** add a little sense of excitement that keeps you wanting to drop back into your rooms and interact with the people you care about.

No algorithmic feed, no AI slop—just the voices of the people you actually care about, echoing warmly through your digital home and playable in whatever language you prefer to read.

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
Crib's language selector supports **23 languages**: English plus all 22 scheduled Indian languages. Two Sarvam models share the work. **Mayura** handles 11 of them, because it translates the way people actually talk. **Sarvam Translate** covers the other 12.

You can also read transcripts as they were spoken, without any translation.

| Language | Code | Translated by | In English letters too |
| --- | --- | --- | --- |
| English | `en-IN` | Mayura | — |
| Hindi | `hi-IN` | Mayura | Yes |
| Bengali | `bn-IN` | Mayura | Yes |
| Marathi | `mr-IN` | Mayura | Yes |
| Telugu | `te-IN` | Mayura | Yes |
| Tamil | `ta-IN` | Mayura | Yes |
| Gujarati | `gu-IN` | Mayura | Yes |
| Kannada | `kn-IN` | Mayura | Yes |
| Malayalam | `ml-IN` | Mayura | Yes |
| Odia | `od-IN` | Mayura | Yes |
| Punjabi | `pa-IN` | Mayura | Yes |
| Urdu | `ur-IN` | Sarvam Translate | No |
| Assamese | `as-IN` | Sarvam Translate | No |
| Maithili | `mai-IN` | Sarvam Translate | No |
| Santali | `sat-IN` | Sarvam Translate | No |
| Kashmiri | `ks-IN` | Sarvam Translate | No |
| Nepali | `ne-IN` | Sarvam Translate | No |
| Sindhi | `sd-IN` | Sarvam Translate | No |
| Dogri | `doi-IN` | Sarvam Translate | No |
| Konkani | `kok-IN` | Sarvam Translate | No |
| Manipuri (Meitei) | `mni-IN` | Sarvam Translate | No |
| Bodo | `brx-IN` | Sarvam Translate | No |
| Sanskrit | `sa-IN` | Sarvam Translate | No |

## Sarvam AI — The Heart of Crib's Infra
Every voice note, live call, transcript, and memory CD in Crib is powered behind the scenes by **Sarvam AI** (`Crib.Api/Services/SarvamClient.cs`). Sarvam stays completely out of the user's way while doing the heavy lifting that bridges languages and turns everyday calls into lasting memories:

- **Speech-to-Text (`saaras:v4` & `saaras:v3`)**:
  - **Voice notes** are transcribed with **Saaras v4** (`/speech-to-text`) including word-level timestamps so lyrics-style transcripts stay synced to the audio as the CD spins.
  - **Live calls** are processed with the **Batch STT API** (`saaras:v3`, `/speech-to-text/job/v1`) with speaker diarization and timestamps, so Crib knows who said what and when.
- **Translation (`/translate` — `mayura:v1` & `sarvam-translate:v1`)**: Translates transcripts into any listener's preferred language so language barriers never get in the way of family conversations.
  - **Mayura** is used whenever it knows both the spoken language and the reader's language. It writes in a natural, conversational style (`modern-colloquial`).
  - **Sarvam Translate** steps in when either one is among the other 12 languages. It writes in a more formal style.
- **Transliteration (`/transliterate`)**: Converts native Indic scripts into Romanized English letters for people who understand a language fluently when spoken but prefer reading it in Latin script. Available for the 10 Indian languages Mayura covers; the other 12 stay in their own script.
- **Invisible Highlight Editor (`sarvam-105b` via `/v1/chat/completions`)**: Works quietly after a call finishes to analyze the diarized transcript alongside moment signals (like laughter spikes, overlapping banter, and "Clip that!" taps). It snaps clip boundaries to natural sentences and writes short, playful titles for each memory CD.
- **Vibe & Memory Tagging (`sarvam-prism` via `/v2/systemone`)**: Classifies every voice note and call clip by vibe (`funny`, `warm`, `plans`, `story`, `chaotic`, `nostalgic`, `chill`), topic, conversational energy, and highlight-worthiness—helping the feed gently resurface the moments worth replaying.
- **Multilingual Semantic Search (`embeddinggemma-2` via Sarvam Token Factory `/v2/embeddings`)**: Generates 768-dimensional multilingual embeddings for every voice note and shared memory CD (stored in Supabase Postgres), letting anyone search a room in any language, rank results by semantic relevance, highlight matching phrases in the transcript, and jump straight back to that moment.

## Local Setup

### Prerequisites
- **Docker & Docker Compose** (recommended), or:
  - **.NET 10 SDK** (for `crib-backend/Crib.Api`)
  - **Node.js & npm** (for `crib-frontend/crib-web`)
- Accounts and credentials for:
  - **Supabase** (Auth + PostgreSQL database)
  - **LiveKit** (live voice calls)
  - **Sarvam AI** (STT, translation, transliteration, highlight editing, tagging, and embeddings)

### 1. Configure Environment Variables
Copy the example env file at the repo root and fill in your credentials:

```bash
cp .env.example .env
```

Update the values in `.env`:
- **Supabase (backend)**: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `Supabase_SecretKey`
- **Database (backend)**: `DB_CONNECTION_STRING`
- **LiveKit (backend only)**: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`
- **Sarvam (backend only)**: `SARVAM_API_KEY` (model defaults are pre-filled)
- **Frontend (browser-safe)**: `VITE_API_URL` (default `http://localhost:5075`), `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`

### 2. Run with Docker Compose (Recommended)
From the repository root:

```bash
docker compose up --build
```

- Backend API: `http://localhost:5075`
- Frontend web app: `http://localhost:3000`

### 3. Run Without Docker

**Backend (.NET 10 API):**
Configure your backend env vars (or .NET user secrets in `crib-backend/Crib.Api`), then run:

```bash
cd crib-backend/Crib.Api
dotnet run
```

**Frontend (React + Vite):**
Create a `.env` file in `crib-frontend/crib-web` with `VITE_API_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY`, then run:

```bash
cd crib-frontend/crib-web
npm install
npm run dev
```
