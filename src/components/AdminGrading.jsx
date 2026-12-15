import { useEffect, useRef, useState } from 'react';
import {
  adminListStudents, adminListArcheryGrades, adminUpsertArcheryGrade,
  adminListAssessmentResults, adminListVideoSubmissions, adminListGradeMemos, adminSetGradeMemo,
  adminMarkVideoReviewed,
} from '../lib/api';
import { VIDEO_KINDS, kindOf } from '../lib/videoKinds';
import DriveConnect from './DriveConnect';
import VideoReview from './VideoReview';
import ShotMarker from './ShotMarker';
import PostureToggles from './PostureToggles';
import AiPostureSuggest from './AiPostureSuggest';
import { scoreAccuracy, scorePosture, scoreReflection, buildGradesCsv } from '../lib/archeryScore';

const SHOT_COUNT = 8;
const NO_SHOTS = Array(SHOT_COUNT).fill(false);
const EMPTY_MARKS = Array(SHOT_COUNT).fill(null); // 아직 안 쏜(입력 안 한) 발
const FOCUS = [
  { key: 'all', label: '전체 채점' },
  { key: 'record', label: '🎯 정확도(기록 영상)' },
  { key: 'posture', label: '🧍 자세(자세평가 영상)' },
];

const DEFAULT_GRADE = {
  hits: 0, shots: NO_SHOTS, accAbsent: false,
  stance: false, draw: false, anchor: false, posAbsent: false,
  // 성찰(양궁 성장일지)은 기본 만점(2·2·2 → 5점). 학생별로 직접 낮출 수 있음.
  sincerity: 2, technique: 2, lifelink: 2, refAbsent: false,
};

// 발별 기록이 없던 예전 저장값은 명중 발수만큼 앞에서부터 명중으로 채워 보여준다.
function shotsFromRow(row) {
  // 아직 입력 안 한 발(null)은 비워 둔 채로 다시 보여 줌(자동 저장된 중간 상태)
  if (Array.isArray(row.shots) && row.shots.length === SHOT_COUNT) return row.shots.map((x) => (x == null ? null : !!x));
  return NO_SHOTS.map((_, i) => i < row.hits);
}

const REFLECTION_LEVELS = [
  { value: 0, label: '미흡' },
  { value: 1, label: '부분' },
  { value: 2, label: '충족' },
];

function toGradeState(row) {
  if (!row) return { ...DEFAULT_GRADE };
  return {
    hits: row.hits, shots: shotsFromRow(row), accAbsent: row.acc_absent,
    stance: row.stance, draw: row.draw, anchor: row.anchor, posAbsent: row.pos_absent,
    sincerity: row.sincerity, technique: row.technique, lifelink: row.lifelink, refAbsent: row.ref_absent,
  };
}

function Segmented({ value, onChange }) {
  return (
    <div className="pill-row" style={{ marginBottom: 0 }}>
      {REFLECTION_LEVELS.map((lv) => (
        <button
          key={lv.value}
          type="button"
          className={`pill ${value === lv.value ? 'active' : ''}`}
          onClick={() => onChange(lv.value)}
        >
          {lv.label}
        </button>
      ))}
    </div>
  );
}

// focus: all | record(정확도만, 기록 영상) | posture(자세만, 자세평가 영상)
// 크게 보기에서 영상 조작(입력판 안): 5초 앞뒤, 재생/멈춤, 속도
function TheaterMedia() {
  const v = () => document.querySelector('video.video-box');
  const [rate, setRate] = useState(1);
  const btn = { padding: '7px 0', fontSize: 13.5, flex: 1 };
  return (
    <div className="row" style={{ gap: 4, marginBottom: 10 }}>
      <button type="button" className="btn btn-outline" style={btn} onClick={() => { const x = v(); if (x) x.currentTime = Math.max(0, x.currentTime - 5); }}>◀ 5초</button>
      <button type="button" className="btn btn-outline" style={btn} onClick={() => { const x = v(); if (x) { if (x.paused) x.play().catch(() => {}); else x.pause(); } }}>⏯ 재생/멈춤</button>
      <button type="button" className="btn btn-outline" style={btn} onClick={() => { const x = v(); if (x) x.currentTime += 5; }}>5초 ▶</button>
      <button type="button" className="btn btn-outline" style={{ ...btn, flex: 0.8 }} onClick={() => { const r = rate >= 2 ? 0.5 : rate + 0.5; setRate(r); const x = v(); if (x) x.playbackRate = r; }}>{rate}배</button>
    </div>
  );
}

