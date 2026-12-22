// 「기록 Excel로 받기」: 반별 정확도 기록(쏘기 기록)·성장일지(성찰)를 모아 엑셀 시트로 만든다.
// buildRecordSheets 는 순수 함수(테스트용), downloadRecordsXlsx 가 데이터를 불러와 파일로 내려준다.
import { supabase } from './supabaseClient';
import { adminListStudents, adminListReflectionQuestionsByClass, listDays } from './api';

const PAGE = 1000; // 서버가 한 번에 주는 최대 줄 수 → 나눠서 전부 받기

async function rpcAll(fn, args) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.rpc(fn, args).range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < PAGE) return out;
  }
}

export async function loadClassRecords(cls) {
  const [students, days, questions, logs, refl, answers] = await Promise.all([
    adminListStudents(cls.id),
    listDays(cls.id).catch(() => []),
    adminListReflectionQuestionsByClass(cls.id).catch(() => []),
    rpcAll('admin_list_shooting_logs', { p_class_id: cls.id, p_limit: 100000 }),
    rpcAll('admin_list_reflections', { p_class_id: cls.id, p_limit: 100000 }),
    rpcAll('admin_list_reflection_answers', { p_class_id: cls.id, p_limit: 100000 }),
  ]);
  return { cls, students, days, questions, logs, refl, answers };
}

const H = (value) => ({ value, fontWeight: 'bold', backgroundColor: '#E8EEF7' });
const fmtTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const num = (v) => (v == null || v === '' ? null : Number(v));
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const cell = (v) => (v == null ? null : v);
const wrapCell = (v) => (v ? { value: String(v), wrap: true } : null);

