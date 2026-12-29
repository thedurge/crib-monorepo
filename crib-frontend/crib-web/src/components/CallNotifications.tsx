
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import '../styles/call-notifications.css'
import { createPortal } from 'react-dom'

type CallResponse = {
    people: string[]
}

type Notification = {
    id: string
    roomId: string
    roomName: string
    message: string
    type: 'started' | 'joined' | 'active'
}

const POLL_INTERVAL = 6000
const NOTIFICATION_DURATION = 7000

export function CallNotifications() {
    const { rooms, people, meId, demo } = useStore()
    const navigate = useNavigate()

    const [notification, setNotification] =
        useState<Notification | null>(null)

    const previousCalls = useRef<Map<string, Set<string>>>(new Map())
    const initialized = useRef(false)
    const notificationTimer = useRef<number | null>(null)

    useEffect(() => {
        // No real API calls in demo mode.
        if (demo || rooms.length === 0) return

        let cancelled = false
        let timer: number | undefined

        async function checkCalls() {
            if (document.hidden) {
                scheduleNext()
                return
            }

            try {
                const results = await Promise.allSettled(
                    rooms.map(async room => {
                        const response = await api<CallResponse>(
                            `/api/rooms/${room.id}/call`
                        )

                        return {
                            room,
                            people: response.people ?? []
                        }
                    })
                )

                if (cancelled) return

                let latestNotification: Notification | null = null

                for (const result of results) {
                    if (result.status !== 'fulfilled') continue

                    const { room, people: currentPeople } = result.value

                    // Exclude the current signed-in user.
                    const otherPeople = new Set(
                        currentPeople.filter(id => id !== meId)
                    )

                    const previous = previousCalls.current.get(room.id)

                    // First check: show an already-running call.
                    if (!initialized.current) {
                        if (otherPeople.size > 0) {
                            const names = [...otherPeople].map(
                                id => people[id]?.name ?? 'Someone'
                            )

                            latestNotification = {
                                id: `${room.id}-${Date.now()}`,
                                roomId: room.id,
                                roomName: room.name,
                                message: `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'
                                    } already on a call.`,
                                type: 'active'
                            }
                        }
                    } else {
                        // Find participants who weren't there previously.
                        const newlyJoined = [...otherPeople].filter(
                            id => !previous?.has(id)
                        )

                        if (newlyJoined.length > 0) {
                            const names = newlyJoined.map(
                                id => people[id]?.name ?? 'Someone'
                            )

                            const started = !previous || previous.size === 0

                            latestNotification = {
                                id: `${room.id}-${Date.now()}`,
                                roomId: room.id,
                                roomName: room.name,
                                message: started
                                    ? `${names.join(', ')} started a call.`
                                    : `${names.join(', ')} joined the call.`,
                                type: started ? 'started' : 'joined'
                            }
                        }
                    }

                    previousCalls.current.set(room.id, otherPeople)
                }

                initialized.current = true

                if (latestNotification) {
                    setNotification(latestNotification)

                    if (notificationTimer.current !== null) {
                        window.clearTimeout(notificationTimer.current)
                    }

                    notificationTimer.current = window.setTimeout(
                        () => setNotification(null),
                        NOTIFICATION_DURATION
                    )
                }
            } catch (error) {
                console.error('Call notification check failed:', error)
            }

            scheduleNext()
        }

        function scheduleNext() {
            if (cancelled) return

            timer = window.setTimeout(
                checkCalls,
                POLL_INTERVAL
            )
        }

        // Check immediately when the component mounts.
        void checkCalls()

        const handleVisibility = () => {
            if (!document.hidden) {
                if (timer !== undefined) {
                    window.clearTimeout(timer)
                }

                void checkCalls()
            }
        }

        document.addEventListener(
            'visibilitychange',
            handleVisibility
        )

        return () => {
            cancelled = true

            if (timer !== undefined) {
                window.clearTimeout(timer)
            }

            if (notificationTimer.current !== null) {
                window.clearTimeout(notificationTimer.current)
            }

            document.removeEventListener(
                'visibilitychange',
                handleVisibility
            )
        }
    }, [rooms, people, meId, demo])

    if (!notification) return null

    function openRoom() {
        if (!notification) return

        navigate(
            `/rooms/${notification.roomId}${demo ? '?demo=1' : ''}`
        )

        setNotification(null)
    }

    return createPortal(
        <div className="call-notification-container">
            <div
                key={notification.id}
                className="call-notification"
                role="status"
                aria-live="polite"
            >
                <div className="call-notification-icon">
                    <span className="call-notification-pulse" />
                    <span aria-hidden="true">☎</span>
                </div>

                <div className="call-notification-content">
                    <div className="call-notification-heading">
                        <strong>
                            {notification.type === 'started'
                                ? 'Call started'
                                : notification.type === 'joined'
                                    ? 'Someone joined'
                                    : 'Call in progress'}
                        </strong>
                        <span className="call-live-indicator">LIVE</span>
                    </div>

                    <p>{notification.message}</p>

                    <span className="call-notification-room">
                        {notification.roomName}
                    </span>

                    <button
                        type="button"
                        className="call-notification-open"
                        onClick={openRoom}
                    >
                        Open room →
                    </button>
                </div>

                <button
                    type="button"
                    className="call-notification-close"
                    aria-label="Dismiss notification"
                    onClick={() => setNotification(null)}
                >
                    ×
                </button>
            </div>
        </div>,
        document.body
    )
}