// 학생별 메모(선생님만 봄). 쓰고 잠깐 멈추면 자동 저장, 화면을 떠날 때 남은 것도 저장.
function DockHint({ text, btn, onClick }) {
  return (
    <div className="dock-hint">
      <span>{text}</span>
      <button type="button" className="btn btn-outline" onClick={onClick}>{btn}</button>
    </div>
  );
}

function MemoBox({ studentId, initial = '', onSaved, compact = false }) {
  const [text, setText] = useState(initial);
  const [status, setStatus] = useState(''); // '' | saving | saved | error
  const [err, setErr] = useState('');
  const pending = useRef(null);
  const timer = useRef(null);
  const saveRef = useRef(null);
  async function save() {
    clearTimeout(timer.current);
    if (pending.current == null) return;
    const v = pending.current;
    pending.current = null;
    setStatus('saving');
    try { await adminSetGradeMemo(studentId, v); onSaved?.(studentId, v.trim() ? v : ''); setStatus('saved'); setErr(''); }
    catch (e) { setStatus('error'); setErr(e?.message || '메모 저장 실패'); }
  }
  useEffect(() => { saveRef.current = save; });
  useEffect(() => () => { saveRef.current?.(); }, []);
  function change(v) {
    setText(v);
    pending.current = v;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => saveRef.current?.(), 800);
  }
  return (
    <div className={`memo-box${compact ? ' compact' : ''}`}>
      <textarea
        value={text}
        onChange={(e) => change(e.target.value)}
        onBlur={() => saveRef.current?.()}
        onKeyDown={(e) => { if (compact && (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing))) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }}
        rows={compact ? 1 : 3}
        maxLength={2000}
        placeholder="📝 메모 (나만 보여요) — 예: 3번째 발 앵커 흔들림, 재촬영 필요"
        aria-label="채점 메모"
      />
      {(status || err) && (
        <span className={`memo-status${status === 'error' ? ' err' : ''}`}>
          {status === 'saving' ? '메모 저장 중…' : status === 'saved' ? '✓ 메모 저장됨' : err}
        </span>
      )}
    </div>
  );
}

