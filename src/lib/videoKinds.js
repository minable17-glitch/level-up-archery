// 수행평가 영상 종류. key 는 DB(video_submissions.kind)·엣지 함수와 같아야 한다.
export const VIDEO_KINDS = [
  // color: 종류마다 색을 달리해서(초록=자세, 주황=기록) 고른 종류를 헷갈리지 않게
  { key: 'posture', label: '자세평가 영상', icon: '🧍', color: '#1f7a4d', guide: '옆에서 활 쏘는 내 모습이 머리부터 발끝까지 다 보이게 찍어 주세요.' },
  { key: 'record', label: '기록 영상', icon: '🎯', color: '#c2410c', guide: '활을 쏘는 동안 과녁(화살이 맞은 자리)이 잘 보이게 찍어 주세요.' },
];

// 종류를 나누기 전에 낸 영상(kind 없음)은 기록 영상으로 본다(DB 기본값과 같음).
export const kindOf = (v) => (v?.kind === 'posture' ? 'posture' : 'record');
export const kindInfo = (key) => VIDEO_KINDS.find((k) => k.key === key) || VIDEO_KINDS[1];
