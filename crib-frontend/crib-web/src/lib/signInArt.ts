// The drawn faces on the sign-in page. Decoration only: they are not accounts or sample data.
import type { Person, Room } from '../types'

export const FACES: Record<string, Person> = {
    face1: {
        id: 'face1', name: '',
        bubble: { fill: '#f4bf3f', ink: '#33240a', font: 'plain', pattern: 'none' },
        look: { skin: '#b97a50', hair: '#231a18', style: 'bob', top: '#1f6b52', wall: '#f3d9a0' },
    },
    face2: {
        id: 'face2', name: '',
        bubble: { fill: '#b0275a', ink: '#ffffff', font: 'rounded', pattern: 'none' },
        look: { skin: '#a96c45', hair: '#2b2220', style: 'bun', top: '#b0275a', wall: '#cad8bb', bindi: true },
    },
    face3: {
        id: 'face3', name: '',
        bubble: { fill: '#2f5d8a', ink: '#ffffff', font: 'plain', pattern: 'stripes' },
        look: { skin: '#96603d', hair: '#4b4644', style: 'bald', top: '#e8e4d8', wall: '#9dbdd4', glasses: true, moustache: true },
    },
    face4: {
        id: 'face4', name: '',
        bubble: { fill: '#f0dfbd', ink: '#5a2a14', font: 'handwritten', pattern: 'kolam' },
        look: { skin: '#a8714d', hair: '#d9d6d0', style: 'bun', top: '#8a3d22', wall: '#e9b98f', glasses: true, bindi: true },
    },
    face5: {
        id: 'face5', name: '',
        bubble: { fill: '#1f6b52', ink: '#ffffff', font: 'plain', pattern: 'none' },
        look: { skin: '#a46a43', hair: '#1f1817', style: 'short', top: '#dd7444', wall: '#d5e0d8', moustache: true },
    },
    face6: {
        id: 'face6', name: '',
        bubble: { fill: '#f6b6c2', ink: '#4a1226', font: 'rounded', pattern: 'dots' },
        look: { skin: '#d39d72', hair: '#3a2219', style: 'long', top: '#2f5d8a', wall: '#f3c6cc' },
    },
    face7: {
        id: 'face7', name: '',
        bubble: { fill: '#dd7444', ink: '#2a0f04', font: 'poster', pattern: 'none' },
        look: { skin: '#c08a60', hair: '#231a18', style: 'curly', top: '#33403a', wall: '#f0b48f' },
    },
}

export const FACES_ROOM: Room = { id: '', name: '', createdAt: '', memberIds: Object.keys(FACES) }
