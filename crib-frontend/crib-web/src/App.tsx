import { Button } from '@progress/kendo-react-buttons'
import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { Shell } from './components/Shell'
import { errorMessage } from './lib/api'
import { clearLive, leave, startDemo, startLive, useStore } from './lib/store'
import { supabase, supabaseConfigured } from './lib/supabase'
import CallPage from './pages/CallPage'
import MemoriesPage from './pages/MemoriesPage'
import RoomPage from './pages/RoomPage'
import RoomsPage from './pages/RoomsPage'
import SignInPage from './pages/SignInPage'
import YouPage from './pages/YouPage'

export default function App() {
    const { ready } = useStore()
    const [userId, setUserId] = useState<string | null>(null)
    const [checking, setChecking] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [attempt, setAttempt] = useState(0)

    const isDemo =
        import.meta.env.VITE_DEMO === '1' ||
        (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === '1')

    useEffect(() => {
        if (isDemo) {
            startDemo()
            setChecking(false)
            return
        }

        if (!supabaseConfigured) {
            setChecking(false)
            return
        }

        // Is someone already signed in from an earlier visit?
        void supabase.auth
            .getSession()
            .then(({ data }) => setUserId(data.session?.user.id ?? null))
            .finally(() => setChecking(false))

        // Keep listening: this fires on sign-in, sign-out and token refresh.
        const { data } = supabase.auth.onAuthStateChange((_event, session) => {
            setUserId(session?.user.id ?? null)
            if (!session) clearLive()
        })
        return () => data.subscription.unsubscribe()
    }, [isDemo])

    useEffect(() => {
        if (isDemo || !userId || ready) return
        setError(null)
        startLive().catch((err: unknown) => setError(errorMessage(err)))
    }, [isDemo, userId, ready, attempt])

    if (!ready) {
        if (checking) return <p className="splash">Opening Crib</p>
        if (!userId) return <SignInPage />
        if (!error) return <p className="splash">Finding your people</p>
        return (
            <div className="splash" role="alert">
                <p>We couldn't load your rooms. {error}</p>
                <Button type="button" className="button" onClick={() => setAttempt(attempt + 1)}>Try again</Button>
                <Button type="button" className="text-button" onClick={() => void leave()}>Sign out</Button>
            </div>
        )
    }

    return (
        <BrowserRouter>
            <Routes>
                <Route element={<Shell />}>
                    <Route path="/" element={<MemoriesPage />} />
                    <Route path="/rooms" element={<RoomsPage />}>
                        <Route path=":roomId" element={<RoomPage />} />
                    </Route>
                    <Route path="/rooms/:roomId/call" element={<CallPage />} />
                    <Route path="/you" element={<YouPage />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
            </Routes>
        </BrowserRouter>
    )
}
