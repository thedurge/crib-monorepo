import { Button } from '@progress/kendo-react-buttons'
import { Input } from '@progress/kendo-react-inputs'
import { Label } from '@progress/kendo-react-labels'
import { useState } from 'react'
import { CdDisc } from '../components/cd'
import { SignInCds } from '../components/SignInCds'
import { supabase, supabaseConfigured } from '../lib/supabase'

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
        <main className="signin">
            <div className="signin-side">
                <CdDisc size={420} className="signin-disc" />
                <div className="signin-form">
                    <span className="wordmark">crib</span>
                    <h1>Hear from your people.</h1>
                    <p>Voice notes and calls for family, in whatever language each of you speaks.</p>

                    <form
                        onSubmit={(event) => {
                            event.preventDefault()
                            void submit()
                        }}
                    >
                        <Label editorId="email">Email</Label>
                        <Input
                            id="email"
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.value)}
                            validityStyles={false}
                            autoComplete="email"
                            required
                        />
                        <Label editorId="password">Password</Label>
                        <Input
                            id="password"
                            type="password"
                            value={password}
                            onChange={(event) => setPassword(event.value)}
                            validityStyles={false}
                            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                            minLength={6}
                            required
                        />
                        {message && <p className="error" role="alert">{message}</p>}
                        {!supabaseConfigured && <p className="hint">Signing in needs the Supabase keys in .env.</p>}
                        <Button type="submit" className="button" disabled={busy || !supabaseConfigured}>
                            {busy ? 'Please wait' : mode === 'signup' ? 'Create account' : 'Sign in'}
                        </Button>
                    </form>

                    <Button type="button" className="text-button" onClick={() => setMode(mode === 'signup' ? 'signin' : 'signup')}>
                        {mode === 'signup' ? 'I already have an account' : 'I need an account'}
                    </Button>
                </div>
            </div>
            {/* After the form, so the Tab key reaches the email box first. */}
            <SignInCds />
        </main>
    )
}
