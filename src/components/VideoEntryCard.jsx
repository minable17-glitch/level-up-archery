import { useState } from 'react';
import { VIDEO_KINDS } from '../lib/videoKinds';

// 로그인 없이 영상 제출로 바로 들어가는 버튼 두 개(자세평가 영상 / 기록 영상).
// 첫 화면과 선생님 학급 목록에 같이 쓴다. showLink: 반 단톡방에 올릴 링크 복사(선생님용).
const videoLink = (kind) => `${window.location.origin}${window.location.pathname}#video${kind ? `-${kind}` : ''}`;

export default function VideoEntryCard({ onOpen, showLink = false }) {
  const [copied, setCopied] = useState('');

  async function copy(kind) {
    const url = videoLink(kind);
    try { await navigator.clipboard.writeText(url); setCopied(kind || 'all'); }
    catch { window.prompt('이 링크를 복사해 주세요', url); }
  }

  return (
    <div className="card" style={{ border: '2px solid var(--primary)' }}>
      <h2 style={{ marginBottom: 2 }}>📹 수행평가 영상 제출</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>로그인 없이 · 반 고르고 명렬표에서 이름을 눌러 바로 내요</p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {VIDEO_KINDS.map((k) => (
          <button
            key={k.key}
            type="button"
            className="btn btn-primary"
            onClick={() => onOpen(k.key)}
            style={{ padding: '14px 6px', lineHeight: 1.3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}
          >
            <span style={{ fontSize: 24 }}>{k.icon}</span>
            <span style={{ fontSize: 15, fontWeight: 800 }}>{k.label} 제출</span>
          </button>
        ))}
      </div>
      {showLink && (
        <div style={{ marginTop: 10 }}>
          <div className="muted" style={{ fontSize: 12.5, marginBottom: 6 }}>학생들에게 보낼 링크(누르면 바로 그 제출 화면이 열려요)</div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {VIDEO_KINDS.map((k) => (
              <button key={k.key} type="button" className="btn btn-outline" style={{ padding: '6px 10px', fontSize: 12.5 }} onClick={() => copy(k.key)}>
                {copied === k.key ? '✅ 복사됨' : `🔗 ${k.label} 링크 복사`}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
