// 명렬표 붙여 넣기 해석.
// ① 학교 명렬표 시트(학년 | 반 | 번호 | 성명 | 성별 칸, 여러 반이 옆으로 나란히 있어도 됨)를 그대로 복사한 것
// ② "학번 이름" 한 줄씩
// 학번은 로그인 때 쓰는 모양(학년 1자리 + 반 2자리 + 번호 2자리, 예: 1학년 3반 5번 → 10305)으로 만든다.

const SHEET_ROW = /(\d)\s*학년[\s,]+(\d{1,2})\s*반?[\s,]+(\d{1,2})\s*번?[\s,]+([가-힣A-Za-z]{1,15})/g;

export function parseRoster(text) {
  const src = String(text || '');
  const rows = [];
  for (const m of src.matchAll(SHEET_ROW)) {
    const grade = Number(m[1]), ban = Number(m[2]), num = Number(m[3]);
    rows.push({ grade, ban, num, name: m[4], studentNumber: `${grade}${String(ban).padStart(2, '0')}${String(num).padStart(2, '0')}` });
  }
  if (rows.length) return { format: 'sheet', rows: dedupe(rows), bad: [] };

  const lines = src.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out = [], bad = [];
  for (const l of lines) {
    const m = /^([0-9]{1,10})[\s,\t]+([^\s,\t].*)$/.exec(l);
    if (m) out.push({ studentNumber: m[1], name: m[2].replace(/[\s,\t]+(남|여)$/, '').trim() });
    else bad.push(l);
  }
  return { format: 'lines', rows: dedupe(out), bad };
}

function dedupe(rows) {
  const seen = new Set();
  return rows.filter((r) => { const k = `${r.studentNumber}|${r.name}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

// 앱 반 이름에서 학년·반 찾기: "1학년3반", "1학년 3반", "1-3", "3반"
export function banOfClassName(name) {
  const s = String(name || '');
  let m = /(\d)\s*학년\s*(\d{1,2})\s*반/.exec(s);
  if (m) return { grade: Number(m[1]), ban: Number(m[2]) };
  m = /(\d)\s*-\s*(\d{1,2})/.exec(s);
  if (m) return { grade: Number(m[1]), ban: Number(m[2]) };
  m = /(\d{1,2})\s*반/.exec(s);
  if (m) return { grade: null, ban: Number(m[1]) };
  return null;
}

// 같은 학번에 이름이 둘 이상(시트 오타일 가능성)
export function numberClashes(rows) {
  const by = new Map();
  for (const r of rows) by.set(r.studentNumber, [...(by.get(r.studentNumber) || []), r.name]);
  return [...by.entries()].filter(([, names]) => names.length > 1).map(([num, names]) => ({ num, names }));
}
