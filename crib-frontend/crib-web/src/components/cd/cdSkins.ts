import type { CdPlayerSkinId } from '../../types'

export type CdPlayerSkin = {
    id: CdPlayerSkinId
    name: string
    tagline: string
    className: string
    vars: Record<string, string>
}

export const DEFAULT_CD_SKIN: CdPlayerSkinId = 'silver-walkman'

export const CD_PLAYER_SKINS: readonly CdPlayerSkin[] = [
    {
        id: 'silver-walkman',
        name: 'Silver Walkman',
        tagline: 'Brushed aluminium, 2001 pocket classic',
        className: 'cd-skin-silver-walkman',
        vars: {
            '--cd-deck-bg': 'linear-gradient(155deg, #eceff3 0%, #d4dae2 52%, #bcc4cf 100%)',
            '--cd-deck-border': 'rgba(116, 126, 140, 0.45)',
            '--cd-deck-ink': '#1d2430',
            '--cd-deck-muted': '#556070',
            '--cd-deck-accent': '#d9483b',
            '--cd-deck-lid': 'rgba(255, 255, 255, 0.46)',
            '--cd-deck-well': 'radial-gradient(circle at 50% 45%, #aeb7c4 0%, #8691a0 100%)',
            '--cd-deck-btn-bg': '#232a36',
            '--cd-deck-btn-ink': '#f7f9fc',
            '--cd-deck-shadow': '0 10px 26px rgba(28, 36, 48, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
        },
    },
    {
        id: 'translucent-y2k',
        name: 'Translucent Y2K',
        tagline: 'Frosted ice shell with cobalt glow',
        className: 'cd-skin-translucent-y2k',
        vars: {
            '--cd-deck-bg': 'linear-gradient(150deg, rgba(215, 238, 255, 0.86) 0%, rgba(173, 212, 255, 0.78) 55%, rgba(143, 189, 250, 0.84) 100%)',
            '--cd-deck-border': 'rgba(65, 132, 228, 0.42)',
            '--cd-deck-ink': '#10294d',
            '--cd-deck-muted': '#3a5d8a',
            '--cd-deck-accent': '#1e66f5',
            '--cd-deck-lid': 'rgba(232, 245, 255, 0.52)',
            '--cd-deck-well': 'radial-gradient(circle at 50% 45%, rgba(128, 178, 245, 0.7) 0%, rgba(74, 130, 214, 0.75) 100%)',
            '--cd-deck-btn-bg': '#1e66f5',
            '--cd-deck-btn-ink': '#ffffff',
            '--cd-deck-shadow': '0 12px 28px rgba(30, 102, 245, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
        },
    },
    {
        id: 'matte-obsidian',
        name: 'Matte Obsidian',
        tagline: 'Stealth studio deck, soft amber LED',
        className: 'cd-skin-matte-obsidian',
        vars: {
            '--cd-deck-bg': 'linear-gradient(160deg, #2b2d33 0%, #1c1e23 58%, #14161a 100%)',
            '--cd-deck-border': 'rgba(255, 255, 255, 0.12)',
            '--cd-deck-ink': '#f4f5f7',
            '--cd-deck-muted': '#9ca3b0',
            '--cd-deck-accent': '#f59e0b',
            '--cd-deck-lid': 'rgba(255, 255, 255, 0.08)',
            '--cd-deck-well': 'radial-gradient(circle at 50% 45%, #23262d 0%, #0d0f12 100%)',
            '--cd-deck-btn-bg': '#f59e0b',
            '--cd-deck-btn-ink': '#18140d',
            '--cd-deck-shadow': '0 14px 30px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
        },
    },
    {
        id: 'warm-vinyl',
        name: 'Warm Vinyl',
        tagline: 'Walnut grain & brass hi-fi warmth',
        className: 'cd-skin-warm-vinyl',
        vars: {
            '--cd-deck-bg': 'linear-gradient(155deg, #f3e4cf 0%, #e1c7a4 56%, #cba77b 100%)',
            '--cd-deck-border': 'rgba(128, 86, 44, 0.36)',
            '--cd-deck-ink': '#382413',
            '--cd-deck-muted': '#6f4e30',
            '--cd-deck-accent': '#a8442a',
            '--cd-deck-lid': 'rgba(255, 248, 236, 0.44)',
            '--cd-deck-well': 'radial-gradient(circle at 50% 45%, #b78d5f 0%, #825b37 100%)',
            '--cd-deck-btn-bg': '#4d2e17',
            '--cd-deck-btn-ink': '#fdf6eb',
            '--cd-deck-shadow': '0 12px 26px rgba(77, 46, 23, 0.18), inset 0 1px 0 rgba(255, 250, 240, 0.78)',
        },
    },
    {
        id: 'mint-pop',
        name: 'Mint Pop',
        tagline: 'Pastel pistachio portable player',
        className: 'cd-skin-mint-pop',
        vars: {
            '--cd-deck-bg': 'linear-gradient(155deg, #e2faee 0%, #c0f0d8 55%, #9de2c2 100%)',
            '--cd-deck-border': 'rgba(42, 140, 98, 0.34)',
            '--cd-deck-ink': '#123828',
            '--cd-deck-muted': '#3a6e58',
            '--cd-deck-accent': '#e5587c',
            '--cd-deck-lid': 'rgba(255, 255, 255, 0.54)',
            '--cd-deck-well': 'radial-gradient(circle at 50% 45%, #8fd9b7 0%, #5cb58e 100%)',
            '--cd-deck-btn-bg': '#174734',
            '--cd-deck-btn-ink': '#f2fff8',
            '--cd-deck-shadow': '0 10px 26px rgba(23, 71, 52, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
        },
    },
] as const

const VALID_SKIN_IDS = new Set<string>(CD_PLAYER_SKINS.map((s) => s.id))

export function isCdPlayerSkinId(value: string | null | undefined): value is CdPlayerSkinId {
    return typeof value === 'string' && VALID_SKIN_IDS.has(value)
}

export function getCdSkin(id: CdPlayerSkinId): CdPlayerSkin {
    return CD_PLAYER_SKINS.find((s) => s.id === id) ?? CD_PLAYER_SKINS[0]
}

function skinStorageKey(userId?: string | null): string {
    return `crib:cd-skin:${userId || 'guest'}`
}

export function readCdSkin(userId?: string | null): CdPlayerSkinId {
    try {
        const stored = window.localStorage.getItem(skinStorageKey(userId))
        if (isCdPlayerSkinId(stored)) return stored
    } catch {
        // Ignore storage errors (SSR / private browsing)
    }
    return DEFAULT_CD_SKIN
}

export function writeCdSkin(userId: string | null | undefined, skin: CdPlayerSkinId): void {
    try {
        window.localStorage.setItem(skinStorageKey(userId), skin)
    } catch {
        // Ignore storage errors
    }
}
