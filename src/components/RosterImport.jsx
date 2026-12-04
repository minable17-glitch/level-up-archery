import { useMemo, useState } from 'react';
import { adminAddStudents } from '../lib/api';
import { banOfClassName, numberClashes, parseRoster } from '../lib/roster';

// 선생님: 명렬표 넣기. 학교 명렬표 시트(학년·반·번호·성명·성별)를 통째로 복사해 붙여 넣으면
// 이 반 학생만 골라 넣는다(반 이름 "1학년3반"에서 반을 알아냄, 못 알아내면 직접 고름).
// 넣어 둔 학생이 나중에 처음 로그인하면 그때 입력한 PIN 으로 정해진다.
export default function RosterImport({ classId, className = '', count, onAdded }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [pickedBan, setPickedBan] = useState('');
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState('');

  const parsed = useMemo(() => parseRoster(text), [text]);
  const mine = banOfClassName(className);
  // 시트에서 찾은 반들(학년-반)
  const bans = useMemo(() => {
    if (parsed.format !== 'sheet') return [];
    const m = new Map();
    for (const r of parsed.rows) { const k = `${r.grade}-${r.ban}`; m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].map(([k, n]) => ({ key: k, grade: Number(k.split('-')[0]), ban: Number(k.split('-')[1]), n })).sort((a, b) => a.grade - b.grade || a.ban - b.ban);
  }, [parsed]);
  const autoBan = mine ? bans.find((b) => b.ban === mine.ban && (mine.grade == null || b.grade === mine.grade)) : null;
  const banKey = pickedBan || autoBan?.key || (bans.length === 1 ? bans[0].key : '');
  const rows = parsed.format === 'sheet' ? parsed.rows.filter((r) => `${r.grade}-${r.ban}` === banKey) : parsed.rows;
  const clashes = numberClashes(rows);
  const needPick = parsed.format === 'sheet' && bans.length > 0 && !banKey;

  async function save() {
    setPending(true); setMsg('');
    try {
      const added = await adminAddStudents(classId, rows.map((r) => `${r.studentNumber} ${r.name}`).join('\n'));
      setMsg(`✅ ${added}명 새로 넣었어요${rows.length > added ? ` (이미 있던 ${rows.length - added}명은 그대로)` : ''}.`);
      setText(''); setPickedBan('');
      onAdded?.();
    } catch (e) {
      setMsg('⚠️ ' + (e?.message || '넣지 못했어요.'));
    } finally { setPending(false); }
  }

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>📋 명렬표 넣기</h2>
        <button type="button" className="btn btn-outline" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => setOpen((v) => !v)}>{open ? '닫기' : '열기'}</button>
      </div>
      <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>
        첫 화면 「수행평가 영상 제출」은 로그인 없이 이 명렬표에서 이름을 골라 내요. 지금 {count}명.
      </p>
      {open && (
        <div style={{ marginTop: 10 }}>
          <p className="muted" style={{ fontSize: 12.5, margin: '0 0 6px' }}>
            학교 명렬표 시트(학년·반·번호·성명·성별)를 <b>통째로 복사해 붙여 넣으면</b> 이 반 학생만 골라 넣어요. "학번 이름" 한 줄씩도 돼요.
          </p>
          <textarea
            aria-label="명렬표"
            rows={7}
            value={text}
            onChange={(e) => { setText(e.target.value); setMsg(''); setPickedBan(''); }}
            placeholder={'시트에서 명렬표 부분을 드래그해 복사 → 여기에 붙여 넣기\n또는 한 줄에 한 명: 10101 강윤'}
            style={{ width: '100%', boxSizing: 'border-box', fontSize: 14, padding: 10, borderRadius: 12 }}
          />

          {bans.length > 0 && (
            <div className="field" style={{ margin: '8px 0' }}>
              <label>어느 반 명단을 넣을까요? {autoBan && !pickedBan && <span className="muted" style={{ fontWeight: 400 }}>(반 이름 「{className}」로 자동 선택)</span>}</label>
              <select aria-label="넣을 반" value={banKey} onChange={(e) => setPickedBan(e.target.value)}>
                <option value="">반 고르기</option>
                {bans.map((b) => <option key={b.key} value={b.key}>{b.grade}학년 {b.ban}반 ({b.n}명)</option>)}
              </select>
            </div>
          )}

          {rows.length > 0 && (
            <div className="msg" style={{ background: 'var(--surface-alt)', color: 'var(--primary)', fontSize: 13 }}>
              <b>{rows.length}명</b>: {rows.slice(0, 4).map((r) => `${r.studentNumber} ${r.name}`).join(', ')}{rows.length > 4 ? ` … ${rows[rows.length - 1].studentNumber} ${rows[rows.length - 1].name}` : ''}
            </div>
          )}
          {clashes.length > 0 && (
            <div className="msg msg-error" style={{ fontSize: 13 }}>
              ⚠️ 같은 번호에 이름이 둘이에요(시트 오타일 수 있어요): {clashes.map((c) => `${c.num} ${c.names.join('/')}`).join(', ')}. 시트를 고친 뒤 다시 붙여 넣는 게 좋아요.
            </div>
          )}
          {parsed.bad.length > 0 && <p style={{ color: 'var(--danger)', fontSize: 12.5, margin: '4px 0' }}>"학번 이름" 모양이 아닌 줄 {parsed.bad.length}개는 건너뛰어요: {parsed.bad.slice(0, 3).join(' / ')}</p>}
          {needPick && <p style={{ color: 'var(--danger)', fontSize: 12.5, margin: '4px 0' }}>위에서 넣을 반을 골라 주세요.</p>}

          <button type="button" className="btn btn-primary btn-block" onClick={save} disabled={pending || rows.length === 0}>
            {pending ? '넣는 중...' : `${rows.length}명 넣기`}
          </button>
          <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>학번은 로그인 때와 같은 모양(1학년 3반 5번 → 10305)으로 넣어요. 이미 있는 학생(같은 학번·이름)은 건너뛰어요.</p>
        </div>
      )}
      {msg && <div className={`msg ${msg.startsWith('✅') ? 'msg-ok' : 'msg-error'}`} style={{ marginTop: 8 }}>{msg}</div>}
    </div>
  );
}
