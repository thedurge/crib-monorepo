import { useEffect, useRef } from 'react'
import type { Person } from '../../types'
import { CdDisc } from '../cd'

type Props = { person: Person; speaking: boolean; muted: boolean; label: string; size?: number }

const FULL_SPEED = 85 // degrees per second, like a CD playing

/** A participant as a CD disc: glows in their bubble colour and spins up/down smoothly while they speak. */
export function ParticipantDisc({ person, speaking, muted, label, size = 150 }: Props) {
    const spinner = useRef<HTMLDivElement>(null)
    const speakingRef = useRef(speaking)
    speakingRef.current = speaking
    const angle = useRef(0)
    const speed = useRef(0)

    useEffect(() => {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (reduced) return
        let frame = 0
        let last = performance.now()
        const tick = (now: number) => {
            const dt = Math.min(0.1, (now - last) / 1000)
            last = now
            const target = speakingRef.current ? FULL_SPEED : 0
            speed.current += (target - speed.current) * Math.min(1, dt * 2.5)
            if (Math.abs(speed.current) < 0.05 && target === 0) speed.current = 0
            angle.current = (angle.current + speed.current * dt) % 360
            if (spinner.current) spinner.current.style.transform = `rotate(${angle.current}deg)`
            frame = requestAnimationFrame(tick)
        }
        frame = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(frame)
    }, [])

    const glow = person.bubble?.fill ?? '#ffc247'
    return (
        <li className={`call-person${speaking ? ' speaking' : ''}`} style={{ ['--glow' as string]: glow }}>
            <span className="call-disc" style={{ width: size, height: size }}>
                <span className="call-disc-spin" ref={spinner}>
                    <CdDisc person={person} size={size} />
                </span>
                {muted && (
                    <span className="call-muted-badge" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 4l16 16M9 9v2a3 3 0 0 0 5 2M15 9V6a3 3 0 0 0-6 0M5 11a7 7 0 0 0 11 5M19 11a7 7 0 0 1-.5 2.6M12 18v3" /></svg>
                    </span>
                )}
            </span>
            <span className="call-name">{label}{muted && <span className="sr-only"> (muted)</span>}</span>
        </li>
    )
}
