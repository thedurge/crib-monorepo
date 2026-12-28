import { Button } from '@progress/kendo-react-buttons'
import { useEffect, useRef, useState } from 'react'
import { errorMessage } from '../lib/api'
import { clock, dayLabel, timeOfDay } from '../lib/format'
import {
    clearCachedRoomSearch,
    getCachedRoomSearch,
    searchRoomApi,
    setCachedRoomSearch,
    type RoomSearchResult,
} from '../lib/roomSearch'
import type { Person, Room } from '../types'
import { CdCase } from './cd'
import { Icon } from './Icon'

type Props = {
    room: Room
    people: Record<string, Person>
    meId: string
    onClose: () => void
    onSelectResult: (result: RoomSearchResult) => void
}

const DEBOUNCE_MS = 350

function renderHighlightedSnippet(snippet: string, phrases: string[]) {
    const clean = phrases
        .map((p) => p.trim())
        .filter((p) => p.length > 0)
        .sort((a, b) => b.length - a.length)

    if (clean.length === 0) return snippet

    const escaped = clean.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    const regex = new RegExp(`(${escaped.join('|')})`, 'gi')
    const parts = snippet.split(regex)

    return parts.map((part, idx) => {
        const isMatch = clean.some((p) => p.toLowerCase() === part.toLowerCase())
        return isMatch ? (
            <mark key={idx} className="search-highlight">
                {part}
            </mark>
        ) : (
            <span key={idx}>{part}</span>
        )
    })
}

export function RoomSearchPanel({ room, people, meId, onClose, onSelectResult }: Props) {
    const cached = getCachedRoomSearch(room.id)
    const [query, setQuery] = useState(cached?.query ?? '')
    const [results, setResults] = useState<RoomSearchResult[]>(cached?.results ?? [])
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [hasSearched, setHasSearched] = useState(Boolean(cached))
    const inputRef = useRef<HTMLInputElement>(null)
    const seqRef = useRef(0)
    const skipInitialFetchRef = useRef(Boolean(cached && cached.query.trim().length >= 2))

    useEffect(() => {
        inputRef.current?.focus()
    }, [])

    useEffect(() => {
        const trimmed = query.trim()

        if (trimmed.length < 2) {
            seqRef.current++
            setLoading(false)
            setError(null)
            if (trimmed.length === 0) {
                setResults([])
                setHasSearched(false)
                clearCachedRoomSearch(room.id)
            }
            return
        }

        if (skipInitialFetchRef.current) {
            skipInitialFetchRef.current = false
            return
        }

        const seq = ++seqRef.current
        const timer = window.setTimeout(async () => {
            setLoading(true)
            setError(null)
            try {
                const res = await searchRoomApi(room.id, trimmed)
                if (seq !== seqRef.current) return
                setResults(res.results)
                setHasSearched(true)
                setCachedRoomSearch(room.id, trimmed, res.results)
            } catch (err) {
                if (seq !== seqRef.current) return
                setError(errorMessage(err))
                setHasSearched(true)
            } finally {
                if (seq === seqRef.current) setLoading(false)
            }
        }, DEBOUNCE_MS)

        return () => window.clearTimeout(timer)
    }, [query, room.id])

    function handleClear() {
        setQuery('')
        setResults([])
        setHasSearched(false)
        setError(null)
        clearCachedRoomSearch(room.id)
        inputRef.current?.focus()
    }

    return (
        <section className="room-search-panel" aria-label={`Search in ${room.name}`}>
            <div className="room-search-bar">
                <span className="room-search-icon" aria-hidden="true">
                    <Icon name="search" size={18} />
                </span>
                <input
                    ref={inputRef}
                    type="text"
                    className="room-search-input"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search voice notes & memories in any language…"
                    aria-label="Search voice notes and memories"
                />
                {query.length > 0 && (
                    <Button
                        type="button"
                        className="room-search-clear"
                        onClick={handleClear}
                        aria-label="Clear search"
                    >
                        <Icon name="close" size={16} />
                    </Button>
                )}
                <Button
                    type="button"
                    className="text-button room-search-cancel"
                    onClick={onClose}
                >
                    Done
                </Button>
            </div>

            <div className="room-search-body">
                {loading && (
                    <p className="room-search-status" role="status">
                        Searching voice notes &amp; memories…
                    </p>
                )}

                {!loading && error && (
                    <p className="room-search-status error" role="alert">
                        {error}
                    </p>
                )}

                {!loading && !error && !hasSearched && (
                    <p className="room-search-status">
                        Type at least 2 characters to search across voice notes and shared memories in any language.
                    </p>
                )}

                {!loading && !error && hasSearched && results.length === 0 && (
                    <p className="room-search-status">
                        No matching voice notes or memories found for &ldquo;{query.trim()}&rdquo;.
                    </p>
                )}

                {results.length > 0 && (
                    <ul className="room-search-results">
                        {results.map((item) => {
                            const sender = people[item.senderId]
                            const day = dayLabel(item.createdAt)
                            const when = day === 'Today' ? timeOfDay(item.createdAt) : day
                            const isMemory = item.kind === 'memory'

                            return (
                                <li key={`${item.kind}-${item.id}`} className="room-search-row">
                                    <div
                                        role="button"
                                        tabIndex={0}
                                        className="room-search-row-btn"
                                        onClick={() => onSelectResult(item)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault()
                                                onSelectResult(item)
                                            }
                                        }}
                                    >
                                        <div className="room-search-cd" aria-hidden="true">
                                            {isMemory ? (
                                                <CdCase
                                                    variant="memory"
                                                    tagline={item.title ?? 'Memory'}
                                                    room={room}
                                                    people={people}
                                                    meId={meId}
                                                    createdAt={item.createdAt}
                                                    badge={clock(item.durationSec)}
                                                    discSize={68}
                                                />
                                            ) : (
                                                <CdCase
                                                    variant="voice-note"
                                                    sender={sender}
                                                    createdAt={item.createdAt}
                                                    badge={clock(item.durationSec)}
                                                    discSize={68}
                                                />
                                            )}
                                        </div>

                                        <div className="room-search-meta">
                                            <div className="room-search-meta-top">
                                                <span className="room-search-sender">
                                                    {isMemory ? item.title || 'Shared memory' : sender?.name ?? 'Someone'}
                                                </span>
                                                {isMemory && <span className="room-search-kind-pill">Memory</span>}
                                                <span className="room-search-when">{when}</span>
                                            </div>
                                            <p className="room-search-snippet">
                                                {renderHighlightedSnippet(item.snippet, item.matchedPhrases)}
                                            </p>
                                        </div>
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                )}
            </div>
        </section>
    )
}
