import { useEffect, useState } from 'react';
import {
  teacherSignup, teacherLogin, teacherFindUsername, teacherResetPassword,
  createClass, getMyClasses, adminUpdateClassCode, logout as apiLogout,
  ensureFreshAnonSession,
} from '../lib/api';
import { getTeacherSession, setTeacherSession, clearTeacherSession } from '../lib/session';

const REMEMBERED_USERNAME_KEY = 'archery_remembered_teacher_username';
import AdminDayManager from './AdminDayManager';
import AdminRecords from './AdminRecords';
import AdminAssessment from './AdminAssessment';
import AdminGrading from './AdminGrading';
import StudentPreview from './StudentPreview';
import VideoEntryCard from './VideoEntryCard';
import RosterCleanup from './RosterCleanup';
import RecordsExport from './RecordsExport';
import { TargetIcon, ChevronIcon } from './icons';

const SUB_TABS = [
  { key: 'records', label: '학생·기록' },
  { key: 'days', label: '일차 관리' },
  { key: 'assess', label: '수행평가' },
  { key: 'grading', label: '채점' },
];

function AuthScreen({ onLoggedIn, onExit }) {
  const [view, setView] = useState('login'); // login | signup | find-username | reset-password
  const [username, setUsername] = useState(() => localStorage.getItem(REMEMBERED_USERNAME_KEY) || '');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rememberId, setRememberId] = useState(() => !!localStorage.getItem(REMEMBERED_USERNAME_KEY));

  // 이 로그인 화면에 들어올 때 딱 한 번 새 익명 세션을 받아둔다(이전에 로그인했던
  // 다른 사람과 세션이 섞이지 않게). 비밀번호를 여러 번 틀려도 이 화면을 벗어나지
  // 않는 한 다시 발급받지 않는다 — Supabase의 익명 로그인 횟수 제한에 걸리지
  // 않도록 하기 위함.
  useEffect(() => {
    ensureFreshAnonSession().catch(() => {
      /* 실패해도 로그인 제출 시 다시 시도하므로 여기선 조용히 넘어감 */
    });
  }, []);

  function resetFields() {
    setPassword('');
    setNewPassword('');
    setError('');
    setNotice('');
  }
  function switchView(v) {
    resetFields();
    setView(v);
  }

  async function handleLogin(e) {
    e.preventDefault();
    setPending(true);
    setError('');
    try {
      const teacher = await teacherLogin({ username: username.trim(), password });
      if (rememberId) {
        localStorage.setItem(REMEMBERED_USERNAME_KEY, username.trim());
      } else {
        localStorage.removeItem(REMEMBERED_USERNAME_KEY);
      }
      setTeacherSession(teacher);
      onLoggedIn(teacher);
    } catch (err) {
      setError(err.message || '로그인에 실패했어요.');
    } finally {
      setPending(false);
    }
  }

  async function handleSignup(e) {
    e.preventDefault();
    if (!username.trim() || password.length < 4 || !email.trim()) {
      setError('아이디, 4자 이상 비밀번호, 이메일을 모두 입력해주세요.');
      return;
    }
    setPending(true);
    setError('');
    try {
      const teacher = await teacherSignup({ username: username.trim(), password, email: email.trim() });
      setTeacherSession(teacher);
      onLoggedIn(teacher);
    } catch (err) {
      setError(err.message || '계정 만들기에 실패했어요.');
    } finally {
      setPending(false);
    }
  }

  async function handleFindUsername(e) {
    e.preventDefault();
    setPending(true);
    setError('');
    setNotice('');
    try {
      const found = await teacherFindUsername({ email: email.trim() });
      setNotice(found ? `아이디는 "${found}" 입니다.` : '해당 이메일로 등록된 계정을 찾을 수 없어요.');
    } catch (err) {
      setError(err.message || '조회에 실패했어요.');
    } finally {
      setPending(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    if (newPassword.length < 4) {
      setError('새 비밀번호는 4자 이상으로 입력해주세요.');
      return;
    }
    setPending(true);
    setError('');
    setNotice('');
    try {
      await teacherResetPassword({ username: username.trim(), email: email.trim(), newPassword });
      setNotice('비밀번호를 바꿨어요. 이제 로그인해주세요.');
      setTimeout(() => switchView('login'), 1200);
    } catch (err) {
      setError(err.message || '비밀번호 변경에 실패했어요.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="app-shell">
      <div className="app-header">
        <div className="brand-row"><TargetIcon size={20} /><h1>관리자</h1></div>
        <div className="sub">교사용 학급 관리</div>
      </div>
      <div className="app-main">
        {view === 'login' && (
          <div className="card">
            <h2>로그인</h2>
            <form onSubmit={handleLogin}>
              <div className="field">
                <label>아이디</label>
                <input
                  type="text"
                  name="username"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="field">
                <label>비밀번호</label>
                <input
                  type="password"
                  name="current-password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <label className="checkbox-row" style={{ border: 'none', padding: '2px 0 10px' }}>
                <input type="checkbox" checked={rememberId} onChange={(e) => setRememberId(e.target.checked)} />
                아이디 저장
              </label>
              <p className="muted" style={{ fontSize: 12, marginTop: -4, marginBottom: 10 }}>
                비밀번호는 이 앱에 저장하지 않아요. 로그인하면 브라우저가 "비밀번호를 저장할까요?"라고 물어볼 수 있어요 — 그때 저장하면 다음부터 자동으로 채워져요.
              </p>
              {error && <div className="msg msg-error">{error}</div>}
              <button className="btn btn-accent btn-block" type="submit" disabled={pending}>
                {pending ? '확인 중...' : '로그인'}
              </button>
            </form>
            <div className="row center" style={{ justifyContent: 'center', marginTop: 12, fontSize: 13 }}>
              <button className="btn btn-outline" type="button" onClick={() => switchView('signup')}>계정 만들기</button>
              <button className="btn btn-outline" type="button" onClick={() => switchView('find-username')}>아이디 찾기</button>
              <button className="btn btn-outline" type="button" onClick={() => switchView('reset-password')}>비밀번호 찾기</button>
            </div>
          </div>
        )}

        {view === 'signup' && (
          <div className="card">
            <h2>계정 만들기</h2>
            <form onSubmit={handleSignup}>
              <div className="field">
                <label>아이디</label>
                <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} />
              </div>
              <div className="field">
                <label>비밀번호 (4자 이상)</label>
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <div className="field">
                <label>이메일 (아이디·비밀번호 찾기에 필요해요)</label>
                <input type="text" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              </div>
              {error && <div className="msg msg-error">{error}</div>}
              <button className="btn btn-accent btn-block" type="submit" disabled={pending}>
                {pending ? '만드는 중...' : '계정 만들기'}
              </button>
            </form>
            <div className="center" style={{ marginTop: 12 }}>
              <button className="btn btn-outline" type="button" onClick={() => switchView('login')}>← 로그인으로</button>
            </div>
          </div>
        )}

        {view === 'find-username' && (
          <div className="card">
            <h2>아이디 찾기</h2>
            <form onSubmit={handleFindUsername}>
              <div className="field">
                <label>가입할 때 등록한 이메일</label>
                <input type="text" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              {error && <div className="msg msg-error">{error}</div>}
              {notice && <div className="msg msg-ok">{notice}</div>}
              <button className="btn btn-accent btn-block" type="submit" disabled={pending}>
                {pending ? '찾는 중...' : '아이디 찾기'}
              </button>
            </form>
            <div className="center" style={{ marginTop: 12 }}>
              <button className="btn btn-outline" type="button" onClick={() => switchView('login')}>← 로그인으로</button>
            </div>
          </div>
        )}

        {view === 'reset-password' && (
          <div className="card">
            <h2>비밀번호 찾기</h2>
            <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
              아이디와 가입할 때 등록한 이메일이 맞으면 바로 새 비밀번호로 바꿀 수 있어요.
            </p>
            <form onSubmit={handleResetPassword}>
              <div className="field">
                <label>아이디</label>
                <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} />
              </div>
              <div className="field">
                <label>가입할 때 등록한 이메일</label>
                <input type="text" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="field">
                <label>새 비밀번호 (4자 이상)</label>
                <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </div>
              {error && <div className="msg msg-error">{error}</div>}
              {notice && <div className="msg msg-ok">{notice}</div>}
              <button className="btn btn-accent btn-block" type="submit" disabled={pending}>
                {pending ? '바꾸는 중...' : '비밀번호 바꾸기'}
              </button>
            </form>
            <div className="center" style={{ marginTop: 12 }}>
              <button className="btn btn-outline" type="button" onClick={() => switchView('login')}>← 로그인으로</button>
            </div>
          </div>
        )}

        <div className="center" style={{ marginTop: 8 }}>
          <button className="btn btn-outline" type="button" onClick={onExit}>학생 화면으로 돌아가기</button>
        </div>
      </div>
    </div>
  );
}

const DRIVE_NOTICES = {
  ok: { ok: true, text: '✅ 구글 드라이브가 연결됐어요. 이제 학생들이 영상을 낼 수 있어요. (학급 → 채점 탭에서 연결된 계정을 볼 수 있어요)' },
  denied: { ok: false, text: '구글 드라이브 연결을 취소했어요. 필요하면 학급 → 채점 탭에서 다시 연결해 주세요.' },
  error: { ok: false, text: '구글 드라이브 연결에 실패했어요. 학급 → 채점 탭에서 다시 시도해 주세요.' },
};

// 구글 허락 화면에서 돌아올 때 붙어 오는 ?drive=ok|denied|error
function readDriveNotice() {
  const result = new URL(window.location.href).searchParams.get('drive');
  return result ? DRIVE_NOTICES[result] || DRIVE_NOTICES.error : null;
}

function ClassPicker({ onSelect, onLogout, notice, onOpenVideo }) {
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');
  const [pending, setPending] = useState(false);
  const [createdCode, setCreatedCode] = useState('');

  async function refresh() {
    try {
      setClasses(await getMyClasses());
    } catch (err) {
      setError(err.message || '학급 목록을 불러오지 못했어요.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    if (!newName.trim()) {
      setError('학급 이름을 입력해주세요.');
      return;
    }
    setPending(true);
    setError('');
    try {
      const cls = await createClass({ name: newName.trim() });
      setCreatedCode(cls.code);
      setNewName('');
      await refresh();
    } catch (err) {
      setError(err.message || '학급 생성에 실패했어요.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="app-shell">
      <div className="app-header">
        <div className="brand-row"><TargetIcon size={20} /><h1>내 학급</h1></div>
        <div className="sub">관리할 학급을 골라주세요</div>
      </div>
      <div className="app-main">
        {notice && <div className={`msg ${notice.ok ? 'msg-ok' : 'msg-error'}`}>{notice.text}</div>}
        {onOpenVideo && <VideoEntryCard onOpen={onOpenVideo} showLink />}
        <div className="card">
          <h2>내 학급 목록</h2>
          {loading && <p className="muted">불러오는 중...</p>}
          {!loading && classes.length === 0 && <p className="muted">아직 만든 학급이 없어요. 아래에서 새로 만들어보세요.</p>}
          {classes.map((c) => (
            <div key={c.id} className="content-card" onClick={() => onSelect(c)}>
              <div className="meta">
                <div className="title">{c.name}</div>
                <span className="tag">코드 {c.code}</span>
              </div>
              <ChevronIcon className="chevron" />
            </div>
          ))}
        </div>

        {classes.length > 0 && <RecordsExport classes={classes} />}
        {classes.length > 0 && <RosterCleanup classes={classes} />}

        <div className="card">
          <h2>새 학급 만들기</h2>
          <form onSubmit={handleCreate}>
            <div className="field">
              <label>학급 이름</label>
              <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="예: 2학년 3반" />
            </div>
            {error && <div className="msg msg-error">{error}</div>}
            <button className="btn btn-accent btn-block" type="submit" disabled={pending}>
              {pending ? '만드는 중...' : '학급 만들기'}
            </button>
          </form>
          {createdCode && (
            <div className="msg msg-ok">학급이 만들어졌어요! 학생들에게 학급 코드 <b>{createdCode}</b> 를 알려주세요.</div>
          )}
        </div>

        <div className="center">
          <button className="btn btn-outline" type="button" onClick={onLogout}>로그아웃</button>
        </div>
      </div>
    </div>
  );
}

function ClassCodeEditor({ classId, code, onUpdated }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(code);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => { setValue(code); setError(''); setEditing(true); }}
        style={{ background: 'none', border: '1px solid rgba(255,255,255,0.4)', color: '#fff', borderRadius: 8, padding: '2px 8px', fontSize: 12, cursor: 'pointer' }}
      >
        코드 {code} · 수정
      </button>
    );
  }

  async function handleSave() {
    setPending(true);
    setError('');
    try {
      await adminUpdateClassCode(classId, value.trim());
      onUpdated(value.trim().toUpperCase());
      setEditing(false);
    } catch (err) {
      setError(err.message || '변경에 실패했어요.');
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="row" style={{ alignItems: 'center', gap: 6 }}>
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value.toUpperCase())}
        style={{ width: 110, padding: '2px 6px', fontSize: 12, borderRadius: 6, border: 'none' }}
      />
      <button type="button" className="btn btn-accent" style={{ padding: '3px 8px', fontSize: 12 }} onClick={handleSave} disabled={pending}>
        저장
      </button>
      <button type="button" onClick={() => setEditing(false)} style={{ background: 'none', border: 'none', color: '#fff', fontSize: 12, cursor: 'pointer' }}>
        취소
      </button>
      {error && <span style={{ color: '#ffb4b4', fontSize: 11 }}>{error}</span>}
    </span>
  );
}

