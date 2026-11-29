import { useEffect, useState } from 'react';
import {
  adminListStudents, adminListArcheryGrades, adminUpsertArcheryGrade,
  adminListAssessmentResults,
} from '../lib/api';
import { scoreAccuracy, scorePosture, scoreReflection, buildGradesCsv } from '../lib/archeryScore';

const DEFAULT_GRADE = {
  hits: 0, accAbsent: false,
  stance: false, draw: false, anchor: false, posAbsent: false,
  sincerity: 0, technique: 0, lifelink: 0, refAbsent: false,
};

const REFLECTION_LEVELS = [
  { value: 0, label: '미흡' },
  { value: 1, label: '부분' },
  { value: 2, label: '충족' },
];

function toGradeState(row) {
  if (!row) return { ...DEFAULT_GRADE };
  return {
    hits: row.hits, accAbsent: row.acc_absent,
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

function GradingForm({ student, initialGrade, onSaved, onBack }) {
  const [g, setG] = useState(initialGrade);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  function set(patch) {
    setSaved(false);
    setG((cur) => ({ ...cur, ...patch }));
  }

  const accuracy = scoreAccuracy(g.hits, g.accAbsent);
  const posture = scorePosture(g.stance, g.draw, g.anchor, g.posAbsent);
  const reflection = scoreReflection(g.sincerity, g.technique, g.lifelink, g.refAbsent);
  const total = accuracy + posture + reflection;

  async function handleSave() {
    setSaving(true);
    setError('');
    try {
      await adminUpsertArcheryGrade(student.student_id, g);
      setSaved(true);
      onSaved(student.student_id, g);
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

      <div className="card">
        <h2>① 슈팅 정확도 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>— {accuracy} / 10점</span></h2>
        <label className="checkbox-row">
          <input type="checkbox" checked={g.accAbsent} onChange={(e) => set({ accAbsent: e.target.checked })} />
          자율적 미참여 (기본점수 4점)
        </label>
        {!g.accAbsent && (
          <div className="row center" style={{ alignItems: 'center', gap: 10, marginTop: 8 }}>
            <span>명중 발수</span>
            <button className="btn btn-outline" type="button" onClick={() => set({ hits: Math.max(0, g.hits - 1) })}>−</button>
            <b style={{ fontSize: 18, minWidth: 24, textAlign: 'center' }}>{g.hits}</b>
            <button className="btn btn-outline" type="button" onClick={() => set({ hits: Math.min(8, g.hits + 1) })}>+</button>
            <span className="muted">/ 8발</span>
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
        <button className="btn btn-accent btn-block" type="button" onClick={handleSave} disabled={saving} style={{ marginTop: 10 }}>
          {saving ? '저장 중...' : '저장'}
        </button>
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

  async function openStudent(student) {
    setSelectedStudent(student);
    const existing = gradesByStudent[student.student_id];
    if (existing) {
      setInitialGrade(toGradeState(existing));
      return;
    }
    // 아직 채점 안 한 학생이면, 카메라 자동판정(수행평가 탭)에서 이미 기록된
    // 성공 발수가 있다면 명중 발수 기본값으로 가져와서 입력을 줄여준다(없으면 0).
    let hits = 0;
    try {
      const auto = await adminListAssessmentResults(student.student_id);
      hits = Math.min(8, auto.filter((r) => r.passed).length);
    } catch {
      // 자동판정 기록을 못 가져와도 0으로 시작하면 되니 조용히 무시
    }
    setInitialGrade({ ...DEFAULT_GRADE, hits });
  }

  function handleSaved(studentId, g) {
    const accuracy = scoreAccuracy(g.hits, g.accAbsent);
    const posture = scorePosture(g.stance, g.draw, g.anchor, g.posAbsent);
    const reflection = scoreReflection(g.sincerity, g.technique, g.lifelink, g.refAbsent);
    setGradesByStudent((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId], student_id: studentId,
        hits: g.hits, acc_absent: g.accAbsent, stance: g.stance, draw: g.draw, anchor: g.anchor, pos_absent: g.posAbsent,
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

  if (selectedStudent && initialGrade) {
    return (
      <GradingForm
        student={selectedStudent}
        initialGrade={initialGrade}
        onSaved={handleSaved}
        onBack={() => { setSelectedStudent(null); setInitialGrade(null); }}
      />
    );
  }

  return (
    <div className="card">
      <h2>📝 수행평가 채점 (정확도10 + 자세5 + 성찰5 = 20점)</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>학생을 눌러 채점하세요. 저장은 학생별로 덮어쓰기 돼요(다시 열어서 고칠 수 있어요).</p>
      {students.length === 0 && <p className="muted">아직 등록된 학생이 없어요.</p>}
      {students.length > 0 && (
        <>
          <div className="scroll-x">
            <table className="admin-table">
              <thead><tr><th>학번</th><th>이름</th><th>정확도</th><th>자세</th><th>성찰</th><th>총점</th></tr></thead>
              <tbody>
                {students.map((s) => {
                  const grade = gradesByStudent[s.student_id];
                  return (
                    <tr key={s.student_id} onClick={() => openStudent(s)} style={{ cursor: 'pointer' }}>
                      <td>{s.student_number}</td>
                      <td style={{ textDecoration: 'underline' }}>{s.name}</td>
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
  );
}
