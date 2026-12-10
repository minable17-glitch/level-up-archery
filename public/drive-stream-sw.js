// 선생님 채점 화면: 구글 드라이브 영상을 "받으면서 바로 재생"하고, 받은 부분은 기억해 둔다.
// <video> 는 요청에 Authorization 헤더를 못 붙이므로, 앱 주소의 /__drive/<파일id>?t=열쇠 를 여기서 가로챈다.
//
// 예전 방식(요청마다 드라이브로 그대로 넘기기)은 되감기·건너뛰기 때마다 드라이브에 새로 요청해서
// 매번 1초 넘게 멈췄다(끊김). 이제는:
//  - 파일 하나를 처음부터 끝까지 한 줄로 쭉 받고(재생과 상관없이 계속 받음),
//  - 받은 바이트는 메모리에 모아 두고, <video> 가 달라는 조각은 거기서 바로 꺼내 준다.
//  - 아직 안 받은 먼 곳으로 건너뛰면 그 지점부터 받는 다운로드를 하나 더 연다.
//  - 다른 영상을 열면 이전 영상 다운로드는 멈춘다(속도 나눠 먹지 않게). 받은 부분은 기억.
const MAX_KEEP = 500 * 1024 * 1024; // 기억해 둘 최대 크기(합계)
const MAX_FILE = 400 * 1024 * 1024; // 이보다 큰 파일은 예전처럼 그대로 넘기기
const NEAR = 3 * 1024 * 1024;       // 받고 있는 위치에서 이 정도 앞이면 새 다운로드 안 열고 기다림
const files = new Map();

self.addEventListener('message', (e) => {
  const d = e.data || {};
  const port = e.ports && e.ports[0];
  if (!port) return;
  if (d.type === 'DRIVE_STREAM_PING') port.postMessage({ ok: true, v: 2 });
  if (d.type === 'DRIVE_STREAM_PREFETCH') {
    // 지금 영상을 다 받았으면 다음 학생 영상을 미리 받아 둠(지금 받는 게 있으면 안 함)
    const busy = [...files.values()].some((f) => f.id !== d.id && f.jobs.length);
    if (!busy && d.id && d.size > 0 && d.size <= MAX_FILE) {
      const f = files.get(d.id) || newEntry(d.id, d.size, d.token, d.api);
      if (d.token) f.token = d.token;
      f.used = Date.now();
      evict([d.id, ...[...files.values()].sort((a, b) => b.used - a.used).slice(0, 2).map((x) => x.id)]);
      const gap = contiguousFrom(f, 0);
      if (files.has(d.id) && !f.jobs.length && gap < f.size) startJob(f, gap);
    }
    port.postMessage({ ok: !busy });
  }
  if (d.type === 'DRIVE_STREAM_STATUS') {
    const f = files.get(d.id);
    if (!f) { port.postMessage({ known: false }); return; }
    f.used = Date.now();
    port.postMessage({ known: true, size: f.size, got: covered(f), rate: f.jobs.length ? f.rate : 0, error: f.error || null });
  }
});

// ---- 받은 구간: [시작, 끝) 목록(정렬·병합) ----
function addRange(f, s, e) {
  const out = [];
  let ns = s, ne = e, placed = false;
  for (const [a, b] of f.have) {
    if (b < ns) out.push([a, b]);
    else if (a > ne) { if (!placed) { out.push([ns, ne]); placed = true; } out.push([a, b]); }
    else { ns = Math.min(ns, a); ne = Math.max(ne, b); }
  }
  if (!placed) out.push([ns, ne]);
  f.have = out;
}
function contiguousFrom(f, p) {
  for (const [a, b] of f.have) if (a <= p && p < b) return b;
  return p;
}
function nextHaveStart(f, p) {
  for (const [a] of f.have) if (a > p) return a;
  return f.size;
}
function covered(f) { return f.have.reduce((n, [a, b]) => n + (b - a), 0); }
function wake(f) { const w = f.waiters; f.waiters = []; w.forEach((fn) => fn()); }
function stopJobs(f) { f.jobs.forEach((j) => j.ctrl.abort()); f.jobs = []; }

function evict(keep) {
  let total = 0;
  for (const f of files.values()) total += f.size;
  const old = [...files.values()].filter((f) => !keep.includes(f.id)).sort((a, b) => a.used - b.used);
  while (total > MAX_KEEP && old.length) {
    const f = old.shift();
    stopJobs(f);
    files.delete(f.id);
    total -= f.size;
  }
}
function focus(id) {
  // 지금 보는 영상만 받기(속도 나눠 먹지 않게) + 오래된 것부터 잊기
  for (const f of files.values()) if (f.id !== id) stopJobs(f);
  evict([id]);
}

