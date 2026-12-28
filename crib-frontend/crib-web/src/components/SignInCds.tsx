import { useState } from 'react'
import { SIGN_IN_CDS } from '../lib/signInArt'
import { CdCase, CdPlayerDeck, DEFAULT_CD_SKIN } from './cd'

// The real player and cases from the app, to play with. There is no sound: these are not real voice notes.
export function SignInCds() {
    const [loadedId, setLoadedId] = useState<string | null>(SIGN_IN_CDS[0].sender.id)
    const [playing, setPlaying] = useState(true)
    const loaded = SIGN_IN_CDS.find((cd) => cd.sender.id === loadedId)

    // Same as in a room: tapping the case of the CD that is playing puts it back.
    const pick = (id: string) => {
        setLoadedId(id === loadedId ? null : id)
        setPlaying(true)
    }

    return (
        <div className="signin-cds">
            <CdPlayerDeck
                skin={DEFAULT_CD_SKIN}
                loaded={Boolean(loaded)}
                playing={Boolean(loaded) && playing}
                trackKey={loaded?.sender.id}
                person={loaded?.sender}
                title={loaded?.sender.name}
                subtitle={loaded?.note}
                onTogglePlay={() => setPlaying(!playing)}
                onEject={() => setLoadedId(null)}
            />
            <div className="signin-cases">
                {SIGN_IN_CDS.map(({ sender, note, tilt }) => (
                    <div key={sender.id} style={{ rotate: `${tilt}deg` }}>
                        <CdCase
                            variant="voice-note"
                            sender={sender}
                            bottomLabel={note}
                            active={sender.id === loadedId}
                            playing={sender.id === loadedId && playing}
                            onClick={() => pick(sender.id)}
                        />
                    </div>
                ))}
            </div>
        </div>
    )
}
