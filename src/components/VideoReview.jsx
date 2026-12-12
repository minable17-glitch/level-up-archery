import { useEffect, useRef, useState } from 'react';
import { adminDeleteVideoSubmission } from '../lib/api';
import { drivePrefetch, driveStreamStatus, driveStreamUrl, fetchDriveVideo, fixVideo, forgetDriveToken, trashDriveFile } from '../lib/drive';
import { VIDEO_KINDS, kindInfo, kindOf } from '../lib/videoKinds';

const MB = 1024 * 1024;
const SPEEDS = [0.5, 1, 1.5, 2];

function formatWhen(iso) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// 친구 폰을 빌려 낸 영상(올린 폰 주인 ≠ 영상 주인)
const byFriend = (v) => !!v?.submitted_by && v.submitted_by !== v.student_id;
// 첫 화면에서 로그인 없이 명렬표로 낸 영상(올린 폰 주인을 모름)
const byPublic = (v) => !v?.submitted_by && !!v?.submitted_by_name;

// 영상 하나 받아서 재생(속도 조절, ±5초). 다른 영상을 고르면 key 가 바뀌어 새로 만들어짐.
function DrivePlayer({ fileId, size = 0, compact = false, onTheater = null, prefetch = null }) {
  const [state, setState] = useState('loading'); // loading | ready | error
  const [pct, setPct] = useState(null);
  const [error, setError] = useState('');
  const [url, setUrl] = useState(null);
  const [speed, setSpeed] = useState(1);
  const videoRef = useRef(null);

  // 먼저 "받으면서 바로 재생"(몇 초 안에 시작, 건너뛰면 그 부분만 받음). 안 되면 전부 받은 뒤 재생.
  const [mode, setMode] = useState('stream'); // stream | download
  const [retried, setRetried] = useState(false);
  const [got, setGot] = useState(null); // 서비스워커가 받은 양 { size, got, rate }
  useEffect(() => {
    let cancelled = false, objectUrl = null;
    const download = () => fetchDriveVideo(fileId, (p) => { if (!cancelled) setPct(Math.round(p * 100)); })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
        setState('ready');
      })
      .catch((e) => { if (!cancelled) { setState('error'); setError(e?.message || '영상을 불러오지 못했어요.'); } });
    if (mode === 'stream') {
      driveStreamUrl(fileId, size)
        .then((u) => {
          if (cancelled) return;
          if (u) { setUrl(u); setState('ready'); } else setMode('download');
        })
        .catch(() => { if (!cancelled) setMode('download'); });
    } else download();
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [fileId, size, mode]);

  // 받는 중이면 얼마나 받았는지 보여 줌(다 받으면 되감기·건너뛰기가 바로 됨)
  const streaming = mode === 'stream' && state === 'ready';
  const gotRef = useRef(null);
  const [hold, setHold] = useState(null); // 인터넷이 느릴 때: 끊기지 않게 몇 초 더 받고 재생 { wait }
  const holdRef = useRef(false);
  const overrideRef = useRef(false); // 「그냥 재생」을 눌렀으면 이 영상은 더 안 기다림
  const prefetchId = prefetch?.fileId || null;
  const prefetchSize = prefetch?.size || 0;
  useEffect(() => {
    if (!streaming) return undefined;
    let stop = false, prefetched = false;
    const tick = async () => {
      const s = await driveStreamStatus(fileId).catch(() => null);
      if (stop) return;
      gotRef.current = s;
      setGot(s);
      if (holdRef.current) {
        const w = waitSecs();
        if (w <= 0) { holdRef.current = false; setHold(null); videoRef.current?.play().catch(() => {}); }
        else setHold({ wait: w });
      }
      if (s && s.got >= s.size) {
        // 다 받았으면 다음 학생 영상을 미리 받아 둠
        if (!prefetched && prefetchId && prefetchId !== fileId) { prefetched = true; drivePrefetch(prefetchId, prefetchSize).catch(() => {}); }
        return;
      }
      timer = setTimeout(tick, 1000);
    };
    let timer = setTimeout(tick, 300);
    return () => { stop = true; clearTimeout(timer); };
    // waitSecs 는 ref 만 읽음
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streaming, fileId, prefetchId, prefetchSize]);

  // 지금 재생하면 끝까지 안 끊기려면 몇 초 더 받아야 하나(0 이하면 바로 재생해도 됨)
  function waitSecs() {
    const s = gotRef.current, v = videoRef.current;
    if (!s || !v || s.got >= s.size || !(s.rate > 0) || !Number.isFinite(v.duration) || !v.duration) return 0;
    const playLeft = (v.duration - v.currentTime) / (v.playbackRate || 1);
    return Math.ceil((s.size - s.got) / s.rate - playLeft * 0.85);
  }
  // 재생을 눌렀거나 재생 중 끊겼을 때: 인터넷이 영상보다 느리면 잠깐 멈추고 충분히 받은 뒤 자동 재생
  function maybeHold() {
    if (!streaming || overrideRef.current || holdRef.current) return;
    const w = waitSecs();
    if (w > 2) { holdRef.current = true; setHold({ wait: w }); videoRef.current?.pause(); }
  }
  function onPlay() {
    if (holdRef.current) { overrideRef.current = true; holdRef.current = false; setHold(null); return; } // 기다리는 중에 직접 재생 → 그냥 재생
    maybeHold();
  }
  function playNow() { overrideRef.current = true; holdRef.current = false; setHold(null); videoRef.current?.play().catch(() => {}); }

  // 바로 재생이 실패하면(열쇠 만료 등) 새 열쇠로 한 번 더, 그래도 안 되면 전부 받은 뒤 재생
  function onVideoError() {
    if (mode !== 'stream') return;
    forgetDriveToken();
    const at = videoRef.current?.currentTime || 0;
    if (!retried) {
      setRetried(true);
      driveStreamUrl(fileId, size).then((u) => {
        if (!u) { setState('loading'); setUrl(null); setMode('download'); return; }
        setUrl(`${u}&r=1`);
        const v = videoRef.current;
        if (v && at) v.addEventListener('loadedmetadata', () => { v.currentTime = at; }, { once: true });
      }).catch(() => { setState('loading'); setUrl(null); setMode('download'); });
      return;
    }
    setState('loading'); setUrl(null); setPct(null); setMode('download');
  }

  // 브라우저에서 녹화한 webm 은 길이 정보가 없어 재생 막대가 안 움직임 → 끝으로 한 번 건너뛰어 길이를 알아냄
  function onLoadedMetadata() {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = speed;
    if (Number.isFinite(v.duration)) return;
    const done = () => { v.removeEventListener('durationchange', done); v.currentTime = 0; };
    v.addEventListener('durationchange', done);
    v.currentTime = 1e9;
  }

  function pickSpeed(s) { setSpeed(s); if (videoRef.current) videoRef.current.playbackRate = s; }
  function jump(d) { const v = videoRef.current; if (v) v.currentTime = Math.max(0, (v.currentTime || 0) + d); }

  if (state === 'loading') return <p className="muted center">영상을 가져오는 중...{pct != null ? ` ${pct}%` : ''}</p>;
  if (state === 'error') return <div className="msg msg-error">⚠️ {error}</div>;
  return (
    <>
      {/* 채점 화면에서는 기본 전체화면(채점 칸이 가려짐) 대신 「크게 보기」 */}
      <video ref={videoRef} data-file-id={fileId} className={`video-box${compact ? ' compact' : ''}`} src={url} controls playsInline preload="auto" onLoadedMetadata={onLoadedMetadata} onError={onVideoError} onPlay={onPlay} onWaiting={maybeHold} {...(onTheater ? { controlsList: 'nofullscreen', disablePictureInPicture: true } : {})} />
      {hold && (
        <div className="stream-hold" role="status">
          <span>⏳ 인터넷이 영상보다 느려요. 끊기지 않게 <b>약 {hold.wait}초</b> 더 받고 자동으로 재생할게요.</span>
          <button type="button" className="btn btn-outline" onClick={playNow}>그냥 재생</button>
        </div>
      )}
      {streaming && got && got.size > 0 && (
        <div className="stream-progress" aria-live="polite">
          <div className="stream-bar"><span style={{ width: `${Math.min(100, Math.round((got.got / got.size) * 100))}%` }} /></div>
          <span className="muted small">
            {got.got >= got.size
              ? '✓ 다 받았어요 — 되감기·건너뛰기 바로 돼요'
              : `영상 받는 중 ${Math.round((got.got / got.size) * 100)}%${got.rate > 0 ? ` · 약 ${Math.max(1, Math.ceil((got.size - got.got) / got.rate))}초 남음` : ''}${got.error ? ' · 다시 시도 중' : ''}`}
          </span>
        </div>
      )}
      <div className="row" style={{ alignItems: 'center', marginTop: 8, gap: 6 }}>
        <button type="button" className="btn btn-outline" style={{ padding: '6px 10px' }} onClick={() => jump(-5)}>◀ 5초</button>
        <button type="button" className="btn btn-outline" style={{ padding: '6px 10px' }} onClick={() => jump(5)}>5초 ▶</button>
        {SPEEDS.map((s) => (
          <button key={s} type="button" className={`pill ${speed === s ? 'active' : ''}`} style={{ padding: '6px 10px' }} onClick={() => pickSpeed(s)}>{s}배</button>
        ))}
      </div>
      {onTheater && (
        <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 8, padding: '10px 0' }} onClick={onTheater}>
          ⛶ 크게 보기 (채점 칸 같이 보기)
        </button>
      )}
    </>
  );
}

