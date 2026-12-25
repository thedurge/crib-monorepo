import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, errorMessage } from '../lib/api'
import { languageName } from '../lib/languages'
import type { Invite, RoomDetail } from '../types'

export default function RoomPage() {
    // The ":roomId" part of the address, as set up in App.tsx.
    const { roomId } = useParams()
    const [room, setRoom] = useState<RoomDetail | null>(null)
    const [invite, setInvite] = useState<Invite | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        let ignore = false

        api<RoomDetail>(`/api/rooms/${roomId}`)
            .then((data) => {
                if (!ignore) setRoom(data)
            })
            .catch((err: unknown) => {
                if (!ignore) setError(errorMessage(err))
            })

        return () => {
            ignore = true
        }
    }, [roomId])

    async function createInvite() {
        setBusy(true)
        setError(null)
        try {
            setInvite(await api<Invite>(`/api/rooms/${roomId}/invites`, { method: 'POST' }))
        } catch (err) {
            setError(errorMessage(err))
        }
        setBusy(false)
    }

    return (
        <main className="page">
            <Link to="/" className="link">
                ← All rooms
            </Link>

            {error && (
                <p className="error" role="alert">
                    {error}
                </p>
            )}
            {!room && !error && <p className="muted">Loading room…</p>}

            {room && (
                <>
                    <h1>{room.name}</h1>

                    <section className="card stack">
                        <h2>Members</h2>
                        <ul className="members">
                            {room.members.map((member) => (
                                <li key={member.userId} className="row between">
                                    <span>{member.displayName}</span>
                                    <span className="muted">{languageName(member.preferredLang)}</span>
                                </li>
                            ))}
                        </ul>

                        <button type="button" onClick={() => void createInvite()} disabled={busy}>
                            Invite someone
                        </button>
                        {invite && (
                            <p aria-live="polite">
                                Share this code: <strong className="code">{invite.code}</strong>
                                <br />
                                <span className="muted">It works for 7 days.</span>
                            </p>
                        )}
                    </section>

                    <section className="card muted">
                        Voice notes will appear here. That is the next step.
                    </section>
                </>
            )}
        </main>
    )
}
