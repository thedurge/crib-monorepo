import type { CSSProperties } from 'react'
import type { BubbleFont, BubblePattern, BubbleStyle } from '../types'

// Each font only has some scripts, so its relatives for the other languages follow it.
// The browser downloads only the ones it needs.
const HIND = "'Hind Madurai', 'Hind Guntur', 'Hind Siliguri', 'Hind Vadodara'"
const BALOO =
    "'Baloo 2', 'Baloo Thambi 2', 'Baloo Tamma 2', 'Baloo Tammudu 2', 'Baloo Chettan 2', 'Baloo Da 2', 'Baloo Bhai 2'"

export const BUBBLE_FONTS: { id: BubbleFont; name: string; css: string }[] = [
    { id: 'plain', name: 'Plain', css: `'Hind', ${HIND}, sans-serif` },
    { id: 'rounded', name: 'Rounded', css: `${BALOO}, sans-serif` },
    { id: 'handwritten', name: 'Handwritten', css: `'Kalam', ${HIND}, cursive` },
    { id: 'poster', name: 'Film poster', css: `'Yatra One', ${BALOO}, serif` },
]

export const BUBBLE_PATTERNS: { id: BubblePattern; name: string }[] = [
    { id: 'none', name: 'None' },
    { id: 'kolam', name: 'Kolam' },
    { id: 'dots', name: 'Dots' },
    { id: 'stripes', name: 'Stripes' },
    { id: 'checks', name: 'Checks' },
]

export const BUBBLE_COLOURS: { name: string; fill: string; ink: string }[] = [
    { name: 'Marigold', fill: '#f4bf3f', ink: '#33240a' },
    { name: 'Rani pink', fill: '#b0275a', ink: '#ffffff' },
    { name: 'Ink blue', fill: '#2f5d8a', ink: '#ffffff' },
    { name: 'Bottle green', fill: '#1f6b52', ink: '#ffffff' },
    { name: 'Filter coffee', fill: '#f0dfbd', ink: '#5a2a14' },
    { name: 'Rose milk', fill: '#f6b6c2', ink: '#4a1226' },
    { name: 'Brinjal', fill: '#65447f', ink: '#ffffff' },
    { name: 'Clay', fill: '#dd7444', ink: '#2a0f04' },
    { name: 'Pista', fill: '#cad8bb', ink: '#24331f' },
]

export function bubbleVars(style: BubbleStyle): CSSProperties {
    return {
        '--fill': style.fill,
        '--ink': style.ink,
        '--bubble-font': BUBBLE_FONTS.find((font) => font.id === style.font)?.css,
    } as CSSProperties
}

// People who have not picked a style yet still get a steady colour of their own.
export function defaultBubble(personId: string): BubbleStyle {
    let sum = 0
    for (const char of personId) sum = (sum * 31 + char.charCodeAt(0)) % 9973
    const { fill, ink } = BUBBLE_COLOURS[sum % BUBBLE_COLOURS.length]
    return { fill, ink, font: 'plain', pattern: 'none' }
}

function luminance(hex: string): number {
    const [r, g, b] = [1, 3, 5].map((start) => {
        const value = parseInt(hex.slice(start, start + 2), 16) / 255
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function isReadable(style: BubbleStyle): boolean {
    const [dark, light] = [luminance(style.fill), luminance(style.ink)].sort((a, b) => a - b)
    return (light + 0.05) / (dark + 0.05) >= 4.5
}
