import type { ReactionEvent, ReactionKind } from '../../types'

export const YAMNET_SAMPLE_RATE = 16_000
export const YAMNET_WINDOW_SEC = 0.96
export const YAMNET_HOP_SEC = 0.48
export const DEFAULT_MERGE_GAP_SEC = 0.4
export const DEFAULT_LAUGHTER_THRESHOLD = 0.35
export const DEFAULT_YAMNET_MODEL_URL =
    'https://tfhub.dev/google/tfjs-model/yamnet/tfjs/1'

/**
 * YAMNet AudioSet class indices for laughter-related vocalizations.
 */
export const YAMNET_LAUGHTER_CLASSES: Readonly<
    Record<number, { name: string; kind: Extract<ReactionKind, 'laughter' | 'giggle' | 'chuckle'> }>
> = {
    13: { name: 'Laughter', kind: 'laughter' },
    14: { name: 'Baby laughter', kind: 'giggle' },
    15: { name: 'Giggle', kind: 'giggle' },
    16: { name: 'Snicker', kind: 'chuckle' },
    17: { name: 'Belly laugh', kind: 'laughter' },
    18: { name: 'Chuckle, chortle', kind: 'chuckle' },
}

const LAUGHTER_CLASS_INDICES = Object.keys(YAMNET_LAUGHTER_CLASSES).map(Number)

export type DetectLaughterOptions = {
    speakerId?: string
    threshold?: number
    modelUrl?: string
}

export type DetectLaughterResult = {
    events: ReactionEvent[]
    engine: 'yamnet' | 'unavailable'
    warning?: string
}

// Minimal structural types so this module compiles cleanly even when
// @tensorflow/tfjs is not installed in node_modules.
type TfTensor = {
    shape: number[]
    data: () => Promise<Float32Array | Int32Array | Uint8Array>
    dispose: () => void
}

type TfGraphModel = {
    predict: (input: TfTensor) => TfTensor | TfTensor[]
}

type TfjsModule = {
    ready?: () => Promise<void>
    tensor1d: (values: Float32Array) => TfTensor
    loadGraphModel: (
        url: string,
        options?: { fromTFHub?: boolean },
    ) => Promise<TfGraphModel>
    dispose: (tensors: unknown) => void
}

const modelCache = new Map<string, Promise<TfGraphModel>>()

async function loadTfjs(): Promise<TfjsModule> {
    // Dynamic specifier + @vite-ignore keeps tsc and Vite builds green
    // when @tensorflow/tfjs is not installed.
    const pkg = '@tensorflow/tfjs'
    const mod = (await import(/* @vite-ignore */ pkg)) as TfjsModule
    if (typeof mod.ready === 'function') {
        await mod.ready()
    }
    return mod
}

async function getYamnetModel(
    tf: TfjsModule,
    modelUrl: string,
): Promise<TfGraphModel> {
    let cached = modelCache.get(modelUrl)
    if (!cached) {
        const isTfHub = modelUrl.includes('tfhub.dev')
        cached = tf
            .loadGraphModel(modelUrl, isTfHub ? { fromTFHub: true } : undefined)
            .catch((err) => {
                modelCache.delete(modelUrl)
                throw err
            })
        modelCache.set(modelUrl, cached)
    }
    return cached
}

/**
 * Decodes a Blob or AudioBuffer and resamples it to 16 kHz mono Float32Array
 * using OfflineAudioContext.
 */
async function resampleTo16kMono(
    audio: Blob | AudioBuffer,
): Promise<{ samples: Float32Array; durationSec: number }> {
    if (typeof OfflineAudioContext === 'undefined') {
        throw new Error('OfflineAudioContext is not available in this environment.')
    }

    let sourceBuffer: AudioBuffer
    if (audio instanceof Blob) {
        const arrayBuffer = await audio.arrayBuffer()
        // Use a temporary OfflineAudioContext to decode without requiring a
        // hardware AudioContext gesture.
        const decoderCtx = new OfflineAudioContext(1, 1, YAMNET_SAMPLE_RATE)
        sourceBuffer = await decoderCtx.decodeAudioData(arrayBuffer)
    } else {
        sourceBuffer = audio
    }

    const durationSec = sourceBuffer.duration
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
        return { samples: new Float32Array(0), durationSec: 0 }
    }

    const targetLength = Math.max(1, Math.ceil(durationSec * YAMNET_SAMPLE_RATE))
    const offlineCtx = new OfflineAudioContext(1, targetLength, YAMNET_SAMPLE_RATE)
    const bufferSource = offlineCtx.createBufferSource()
    bufferSource.buffer = sourceBuffer
    bufferSource.connect(offlineCtx.destination)
    bufferSource.start(0)

    const rendered = await offlineCtx.startRendering()
    return {
        samples: new Float32Array(rendered.getChannelData(0)),
        durationSec,
    }
}

