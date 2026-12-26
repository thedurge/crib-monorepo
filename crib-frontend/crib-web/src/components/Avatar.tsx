import { Avatar as KendoAvatar } from '@progress/kendo-react-layout'
import type { Look, Person } from '../types'

// One person's display picture: their photo, a drawn portrait (sign-in art), or their initial.
export function Avatar({ person, size }: { person: Person; size?: number }) {
    return (
        <span className="avatar" style={size ? { width: size, height: size } : undefined} aria-hidden="true">
            <KendoAvatar type={person.photo ? 'image' : 'text'}>
                {person.photo ? (
                    <img src={person.photo} alt="" />
                ) : person.look ? (
                    <Portrait look={person.look} />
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

function Portrait({ look }: { look: Look }) {
    const { skin, hair, style, top, wall } = look
    return (
        <svg viewBox="0 0 100 100">
            <rect width="100" height="100" fill={wall} />

            {style === 'bun' && <circle cx="66" cy="21" r="11" fill={hair} />}
            {style === 'long' && <path d="M25 48c0-24 11-34 26-34s25 11 25 34c0 15 3 24 5 33H21c3-9 4-20 4-33z" fill={hair} />}
            {style === 'bob' && <path d="M25 46c0-22 11-32 25-32s26 10 26 32c0 9 0 14-3 20H28c-3-6-3-12-3-20z" fill={hair} />}
            {style === 'curly' && (
                <g fill={hair}>
                    <circle cx="32" cy="32" r="11" /><circle cx="43" cy="22" r="12" /><circle cx="58" cy="21" r="12" />
                    <circle cx="69" cy="32" r="11" /><circle cx="29" cy="43" r="7" /><circle cx="72" cy="43" r="7" />
                </g>
            )}

            <path d="M42 60h17v16c0 5-17 5-17 0z" fill={skin} />
            <path d="M42 66c5 5 12 5 17 0v5c-5 5-12 5-17 0z" fill="#000" opacity=".12" />
            <path d="M12 104c1-21 14-29 30-31 4 6 13 6 17 0 16 2 28 10 30 31z" fill={top} />

            <circle cx="30.500" cy="48" r="4.500" fill={skin} /><circle cx="70.500" cy="48" r="4.500" fill={skin} />
            <path d="M31 42c0-14 8-21 19.500-21S70 28 70 42c0 16-8 27-19.500 27S31 58 31 42z" fill={skin} />

            {style === 'short' && <path d="M29 43c-3-19 8-28 23-28 13 0 22 9 20 28-3-3-4-7-5-11-9 2-20 1-29-3-4 3-6 8-9 14z" fill={hair} />}
            {style === 'bun' && <path d="M29 45c-2-19 8-28 21-28s24 9 22 28c-3-9-9-17-20-20-11 3-19 10-23 20z" fill={hair} />}
            {style === 'long' && <path d="M29 47c-1-19 8-29 21-29s22 10 21 29c-3-9-7-15-13-20-7 6-20 9-29 20z" fill={hair} />}
            {style === 'bob' && <path d="M29 44c0-17 8-26 21-26s22 9 21 26c-1-4-3-7-4-9-11 1-24 0-32-3-3 3-5 7-6 12z" fill={hair} />}
            {style === 'curly' && <path d="M31 40c2-9 9-13 19-13s18 4 20 13c1-12-7-20-19-20s-21 8-20 20z" fill={hair} />}
            {style === 'bald' && (
                <g fill={hair}>
                    <path d="M31 48c-4-7-4-15 1-20 1 7 1 13-1 20z" /><path d="M70 48c4-7 4-15-1-20-1 7-1 13 1 20z" />
                </g>
            )}

            <g fill="none" stroke="#2a1a14" strokeLinecap="round" strokeWidth="1.800">
                <path d="M38.500 40.500c2-1.800 5-1.800 7-.400M55.500 40.100c2-1.400 5-1.400 7 .400" />
                <path d="M50 47c-1 3-2 5 .8 5.500" opacity=".5" />
                {!look.moustache && <path d="M43.500 58c4 4 10 4 14 0" />}
                {look.moustache && <path d="M46 61.500c3 1.800 6 1.800 9 0" />}
            </g>
            <circle cx="42.500" cy="46" r="1.900" fill="#2a1a14" /><circle cx="59" cy="46" r="1.900" fill="#2a1a14" />
            {look.moustache && <path d="M41 58.500c3-4 7-4.500 9.500-2.500 2.500-2 6.500-1.500 9.500 2.500-4 .8-7 .5-9.500-.6-2.500 1.100-5.500 1.400-9.500.6z" fill={hair} />}
            {look.bindi && <circle cx="50.500" cy="36.500" r="1.900" fill="#a3142f" />}
            {look.glasses && (
                <g fill="none" stroke="#2f2622" strokeWidth="1.600">
                    <circle cx="42" cy="46.500" r="6.800" /><circle cx="59.500" cy="46.500" r="6.800" />
                    <path d="M48.800 45.500c1.200-.8 2.700-.8 3.900 0M35.200 45l-4-1M66.300 45l4-1" />
                </g>
            )}
        </svg>
    )
}
