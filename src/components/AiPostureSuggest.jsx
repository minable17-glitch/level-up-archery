import { useEffect, useRef, useState } from 'react';
import { analyzePostureVideo } from '../lib/postureVideoRun';

// 채점 칸 안의 「🤖 AI 추천」: 지금 보는 영상에서 관절을 찾아 스탠스·드로우·앵커를 ✓/✗/? 로 추천.
// 참고용 — 「추천대로 체크」를 눌러도 ✓/✗ 만 바뀌고 ? 는 그대로. 근거 장면(▶ 0:07)을 눌러 직접 확인.
const ITEMS = [
  { key: 'stance', label: '스탠스' },
  { key: 'draw', label: '드로우' },
  { key: 'anchor', label: '앵커' },
];
const VERDICT = {
  good: { icon: '✓', text: '충족', cls: 'good' },
  bad: { icon: '✗', text: '미충족', cls: 'bad' },
  unsure: { icon: '?', text: '판단 어려움', cls: 'unsure' },
};
const cache = new Map(); // 영상 주소(열쇠 뺀 것) → 결과. 다른 학생 보고 와도 다시 분석 안 함

const videoEl = () => document.querySelector('video.video-box');
// 결과 기억 열쇠: 드라이브 파일 id(같은 영상이면 받기 방식이 달라도 같음)
const keyOf = (v) => v?.dataset?.fileId || v?.currentSrc || '';
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export default function AiPostureSuggest({ g, onApply, compact = false }) {
  const [state, setState] = useState(() => {
    const v = videoEl();
    const hit = v ? cache.get(keyOf(v)) : null;
    return hit ? { phase: 'done', result: hit } : { phase: 'idle' };
  });
  const [applied, setApplied] = useState(false);
  // 이유까지 펼쳐 보기: 「크게 보기」(옆에 자리 넉넉)에서는 기본으로 펼침, 보통 화면은 한 줄로 접음(영상을 덜 가리게)
  const [open, setOpen] = useState(() => document.body.classList.contains('theater'));
  const srcKey = useRef(null);

  // 같은 학생의 다른 영상(자세↔기록 탭)으로 바꾸면 그 영상 결과(있으면)로 바꿔 보여 줌
  useEffect(() => {
    function onMeta(e) {
      const v = e.target;
      if (!(v instanceof HTMLVideoElement) || !v.classList.contains('video-box') || !v.currentSrc) return;
      const k = keyOf(v);
      if (srcKey.current === k) return;
      srcKey.current = k;
      const hit = cache.get(k);
      setState((st) => (st.phase === 'running' ? st : hit ? { phase: 'done', result: hit } : { phase: 'idle' }));
      setApplied(false);
    }
    const v0 = videoEl();
    if (v0?.currentSrc) srcKey.current = keyOf(v0);
    document.addEventListener('loadedmetadata', onMeta, true);
    return () => document.removeEventListener('loadedmetadata', onMeta, true);
  }, []);

  async function run() {
    const v = videoEl();
    const src = v?.currentSrc || v?.src;
    if (!src) { setState({ phase: 'error', message: '먼저 영상이 나와야 해요.' }); return; }
    setApplied(false);
    setState({ phase: 'running', pct: 0, label: '준비 중…' });
    try {
      const result = await analyzePostureVideo(src, { onProgress: (p, label) => setState({ phase: 'running', pct: Math.round(p * 100), label }) });
      cache.set(keyOf(v), result);
      srcKey.current = keyOf(v);
      setState({ phase: 'done', result });
    } catch (e) {
      setState({ phase: 'error', message: e?.message || '분석하지 못했어요.' });
    }
  }

  function seek(t) {
    const v = videoEl();
    if (!v || t == null) return;
    v.pause();
    v.currentTime = t;
  }

  function apply() {
    const r = state.result;
    const patch = {};
    for (const it of ITEMS) {
      const vd = r[it.key]?.verdict;
      if (vd === 'good') patch[it.key] = true;
      else if (vd === 'bad') patch[it.key] = false;
    }
    if (Object.keys(patch).length) onApply(patch);
    setApplied(true);
  }

  if (state.phase === 'idle' || state.phase === 'error') {
    return (
      <div className={`ai-suggest${compact ? ' compact' : ''}`}>
        <button type="button" className="btn btn-outline ai-run" onClick={run}>🤖 AI 추천 (관절 인식)</button>
        {state.phase === 'error' && <span className="ai-err">⚠️ {state.message}</span>}
      </div>
    );
  }
  if (state.phase === 'running') {
    return (
      <div className={`ai-suggest${compact ? ' compact' : ''}`}>
        <div className="ai-progress"><span style={{ width: `${state.pct}%` }} /></div>
        <span className="muted" style={{ fontSize: 12 }}>🤖 {state.label} {state.pct}% (선생님 기기 안에서만 분석해요)</span>
      </div>
    );
  }
  const r = state.result;
  const changes = ITEMS.filter((it) => (r[it.key]?.verdict === 'good' && !g[it.key]) || (r[it.key]?.verdict === 'bad' && g[it.key]));
  return (
    <div className={`ai-suggest done${compact ? ' compact' : ''}`}>
      <div className="ai-head">
        <b>🤖 AI 추천</b>
        <span className="muted">참고용 · 당긴 장면 {r.shots.length}번 찾음</span>
        <button type="button" className="ai-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? '접기' : '이유 보기'}</button>
      </div>
      {!open && (
        <div className="ai-chips">
          {ITEMS.map((it) => {
            const x = r[it.key] || { verdict: 'unsure' };
            const vd = VERDICT[x.verdict];
            return (
              <button key={it.key} type="button" className={`ai-chip ${vd.cls}`} title={`${x.reason || ''}${x.t != null ? ` (누르면 ${fmt(x.t)} 장면으로)` : ''}`} onClick={() => seek(x.t)}>
                {it.label} {vd.icon}
              </button>
            );
          })}
        </div>
      )}
      {open && ITEMS.map((it) => {
        const x = r[it.key] || { verdict: 'unsure', reason: '' };
        const vd = VERDICT[x.verdict];
        return (
          <div key={it.key} className="ai-row" title={x.detail || ''}>
            <span className={`ai-chip ${vd.cls}`}>{it.label} {vd.icon}</span>
            <span className="ai-reason">{x.reason}</span>
            {x.t != null && <button type="button" className="ai-seek" onClick={() => seek(x.t)} aria-label={`${it.label} 근거 장면 ${fmt(x.t)}로`}>▶ {fmt(x.t)}</button>}
          </div>
        );
      })}
      <div className="row" style={{ gap: 6, marginTop: 6 }}>
        {changes.length > 0 && !applied
          ? <button type="button" className="btn btn-primary" style={{ flex: 1, padding: '7px 0' }} onClick={apply}>추천대로 체크 ({changes.map((c) => c.label).join('·')})</button>
          : <span className="muted" style={{ flex: 1, fontSize: 12, alignSelf: 'center' }}>{applied ? '✓ 추천대로 체크했어요 — ? 는 직접 확인' : '지금 체크가 추천과 같아요'}</span>}
        <button type="button" className="btn btn-outline" style={{ padding: '7px 10px' }} onClick={run}>다시 분석</button>
      </div>
    </div>
  );
}