// 선생님 채점 화면 위쪽: 학생이 낸 영상 보기·지우기(자세평가 영상 / 기록 영상 따로). videos 는 최신순.
export default function VideoReview({ videos, onDeleted, students = [], onChanged = null, initialKind = null, compactVideo = false, onKindChange = null, onTheater = null, prefetch = null, onSelect = null, onReviewed = null, requestKind = null }) {
  // 채점 순서(① 정확도 → ② 자세)에 맞춰 기록 영상부터, 없으면 자세평가 영상부터
  const [kind, setKind] = useState(() => initialKind || (videos.some((v) => kindOf(v) === 'record') ? 'record' : 'posture'));
  const [selectedId, setSelectedId] = useState(null);
  // 채점 칸(크게 보기 옆 칸)에서 「자세평가 영상 / 기록 영상」을 바꾸라고 하면 따름
  const [lastReq, setLastReq] = useState(0);
  if (requestKind?.at && requestKind.at !== lastReq && requestKind.kind) {
    setLastReq(requestKind.at);
    setKind(requestKind.kind);
    setSelectedId(null);
  }
  const [deleting, setDeleting] = useState(false);
  const [fixing, setFixing] = useState('');
  const [moveOpen, setMoveOpen] = useState(false);
  const list = videos.filter((v) => kindOf(v) === kind);
  const selected = list.find((v) => v.id === selectedId) || list[0] || null;
  // 지금 보는 영상을 채점 화면에 알려 줌(채점하면 이 영상에 「평가함」 표시)
  const selectedKey = selected?.id || null;
  useEffect(() => { onSelect?.(selected); }, [selectedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [reviewBusy, setReviewBusy] = useState(false);
  async function toggleReviewed() {
    if (!selected || !onReviewed) return;
    setReviewBusy(true);
    try { await onReviewed(selected, !selected.reviewed_at); }
    catch (e) { window.alert(e?.message || '표시하지 못했어요.'); }
    finally { setReviewBusy(false); }
  }

  async function remove() {
    if (!selected) return;
    if (!window.confirm('이 영상을 지울까요? 제출 기록이 지워지고 드라이브의 영상은 휴지통으로 가요.')) return;
    setDeleting(true);
    try {
      const fileId = await adminDeleteVideoSubmission(selected.id);
      try { await trashDriveFile(fileId || selected.drive_file_id); }
      catch (e) { window.alert('기록은 지웠지만 드라이브 영상을 휴지통으로 옮기지 못했어요: ' + (e?.message || '')); }
      setSelectedId(null);
      onDeleted(selected.id);
    } catch (e) {
      window.alert('영상을 지우지 못했어요: ' + (e?.message || ''));
    } finally { setDeleting(false); }
  }

  // 학생이 종류를 잘못 골랐거나 다른 사람 이름으로 낸 영상 고치기(드라이브 파일 이름·폴더도 함께)
  async function fix(change, label) {
    if (!selected) return;
    if (!window.confirm(label)) return;
    setFixing(label);
    try {
      const row = await fixVideo(selected.id, change);
      if (row) {
        onChanged?.(row);
        if (change.kind) { setKind(row.kind); onKindChange?.(row.kind); }
        setSelectedId(null);
        setMoveOpen(false);
      }
    } catch (e) {
      window.alert('고치지 못했어요: ' + (e?.message || '') + (/알 수 없는 요청/.test(e?.message || '') ? ' (archery-drive 함수를 새 코드로 다시 배포해 주세요)' : ''));
    } finally { setFixing(''); }
  }
  const otherKind = kindInfo(kind === 'record' ? 'posture' : 'record');
  const moveTargets = students.filter((s) => s.student_id !== selected?.student_id);

  return (
    <div className="card">
      <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>🎥 제출 영상</h2>
        {selected?.drive_link && <a href={selected.drive_link} target="_blank" rel="noreferrer" className="muted" style={{ fontSize: 12.5 }}>드라이브에서 보기</a>}
      </div>
      <div className="pill-row">
        {VIDEO_KINDS.map((k) => (
          <button key={k.key} type="button" className={`pill ${kind === k.key ? 'active' : ''}`} onClick={() => { setKind(k.key); setSelectedId(null); onKindChange?.(k.key); }}>
            {k.icon} {k.label} ({videos.filter((v) => kindOf(v) === k.key).length})
            {(() => {
              const of = videos.filter((v) => kindOf(v) === k.key);
              if (!of.length || !onReviewed) return null;
              return of.every((v) => v.reviewed_at) ? <span className="rv-tag done">✓</span> : <span className="rv-tag new">안 봄</span>;
            })()}
          </button>
        ))}
      </div>
      {!selected && <p className="muted" style={{ margin: '4px 0' }}>이 학생은 아직 {kindInfo(kind).label}을 내지 않았어요.</p>}
      {selected && list.length > 1 && (
        <div className="field" style={{ marginBottom: 8 }}>
          <select value={selected.id} onChange={(e) => setSelectedId(e.target.value)}>
            {list.map((v, i) => (
              <option key={v.id} value={v.id}>
                {i === 0 ? '최신 · ' : ''}{formatWhen(v.created_at)}{v.size_bytes ? ` · ${Math.round((v.size_bytes / MB) * 10) / 10}MB` : ''}{byFriend(v) ? ' · 친구 폰' : byPublic(v) ? ' · 로그인 없이' : ''}{onReviewed ? (v.reviewed_at ? ' · ✓평가함' : ' · 안 봄') : ''}
              </option>
            ))}
          </select>
        </div>
      )}
      {selected && (
        <>
          {byFriend(selected) && <p className="muted" style={{ fontSize: 12.5, margin: '0 0 6px' }}>📱 {selected.submitted_by_name || '다른 학생'} 폰으로 낸 영상이에요.</p>}
          {byPublic(selected) && <p className="muted" style={{ fontSize: 12.5, margin: '0 0 6px' }}>📋 로그인 없이 명렬표에서 이름을 골라 낸 영상이에요.</p>}
          {onReviewed && (
            <div className={`review-line${selected.reviewed_at ? ' done' : ''}`}>
              <span>{selected.reviewed_at ? `✓ 평가한 영상 · ${formatWhen(selected.reviewed_at)}` : '아직 평가 안 한 영상 — 채점하면 자동으로 「평가함」 표시돼요'}</span>
              <button type="button" className="btn btn-outline" disabled={reviewBusy} onClick={toggleReviewed}>
                {selected.reviewed_at ? '표시 지우기' : '✓ 평가함'}
              </button>
            </div>
          )}
          <DrivePlayer key={selected.id} fileId={selected.drive_file_id} size={selected.size_bytes || 0} compact={compactVideo} onTheater={onTheater} prefetch={prefetch} />
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
            {onChanged && (
              <button type="button" className="btn btn-outline" disabled={!!fixing} style={{ padding: '6px 10px', fontSize: 12.5 }}
                onClick={() => fix({ kind: otherKind.key }, `이 영상을 ${otherKind.icon} ${otherKind.label}(으)로 바꿀까요? 드라이브 폴더·파일 이름도 같이 바뀌어요.`)}>
                {fixing && fixing.includes(otherKind.label) ? '바꾸는 중...' : `${otherKind.icon} ${otherKind.label}(으)로 바꾸기`}
              </button>
            )}
            {onChanged && moveTargets.length > 0 && (
              <button type="button" className="btn btn-outline" disabled={!!fixing} style={{ padding: '6px 10px', fontSize: 12.5 }} onClick={() => setMoveOpen((v) => !v)}>
                👤 다른 학생 영상으로 옮기기
              </button>
            )}
            <button type="button" className="btn btn-outline" onClick={remove} disabled={deleting || !!fixing} style={{ padding: '6px 10px', fontSize: 12.5 }}>
              {deleting ? '지우는 중...' : '이 영상 지우기'}
            </button>
          </div>
          {moveOpen && (
            <div className="field" style={{ marginTop: 8, marginBottom: 0 }}>
              <select aria-label="옮길 학생" value="" disabled={!!fixing}
                onChange={(e) => {
                  const t = moveTargets.find((s) => s.student_id === e.target.value);
                  if (t) fix({ studentId: t.student_id }, `이 영상을 ${t.student_number} ${t.name} 학생 영상으로 옮길까요? 드라이브 파일 이름도 같이 바뀌어요.`);
                }}>
                <option value="">누구 영상인가요? (학생 고르기)</option>
                {moveTargets.map((s) => <option key={s.student_id} value={s.student_id}>{s.student_number} {s.name}</option>)}
              </select>
            </div>
          )}
        </>
      )}
    </div>
  );
}
