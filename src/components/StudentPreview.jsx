import { useState } from 'react';
import DayList from './DayList';
import DayPreview from './DayPreview';
import MyRecordsTab from './MyRecordsTab';
import VideoSubmit from './VideoSubmit';
import { TargetIcon, ChartIcon, CameraIcon } from './icons';

// App.jsx 의 학생 하단 탭과 같게 유지할 것
const TABS = [
  { key: 'days', label: '일차', Icon: TargetIcon },
  { key: 'records', label: '내 기록', Icon: ChartIcon },
  { key: 'video', label: '영상 제출', Icon: CameraIcon },
];

// 교사: 이 학급 학생이 보는 앱 화면 전체(하단 탭 포함)를 그대로 둘러보기.
// 보기는 학생과 같지만, 저장·올리기는 학생 로그인에서만 실제로 된다.
export default function StudentPreview({ classId, className, onClose }) {
  const [activeTab, setActiveTab] = useState('days');
  const [selectedDay, setSelectedDay] = useState(null);

  return (
    <div className="app-shell">
      <div className="app-header">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div className="row" style={{ alignItems: 'center', gap: 8 }}>
            <TargetIcon size={20} />
            <div>
              <h1 style={{ margin: 0 }}>LEVEL-UP ARCHERY</h1>
              <div className="sub">👁 학생 화면 미리보기 · {className}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: '1px solid rgba(255,255,255,0.5)', color: '#fff', borderRadius: 8, padding: '5px 9px', fontSize: 12, cursor: 'pointer' }}
          >
            미리보기 닫기
          </button>
        </div>
      </div>
      <div className="app-main">
        <div className="msg" style={{ background: '#fdf1e0', color: '#8a5b00' }}>
          학생에게 보이는 화면 그대로예요. 기록·성찰 저장과 영상 올리기는 학생으로 로그인했을 때만 실제로 돼요.
        </div>
        {activeTab === 'days' && !selectedDay && <DayList classId={classId} onSelectDay={setSelectedDay} />}
        {activeTab === 'days' && selectedDay && <DayPreview day={selectedDay} onBack={() => setSelectedDay(null)} />}
        {activeTab === 'records' && <MyRecordsTab classId={classId} />}
        {activeTab === 'video' && <VideoSubmit preview previewClassId={classId} />}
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
