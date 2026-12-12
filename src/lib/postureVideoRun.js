// 지금 보는 채점 영상(같은 주소)을 보이지 않는 <video> 로 따로 열어, 일정 간격으로 넘기며 관절을 찾는다.
// 전부 선생님 기기(브라우저) 안에서만 — 영상·관절 정보를 밖으로 보내지 않는다.
import { loadPoseLandmarkerForAnalysis } from './poseModel';
import { analyzePostureFrames } from './postureVideo';

const MAX_SECONDS = 90;   // 이보다 긴 영상은 앞 90초만
const MAX_FRAMES = 160;   // 너무 오래 걸리지 않게

function once(el, ev, ms = 15000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error('영상을 읽는 데 너무 오래 걸려요.')); }, ms);
    const onOk = () => { cleanup(); resolve(); };
    const onErr = () => { cleanup(); reject(new Error('영상을 열지 못했어요.')); };
    function cleanup() { clearTimeout(timer); el.removeEventListener(ev, onOk); el.removeEventListener('error', onErr); }
    el.addEventListener(ev, onOk, { once: true });
    el.addEventListener('error', onErr, { once: true });
  });
}

export async function analyzePostureVideo(src, { onProgress, signal } = {}) {
  onProgress?.(0, '관절 인식 모델 준비 중…');
  const landmarker = await loadPoseLandmarkerForAnalysis();
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
  v.src = src;
  try {
    await once(v, 'loadedmetadata');
    let dur = v.duration;
    if (!Number.isFinite(dur)) { // 브라우저 녹화 webm: 길이 정보가 없음 → 끝으로 한 번 넘겨서 알아냄
      v.currentTime = 1e9; await once(v, 'seeked'); dur = v.duration; v.currentTime = 0; await once(v, 'seeked');
    }
    if (!Number.isFinite(dur) || dur <= 0) throw new Error('영상 길이를 알 수 없어요.');
    const span = Math.min(dur, MAX_SECONDS);
    const step = Math.max(0.2, span / MAX_FRAMES);
    const frames = [];
    for (let t = Math.min(0.1, span / 2); t < span; t += step) {
      if (signal?.aborted) throw new Error('취소했어요.');
      v.currentTime = t;
      await once(v, 'seeked');
      if (v.readyState < 2) await once(v, 'loadeddata').catch(() => {});
      const r = landmarker.detect(v);
      frames.push({ t, lm: r.landmarks?.[0] || null, wl: r.worldLandmarks?.[0] || null });
      onProgress?.(t / span, '관절 찾는 중…');
    }
    onProgress?.(1, '판단 중…');
    return { ...analyzePostureFrames(frames, { step }), duration: dur, analyzedSeconds: span };
  } finally {
    v.removeAttribute('src'); v.load();
  }
}
