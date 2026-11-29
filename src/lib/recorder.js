// 앱 안 촬영용 카메라·녹화기 (캐치볼 평가 앱 live.js 의 앞부분)

export async function openCamera({ facingMode = 'environment' } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('이 브라우저는 카메라를 지원하지 않아요.');
  const constraints = {
    audio: false,
    video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
  };
  try {
    return await navigator.mediaDevices.getUserMedia(constraints);
  } catch (e) {
    if (e?.name === 'NotAllowedError') throw new Error('카메라 사용을 허용해 주세요. (브라우저 주소창 옆 설정에서 바꿀 수 있어요)');
    // 후면 카메라가 없으면 아무 카메라나
    return navigator.mediaDevices.getUserMedia({ audio: false, video: true });
  }
}

export function stopStream(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}

function pickRecorderType() {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4'];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

export function canRecord() {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

// 1.5Mbps → 1분에 약 10MB
export function createRecorder(stream, { bitsPerSecond = 1_500_000 } = {}) {
  const mimeType = pickRecorderType();
  if (mimeType == null) throw new Error('이 브라우저는 영상 녹화를 지원하지 않아요.');
  const rec = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: bitsPerSecond } : { videoBitsPerSecond: bitsPerSecond });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  let stopped;
  return {
    start() { stopped = new Promise((r) => { rec.onstop = r; }); rec.start(1000); },
    async stop() {
      if (rec.state !== 'inactive') rec.stop();
      await stopped;
      const type = (rec.mimeType || mimeType || 'video/webm').split(';')[0];
      return new Blob(chunks, { type });
    },
  };
}
