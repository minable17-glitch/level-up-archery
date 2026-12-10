// 선생님 채점 화면: 구글 드라이브 영상을 "받으면서 바로 재생"(서비스워커가 중간에서 열쇠를 붙여 줌).
// <video> 는 요청에 Authorization 헤더를 못 붙이므로, 앱 주소의 /__drive/<파일id>?t=열쇠 를 여기서 가로채
// 구글 드라이브로 같은 Range 요청을 보내고 받은 조각을 그대로 돌려준다(뒤로 건너뛰면 그 부분만 받음).
// 구글 응답의 Content-Range 를 브라우저가 못 읽을 수 있어서, 요청한 시작 위치 + 받은 길이 + 파일 크기로 다시 만든다.
const sizeCache = new Map();

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'DRIVE_STREAM_PING' && e.ports && e.ports[0]) e.ports[0].postMessage({ ok: true });
});

async function fileSize(api, id, token) {
  if (sizeCache.has(id)) return sizeCache.get(id);
  const r = await fetch(`${api}/drive/v3/files/${encodeURIComponent(id)}?fields=size`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return 0;
  const n = Number((await r.json()).size) || 0;
  if (n) sizeCache.set(id, n);
  return n;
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
    const known = Number(url.searchParams.get('size')) || 0;
    if (known) sizeCache.set(id, known);
    const range = event.request.headers.get('range');
    const headers = { Authorization: `Bearer ${token}` };
    if (range) headers.Range = range;
    let r;
    try {
      r = await fetch(`${api}/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { headers });
    } catch {
      return new Response('', { status: 502 });
    }
    if (!r.ok) return new Response('', { status: r.status });
    const out = new Headers();
    out.set('Content-Type', r.headers.get('content-type') || 'video/mp4');
    out.set('Accept-Ranges', 'bytes');
    const len = Number(r.headers.get('content-length')) || 0;
    if (len) out.set('Content-Length', String(len));
    if (r.status === 206) {
      const total = (await fileSize(api, id, token)) || 0;
      const start = Number(/bytes=(\d+)-/.exec(range || '')?.[1] || 0);
      const cr = r.headers.get('content-range');
      out.set('Content-Range', cr || `bytes ${start}-${start + len - 1}/${total || '*'}`);
    }
    return new Response(r.body, { status: r.status, statusText: r.statusText, headers: out });
  })());
});
