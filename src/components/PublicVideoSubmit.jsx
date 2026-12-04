import { useEffect, useState } from 'react';
import { publicVideoClasses } from '../lib/api';
import { ensureSignedIn } from '../lib/drive';
import { TargetIcon } from './icons';
import VideoSubmit from './VideoSubmit';
import { kindInfo } from '../lib/videoKinds';

const LAST_CLASS_KEY = 'archery_public_video_class';

// 첫 화면 "수행평가 영상 제출": 로그인 없이 반 → 명렬표에서 이름 → 영상 종류 → 촬영/올리기 (캐치볼 앱 방식).
// 주소 끝에 #video 를 붙이면 바로 이 화면이 열린다(제출용 QR).
export default function PublicVideoSubmit({ onExit, initialKind = null }) {
  const [classes, setClasses] = useState(null);
  const [error, setError] = useState('');
  const [classId, setClassId] = useState(() => {
    try { return localStorage.getItem(LAST_CLASS_KEY) || ''; } catch { return ''; }
  });

  useEffect(() => {
    let cancelled = false;
    ensureSignedIn()
      .then(() => publicVideoClasses())
      .then((rows) => { if (!cancelled) setClasses(rows); })
      .catch((e) => { if (!cancelled) { setClasses([]); setError(e?.message || '반 목록을 불러오지 못했어요.'); } });
    return () => { cancelled = true; };
  }, []);

  // 같은 반 이름이 여러 선생님에게 있으면 선생님 아이디를 붙여 구분
  const dup = (name) => (classes || []).filter((c) => c.class_name === name).length > 1;
  const current = (classes || []).find((c) => c.class_id === classId) || null;

  function pickClass(id) {
    setClassId(id);
    try { if (id) localStorage.setItem(LAST_CLASS_KEY, id); } catch { /* 무시 */ }
  }

  return (
    <div className="app-shell">
      <div className="app-header">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="brand-row">
            <TargetIcon size={20} />
            <h1>수행평가 영상 제출</h1>
          </div>
          <button
            type="button"
            onClick={onExit}
            style={{ background: 'none', border: '1px solid rgba(255,255,255,0.5)', color: '#fff', borderRadius: 8, padding: '5px 9px', fontSize: 12, cursor: 'pointer' }}
          >
            처음으로
          </button>
        </div>
        <div className="sub">{initialKind ? `${kindInfo(initialKind).icon} ${kindInfo(initialKind).label} · ` : ''}로그인 없이 · 명렬표에서 이름을 골라 내요</div>
      </div>
      <div className="app-main">
        <div className="card">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>우리 반</div>
          {classes === null && <p className="muted" style={{ margin: 0 }}>반 목록 불러오는 중...</p>}
          {error && <div className="msg msg-error">⚠️ {error}</div>}
          {classes && classes.length === 0 && !error && (
            <div className="msg msg-error">아직 영상을 받을 수 있는 반이 없어요. 선생님께 알려 주세요.</div>
          )}
          {classes && classes.length > 0 && (
            <div className="field" style={{ marginBottom: 0 }}>
              <select aria-label="반 고르기" value={current ? classId : ''} onChange={(e) => pickClass(e.target.value)}>
                <option value="">반을 골라 주세요</option>
                {classes.map((c) => (
                  <option key={c.class_id} value={c.class_id}>{c.class_name}{dup(c.class_name) ? ` (${c.teacher_name} 선생님)` : ''}</option>
                ))}
              </select>
            </div>
          )}
        </div>
        {current && <VideoSubmit key={current.class_id} publicClassId={current.class_id} initialKind={initialKind} />}
      </div>
    </div>
  );
}
