import { useEffect, useState } from 'react'
import type { LobbyState } from '@lowcam/shared'
import { useStore } from '../core/store'
import type { NetRoom } from '../networking/session'
import { Button } from './controls'

/** Asks once more, because it cannot be taken back. */
export const Remove = ({ name, onRemove }: { name: string; onRemove: () => void }) => {
  const [sure, setSure] = useState(false)
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t) }, [sure])
  return <button type="button" className={`remove${sure ? ' sure' : ''}`} aria-label={sure ? `Really remove ${name}` : `Remove ${name}`} onClick={() => { if (sure) onRemove(); else setSure(true) }}>{sure ? 'Sure?' : 'Remove'}</button>
}
export const hosting = (room: NetRoom | null, l: LobbyState | null) => !!l?.players.find((p) => p.id === room?.sessionId)?.host

/** The host's list of people during a match. */
export const People = ({ room, onClose }: { room: NetRoom; onClose: () => void }) => {
  const l = useStore(room.lobby, (v) => v.state), others = l?.players.filter((p) => p.id !== room.sessionId) ?? []
  return (
    <div className="overlay people"><h1>Players</h1>
      {others.map((p) => <div key={p.id} className="person"><b>{p.name}</b><span>{p.online ? 'Playing' : 'Reconnecting'}</span><Remove name={p.name} onRemove={() => room.remove(p.id)} /></div>)}
      {!others.length && <p className="note">Nobody else is connected.</p>}
      <Button onClick={onClose}>Back</Button>
    </div>
  )
}
