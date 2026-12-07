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

// ── 명렬표로 반 명단 정리 계획 ──
// official: parseRoster(...).rows (학년·반·번호·이름), classes: 선생님 반 [{id,name}],
// students: admin_list_my_students() 행 [{student_id,class_id,student_number,name,video_count,log_count,has_login}]
// → { items: [{ type, student, target, ... }], missing: [{ classId, className, rows }], unmatchedBans }
//   type: ok | fix-number(같은 반, 학번만 다름) | move(다른 반) | no-class(그 반이 앱에 없음) | not-in-roster | check(같은 이름 여럿)
export function planCleanup(official, classes, students) {
  const keyOf = (g, b) => `${g}-${b}`;
  const classByKey = new Map();
  const keyByClass = new Map();
  for (const c of classes) {
    const b = banOfClassName(c.name);
    if (!b) continue;
    const grades = b.grade != null ? [b.grade] : [...new Set(official.map((o) => o.grade))];
    for (const g of grades) { if (!classByKey.has(keyOf(g, b.ban))) classByKey.set(keyOf(g, b.ban), c); }
    keyByClass.set(c.id, b.grade != null ? keyOf(b.grade, b.ban) : (grades.length === 1 ? keyOf(grades[0], b.ban) : null));
  }
  const items = [];
  for (const s of students) {
    const ck = keyByClass.get(s.class_id);
    const inClass = official.filter((o) => keyOf(o.grade, o.ban) === ck && o.name === s.name);
    if (inClass.some((o) => o.studentNumber === s.student_number)) { items.push({ type: 'ok', student: s }); continue; }
    // 학번·이름이 딱 맞는 학생이 다른 반 명렬표에 있으면 → 반 코드만 잘못 넣은 것: 그 반으로
    const exactElse = official.find((o) => o.name === s.name && o.studentNumber === s.student_number && keyOf(o.grade, o.ban) !== ck);
    if (exactElse) {
      const c = classByKey.get(keyOf(exactElse.grade, exactElse.ban));
      items.push(c
        ? { type: 'move', student: s, target: { classId: c.id, className: c.name, number: exactElse.studentNumber } }
        : { type: 'no-class', student: s, official: exactElse });
      continue;
    }
    if (inClass.length === 1) { items.push({ type: 'fix-number', student: s, target: { classId: s.class_id, className: s.class_name, number: inClass[0].studentNumber } }); continue; }
    if (inClass.length > 1) { items.push({ type: 'check', student: s, options: inClass }); continue; }
    let others = official.filter((o) => o.name === s.name && keyOf(o.grade, o.ban) !== ck);
    if (others.length > 1) { const same = others.filter((o) => o.studentNumber === s.student_number); if (same.length === 1) others = same; }
    if (others.length === 1) {
      const o = others[0];
      const c = classByKey.get(keyOf(o.grade, o.ban));
      items.push(c
        ? { type: 'move', student: s, target: { classId: c.id, className: c.name, number: o.studentNumber } }
        : { type: 'no-class', student: s, official: o });
      continue;
    }
    if (others.length > 1) { items.push({ type: 'check', student: s, options: others }); continue; }
    items.push({ type: 'not-in-roster', student: s });
  }
  // 정리 뒤에도 앱에 없는 명렬표 학생 → 넣기
  const willHave = new Set();
  for (const it of items) {
    if (it.type === 'ok' || it.type === 'check' || it.type === 'not-in-roster' || it.type === 'no-class') willHave.add(`${it.student.class_id}|${it.student.student_number}|${it.student.name}`);
    if (it.target) willHave.add(`${it.target.classId}|${it.target.number}|${it.student.name}`);
  }
  const missing = [];
  for (const [k, c] of classByKey) {
    const rows = official.filter((o) => keyOf(o.grade, o.ban) === k && !willHave.has(`${c.id}|${o.studentNumber}|${o.name}`));
    if (rows.length) missing.push({ classId: c.id, className: c.name, rows });
  }
  const bans = [...new Set(official.map((o) => keyOf(o.grade, o.ban)))];
  const unmatchedBans = bans.filter((k) => !classByKey.has(k)).map((k) => k.replace('-', '학년 ') + '반');
  return { items, missing, unmatchedBans };
}
