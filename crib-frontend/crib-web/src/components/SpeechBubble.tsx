import type { ReactNode } from 'react'
import { bubbleVars } from '../lib/bubbles'
import type { BubbleStyle } from '../types'

export function SpeechBubble({ style, children }: { style: BubbleStyle; children: ReactNode }) {
    return (
        <div className={`speech pattern-${style.pattern}`} style={bubbleVars(style)}>
            <svg className="speech-tail" viewBox="0 0 30 34" aria-hidden="true">
                <path d="M30 2C22 14 12 20 0 22c10 6 21 7 30 5z" fill="var(--fill)" />
            </svg>
            {children}
        </div>
    )
}
