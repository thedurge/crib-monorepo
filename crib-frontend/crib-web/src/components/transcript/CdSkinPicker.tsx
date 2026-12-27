import type { CdPlayerSkinId } from '../../types'
import './transcript.css'

export type CdSkinMeta = {
    id: CdPlayerSkinId
    name: string
    tagline: string
}

export const CD_PLAYER_SKINS: CdSkinMeta[] = [
    {
        id: 'silver-walkman',
        name: 'Silver Walkman',
        tagline: 'Brushed alloy classic',
    },
    {
        id: 'translucent-y2k',
        name: 'Translucent Y2K',
        tagline: 'Frosted atomic shell',
    },
    {
        id: 'matte-obsidian',
        name: 'Matte Obsidian',
        tagline: 'Stealth studio deck',
    },
    {
        id: 'warm-vinyl',
        name: 'Warm Vinyl',
        tagline: 'Walnut & brass hi-fi',
    },
    {
        id: 'mint-pop',
        name: 'Mint Pop',
        tagline: 'Pastel cassette glow',
    },
]

export type CdSkinPickerProps = {
    value: CdPlayerSkinId
    onChange: (skin: CdPlayerSkinId) => void
}

export function CdSkinPicker({ value, onChange }: CdSkinPickerProps) {
    return (
        <div className="cd-skin-picker">
            {CD_PLAYER_SKINS.map((skin) => {
                const selected = value === skin.id
                return (
                    <button
                        key={skin.id}
                        type="button"
                        className={`cd-skin-card cd-skin-${skin.id} ${selected ? 'is-selected' : ''}`}
                        aria-pressed={selected}
                        onClick={() => onChange(skin.id)}
                    >
                        <span className="cd-skin-preview" aria-hidden="true">
                            <span className="cd-skin-disc">
                                <span className="cd-skin-hole" />
                            </span>
                            <span className="cd-skin-led" />
                        </span>
                        <span className="cd-skin-meta">
                            <span className="cd-skin-name">{skin.name}</span>
                            <span className="cd-skin-tagline">{skin.tagline}</span>
                        </span>
                    </button>
                )
            })}
        </div>
    )
}