export default function AdminTab({ onExit, onOpenVideo }) {
  const [teacher, setTeacher] = useState(() => getTeacherSession());
  const [selectedClass, setSelectedClass] = useState(null);
  const [subTab, setSubTab] = useState('records');
  const [studentPreview, setStudentPreview] = useState(false);
  const [driveNotice] = useState(readDriveNotice);
  // 반 바꾸기(머리글): 학급 목록으로 돌아가지 않고 같은 탭 그대로 다른 반으로
  const [myClasses, setMyClasses] = useState([]);
  const selectedId = selectedClass?.id ?? null;
  useEffect(() => {
    if (!selectedId) return undefined;
    let cancelled = false;
    getMyClasses().then((rows) => { if (!cancelled) setMyClasses(rows); }).catch(() => {});
    return () => { cancelled = true; };
  }, [selectedId]);
  useEffect(() => {
    // 새로고침해도 안내가 다시 뜨지 않게 주소에서 지움
    const url = new URL(window.location.href);
    if (!url.searchParams.has('drive')) return;
    url.searchParams.delete('drive');
    window.history.replaceState(null, '', url.toString());
  }, []);

  async function handleLogout() {
    await apiLogout();
    clearTeacherSession();
    setTeacher(null);
    setSelectedClass(null);
  }

  if (!teacher) {
    return <AuthScreen onLoggedIn={setTeacher} onExit={onExit} />;
  }

  if (!selectedClass) {
    return <ClassPicker onSelect={setSelectedClass} onLogout={handleLogout} notice={driveNotice} onOpenVideo={onOpenVideo} />;
  }

  if (studentPreview) {
    return <StudentPreview classId={selectedClass.id} className={selectedClass.name} onClose={() => setStudentPreview(false)} />;
  }

  return (
    <div className="app-shell">
      <div className="app-header">
        <div className="brand-row">
          <TargetIcon size={20} />
          {myClasses.length > 1 ? (
            <select
              aria-label="반 바꾸기"
              value={selectedClass.id}
              onChange={(e) => { const c = myClasses.find((x) => x.id === e.target.value); if (c) { setSelectedClass(c); window.scrollTo(0, 0); } }}
              style={{ background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,0.45)', borderRadius: 10, fontSize: 18, fontWeight: 800, padding: '2px 6px' }}
            >
              {myClasses.map((c) => <option key={c.id} value={c.id} style={{ color: '#000' }}>{c.name}</option>)}
            </select>
          ) : <h1>{selectedClass.name}</h1>}
        </div>
        <div className="row" style={{ alignItems: 'center', gap: 8, marginTop: 4 }}>
          <ClassCodeEditor
            classId={selectedClass.id}
            code={selectedClass.code}
            onUpdated={(newCode) => setSelectedClass({ ...selectedClass, code: newCode })}
          />
          <span className="sub" style={{ marginTop: 0 }}>{teacher.username}</span>
          <button
            type="button"
            onClick={() => { setStudentPreview(true); window.scrollTo(0, 0); }}
            style={{ marginLeft: 'auto', background: 'none', border: '1px solid rgba(255,255,255,0.4)', color: '#fff', borderRadius: 8, padding: '2px 8px', fontSize: 12, cursor: 'pointer' }}
          >
            👁 학생 화면 미리보기
          </button>
        </div>
      </div>
      <div className="app-main">
        <div className="row" style={{ alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <button
            className="btn btn-outline"
            type="button"
            onClick={() => setSelectedClass(null)}
            aria-label="학급 목록으로"
            style={{ padding: '9px 12px', flexShrink: 0 }}
          >
            ←
          </button>
          <div className="pill-row" style={{ marginBottom: 0, flex: 1 }}>
            {SUB_TABS.map((t) => (
              <button key={t.key} className={`pill ${subTab === t.key ? 'active' : ''}`} onClick={() => setSubTab(t.key)} type="button">
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {subTab === 'records' && <AdminRecords key={selectedClass.id} classId={selectedClass.id} className={selectedClass.name} />}
        {subTab === 'days' && <AdminDayManager key={selectedClass.id} classId={selectedClass.id} />}
        {subTab === 'assess' && <AdminAssessment key={selectedClass.id} classId={selectedClass.id} />}
        {subTab === 'grading' && <AdminGrading key={selectedClass.id} classId={selectedClass.id} />}

        <div className="center" style={{ marginTop: 8 }}>
          <button className="btn btn-outline" type="button" onClick={handleLogout}>로그아웃</button>
        </div>
      </div>
    </div>
  );
}
