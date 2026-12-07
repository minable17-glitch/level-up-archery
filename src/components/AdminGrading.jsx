import { useEffect, useState } from 'react';
import {
  adminListStudents, adminListArcheryGrades, adminUpsertArcheryGrade,
  adminListAssessmentResults, adminListVideoSubmissions,
} from '../lib/api';
import { VIDEO_KINDS, kindOf } from '../lib/videoKinds';
import DriveConnect from './DriveConnect';
import VideoReview from './VideoReview';
import { scoreAccuracy, scorePosture, scoreReflection, buildGradesCsv } from '../lib/archeryScore';

const SHOT_COUNT = 8;
const NO_SHOTS = Array(SHOT_COUNT).fill(false);

const DEFAULT_GRADE = {
  hits: 0, shots: NO_SHOTS, accAbsent: false,
  stance: false, draw: false, anchor: false, posAbsent: false,
  sincerity: 0, technique: 0, lifelink: 0, refAbsent: false,
};

// 발별 기록이 없던 예전 저장값은 명중 발수만큼 앞에서부터 명중으로 채워 보여준다.
function shotsFromRow(row) {
  if (Array.isArray(row.shots) && row.shots.length === SHOT_COUNT) return row.shots.map(Boolean);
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

function GradingForm({ student, initialGrade, videos, onDeleteVideo, onSaved, onBack, onNext, students = [], onChangeVideo = null }) {
  const [g, setG] = useState(initialGrade);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  function set(patch) {
    setSaved(false);
    setG((cur) => ({ ...cur, ...patch }));
  }

  function toggleShot(i) {
    const shots = g.shots.map((hit, idx) => (idx === i ? !hit : hit));
    set({ shots, hits: shots.filter(Boolean).length });
  }

  const accuracy = scoreAccuracy(g.hits, g.accAbsent);
  const posture = scorePosture(g.stance, g.draw, g.anchor, g.posAbsent);
  const reflection = scoreReflection(g.sincerity, g.technique, g.lifelink, g.refAbsent);
  const total = accuracy + posture + reflection;

  async function handleSave(goNext) {
    setSaving(true);
    setError('');
    try {
      await adminUpsertArcheryGrade(student.student_id, g);
      setSaved(true);
      onSaved(student.student_id, g);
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

      {videos.length > 0 && <VideoReview videos={videos} onDeleted={onDeleteVideo} students={students} onChanged={onChangeVideo} />}

      <div className="card">
        <h2>① 슈팅 정확도 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>— {accuracy} / 10점</span></h2>
        <label className="checkbox-row">
          <input type="checkbox" checked={g.accAbsent} onChange={(e) => set({ accAbsent: e.target.checked })} />
          자율적 미참여 (기본점수 4점)
        </label>
        {!g.accAbsent && (
          <div style={{ marginTop: 8 }}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span>누를 때마다 명중 ↔ 불발</span>
              <b>명중 {g.hits} / {SHOT_COUNT}발</b>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {g.shots.map((hit, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={hit}
                  aria-label={`${i + 1}번 ${hit ? '명중' : '불발'}`}
                  onClick={() => toggleShot(i)}
                  style={{
                    padding: '10px 0', borderRadius: 12, cursor: 'pointer', lineHeight: 1.3,
                    border: `2px solid ${hit ? '#2f7a4f' : '#d9d6cc'}`,
                    background: hit ? '#e5f3ec' : '#f4f2ec',
                    color: hit ? '#2f7a4f' : '#8a8f87',
                  }}
                >
                  <div style={{ fontSize: 12 }}>{i + 1}번</div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{hit ? '명중' : '불발'}</div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h2>② 슈팅 자세 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>— {posture} / 5점</span></h2>
        <label className="checkbox-row">
          <input type="checkbox" checked={g.posAbsent} onChange={(e) => set({ posAbsent: e.target.checked })} />
          자율적 미참여 (기본점수 2점)
        </label>
        {!g.posAbsent && (
          <div style={{ marginTop: 4 }}>
            <label className="checkbox-row">
              <input type="checkbox" checked={g.stance} onChange={(e) => set({ stance: e.target.checked })} />
              스탠스 — 발의 균형이 안정적인가
            </label>
            <label className="checkbox-row">
              <input type="checkbox" checked={g.draw} onChange={(e) => set({ draw: e.target.checked })} />
              드로우 — 당길 때 팔꿈치가 떨어지지 않는가
            </label>
            <label className="checkbox-row">
              <input type="checkbox" checked={g.anchor} onChange={(e) => set({ anchor: e.target.checked })} />
              앵커 — 일정한 고정점에 대는가
            </label>
          </div>
        )}
      </div>

      <div className="card">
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
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>총점</h2>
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
    </div>
  );
}

export default function AdminGrading({ classId }) {
  const [students, setStudents] = useState([]);
  const [gradesByStudent, setGradesByStudent] = useState({});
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

  // 다음 학생: 지금 학생 뒤에서 "영상은 냈는데 아직 채점 안 한" 학생을 먼저, 없으면 바로 다음 학생
  function nextStudentAfter(studentId) {
    const after = students.slice(students.findIndex((s) => s.student_id === studentId) + 1);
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
    let shots = NO_SHOTS;
    try {
      const auto = await adminListAssessmentResults(student.student_id); // 오래된 순
      shots = NO_SHOTS.map((_, i) => !!auto[i]?.passed);
    } catch {
      // 자동판정 기록을 못 가져와도 전부 불발로 시작하면 되니 조용히 무시
    }
    setInitialGrade({ ...DEFAULT_GRADE, shots, hits: shots.filter(Boolean).length });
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
        accuracy: grade ? grade.accuracy_score : '', posture: grade ? grade.posture_score : '', reflection: grade ? grade.reflection_score : '',
        total: grade ? grade.total_score : '',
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
    return (
      <GradingForm
        key={selectedStudent.student_id}
        student={selectedStudent}
        initialGrade={initialGrade}
        videos={videosByStudent[selectedStudent.student_id] || []}
        onDeleteVideo={(id) => setVideos((prev) => prev.filter((v) => v.id !== id))}
        students={students}
        onChangeVideo={(row) => setVideos((prev) => prev.map((v) => (v.id === row.id ? { ...v, ...row } : v)))}
        onSaved={handleSaved}
        onBack={() => { setSelectedStudent(null); setInitialGrade(null); }}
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
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>학생을 눌러 채점하세요. 저장은 학생별로 덮어쓰기 돼요(다시 열어서 고칠 수 있어요).</p>
      <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <span className="muted" style={{ fontSize: 12.5 }}>
          영상 {videos.length}개{videosAt ? ` · ${String(videosAt.getHours()).padStart(2, '0')}:${String(videosAt.getMinutes()).padStart(2, '0')}:${String(videosAt.getSeconds()).padStart(2, '0')} 기준 (30초마다 자동)` : ''}
        </span>
        <button type="button" className="btn btn-outline" style={{ padding: '6px 10px', fontSize: 12.5 }} onClick={refreshVideos} disabled={refreshing}>{refreshing ? '불러오는 중...' : '🔄 새로고침'}</button>
      </div>
      {students.length === 0 && <p className="muted">아직 등록된 학생이 없어요.</p>}
      {students.length > 0 && (
        <>
          <div className="scroll-x">
            <table className="admin-table">
              <thead><tr><th>학번</th><th>이름</th><th>영상</th><th>정확도</th><th>자세</th><th>성찰</th><th>총점</th></tr></thead>
              <tbody>
                {students.map((s) => {
                  const grade = gradesByStudent[s.student_id];
                  const theirs = videosByStudent[s.student_id] || [];
                  // 종류별 개수(같은 종류를 두 번 낸 학생은 숫자로 — 잘못 낸 영상이 섞였는지 보기 쉽게)
                  const kindsIn = VIDEO_KINDS.map((k) => { const n = theirs.filter((v) => kindOf(v) === k.key).length; return n ? `${k.icon}${n > 1 ? n : ''}` : ''; }).join('');
                  return (
                    <tr key={s.student_id} onClick={() => openStudent(s)} style={{ cursor: 'pointer' }}>
                      <td>{s.student_number}</td>
                      <td style={{ textDecoration: 'underline' }}>{s.name}</td>
                      <td title="🧍 자세평가 영상 · 🎯 기록 영상 (숫자는 낸 개수)">{kindsIn || '-'}</td>
                      <td>{grade ? grade.accuracy_score : '-'}</td>
                      <td>{grade ? grade.posture_score : '-'}</td>
                      <td>{grade ? grade.reflection_score : '-'}</td>
                      <td><b>{grade ? grade.total_score : '-'}</b></td>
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
