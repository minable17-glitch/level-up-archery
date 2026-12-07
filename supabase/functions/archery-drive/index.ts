// 양궁 수행평가 영상: 학생이 올린 영상을 그 학급 담당 선생님의 구글 드라이브에 저장하는 엣지 함수.
// 캐치볼 평가 앱의 catchball-drive 를 옮겨 온 것. 다른 점은 선생님이 여러 명이라는 것 —
// 부른 사람이 선생님이면 그 선생님 드라이브, 학생이면 "그 학생 학급의 담당 선생님" 드라이브를 쓴다.
//
// 필요한 비밀값 (Supabase → Edge Functions → Secrets): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
// 배포할 때 "Enforce JWT verification(JWT 확인)"은 끈다. 구글이 허락 후 돌아올 때는 로그인 정보가
// 없기 때문. 대신 함수 안에서 로그인한 사람이 누구인지 직접 확인한다.
// 권한 범위는 drive.file: 이 앱이 만든 파일·폴더만 다룬다(선생님 드라이브의 다른 파일은 못 봄).

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID') ?? '';
const CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '';
const OAUTH_BASE = Deno.env.get('GOOGLE_OAUTH_BASE') ?? 'https://oauth2.googleapis.com';
const AUTH_BASE = Deno.env.get('GOOGLE_AUTH_BASE') ?? 'https://accounts.google.com';
const API_BASE = Deno.env.get('GOOGLE_API_BASE') ?? 'https://www.googleapis.com';
const FN_URL = Deno.env.get('ARCHERY_FN_URL') ?? `${SUPABASE_URL}/functions/v1/archery-drive`;
const ROOT_FOLDER_NAME = '양궁 수행평가 영상';
const SCOPES = 'https://www.googleapis.com/auth/drive.file openid email';
// 영상 종류: 드라이브 폴더 이름 / 파일 이름에 붙는 말. 모르는 값은 record 로.
const KINDS: Record<string, { folder: string; tag: string }> = {
  posture: { folder: '자세평가 영상', tag: '자세' },
  record: { folder: '기록 영상', tag: '기록' },
};
const kindOf = (v: unknown) => (v === 'posture' ? 'posture' : 'record');
const FOLDER_MIME = 'application/vnd.google-apps.folder';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, content-range',
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const json = (obj: unknown, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

// ── DB (service role. 열쇠·제출 기록은 여기서만 읽고 씀) ──
async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  if (!r.ok) throw new HttpError(500, 'DB 오류: ' + (await r.text()).slice(0, 200));
  return r;
}
async function firstRow<T = Record<string, unknown>>(path: string): Promise<T | null> {
  const rows = await (await db(path)).json();
  return rows[0] ?? null;
}

type DriveRow = {
  teacher_id: string; refresh_token: string | null; email: string | null; root_folder_id: string | null;
  connected: boolean; oauth_nonce: string | null; oauth_return_to: string | null; oauth_expires_at: string | null;
};
const driveRow = (teacherId: string) => firstRow<DriveRow>(`teacher_drive?teacher_id=eq.${teacherId}&select=*`);
async function saveDrive(teacherId: string, patch: Partial<DriveRow>) {
  await db('teacher_drive?on_conflict=teacher_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ teacher_id: teacherId, ...patch, updated_at: new Date().toISOString() }),
  });
}

