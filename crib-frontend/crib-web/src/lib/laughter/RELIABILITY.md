# In-Browser Laughter Detection (YAMNet) — Reliability Assessment

## 1. Bundle, Model Size, and Cold-Start Latency
- **Model weight size**: The TF.js YAMNet GraphModel is ~15 MB across its `model.json` and weight shards. Even with browser HTTP caching, the first detection on a fresh session incurs a noticeable download + WebGL shader compilation cold start (typically 1.5–4s on desktop, longer on mobile/low-end devices).
- **Optional dependency**: `@tensorflow/tfjs` is dynamically imported so the app bundle and build remain unaffected when TF.js is not installed or unavailable; callers receive `{ events: [], engine: 'unavailable', warning }` and playback/recording never crash.

## 2. Hosting & CORS Requirements
- **TFHub / Kaggle redirects**: Fetching `https://tfhub.dev/google/tfjs-model/yamnet/tfjs/1` directly from a browser frequently hits CORS or redirect issues depending on network/ad-blocker/CSP policies.
- **Production recommendation**: Self-host the converted TF.js `model.json` and weight shards on a same-origin path (e.g. `/models/yamnet/model.json`) or a CORS-enabled CDN, and pass that URL via `options.modelUrl`.

## 3. Acoustic Accuracy & Failure Modes
- **False positives**: YAMNet is trained on AudioSet (521 classes) with 0.96s windows and 0.48s hops. It can misclassify **coughing, throat clearing, rhythmic background music, applause, or overlapping crosstalk** as laughter/chuckle—especially at lower thresholds (< 0.30).
- **False negatives**: **Quiet chuckles, brief breathy exhales (< 0.4s), or laughter layered underneath loud speech** often score below the default `0.35` threshold and will be missed.
- **Temporal granularity**: Because YAMNet's hop is `0.48s` and window is `0.96s`, event boundaries are coarse (±0.25–0.5s), which is why `suppressLaughTokens` pads windows by `0.25s` by default.

## 4. Why Conservative Token Filtering Is Essential
- Because YAMNet timestamps are coarse and can overlap adjacent speech, `suppressLaughTokens` must **never** blindly hide all words inside a laughter window.
- In **Hinglish and multilingual speech**, many high-frequency real words look superficially similar to laugh syllables:
  - Hindi/Hinglish: `"haan"` / `"han"` (yes), `"ho"` (be/are)
  - English: `"hi"`, `"he's"`, `"her"`, `"here"`, `"him"`, `"his"`, `"hand"`, `"have"`, `"has"`, `"had"`, `"happy"`, `"hard"`, `"hat"`
- `filterTokens.ts` therefore restricts suppression to unmistakable laugh-filler vocalizations (`ah+`, `ha`/`haa`, repeated `haha+`, `hehe+`, `heh+`, `hihi+`, `hoho+`, `a+h+a+`, `uh+`, `kh+`) and preserves internal punctuation (such as apostrophes in `"he's"`).
