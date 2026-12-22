import { useState } from 'react';
import { downloadRecordsXlsx } from '../lib/recordsExport';

// 학급 목록 화면: 정확도(쏘기) 기록 + 성장일지(성찰)를 엑셀로 한 번에 받기
export default function RecordsExport({ classes }) {
  const [pick, setPick] = useState('all');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function run() {
    const list = pick === 'all' ? classes : classes.filter((c) => c.id === pick);
    if (!list.length) return;
    setErr(''); setMsg('');
    try {
      const r = await downloadRecordsXlsx(list, setBusy);
      setMsg(`✓ 받았어요 (${r.name}) — 학생 ${r.students}명 · 정확도 기록 ${r.logs}개 · 성장일지 ${r.refl}개 · 성찰 답 ${r.answers}개`);
    } catch (e) {
      setErr(e?.message || '기록을 받지 못했어요.');
    } finally { setBusy(''); }
  }

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>📥 기록 엑셀로 받기</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
        학생들이 쓴 <b>성장일지(성찰)</b>와 <b>정확도(쏘기) 기록</b>을 엑셀 파일 하나로 받아요. 시트: 정확도 요약 · 정확도 일차별 · 성장일지 학생별 모음 · 성장일지 일차별 · 질문별 답
      </p>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <select value={pick} onChange={(e) => setPick(e.target.value)} disabled={!!busy} aria-label="받을 반" style={{ flex: 1 }}>
          <option value="all">전체 반 ({classes.length}개)</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button type="button" className="btn btn-primary" onClick={run} disabled={!!busy}>{busy ? '받는 중…' : '엑셀 받기'}</button>
      </div>
      {busy && <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0' }}>{busy}</p>}
      {msg && <div className="msg msg-ok" style={{ marginTop: 8, fontSize: 13 }}>{msg}</div>}
      {err && <div className="msg msg-error" style={{ marginTop: 8, fontSize: 13 }}>⚠️ {err}</div>}
    </div>
  );
}
