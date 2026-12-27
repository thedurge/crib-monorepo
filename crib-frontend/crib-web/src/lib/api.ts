import { supabase } from './supabase'

const API_URL: string = import.meta.env.VITE_API_URL

type RequestOptions = {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
    // A file goes as it is. Anything else is sent as JSON.
    body?: unknown
    // Finish the request even if the page is reloaded or closed.
    keepalive?: boolean
}

// Every call to the .NET API goes through this one function.
// It attaches the signed-in user's access token so the API knows who is asking.
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token

    const headers: Record<string, string> = {}
    if (token) headers['Authorization'] = `Bearer ${token}`
    const file = options.body instanceof Blob ? options.body : undefined
    if (options.body !== undefined) headers['Content-Type'] = file ? file.type : 'application/json'

    let response: Response
    try {
        response = await fetch(`${API_URL}${path}`, {
            method: options.method ?? 'GET',
            headers,
            body: file ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
            keepalive: options.keepalive,
        })
    } catch {
        throw new Error('Cannot reach the API. Is it running?')
    }

    if (!response.ok) {
        throw new Error(await readError(response))
    }
    if (response.status === 204) {
        return undefined as T
    }
    return (await response.json()) as T
}

// The API answers errors as JSON with a "message" (ours), an "error" (the AI endpoints) or a "title" (ASP.NET's own).
async function readError(response: Response): Promise<string> {
    const text = await response.text()
    try {
        const parsed: unknown = JSON.parse(text)
        if (parsed !== null && typeof parsed === 'object') {
            const body = parsed as { message?: unknown; error?: unknown; title?: unknown }
            if (typeof body.message === 'string') return body.message
            if (typeof body.error === 'string') return body.error
            if (typeof body.title === 'string') return body.title
        }
    } catch {
        // Not JSON. Use the plain text below.
    }
    if (response.status === 401) return 'Your session has expired. Please sign in again.'
    return text || `Request failed (${response.status})`
}

export function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Something went wrong.'
}
