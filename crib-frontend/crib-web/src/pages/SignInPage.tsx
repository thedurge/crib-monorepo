import { useState } from 'react'
import { ApiStatus } from '../components/ApiStatus'
import { supabase } from '../lib/supabase'

export default function SignInPage() {
    const [mode, setMode] = useState<'signin' | 'signup'>('signin')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [message, setMessage] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    async function submit() {
        setBusy(true)
        setMessage(null)

        if (mode === 'signup') {
            const { data, error } = await supabase.auth.signUp({ email, password })
            if (error) {
                setMessage(error.message)
            } else if (!data.session) {
                setMessage(
                    'Account created, but Supabase wants the email confirmed first. ' +
                    'Turn off "Confirm email" in your Supabase project, then sign in.',
                )
            }
        } else {
            const { error } = await supabase.auth.signInWithPassword({ email, password })
            if (error) setMessage(error.message)
        }

        // On success there is nothing to do here: App.tsx hears about the new session and swaps the screen.
        setBusy(false)
    }

    return (
        <main className="page narrow">
            <h1>Crib</h1>
            <p className="muted">Keep your circle close.</p>

            <form
                className="card stack"
                onSubmit={(event) => {
                    event.preventDefault()
                    void submit()
                }}
            >
                <label>
                    Email
                    <input
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        autoComplete="email"
                        required
                    />
                </label>
                <label>
                    Password
                    <input
                        type="password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        minLength={6}
                        required
                    />
                </label>
                {message && (
                    <p className="error" role="alert">
                        {message}
                    </p>
                )}
                <button type="submit" disabled={busy}>
                    {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}
                </button>
            </form>

            <button
                type="button"
                className="link"
                onClick={() => setMode(mode === 'signup' ? 'signin' : 'signup')}
            >
                {mode === 'signup' ? 'I already have an account' : 'I need an account'}
            </button>

            <ApiStatus />
        </main>
    )
}
