import { useStore } from '../core/store'
import { guide } from '../gameplay/tutorial'

/** One thing to try, and how far it is. */
export const GuideCard = ({ onSkip }: { onSkip?: () => void }) => {
  const g = useStore(guide, (s) => s.v)
  if (!g) return null
  return (
    <div className={`guide${g.done ? ' done' : ''}`} role="status">
      <b><span>{Math.min(g.step + 1, g.of)} of {g.of}</span>{g.title}</b>
      <p>{g.text}</p>
      <i style={{ '--f': `${g.f * 100}%` } as React.CSSProperties} />
      {onSkip && g.step < g.of && <button type="button" onPointerUp={onSkip} onClick={(e) => { if (e.detail === 0) onSkip() }} aria-label="End the guide">End</button>}
    </div>
  )
}
