import { useEffect, useRef, useState } from 'react';
import { adminListStudents, myClassVideoRoster, myVideoSubmissions, publicClassRoster } from '../lib/api';
import { driveReady, FILE_READ_HELP, probeFile, publicReady, studentAuthLost, uploadToDrive } from '../lib/drive';
import { keepAwake } from '../lib/keepAwake';
import { holdReload } from '../lib/updateGuard';
import { canRecord } from '../lib/recorder';
import { canCompress, extForMime, shrinkVideo } from '../lib/compress';
import { VIDEO_KINDS, kindInfo, kindOf } from '../lib/videoKinds';
import VideoCapture from './VideoCapture';

const MB = 1024 * 1024;
const MAX_SECONDS = 180;
const SHRINK_OVER = 40 * MB; // 이보다 큰 찍어 둔 영상은 기본으로 줄여서 올림

function formatWhen(iso) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// 같은 폰에서 같은 영상 파일을 다른 학생 이름으로 또 올리는 실수 막기(앨범에서 최근 영상을 그대로 고르는 경우)
const SENT_KEY = 'archery_sent_files';
const fingerprint = (f) => (f ? `${f.name}|${f.size}|${f.lastModified}` : '');
function sentInfo(f) {
  try { return JSON.parse(localStorage.getItem(SENT_KEY) || '{}')[fingerprint(f)] || null; } catch { return null; }
}
function rememberSent(f, info) {
  try {
    const all = JSON.parse(localStorage.getItem(SENT_KEY) || '{}');
    all[fingerprint(f)] = { ...info, at: Date.now() };
    const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 80);
    localStorage.setItem(SENT_KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch { /* 무시 */ }
}

const PREVIEW_UPLOAD_MSG = '미리보기라 실제로 올라가지 않아요. 학생으로 로그인했을 때만 선생님 드라이브로 올라가요.';

// 학생: 수행평가 촬영 영상(자세평가 영상 / 기록 영상)을 선생님 구글 드라이브로 제출.
// 친구 폰을 빌려 내는 경우가 있어서, 먼저 명렬표에서 "누구 영상인지" 이름을 누르게 한다.
// preview: 교사의 "학생 화면 미리보기" — 촬영·고르기까지는 똑같이 해 보되 올리기는 하지 않음(previewClassId 로 명렬표).
// publicClassId: 로그인 없이 첫 화면에서 내는 경우(캐치볼처럼) — 그 반 명렬표에서 이름을 골라 낸다.
const toRosterRows = (rows, meIndex = -1) => rows.map((r, i) => ({ student_id: r.student_id, student_number: r.student_number, name: r.name, is_me: i === meIndex, posture_at: r.posture_at ?? null, record_at: r.record_at ?? null }));

export default function VideoSubmit({ preview = false, previewClassId = null, publicClassId = null, initialKind = null, onRelogin = null }) {
  const isPublic = !!publicClassId;
  const [ready, setReady] = useState(preview ? true : null); // null(확인 중) | true | false
  const [readyError, setReadyError] = useState('');
  const [authLost, setAuthLost] = useState(false);
  const [mine, setMine] = useState([]);
  const [roster, setRoster] = useState(null); // null(불러오는 중) | [] | [{ student_id, student_number, name, is_me, posture_at, record_at }]
  const [rosterError, setRosterError] = useState(false);
  const [whoId, setWhoId] = useState(null); // 영상 주인. 이름을 눌러야 정해짐(폰 주인 이름으로 잘못 내는 실수 방지)
  const [kind, setKind] = useState(initialKind); // 어떤 영상을 낼지 먼저 고르게 함(첫 화면의 자세/기록 버튼으로 들어오면 그 종류)
  const [mode, setMode] = useState(() => (canRecord() ? 'live' : 'file'));

  // 찍어 둔 영상 올리기
  const [file, setFile] = useState(null);
  const [fileProblem, setFileProblem] = useState('');
  const [status, setStatus] = useState('idle'); // idle | compressing | uploading | done | error
  const [shrink, setShrink] = useState(true); // 큰 영상은 줄여서 올리기(폰 원본은 1분에 100~450MB라 학교 와이파이에서 오래 걸림)
  const [shrinkNote, setShrinkNote] = useState('');
  const [shrinkMethod, setShrinkMethod] = useState(''); // fast(폰 영상 칩) | realtime(재생하며 녹화)
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState(0);
  const pickSeq = useRef(0);
  const [lastDone, setLastDone] = useState(null); // 로그인 없이: 방금 낸 사람·종류(다음 사람으로 넘어가기 버튼)

  async function refreshMine() {
    if (isPublic) {
      try { setRoster(toRosterRows(await publicClassRoster(publicClassId))); } catch { /* 그대로 둠 */ }
      return;
    }
    try { setMine(await myVideoSubmissions()); } catch { /* 목록은 못 불러와도 제출은 가능 */ }
    try { setRoster(await myClassVideoRoster()); } catch { /* 그대로 둠 */ }
  }

  useEffect(() => {
    let cancelled = false;
    const load = isPublic
      ? publicClassRoster(publicClassId).then((rows) => toRosterRows(rows))
      : preview
        ? (previewClassId ? adminListStudents(previewClassId) : Promise.resolve([])).then((rows) => toRosterRows(rows, 0))
        : myClassVideoRoster();
    load
      .then((rows) => { if (!cancelled) setRoster(rows); })
      .catch(() => { if (!cancelled) { setRoster([]); setRosterError(true); } });
    return () => { cancelled = true; };
  }, [preview, previewClassId, isPublic, publicClassId]);

  useEffect(() => {
    if (preview) return undefined; // 교사 계정으로는 학생 전용 확인·목록을 부를 수 없음
    let cancelled = false;
    if (isPublic) {
      publicReady(publicClassId)
        .then((r) => { if (!cancelled) setReady(!!r.ready); })
        .catch((e) => { if (!cancelled) { setReady(null); setReadyError(e?.message || '선생님 드라이브 연결을 확인하지 못했어요.'); } });
      return () => { cancelled = true; };
    }
    driveReady()
      .then((r) => { if (!cancelled) setReady(!!r.ready); })
      .catch((e) => {
        if (cancelled) return;
        if (studentAuthLost(e)) { setReady(false); setAuthLost(true); return; }
        setReady(null); setReadyError(e?.message || '선생님 드라이브 연결을 확인하지 못했어요.');
      });
    myVideoSubmissions().then((rows) => { if (!cancelled) setMine(rows); }).catch(() => { /* 목록은 못 불러와도 제출은 가능 */ });
    return () => { cancelled = true; };
  }, [preview, isPublic, publicClassId]);

  function resetUpload() {
    setFile(null); setFileProblem(''); setStatus('idle'); setMessage(''); setProgress(0); setShrinkNote('');
  }
  function chooseKind(k) {
    if (status === 'uploading') return;
    setKind(k);
    resetUpload();
  }
  function chooseWho(id) {
    if (status === 'uploading') return;
    setWhoId(id);
    setLastDone(null);
    resetUpload();
  }
  // 로그인 없이: 한 폰으로 여러 명이 차례로 낼 때 처음(이름 고르기)으로
  function nextPerson() {
    setWhoId(null); setKind(initialKind); setLastDone(null);
    resetUpload();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // 올리는 동안 화면 꺼짐 방지 + 끝나면 내 제출 목록 새로고침
  async function submit(blob, { fileName, durationSec, onStatus, onProgress }) {
    if (preview) throw new Error(PREVIEW_UPLOAD_MSG);
    const release = await keepAwake();
    const releaseReload = holdReload();
    try {
      const r = await uploadToDrive(isPublic
        ? { blob, kind, publicTarget: { classId: publicClassId, studentId: who.student_id }, fileName, durationSec, onStatus, onProgress }
        : { blob, kind, forStudentId: who && !who.is_me ? who.student_id : null, fileName, durationSec, onStatus, onProgress });
      if (isPublic) setLastDone({ name: who.name, label: kindInfo(kind).label });
      await refreshMine();
      return r;
    } finally { release(); releaseReload(); }
  }

  // 영상을 고르면 바로 읽어 봄: 못 읽는 파일이면 기다리게 하지 않고 곧바로 알려 줌
  async function pickFile(f) {
    const seq = ++pickSeq.current;
    setFile(f || null); setFileProblem(''); setMessage(''); setShrinkNote('');
    if (status !== 'uploading') setStatus('idle');
    if (!f) return;
    if (f.type && !/^video\//.test(f.type) && !/\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(f.name)) { setFileProblem('영상 파일이 아니에요. 영상을 골라 주세요.'); return; }
    try { await probeFile(f); }
    catch (e) { if (seq === pickSeq.current) setFileProblem(`${e?.message || FILE_READ_HELP}${e?.detail ? ` (${e.detail})` : ''}`); }
  }

  async function uploadFile() {
    if (!file) return;
    if (!confirmUpload()) return;
    try { await probeFile(file); }
    catch (e) { setFileProblem(`${e?.message || FILE_READ_HELP}${e?.detail ? ` (${e.detail})` : ''}`); return; }
    setProgress(0); setMessage(''); setShrinkNote('');
    try {
      let blob = file, fileName = file.name, durationSec = null;
      if (willShrink) {
        // 줄이는 동안에도 화면 꺼짐·새 버전 새로고침을 막음
        setStatus('compressing');
        const release = await keepAwake();
        const releaseReload = holdReload();
        try {
          const out = await shrinkVideo(file, { onProgress: setProgress, onMethod: setShrinkMethod });
          if (out.blob.size < file.size) {
            blob = out.blob;
            fileName = file.name.replace(/\.[^.]+$/, '') + '.' + extForMime(out.mimeType);
            durationSec = Number.isFinite(out.duration) ? Math.round(out.duration) : null;
            setShrinkNote(`영상을 ${Math.round(file.size / MB)}MB → ${Math.max(1, Math.round(out.blob.size / MB))}MB 로 줄였어요.`);
          }
        } catch (e) {
          console.warn('영상 줄이기 실패, 원본을 올려요', e);
          setShrinkNote(`이 폰에서는 영상 줄이기가 안 돼서 원본(${Math.round(file.size / MB)}MB)을 그대로 올려요. 시간이 걸릴 수 있어요.`);
        } finally { release(); releaseReload(); }
      }
      setStatus('uploading'); setProgress(0);
      await submit(blob, { fileName, durationSec, onStatus: setMessage, onProgress: setProgress });
      rememberSent(file, { studentId: who?.student_id ?? null, name: who?.name ?? '', kind });
      setStatus('done'); setMessage('');
    } catch (e) {
      console.error(e);
      setStatus('error');
      if (studentAuthLost(e)) { setAuthLost(true); setMessage(''); }
      else if (e?.fileRead) { setMessage(''); setFileProblem(`${e.message}${e.detail ? ` (${e.detail})` : ''}`); }
      else setMessage((e?.message || '올리는 중 문제가 생겼어요.') + (e?.detail ? ` (${e.detail})` : ''));
    }
  }

  const blocked = ready === false;
  const busy = status === 'uploading' || status === 'compressing';
  const shrinkable = !!file && canCompress();
  const willShrink = shrinkable && shrink && file.size > SHRINK_OVER;
  // 명렬표를 못 불러오면(예: DB 업데이트 전) 친구 고르기 없이 예전처럼 내 영상만
  const noRoster = !isPublic && roster !== null && roster.length === 0;
  const emptyPublicRoster = isPublic && roster !== null && roster.length === 0;
  const me = roster?.find((r) => r.is_me) || null;
  const who = noRoster ? { student_id: null, is_me: true, name: '나' } : (roster?.find((r) => r.student_id === whoId) || null);
  const forFriend = !isPublic && !!who && !who.is_me;
  const latestOf = (k) => {
    if (who && !noRoster) { const at = k === 'posture' ? who.posture_at : who.record_at; return at ? { created_at: at } : null; }
    return mine.find((v) => kindOf(v) === k) || null; // mine 은 최신순
  };
  const chosen = who && kind ? kindInfo(kind) : null;
  const whoText = who ? `${who.student_number ? `${who.student_number} ` : ''}${who.is_me && !isPublic && !who.student_number ? '내' : who.name}` : '';
  const capLabel = chosen ? `${chosen.icon} ${chosen.label} · ${whoText}` : '';
  // 이미 이 폰에서 올린 같은 파일인지
  const sent = mode === 'file' && file ? sentInfo(file) : null;
  const sentWarn = sent
    ? (sent.studentId && who?.student_id && sent.studentId !== who.student_id
      ? `이 영상은 아까 「${sent.name}」 이름(${kindInfo(sent.kind).label})으로 올린 영상이에요. 다른 사람 영상을 고른 건 아닌지 확인해 주세요.`
      : `이 영상은 이미 ${kindInfo(sent.kind).label}(으)로 올린 영상이에요. 다시 올릴 필요 없어요.`)
    : '';

  // 올리기 직전 마지막 확인: 누구 영상인지 + 어떤 종류인지
  function confirmUpload() {
    if (!chosen || preview) return true;
    const other = kindInfo(kind === 'record' ? 'posture' : 'record');
    return window.confirm(`${whoText} 학생의\n${chosen.icon} ${chosen.label}(으)로 올릴까요?\n\n${other.icon} ${other.label}이면 '취소'를 누르고 위에서 종류를 바꿔 주세요.${sentWarn ? `\n\n⚠️ ${sentWarn}` : ''}`);
  }
  
  return (
    <div>
      <div className="card">
        <h2>📹 수행평가 영상 제출</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
          <b>자세평가 영상</b>과 <b>기록 영상</b>을 따로 내요. 찍은 영상은 선생님 구글 드라이브로 바로 가고, 선생님만 볼 수 있어요.
        </p>
        {ready === null && !readyError && <p className="muted" style={{ fontSize: 13 }}>준비 확인 중...</p>}
        {authLost && (
          <div className="msg msg-error" style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
            <span>⚠️ 로그인이 풀려서 영상을 낼 수 없어요.</span>
            {onRelogin && <button type="button" className="btn btn-primary" style={{ padding: '6px 10px', fontSize: 13, flexShrink: 0 }} onClick={onRelogin}>다시 로그인</button>}
          </div>
        )}
        {blocked && !authLost && <div className="msg msg-error">선생님이 아직 영상 받을 준비(구글 드라이브 연결)를 하지 않았어요. 선생님께 알려 주세요.</div>}
        {readyError && <div className="msg msg-error">⚠️ {readyError}</div>}

        {emptyPublicRoster && <div className="msg msg-error">이 반 명렬표가 아직 없어요. 선생님께 알려 주세요.</div>}
        {!noRoster && !emptyPublicRoster && (
          <WhoPicker roster={roster} me={me} who={who} onPick={chooseWho} disabled={busy} isPublic={isPublic} />
        )}
        {rosterError && !preview && <p className="muted" style={{ fontSize: 12.5 }}>명렬표를 불러오지 못해서 내 영상으로만 낼 수 있어요.</p>}

        {forFriend && (
          <div className="msg" style={{ background: '#fff4e0', color: '#8a5300', fontWeight: 700 }}>
            👥 {who.student_number} {who.name} 친구 영상으로 올라가요. (이 폰 주인 이름이 아니에요)
          </div>
        )}

        {who && <>
        <div style={{ fontWeight: 700, fontSize: 14, margin: '4px 0 8px' }}>{forFriend ? `${who.name}의 어떤 영상을 내나요?` : '어떤 영상을 내나요?'}</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
          {VIDEO_KINDS.map((k) => {
            const latest = latestOf(k.key);
            const on = kind === k.key;
            return (
              <button
                key={k.key}
                type="button"
                aria-pressed={on}
                onClick={() => chooseKind(k.key)}
                disabled={busy}
                style={{
                  padding: '12px 8px', borderRadius: 14, cursor: 'pointer', textAlign: 'center', lineHeight: 1.35,
                  border: `2px solid ${on ? k.color : '#d9d6cc'}`,
                  background: on ? k.color : '#fff',
                  color: on ? '#fff' : k.color,
                }}
              >
                <div style={{ fontSize: 22 }}>{k.icon}</div>
                <div style={{ fontWeight: 700, fontSize: 14.5 }}>{k.label}</div>
                <div style={{ fontSize: 12, opacity: 0.85 }}>{latest ? `✅ 냈어요 (${formatWhen(latest.created_at)})` : '아직 안 냈어요'}</div>
              </button>
            );
          })}
        </div>

        {!chosen && <p className="muted center" style={{ fontSize: 13, margin: '4px 0' }}>위에서 낼 영상 종류를 먼저 골라 주세요.</p>}
        </>}

        {chosen && (
          <>
            <div className="msg" style={{ background: chosen.color, color: '#fff', fontSize: 15, fontWeight: 800, textAlign: 'center' }}>
              지금 내는 영상: {capLabel}
            </div>
            <div className="msg" style={{ background: 'var(--surface-alt)', color: 'var(--primary)' }}>
              <b>{chosen.icon} {chosen.label}</b> — {chosen.guide}
            </div>

            {canRecord() && (
              <div className="pill-row">
                <button type="button" className={`pill ${mode === 'live' ? 'active' : ''}`} onClick={() => setMode('live')} disabled={busy}>📹 바로 촬영해서 제출</button>
                <button type="button" className={`pill ${mode === 'file' ? 'active' : ''}`} onClick={() => setMode('file')} disabled={busy}>📁 찍어 둔 영상 올리기</button>
              </div>
            )}
            {canRecord() && mode === 'file' && <p className="muted" style={{ fontSize: 12.5, margin: '-4px 0 8px' }}>💡 「📹 바로 촬영해서 제출」로 찍으면 영상이 작아서(3분에 약 30MB) 훨씬 빨리 올라가요.</p>}

            {/* 종류를 바꾸면 찍어 둔 영상이 다른 종류로 올라가지 않게 새로 시작 */}
            {mode === 'live' && <VideoCapture key={`${who.student_id}-${kind}`} submit={submit} maxSeconds={MAX_SECONDS} disabled={blocked} label={capLabel} color={chosen.color} confirmUpload={confirmUpload} />}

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
                {file && file.size > SHRINK_OVER && (shrinkable ? (
                  <label className="checkbox-row" style={{ alignItems: 'flex-start', background: shrink ? '#eef7f0' : '#fff4e0', borderRadius: 12, padding: '8px 10px', margin: '6px 0' }}>
                    <input type="checkbox" checked={shrink} onChange={(e) => setShrink(e.target.checked)} disabled={busy} />
                    <span style={{ fontSize: 13 }}>
                      <b>⚡ 영상 줄여서 올리기 (추천)</b> — 원본이 {Math.round(file.size / MB)}MB 라 그대로 올리면 오래 걸려요. 줄이면 약 1/10 크기가 돼서 훨씬 빨리 올라가요.
                      {' '}줄이는 동안 <b>화면을 켜 두세요.</b>
                    </span>
                  </label>
                ) : (
                  <p style={{ color: 'var(--danger)', fontSize: 12.5, fontWeight: 700 }}>
                    영상이 커요({Math.round(file.size / MB)}MB). 올리는 데 몇 분 걸릴 수 있어요. 다음부터는 「📹 바로 촬영해서 제출」로 찍으면 훨씬 빨라요.
                  </p>
                ))}
                {fileProblem && <div className="msg msg-error">⚠️ {fileProblem}</div>}
                {sentWarn && status !== 'done' && <div className="msg msg-error">⚠️ {sentWarn}</div>}

                {shrinkNote && <p className="muted" style={{ fontSize: 12.5, margin: '4px 0' }}>{shrinkNote}</p>}
                {busy && (
                  <div>
                    <div className="progress-bar"><div style={{ width: `${Math.round(progress * 100)}%` }} /></div>
                    <div style={{ fontSize: 13.5 }}>
                      {status === 'compressing' ? `① 영상 줄이는 중${shrinkMethod === 'realtime' ? ' (영상 길이만큼 걸려요)' : ''}` : `② ${message || '올리는 중'}`} {Math.round(progress * 100)}%
                      {status === 'uploading' && !willShrink && file && file.size > 30 * MB ? ` (${Math.round((progress * file.size) / MB)}/${Math.round(file.size / MB)}MB)` : ''}
                    </div>
                    <p className="muted" style={{ fontSize: 12.5 }}>📱 끝날 때까지 <b>이 화면을 켜 둔 채로</b> 기다려 주세요. 다른 앱으로 가거나 화면이 꺼지면 올리기가 멈춰요.</p>
                  </div>
                )}
                {status === 'done' && !isPublic && <div className="msg msg-ok">✅ {forFriend ? `${who.name} ` : ''}{chosen.label} 제출 완료! 선생님이 영상을 보고 채점해요.</div>}
                {status === 'error' && message && <div className="msg msg-error">⚠️ {message}</div>}
                {status !== 'done' && (
                  <button type="button" className="btn btn-accent btn-block" onClick={uploadFile} disabled={!file || busy || blocked || !!fileProblem} style={{ background: chosen.color, color: '#fff' }}>
                    {status === 'compressing' ? '줄이는 중...' : busy ? '올리는 중...' : `${forFriend || isPublic ? `${who.name} · ` : ''}${chosen.label} 올리기`}
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {isPublic && lastDone && (
          <div style={{ marginTop: 12 }}>
            <div className="msg msg-ok">✅ {lastDone.name} · {lastDone.label} 제출 완료!</div>
            <button type="button" className="btn btn-primary btn-block" onClick={nextPerson}>👥 다음 사람 영상 내기 (이름 다시 고르기)</button>
          </div>
        )}
      </div>

      {!isPublic && <div className="card">
        <h2>내가 낸 영상 ({mine.length})</h2>
        {mine.length === 0 && <p className="muted" style={{ margin: 0 }}>아직 낸 영상이 없어요.</p>}
        {mine.map((v) => {
          const k = kindInfo(kindOf(v));
          return (
            <div key={v.id} className="list-row">
              <span>{k.icon} {k.label} · {formatWhen(v.created_at)}</span>
              <span className="muted">{v.size_bytes ? `${Math.round((v.size_bytes / MB) * 10) / 10}MB` : ''}</span>
            </div>
          );
        })}
        {mine.length > 1 && <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>같은 종류를 여러 번 냈으면 선생님은 보통 가장 최근 영상으로 채점해요.</p>}
      </div>}
    </div>
  );
}

// 명렬표: 누구 영상인지 이름을 누름. 고르면 한 줄로 접힘(바꾸기 가능).
function WhoPicker({ roster, me, who, onPick, disabled, isPublic = false }) {
  const [open, setOpen] = useState(false);
  if (roster === null) return <p className="muted" style={{ fontSize: 13 }}>명렬표 불러오는 중...</p>;
  const mark = (r) => `${r.posture_at ? '🧍' : ''}${r.record_at ? '🎯' : ''}`;
  // 같은 반에 같은 이름이 둘(학번 잘못 친 로그인 등) → 번호를 꼭 확인하게 표시
  const nameCount = new Map();
  for (const r of roster || []) nameCount.set(r.name, (nameCount.get(r.name) || 0) + 1);

  if (who && !open) {
    return (
      <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between', gap: 8, margin: '4px 0 12px', padding: '10px 12px', borderRadius: 14, background: 'var(--surface-alt)' }}>
        <div style={{ fontWeight: 700, fontSize: 14.5 }}>
          👤 {who.student_number} {who.name} {isPublic ? null : who.is_me ? <span className="muted" style={{ fontWeight: 400 }}>(나)</span> : <span style={{ color: '#8a5300' }}>(친구)</span>}
        </div>
        <button type="button" className="btn btn-outline" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => setOpen(true)} disabled={disabled}>바꾸기</button>
      </div>
    );
  }

  const pick = (id) => { onPick(id); setOpen(false); };
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontWeight: 700, fontSize: 14, margin: '4px 0 8px' }}>
        누구 영상인가요? <span className="muted" style={{ fontWeight: 400, fontSize: 12.5 }}>{isPublic ? '명렬표에서 내 이름을 눌러요' : '친구 폰을 빌렸으면 내 이름을 눌러요'}</span>
      </div>
      {me && (
        <button type="button" className="btn btn-primary btn-block" style={{ marginBottom: 8 }} onClick={() => pick(me.student_id)} disabled={disabled}>
          🙋 {me.student_number} {me.name} (이 폰 주인)
        </button>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 6 }}>
        {roster.filter((r) => !r.is_me).map((r) => (
          <button
            key={r.student_id}
            type="button"
            aria-label={`${r.student_number} ${r.name}`}
            onClick={() => pick(r.student_id)}
            disabled={disabled}
            style={{
              padding: '8px 4px', borderRadius: 12, cursor: 'pointer', lineHeight: 1.3, textAlign: 'center',
              border: `2px solid ${who?.student_id === r.student_id ? 'var(--primary)' : '#e6e3da'}`, background: '#fff', color: 'var(--text, #222)',
            }}
          >
            <div className={nameCount.get(r.name) > 1 ? '' : 'muted'} style={{ fontSize: nameCount.get(r.name) > 1 ? 13 : 11.5, fontWeight: nameCount.get(r.name) > 1 ? 800 : 400, color: nameCount.get(r.name) > 1 ? '#b45309' : undefined }}>
              {r.student_number}{nameCount.get(r.name) > 1 ? ' ⚠️' : ''}
            </div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{r.name}</div>
            <div style={{ fontSize: 11, minHeight: 14 }}>{mark(r)}</div>
          </button>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>🧍 자세평가 영상 냄 · 🎯 기록 영상 냄 · ⚠️ 이름이 같은 학생이 있으니 번호를 꼭 확인 · 명렬표에 이름이 없으면 선생님께 알려 주세요.</p>
      {who && <button type="button" className="btn btn-outline btn-block" style={{ marginTop: 8 }} onClick={() => setOpen(false)}>닫기</button>}
    </div>
  );
}
