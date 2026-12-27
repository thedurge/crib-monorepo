export function clock(seconds: number): string {
    const whole = Math.max(0, Math.floor(seconds))
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

export function timeOfDay(iso: string): string {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
}

export function dayLabel(iso: string): string {
    const date = new Date(iso)
    const today = new Date()
    const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
    const days = Math.round((midnight(today) - midnight(date)) / 86_400_000)

    if (days === 0) return 'Today'
    if (days === 1) return 'Yesterday'
    if (days < 7) return date.toLocaleDateString('en-IN', { weekday: 'long' })
    return date.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'long',
        year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
    })
}

// "Asha", "Asha and Ravi", "Asha, Ravi and Meena"
export function nameList(names: string[]): string {
    if (names.length < 2) return names[0] ?? ''
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

// For the little number badges.
export function badgeCount(count: number): string {
    return count > 99 ? '99+' : String(count)
}
