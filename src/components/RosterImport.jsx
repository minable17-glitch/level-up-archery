import { useState } from 'react';
import { adminAddStudents } from '../lib/api';

// 선생님: 명렬표 붙여 넣기. 로그인 없이 영상 제출(첫 화면)에서 아직 로그인 안 한 학생 이름도 보이게.
// 넣어 둔 학생이 나중에 처음 로그인하면 그때 입력한 PIN 으로 정해진다.
export default function RosterImport({ classId, count, onAdded }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState('');

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const bad = lines.filter((l) => !/^[0-9]{1,10}[\s,\t]+\S/.test(l));

  async function save() {
    setPending(true); setMsg('');
    try {
      const added = await adminAddStudents(classId, text);
      setMsg(`✅ ${added}명 새로 넣었어요${lines.length - bad.length > added ? ` (이미 있던 ${lines.length - bad.length - added}명은 그대로)` : ''}.`);
      setText('');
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
        아직 앱에 로그인 안 한 학생도 넣어 두면 이름이 보여요.
      </p>
      {open && (
        <div style={{ marginTop: 10 }}>
          <textarea
            aria-label="명렬표"
            rows={8}
            value={text}
            onChange={(e) => { setText(e.target.value); setMsg(''); }}
            placeholder={'한 줄에 한 명: 학번 이름\n10101 강윤\n10102 김하나\n(엑셀에서 학번·이름 두 칸을 복사해 붙여 넣어도 돼요)'}
            style={{ width: '100%', boxSizing: 'border-box', fontSize: 14, padding: 10, borderRadius: 12 }}
          />
          {bad.length > 0 && <p style={{ color: 'var(--danger)', fontSize: 12.5, margin: '4px 0' }}>"학번 이름" 모양이 아닌 줄 {bad.length}개는 건너뛰어요: {bad.slice(0, 3).join(' / ')}</p>}
          <button type="button" className="btn btn-primary btn-block" onClick={save} disabled={pending || lines.length === bad.length}>
            {pending ? '넣는 중...' : `${lines.length - bad.length}명 넣기`}
          </button>
          <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>이미 있는 학생(같은 학번·이름)은 건너뛰어요. 넣어 둔 학생이 처음 로그인할 때 입력한 PIN 이 그 학생 PIN 이 돼요.</p>
        </div>
      )}
      {msg && <div className={`msg ${msg.startsWith('✅') ? 'msg-ok' : 'msg-error'}`} style={{ marginTop: 8 }}>{msg}</div>}
    </div>
  );
}