// ── 부른 사람 확인 ──
type Student = { id: string; classId: string; className: string; number: string; name: string; teacherId: string };
type Caller = { uid: string; teacherId: string | null; student: Student | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function caller(req: Request): Promise<Caller> {
  const auth = req.headers.get('authorization') ?? '';
  if (!/^Bearer .+/.test(auth)) throw new HttpError(401, '로그인 정보가 없어요. 앱을 새로고침해 주세요.');
  const u = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: ANON_KEY, Authorization: auth } });
  if (!u.ok) throw new HttpError(401, '로그인이 만료됐어요. 다시 로그인해 주세요.');
  const uid = String((await u.json())?.id ?? '');
  if (!UUID.test(uid)) throw new HttpError(401, '로그인 정보가 올바르지 않아요.');
  const teacher = await firstRow<{ id: string }>(`teachers?auth_user_id=eq.${uid}&select=id&limit=1`);
  const st = await firstRow<{ id: string; class_id: string; student_number: string; name: string }>(
    `students?auth_user_id=eq.${uid}&select=id,class_id,student_number,name&limit=1`,
  );
  let student: Student | null = null;
  if (st) {
    const cls = await firstRow<{ name: string; teacher_id: string | null }>(`classes?id=eq.${st.class_id}&select=name,teacher_id`);
    if (cls?.teacher_id) {
      student = { id: st.id, classId: st.class_id, className: cls.name, number: st.student_number, name: st.name, teacherId: cls.teacher_id };
    }
  }
  return { uid, teacherId: teacher?.id ?? null, student };
}

async function requireTeacher(req: Request): Promise<string> {
  const c = await caller(req);
  if (!c.teacherId) throw new HttpError(403, '선생님 로그인이 필요해요.');
  return c.teacherId;
}
async function requireStudent(req: Request): Promise<Student> {
  const c = await caller(req);
  if (!c.student) throw new HttpError(403, '학생으로 로그인해야 영상을 낼 수 있어요.');
  return c.student;
}

// 로그인 없이 내는 화면(첫 화면 "영상 제출")도 앱이 받아 둔 익명 로그인은 있어야 한다(아무나 함수만 두드리지 못하게).
async function requireSignedIn(req: Request): Promise<string> {
  return (await caller(req)).uid;
}

// 명렬표에서 고른 학생: 그 반 학생이고, 그 반 선생님이 있어야 한다.
async function rosterStudent(classId: unknown, studentId: unknown): Promise<Student> {
  const cid = String(classId ?? ''), sid = String(studentId ?? '');
  if (!UUID.test(cid) || !UUID.test(sid)) throw new HttpError(400, '반과 이름을 먼저 골라 주세요.');
  const st = await firstRow<{ id: string; class_id: string; student_number: string; name: string }>(
    `students?id=eq.${sid}&select=id,class_id,student_number,name&limit=1`,
  );
  if (!st || st.class_id !== cid) throw new HttpError(403, '그 반 명렬표에 없는 학생이에요.');
  const cls = await firstRow<{ name: string; teacher_id: string | null }>(`classes?id=eq.${cid}&select=name,teacher_id`);
  if (!cls?.teacher_id) throw new HttpError(409, '이 반은 담당 선생님이 없어요.');
  return { id: st.id, classId: cid, className: cls.name, number: st.student_number, name: st.name, teacherId: cls.teacher_id };
}

// 친구 폰을 빌려 내는 경우: 영상 주인(명렬표에서 고른 학생)은 폰 주인과 같은 학급이어야 한다.
async function classmate(me: Student, studentId: unknown): Promise<Student> {
  const id = String(studentId ?? '');
  if (!id || id === me.id) return me;
  if (!UUID.test(id)) throw new HttpError(400, '학생 정보가 올바르지 않아요.');
  const st = await firstRow<{ id: string; class_id: string; student_number: string; name: string }>(
    `students?id=eq.${id}&select=id,class_id,student_number,name&limit=1`,
  );
  if (!st || st.class_id !== me.classId) throw new HttpError(403, '우리 반 친구 영상만 대신 낼 수 있어요.');
  return { ...me, id: st.id, number: st.student_number, name: st.name };
}

// ── 구글 열쇠 (선생님마다 따로) ──
const tokenCache = new Map<string, { token: string; exp: number }>();

