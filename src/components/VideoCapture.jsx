import { useEffect, useRef, useState } from 'react';
import { canRecord, createRecorder, openCamera, stopStream } from '../lib/recorder';
import { holdReload } from '../lib/updateGuard';

const MB = 1024 * 1024;
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// 앱 안에서 바로 촬영: 카메라 켜기(전체 화면) → 촬영 → 찍은 영상 확인 → "올리기" 또는 "다시 찍기".
// 찍자마자 올리지 않는다(캐치볼에서 실패한 시도까지 올라가는 문제가 있었음).
// submit(blob, { fileName, durationSec, onStatus, onProgress }) 는 부모(VideoSubmit)가 준다.
// label/color: 지금 찍는 영상(누구 · 어떤 종류)을 카메라 화면과 올리기 버튼에 크게 보여 줌.
// confirmUpload(): 올리기 전에 "이 종류가 맞나요?" 확인(false 면 올리지 않고 확인 화면에 머묾).
export default function VideoCapture({ submit, maxSeconds = 180, disabled = false, label = '', color = '', confirmUpload = null }) {
  const [phase, setPhase] = useState('idle'); // idle | opening | ready | recording | review | uploading | done | error
  const [message, setMessage] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [portrait, setPortrait] = useState(false);
  const [review, setReview] = useState(null); // { blob, url, duration, sizeMb, auto }
  const [progress, setProgress] = useState(0);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const startAtRef = useRef(0);
  const stoppingRef = useRef(false);
  const stopRef = useRef(null);
  const boxRef = useRef(null);

  useEffect(() => () => stopStream(streamRef.current), []); // 화면을 벗어나면 카메라를 반드시 끈다
  // 찍는 중·확인 중·올리는 중에는 새 버전 새로고침을 미룸(찍은 영상이 날아가지 않게)
  const busy = phase === 'opening' || phase === 'ready' || phase === 'recording' || phase === 'review' || phase === 'uploading';
  useEffect(() => (busy ? holdReload() : undefined), [busy]);
  useEffect(() => () => { if (review?.url) URL.revokeObjectURL(review.url); }, [review]);
  useEffect(() => { if (phase === 'review' || phase === 'done' || phase === 'error') boxRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [phase]);

  // 카메라가 화면 전체를 쓰는 동안: 뒤 페이지 스크롤 막기, 화면 꺼짐 막기
  const fullScreen = phase === 'ready' || phase === 'recording';
  useEffect(() => {
    if (!fullScreen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let lock = null;
    navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
    return () => { document.body.style.overflow = prev; lock?.release?.().catch(() => {}); };
  }, [fullScreen]);

  useEffect(() => {
    if (phase !== 'recording') return undefined;
    const id = setInterval(() => {
      const t = (performance.now() - startAtRef.current) / 1000;
      setElapsed(t);
      if (t >= maxSeconds) stopRef.current?.(true);
    }, 250);
    return () => clearInterval(id);
  }, [phase, maxSeconds]);

  async function open() {
    setMessage('');
    setPhase('opening');
    try {
      const stream = await openCamera();
      streamRef.current = stream;
      const v = videoRef.current;
      v.srcObject = stream;
      await v.play();
      setPortrait(!!(v.videoWidth && v.videoHeight && v.videoWidth < v.videoHeight));
      setPhase('ready');
    } catch (e) {
      stopStream(streamRef.current);
      streamRef.current = null;
      setPhase('error');
      setMessage(e?.message || '카메라를 열 수 없어요.');
    }
  }

  function closeCamera() {
    stopStream(streamRef.current);
    streamRef.current = null;
    setMessage('');
    setPhase('idle');
  }

  function startRecording() {
    try {
      recorderRef.current = createRecorder(streamRef.current);
    } catch (e) { setMessage(e?.message || '녹화를 시작할 수 없어요.'); return; }
    stoppingRef.current = false;
    startAtRef.current = performance.now();
    setElapsed(0);
    recorderRef.current.start();
    setMessage('');
    setPhase('recording');
  }

  async function stopRecording(auto = false) {
    const recorder = recorderRef.current;
    if (!recorder || stoppingRef.current) return;
    stoppingRef.current = true;
    const duration = Math.round((performance.now() - startAtRef.current) / 1000);
    setPhase('review');
    setReview(null);
    let blob;
    try {
      blob = await recorder.stop();
    } catch (e) {
      setPhase('error'); setMessage('녹화 파일을 만들지 못했어요: ' + (e?.message || '')); return;
    }
    recorderRef.current = null;
    setReview({ blob, url: URL.createObjectURL(blob), duration, sizeMb: Math.round((blob.size / MB) * 10) / 10, auto });
  }
  useEffect(() => { stopRef.current = stopRecording; });

  async function retake() {
    setReview(null);
    if (streamRef.current?.active && videoRef.current) {
      try { await videoRef.current.play(); } catch { /* 무시 */ }
      setPhase('ready');
    } else {
      await open();
    }
  }

  async function upload() {
    if (!review) return;
    if (confirmUpload && !confirmUpload()) return;
    stopStream(streamRef.current);
    streamRef.current = null;
    setPhase('uploading'); setProgress(0); setMessage('');
    try {
      const ext = /mp4/.test(review.blob.type) ? 'mp4' : 'webm';
      await submit(review.blob, { fileName: `video.${ext}`, durationSec: review.duration, onStatus: setMessage, onProgress: setProgress });
      setPhase('done');
      setMessage('');
    } catch (e) {
      console.error(e);
      setPhase('error');
      setMessage((e?.message || '올리는 중 문제가 생겼어요.') + (e?.detail ? ` (${e.detail})` : ''));
    }
  }

  if (!canRecord()) {
    return <div className="msg msg-error">이 브라우저는 앱 안 촬영을 지원하지 않아요. 위에서 "찍어 둔 영상 올리기"를 이용해 주세요.</div>;
  }

  const remain = Math.max(0, maxSeconds - elapsed);

  return (
    <div ref={boxRef}>
      <div className={`cam-full ${fullScreen ? '' : 'is-hidden'}`}>
        <div className="cam-view">
          <video ref={videoRef} playsInline muted autoPlay />
          <div className="cam-top">
            {label && <span className="cam-pill" style={{ background: color || undefined, fontWeight: 800 }}>{label}</span>}
            {phase === 'ready' && <span className="cam-pill">준비되면 빨간 버튼을 누르세요 · 최대 {fmt(maxSeconds)}</span>}
            {phase === 'recording' && <span className="cam-pill rec"><span className="dot" />촬영 중 {fmt(elapsed)} · 남은 시간 {fmt(remain)}</span>}
            {portrait && phase === 'ready' && <span className="cam-pill">📱 폰을 가로로 눕히면 활 쏘는 모습이 더 잘 보여요</span>}
            {message && <span className="cam-pill">{message}</span>}
          </div>
        </div>
        <div className="cam-bar">
          {phase === 'ready' && (
            <>
              <button type="button" className="btn" onClick={closeCamera}>닫기</button>
              <button type="button" className="cam-shutter" onClick={startRecording} aria-label="촬영 시작"><span /></button>
              <span style={{ minWidth: 72 }} />
            </>
          )}
          {phase === 'recording' && (
            <button type="button" className="cam-shutter is-rec" onClick={() => stopRecording(false)} aria-label="촬영 끝"><span /></button>
          )}
        </div>
      </div>

      {phase === 'idle' && (
        <>
          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
            카메라가 화면 전체로 열려요. 찍고 나면 영상을 확인하고 올릴지 다시 찍을지 고를 수 있어요. (최대 {fmt(maxSeconds)})
          </p>
          <button type="button" className="btn btn-accent btn-block" onClick={open} disabled={disabled}>📷 카메라 켜기</button>
        </>
      )}
      {phase === 'opening' && <p className="muted center">카메라를 준비하는 중...</p>}
      {phase === 'review' && (
        review ? (
          <div>
            {review.auto && <p className="muted" style={{ fontSize: 13 }}>⏱ {fmt(maxSeconds)}이 지나 촬영을 마쳤어요.</p>}
            <p style={{ fontSize: 14, marginTop: 0 }}><b>찍은 영상을 확인하세요.</b> 잘 찍혔으면 올리고, 아니면 다시 찍으세요. ({fmt(review.duration)} · {review.sizeMb}MB)</p>
            <video className="video-box" src={review.url} controls playsInline />
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn btn-accent" style={{ flex: 1, ...(color ? { background: color, color: '#fff' } : {}) }} onClick={upload}>✅ {label ? `${label}(으)로 올리기` : '이 영상 올리기'}</button>
              <button type="button" className="btn btn-outline" onClick={retake}>🔄 다시 찍기</button>
            </div>
          </div>
        ) : <p className="muted center">영상 정리 중...</p>
      )}
      {phase === 'uploading' && (
        <div>
          <div className="progress-bar"><div style={{ width: `${Math.round(progress * 100)}%` }} /></div>
          <div style={{ fontSize: 13.5 }}>{message || '올리는 중'} {Math.round(progress * 100)}%</div>
          <p className="muted" style={{ fontSize: 12.5 }}>📱 끝날 때까지 <b>이 화면을 켜 둔 채로</b> 기다려 주세요. 다른 앱으로 가거나 화면이 꺼지면 올리기가 멈춰요.</p>
        </div>
      )}
      {phase === 'done' && (
        <div>
          <div className="msg msg-ok">✅ 제출 완료! 선생님이 영상을 보고 채점해요.</div>
          <button type="button" className="btn btn-outline btn-block" onClick={() => { setReview(null); setPhase('idle'); }}>한 번 더 찍기</button>
        </div>
      )}
      {phase === 'error' && (
        <div>
          <div className="msg msg-error">⚠️ {message}</div>
          <div className="row">
            {review?.blob && <button type="button" className="btn btn-accent" onClick={upload}>다시 올리기</button>}
            <button type="button" className="btn btn-outline" onClick={() => { setReview(null); setMessage(''); setPhase('idle'); }}>처음부터</button>
          </div>
        </div>
      )}
    </div>
  );
}
