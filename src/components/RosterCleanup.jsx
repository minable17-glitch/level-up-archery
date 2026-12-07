import { useMemo, useState } from 'react';
import { adminAddStudents, adminDeleteStudent, adminListMyStudents, adminMoveStudent } from '../lib/api';
import { parseRoster, planCleanup } from '../lib/roster';

const TYPE = {
  move: { label: '다른 반 학생', color: '#b45309' },
  'fix-number': { label: '학번 다름', color: '#1d4ed8' },
  'not-in-roster': { label: '명렬표에 없음', color: '#b91c1c' },
  'no-class': { label: '앱에 그 반이 없음', color: '#6b7280' },
  check: { label: '직접 확인', color: '#6b7280' },
};

// 학급 목록 화면: 학교 명렬표 시트를 붙여 넣으면 내 모든 반 명단을 명렬표에 맞춘다.
// (다른 반 코드로 로그인해 엉뚱한 반에 들어간 학생, 학번을 잘못 친 학생, 명렬표에 없는 학생, 빠진 학생)
export default function RosterCleanup({ classes, onDone }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [students, setStudents] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const official = useMemo(() => parseRoster(text), [text]);
  const plan = useMemo(() => (students && official.format === 'sheet' && official.rows.length ? planCleanup(official.rows, classes, students) : null), [students, official, classes]);
  const issues = plan ? plan.items.filter((i) => i.type !== 'ok') : [];
  const fixable = issues.filter((i) => i.type === 'move' || i.type === 'fix-number');
  const safeDeletes = issues.filter((i) => i.type === 'not-in-roster' && !Number(i.student.video_count) && !Number(i.student.log_count));
  const missingCount = plan ? plan.missing.reduce((n, m) => n + m.rows.length, 0) : 0;

  async function load() {
    setBusy('load'); setMsg('');
    try { setStudents(await adminListMyStudents()); }
    catch (e) { setMsg('⚠️ ' + (e?.message || '학생 목록을 불러오지 못했어요.') + (/admin_list_my_students/.test(e?.message || '') ? ' (새 SQL을 먼저 실행해 주세요)' : '')); }
    finally { setBusy(''); }
  }

  async function applyOne(it) {
    if (it.type === 'move' || it.type === 'fix-number') await adminMoveStudent(it.student.student_id, it.target.classId, it.target.number);
    else if (it.type === 'not-in-roster') await adminDeleteStudent(it.student.student_id);
  }

  async function runOne(it) {
    if (it.type === 'not-in-roster' && !window.confirm(`${it.student.class_name} ${it.student.student_number} ${it.student.name} 학생을 지울까요?${Number(it.student.video_count) ? `\n영상 기록 ${it.student.video_count}개도 함께 지워져요(드라이브 파일은 남아요).` : ''}`)) return;
    setBusy(it.student.student_id); setMsg('');
    try { await applyOne(it); await load(); onDone?.(); }
    catch (e) { setMsg('⚠️ ' + (e?.message || '고치지 못했어요.')); }
    finally { setBusy(''); }
  }

  async function runAll() {
    if (!window.confirm(`한 번에 정리할까요?\n· 다른 반/학번 다름 ${fixable.length}명 → 명렬표의 반·학번으로 (같은 학생이 있으면 영상·기록을 합침)\n· 명렬표에서 빠진 학생 ${missingCount}명 넣기\n· 명렬표에 없고 영상·기록도 없는 학생 ${safeDeletes.length}명 지우기\n(영상·기록이 있는데 명렬표에 없는 학생은 아래에서 직접 확인)`)) return;
    setBusy('all'); setMsg('');
    let done = 0, failed = 0;
    try {
      for (const it of [...fixable, ...safeDeletes]) {
        try { await applyOne(it); done++; } catch { failed++; }
      }
      // 옮긴 뒤 다시 계산해서 아직 빠진 학생만 넣기
      const fresh = await adminListMyStudents();
      const again = planCleanup(official.rows, classes, fresh);
      let added = 0;
      for (const m of again.missing) added += await adminAddStudents(m.classId, m.rows.map((r) => `${r.studentNumber} ${r.name}`).join('\n'));
      setStudents(await adminListMyStudents());
      setMsg(`✅ 정리했어요: 옮기기·합치기·지우기 ${done}명${failed ? ` (실패 ${failed}명)` : ''}, 새로 넣기 ${added}명.`);
      onDone?.();
    } catch (e) {
      setMsg('⚠️ ' + (e?.message || '정리하지 못했어요.'));
    } finally { setBusy(''); }
  }

  const byClass = new Map();
  for (const it of issues) byClass.set(it.student.class_name, [...(byClass.get(it.student.class_name) || []), it]);
  const okCount = plan ? plan.items.length - issues.length : 0;

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>🧹 명렬표로 반 명단 정리</h2>
        <button type="button" className="btn btn-outline" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => { setOpen((v) => !v); if (!students) load(); }}>{open ? '닫기' : '열기'}</button>
      </div>
      <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>다른 반에 들어간 학생, 학번을 잘못 친 학생, 명렬표에 없는 학생을 명렬표에 맞춰 한 번에 정리해요.</p>
      {open && (
        <div style={{ marginTop: 10 }}>
          <textarea
            aria-label="정리용 명렬표"
            rows={5}
            value={text}
            onChange={(e) => { setText(e.target.value); setMsg(''); }}
            placeholder="학교 명렬표 시트(학년·반·번호·성명·성별, 여러 반이 옆으로 나란히)를 통째로 복사해 붙여 넣으세요"
            style={{ width: '100%', boxSizing: 'border-box', fontSize: 14, padding: 10, borderRadius: 12 }}
          />
          {text && official.format !== 'sheet' && <p style={{ color: 'var(--danger)', fontSize: 12.5 }}>명렬표 시트 모양(1학년 · 반 · 번호 · 이름)을 찾지 못했어요. 시트에서 그대로 복사해 주세요.</p>}
          {busy === 'load' && <p className="muted">학생 목록 불러오는 중...</p>}
          {plan && (
            <>
              <div className="msg" style={{ background: 'var(--surface-alt)', color: 'var(--primary)', fontSize: 13.5 }}>
                명렬표 {official.rows.length}명 · 앱 학생 {plan.items.length}명 → <b>맞음 {okCount}</b> · 고칠 것 <b>{issues.length}</b> · 빠진 학생 <b>{missingCount}</b>
                {plan.unmatchedBans.length > 0 && <div style={{ fontSize: 12.5, marginTop: 4 }}>앱에 없는 반: {plan.unmatchedBans.join(', ')} (그 반 학생은 옮기지 않아요)</div>}
              </div>
              {(fixable.length > 0 || missingCount > 0 || safeDeletes.length > 0) && (
                <button type="button" className="btn btn-primary btn-block" onClick={runAll} disabled={!!busy}>
                  {busy === 'all' ? '정리하는 중...' : `🧹 한 번에 정리 (옮기기 ${fixable.length} · 넣기 ${missingCount} · 지우기 ${safeDeletes.length})`}
                </button>
              )}
              {[...byClass.entries()].map(([cls, list]) => (
                <div key={cls} style={{ marginTop: 10 }}>
                  <div style={{ fontWeight: 800, marginBottom: 4 }}>{cls} — {list.length}명</div>
                  {list.map((it) => (
                    <div key={it.student.student_id} className="list-row" style={{ alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 13.5 }}>
                        <span style={{ color: TYPE[it.type].color, fontWeight: 800 }}>[{TYPE[it.type].label}]</span>{' '}
                        {it.student.student_number} {it.student.name}
                        {Number(it.student.video_count) ? ` · 영상 ${it.student.video_count}` : ''}
                        {it.target ? ` → ${it.target.className} ${it.target.number}` : ''}
                        {it.type === 'no-class' ? ` → 명렬표: ${it.official.ban}반 ${it.official.num}번` : ''}
                        {it.type === 'check' ? ` → 명렬표: ${it.options.map((o) => `${o.ban}반 ${o.num}번`).join(' / ')}` : ''}
                      </span>
                      {(it.type === 'move' || it.type === 'fix-number' || it.type === 'not-in-roster') && (
                        <button type="button" className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 12, flexShrink: 0 }} disabled={!!busy} onClick={() => runOne(it)}>
                          {busy === it.student.student_id ? '...' : it.type === 'not-in-roster' ? '지우기' : '고치기'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ))}
              {issues.length === 0 && missingCount === 0 && <div className="msg msg-ok">✅ 모든 반 명단이 명렬표와 같아요.</div>}
            </>
          )}
        </div>
      )}
      {msg && <div className={`msg ${msg.startsWith('✅') ? 'msg-ok' : 'msg-error'}`} style={{ marginTop: 8 }}>{msg}</div>}
    </div>
  );
}
