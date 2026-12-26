import { useEffect, useState } from 'react'
import { api } from './api'

const EVERY_MS = 6000

// The ids of the people on this room's call. Keeps asking while the room is on screen.
export function useWhoIsOnCall(roomId: string | undefined): string[] {
    const [call, setCall] = useState<{ roomId?: string; people: string[] }>({ people: [] })

    useEffect(() => {
        if (!roomId) return
        let gone = false

        async function ask() {
            if (document.hidden) return
            try {
                const { people } = await api<{ people: string[] }>(`/api/rooms/${roomId}/call`)
                if (!gone) setCall({ roomId, people })
            } catch {
                // The Call button works without this, and we ask again soon.
            }
        }

        void ask()
        const timer = setInterval(() => void ask(), EVERY_MS)
        document.addEventListener('visibilitychange', ask)
        return () => {
            gone = true
            clearInterval(timer)
            document.removeEventListener('visibilitychange', ask)
        }
    }, [roomId])

    // Just after switching rooms, the last answer is still about the other one.
    return call.roomId === roomId ? call.people : []
}
