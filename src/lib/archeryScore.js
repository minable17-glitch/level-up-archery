// 양궁 수행평가 성적(20점 = 정확도10 + 자세5 + 성찰5) 환산 로직.
// 교사가 제공한 명세서(SPEC.md)의 환산표를 그대로 옮긴 순수 함수들 — DOM/서버와
// 무관하게 입력값만으로 점수를 계산해서, 화면에서 실시간 미리보기와 저장 시
// 서버(schema.sql의 admin_upsert_archery_grade)가 같은 결과를 내도록 양쪽에
// 똑같은 규칙을 둔다.

export function scoreAccuracy(hits, absent) {
  if (absent) return 4; // 자율적 미참여(기본점수)
  if (hits >= 6) return 10;
  if (hits === 5) return 9;
  if (hits === 4) return 8;
  if (hits === 3) return 7;
  if (hits === 2) return 6;
  return 5; // 0~1발, 참여했으므로 최저 5
}

export function scorePosture(stance, draw, anchor, absent) {
  if (absent) return 2; // 자율적 미참여(기본점수)
  const g = (stance ? 1 : 0) + (draw ? 1 : 0) + (anchor ? 1 : 0);
  if (g === 3) return 5;
  if (g === 2) return 4;
  return 3; // 0~1개, 참여했으므로 최저 3
}

export function scoreReflection(sincerity, technique, lifelink, absent) {
  if (absent) return 2; // 자율적 미참여(기본점수)
  const s = (sincerity || 0) + (technique || 0) + (lifelink || 0);
  if (s >= 5) return 5;
  if (s >= 3) return 4;
  if (s >= 1) return 3;
  return 2;
}

export function scoreTotal(grade) {
  return (
    scoreAccuracy(grade.hits, grade.accAbsent) +
    scorePosture(grade.stance, grade.draw, grade.anchor, grade.posAbsent) +
    scoreReflection(grade.sincerity, grade.technique, grade.lifelink, grade.refAbsent)
  );
}

// 반 전체 성적 목록을 학교 제출용 CSV로 만든다. rows는
// { studentNumber, studentName, hits, shots(boolean[8]), accAbsent, stance, draw, anchor, posAbsent,
//   sincerity, technique, lifelink, refAbsent, accuracy, posture, reflection, total } 형태.
export function buildGradesCsv(rows) {
  const header = [
    '학번', '이름', '명중발수', '발별(1~8번)', '정확도_미참여', '스탠스', '드로우', '앵커', '자세_미참여',
    '성실한기록', '심리조절기법', '삶과연계', '성찰_미참여', '정확도점수', '자세점수', '성찰점수', '총점', '메모',
  ];
  const cell = (v) => { const t = String(v ?? ''); return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push([
      r.studentNumber, r.studentName, r.hits,
      (r.shots || []).map((hit) => (hit ? 'O' : 'X')).join(''), r.accAbsent ? '1' : '0',
      r.stance ? '1' : '0', r.draw ? '1' : '0', r.anchor ? '1' : '0', r.posAbsent ? '1' : '0',
      r.sincerity, r.technique, r.lifelink, r.refAbsent ? '1' : '0',
      r.accuracy, r.posture, r.reflection, r.total, cell(r.memo),
    ].join(','));
  }
  return lines.join('\n');
}
