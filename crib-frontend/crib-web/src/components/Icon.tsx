const PATHS = {
    play: 'M7 4.5v15l12.5-7.5z',
    pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
    stop: 'M6 6h12v12H6z',
}

const LINES = {
    mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
    micOff: 'M9 9v2a3 3 0 0 0 4.5 2.6M15 10V6a3 3 0 0 0-5.8-1M5.5 11a6.5 6.5 0 0 0 10.2 5.3M18.5 11a6.4 6.4 0 0 1-.6 2.7M12 17.5V21M4 3l16 18',
    phone: 'M5 4h4l1.5 5-2.3 1.6a12 12 0 0 0 5.200 5.200L15 13.500l5 1.500v4a1.500 1.500 0 0 1-1.600 1.500A15.500 15.500 0 0 1 3.500 5.600 1.500 1.500 0 0 1 5 4z',
    reply: 'M9.500 6 4 11.500 9.500 17M4.500 11.500H14a6 6 0 0 1 6 6V19',
    back: 'M14.500 5 7.500 12l7 7',
    close: 'M6 6l12 12M18 6 6 18',
    clip: 'M6.500 9a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6.500 20a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM8.500 8 20 18M8.500 16 20 6',
    search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
}

type Props = { name: keyof typeof PATHS | keyof typeof LINES; size?: number }

export function Icon({ name, size = 20 }: Props) {
    const filled = name in PATHS
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill={filled ? 'currentColor' : 'none'}
            stroke={filled ? 'none' : 'currentColor'}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d={filled ? PATHS[name as keyof typeof PATHS] : LINES[name as keyof typeof LINES]} />
        </svg>
    )
}
