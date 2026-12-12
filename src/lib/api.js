import { supabase } from './supabaseClient';

// 로그인 화면에 처음 들어올 때 한 번, 이전 익명 세션을 정리하고 새로 발급받아서
// 이전에 로그인했던 다른 사람의 세션과 섞이지 않도록 함(로그인 화면(AuthScreen/
// StudentLoginGate)이 마운트될 때 1회 호출됨).
export async function ensureFreshAnonSession() {
  await supabase.auth.signOut();
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  return data.session;
}

// 로그인 시도(제출) 직전에는 이미 세션이 있으면 그걸 그대로 쓰고, 없을 때만 새로
// 만든다 — 비밀번호를 여러 번 틀려도 익명 세션을 매번 새로 발급받지 않게 하기 위함
// (Supabase 프로젝트의 익명 로그인 횟수 제한에 금방 걸려서 "너무 많이 시도했다"는
// 에러가 뜨는 문제가 있었음).
async function ensureAnonSession() {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session;
  return ensureFreshAnonSession();
}

// ── 로그인 ──────────────────────────────────────────────

export async function teacherSignup({ username, password, email }) {
  await ensureAnonSession();
  const { data, error } = await supabase.rpc('teacher_signup', {
    p_username: username,
    p_password: password,
    p_email: email,
  });
  if (error) throw error;
  return data[0];
}

export async function teacherLogin({ username, password }) {
  await ensureAnonSession();
  const { data, error } = await supabase.rpc('teacher_login', { p_username: username, p_password: password });
  if (error) throw error;
  return data[0];
}

export async function teacherFindUsername({ email }) {
  const { data, error } = await supabase.rpc('teacher_find_username', { p_email: email });
  if (error) throw error;
  return data?.[0]?.username || null;
}

export async function teacherResetPassword({ username, email, newPassword }) {
  const { error } = await supabase.rpc('teacher_reset_password', {
    p_username: username,
    p_email: email,
    p_new_password: newPassword,
  });
  if (error) throw error;
}

export async function createClass({ name }) {
  const { data, error } = await supabase.rpc('create_class', { p_name: name });
  if (error) throw error;
  return data[0];
}

export async function getMyClasses() {
  const { data, error } = await supabase.rpc('get_my_classes');
  if (error) throw error;
  return data || [];
}

export async function adminUpdateClassCode(classId, newCode) {
  const { error } = await supabase.rpc('admin_update_class_code', { p_class_id: classId, p_new_code: newCode });
  if (error) throw error;
}

export async function studentLogin({ classCode, studentNumber, name, pin }) {
  await ensureAnonSession();
  const { data, error } = await supabase.rpc('student_login', {
    p_class_code: classCode,
    p_student_number: studentNumber,
    p_name: name,
    p_pin: pin,
  });
  if (error) throw error;
  return data[0];
}

export async function logout() {
  await supabase.auth.signOut();
}

// ── 일차 ──────────────────────────────────────────────────

