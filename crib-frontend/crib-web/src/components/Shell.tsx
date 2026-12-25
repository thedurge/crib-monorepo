import { NavLink, Outlet } from 'react-router'
import { useStore } from '../lib/store'
import { Avatar } from './Avatar'
import { Player } from './Player'

export function Shell() {
    const { people, meId, unheard, nowPlaying } = useStore()
    const me = people[meId]

    return (
        <div className="shell">
            <nav className="side" aria-label="Main">
                <span className="wordmark">crib</span>
                <NavLink to="/" end>Memories</NavLink>
                <NavLink to="/rooms">
                    Rooms
                    {unheard.length > 0 && <span className="count" aria-label={`${unheard.length} new`}>{unheard.length}</span>}
                </NavLink>
                <NavLink to="/you" className="side-me">
                    <Avatar person={me} size={36} />
                    <span>{me.name}</span>
                </NavLink>
            </nav>
            <Outlet />
            {nowPlaying && <Player item={nowPlaying} />}
        </div>
    )
}
