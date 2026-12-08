import { useEffect } from 'react';

const POSTURE_ITEMS = [
  { key: 'stance', label: '스탠스', desc: '발의 균형이 안정적인가', hotkey: 's' },
  { key: 'draw', label: '드로우', desc: '당길 때 팔꿈치가 떨어지지 않는가', hotkey: 'd' },
  { key: 'anchor', label: '앵커', desc: '일정한 고정점에 대는가', hotkey: 'a' },
];

// 자세 3항목을 크게 누르는 버튼으로(누를 때마다 ✓ 충족 ↔ 미충족). compact: 화면 아래 입력판용.
// 컴퓨터 키: S=스탠스, D=드로우, A=앵커, 스페이스=영상 재생/멈춤, ←/→=5초 (keys=true 일 때만)
// mediaKeys: 스페이스·←/→ 로 영상 조작(O/X 입력판이 같이 있으면 그쪽이 맡으므로 false)
export default function PostureToggles({ g, onToggle, compact = false, keys = false, mediaKeys = true }) {
  useEffect(() => {
    if (!keys) return undefined;
    function onKey(e) {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      const video = document.querySelector('video.video-box');
      const item = POSTURE_ITEMS.find((p) => p.hotkey === k);
      if (item) { e.preventDefault(); onToggle(item.key); }
      else if (!mediaKeys) return;
      else if (k === ' ' && video) { e.preventDefault(); if (video.paused) video.play().catch(() => {}); else video.pause(); }
      else if (k === 'arrowleft' && video) { e.preventDefault(); video.currentTime = Math.max(0, video.currentTime - 5); }
      else if (k === 'arrowright' && video) { e.preventDefault(); video.currentTime += 5; }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div style={{ display: 'grid', gridTemplateColumns: compact ? 'repeat(3, 1fr)' : '1fr', gap: compact ? 6 : 8 }}>
      {POSTURE_ITEMS.map((p) => {
        const on = !!g[p.key];
        return (
          <button
            key={p.key}
            type="button"
            aria-pressed={on}
            aria-label={`${p.label} ${on ? '충족' : '미충족'}`}
            onClick={() => onToggle(p.key)}
            style={{
              display: 'flex', alignItems: 'center', gap: compact ? 6 : 10, textAlign: 'left', cursor: 'pointer', width: '100%',
              justifyContent: compact ? 'center' : 'flex-start',
              padding: compact ? '9px 4px' : '12px 14px', borderRadius: 12,
              border: `2px solid ${on ? '#2f7a4f' : '#d9d6cc'}`, background: on ? '#e5f3ec' : '#fff',
            }}
          >
            <span style={{ fontSize: compact ? 17 : 24, fontWeight: 900, color: on ? '#2f7a4f' : '#c9c5b9', lineHeight: 1 }}>{on ? '✓' : '○'}</span>
            <span style={{ textAlign: compact ? 'center' : 'left' }}>
              <span style={{ display: 'block', fontWeight: 800, fontSize: compact ? 14.5 : 16, color: on ? '#1f5f3c' : '#374151' }}>{p.label}</span>
              {!compact && <span className="muted" style={{ fontSize: 13 }}>{p.desc}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
