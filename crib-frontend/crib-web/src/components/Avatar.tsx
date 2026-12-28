import { Avatar as KendoAvatar } from '@progress/kendo-react-layout'
import type { Person } from '../types'

// One person's display picture: their photo, or their initial.
export function Avatar({ person, size }: { person: Person; size?: number }) {
    return (
        <span className="avatar" style={size ? { width: size, height: size } : undefined} aria-hidden="true">
            <KendoAvatar type={person.photo ? 'image' : 'text'}>
                {person.photo ? (
                    <img src={person.photo} alt="" />
                ) : (
                    <svg viewBox="0 0 100 100">
                        <rect width="100" height="100" fill={person.bubble.fill} />
                        <text x="50" y="66" textAnchor="middle" fontSize="46" fontWeight="600" fill={person.bubble.ink}>
                            {person.name.charAt(0).toUpperCase()}
                        </text>
                    </svg>
                )}
            </KendoAvatar>
        </span>
    )
}
