
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { CdDisc, getCdSkin } from './cd'
import { Icon } from './Icon'
import '../styles/call-notifications.css'
import { createPortal } from 'react-dom'

type CallResponse = {
    people: string[]
}

type Notification = {
    id: string
    roomId: string
    roomName: string
    // Whose CD is in the player.
    personId: string
    message: string
    type: 'started' | 'joined' | 'active' | 'ended'
}

const POLL_INTERVAL = 6000

export function CallNotifications() {
    const { rooms, people, meId, demo, cdSkin } = useStore()
    const navigate = useNavigate()

    const [notification, setNotification] =
        useState<Notification | null>(null)

    const previousCalls = useRef<Map<string, Set<string>>>(new Map())
    const initialized = useRef(false)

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
                                personId: [...otherPeople][0],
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
                                personId: newlyJoined[0],
                                message: started
                                    ? `${names.join(', ')} started a call.`
                                    : `${names.join(', ')} joined the call.`,
                                type: started ? 'started' : 'joined'
                            }
                        }
                    }

                    previousCalls.current.set(room.id, otherPeople)

                    // The popup stays until it is closed, so it must not call a finished call live.
                    if (otherPeople.size === 0) {
                        setNotification(shown =>
                            shown?.roomId === room.id && shown.type !== 'ended'
                                ? { ...shown, type: 'ended', message: 'Everyone has left the call.' }
                                : shown
                        )
                    }
                }

                initialized.current = true

                if (latestNotification) {
                    setNotification(latestNotification)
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

            document.removeEventListener(
                'visibilitychange',
                handleVisibility
            )
        }
    }, [rooms, people, meId, demo])

    if (!notification) return null

    const { roomId, type } = notification
    const live = type !== 'ended'
    const skin = getCdSkin(cdSkin)

    function goTo(path: string) {
        navigate(`${path}${demo ? '?demo=1' : ''}`)
        setNotification(null)
    }

    // A small copy of the CD player, in whichever look the person picked for theirs.
    return createPortal(
        <div className="call-notification-container">
            <div
                key={notification.id}
                className={`cd-deck ${skin.className} call-notification${live ? ' is-live' : ''}`}
                style={skin.vars as CSSProperties}
                role="status"
                aria-live="polite"
            >
                <div className="call-notification-well" aria-hidden="true">
                    <CdDisc person={people[notification.personId]} size={72} spinning={live} />
                    <span className="call-notification-pin" />
                </div>

                <div className="call-notification-content">
                    <p className="call-notification-lcd">
                        <span className="call-notification-led" aria-hidden="true" />
                        <span className="call-notification-state">{live ? 'LIVE' : 'CALL ENDED'}</span>
                        <span className="call-notification-room">{notification.roomName}</span>
                    </p>

                    <p className="call-notification-message">{notification.message}</p>

                    <div className="call-notification-keys">
                        {live && (
                            <button
                                type="button"
                                className="call-notification-key is-join"
                                onClick={() => goTo(`/rooms/${roomId}/call`)}
                            >
                                <Icon name="phone" size={15} /> Join
                            </button>
                        )}
                        <button
                            type="button"
                            className="call-notification-key"
                            onClick={() => goTo(`/rooms/${roomId}`)}
                        >
                            Open room
                        </button>
                    </div>
                </div>

                <button
                    type="button"
                    className="call-notification-close"
                    aria-label="Dismiss notification"
                    onClick={() => setNotification(null)}
                >
                    <Icon name="close" size={16} />
                </button>
            </div>
        </div>,
        document.body
    )
}
