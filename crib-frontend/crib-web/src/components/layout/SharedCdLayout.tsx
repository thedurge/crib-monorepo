import type { ReactNode } from 'react'
import './layout.css'

export type SharedCdLayoutProps = {
    playerSlot: ReactNode
    children: ReactNode
    className?: string
}

/**
 * Shared layout that pins the universal CD player deck centred at the top
 * while only the bottom portion swaps and scrolls independently between
 * Memories and Rooms views.
 */
export function SharedCdLayout({ playerSlot, children, className }: SharedCdLayoutProps) {
    return (
        <div className={`shared-cd-layout${className ? ` ${className}` : ''}`}>
            <div className="shared-cd-player-dock">
                <div className="shared-cd-player-inner">{playerSlot}</div>
            </div>
            <div className="shared-cd-content">{children}</div>
        </div>
    )
}
