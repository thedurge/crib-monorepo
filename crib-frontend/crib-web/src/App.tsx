// import { useEffect, useState } from 'react'
// import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
// import type { Session } from '@supabase/supabase-js'
// import { supabase } from './lib/supabase'
// import RoomPage from './pages/RoomPage'
// import RoomsPage from './pages/RoomsPage'
// import SignInPage from './pages/SignInPage'

export default function App() {
    // const [session, setSession] = useState<Session | null>(null)
    // const [loading, setLoading] = useState(true)

    // useEffect(() => {
    //     // Is someone already signed in from an earlier visit?
    //     void supabase.auth.getSession().then(({ data }) => {
    //         setSession(data.session)
    //         setLoading(false)
    //     })

    //     // Keep listening: this fires on sign-in, sign-out and token refresh.
    //     const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
    //         setSession(newSession)
    //     })

    //     return () => data.subscription.unsubscribe()
    // }, [])

    // if (loading) return <p className="page muted">Loading…</p>
    // if (!session) return <SignInPage />

    // return (
    //     <BrowserRouter>
    //         <Routes>
    //             <Route path="/" element={<RoomsPage />} />
    //             <Route path="/rooms/:roomId" element={<RoomPage />} />
    //             <Route path="*" element={<Navigate to="/" replace />} />
    //         </Routes>
    //     </BrowserRouter>
    // )
    return (
        <div style={{ padding: '40px', textAlign: 'center' }}>
            <h1>Welcome to Crib 🏠</h1>
            <p>Application is running successfully!</p>
            <p>Supabase integration coming soon...</p>
        </div>
    )
}
