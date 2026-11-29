import { useEffect, useState } from 'react';
import { disconnectDrive, driveStatus, startDriveConnect } from '../lib/drive';

// 선생님: 학생 영상을 받을 내 구글 드라이브 연결 상태 / 연결 / 끊기
export default function DriveConnect() {
  const [status, setStatus] = useState(null); // { connected, email, configured }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setError('');
    try { setStatus(await driveStatus()); }
    catch (e) { setStatus(null); setError(e?.message || '드라이브 연결 상태를 확인하지 못했어요.'); }
  }

  useEffect(() => {
    let cancelled = false;
    driveStatus()
      .then((s) => { if (!cancelled) setStatus(s); })
      .catch((e) => { if (!cancelled) setError(e?.message || '드라이브 연결 상태를 확인하지 못했어요.'); });
    return () => { cancelled = true; };
  }, []);

  async function connect() {
    setBusy(true); setError('');
    try { await startDriveConnect(); } // 구글 허락 화면으로 이동했다가 앱으로 돌아옴
    catch (e) { setError(e?.message || '연결을 시작하지 못했어요.'); setBusy(false); }
  }

  async function disconnect() {
    if (!window.confirm('구글 드라이브 연결을 끊을까요? 끊으면 학생들이 영상을 낼 수 없어요. (이미 올라온 영상은 드라이브에 그대로 있어요)')) return;
    setBusy(true);
    try { await disconnectDrive(); await refresh(); }
    catch (e) { setError(e?.message || '연결을 끊지 못했어요.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="card" style={{ padding: '12px 14px' }}>
      <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 14 }}>
          <b>📁 영상 받을 구글 드라이브</b>
          <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
            {!status && !error && '확인 중...'}
            {status?.connected && <>연결됨 · {status.email || '계정 확인 중'}</>}
            {status && !status.connected && (status.configured ? '아직 연결하지 않았어요. 연결해야 학생들이 영상을 낼 수 있어요.' : '엣지 함수 비밀값(구글 클라이언트)을 먼저 넣어야 해요.')}
          </div>
        </div>
        {status?.connected && <button type="button" className="btn btn-outline" onClick={disconnect} disabled={busy} style={{ padding: '6px 10px', fontSize: 12.5 }}>연결 끊기</button>}
        {status && !status.connected && status.configured && (
          <button type="button" className="btn btn-accent" onClick={connect} disabled={busy} style={{ padding: '8px 12px', fontSize: 13 }}>
            {busy ? '이동 중...' : '구글 드라이브 연결'}
          </button>
        )}
      </div>
      {error && <div className="msg msg-error" style={{ marginTop: 8, marginBottom: 0 }}>⚠️ {error}</div>}
    </div>
  );
}
