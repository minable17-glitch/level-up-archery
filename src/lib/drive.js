// 구글 드라이브 영상 저장 (캐치볼 평가 앱 drive.js 를 옮겨 옴).
// 선생님이 한 번 "구글 드라이브 연결"로 허락해 두면, 엣지 함수(supabase/functions/archery-drive)가
// 그 열쇠로 업로드 주소를 열어 주고 학생 폰이 선생님 드라이브로 바로 올린다.
// 업로드 부분(조각 나누기·이어 올리기·멈춤 감지·중계 경로)은 캐치볼에서 실제 수업으로 검증된 그대로다.
import { supabase } from './supabaseClient';
import { waitUsable } from './keepAwake';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const FN_URL = `${SUPABASE_URL}/functions/v1/archery-drive`;

const STALL_MS = 40000; // 이만큼 아무것도 안 올라가면 멈춘 것으로 보고 끊고 다시 시도
// 전송이 조용히 멈추는 경우(이동통신에서 흔함)를 잡는 감시: 진행이 없으면 abort → onerror 대신 여기서 실패 처리
function watchStall(xhr, reject) {
  let last = Date.now();
  const tick = () => { last = Date.now(); };
  xhr.upload.addEventListener('progress', tick);
  xhr.addEventListener('readystatechange', tick);
  const id = setInterval(() => {
    if (document.visibilityState !== 'visible') { last = Date.now(); return; } // 화면이 꺼진 동안은 세지 않음
    if (Date.now() - last > STALL_MS) { clearInterval(id); try { xhr.abort(); } catch { /* 무시 */ } reject(Object.assign(new Error('전송이 멈췄어요.'), { network: true, detail: '멈춤' })); }
  }, 5000);
  xhr.addEventListener('loadend', () => clearInterval(id));
}

const RELAY_CHUNK = 4 * 1024 * 1024; // 예비 경로 조각 크기 (256KB 배수)

// 이미 로그인된 세션을 그대로 쓴다. 여기서 새 익명 세션을 만들면 학생/교사 신원이 끊긴다(HANDOFF §13).
async function authHeaders() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw Object.assign(new Error('로그인이 풀렸어요. 다시 로그인해 주세요.'), { authLost: true });
  return { Authorization: `Bearer ${data.session.access_token}`, apikey: SUPABASE_ANON_KEY };
}

async function readResult(res) {
  let data = null;
  try { data = await res.json(); } catch { /* 아래에서 처리 */ }
  if (!res.ok || !data?.ok) {
    if (res.status === 404) throw new Error('드라이브 연결 함수(archery-drive)가 아직 배포되지 않았어요.');
    throw Object.assign(new Error(data?.error || `드라이브 연결 오류 (${res.status})`), { status: res.status });
  }
  return data;
}

export async function callDrive(action, payload = {}, { timeoutMs = 60000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(FN_URL, {
      method: 'POST',
      headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
      signal: controller.signal,
    });
    return await readResult(res);
  } catch (e) {
    if (e?.name === 'AbortError') throw new Error('드라이브 연결 응답이 너무 오래 걸려요.');
    if (e instanceof TypeError) throw Object.assign(new Error('드라이브 연결 서버에 닿지 못했어요. 인터넷 연결을 확인해 주세요.'), { network: true });
    throw e;
  } finally { clearTimeout(timer); }
}

/** 학생 화면인데 서버가 이 폰을 그 학생으로 못 알아보는 경우(다른 폰에서 같은 이름으로
 *  로그인했거나, 이 폰에서 '관리자' 로그인 화면에 들어갔다 온 경우) → 다시 로그인해야 함 */
export const studentAuthLost = (e) => !!e && (e.authLost || e.status === 401 || (e.status === 403 && /학생으로 로그인/.test(e.message || '')));

// ── 선생님: 잘못 낸 영상 고치기 (종류 바꾸기 / 다른 학생으로 옮기기) → 고친 제출 기록 ──
export async function fixVideo(submissionId, { kind, studentId } = {}) {
  const r = await callDrive('fix_video', { submissionId, ...(kind ? { kind } : {}), ...(studentId ? { studentId } : {}) });
  return r.submission;
}

// ── 로그인 없이 제출(첫 화면) ──
// 함수는 아무나 두드리지 못하게 익명 로그인이라도 있어야 한다. 이미 학생/교사 로그인이 있으면 그대로 쓰고
// (새로 만들면 그 사람 신원이 끊김), 없을 때만 익명 로그인을 새로 받는다.
let signingIn = null; // 동시에 여러 번 불려도 익명 로그인은 한 번만(횟수 제한에 걸리지 않게)
export function ensureSignedIn() {
  signingIn ||= (async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) return;
    const { error } = await supabase.auth.signInAnonymously();
    if (error) throw new Error('접속 준비에 실패했어요. 잠시 뒤 다시 해 주세요. (' + error.message + ')');
  })().finally(() => { signingIn = null; });
  return signingIn;
}
export async function publicReady(classId) {
  await ensureSignedIn();
  return callDrive('public_ready', { classId });
}

