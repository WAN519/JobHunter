import type { TailoredBullet } from '../../shared/types'

export function BulletDiff({ bullet }: { bullet: TailoredBullet }) {
  return (
    <div
      style={{
        border: '1px solid #e0e0e0',
        borderRadius: 4,
        padding: 12,
        marginBottom: 12,
      }}
    >
      <div style={{ marginBottom: 8 }}>
        <small style={{ color: '#888', fontSize: 10, letterSpacing: 0.5 }}>
          ORIGINAL · {bullet.experience_id} / {bullet.bullet_id}
        </small>
        <p style={{ margin: '4px 0', color: '#666' }}>{bullet.original_text}</p>
      </div>

      <div style={{ marginBottom: 8 }}>
        <small style={{ color: '#0a66c2', fontSize: 10, letterSpacing: 0.5 }}>
          TAILORED
        </small>
        <p style={{ margin: '4px 0', fontWeight: 500 }}>
          {bullet.tailored_text}
        </p>
      </div>

      <small style={{ color: '#888', fontStyle: 'italic' }}>
        Why: {bullet.justification}
      </small>
    </div>
  )
}