function startJob(f, from) {
  if (from >= f.size) return;
  const to = nextHaveStart(f, from); // 이미 받은 곳 앞까지만
  const job = { from, pos: from, to, ctrl: new AbortController() };
  f.jobs.push(job);
  const done = (err) => {
    f.jobs = f.jobs.filter((j) => j !== job);
    if (err && !job.ctrl.signal.aborted) f.error = String(err.message || err);
    wake(f);
  };
  (async () => {
    const r = await fetch(`${f.api}/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`, {
      headers: { Authorization: `Bearer ${f.token}`, Range: `bytes=${from}-${to - 1}` },
      signal: job.ctrl.signal,
    });
    if (!r.ok) throw new Error(`drive ${r.status}`);
    if (r.status === 200 && from > 0) throw new Error('no range');
    if (!f.type) f.type = r.headers.get('content-type') || '';
    const reader = r.body.getReader();
    let t0 = Date.now(), n0 = 0;
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      const room = Math.min(value.length, job.to - job.pos);
      if (room <= 0) break;
      f.buf.set(room === value.length ? value : value.subarray(0, room), job.pos);
      addRange(f, job.pos, job.pos + room);
      job.pos += room;
      n0 += room;
      const dt = Date.now() - t0;
      if (dt >= 1000) { f.rate = Math.round((n0 / dt) * 1000); t0 = Date.now(); n0 = 0; }
      f.error = null;
      wake(f);
      // 끝까지 왔거나, 바로 앞을 다른 다운로드가 이미 받아 뒀으면 그만
      if (job.pos >= job.to || contiguousFrom(f, job.pos) > job.pos) break;
    }
    job.ctrl.abort(); // 남은 응답은 버림
  })().then(() => done(), (e) => done(e));
}

function newEntry(id, size, token, api) {
  const f = { id, size, token, api, buf: new Uint8Array(size), have: [], jobs: [], waiters: [], used: 0, type: '', rate: 0, error: null };
  files.set(id, f);
  return f;
}
function entryFor(id, size, token, api) {
  const f = files.get(id) || newEntry(id, size, token, api);
  if (token) f.token = token;
  f.used = Date.now();
  if (!f.jobs.length) f.error = null;
  focus(id);
  return f;
}

// p 위치 바이트가 올 때까지 기다림(필요하면 그 지점부터 다운로드 시작)
async function waitFor(f, p) {
  for (let tries = 0; ; tries++) {
    if (contiguousFrom(f, p) > p) return;
    const serving = f.jobs.some((j) => j.from <= p && p <= j.pos + NEAR && p < j.to);
    if (!serving) {
      if (f.error && tries > 0) throw new Error(f.error);
      startJob(f, p);
    }
    await new Promise((res) => { f.waiters.push(res); setTimeout(res, 15000); });
  }
}

function bodyFrom(f, start, end) {
  let p = start;
  return new ReadableStream({
    async pull(ctrl) {
      if (p > end) { ctrl.close(); return; }
      try { await waitFor(f, p); } catch (e) { ctrl.error(e); return; }
      const stop = Math.min(end + 1, contiguousFrom(f, p), p + 512 * 1024);
      ctrl.enqueue(f.buf.slice(p, stop));
      p = stop;
    },
  }, { highWaterMark: 0 });
}

async function fileSize(api, id, token) {
  const r = await fetch(`${api}/drive/v3/files/${encodeURIComponent(id)}?fields=size`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return 0;
  return Number((await r.json()).size) || 0;
}

// 아주 큰 파일 등: 예전처럼 요청을 그대로 넘김
async function passThrough(request, api, id, token, size) {
  const range = request.headers.get('range');
  const headers = { Authorization: `Bearer ${token}` };
  if (range) headers.Range = range;
  const r = await fetch(`${api}/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { headers });
  if (!r.ok) return new Response('', { status: r.status });
  const out = new Headers({ 'Content-Type': r.headers.get('content-type') || 'video/mp4', 'Accept-Ranges': 'bytes' });
  const len = Number(r.headers.get('content-length')) || 0;
  if (len) out.set('Content-Length', String(len));
  if (r.status === 206) {
    const start = Number(/bytes=(\d+)-/.exec(range || '')?.[1] || 0);
    out.set('Content-Range', r.headers.get('content-range') || `bytes ${start}-${start + len - 1}/${size || '*'}`);
  }
  return new Response(r.body, { status: r.status, headers: out });
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const m = /\/__drive\/([\w-]+)$/.exec(url.pathname);
  if (!m) return;
  event.respondWith((async () => {
    const id = m[1];
    const token = url.searchParams.get('t') || '';
    const api = url.searchParams.get('api') || 'https://www.googleapis.com';
    try {
      const size = files.get(id)?.size || Number(url.searchParams.get('size')) || (await fileSize(api, id, token));
      if (!size || size > MAX_FILE) return await passThrough(event.request, api, id, token, size);
      const f = entryFor(id, size, token, api);
      const range = /bytes=(\d*)-(\d*)/.exec(event.request.headers.get('range') || '');
      let start = 0, end = size - 1;
      if (range) {
        if (range[1] === '' && range[2] !== '') start = Math.max(0, size - Number(range[2]));
        else { start = Number(range[1] || 0); if (range[2] !== '') end = Math.min(Number(range[2]), size - 1); }
      }
      if (start >= size) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
      await waitFor(f, start); // 첫 바이트가 와야 형식(type)도 알 수 있음
      const headers = new Headers({
        'Content-Type': f.type || 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Length': String(end - start + 1),
      });
      if (!range) return new Response(bodyFrom(f, start, end), { status: 200, headers });
      headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
      return new Response(bodyFrom(f, start, end), { status: 206, headers });
    } catch {
      return new Response('', { status: 502 });
    }
  })());
});
