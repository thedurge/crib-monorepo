import { useEffect, useState } from 'react'

type Status = 'checking' | 'ok' | 'down'

const LABELS: Record<Status, string> = {
    checking: 'checking…',
    ok: 'connected',
    down: 'not reachable',
}

// Calls GET /healthz once and shows whether the API answered.
export function ApiStatus() {
    const [status, setStatus] = useState<Status>('checking')

    useEffect(() => {
        fetch(`${import.meta.env.VITE_API_URL}/healthz`)
            .then((response) => setStatus(response.ok ? 'ok' : 'down'))
            .catch(() => setStatus('down'))
    }, [])

    return (
        <p className="muted" aria-live="polite">
            API: {LABELS[status]}
        </p>
    )
}
