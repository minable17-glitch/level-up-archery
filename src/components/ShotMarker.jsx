import { useEffect, useState } from 'react';

// 발별 명중/불발을 쏜 순서대로 입력: ⭕/❌ 를 누를 때마다 1번 → 2번 → … 으로 채워짐(몇 발째인지 헷갈리지 않게).
// marks: (true=명중 | false=불발 | null=아직)[]. 칸을 누르면 그 발로 돌아가 고칠 수 있음.
// 컴퓨터에서는 키보드도: O·1 = 명중, X·0 = 불발, 백스페이스 = 하나 지우기, 스페이스 = 영상 재생/멈춤, ←/→ = 5초.
// compact: 채점 화면 아래에 떠 있는 입력판(영상을 보면서 누르기)
export default function ShotMarker({ marks, onChange, compact = false }) {
  const firstEmpty = (m) => { const i = m.findIndex((x) => x == null); return i === -1 ? m.length : i; };
  const [cursor, setCursor] = useState(() => firstEmpty(marks));
  const n = marks.length;
  const hits = marks.filter((x) => x === true).length;
  const done = marks.filter((x) => x != null).length;

  function mark(v) {
    if (cursor >= n) return;
    const next = marks.map((x, i) => (i === cursor ? v : x));
    onChange(next);
    // 다음 빈 칸(없으면 끝)으로
    const after = next.findIndex((x, i) => i > cursor && x == null);
    setCursor(after === -1 ? (next.some((x) => x == null) ? firstEmpty(next) : n) : after);
  }
  function undo() {
    let i = Math.min(cursor, n) - 1;
    while (i >= 0 && marks[i] == null) i -= 1;
    if (i < 0) return;
    onChange(marks.map((x, k) => (k === i ? null : x)));
    setCursor(i);
  }
  function clearAll() {
    if (!window.confirm('발별 기록을 모두 지우고 1번부터 다시 할까요?')) return;
    onChange(marks.map(() => null));
    setCursor(0);
  }

  // 키보드 입력(영상 보면서 바로 누르기)
  useEffect(() => {
    function onKey(e) {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      const video = document.querySelector('video.video-box');
      if (k === 'o' || k === '1') { e.preventDefault(); mark(true); }
      else if (k === 'x' || k === '0') { e.preventDefault(); mark(false); }
      else if (k === 'backspace') { e.preventDefault(); undo(); }
      else if (k === ' ' && video) { e.preventDefault(); if (video.paused) video.play().catch(() => {}); else video.pause(); }
      else if (k === 'arrowleft' && video) { e.preventDefault(); video.currentTime = Math.max(0, video.currentTime - 5); }
      else if (k === 'arrowright' && video) { e.preventDefault(); video.currentTime += 5; }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const slotColor = (m) => (m === true ? '#2f7a4f' : m === false ? '#c2410c' : '#b8b4a8');
  const slots = (size) => (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${n}, 1fr)`, gap: 4 }}>
      {marks.map((m, i) => (
        <button
          key={i}
          type="button"
          aria-label={`${i + 1}번 ${m === true ? '명중' : m === false ? '불발' : '미입력'}`}
          aria-current={i === cursor ? 'step' : undefined}
          onClick={() => setCursor(i)}
          style={{
            padding: size === 'sm' ? '3px 0' : '6px 0', borderRadius: 10, cursor: 'pointer', lineHeight: 1.15, textAlign: 'center',
            border: `2px solid ${i === cursor ? 'var(--primary)' : m == null ? '#d9d6cc' : slotColor(m)}`,
            background: m === true ? '#e5f3ec' : m === false ? '#fdece4' : '#f4f2ec',
            boxShadow: i === cursor ? '0 0 0 2px rgba(31,58,95,0.25)' : 'none',
          }}
        >
          <div style={{ fontSize: size === 'sm' ? 10 : 11, color: '#6b7280' }}>{i + 1}</div>
          <div style={{ fontSize: size === 'sm' ? 15 : 18, fontWeight: 800, color: slotColor(m) }}>{m === true ? 'O' : m === false ? 'X' : '·'}</div>
        </button>
      ))}
    </div>
  );
  const bigBtn = (v) => (
    <button type="button" onClick={() => mark(v)} disabled={cursor >= n}
      style={{ padding: compact ? '13px 0' : '16px 0', borderRadius: 14, border: 'none', background: v ? '#2f7a4f' : '#c2410c', color: '#fff', fontSize: compact ? 19 : 20, fontWeight: 800, cursor: 'pointer', opacity: cursor >= n ? 0.4 : 1 }}>
      {v ? 'O 명중' : 'X 불발'}
    </button>
  );

  if (compact) {
    return (
      <div>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, fontSize: 14 }}>
          <b style={{ color: cursor < n ? 'var(--primary)' : '#2f7a4f' }}>{cursor < n ? `👉 ${cursor + 1}번째 화살` : `✅ ${n}발 입력 끝`}</b>
          <b>명중 {hits} / {n}</b>
        </div>
        {slots('sm')}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 6, marginTop: 8 }}>
          {bigBtn(true)}
          {bigBtn(false)}
          <button type="button" className="btn btn-outline" style={{ padding: '0 12px', fontSize: 13 }} onClick={undo} disabled={done === 0} aria-label="하나 지우기">↩</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <b style={{ fontSize: 15.5, color: cursor < n ? 'var(--primary)' : '#2f7a4f' }}>
          {cursor < n ? `👉 ${cursor + 1}번째 화살` : `✅ ${n}발 입력 끝`}
        </b>
        <b>명중 {hits} / {n}발 <span className="muted" style={{ fontWeight: 400 }}>({done}발 입력)</span></b>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(n, 8)}, 1fr)`, gap: 4, marginBottom: 10 }}>
        {marks.map((m, i) => (
          <button
            key={i}
            type="button"
            aria-label={`${i + 1}번 ${m === true ? '명중' : m === false ? '불발' : '미입력'}`}
            aria-current={i === cursor ? 'step' : undefined}
            onClick={() => setCursor(i)}
            style={{
              padding: '6px 0', borderRadius: 10, cursor: 'pointer', lineHeight: 1.2, textAlign: 'center',
              border: `2px solid ${i === cursor ? 'var(--primary)' : m === true ? '#2f7a4f' : m === false ? '#c2410c' : '#d9d6cc'}`,
              background: m === true ? '#e5f3ec' : m === false ? '#fdece4' : '#f4f2ec',
              boxShadow: i === cursor ? '0 0 0 2px rgba(31,58,95,0.25)' : 'none',
            }}
          >
            <div style={{ fontSize: 11, color: '#6b7280' }}>{i + 1}</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: m === true ? '#2f7a4f' : m === false ? '#c2410c' : '#b8b4a8' }}>{m === true ? 'O' : m === false ? 'X' : '·'}</div>
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button type="button" onClick={() => mark(true)} disabled={cursor >= n}
          style={{ padding: '16px 0', borderRadius: 14, border: 'none', background: '#2f7a4f', color: '#fff', fontSize: 20, fontWeight: 800, cursor: 'pointer', opacity: cursor >= n ? 0.4 : 1 }}>
          O 명중
        </button>
        <button type="button" onClick={() => mark(false)} disabled={cursor >= n}
          style={{ padding: '16px 0', borderRadius: 14, border: 'none', background: '#c2410c', color: '#fff', fontSize: 20, fontWeight: 800, cursor: 'pointer', opacity: cursor >= n ? 0.4 : 1 }}>
          X 불발
        </button>
      </div>
      <div className="row" style={{ gap: 6, marginTop: 8 }}>
        <button type="button" className="btn btn-outline" style={{ flex: 1, padding: '8px 0', fontSize: 13 }} onClick={undo} disabled={done === 0}>↩ 하나 지우기</button>
        <button type="button" className="btn btn-outline" style={{ flex: 1, padding: '8px 0', fontSize: 13 }} onClick={clearAll} disabled={done === 0}>처음부터</button>
      </div>
      <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>칸을 누르면 그 발로 돌아가 고칠 수 있어요. 컴퓨터에서는 O(또는 1)=명중, X(또는 0)=불발, 백스페이스=지우기.</p>
    </div>
  );
}
