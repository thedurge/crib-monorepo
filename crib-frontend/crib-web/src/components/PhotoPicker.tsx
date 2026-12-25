import { useState } from 'react'
import { errorMessage } from '../lib/api'
import { readPhoto } from '../lib/photo'

type Props = { hasPhoto: boolean; onChange: (photo: string | undefined) => void }

export function PhotoPicker({ hasPhoto, onChange }: Props) {
    const [error, setError] = useState<string | null>(null)

    async function choose(input: HTMLInputElement) {
        const file = input.files?.[0]
        input.value = ''
        if (!file) return
        setError(null)
        try {
            onChange(await readPhoto(file))
        } catch (err) {
            setError(errorMessage(err))
        }
    }

    return (
        <div className="photo-picker">
            <label className="text-button">
                {hasPhoto ? 'Change picture' : 'Add a picture'}
                <input type="file" accept="image/*" className="sr-only" onChange={(event) => void choose(event.target)} />
            </label>
            {hasPhoto && <button type="button" className="text-button" onClick={() => onChange(undefined)}>Remove</button>}
            {error && <p className="error" role="alert">{error}</p>}
        </div>
    )
}
