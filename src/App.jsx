import { useEffect, useState } from 'react';
import RoleGate from './components/RoleGate';
import StudentLoginGate from './components/StudentLoginGate';
import DayList from './components/DayList';
import DayView from './components/DayView';
import MyRecordsTab from './components/MyRecordsTab';
import AdminTab from './components/AdminTab';
import { getSession, clearSession, getTeacherSession } from './lib/session';
import { logout as apiLogout } from './lib/api';
import { startAutoFlush } from './lib/offlineQueue';
import VideoSubmit from './components/VideoSubmit';
import PublicVideoSubmit from './components/PublicVideoSubmit';
import { driveReady, studentAuthLost } from './lib/drive';
import { TargetIcon, ChartIcon, CameraIcon } from './components/icons';

// 오프라인 중에 쓴 기록/성찰 답변을 인터넷이 연결되면 자동으로 재전송.
startAutoFlush();

const TABS = [
  { key: 'days', label: '일차', Icon: TargetIcon },
  { key: 'records', label: '내 기록', Icon: ChartIcon },
  { key: 'video', label: '영상 제출', Icon: CameraIcon },
];

export default function App() {
  const [student, setStudent] = useState(() => getSession());
  // 'student' | 'admin' | null(=역할 선택 화면). 이미 로그인된 학생/교사가 있으면 바로 그 화면으로
  // (앱을 완전히 껐다 켜거나 새로고침해도 로그아웃을 누르기 전까진 다시 로그인하지 않아도 됨).
  const [mode, setMode] = useState(() => {
    // 주소 끝이 #video(-posture|-record) 면 로그인 없이 영상 제출 화면부터(학생에게 보낸 링크·QR)
    if (/^#video(-posture|-record)?$/.test(window.location.hash)) return 'video';
    if (getSession()) return 'student';
    if (getTeacherSession()) return 'admin';
    return null;
  });
  const [videoKind, setVideoKind] = useState(() => (/^#video-(posture|record)$/.exec(window.location.hash)?.[1] ?? null));
  const openVideo = (kind) => { setVideoKind(kind ?? null); setMode('video'); window.scrollTo(0, 0); };
  const [activeTab, setActiveTab] = useState('days');
  const [selectedDay, setSelectedDay] = useState(null);

  // 서버가 이 폰을 그 학생으로 알아보는지 한 번 확인(다른 폰에서 같은 이름으로 로그인했거나
  // '관리자' 로그인 화면에 들어갔다 오면 이 폰의 익명 로그인이 바뀌어 저장·영상 제출이 막힘)
  const [authLost, setAuthLost] = useState(false);
  const studentId = mode === 'student' ? student?.id : null;
  useEffect(() => {
    if (!studentId) return undefined;
    let cancelled = false;
    driveReady().then(() => { if (!cancelled) setAuthLost(false); })
      .catch((e) => { if (!cancelled && studentAuthLost(e)) setAuthLost(true); });
    return () => { cancelled = true; };
  }, [studentId]);

  // 학생 로그인 화면으로 바로(기록은 서버에 그대로 있음)
  async function handleRelogin() {
    await apiLogout().catch(() => {});
    clearSession();
    setStudent(null);
    setAuthLost(false);
    setActiveTab('days');
    setSelectedDay(null);
    setMode('student');
  }

  // 학생 폰에서 '관리자'로 가면 익명 로그인이 새로 바뀌므로 학생 로그인도 같이 정리
  async function goAdminFromStudent() {
    if (!window.confirm('관리자(선생님) 화면으로 가면 이 폰의 학생 로그인이 풀려요. 학생은 다시 로그인해야 해요. 계속할까요?')) return;
    await apiLogout().catch(() => {});
    clearSession();
    setStudent(null);
    setAuthLost(false);
    setActiveTab('days');
    setSelectedDay(null);
    setMode('admin');
  }

  async function handleLogout() {
    await apiLogout();
    clearSession();
    setStudent(null);
    setActiveTab('days');
    setSelectedDay(null);
    setMode(null);
  }

  if (mode === 'video') {
    return (
      <PublicVideoSubmit
        initialKind={videoKind}
        onExit={() => {
          if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
          setMode(getSession() ? 'student' : getTeacherSession() ? 'admin' : null);
        }}
      />
    );
  }

  if (mode === null) {
    return <RoleGate onPickStudent={() => setMode('student')} onPickAdmin={() => setMode('admin')} onPickVideo={openVideo} />;
  }

  if (mode === 'admin') {
    return <AdminTab onExit={() => setMode(null)} onOpenVideo={openVideo} />;
  }

  if (!student) {
    return <StudentLoginGate onLoggedIn={setStudent} onWantAdmin={() => setMode('admin')} />;
  }

  return (
    <div className="app-shell">
      <div className="app-header">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div className="row" style={{ alignItems: 'center', gap: 8 }}>
            <TargetIcon size={20} />
            <div>
              <h1 style={{ margin: 0 }}>LEVEL-UP ARCHERY</h1>
              <div className="sub">{student.name} ({student.studentNumber})</div>
            </div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              onClick={goAdminFromStudent}
              style={{ background: 'none', border: '1px solid rgba(255,255,255,0.4)', color: '#fff', borderRadius: 8, padding: '5px 9px', fontSize: 11, cursor: 'pointer' }}
            >
              관리자
            </button>
            <button
              type="button"
              onClick={handleLogout}
              style={{ background: 'none', border: '1px solid rgba(255,255,255,0.5)', color: '#fff', borderRadius: 8, padding: '5px 9px', fontSize: 12, cursor: 'pointer' }}
            >
              로그아웃
            </button>
          </div>
        </div>
      </div>
      <div className="app-main">
        {authLost && (
          <div className="msg msg-error" style={{ marginBottom: 12 }}>
            ⚠️ 이 폰의 로그인이 풀렸어요. 다른 폰에서 내 이름으로 로그인했거나 '관리자'를 눌렀다 오면 이렇게 돼요.
            다시 로그인해 주세요. <b>기록은 그대로 있어요.</b>
            <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 8 }} onClick={handleRelogin}>다시 로그인하기</button>
          </div>
        )}
        {activeTab === 'days' && !selectedDay && (
          <DayList classId={student.classId} onSelectDay={setSelectedDay} />
        )}
        {activeTab === 'days' && selectedDay && (
          <DayView day={selectedDay} onBack={() => setSelectedDay(null)} />
        )}
        {activeTab === 'records' && <MyRecordsTab classId={student.classId} />}
        {activeTab === 'video' && <VideoSubmit onRelogin={handleRelogin} />}
      </div>
      <div className="bottom-nav">
        {TABS.map((t) => (
          <button key={t.key} className={activeTab === t.key ? 'active' : ''} onClick={() => setActiveTab(t.key)} type="button">
            <t.Icon size={20} />
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}