function GradingForm({ student, initialGrade, videos, onDeleteVideo, onSaved, onBack, onNext, students = [], onChangeVideo = null, focus = 'all', theater = false, onTheater = null, prefetch = null, memo = '', onMemoSaved = null, onFocus = null, onMarkReviewed = null }) {
  const [g, setG] = useState(initialGrade);
  // 지금 보는 영상 + 채점하면 그 영상에 「평가함」 자동 표시(자세 체크 → 자세평가 영상, O/X → 기록 영상)
  const currentVideoRef = useRef(null);
  const markedRef = useRef(new Set());
  const [viewKind, setViewKind] = useState(null); // 지금 보는 영상 종류
  const [kindReq, setKindReq] = useState(null);
  function autoMark(kind) {
    if (!onMarkReviewed) return;
    const cur = currentVideoRef.current;
    const v = cur && (!kind || kindOf(cur) === kind) ? cur : kind ? videos.find((x) => kindOf(x) === kind) : null;
    if (!v || v.reviewed_at || markedRef.current.has(v.id)) return;
    markedRef.current.add(v.id); // 실패해도(SQL 전) 같은 영상으로 계속 요청하지 않게
    onMarkReviewed(v, true).catch(() => {});
  }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [auto, setAuto] = useState(''); // 자동 저장 상태: '' | saving | saved | error
  // 바꿀 때마다 잠깐 뒤 자동 저장(아직 안 누른 발은 빈칸 그대로). 화면을 떠날 때 남은 것도 저장.
  const pendingRef = useRef(null);
  const timerRef = useRef(null);
  const studentId = student.student_id;
  async function flushAuto() {
    clearTimeout(timerRef.current);
    const snap = pendingRef.current;
    if (!snap) return;
    pendingRef.current = null;
    setAuto('saving');
    try {
      await adminUpsertArcheryGrade(studentId, snap);
      onSaved(studentId, snap);
      setAuto('saved');
    } catch (e) {
      setAuto('error');
      setError(e?.message || '자동 저장에 실패했어요.');
    }
  }
  useEffect(() => () => { if (pendingRef.current) { clearTimeout(timerRef.current); const snap = pendingRef.current; pendingRef.current = null; adminUpsertArcheryGrade(studentId, snap).then(() => onSaved(studentId, snap)).catch(() => {}); } }, [studentId]); // eslint-disable-line react-hooks/exhaustive-deps

  function set(patch) {
    setSaved(false);
    const keys = Object.keys(patch);
    if (keys.some((k) => ['stance', 'draw', 'anchor', 'posAbsent'].includes(k))) autoMark('posture');
    if (keys.some((k) => ['shots', 'hits', 'accAbsent'].includes(k))) autoMark('record');
    setG((cur) => {
      const next = { ...cur, ...patch };
      pendingRef.current = next;
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flushAuto, 700);
      return next;
    });
  }
  function togglePosture(key) { set({ [key]: !g[key] }); }

  function setMarks(marks) {
    set({ shots: marks, hits: marks.filter((x) => x === true).length });
  }
  const showAcc = focus !== 'posture';
  const showPos = focus !== 'record';
  const showRef = focus === 'all';
  const accDock = showAcc && !g.accAbsent;
  const posDock = showPos && !g.posAbsent;
  // 화면 아래 입력판: 자세·정확도 둘 다(보는 영상 종류와 상관없이 영상 보면서 바로 누르게)
  const dock = accDock || posDock;

  // 아래 고정 채점 칸 높이만큼 빈칸을 둬서, 맨 아래 내용(총점·저장)이 가려지지 않게
  const dockRef = useRef(null);
  const [dockH, setDockH] = useState(300);
  useEffect(() => {
    const el = dockRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setDockH(Math.ceil(el.getBoundingClientRect().height) + 16));
    ro.observe(el);
    return () => ro.disconnect();
  }, [dock]);

  const accuracy = scoreAccuracy(g.hits, g.accAbsent);
  const posture = scorePosture(g.stance, g.draw, g.anchor, g.posAbsent);
  const reflection = scoreReflection(g.sincerity, g.technique, g.lifelink, g.refAbsent);
  const total = accuracy + posture + reflection;

  async function handleSave(goNext) {
    const empty = g.shots.filter((x) => x == null).length;
    if (showAcc && !g.accAbsent && empty > 0 && !window.confirm(`아직 ${empty}발을 입력하지 않았어요. 입력 안 한 발은 불발로 저장할까요?`)) return;
    autoMark(null);
    clearTimeout(timerRef.current);
    pendingRef.current = null;
    setSaving(true);
    setError('');
    try {
      const filled = { ...g, shots: g.shots.map((x) => x === true) };
      await adminUpsertArcheryGrade(student.student_id, filled);
      setSaved(true);
      onSaved(student.student_id, filled);
      if (goNext) onNext();
    } catch (err) {
      setError(err.message || '저장에 실패했어요.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px' }}>
        <button className="btn btn-outline" type="button" onClick={onBack} aria-label="학생 명단으로" style={{ padding: '9px 12px', flexShrink: 0 }}>←</button>
        <h2 style={{ margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {student.student_number} {student.name} 채점
        </h2>
      </div>

      {videos.length > 0 && <VideoReview videos={videos} onDeleted={onDeleteVideo} students={students} onChanged={onChangeVideo} initialKind={focus === 'all' ? null : focus} compactVideo onTheater={dock && onTheater ? () => onTheater(true) : null} prefetch={prefetch}
        onSelect={(v) => { currentVideoRef.current = v; if (v) setViewKind(kindOf(v)); }} onReviewed={onMarkReviewed}
        onKindChange={setViewKind} requestKind={kindReq} />}
      {videos.length === 0 && focus !== 'all' && <div className="card muted">이 학생은 아직 영상을 내지 않았어요.</div>}

      {showAcc && <div className="card">
        <h2>① 슈팅 정확도 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>— {accuracy} / 10점</span></h2>
        <label className="checkbox-row">
          <input type="checkbox" checked={g.accAbsent} onChange={(e) => set({ accAbsent: e.target.checked })} />
          자율적 미참여 (기본점수 4점)
        </label>
        {!g.accAbsent && (
          <p style={{ margin: '8px 0 0', fontSize: 14 }}>
            명중 <b>{g.hits}</b> / {SHOT_COUNT}발 · <span style={{ letterSpacing: 2, fontWeight: 800 }}>{g.shots.map((x) => (x === true ? 'O' : x === false ? 'X' : '·')).join('')}</span>
            <span className="muted" style={{ display: 'block', fontSize: 12.5 }}>👇 화면 아래 O/X 를 영상 보면서 누르세요. (컴퓨터: O·X 키, 스페이스=재생/멈춤, ←/→=5초)</span>
          </p>
        )}
      </div>}
      {theater && dock && (
        <>
          <div className="theater-bg" />
          <button type="button" className="theater-exit" onClick={() => onTheater(false)}>✕ 작게 보기</button>
        </>
      )}
      {dock && (
        <div className="shot-dock" ref={dockRef}>
          {theater && <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 8 }}>{student.student_number} {student.name}</div>}
          {videos.length > 0 && (
            <div className="dock-kinds" role="group" aria-label="볼 영상 고르기">
              {VIDEO_KINDS.map((k) => {
                const n = videos.filter((v) => kindOf(v) === k.key).length;
                return (
                  <button key={k.key} type="button" disabled={!n}
                    className={`dock-kind ${k.key}${viewKind === k.key ? ' on' : ''}`}
                    onClick={() => setKindReq({ kind: k.key, at: Date.now() })}>
                    {k.icon} {k.label}{n ? '' : ' 없음'}
                  </button>
                );
              })}
            </div>
          )}
          {theater && <TheaterMedia />}
          {posDock && (
            <div style={{ marginBottom: accDock ? 10 : 0, paddingBottom: accDock ? 10 : 0, borderBottom: accDock ? '1px solid #ece9e0' : 'none' }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, fontSize: 14 }}>
                <b style={{ color: 'var(--primary)' }}>🧍 자세 — 충족한 것 누르기</b>
                <b>자세 {posture} / 5</b>
              </div>
              <PostureToggles g={g} onToggle={togglePosture} compact keys mediaKeys={!accDock} />
              {videos.length > 0 && <AiPostureSuggest g={g} onApply={set} compact />}
            </div>
          )}
          {accDock && <ShotMarker marks={g.shots} onChange={setMarks} compact />}
          {/* 안 보이는 체크 칸이 왜 안 보이는지 + 바로 다시 켜기 */}
          {!showAcc && onFocus && <DockHint text="🎯 O/X(정확도)는 「자세」 모드라 숨겨져 있어요." btn="O/X도 같이 체크" onClick={() => onFocus('all')} />}
          {showAcc && g.accAbsent && <DockHint text="🎯 정확도가 「자율적 미참여」로 체크돼 있어 O/X가 숨겨졌어요." btn="미참여 풀기" onClick={() => set({ accAbsent: false })} />}
          {!showPos && onFocus && <DockHint text="🧍 자세 체크는 「정확도」 모드라 숨겨져 있어요." btn="자세도 같이 체크" onClick={() => onFocus('all')} />}
          {showPos && g.posAbsent && <DockHint text="🧍 자세가 「자율적 미참여」로 체크돼 있어 숨겨졌어요." btn="미참여 풀기" onClick={() => set({ posAbsent: false })} />}
          <MemoBox studentId={studentId} initial={memo} onSaved={onMemoSaved} compact />
          <div className="row" style={{ alignItems: 'center', gap: 8, marginTop: 8 }}>
            <span className="muted" style={{ fontSize: 12, flex: 1 }}>
              {auto === 'saving' ? '저장 중…' : auto === 'saved' ? '✓ 자동 저장됨' : auto === 'error' ? '⚠️ 자동 저장 실패' : '누르면 자동 저장돼요'}
            </span>
            {onNext && (!accDock || g.shots.every((x) => x != null)) && (
              <button className="btn btn-accent" type="button" onClick={async () => { autoMark(null); await flushAuto(); onNext(); }} style={{ padding: '8px 14px' }}>
                다음 학생 ▶
              </button>
            )}
          </div>
        </div>
      )}

      {showPos && <div className="card">
        <h2>② 슈팅 자세 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>— {posture} / 5점</span></h2>
        <label className="checkbox-row">
          <input type="checkbox" checked={g.posAbsent} onChange={(e) => set({ posAbsent: e.target.checked })} />
          자율적 미참여 (기본점수 2점)
        </label>
        {!g.posAbsent && (
          <div style={{ marginTop: 8 }}>
            {posDock
              ? <p className="muted" style={{ margin: 0, fontSize: 13 }}>{['stance', 'draw', 'anchor'].map((k) => `${{ stance: '스탠스', draw: '드로우', anchor: '앵커' }[k]} ${g[k] ? '✓' : '○'}`).join(' · ')} — 👇 화면 아래에서 누르세요 (컴퓨터: S·D·A 키)</p>
              : <PostureToggles g={g} onToggle={togglePosture} />}
          </div>
        )}
      </div>}

      {showRef && <div className="card">
        <h2>③ 성찰 기록 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>— {reflection} / 5점</span></h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 12.5 }}>학기 말에 종합해서 1회만 입력하세요(매 차시 기록 횟수 자체는 점수화하지 않음).</p>
        <label className="checkbox-row">
          <input type="checkbox" checked={g.refAbsent} onChange={(e) => set({ refAbsent: e.target.checked })} />
          자율적 미참여 (기본점수 2점)
        </label>
        {!g.refAbsent && (
          <div className="stack" style={{ marginTop: 4 }}>
            <div className="field">
              <label>성실한 기록 — 차시별 명상·집중 기록을 꾸준히 남겼는가</label>
              <Segmented value={g.sincerity} onChange={(v) => set({ sincerity: v })} />
            </div>
            <div className="field">
              <label>심리조절 기법 — 사용한 심리조절·집중 방법을 서술했는가</label>
              <Segmented value={g.technique} onChange={(v) => set({ technique: v })} />
            </div>
            <div className="field">
              <label>삶과 연계 — 익힌 방법을 자신의 삶에 연결하려 했는가</label>
              <Segmented value={g.lifelink} onChange={(v) => set({ lifelink: v })} />
            </div>
          </div>
        )}
      </div>}

      {!dock && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>📝 메모</h2>
          <MemoBox studentId={studentId} initial={memo} onSaved={onMemoSaved} />
        </div>
      )}

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>{focus === 'record' ? `정확도 ${accuracy} / 10 · 총점` : focus === 'posture' ? `자세 ${posture} / 5 · 총점` : '총점'}</h2>
          <b style={{ fontSize: 22 }}>{total} / 20</b>
        </div>
        {error && <div className="msg msg-error" style={{ marginTop: 10 }}>{error}</div>}
        {saved && <div className="msg msg-ok" style={{ marginTop: 10 }}>저장했어요.</div>}
        <div className="row" style={{ marginTop: 10 }}>
          {onNext && (
            <button className="btn btn-accent" type="button" onClick={() => handleSave(true)} disabled={saving} style={{ flex: 1 }}>
              {saving ? '저장 중...' : '저장하고 다음 학생 ▶'}
            </button>
          )}
          <button className={`btn ${onNext ? 'btn-outline' : 'btn-accent'}`} type="button" onClick={() => handleSave(false)} disabled={saving} style={onNext ? {} : { flex: 1 }}>
            {saving && !onNext ? '저장 중...' : '저장'}
          </button>
        </div>
      </div>
      {dock && <div className="shot-dock-spacer" style={{ height: dockH }} />}
    </div>
  );
}

