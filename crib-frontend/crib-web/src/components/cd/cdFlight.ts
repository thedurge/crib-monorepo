/**
 * Shared-element "flight" of a CD between a case and the player deck.
 * A clone of the disc is animated on a fixed overlay with the Web Animations API,
 * so the real elements never need to be re-parented.
 */

export const FLIGHT_MS = 460

type Box = { cx: number; cy: number; size: number }

const boxOf = (el: Element): Box => {
    const r = el.getBoundingClientRect()
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, size: Math.min(r.width, r.height) }
}

/** Deck window centre, or null when the deck isn't on screen. */
export function deckWellBox(): Box | null {
    const well = document.querySelector('.cd-deck-well')
    if (!well) return null
    const b = boxOf(well)
    return { ...b, size: 74 }
}

export function caseDiscBox(slot: Element): Box {
    return boxOf(slot)
}

function reducedMotion() {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/**
 * Fly a copy of `source` from one box to another.
 * `flip` makes the disc turn over (used when it comes back out of the player).
 */
export function flyDisc(source: HTMLElement, from: Box, to: Box, flip: boolean): Promise<void> {
    if (reducedMotion()) return Promise.resolve()
    const base = source.getBoundingClientRect().width || from.size
    const clone = source.cloneNode(true) as HTMLElement
    Object.assign(clone.style, {
        position: 'fixed',
        left: `${from.cx - base / 2}px`,
        top: `${from.cy - base / 2}px`,
        width: `${base}px`,
        height: `${base}px`,
        margin: '0',
        zIndex: '1000',
        pointerEvents: 'none',
        opacity: '1',
        visibility: 'visible',
        animation: 'none',
        transformOrigin: '50% 50%',
        willChange: 'transform',
    })
    clone.removeAttribute('aria-label')
    document.body.appendChild(clone)

    const s0 = from.size / base
    const s1 = to.size / base
    const dx = to.cx - from.cx
    const dy = to.cy - from.cy
    const lift = Math.min(70, Math.max(34, Math.abs(dy) * 0.35))
    const pos = (t: number, extraY: number, s: number, rot: string) =>
        `translate(${dx * t}px, ${dy * t + extraY}px) perspective(700px) ${rot} scale(${s})`

    const frames: Keyframe[] = flip
        ? [
              { transform: pos(0, 0, s0, 'rotateY(180deg)'), offset: 0, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
              { transform: pos(0.45, -lift, s0 * 1.12 + 0.05, 'rotateY(70deg)'), offset: 0.55, easing: 'cubic-bezier(.3,0,.3,1)' },
              { transform: pos(1, 0, s1 * 1.08, 'rotateY(-12deg)'), offset: 0.88, easing: 'ease-out' },
              { transform: pos(1, 0, s1, 'rotateY(0deg)'), offset: 1 },
          ]
        : [
              { transform: pos(0, 0, s0, 'rotateY(0deg)'), offset: 0, easing: 'cubic-bezier(.2,.9,.3,1.3)' },
              { transform: pos(0.12, -lift, s0 * 1.18, 'rotateY(0deg)'), offset: 0.3, easing: 'cubic-bezier(.45,0,.4,1)' },
              { transform: pos(0.92, -lift * 0.3, s1 * 1.1, 'rotateY(0deg)'), offset: 0.78, easing: 'ease-in' },
              { transform: pos(1, 4, s1 * 0.94, 'rotateY(0deg)'), offset: 0.92, easing: 'ease-out' },
              { transform: pos(1, 0, s1, 'rotateY(0deg)'), offset: 1 },
          ]

    const anim = clone.animate(frames, { duration: FLIGHT_MS, fill: 'forwards' })
    const done = () => clone.remove()
    return anim.finished.then(done, done)
}