// ── 선생님: 연결 상태 / 연결 / 끊기 ──
export const driveStatus = () => callDrive('status');
export async function startDriveConnect() {
  const back = new URL(window.location.href);
  back.search = ''; back.hash = '';
  const r = await callDrive('auth_url', { returnTo: back.toString() });
  window.location.href = r.url;
}
export const disconnectDrive = () => callDrive('disconnect');

// ── 학생: 선생님 드라이브가 연결돼 있어 바로 낼 수 있는지 ──
export const driveReady = () => callDrive('ready');

// ── 학생 업로드 ──

// 폰이 고른 영상 파일을 브라우저에 실제로 넘겨주는지 확인 (갤러리의 클라우드 전용·변환 중 영상은 읽기가 실패함).
// 읽기 실패는 인터넷 문제와 증상이 같아서(다시 시도해도 계속 실패) 따로 잡아냄.
export const FILE_READ_HELP = '폰이 이 영상 파일을 넘겨주지 못하고 있어요. ① 아래 "파일 앱에서 고르기"로 다시 골라 보세요. ② 그래도 안 되면 "바로 촬영해서 제출"로 찍어 주세요.';
async function readPart(blob, start, end) {
  try {
    return await blob.slice(start, end).arrayBuffer();
  } catch (e) {
    throw Object.assign(new Error(FILE_READ_HELP), { fileRead: true, detail: `읽기 실패 ${e?.name || ''} @${Math.round(start / 1048576)}MB` });
  }
}
/** 고른 파일의 앞·가운데·끝을 조금씩 읽어 봄. 실패하면 fileRead 오류 */
export async function probeFile(file) {
  const n = 256 * 1024, size = file.size;
  if (!size) throw Object.assign(new Error(FILE_READ_HELP), { fileRead: true, detail: '크기 0' });
  const spots = [0, Math.max(0, Math.floor(size / 2) - n), Math.max(0, size - n)];
  let got = 0;
  for (const s of spots) got += (await readPart(file, s, Math.min(size, s + n))).byteLength;
  if (!got) throw Object.assign(new Error(FILE_READ_HELP), { fileRead: true, detail: '빈 파일' });
}

// 드라이브 이어 올리기 주소로 영상 전체를 한 번에 PUT (진행률 표시)
async function putDirect(uploadUrl, blob, onProgress) {
  // 작은 영상은 메모리로 읽은 뒤 보냄 (파일 읽기 실패와 인터넷 실패를 구분하려고). 큰 파일은 그대로 흘려 보냄
  const body = blob.size <= SINGLE_PUT_MAX ? await readPart(blob, 0, blob.size) : blob;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', blob.type || 'video/webm');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        let file = null;
        try { file = JSON.parse(xhr.responseText); } catch { /* 무시 */ }
        if (file?.id) resolve(file); else reject(new Error('드라이브 응답을 읽지 못했어요.'));
      } else reject(new Error('드라이브 업로드 실패 (' + xhr.status + ')'));
    };
    xhr.onerror = () => reject(new Error('드라이브에 바로 올리지 못했어요.'));
    xhr.ontimeout = () => reject(new Error('드라이브 업로드 시간 초과'));
    xhr.timeout = 10 * 60 * 1000;
    watchStall(xhr, reject);
    xhr.send(body);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIRECT_CHUNK = 8 * 1024 * 1024; // 큰 영상은 8MB 조각으로 (256KB 배수). 끊겨도 그 조각부터 다시
const SINGLE_PUT_MAX = 24 * 1024 * 1024; // 이보다 작으면 한 번에

// 조각 하나 보내기 → { done, file } 또는 { done:false, next }
async function putChunk(uploadUrl, blob, start, end, total, onProgress) {
  const body = end > start ? await readPart(blob, start, end) : null; // 조각을 먼저 읽음: 읽기 실패면 fileRead 오류
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    if (end > start) xhr.setRequestHeader('Content-Range', `bytes ${start}-${end - 1}/${total}`);
    else xhr.setRequestHeader('Content-Range', `bytes */${total}`); // 지금까지 몇 바이트 받았는지 묻기
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status === 308) {
        const m = /bytes=0-(\d+)/.exec(xhr.getResponseHeader('Range') || '');
        resolve({ done: false, next: m ? Number(m[1]) + 1 : (end > start ? end : null) });
      } else if (xhr.status >= 200 && xhr.status < 300) {
        try { resolve({ done: true, file: JSON.parse(xhr.responseText) }); } catch { reject(new Error('드라이브 응답을 읽지 못했어요.')); }
      } else reject(Object.assign(new Error('드라이브 업로드 실패 (' + xhr.status + ')'), { status: xhr.status }));
    };
    xhr.onerror = () => reject(Object.assign(new Error('인터넷 연결이 끊겼어요.'), { network: true }));
    xhr.ontimeout = () => reject(Object.assign(new Error('드라이브 업로드 시간 초과'), { network: true }));
    xhr.timeout = 5 * 60 * 1000;
    watchStall(xhr, reject);
    xhr.send(body);
  });
}