type FrameHit = {
    start: number
    end: number
    kind: Extract<ReactionKind, 'laughter' | 'giggle' | 'chuckle'>
    confidence: number
}

function mergeFrameHits(
    hits: FrameHit[],
    speakerId?: string,
    mergeGapSec = DEFAULT_MERGE_GAP_SEC,
): ReactionEvent[] {
    if (hits.length === 0) return []

    const merged: Array<{
        start: number
        end: number
        maxConfidence: number
        bestKind: FrameHit['kind']
    }> = []

    for (const hit of hits) {
        const prev = merged[merged.length - 1]
        if (prev && hit.start - prev.end <= mergeGapSec) {
            prev.end = Math.max(prev.end, hit.end)
            if (hit.confidence > prev.maxConfidence) {
                prev.maxConfidence = hit.confidence
                prev.bestKind = hit.kind
            }
        } else {
            merged.push({
                start: hit.start,
                end: hit.end,
                maxConfidence: hit.confidence,
                bestKind: hit.kind,
            })
        }
    }

    return merged.map((m, idx) => {
        const start = Math.round(m.start * 1000) / 1000
        const end = Math.round(m.end * 1000) / 1000
        return {
            id: `laugh-${Math.round(start * 1000)}-${Math.round(end * 1000)}-${idx}`,
            kind: m.bestKind,
            start,
            end,
            ...(speakerId ? { speakerId } : {}),
            confidence: Math.round(m.maxConfidence * 1000) / 1000,
            label: m.bestKind,
        }
    })
}

/**
 * Detects laughter events in an audio Blob or AudioBuffer using YAMNet in-browser.
 *
 * Gracefully degrades to `{ events: [], engine: 'unavailable', warning }` if
 * `@tensorflow/tfjs` is not installed, offline, blocked by CORS, or unsupported.
 */
export async function detectLaughter(
    audio: Blob | AudioBuffer,
    options: DetectLaughterOptions = {},
): Promise<DetectLaughterResult> {
    const threshold = options.threshold ?? DEFAULT_LAUGHTER_THRESHOLD
    const modelUrl = options.modelUrl ?? DEFAULT_YAMNET_MODEL_URL

    let tf: TfjsModule
    try {
        tf = await loadTfjs()
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return {
            events: [],
            engine: 'unavailable',
            warning: `TensorFlow.js (@tensorflow/tfjs) is unavailable: ${msg}`,
        }
    }

    let model: TfGraphModel
    try {
        model = await getYamnetModel(tf, modelUrl)
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return {
            events: [],
            engine: 'unavailable',
            warning: `Failed to load YAMNet model from ${modelUrl}: ${msg}`,
        }
    }

    let samples: Float32Array
    let durationSec: number
    try {
        const resampled = await resampleTo16kMono(audio)
        samples = resampled.samples
        durationSec = resampled.durationSec
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return {
            events: [],
            engine: 'unavailable',
            warning: `Audio resampling failed: ${msg}`,
        }
    }

    if (samples.length === 0 || durationSec <= 0) {
        return { events: [], engine: 'yamnet' }
    }

    let waveformTensor: TfTensor | undefined
    let outputs: TfTensor | TfTensor[] | undefined
    try {
        waveformTensor = tf.tensor1d(samples)
        outputs = model.predict(waveformTensor)
        const scoresTensor = Array.isArray(outputs) ? outputs[0] : outputs
        const [numFrames = 0, numClasses = 521] = scoresTensor.shape
        const scores = await scoresTensor.data()

        const hits: FrameHit[] = []
        for (let frameIdx = 0; frameIdx < numFrames; frameIdx++) {
            const offset = frameIdx * numClasses
            let bestScore = 0
            let bestKind: FrameHit['kind'] = 'laughter'

            for (const classIdx of LAUGHTER_CLASS_INDICES) {
                if (classIdx >= numClasses) continue
                const score = scores[offset + classIdx] ?? 0
                if (score > bestScore) {
                    bestScore = score
                    bestKind = YAMNET_LAUGHTER_CLASSES[classIdx].kind
                }
            }

            if (bestScore >= threshold) {
                const start = frameIdx * YAMNET_HOP_SEC
                const end = Math.min(durationSec, start + YAMNET_WINDOW_SEC)
                hits.push({
                    start,
                    end,
                    kind: bestKind,
                    confidence: bestScore,
                })
            }
        }

        const events = mergeFrameHits(hits, options.speakerId)
        return { events, engine: 'yamnet' }
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return {
            events: [],
            engine: 'unavailable',
            warning: `YAMNet inference failed: ${msg}`,
        }
    } finally {
        if (waveformTensor) waveformTensor.dispose()
        if (outputs) tf.dispose(outputs)
    }
}