// classes: loadClassRecords 결과 배열 → [{ sheet, data, columns, stickyRowsCount }]
export function buildRecordSheets(classes) {
  const accRows = [[H('반'), H('학번'), H('이름'), H('일차'), H('명중'), H('불발'), H('쏜 화살'), H('명중률(%)'), H('활 번호'), H('조준 조언'), H('조준기(전)'), H('조준기(후)'), H('기록 시각')]];
  const sumRows = [[H('반'), H('학번'), H('이름'), H('기록 횟수'), H('총 명중'), H('총 쏜 화살'), H('명중률(%)'), H('최고 명중'), H('첫 기록 명중'), H('마지막 기록 명중'), H('일차별 명중')]];
  const diaryRows = [[H('반'), H('학번'), H('이름'), H('일차'), H('사용한 방법'), H('한 줄 기록'), H('질문별 답'), H('작성 시각')]];
  const ansRows = [[H('반'), H('학번'), H('이름'), H('일차'), H('질문'), H('답'), H('작성 시각')]];
  const byStudentRows = [[H('반'), H('학번'), H('이름'), H('성장일지 쓴 횟수'), H('성장일지 모음(일차 순)')]];

  for (const { cls, students, days, questions, logs, refl, answers } of classes) {
    const dayOrder = new Map(days.map((d, i) => [d.id, d.order_index ?? i]));
    const dayTitle = new Map(days.map((d) => [d.id, d.title]));
    const qText = new Map(questions.map((q) => [q.id, q.question_text]));
    const qOrder = new Map(questions.map((q, i) => [q.id, q.order_index ?? i]));
    const byDay = (a, b) => (dayOrder.get(a.day_id) ?? 1e9) - (dayOrder.get(b.day_id) ?? 1e9) || String(a.created_at).localeCompare(String(b.created_at));
    const sorted = [...students].sort((a, b) => String(a.student_number).localeCompare(String(b.student_number), 'ko', { numeric: true }));
    const title = (r) => dayTitle.get(r.day_id) || r.day_title || '';

    for (const s of sorted) {
      const sid = s.student_id || s.id;
      const base = [cls.name, s.student_number, s.name];

      // ── 정확도(쏘기 기록)
      const mine = logs.filter((l) => l.student_id === sid).sort(byDay);
      for (const l of mine) {
        const hit = num(l.hit_count) || 0, miss = num(l.miss_count) || 0;
        accRows.push([...base, title(l), hit, miss, hit + miss || null, pct(hit, hit + miss), cell(l.bow_number), wrapCell(l.aim_advice), cell(l.sight_before), cell(l.sight_after), fmtTime(l.created_at)]);
      }
      const hits = mine.map((l) => num(l.hit_count) || 0);
      const shots = mine.reduce((n, l) => n + (num(l.hit_count) || 0) + (num(l.miss_count) || 0), 0);
      const totalHit = hits.reduce((a, b) => a + b, 0);
      sumRows.push([...base, mine.length, mine.length ? totalHit : null, mine.length ? shots || null : null, pct(totalHit, shots),
        mine.length ? Math.max(...hits) : null, mine.length ? hits[0] : null, mine.length ? hits[hits.length - 1] : null,
        wrapCell(mine.map((l) => `${title(l)} ${num(l.hit_count) || 0}`).join(' / '))]);

      // ── 성장일지(성찰)
      const myRefl = refl.filter((r) => r.student_id === sid);
      const myAns = answers.filter((a) => a.student_id === sid);
      const dayIds = [...new Set([...myRefl.map((r) => r.day_id), ...myAns.map((a) => a.day_id)])]
        .sort((a, b) => (dayOrder.get(a) ?? 1e9) - (dayOrder.get(b) ?? 1e9));
      const blocks = [];
      for (const dayId of dayIds) {
        const r = myRefl.find((x) => x.day_id === dayId);
        const as = myAns.filter((a) => a.day_id === dayId).sort((a, b) => (qOrder.get(a.question_id) ?? 0) - (qOrder.get(b.question_id) ?? 0));
        const dTitle = dayTitle.get(dayId) || r?.day_title || '';
        const skills = (r?.used_skills || []).join(', ');
        const qa = as.filter((a) => (a.answer_text || '').trim()).map((a) => `Q. ${qText.get(a.question_id) || '(지워진 질문)'}\nA. ${a.answer_text.trim()}`).join('\n\n');
        diaryRows.push([...base, dTitle, wrapCell(skills), wrapCell(r?.short_note), wrapCell(qa), fmtTime(r?.created_at || as[0]?.created_at)]);
        for (const a of as) ansRows.push([...base, dTitle, wrapCell(qText.get(a.question_id) || '(지워진 질문)'), wrapCell(a.answer_text), fmtTime(a.created_at)]);
        const parts = [skills && `사용한 방법: ${skills}`, r?.short_note && `한 줄: ${r.short_note}`, ...as.filter((a) => (a.answer_text || '').trim()).map((a) => `${qText.get(a.question_id) || '질문'} → ${a.answer_text.trim()}`)].filter(Boolean);
        if (parts.length) blocks.push(`[${dTitle}]\n${parts.join('\n')}`);
      }
      byStudentRows.push([...base, dayIds.length, wrapCell(blocks.join('\n\n'))]);
    }
  }

  const w = (arr) => arr.map((width) => ({ width }));
  return [
    { sheet: '정확도 요약(학생별)', data: sumRows, columns: w([10, 8, 9, 9, 8, 10, 10, 9, 11, 13, 60]), stickyRowsCount: 1 },
    { sheet: '정확도 기록(일차별)', data: accRows, columns: w([10, 8, 9, 14, 6, 6, 8, 10, 8, 40, 12, 12, 17]), stickyRowsCount: 1 },
    { sheet: '성장일지 모음(학생별)', data: byStudentRows, columns: w([10, 8, 9, 10, 100]), stickyRowsCount: 1 },
    { sheet: '성장일지(일차별)', data: diaryRows, columns: w([10, 8, 9, 14, 24, 30, 70, 17]), stickyRowsCount: 1 },
    { sheet: '성찰 질문별 답', data: ansRows, columns: w([10, 8, 9, 14, 40, 60, 17]), stickyRowsCount: 1 },
  ];
}

export async function downloadRecordsXlsx(classList, onProgress) {
  const loaded = [];
  for (let i = 0; i < classList.length; i++) {
    onProgress?.(`${classList[i].name} 불러오는 중… (${i + 1}/${classList.length})`);
    loaded.push(await loadClassRecords(classList[i]));
  }
  onProgress?.('엑셀 만드는 중…');
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const blob = await writeXlsxFile(buildRecordSheets(loaded)).toBlob();
  const d = new Date();
  // 한글 파일 이름은 일부 브라우저에서 깨져서 영어로(CSV 내보내기와 같은 이유)
  const name = `archery_records_${classList.length === 1 ? 'class' : 'all'}_${d.getMonth() + 1}-${d.getDate()}.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  const count = (k) => loaded.reduce((n, c) => n + c[k].length, 0);
  return { name, logs: count('logs'), refl: count('refl'), answers: count('answers'), students: count('students') };
}
