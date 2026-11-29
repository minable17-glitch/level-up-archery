import { useEffect, useRef, useState } from 'react';
import { myVideoSubmissions } from '../lib/api';
import { driveReady, FILE_READ_HELP, probeFile, uploadToDrive } from '../lib/drive';
import { keepAwake } from '../lib/keepAwake';
import { canRecord } from '../lib/recorder';
import VideoCapture from './VideoCapture';

const MB = 1024 * 1024;
const MAX_SECONDS = 180;

function formatWhen(iso) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const PREVIEW_UPLOAD_MSG = '미리보기라 실제로 올라가지 않아요. 학생으로 로그인했을 때만 선생님 드라이브로 올라가요.';

// 학생: 수행평가 촬영 영상을 선생님 구글 드라이브로 제출.
// preview: 교사의 "학생 화면 미리보기" — 촬영·고르기까지는 똑같이 해 보되 올리기는 하지 않음.
export default function VideoSubmit({ preview = false }) {
  const [ready, setReady] = useState(preview ? true : null); // null(확인 중) | true | false
  const [readyError, setReadyError] = useState('');
  const [mine, setMine] = useState([]);
  const [mode, setMode] = useState(() => (canRecord() ? 'live' : 'file'));

  // 찍어 둔 영상 올리기
  const [file, setFile] = useState(null);
  const [fileProblem, setFileProblem] = useState('');
  const [status, setStatus] = useState('idle'); // idle | uploading | done | error
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState(0);
  const pickSeq = useRef(0);

  async function refreshMine() {
    try { setMine(await myVideoSubmissions()); } catch { /* 목록은 못 불러와도 제출은 가능 */ }
  }

  useEffect(() => {
    if (preview) return undefined; // 교사 계정으로는 학생 전용 확인·목록을 부를 수 없음
    let cancelled = false;
    driveReady()
      .then((r) => { if (!cancelled) setReady(!!r.ready); })
      .catch((e) => { if (!cancelled) { setReady(null); setReadyError(e?.message || '선생님 드라이브 연결을 확인하지 못했어요.'); } });
    myVideoSubmissions().then((rows) => { if (!cancelled) setMine(rows); }).catch(() => { /* 목록은 못 불러와도 제출은 가능 */ });
    return () => { cancelled = true; };
  }, [preview]);

  // 올리는 동안 화면 꺼짐 방지 + 끝나면 내 제출 목록 새로고침
  async function submit(blob, { fileName, durationSec, onStatus, onProgress }) {
    if (preview) throw new Error(PREVIEW_UPLOAD_MSG);
    const release = await keepAwake();
    try {
      const r = await uploadToDrive({ blob, fileName, durationSec, onStatus, onProgress });
      await refreshMine();
      return r;
    } finally { release(); }
  }

  // 영상을 고르면 바로 읽어 봄: 못 읽는 파일이면 기다리게 하지 않고 곧바로 알려 줌
  async function pickFile(f) {
    const seq = ++pickSeq.current;
    setFile(f || null); setFileProblem(''); setMessage('');
    if (status !== 'uploading') setStatus('idle');
    if (!f) return;
    if (f.type && !/^video\//.test(f.type) && !/\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(f.name)) { setFileProblem('영상 파일이 아니에요. 영상을 골라 주세요.'); return; }
    try { await probeFile(f); }
    catch (e) { if (seq === pickSeq.current) setFileProblem(`${e?.message || FILE_READ_HELP}${e?.detail ? ` (${e.detail})` : ''}`); }
  }

  async function uploadFile() {
    if (!file) return;
    try { await probeFile(file); }
    catch (e) { setFileProblem(`${e?.message || FILE_READ_HELP}${e?.detail ? ` (${e.detail})` : ''}`); return; }
    setStatus('uploading'); setProgress(0); setMessage('');
    try {
      await submit(file, { fileName: file.name, durationSec: null, onStatus: setMessage, onProgress: setProgress });
      setStatus('done'); setMessage('');
    } catch (e) {
      console.error(e);
      setStatus('error');
      if (e?.fileRead) { setMessage(''); setFileProblem(`${e.message}${e.detail ? ` (${e.detail})` : ''}`); }
      else setMessage((e?.message || '올리는 중 문제가 생겼어요.') + (e?.detail ? ` (${e.detail})` : ''));
    }
  }

  const blocked = ready === false;
  const busy = status === 'uploading';

  return (
    <div>
      <div className="card">
        <h2>📹 수행평가 영상 제출</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
          찍은 영상은 선생님 구글 드라이브로 바로 가고, 선생님만 볼 수 있어요. 활을 쏘는 내 모습이 옆에서 잘 보이게 찍어 주세요.
        </p>
        {ready === null && !readyError && <p className="muted" style={{ fontSize: 13 }}>준비 확인 중...</p>}
        {blocked && <div className="msg msg-error">선생님이 아직 영상 받을 준비(구글 드라이브 연결)를 하지 않았어요. 선생님께 알려 주세요.</div>}
        {readyError && <div className="msg msg-error">⚠️ {readyError}</div>}

        {canRecord() && (
          <div className="pill-row">
            <button type="button" className={`pill ${mode === 'live' ? 'active' : ''}`} onClick={() => setMode('live')} disabled={busy}>📹 바로 촬영해서 제출</button>
            <button type="button" className={`pill ${mode === 'file' ? 'active' : ''}`} onClick={() => setMode('file')} disabled={busy}>📁 찍어 둔 영상 올리기</button>
          </div>
        )}

        {mode === 'live' && <VideoCapture submit={submit} maxSeconds={MAX_SECONDS} disabled={blocked} />}

        {mode === 'file' && (
          <div>
            {/* capture 속성을 넣으면 안드로이드가 앨범 대신 카메라를 열어 버려서 넣지 않음 */}
            <label className="btn btn-outline btn-block" style={{ display: 'block', textAlign: 'center' }}>
              <input type="file" accept="video/*" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} disabled={busy || blocked} style={{ display: 'none' }} />
              {file ? `📼 ${file.name} (${Math.round(file.size / MB)}MB)` : '앨범에서 영상 고르기'}
            </label>
            {/* 사진 선택기가 영상을 못 넘겨줄 때: 영상 아닌 형식도 받으면 폰이 '파일' 앱 선택기를 엶 */}
            <label className="muted" style={{ display: 'block', textAlign: 'center', fontSize: 12.5, margin: '8px 0', textDecoration: 'underline', cursor: 'pointer' }}>
              <input type="file" accept=".mp4,.mov,.m4v,.webm,.mkv,.3gp,application/octet-stream" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} disabled={busy || blocked} style={{ display: 'none' }} />
              📂 파일 앱에서 고르기 (위에서 고른 영상이 안 올라갈 때)
            </label>
            {file && file.size > 100 * MB && (
              <p style={{ color: 'var(--danger)', fontSize: 12.5, fontWeight: 700 }}>
                영상이 커요({Math.round(file.size / MB)}MB). 올리는 데 몇 분 걸릴 수 있어요. 와이파이에서 올리는 게 좋아요.
              </p>
            )}
            {fileProblem && <div className="msg msg-error">⚠️ {fileProblem}</div>}

            {busy && (
              <div>
                <div className="progress-bar"><div style={{ width: `${Math.round(progress * 100)}%` }} /></div>
                <div style={{ fontSize: 13.5 }}>
                  {message || '올리는 중'} {Math.round(progress * 100)}%
                  {file && file.size > 30 * MB ? ` (${Math.round((progress * file.size) / MB)}/${Math.round(file.size / MB)}MB)` : ''}
                </div>
                <p className="muted" style={{ fontSize: 12.5 }}>📱 끝날 때까지 <b>이 화면을 켜 둔 채로</b> 기다려 주세요. 다른 앱으로 가거나 화면이 꺼지면 올리기가 멈춰요.</p>
              </div>
            )}
            {status === 'done' && <div className="msg msg-ok">✅ 제출 완료! 선생님이 영상을 보고 채점해요.</div>}
            {status === 'error' && message && <div className="msg msg-error">⚠️ {message}</div>}
            {status !== 'done' && (
              <button type="button" className="btn btn-accent btn-block" onClick={uploadFile} disabled={!file || busy || blocked || !!fileProblem}>
                {busy ? '올리는 중...' : '영상 올리기'}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="card">
        <h2>내가 낸 영상 ({mine.length})</h2>
        {mine.length === 0 && <p className="muted" style={{ margin: 0 }}>아직 낸 영상이 없어요.</p>}
        {mine.map((v) => (
          <div key={v.id} className="list-row">
            <span>✅ {formatWhen(v.created_at)}</span>
            <span className="muted">{v.size_bytes ? `${Math.round((v.size_bytes / MB) * 10) / 10}MB` : ''}</span>
          </div>
        ))}
        {mine.length > 1 && <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>여러 개를 냈으면 선생님은 보통 가장 최근 영상으로 채점해요.</p>}
      </div>
    </div>
  );
}
