import { Button } from '@progress/kendo-react-buttons'
import { useState } from 'react'
import { errorMessage } from '../lib/api'
import { readPhoto } from '../lib/photo'

type Props = { hasPhoto: boolean; onChange: (photo: Blob | undefined) => Promise<void> }

export function PhotoPicker({ hasPhoto, onChange }: Props) {
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    async function change(getPhoto?: () => Promise<Blob>) {
        setBusy(true)
        setError(null)
        try {
            await onChange(await getPhoto?.())
        } catch (err) {
            setError(errorMessage(err))
        }
        setBusy(false)
    }

    function choose(input: HTMLInputElement) {
        const file = input.files?.[0]
        input.value = ''
        if (file) void change(() => readPhoto(file))
    }

    return (
        <div className="photo-picker">
            <label className="text-button">
                {busy ? 'Saving' : hasPhoto ? 'Change picture' : 'Add a picture'}
                <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(event) => choose(event.target)} />
            </label>
            {hasPhoto && <Button type="button" className="text-button" disabled={busy} onClick={() => void change()}>Remove</Button>}
            {error && <p className="error" role="alert">{error}</p>}
        </div>
    )
}
