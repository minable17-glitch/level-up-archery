import { useState } from 'react';
import { adminMergeStudents } from '../lib/api';

// 같은 반에 이름이 같은 학생이 둘 이상(학번을 잘못 쳐서 로그인하면 새 줄이 생김) → 한 명으로 합치기.
// 맞는 학번을 고르면 나머지 줄의 기록·영상·채점을 그 학생으로 옮기고 나머지 줄을 지운다.
export default function DuplicateStudents({ students, onMerged }) {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const byName = new Map();
  for (const s of students) byName.set(s.name, [...(byName.get(s.name) || []), s]);
  const groups = [...byName.values()].filter((g) => g.length > 1);
  if (!groups.length && !msg) return null;

  async function merge(group, into) {
    const others = group.filter((s) => s.student_id !== into.student_id);
    if (!window.confirm(`${others.map((s) => `${s.student_number} ${s.name}`).join(', ')} 의 기록·영상·채점을 ${into.student_number} ${into.name}(으)로 옮기고, ${others.map((s) => s.student_number).join(', ')} 줄은 지울까요?\n\n(같은 이름의 다른 학생이면 합치지 마세요)`)) return;
    setBusy(into.student_id); setMsg('');
    try {
      let moved = 0;
      for (const o of others) moved += await adminMergeStudents(o.student_id, into.student_id);
      setMsg(`✅ ${into.student_number} ${into.name}(으)로 합쳤어요 (옮긴 기록·영상 ${moved}개).`);
      onMerged?.();
    } catch (e) {
      setMsg('⚠️ ' + (e?.message || '합치지 못했어요.') + (/admin_merge_students|function/.test(e?.message || '') ? ' (새 SQL을 먼저 실행해 주세요)' : ''));
    } finally { setBusy(''); }
  }

  return (
    <div className="card" style={{ border: '2px solid #e0a23b' }}>
      <h2 style={{ marginBottom: 4 }}>⚠️ 이름이 같은 학생 {groups.length ? `${groups.length}쌍` : ''}</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
        학번을 잘못 쳐서 로그인하면 같은 학생이 두 줄로 생겨요. 그러면 영상·기록이 나뉘어서 채점 화면에서 안 보일 수 있어요.
        <b> 맞는 학번</b>을 누르면 다른 줄의 기록·영상을 그쪽으로 합쳐요.
      </p>
      {groups.map((g) => (
        <div key={g[0].name} style={{ padding: '8px 0', borderTop: '1px solid #eee' }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>
            {g[0].name}: {g.map((s) => `${s.student_number}(기록 ${s.shooting_log_count ?? 0})`).join(' · ')}
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {g.map((s) => (
              <button key={s.student_id} type="button" className="btn btn-outline" style={{ padding: '6px 10px', fontSize: 13 }} disabled={!!busy} onClick={() => merge(g, s)}>
                {busy === s.student_id ? '합치는 중...' : `${s.student_number}(이)가 맞아요 → 합치기`}
              </button>
            ))}
          </div>
        </div>
      ))}
      {msg && <div className={`msg ${msg.startsWith('✅') ? 'msg-ok' : 'msg-error'}`} style={{ marginTop: 8 }}>{msg}</div>}
    </div>
  );
}
