// 찍어 둔 큰 영상을 올리기 전에 폰 안에서 작게 다시 녹화(캐치볼 compress.js 를 다듬음).
// 영상을 한 번 재생하면서 캔버스에 그린 것을 녹화하므로 "영상 길이만큼" 시간이 걸린다.
// 폰 카메라 원본(1분 100~450MB) → 긴 변 1280px·1.6Mbps 로 1분 약 12MB. 채점에는 충분한 화질.
// 일부 폰·브라우저는 실패할 수 있어서, 실패하면 부르는 쪽이 원본을 그대로 올린다.

const MAX_SIDE = 1280;
const STALL_MS = 10000; // 이만큼 재생이 안 나가면 실패로 봄

export function canCompress() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

function pickMimeType() {
  const candidates = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function waitEvent(el, name, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(name + ' 대기 시간 초과')), timeoutMs);
    el.addEventListener(name, () => { clearTimeout(t); resolve(); }, { once: true });
    el.addEventListener('error', () => { clearTimeout(t); reject(new Error('영상을 재생할 수 없어요.')); }, { once: true });
  });
}

export const extForMime = (mime) => (/mp4/.test(mime || '') ? 'mp4' : 'webm');

/** @returns {Promise<{ blob: Blob, mimeType: string, duration: number|null }>} */
export async function compressVideo(file, { maxSide = MAX_SIDE, fps = 30, bitsPerSecond = 1_600_000, onProgress } = {}) {
  if (!canCompress()) throw new Error('이 브라우저는 영상 줄이기를 지원하지 않아요.');
  const mimeType = pickMimeType();
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  // 화면에 붙여 둬야 재생을 멈추지 않는 브라우저가 있어서 안 보이게 붙인다
  Object.assign(video.style, { position: 'fixed', left: '-10px', top: '-10px', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.preload = 'auto';
  video.src = url;
  document.body.appendChild(video);
  let rec = null;
  try {
    await waitEvent(video, 'loadedmetadata');
    if (!video.videoWidth) throw new Error('영상 크기를 읽을 수 없어요.');
    if (!Number.isFinite(video.duration)) {
      await new Promise((resolve) => {
        const done = () => { video.removeEventListener('durationchange', done); resolve(); };
        video.addEventListener('durationchange', done);
        video.currentTime = 1e9;
        setTimeout(done, 3000);
      });
      video.currentTime = 0;
      await waitEvent(video, 'seeked', 5000).catch(() => {});
    }
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.round((video.videoWidth * scale) / 2) * 2;
    const h = Math.round((video.videoHeight * scale) / 2) * 2;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(fps);
    rec = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: bitsPerSecond } : { videoBitsPerSecond: bitsPerSecond });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((resolve) => { rec.onstop = resolve; });

    const duration = Number.isFinite(video.duration) ? video.duration : null;
    let lastT = -1, lastMove = Date.now(), finished = false;
    const draw = () => {
      ctx.drawImage(video, 0, 0, w, h);
      if (video.currentTime !== lastT) { lastT = video.currentTime; lastMove = Date.now(); }
      if (duration) onProgress?.(Math.min(1, video.currentTime / duration));
    };
    let rafId = 0;
    const loop = () => {
      if (finished || video.ended) return;
      draw();
      if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(loop);
      else rafId = requestAnimationFrame(loop);
    };

    rec.start(1000);
    draw();
    loop();
    await video.play();
    await new Promise((resolve, reject) => {
      video.addEventListener('ended', resolve, { once: true });
      const id = setInterval(() => {
        if (video.ended) { clearInterval(id); resolve(); return; }
        // 화면이 꺼지거나 재생이 멈추면 실패 처리(원본으로 올리게)
        if (Date.now() - lastMove > STALL_MS) { clearInterval(id); reject(new Error('영상 재생이 멈췄어요')); }
        if (video.paused && !video.ended) video.play().catch(() => {});
      }, 1000);
      video.addEventListener('ended', () => clearInterval(id), { once: true });
    });
    finished = true;
    cancelAnimationFrame(rafId);
    draw();
    rec.stop();
    await stopped;
    const type = (rec.mimeType || mimeType || 'video/webm').split(';')[0];
    const blob = new Blob(chunks, { type });
    if (!blob.size) throw new Error('줄인 영상이 비어 있어요.');
    onProgress?.(1);
    return { blob, mimeType: type, duration: duration ?? video.duration };
  } finally {
    try { if (rec && rec.state !== 'inactive') rec.stop(); } catch { /* 무시 */ }
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
    URL.revokeObjectURL(url);
  }
}
