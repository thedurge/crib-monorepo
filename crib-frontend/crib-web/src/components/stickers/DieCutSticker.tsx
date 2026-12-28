import type { DragEvent, MouseEvent, PointerEvent } from 'react'
import { Avatar } from '../Avatar'
import type { Person } from '../../types'
import './stickers.css'

export type DieCutStickerProps = {
    displayText: string
    type?: 'phrase' | 'laugh'
    accentColor?: string | null
    speaker?: Person
    size?: 'sm' | 'md' | 'lg'
    interactive?: boolean
    draggable?: boolean
    isMine?: boolean
    playing?: boolean
    onClick?: (e: MouseEvent<HTMLDivElement>) => void
    onRemove?: () => void
    onDragStart?: (e: DragEvent<HTMLDivElement>) => void
    onPointerDown?: (e: PointerEvent<HTMLDivElement>) => void
    className?: string
}

export function DieCutSticker({
    displayText,
    type = 'phrase',
    accentColor,
    speaker,
    size = 'md',
    interactive = true,
    draggable = false,
    isMine = false,
    playing = false,
    onClick,
    onRemove,
    onDragStart,
    onPointerDown,
    className = '',
}: DieCutStickerProps) {
    const ringColor = accentColor || speaker?.bubble?.fill || '#2e7d5b'
    const avatarSize = size === 'sm' ? 10 : size === 'lg' ? 28 : 24

    return (
        <div
            role={interactive ? 'button' : undefined}
            tabIndex={interactive ? 0 : undefined}
            draggable={false}
            onClick={interactive ? onClick : undefined}
            onKeyDown={
                interactive
                    ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              onClick?.(e as unknown as MouseEvent<HTMLDivElement>)
                          }
                      }
                    : undefined
            }
            onDragStart={(e) => {
                if (onDragStart) onDragStart(e)
                else e.preventDefault()
            }}
            onPointerDown={onPointerDown}
            aria-label={interactive ? `Play sticker: ${displayText}` : undefined}
            style={{ ['--sticker-accent' as string]: ringColor }}
            className={[
                'die-cut-sticker',
                `die-cut-sticker--${size}`,
                interactive ? 'is-interactive' : '',
                draggable ? 'is-draggable' : '',
                isMine ? 'is-mine' : '',
                playing ? 'is-playing' : '',
                className,
            ]
                .filter(Boolean)
                .join(' ')}
        >
            <span className="die-cut-sticker-ring" aria-hidden="true">
                {speaker ? (
                    <Avatar person={speaker} size={avatarSize} />
                ) : (
                    <span
                        style={{
                            width: avatarSize,
                            height: avatarSize,
                            borderRadius: '50%',
                            background: '#dfe8da',
                            display: 'inline-block',
                        }}
                    />
                )}
            </span>
            <span className="die-cut-sticker-text" title={displayText}>
                {displayText}
            </span>
            {type === 'laugh' && size !== 'sm' && (
                <span className="die-cut-sticker-kind" aria-hidden="true">
                    ✦
                </span>
            )}
            {isMine && onRemove && (
                <button
                    type="button"
                    className="die-cut-sticker-remove"
                    aria-label={`Remove your sticker ${displayText}`}
                    onClick={(e) => {
                        e.stopPropagation()
                        onRemove()
                    }}
                >
                    ×
                </button>
            )}
        </div>
    )
}
