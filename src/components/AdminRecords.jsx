import { useEffect, useState } from 'react';
import {
  adminListStudents, adminListShootingLogs, adminListReflections,
  adminListReflectionQuestionsByClass, adminListReflectionAnswers,
} from '../lib/api';
import AdminStudentDetail from './AdminStudentDetail';
import RosterImport from './RosterImport';
import DuplicateStudents from './DuplicateStudents';

export default function AdminRecords({ classId, className = '' }) {
  const [students, setStudents] = useState([]);
  const [logs, setLogs] = useState([]);
  const [reflections, setReflections] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [s, l, r, q, a] = await Promise.all([
          adminListStudents(classId),
          adminListShootingLogs(classId),
          adminListReflections(classId),
          adminListReflectionQuestionsByClass(classId),
          adminListReflectionAnswers(classId),
        ]);
        if (cancelled) return;
        setStudents(s);
        setLogs(l);
        setReflections(r);
        setQuestions(q);
        setAnswers(a);
      } catch (err) {
        if (!cancelled) setError(err.message || '기록을 불러오지 못했어요.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [classId]);

  const questionTextById = Object.fromEntries(questions.map((q) => [q.id, q.question_text]));
  const answersByStudentQuestion = {};
  for (const a of answers) {
    const key = `${a.student_id}__${a.day_id}`;
    (answersByStudentQuestion[key] ||= []).push(a);
  }

  const totalsByStudent = {};
  for (const l of logs) {
    const t = (totalsByStudent[l.student_id] ||= {
      student_number: l.student_number, student_name: l.student_name, totalHits: 0, totalShots: 0,
    });
    t.totalHits += l.hit_count;
    t.totalShots += l.hit_count + (l.miss_count || 0);
  }
  const ranking = Object.values(totalsByStudent)
    .sort((a, b) => b.totalHits - a.totalHits)
    .slice(0, 20);
  const medals = ['🥇', '🥈', '🥉'];

  if (loading) return <div className="card center muted">불러오는 중...</div>;
  if (error) return <div className="card msg msg-error">{error}</div>;

  if (selectedStudent) {
    return <AdminStudentDetail student={selectedStudent} onBack={() => setSelectedStudent(null)} />;
  }

  return (
    <div>
      <DuplicateStudents students={students} onMerged={() => adminListStudents(classId).then(setStudents).catch(() => {})} />
      <RosterImport classId={classId} className={className} count={students.length} onAdded={() => adminListStudents(classId).then(setStudents).catch(() => {})} />

      <div className="card">
        <h2>🏆 명중 랭킹 (TOP {Math.min(20, ranking.length)})</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>모든 일차의 명중 발수를 합산한 순위예요.</p>
        {ranking.length === 0 && <p className="muted">아직 슈팅 기록이 없어요.</p>}
        {ranking.length > 0 && (
          <div className="scroll-x">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>순위</th><th>학번</th><th>이름</th><th>총 명중</th><th>총 발수</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((r, i) => (
                  <tr key={`${r.student_number}-${r.student_name}`}>
                    <td>{medals[i] || i + 1}</td>
                    <td>{r.student_number}</td>
                    <td>{r.student_name}</td>
                    <td><b>{r.totalHits}</b></td>
                    <td>{r.totalShots}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2>학생 명단 ({students.length}명)</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>이름을 누르면 그 학생의 일차별 기록을 볼 수 있어요.</p>
        <div className="scroll-x">
          <table className="admin-table">
            <thead>
              <tr>
                <th>학번</th><th>이름</th><th>기록횟수</th><th>성찰횟수</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.student_id} onClick={() => setSelectedStudent(s)} style={{ cursor: 'pointer' }}>
                  <td>{s.student_number}</td>
                  <td style={{ textDecoration: 'underline' }}>{s.name}</td>
                  <td>{s.shooting_log_count}</td>
                  <td>{s.reflection_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>슈팅 기록 ({logs.length})</h2>
        <div className="scroll-x">
          <table className="admin-table">
            <thead>
              <tr>
                <th>일차</th><th>학번</th><th>이름</th><th>활</th><th>명중/총발수</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td>{l.day_title}</td>
                  <td>{l.student_number}</td>
                  <td>{l.student_name}</td>
                  <td>{l.bow_number}</td>
                  <td>{l.hit_count} / {l.hit_count + (l.miss_count || 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>성찰 기록 ({reflections.length})</h2>
        {reflections.length === 0 && <p className="muted">아직 제출된 성찰 기록이 없어요.</p>}
        {reflections.map((r) => (
          <div key={r.id} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b>{r.student_number} {r.student_name}</b>
              <span className="muted">{r.day_title}</span>
            </div>
            {r.used_skills?.length > 0 && (
              <div className="pill-row" style={{ marginBottom: 0 }}>
                {r.used_skills.map((s) => <span key={s} className="tag">{s}</span>)}
              </div>
            )}
            {r.short_note && <div className="muted">메모: {r.short_note}</div>}
            {(answersByStudentQuestion[`${r.student_id}__${r.day_id}`] || []).map((a) => (
              <div key={a.id}>
                <b>{questionTextById[a.question_id] || '(삭제된 문항)'}</b>
                <div className="muted">{a.answer_text}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