// 큰 영상: 조각으로 나눠 보내고, 끊기면 드라이브에 물어서 받은 데까지 확인한 뒤 이어서 보냄
async function putDirectChunked(uploadUrl, blob, onProgress, onStatus) {
  const total = blob.size;
  let offset = 0, failures = 0;
  while (offset < total) {
    const end = Math.min(total, offset + DIRECT_CHUNK);
    try {
      const r = await putChunk(uploadUrl, blob, offset, end, total, (p) => onProgress?.((offset + p * (end - offset)) / total));
      if (r.done) return r.file;
      offset = r.next ?? end;
      failures = 0;
    } catch (e) {
      if (e.fileRead) throw e; // 파일을 못 읽는 것은 다시 해도 소용없음
      if (offset === 0 && !e.network) throw e; // 처음부터 막히면(브라우저가 막음 등) 다른 길로
      if (++failures > (offset === 0 ? 2 : 8)) throw Object.assign(e, { detail: `${e.detail || '끊김'} @${Math.round(offset / 1048576)}MB` });
      onStatus?.(`연결이 끊겨 이어서 올리는 중... (${failures}번째)`);
      await sleep(Math.min(15000, 2000 * failures));
      await waitUsable(); // 화면이 꺼졌거나 인터넷이 끊긴 동안은 기다렸다가
      try {
        const st = await putChunk(uploadUrl, blob, 0, 0, total);
        if (st.done) return st.file;
        if (st.next != null) offset = st.next;
      } catch { /* 다음 시도에서 다시 */ }
      onStatus?.('선생님 드라이브로 올리는 중...');
    }
  }
  const st = await putChunk(uploadUrl, blob, 0, 0, total);
  if (st.done) return st.file;
  throw new Error('드라이브 업로드가 끝나지 않았어요.');
}

// 예비 경로: 엣지 함수를 거쳐 조각으로 보냄 (조각마다 최대 6번 다시 시도)
async function putRelay(uploadUrl, blob, onProgress, onStatus) {
  const total = blob.size;
  for (let start = 0; start < total; start += RELAY_CHUNK) {
    const end = Math.min(total, start + RELAY_CHUNK);
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(`${FN_URL}?action=relay&session=${encodeURIComponent(uploadUrl)}`, {
          method: 'POST',
          headers: { ...(await authHeaders()), 'Content-Type': 'application/octet-stream', 'Content-Range': `bytes ${start}-${end - 1}/${total}` },
          body: await readPart(blob, start, end),
        });
        const r = await readResult(res);
        onProgress?.(end / total);
        if (r.done) return r.file;
        break;
      } catch (e) {
        if (e.fileRead || attempt >= 6) throw Object.assign(e, { detail: `${e.detail || '중계 끊김'} @${Math.round(start / 1048576)}MB` });
        onStatus?.(`연결이 끊겨 이어서 올리는 중... (${attempt}번째)`);
        await sleep(2000 * attempt);
        await waitUsable();
      }
    }
  }
  throw new Error('드라이브 업로드가 끝나지 않았어요.');
}

/** 학생 영상(kind: posture|record)을 선생님 드라이브에 올리고 제출 기록까지 남김 → { submissionId, fileId, fileName, link, size, route }
 *  forStudentId: 친구 폰을 빌려 낼 때 영상 주인(같은 반 학생) id. 비우면 로그인한 나.
 *  publicTarget: { classId, studentId } — 로그인 없이 첫 화면에서 명렬표로 낼 때. */