export async function listDays(classId) {
  const { data, error } = await supabase
    .from('days')
    .select('*')
    .eq('class_id', classId)
    .order('order_index', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function adminCreateDay(classId, title, orderIndex = 0, gemUrl = null) {
  const { data, error } = await supabase.rpc('admin_create_day', {
    p_class_id: classId,
    p_title: title,
    p_order_index: orderIndex,
    p_gem_url: gemUrl,
  });
  if (error) throw error;
  return data;
}

export async function adminUpdateDay(classId, id, title, orderIndex, gemUrl = null) {
  const { error } = await supabase.rpc('admin_update_day', {
    p_class_id: classId,
    p_id: id,
    p_title: title,
    p_order_index: orderIndex,
    p_gem_url: gemUrl,
  });
  if (error) throw error;
}

export async function adminDeleteDay(classId, id) {
  const { error } = await supabase.rpc('admin_delete_day', { p_class_id: classId, p_id: id });
  if (error) throw error;
}

export async function adminCopyDay(dayId, targetClassId, title) {
  const { data, error } = await supabase.rpc('admin_copy_day', {
    p_day_id: dayId,
    p_target_class_id: targetClassId,
    p_title: title || null,
  });
  if (error) throw error;
  return data;
}

// ── 읽어보기 / 배워보기 ────────────────────────────────

export async function listReadContents(dayId) {
  const { data, error } = await supabase
    .from('read_contents')
    .select('*')
    .eq('day_id', dayId)
    .eq('visible', true)
    .order('order_index', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function listLearnContents(dayId) {
  const { data, error } = await supabase
    .from('learn_contents')
    .select('*')
    .eq('day_id', dayId)
    .eq('visible', true)
    .order('order_index', { ascending: true });
  if (error) throw error;
  return data || [];
}

// ── 기록하기 ──────────────────────────────────────────────

export async function saveShootingLog(payload) {
  const { error } = await supabase.rpc('save_shooting_log', {
    p_day_id: payload.dayId,
    p_bow_number: payload.bowNumber,
    p_markers: payload.markers,
    p_hit_count: payload.hitCount,
    p_miss_count: payload.missCount || 0,
    p_group_center_x: null,
    p_group_center_y: null,
    p_aim_advice: null,
    p_sight_before: null,
    p_sight_after: null,
  });
  if (error) throw error;
}

export async function getMyShootingLog(dayId) {
  const { data, error } = await supabase.rpc('get_my_shooting_log', { p_day_id: dayId });
  if (error) throw error;
  return data?.[0] || null;
}

export async function getMyShootingHistory(limit = 10) {
  const { data, error } = await supabase.rpc('get_my_shooting_history', { p_limit: limit });
  if (error) throw error;
  return data || [];
}

// ── 성찰하기 ──────────────────────────────────────────────

export async function listReflectionQuestions(dayId) {
  const { data, error } = await supabase
    .from('reflection_questions')
    .select('*')
    .eq('day_id', dayId)
    .eq('visible', true)
    .order('order_index', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveReflection(payload) {
  const { error } = await supabase.rpc('save_reflection', {
    p_day_id: payload.dayId,
    p_used_skills: payload.usedSkills,
    p_short_note: payload.shortNote,
  });
  if (error) throw error;
}

export async function getMyReflection(dayId) {
  const { data, error } = await supabase.rpc('get_my_reflection', { p_day_id: dayId });
  if (error) throw error;
  return data?.[0] || null;
}

export async function saveReflectionAnswer(questionId, answerText) {
  const { error } = await supabase.rpc('save_reflection_answer', {
    p_question_id: questionId,
    p_answer_text: answerText,
  });
  if (error) throw error;
}

export async function getMyReflectionAnswers(dayId) {
  const { data, error } = await supabase.rpc('get_my_reflection_answers', { p_day_id: dayId });
  if (error) throw error;
  return data || [];
}

// ── 관리자 (지금 로그인한 교사가 학급/일차 소유자인지는 서버에서 확인) ──

export async function adminListReadContents(dayId) {
  const { data, error } = await supabase.rpc('admin_list_read_contents', { p_day_id: dayId });
  if (error) throw error;
  return data || [];
}

export async function adminUpsertReadContent(dayId, content) {
  const { data, error } = await supabase.rpc('admin_upsert_read_content', {
    p_day_id: dayId,
    p_id: content.id || null,
    p_title: content.title,
    p_category: content.category,
    p_image_urls: content.imageUrls,
    p_order_index: content.orderIndex ?? 0,
    p_visible: content.visible ?? true,
  });
  if (error) throw error;
  return data;
}

export async function adminDeleteReadContent(dayId, id) {
  const { error } = await supabase.rpc('admin_delete_read_content', { p_day_id: dayId, p_id: id });
  if (error) throw error;
}

export async function adminListLearnContents(dayId) {
  const { data, error } = await supabase.rpc('admin_list_learn_contents', { p_day_id: dayId });
  if (error) throw error;
  return data || [];
}

export async function adminUpsertLearnContent(dayId, content) {
  const { data, error } = await supabase.rpc('admin_upsert_learn_content', {
    p_day_id: dayId,
    p_id: content.id || null,
    p_title: content.title,
    p_category: content.category,
    p_video_url: content.videoUrl,
    p_image_urls: content.imageUrls,
    p_description: content.description,
    p_order_index: content.orderIndex ?? 0,
    p_visible: content.visible ?? true,
  });
  if (error) throw error;
  return data;
}

export async function adminDeleteLearnContent(dayId, id) {
  const { error } = await supabase.rpc('admin_delete_learn_content', { p_day_id: dayId, p_id: id });
  if (error) throw error;
}

export async function adminListReflectionQuestions(dayId) {
  const { data, error } = await supabase.rpc('admin_list_reflection_questions', { p_day_id: dayId });
  if (error) throw error;
  return data || [];
}

export async function adminUpsertReflectionQuestion(dayId, question) {
  const { data, error } = await supabase.rpc('admin_upsert_reflection_question', {
    p_day_id: dayId,
    p_id: question.id || null,
    p_question_text: question.questionText,
    p_activity_sheet_url: question.activitySheetUrl,
    p_order_index: question.orderIndex ?? 0,
    p_visible: question.visible ?? true,
  });
  if (error) throw error;
  return data;
}

export async function adminDeleteReflectionQuestion(dayId, id) {
  const { error } = await supabase.rpc('admin_delete_reflection_question', { p_day_id: dayId, p_id: id });
  if (error) throw error;
}

export async function adminListReflectionQuestionsByClass(classId) {
  const { data, error } = await supabase.rpc('admin_list_reflection_questions_by_class', { p_class_id: classId });
  if (error) throw error;
  return data || [];
}

export async function adminListStudents(classId) {
  const { data, error } = await supabase.rpc('admin_list_students', { p_class_id: classId });
  if (error) throw error;
  return data || [];
}

export async function adminListShootingLogs(classId, limit = 300) {
  const { data, error } = await supabase.rpc('admin_list_shooting_logs', { p_class_id: classId, p_limit: limit });
  if (error) throw error;
  return data || [];
}

export async function adminListReflections(classId, limit = 300) {
  const { data, error } = await supabase.rpc('admin_list_reflections', { p_class_id: classId, p_limit: limit });
  if (error) throw error;
  return data || [];
}

export async function adminListReflectionAnswers(classId, limit = 500) {
  const { data, error } = await supabase.rpc('admin_list_reflection_answers', { p_class_id: classId, p_limit: limit });
  if (error) throw error;
  return data || [];
}

export async function adminListStudentShootingLogs(studentId) {
  const { data, error } = await supabase.rpc('admin_list_student_shooting_logs', { p_student_id: studentId });
  if (error) throw error;
  return data || [];
}

export async function adminListStudentReflectionAnswers(studentId) {
  const { data, error } = await supabase.rpc('admin_list_student_reflection_answers', { p_student_id: studentId });
  if (error) throw error;
  return data || [];
}

export async function adminDeleteStudentDayRecord(studentId, dayId) {
  const { error } = await supabase.rpc('admin_delete_student_day_record', { p_student_id: studentId, p_day_id: dayId });
  if (error) throw error;
}

export async function adminResetStudentPin(studentId, newPin) {
  const { error } = await supabase.rpc('admin_reset_student_pin', { p_student_id: studentId, p_new_pin: newPin });
  if (error) throw error;
}

// ── 수행평가 (과녁 구멍 통과 자동 판정) ──────────────────────

export async function adminAddAssessmentResult(studentId, passed, detectedBy = 'auto') {
  const { data, error } = await supabase.rpc('admin_add_assessment_result', {
    p_student_id: studentId,
    p_passed: passed,
    p_detected_by: detectedBy,
  });
  if (error) throw error;
  return data;
}

export async function adminListAssessmentResults(studentId) {
  const { data, error } = await supabase.rpc('admin_list_assessment_results', { p_student_id: studentId });
  if (error) throw error;
  return data || [];
}

export async function adminUpdateAssessmentResult(id, passed) {
  const { error } = await supabase.rpc('admin_update_assessment_result', { p_id: id, p_passed: passed });
  if (error) throw error;
}

export async function adminDeleteAssessmentResult(id) {
  const { error } = await supabase.rpc('admin_delete_assessment_result', { p_id: id });
  if (error) throw error;
}

export async function adminSummarizeAssessmentResults(classId) {
  const { data, error } = await supabase.rpc('admin_summarize_assessment_results', { p_class_id: classId });
  if (error) throw error;
  return data || [];
}

// ── 수행평가 성적(정확도10 + 자세5 + 성찰5 = 20점) ──────────────

export async function adminUpsertArcheryGrade(studentId, g) {
  const { data, error } = await supabase.rpc('admin_upsert_archery_grade', {
    p_student_id: studentId,
    p_hits: g.hits,
    p_shots: g.shots,
    p_acc_absent: g.accAbsent,
    p_stance: g.stance,
    p_draw: g.draw,
    p_anchor: g.anchor,
    p_pos_absent: g.posAbsent,
    p_sincerity: g.sincerity,
    p_technique: g.technique,
    p_lifelink: g.lifelink,
    p_ref_absent: g.refAbsent,
  });
  if (error) throw error;
  return data;
}

export async function adminGetArcheryGrade(studentId) {
  const { data, error } = await supabase.rpc('admin_get_archery_grade', { p_student_id: studentId });
  if (error) throw error;
  return data?.[0] || null;
}

// ── 수행평가 영상 (파일은 선생님 드라이브, 올리기는 lib/drive.js) ──────────────

export async function myVideoSubmissions() {
  const { data, error } = await supabase.rpc('my_video_submissions');
  if (error) throw error;
  return data || [];
}

// 우리 반 명렬표(친구 폰으로 대신 낼 때 이름 고르기) + 종류별 최근 제출 시각
export async function myClassVideoRoster() {
  const { data, error } = await supabase.rpc('my_class_video_roster');
  if (error) throw error;
  return data || [];
}

// 로그인 없이 제출(첫 화면): 영상을 받을 준비가 된 반 목록 / 그 반 명렬표
export async function publicVideoClasses() {
  const { data, error } = await supabase.rpc('public_video_classes');
  if (error) throw error;
  return data || [];
}
export async function publicClassRoster(classId) {
  const { data, error } = await supabase.rpc('public_class_roster', { p_class_id: classId });
  if (error) throw error;
  return data || [];
}
// 선생님: 명렬표 붙여 넣기("학번 이름" 한 줄씩) → 새로 넣은 학생 수
export async function adminAddStudents(classId, lines) {
  const { data, error } = await supabase.rpc('admin_add_students', { p_class_id: classId, p_lines: lines });
  if (error) throw error;
  return data ?? 0;
}

// 같은 학생이 두 줄로 생긴 경우: from 의 기록·영상·채점을 into 로 옮기고 from 을 지움 → 옮긴 기록 수
export async function adminMergeStudents(fromId, intoId) {
  const { data, error } = await supabase.rpc('admin_merge_students', { p_from: fromId, p_into: intoId });
  if (error) throw error;
  return data ?? 0;
}

// 명렬표로 반 명단 정리: 내 반 전체 학생 / 학생을 다른 반·학번으로(같은 학생이 있으면 합침) / 지우기
export async function adminListMyStudents() {
  const { data, error } = await supabase.rpc('admin_list_my_students');
  if (error) throw error;
  return data || [];
}
export async function adminMoveStudent(studentId, targetClassId, number) {
  const { data, error } = await supabase.rpc('admin_move_student', { p_student: studentId, p_target_class: targetClassId, p_number: number });
  if (error) throw error;
  return data;
}
export async function adminDeleteStudent(studentId) {
  const { error } = await supabase.rpc('admin_delete_student', { p_student: studentId });
  if (error) throw error;
}

export async function adminListVideoSubmissions(classId) {
  const { data, error } = await supabase.rpc('admin_list_video_submissions', { p_class_id: classId });
  if (error) throw error;
  return data || [];
}

// 기록을 지우고 그 영상의 드라이브 파일 id를 돌려준다.
// 평가한 영상 표시(reviewed=false 면 표시 지우기). 돌려주는 값: 표시된 시각(지우면 null)
export async function adminMarkVideoReviewed(id, reviewed = true) {
  const { data, error } = await supabase.rpc('admin_mark_video_reviewed', { p_id: id, p_reviewed: reviewed });
  if (error) {
    if (/admin_mark_video_reviewed|function|schema cache|reviewed_at/i.test(error.message || '')) throw new Error('평가 표시 준비가 안 됐어요 — 새 SQL(평가한 영상 표시)을 먼저 실행해 주세요.');
    throw error;
  }
  return data;
}

export async function adminDeleteVideoSubmission(id) {
  const { data, error } = await supabase.rpc('admin_delete_video_submission', { p_id: id });
  if (error) throw error;
  return data;
}

// 채점 메모(선생님만). SQL을 아직 안 돌렸으면 missing: true
export async function adminListGradeMemos(classId) {
  const { data, error } = await supabase.rpc('admin_list_grade_memos', { p_class_id: classId });
  if (error) return { missing: true, memos: {} };
  return { missing: false, memos: Object.fromEntries((data || []).map((m) => [m.student_id, m.memo])) };
}
export async function adminSetGradeMemo(studentId, memo) {
  const { error } = await supabase.rpc('admin_set_grade_memo', { p_student_id: studentId, p_memo: memo });
  if (error) {
    if (/admin_set_grade_memo|function|schema cache/i.test(error.message || '')) throw new Error('메모 저장 준비가 안 됐어요 — 새 SQL(채점 메모)을 먼저 실행해 주세요.');
    throw error;
  }
}

export async function adminListArcheryGrades(classId) {
  const { data, error } = await supabase.rpc('admin_list_archery_grades', { p_class_id: classId });
  if (error) throw error;
  return data || [];
}