export default function AdminGrading({ classId }) {
  // 크게 보기: 다음 학생으로 넘어가도 그대로 유지
  const [theater, setTheater] = useState(false);
  useEffect(() => {
    if (!theater) return undefined;
    document.body.classList.add('theater');
    // 컴퓨터·안드로이드는 화면 전체(브라우저 주소창까지 숨김). 안 되는 폰(아이폰)은 화면 안에서 가득.
    try { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); } catch { /* 무시 */ }
    const onFs = () => { if (!document.fullscreenElement) setTheater(false); };
    const onKey = (e) => { if (e.key === 'Escape') setTheater(false); };
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('theater');
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('keydown', onKey);
      try { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); } catch { /* 무시 */ }
    };
  }, [theater]);
  const [focus, setFocus] = useState(() => { try { return localStorage.getItem('archery_grading_focus') || 'all'; } catch { return 'all'; } });
  const pickFocus = (f) => { setFocus(f); try { localStorage.setItem('archery_grading_focus', f); } catch { /* 무시 */ } };
  const [students, setStudents] = useState([]);
  const [gradesByStudent, setGradesByStudent] = useState({});
  const [memos, setMemos] = useState({}); // 학생 id → 메모
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [initialGrade, setInitialGrade] = useState(null);
  const [videos, setVideos] = useState([]); // 최신순
  const [videosError, setVideosError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [s, grades] = await Promise.all([adminListStudents(classId), adminListArcheryGrades(classId)]);
        if (cancelled) return;
        setStudents(s);
        setGradesByStudent(Object.fromEntries(grades.map((g) => [g.student_id, g])));
        adminListGradeMemos(classId).then((r) => { if (!cancelled) setMemos(r.memos); }).catch(() => {});
      } catch (err) {
        if (!cancelled) setError(err.message || '명단을 불러오지 못했어요.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [classId]);

  // 영상 목록은 따로: 못 불러와도(영상 SQL을 아직 안 돌렸어도) 채점은 그대로 쓸 수 있게.
  // 수업 중 학생들이 계속 내므로 30초마다·화면으로 돌아올 때마다 다시 불러온다.
  const [videosAt, setVideosAt] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const load = () => adminListVideoSubmissions(classId)
      .then((v) => { if (!cancelled) { setVideos(v); setVideosError(''); setVideosAt(new Date()); } })
      .catch((e) => { if (!cancelled) setVideosError(e?.message || '영상 목록을 불러오지 못했어요.'); });
    load();
    const id = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelled = true; clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [classId]);

  async function refreshVideos() {
    setRefreshing(true);
    try { setVideos(await adminListVideoSubmissions(classId)); setVideosError(''); setVideosAt(new Date()); }
    catch (e) { setVideosError(e?.message || '영상 목록을 불러오지 못했어요.'); }
    finally { setRefreshing(false); }
  }

  const videosByStudent = {};
  for (const v of videos) (videosByStudent[v.student_id] ||= []).push(v);

  // 평가한 영상 표시(바로 화면에 반영하고, 실패하면 되돌림)
  async function markReviewed(video, reviewed = true) {
    if (!video || (reviewed && video.reviewed_at)) return;
    const prev = video.reviewed_at || null;
    const put = (at) => setVideos((vs) => vs.map((v) => (v.id === video.id ? { ...v, reviewed_at: at } : v)));
    put(reviewed ? new Date().toISOString() : null);
    try { put(await adminMarkVideoReviewed(video.id, reviewed)); setReviewErr(''); }
    catch (e) { put(prev); if (/SQL/.test(e?.message || '')) setReviewErr(e.message); throw e; }
  }
  const unseen = (sid, kind = null) => (videosByStudent[sid] || []).some((v) => !v.reviewed_at && (!kind || kindOf(v) === kind));
  const [onlyUnseen, setOnlyUnseen] = useState(false);
  const [reviewErr, setReviewErr] = useState('');

  // 다음 학생: 전체 채점이면 "영상은 냈는데 아직 채점 안 한" 학생, 정확도/자세만이면 그 영상을 낸 다음 학생
  function nextStudentAfter(studentId) {
    const after = students.slice(students.findIndex((s) => s.student_id === studentId) + 1);
    // 아직 평가 안 한 영상이 있는 다음 학생이 먼저
    const fresh = after.find((s) => unseen(s.student_id, focus === 'all' ? null : focus));
    if (fresh) return fresh;
    if (focus !== 'all') return after.find((s) => (videosByStudent[s.student_id] || []).some((v) => kindOf(v) === focus)) || after[0] || null;
    return after.find((s) => videosByStudent[s.student_id]?.length && !gradesByStudent[s.student_id]) || after[0] || null;
  }

  async function openStudent(student) {
    setSelectedStudent(student);
    const existing = gradesByStudent[student.student_id];
    if (existing) {
      setInitialGrade(toGradeState(existing));
      return;
    }
    // 아직 채점 안 한 학생이면, 카메라 자동판정(수행평가 탭)에 기록된 첫 8발의
    // 명중/불발을 순서대로 미리 채워준다(없으면 전부 불발로 시작).
    let shots = EMPTY_MARKS; // 아직 안 쏜 발은 비워 두고 ⭕/❌ 로 1번부터 차례로 입력
    try {
      const auto = await adminListAssessmentResults(student.student_id); // 오래된 순
      shots = EMPTY_MARKS.map((_, i) => (auto[i] ? !!auto[i].passed : null));
    } catch {
      // 자동판정 기록을 못 가져와도 전부 불발로 시작하면 되니 조용히 무시
    }
    setInitialGrade({ ...DEFAULT_GRADE, shots, hits: shots.filter((x) => x === true).length });
  }

  function handleSaved(studentId, g) {
    const accuracy = scoreAccuracy(g.hits, g.accAbsent);
    const posture = scorePosture(g.stance, g.draw, g.anchor, g.posAbsent);
    const reflection = scoreReflection(g.sincerity, g.technique, g.lifelink, g.refAbsent);
    setGradesByStudent((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId], student_id: studentId,
        hits: g.hits, shots: g.shots, acc_absent: g.accAbsent, stance: g.stance, draw: g.draw, anchor: g.anchor, pos_absent: g.posAbsent,
        sincerity: g.sincerity, technique: g.technique, lifelink: g.lifelink, ref_absent: g.refAbsent,
        accuracy_score: accuracy, posture_score: posture, reflection_score: reflection, total_score: accuracy + posture + reflection,
      },
    }));
  }

  function handleExportCsv() {
    const rows = students.map((s) => {
      const grade = gradesByStudent[s.student_id];
      const state = toGradeState(grade);
      return {
        studentNumber: s.student_number, studentName: s.name,
        ...state,
        accuracy: grade ? grade.accuracy_score : '', posture: grade ? grade.posture_score : '', reflection: grade ? grade.reflection_score : 5, // 성찰(성장일지)은 채점 전이어도 만점
        total: grade ? grade.total_score : '',
        memo: memos[s.student_id] || '',
      };
    });
    const csv = buildGradesCsv(rows);
    const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'archery_grades.csv'; // 한글 파일명을 download 속성에 쓰면 일부 브라우저에서 파일명이 깨짐
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  if (loading) return <div className="card center muted">불러오는 중...</div>;
  if (error) return <div className="card msg msg-error">{error}</div>;

  if (selectedStudent && !initialGrade) return <div className="card center muted">불러오는 중...</div>;

  if (selectedStudent && initialGrade) {
    const next = nextStudentAfter(selectedStudent.student_id);
    // 다음 학생이 볼 영상(지금 영상을 다 받으면 미리 받아 둠 → 「다음 학생」 누르면 바로 나옴)
    const nextVids = next ? videosByStudent[next.student_id] || [] : [];
    const nextKind = focus !== 'all' ? focus : nextVids.some((v) => kindOf(v) === 'record') ? 'record' : 'posture';
    const nv = nextVids.find((v) => kindOf(v) === nextKind);
    return (
      <GradingForm
        key={selectedStudent.student_id}
        student={selectedStudent}
        initialGrade={initialGrade}
        videos={videosByStudent[selectedStudent.student_id] || []}
        onDeleteVideo={(id) => setVideos((prev) => prev.filter((v) => v.id !== id))}
        students={students}
        onChangeVideo={(row) => setVideos((prev) => prev.map((v) => (v.id === row.id ? { ...v, ...row } : v)))}
        focus={focus}
        theater={theater}
        onTheater={setTheater}
        memo={memos[selectedStudent.student_id] || ''}
        onFocus={pickFocus}
        onMarkReviewed={markReviewed}
        onMemoSaved={(id, m) => setMemos((prev) => { const n = { ...prev }; if (m) n[id] = m; else delete n[id]; return n; })}
        prefetch={nv?.drive_file_id ? { fileId: nv.drive_file_id, size: nv.size_bytes || 0 } : null}
        onSaved={handleSaved}
        onBack={() => { setTheater(false); setSelectedStudent(null); setInitialGrade(null); }}
        onNext={next ? () => { setInitialGrade(null); openStudent(next); window.scrollTo(0, 0); } : null}
      />
    );
  }

  return (
    <>
    <DriveConnect />
    {videosError && <div className="msg msg-error">영상 목록을 불러오지 못했어요({videosError}). 영상 제출용 SQL을 아직 실행하지 않았다면 실행해 주세요. 채점은 그대로 할 수 있어요.</div>}
    <div className="card">
      <h2>📝 수행평가 채점 (정확도10 + 자세5 + 성찰5 = 20점)</h2>
      <div className="pill-row">
        {FOCUS.map((f) => (
          <button key={f.key} type="button" className={`pill ${focus === f.key ? 'active' : ''}`} onClick={() => pickFocus(f.key)}>{f.label}</button>
        ))}
      </div>
      {focus !== 'all' && (
        <p className="muted" style={{ marginTop: 0, fontSize: 12.5 }}>
          {focus === 'record' ? '🎯 기록 영상을 보면서 정확도(O/X)만 채점해요.' : '🧍 자세평가 영상을 보면서 자세만 채점해요.'} 「저장하고 다음 학생」은 그 영상을 낸 다음 학생으로 가요.
        </p>
      )}
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>학생을 눌러 채점하세요. 저장은 학생별로 덮어쓰기 돼요(다시 열어서 고칠 수 있어요).</p>
      {reviewErr && <div className="msg msg-error" style={{ marginBottom: 8, fontSize: 13 }}>⚠️ {reviewErr}</div>}
      <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <span className="muted" style={{ fontSize: 12.5 }}>
          영상 {videos.length}개{videosAt ? ` · ${String(videosAt.getHours()).padStart(2, '0')}:${String(videosAt.getMinutes()).padStart(2, '0')}:${String(videosAt.getSeconds()).padStart(2, '0')} 기준 (30초마다 자동)` : ''}
        </span>
        <button type="button" className={`pill ${onlyUnseen ? 'active' : ''}`} style={{ padding: '6px 10px', fontSize: 12.5 }} onClick={() => setOnlyUnseen((v) => !v)}>
          👀 안 본 영상만{(() => { const n = students.filter((s) => unseen(s.student_id, focus === 'all' ? null : focus)).length; return n ? ` (${n}명)` : ''; })()}
        </button>
        <button type="button" className="btn btn-outline" style={{ padding: '6px 10px', fontSize: 12.5 }} onClick={refreshVideos} disabled={refreshing}>{refreshing ? '불러오는 중...' : '🔄 새로고침'}</button>
      </div>
      {students.length === 0 && <p className="muted">아직 등록된 학생이 없어요.</p>}
      {students.length > 0 && (
        <>
          <div className="scroll-x">
            <table className="admin-table">
              <thead><tr><th>학번</th><th>이름</th><th>영상</th>{focus !== 'posture' && <th>정확도</th>}{focus !== 'record' && <th>자세</th>}{focus === 'all' && <th>성찰</th>}<th>총점</th><th>메모</th></tr></thead>
              <tbody>
                {students.map((s) => {
                  const grade = gradesByStudent[s.student_id];
                  const theirs = videosByStudent[s.student_id] || [];
                  // 종류별 개수(같은 종류를 두 번 낸 학생은 숫자로 — 잘못 낸 영상이 섞였는지 보기 쉽게)
                  // 종류별: 낸 개수 + 평가했으면 ✓, 아직 안 본 영상이 있으면 「안 봄」
                  const kindsIn = VIDEO_KINDS.filter((k) => focus === 'all' || k.key === focus).map((k) => {
                    const of = theirs.filter((v) => kindOf(v) === k.key);
                    if (!of.length) return null;
                    const done = of.every((v) => v.reviewed_at);
                    return (
                      <span key={k.key} className={`vk ${done ? 'done' : 'new'}`} title={`${k.label} ${of.length}개 · ${done ? '평가함' : '아직 안 본 영상 있음'}`}>
                        {k.icon}{of.length > 1 ? of.length : ''}{done ? '✓' : ''}
                      </span>
                    );
                  }).filter(Boolean);
                  if (onlyUnseen && !unseen(s.student_id, focus === 'all' ? null : focus)) return null;
                  return (
                    <tr key={s.student_id} onClick={() => openStudent(s)} style={{ cursor: 'pointer' }}>
                      <td>{s.student_number}</td>
                      <td style={{ textDecoration: 'underline' }}>{s.name}</td>
                      <td>{kindsIn.length ? kindsIn : '-'}</td>
                      {focus !== 'posture' && <td>{grade ? `${grade.accuracy_score}${Array.isArray(grade.shots) ? ` (${grade.shots.map((x) => (x == null ? '·' : x ? 'O' : 'X')).join('')})` : ''}` : '-'}</td>}
                      {focus !== 'record' && <td>{grade ? grade.posture_score : '-'}</td>}
                      {focus === 'all' && <td title={grade ? '' : '성찰(성장일지)은 채점 전이어도 기본 만점'}>{grade ? grade.reflection_score : 5}</td>}
                      <td><b>{grade ? grade.total_score : '-'}</b></td>
                      <td className="memo-cell" title={memos[s.student_id] || ''}>{memos[s.student_id] || ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button className="btn btn-outline btn-block" type="button" onClick={handleExportCsv} style={{ marginTop: 10 }}>
            CSV로 내보내기
          </button>
        </>
      )}
    </div>
    </>
  );
}
