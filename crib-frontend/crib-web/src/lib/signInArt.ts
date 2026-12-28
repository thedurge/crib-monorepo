// The CDs on the sign-in page. Decoration only: they are not accounts or sample data.
import type { Person } from '../types'

// A printed CD label, drawn as a small picture. The hole in the middle covers the centre.
const label = (art: string) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${art}</svg>`)}`

const rays = Array.from({ length: 12 }, (_, i) => `<path d="M50 50 43-10h14z" transform="rotate(${i * 30} 50 50)"/>`).join('')
const dots = Array.from({ length: 49 }, (_, i) => `<circle cx="${8 + (i % 7) * 14}" cy="${8 + Math.floor(i / 7) * 14}" r="3.4"/>`).join('')

const cd = (name: string, note: string, tilt: number, art: string): { sender: Person; note: string; tilt: number } => ({
    sender: { id: name, name, photo: label(art), bubble: { fill: '#e9ecf1', ink: '#14181f', font: 'plain', pattern: 'none' } },
    note,
    tilt,
})

// Family names from around India: Tamil, Punjabi, Assamese, Bengali, Malayalam and Urdu.
// The first one starts in the player.
export const SIGN_IN_CDS = [
    cd('Paati', 'eat on time!', -3, `<rect width="100" height="100" fill="#f4bf3f"/><g fill="#dd7444">${rays}</g>`),
    cd('Biji', 'the good recipe', 2, '<rect width="100" height="100" fill="#a8234f"/><g fill="none" stroke="#f6b6c2" stroke-width="4"><circle cx="50" cy="50" r="24"/><circle cx="50" cy="50" r="34"/><circle cx="50" cy="50" r="44"/></g>'),
    cd('Koka', 'home by Sunday?', -1.5, '<rect width="100" height="100" fill="#9dbdd4"/><g fill="none" stroke="#2f5d8a" stroke-width="7"><path d="M-6 22q14-14 28 0t28 0 28 0 28 0M-6 46q14-14 28 0t28 0 28 0 28 0M-6 70q14-14 28 0t28 0 28 0 28 0M-6 94q14-14 28 0t28 0 28 0 28 0"/></g>'),
    cd('Dida', 'call me back', 2.5, `<rect width="100" height="100" fill="#d5e0d8"/><g fill="#1f6b52">${dots}</g>`),
    cd('Ammachi', 'so proud of you', -2, '<rect width="100" height="100" fill="#dd7444"/><path fill="#33240a" d="M0 0h50v50H0zM50 50h50v50H50z"/><path fill="#f3d9a0" d="M50 0h50L50 50zM0 100h50V50z"/>'),
    cd('Abbu', 'happy birthday', 1.5, '<rect width="100" height="100" fill="#cfc4ea"/><g stroke="#5b4a94" stroke-width="6"><path d="M-10 30 30-10M-10 60 60-10M-10 90 90-10M10 100 100 10M40 100 100 40M70 100 100 70"/></g>'),
]