export async function uploadToDrive({ blob, kind, forStudentId = null, publicTarget = null, fileName, durationSec = null, onStatus, onProgress }) {
  const pub = publicTarget ? { classId: publicTarget.classId, studentId: publicTarget.studentId } : null;
  const startAction = pub ? 'public_start_upload' : 'start_upload';
  const meta = { kind, ...(pub || { forStudentId }), fileName, mimeType: blob.type || 'video/webm', size: blob.size };
  onStatus?.('드라이브에 올릴 준비 중...');
  let start = await callDrive(startAction, { ...meta, origin: window.location.origin });
  // 함수가 예전 버전이면 forStudentId 를 모르고 폰 주인 이름으로 올려 버림 → 시작 전에 멈춤
  if (forStudentId && !start.studentName) throw new Error('친구 영상 대신 내기가 아직 준비되지 않았어요(선생님이 서버 업데이트 중). 친구 폰으로 내 주세요.');
  let file, route = 'direct';
  try {
    onStatus?.('선생님 드라이브로 올리는 중...');
    if (blob.size <= SINGLE_PUT_MAX) file = await putDirect(start.uploadUrl, blob, onProgress);
    else {
      try { file = await putDirectChunked(start.uploadUrl, blob, onProgress, onStatus); }
      catch (e) {
        if (e.network || e.fileRead) throw e;
        // 조각 보내기가 처음부터 막히는 브라우저: 한 번에 보내기
        start = await callDrive(startAction, { ...meta, origin: window.location.origin });
        file = await putDirect(start.uploadUrl, blob, onProgress);
      }
    }
  } catch (e) {
    if (e.fileRead) throw e;
    console.warn('드라이브 직접 업로드 실패, 함수를 거쳐 다시 시도', e);
    route = 'relay';
    onStatus?.('다른 길로 올리는 중... (조금 더 걸려요)');
    onProgress?.(0);
    start = await callDrive(startAction, meta);
    file = await putRelay(start.uploadUrl, blob, onProgress, onStatus);
  }
  onStatus?.('올라간 파일 확인 중...');
  const done = await callDrive(pub ? 'public_finish_upload' : 'finish_upload', { fileId: file.id, durationSec, ...(pub || {}) });
  return { submissionId: done.submissionId, fileId: done.fileId, fileName: done.fileName || start.fileName, link: done.link, size: done.size, route };
}

// ── 선생님: 영상 가져오기 / 지우기 (선생님 드라이브 열쇠를 잠깐 받아 바로 내려받음) ──
let tokenCache = null;
async function teacherToken() {
  if (tokenCache && tokenCache.exp > Date.now()) return tokenCache;
  const r = await callDrive('token');
  tokenCache = { token: r.accessToken, apiBase: r.apiBase || 'https://www.googleapis.com', exp: Date.now() + 40 * 60 * 1000 };
  return tokenCache;
}

// 받으면서 바로 재생할 주소(서비스워커가 열쇠를 붙여 드라이브로 Range 요청). 서비스워커가 없으면 null → 전부 받기.
function askSW(msg) {
  const ctl = navigator.serviceWorker?.controller;
  if (!ctl) return Promise.resolve(null);
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 1000);
    ch.port1.onmessage = (e) => { clearTimeout(timer); resolve(e.data || null); };
    try { ctl.postMessage(msg, [ch.port2]); } catch { clearTimeout(timer); resolve(null); }
  });
}
async function swStreams() { return !!(await askSW({ type: 'DRIVE_STREAM_PING' }))?.ok; }
// 서비스워커가 이 영상을 얼마나 받았는지 { size, got, rate(바이트/초) }. 1초마다 물어보면 서비스워커도 안 잠듦.
export async function driveStreamStatus(fileId) {
  const r = await askSW({ type: 'DRIVE_STREAM_STATUS', id: fileId });
  return r?.known ? r : null;
}
export async function driveStreamUrl(fileId, size) {
  if (!(await swStreams())) return null;
  const { token, apiBase } = await teacherToken();
  const q = new URLSearchParams({ t: token, api: apiBase, ...(size ? { size: String(size) } : {}) });
  return `${import.meta.env.BASE_URL}__drive/${encodeURIComponent(fileId)}?${q}`;
}
// 다음 학생 영상을 미리 받아 두기(서비스워커가 지금 받는 영상이 없을 때만)
export async function drivePrefetch(fileId, size) {
  if (!fileId || !size || !navigator.serviceWorker?.controller) return;
  const { token, apiBase } = await teacherToken();
  await askSW({ type: 'DRIVE_STREAM_PREFETCH', id: fileId, size, token, api: apiBase });
}
export function forgetDriveToken() { tokenCache = null; }

export async function fetchDriveVideo(fileId, onProgress) {
  const { token, apiBase } = await teacherToken();
  const res = await fetch(`${apiBase}/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    if (res.status === 401) tokenCache = null;
    if (res.status === 404) throw new Error('드라이브에서 영상을 찾지 못했어요. (지워졌거나 휴지통에 있음)');
    throw new Error(`드라이브에서 영상을 가져오지 못했어요 (${res.status}).`);
  }
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total) return res.blob();
  const reader = res.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    onProgress?.(got / total);
  }
  return new Blob(parts, { type: res.headers.get('content-type') || 'video/webm' });
}

export async function trashDriveFile(fileId) {
  const { token, apiBase } = await teacherToken();
  const res = await fetch(`${apiBase}/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok && res.status !== 404) throw new Error(`드라이브 영상 삭제 실패 (${res.status})`);
}
