type Props = { peaks: number[]; progress?: number }

export function Waveform({ peaks, progress }: Props) {
    return (
        <span className="wave" aria-hidden="true">
            {peaks.map((peak, i) => (
                <i
                    key={i}
                    className={progress !== undefined && i / peaks.length >= progress ? 'rest' : undefined}
                    style={{ height: `${Math.round(peak * 100)}%` }}
                />
            ))}
        </span>
    )
}
