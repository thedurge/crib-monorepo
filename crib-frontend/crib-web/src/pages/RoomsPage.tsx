import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, errorMessage } from '../lib/api'
import { LANGUAGES } from '../lib/languages'
import { supabase } from '../lib/supabase'
import type { Profile, RoomSummary } from '../types'

export default function RoomsPage() {
    const navigate = useNavigate()
    const [profile, setProfile] = useState<Profile | null>(null)
    const [rooms, setRooms] = useState<RoomSummary[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [newRoomName, setNewRoomName] = useState('')
    const [inviteCode, setInviteCode] = useState('')
    const [busy, setBusy] = useState(false)

    // Runs once when the page opens: load my profile, then my rooms.
    useEffect(() => {
        let ignore = false

        async function load() {
            try {
                const me = await api<Profile>('/api/me')
                const myRooms = await api<RoomSummary[]>('/api/rooms')
                if (!ignore) {
                    setProfile(me)
                    setRooms(myRooms)
                }
            } catch (err) {
                if (!ignore) setError(errorMessage(err))
            }
        }

        void load()
        return () => {
            ignore = true
        }
    }, [])

    async function createRoom() {
        setBusy(true)
        setError(null)
        try {
            const room = await api<RoomSummary>('/api/rooms', {
                method: 'POST',
                body: { name: newRoomName },
            })
            navigate(`/rooms/${room.id}`)
        } catch (err) {
            setError(errorMessage(err))
            setBusy(false)
        }
    }

    async function joinRoom() {
        setBusy(true)
        setError(null)
        try {
            const code = encodeURIComponent(inviteCode.trim())
            const room = await api<RoomSummary>(`/api/invites/${code}/accept`, { method: 'POST' })
            navigate(`/rooms/${room.id}`)
        } catch (err) {
            setError(errorMessage(err))
            setBusy(false)
        }
    }

    async function changeLanguage(preferredLang: string) {
        if (!profile) return
        setError(null)
        try {
            const updated = await api<Profile>('/api/me', {
                method: 'PUT',
                body: { displayName: profile.displayName, preferredLang },
            })
            setProfile(updated)
        } catch (err) {
            setError(errorMessage(err))
        }
    }

    return (
        <main className="page">
            <header className="row between">
                <h1>Your rooms</h1>
                <button type="button" className="link" onClick={() => void supabase.auth.signOut()}>
                    Sign out
                </button>
            </header>

            {error && (
                <p className="error" role="alert">
                    {error}
                </p>
            )}

            {profile && (
                <section className="card row between">
                    <span>Hi, {profile.displayName}</span>
                    <label className="row">
                        I read in
                        <select
                            value={profile.preferredLang}
                            onChange={(event) => void changeLanguage(event.target.value)}
                        >
                            {LANGUAGES.map((language) => (
                                <option key={language.code} value={language.code}>
                                    {language.name}
                                </option>
                            ))}
                        </select>
                    </label>
                </section>
            )}

            <section className="stack">
                {rooms === null && !error && <p className="muted">Loading rooms…</p>}
                {rooms?.length === 0 && (
                    <p className="muted">No rooms yet. Create one below, or join with a code.</p>
                )}
                {rooms?.map((room) => (
                    <Link key={room.id} to={`/rooms/${room.id}`} className="card room-tile">
                        <strong>{room.name}</strong>
                        <span className="muted">
                            {room.memberCount} {room.memberCount === 1 ? 'member' : 'members'}
                        </span>
                    </Link>
                ))}
            </section>

            <form
                className="card stack"
                onSubmit={(event) => {
                    event.preventDefault()
                    void createRoom()
                }}
            >
                <label>
                    Create a room
                    <input
                        value={newRoomName}
                        onChange={(event) => setNewRoomName(event.target.value)}
                        placeholder="Family, college friends…"
                        maxLength={80}
                        required
                    />
                </label>
                <button type="submit" disabled={busy}>
                    Create
                </button>
            </form>

            <form
                className="card stack"
                onSubmit={(event) => {
                    event.preventDefault()
                    void joinRoom()
                }}
            >
                <label>
                    Join with a code
                    <input
                        value={inviteCode}
                        onChange={(event) => setInviteCode(event.target.value)}
                        placeholder="8-character code"
                        maxLength={12}
                        required
                    />
                </label>
                <button type="submit" disabled={busy}>
                    Join
                </button>
            </form>
        </main>
    )
}