async function accessToken(teacherId: string): Promise<string> {
  const hit = tokenCache.get(teacherId);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  if (!CLIENT_ID || !CLIENT_SECRET) throw new HttpError(500, '엣지 함수 비밀값(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET)이 없어요.');
  const row = await driveRow(teacherId);
  if (!row?.connected || !row.refresh_token) throw new HttpError(409, '선생님이 아직 구글 드라이브를 연결하지 않았어요. 선생님께 알려 주세요.');
  const r = await fetch(`${OAUTH_BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, refresh_token: row.refresh_token, grant_type: 'refresh_token' }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) {
    if (data.error === 'invalid_grant') {
      await saveDrive(teacherId, { connected: false });
      throw new HttpError(409, '구글 드라이브 연결이 끊겼어요. 선생님이 채점 화면에서 다시 연결해야 해요.');
    }
    throw new HttpError(502, '구글 열쇠를 받지 못했어요: ' + (data.error_description || data.error || r.status));
  }
  const token = String(data.access_token);
  tokenCache.set(teacherId, { token, exp: Date.now() + (Number(data.expires_in) || 3600) * 1000 });
  return token;
}

async function gapi(teacherId: string, path: string, init: RequestInit = {}) {
  const token = await accessToken(teacherId);
  const r = await fetch(`${API_BASE}${path}`, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new HttpError(502, `구글 드라이브 오류 (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return r;
}

const clean = (s: unknown, max = 40) => String(s ?? '').replace(/[\\/:*?"<>|\n\r\t]/g, ' ').trim().slice(0, max);
const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const kstNow = () => new Date(Date.now() + 9 * 3600_000).toISOString();

async function findOrCreateFolder(teacherId: string, name: string, parent: string | null): Promise<string> {
  const query = `name = '${q(name)}' and mimeType = '${FOLDER_MIME}' and trashed = false` + (parent ? ` and '${q(parent)}' in parents` : ` and 'root' in parents`);
  const list = await (await gapi(teacherId, `/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id)&pageSize=1`)).json();
  if (list.files?.[0]?.id) return list.files[0].id;
  const made = await (await gapi(teacherId, '/drive/v3/files?fields=id', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, ...(parent ? { parents: [parent] } : {}) }),
  })).json();
  return made.id;
}

async function rootFolder(teacherId: string): Promise<string> {
  const saved = (await driveRow(teacherId))?.root_folder_id;
  if (saved) {
    const r = await fetch(`${API_BASE}/drive/v3/files/${encodeURIComponent(saved)}?fields=id,trashed`, { headers: { Authorization: `Bearer ${await accessToken(teacherId)}` } });
    if (r.ok && !(await r.json()).trashed) return saved;
  }
  const id = await findOrCreateFolder(teacherId, ROOT_FOLDER_NAME, null);
  await saveDrive(teacherId, { root_folder_id: id });
  return id;
}

// ── 학생 동작 ──

async function studentReady(st: Student) {
  const row = await driveRow(st.teacherId);
  return { ready: !!(row?.connected && row.refresh_token) && !!(CLIENT_ID && CLIENT_SECRET) };
}

async function publicReady(body: Record<string, unknown>) {
  const cid = String(body.classId ?? '');
  if (!UUID.test(cid)) throw new HttpError(400, '반을 먼저 골라 주세요.');
  const cls = await firstRow<{ teacher_id: string | null }>(`classes?id=eq.${cid}&select=teacher_id`);
  if (!cls?.teacher_id) return { ready: false };
  const row = await driveRow(cls.teacher_id);
  return { ready: !!(row?.connected && row.refresh_token) && !!(CLIENT_ID && CLIENT_SECRET) };
}

// 폴더: 양궁 수행평가 영상 › 학급 › 자세평가 영상|기록 영상 › 날짜, 파일 이름: 학번_이름_자세|기록_시각.webm
// 이름·학급은 클라이언트가 보낸 값이 아니라 DB에서 찾은 값을 쓴다.
async function startUpload(me: Student, body: Record<string, unknown>) {
  const st = await classmate(me, body.forStudentId);
  return await startUploadFor(st, body, me.id, st.id !== me.id ? ` (${me.number} ${me.name} 폰으로 냄)` : '');
}

// 로그인 없이: 명렬표에서 고른 학생. 끝낼 때 같은 기기(익명 로그인)인지 확인하려고 uploaded_by 에 남긴다.
async function publicStartUpload(uid: string, body: Record<string, unknown>) {
  const st = await rosterStudent(body.classId, body.studentId);
  return await startUploadFor(st, body, `public:${uid}`, ' (로그인 없이 명렬표로 냄)');
}

async function startUploadFor(st: Student, body: Record<string, unknown>, uploadedBy: string, note: string) {
  const teacherId = st.teacherId;
  const kind = kindOf(body.kind);
  const now = kstNow();
  const date = now.slice(0, 10);
  const root = await rootFolder(teacherId);
  const classFolder = await findOrCreateFolder(teacherId, clean(st.className, 30) || '학급', root);
  const folder = await findOrCreateFolder(teacherId, date, await findOrCreateFolder(teacherId, KINDS[kind].folder, classFolder));
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(String(body.fileName ?? ''))?.[1] || 'webm').toLowerCase();
  const name = `${clean(st.number, 20)}_${clean(st.name, 20)}_${KINDS[kind].tag}_${now.slice(11, 19).replace(/:/g, '')}.${ext}`;
  const mime = /^video\/[\w.+-]+$/.test(String(body.mimeType ?? '')) ? String(body.mimeType) : 'video/webm';
  const headers: Record<string, string> = {
    Authorization: `Bearer ${await accessToken(teacherId)}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': mime,
  };
  const size = Number(body.size);
  if (Number.isFinite(size) && size > 0) headers['X-Upload-Content-Length'] = String(Math.round(size));
  if (typeof body.origin === 'string' && /^https?:\/\/[\w.:-]+$/.test(body.origin)) headers['Origin'] = body.origin; // 학생 브라우저가 바로 올릴 수 있게
  const r = await fetch(`${API_BASE}/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,mimeType,webViewLink`, {
    method: 'POST', headers,
    body: JSON.stringify({
      name, parents: [folder], mimeType: mime,
      description: `${st.className} ${st.number} ${st.name} ${KINDS[kind].folder} ${date}${note}`,
      // finish_upload 에서 주인·종류·올린 폰 확인용(클라이언트가 나중에 바꿔 보낼 수 없게)
      appProperties: { student_id: st.id, kind, uploaded_by: uploadedBy },
    }),
  });
  if (!r.ok) throw new HttpError(502, '드라이브 업로드 준비 실패: ' + (await r.text()).slice(0, 200));
  const uploadUrl = r.headers.get('location');
  if (!uploadUrl) throw new HttpError(502, '드라이브가 업로드 주소를 주지 않았어요.');
  return { uploadUrl, fileName: name, studentName: st.name };
}

// 예비 경로: 브라우저가 드라이브에 바로 못 보낼 때 조각을 받아 대신 보냄
async function relayChunk(req: Request, url: URL) {
  const session = url.searchParams.get('session') ?? '';
  if (!session.startsWith(`${API_BASE}/upload/drive/v3/files?`)) throw new HttpError(400, '업로드 주소가 올바르지 않아요.');
  const range = req.headers.get('content-range') ?? '';
  if (!/^bytes \d+-\d+\/\d+$/.test(range)) throw new HttpError(400, 'Content-Range 가 필요해요.');
  const buf = new Uint8Array(await req.arrayBuffer());
  const r = await fetch(session, { method: 'PUT', headers: { 'Content-Range': range, 'Content-Length': String(buf.byteLength) }, body: buf });
  if (r.status === 308) return { done: false, range: r.headers.get('range') };
  if (r.ok) return { done: true, file: await r.json() };
  throw new HttpError(502, `드라이브로 보내기 실패 (${r.status}): ${(await r.text()).slice(0, 200)}`);
}

// 올라간 파일을 확인하고 제출 기록을 남긴다(같은 파일을 두 번 보내도 기록은 하나).
async function finishUpload(me: Student, body: Record<string, unknown>) {
  const id = String(body.fileId ?? '');
  if (!/^[\w-]{10,}$/.test(id)) throw new HttpError(400, '파일 ID 가 올바르지 않아요.');
  const f = await (await gapi(me.teacherId, `/drive/v3/files/${id}?fields=id,name,size,mimeType,webViewLink,trashed,appProperties`)).json();
  if (f.trashed) throw new HttpError(400, '파일이 휴지통에 있어요.');
  // 내 영상이거나, 이 폰으로 업로드를 시작한 친구 영상일 때만 기록(예전 파일엔 uploaded_by 가 없음 → 주인만)
  const owner = f.appProperties?.student_id;
  const uploadedBy = f.appProperties?.uploaded_by ?? owner;
  if (owner !== me.id && uploadedBy !== me.id) throw new HttpError(403, '내가 올린 파일이 아니에요.');
  const st = await classmate(me, owner);
  const by = uploadedBy === me.id ? me : await classmate(me, uploadedBy).catch(() => me); // 실제로 올린 폰 주인
  return await recordSubmission(st, f, body, by.id, `${by.number} ${by.name}`);
}

// 로그인 없이 낸 영상 확인: 그 학생 파일이고, 이 기기(익명 로그인)에서 시작한 업로드여야 한다.
async function publicFinishUpload(uid: string, body: Record<string, unknown>) {
  const st = await rosterStudent(body.classId, body.studentId);
  const id = String(body.fileId ?? '');
  if (!/^[\w-]{10,}$/.test(id)) throw new HttpError(400, '파일 ID 가 올바르지 않아요.');
  const f = await (await gapi(st.teacherId, `/drive/v3/files/${id}?fields=id,name,size,mimeType,webViewLink,trashed,appProperties`)).json();
  if (f.trashed) throw new HttpError(400, '파일이 휴지통에 있어요.');
  if (f.appProperties?.student_id !== st.id || f.appProperties?.uploaded_by !== `public:${uid}`) throw new HttpError(403, '이 폰에서 올린 파일이 아니에요.');
  return await recordSubmission(st, f, body, null, '로그인 없이(명렬표)');
}

async function recordSubmission(st: Student, f: Record<string, any>, body: Record<string, unknown>, byId: string | null, byName: string) {
  const dur = Number(body.durationSec);
  const rows = await (await db('video_submissions?on_conflict=drive_file_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({
      student_id: st.id, class_id: st.classId, class_name: st.className, student_number: st.number, student_name: st.name,
      kind: kindOf(f.appProperties?.kind),
      submitted_by: byId, submitted_by_name: byName,
      drive_file_id: f.id, drive_link: f.webViewLink || null, file_name: f.name, size_bytes: Number(f.size) || null,
      mime_type: f.mimeType || null, duration_sec: Number.isFinite(dur) && dur > 0 && dur < 36000 ? Math.round(dur) : null,
    }),
  })).json();
  return { submissionId: rows[0]?.id ?? null, studentName: st.name, kind: rows[0]?.kind ?? kindOf(f.appProperties?.kind), fileId: f.id, fileName: f.name, size: Number(f.size) || null, link: f.webViewLink || null };
}

// ── 선생님: 잘못 낸 영상 고치기(종류 바꾸기 / 다른 학생으로 옮기기) ──
// 제출 기록과 드라이브 파일(이름·폴더·appProperties)을 함께 고친다.
async function fixVideo(teacherId: string, body: Record<string, unknown>) {
  const sid = String(body.submissionId ?? '');
  if (!UUID.test(sid)) throw new HttpError(400, '영상 기록 ID 가 올바르지 않아요.');
  const row = await firstRow<{ id: string; student_id: string; class_id: string; class_name: string | null; drive_file_id: string; kind: string; created_at: string; file_name: string | null }>(
    `video_submissions?id=eq.${sid}&select=id,student_id,class_id,class_name,drive_file_id,kind,created_at,file_name&limit=1`,
  );
  if (!row) throw new HttpError(404, '영상 기록을 찾을 수 없어요.');
  const cls = await firstRow<{ name: string; teacher_id: string | null }>(`classes?id=eq.${row.class_id}&select=name,teacher_id`);
  if (!cls || cls.teacher_id !== teacherId) throw new HttpError(403, '이 반 영상이 아니에요.');
  const st = await rosterStudent(row.class_id, body.studentId ?? row.student_id);
  const kind = body.kind == null ? kindOf(row.kind) : kindOf(body.kind);

  // 드라이브: 양궁 수행평가 영상 › 반 › 종류 폴더 › (제출한 날) 로 옮기고, 이름의 학번_이름_종류 를 고친다
  const f = await (await gapi(teacherId, `/drive/v3/files/${row.drive_file_id}?fields=id,name,parents,appProperties`)).json();
  const date = new Date(new Date(row.created_at).getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  const root = await rootFolder(teacherId);
  const classFolder = await findOrCreateFolder(teacherId, clean(cls.name, 30) || '학급', root);
  const folder = await findOrCreateFolder(teacherId, date, await findOrCreateFolder(teacherId, KINDS[kind].folder, classFolder));
  const old = String(f.name ?? row.file_name ?? '');
  const time = /_(\d{6})\.[a-z0-9]+$/i.exec(old)?.[1] ?? '000000';
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(old)?.[1] || 'mp4').toLowerCase();
  const name = `${clean(st.number, 20)}_${clean(st.name, 20)}_${KINDS[kind].tag}_${time}.${ext}`;
  const parents = (f.parents ?? []).filter((p: string) => p !== folder);
  const qs = new URLSearchParams({ fields: 'id,name,webViewLink', addParents: folder, ...(parents.length ? { removeParents: parents.join(',') } : {}) });
  await gapi(teacherId, `/drive/v3/files/${row.drive_file_id}?${qs}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, appProperties: { ...(f.appProperties ?? {}), student_id: st.id, kind } }),
  });

  const rows = await (await db(`video_submissions?id=eq.${sid}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ student_id: st.id, student_number: st.number, student_name: st.name, kind, file_name: name }),
  })).json();
  return { submission: rows[0] ?? null };
}

// ── 선생님 동작 ──

async function authUrl(teacherId: string, body: Record<string, unknown>) {
  if (!CLIENT_ID || !CLIENT_SECRET) throw new HttpError(500, '엣지 함수 비밀값(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET)을 먼저 넣어 주세요.');
  const returnTo = String(body.returnTo ?? '');
  if (!/^(https:\/\/[\w.-]+\.github\.io\/|https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/)/.test(returnTo)) throw new HttpError(400, '돌아올 주소가 올바르지 않아요.');
  const nonce = crypto.randomUUID();
  await saveDrive(teacherId, { oauth_nonce: nonce, oauth_return_to: returnTo, oauth_expires_at: new Date(Date.now() + 15 * 60_000).toISOString() });
  const p = new URLSearchParams({
    client_id: CLIENT_ID, redirect_uri: FN_URL, response_type: 'code', scope: SCOPES,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: nonce,
  });
  return { url: `${AUTH_BASE}/o/oauth2/v2/auth?${p}` };
}

function back(returnTo: string, result: string) {
  const u = new URL(returnTo);
  u.searchParams.set('drive', result);
  return new Response(null, { status: 302, headers: { Location: u.toString() } });
}

const textResponse = (msg: string, status = 400) => new Response(msg, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

async function oauthCallback(url: URL) {
  const state = url.searchParams.get('state') ?? '';
  const row = UUID.test(state) ? await firstRow<DriveRow>(`teacher_drive?oauth_nonce=eq.${state}&select=*`) : null;
  if (!row?.oauth_return_to || new Date(row.oauth_expires_at ?? 0).getTime() < Date.now()) {
    return textResponse('연결 요청이 만료됐거나 올바르지 않아요. 앱에서 다시 "구글 드라이브 연결"을 눌러 주세요.');
  }
  const teacherId = row.teacher_id, returnTo = row.oauth_return_to;
  await saveDrive(teacherId, { oauth_nonce: null, oauth_return_to: null, oauth_expires_at: null });
  if (url.searchParams.get('error')) return back(returnTo, 'denied');
  const r = await fetch(`${OAUTH_BASE}/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: url.searchParams.get('code') ?? '', client_id: CLIENT_ID, client_secret: CLIENT_SECRET, redirect_uri: FN_URL, grant_type: 'authorization_code' }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.refresh_token) return back(returnTo, 'error');
  let email = '';
  try { email = JSON.parse(atob(String(data.id_token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || ''; } catch { /* 무시 */ }
  await saveDrive(teacherId, { refresh_token: data.refresh_token, email, root_folder_id: null, connected: true });
  tokenCache.set(teacherId, { token: data.access_token, exp: Date.now() + (Number(data.expires_in) || 3600) * 1000 });
  try { await rootFolder(teacherId); } catch { /* 폴더는 첫 업로드 때 다시 만듦 */ }
  return back(returnTo, 'ok');
}

async function disconnect(teacherId: string) {
  const refresh = (await driveRow(teacherId))?.refresh_token;
  if (refresh) { try { await fetch(`${OAUTH_BASE}/revoke?token=${encodeURIComponent(refresh)}`, { method: 'POST' }); } catch { /* 무시 */ } }
  await saveDrive(teacherId, { refresh_token: null, connected: false });
  tokenCache.delete(teacherId);
  return { ok: true };
}

async function status(teacherId: string) {
  const row = await driveRow(teacherId);
  const on = !!(row?.connected && row.refresh_token);
  return { connected: on, email: on ? row?.email ?? '' : '', configured: !!(CLIENT_ID && CLIENT_SECRET) };
}

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);
  try {
    if (req.method === 'GET' && (url.searchParams.has('code') || url.searchParams.has('error'))) return await oauthCallback(url);
    if (req.method === 'GET') return json({ ok: true, service: 'archery-drive', configured: !!(CLIENT_ID && CLIENT_SECRET) });
    if (url.searchParams.get('action') === 'relay') {
      await requireSignedIn(req); // 학생 로그인·로그인 없이 제출 둘 다(업로드 주소는 구글 업로드 주소만 허용)
      return json({ ok: true, ...(await relayChunk(req, url)) });
    }
    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case 'status': return json({ ok: true, ...(await status(await requireTeacher(req))) });
      case 'auth_url': return json({ ok: true, ...(await authUrl(await requireTeacher(req), body)) });
      case 'disconnect': return json(await disconnect(await requireTeacher(req)));
      case 'fix_video': return json({ ok: true, ...(await fixVideo(await requireTeacher(req), body)) });
      case 'token': return json({ ok: true, accessToken: await accessToken(await requireTeacher(req)), apiBase: API_BASE });
      case 'ready': return json({ ok: true, ...(await studentReady(await requireStudent(req))) });
      case 'start_upload': return json({ ok: true, ...(await startUpload(await requireStudent(req), body)) });
      case 'finish_upload': return json({ ok: true, ...(await finishUpload(await requireStudent(req), body)) });
      case 'public_ready': await requireSignedIn(req); return json({ ok: true, ...(await publicReady(body)) });
      case 'public_start_upload': return json({ ok: true, ...(await publicStartUpload(await requireSignedIn(req), body)) });
      case 'public_finish_upload': return json({ ok: true, ...(await publicFinishUpload(await requireSignedIn(req), body)) });
      default: throw new HttpError(400, '알 수 없는 요청: ' + body.action);
    }
  } catch (e) {
    const code = e instanceof HttpError ? e.status : 500;
    console.error(e);
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, code);
  }
}

Deno.serve(handle);
