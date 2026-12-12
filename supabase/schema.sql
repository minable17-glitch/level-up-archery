-- LEVEL-UP ARCHERY (양궁 성장일지) 데이터베이스 스키마
-- Supabase SQL Editor에서 그대로 실행하면 됩니다.
--
-- v3: "일차(day)" 구조 도입. 학급 안에 여러 "일차"를 만들고, 읽어보기/배워보기/
-- 성찰 문항과 학생의 슈팅 기록/성찰 기록을 전부 특정 일차에 연결한다(러닝
-- 성찰일지 앱의 classes → days → day_questions/records 구조를 그대로 따름).
-- 이 버전은 read_contents/learn_contents/reflection_questions/shooting_logs/
-- reflections/reflection_answers 테이블을 통째로 새로 만든다(DROP 후 재생성).
-- 아직 실제 콘텐츠·기록 데이터가 쌓이기 전이라 안전하게 할 수 있는 선택이었음
-- (teachers/classes/students/equipment는 그대로 유지됨).
--
-- 사전 준비: Supabase 대시보드 → Authentication → Sign In / Providers 에서
-- "Anonymous Sign-Ins"를 켜주세요. 학생은 학번+이름+PIN, 교사는 아이디+비밀번호로
-- 로그인하며, 둘 다 내부적으로 익명 인증 세션을 사용한다.
--
-- 설계: RLS를 켜두되 직접 테이블 접근은 기본적으로 막고, 모든 읽기/쓰기를
-- SECURITY DEFINER RPC 함수를 통해서만 한다. 예외: 콘텐츠 조회(읽어보기/배워보기/
-- 성찰문항/일차 목록)는 민감하지 않아 anon에게 직접 select를 허용한다.

create extension if not exists pgcrypto;

-- ── 콘텐츠·기록 테이블은 구조가 바뀌어서 통째로 새로 만듦 ──────────
drop table if exists reflection_answers cascade;
drop table if exists reflections cascade;
drop table if exists shooting_logs cascade;
drop table if exists reflection_questions cascade;
drop table if exists learn_contents cascade;
drop table if exists read_contents cascade;

-- ── 테이블: 교사/학급/학생/장비 (이전과 동일) ──────────────────

create table if not exists teachers (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  email text not null,
  auth_user_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table classes drop column if exists admin_pin_hash;
alter table classes add column if not exists teacher_id uuid references teachers(id) on delete cascade;
create index if not exists idx_classes_teacher on classes(teacher_id);

create table if not exists students (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  student_number text not null,
  name text not null,
  pin_hash text not null,
  auth_user_id uuid,
  created_at timestamptz not null default now(),
  unique (class_id, student_number, name)
);

create table if not exists equipment (
  student_id uuid primary key references students(id) on delete cascade,
  bow_number text,
  lane_info text,
  sight_vertical text,
  sight_horizontal text,
  sight_note text,
  updated_at timestamptz not null default now()
);

-- ── 일차 ──────────────────────────────────────────────────

create table if not exists days (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  order_index int not null default 0,
  title text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_days_class on days(class_id, order_index);
alter table days add column if not exists gem_url text;

-- ── 일차별 콘텐츠 ────────────────────────────────────────

create table read_contents (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references days(id) on delete cascade,
  title text not null,
  category text,
  image_urls text,
  order_index int not null default 0,
  visible boolean not null default true,
  created_at timestamptz not null default now()
);

create table learn_contents (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references days(id) on delete cascade,
  title text not null,
  category text,
  video_url text,
  image_urls text,
  description text,
  order_index int not null default 0,
  visible boolean not null default true,
  created_at timestamptz not null default now()
);

create table reflection_questions (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references days(id) on delete cascade,
  question_text text not null,
  activity_sheet_url text,
  order_index int not null default 0,
  visible boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_read_contents_day on read_contents(day_id, order_index);
create index if not exists idx_learn_contents_day on learn_contents(day_id, order_index);
create index if not exists idx_reflection_questions_day on reflection_questions(day_id, order_index);

-- ── 학생의 일차별 기록 ────────────────────────────────────

create table shooting_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  day_id uuid not null references days(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  class_name text,
  student_name text,
  student_number text,
  day_title text,
  bow_number text,
  markers jsonb not null default '[]'::jsonb,
  hit_count int not null default 0,
  group_center_x numeric,
  group_center_y numeric,
  aim_advice text,
  sight_before text,
  sight_after text,
  created_at timestamptz not null default now(),
  unique (student_id, day_id)
);

create table reflections (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  day_id uuid not null references days(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  class_name text,
  student_name text,
  student_number text,
  day_title text,
  used_skills text[] not null default '{}',
  short_note text,
  created_at timestamptz not null default now(),
  unique (student_id, day_id)
);

create table reflection_answers (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  day_id uuid not null references days(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  question_id uuid not null references reflection_questions(id) on delete cascade,
  class_name text,
  student_name text,
  student_number text,
  answer_text text,
  created_at timestamptz not null default now(),
  unique (student_id, question_id)
);

alter table shooting_logs add column if not exists miss_count int not null default 0;

create index if not exists idx_students_class on students(class_id);
create index if not exists idx_shooting_logs_class on shooting_logs(class_id, created_at desc);
create index if not exists idx_reflections_class on reflections(class_id, created_at desc);
create index if not exists idx_reflection_answers_class on reflection_answers(class_id, created_at desc);

-- ── RLS: 기본적으로 전부 잠그고, 일차·콘텐츠 조회만 anon에게 허용 ──

alter table teachers enable row level security;
alter table classes enable row level security;
alter table students enable row level security;
alter table equipment enable row level security;
alter table days enable row level security;
alter table read_contents enable row level security;
alter table learn_contents enable row level security;
alter table reflection_questions enable row level security;
alter table shooting_logs enable row level security;
alter table reflections enable row level security;
alter table reflection_answers enable row level security;

drop policy if exists days_select_all on days;
create policy days_select_all on days for select using (true);
grant select on days to anon, authenticated;

drop policy if exists read_contents_select_visible on read_contents;
create policy read_contents_select_visible on read_contents for select using (visible = true);
grant select on read_contents to anon, authenticated;

drop policy if exists learn_contents_select_visible on learn_contents;
create policy learn_contents_select_visible on learn_contents for select using (visible = true);
grant select on learn_contents to anon, authenticated;

drop policy if exists reflection_questions_select_visible on reflection_questions;
create policy reflection_questions_select_visible on reflection_questions for select using (visible = true);
grant select on reflection_questions to anon, authenticated;

-- ── 이전 버전 함수 정리 (시그니처가 바뀐 것들) ──────────────

drop function if exists assert_admin(uuid, text);
drop function if exists create_class(text, text);
drop function if exists teacher_login(text, text);
drop function if exists admin_list_read_contents(uuid, text);
drop function if exists admin_list_read_contents(uuid);
drop function if exists admin_upsert_read_content(uuid, text, uuid, text, text, text, int, boolean);
drop function if exists admin_upsert_read_content(uuid, uuid, text, text, text, int, boolean);
drop function if exists admin_delete_read_content(uuid, text, uuid);
drop function if exists admin_delete_read_content(uuid, uuid);
drop function if exists admin_list_learn_contents(uuid, text);
drop function if exists admin_list_learn_contents(uuid);
drop function if exists admin_upsert_learn_content(uuid, text, uuid, text, text, text, text, text, int, boolean);
drop function if exists admin_upsert_learn_content(uuid, uuid, text, text, text, text, text, int, boolean);
drop function if exists admin_delete_learn_content(uuid, text, uuid);
drop function if exists admin_delete_learn_content(uuid, uuid);
drop function if exists admin_list_students(uuid, text);
drop function if exists admin_list_shooting_logs(uuid, text, int);
drop function if exists admin_list_shooting_logs(uuid, int);
drop function if exists admin_list_reflections(uuid, text, int);
drop function if exists admin_list_reflections(uuid, int);
drop function if exists admin_list_reflection_questions(uuid);
drop function if exists admin_upsert_reflection_question(uuid, uuid, text, text, int, boolean);
drop function if exists admin_delete_reflection_question(uuid, uuid);
drop function if exists admin_list_reflection_answers(uuid, int);
drop function if exists save_reflection(date, text[], text, text, text, text);
drop function if exists save_reflection(date, text[], text);
drop function if exists get_my_reflection(date);
drop function if exists save_reflection_answer(uuid, date, text);
drop function if exists get_my_reflection_answers(date);
drop function if exists save_shooting_log(date, text, text, jsonb, int, numeric, numeric, text, text, text);
drop function if exists get_my_shooting_log(date);
drop function if exists get_my_shooting_log(uuid);
drop function if exists get_my_shooting_history(int);

-- ── 교사 계정: 가입 / 로그인 / 아이디 찾기 / 비밀번호 재설정 ──────

create or replace function teacher_signup(p_username text, p_password text, p_email text)
returns table(id uuid, username text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_row teachers%rowtype;
begin
  if coalesce(trim(p_username), '') = '' then
    raise exception '아이디를 입력해주세요';
  end if;
  if length(coalesce(p_password, '')) < 4 then
    raise exception '비밀번호는 4자 이상으로 입력해주세요';
  end if;
  if coalesce(trim(p_email), '') = '' then
    raise exception '이메일을 입력해주세요 (아이디·비밀번호 찾기에 필요해요)';
  end if;
  if exists (select 1 from teachers where teachers.username = trim(p_username)) then
    raise exception '이미 사용 중인 아이디예요';
  end if;
  insert into teachers (username, password_hash, email, auth_user_id)
  values (trim(p_username), crypt(p_password, gen_salt('bf')), trim(p_email), auth.uid())
  returning * into v_row;
  return query select v_row.id, v_row.username;
end;
$$;
grant execute on function teacher_signup(text, text, text) to anon, authenticated;

create or replace function teacher_login(p_username text, p_password text)
returns table(id uuid, username text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_teacher teachers%rowtype;
begin
  select * into v_teacher from teachers where teachers.username = trim(p_username);
  if not found or v_teacher.password_hash <> crypt(coalesce(p_password, ''), v_teacher.password_hash) then
    raise exception '아이디 또는 비밀번호가 올바르지 않아요';
  end if;
  update teachers set auth_user_id = auth.uid() where teachers.id = v_teacher.id;
  return query select v_teacher.id, v_teacher.username;
end;
$$;
grant execute on function teacher_login(text, text) to anon, authenticated;

create or replace function teacher_find_username(p_email text)
returns table(username text)
language plpgsql security definer set search_path = public, extensions as $$
begin
  return query select t.username from teachers t where t.email = trim(p_email);
end;
$$;
grant execute on function teacher_find_username(text) to anon, authenticated;

create or replace function teacher_reset_password(p_username text, p_email text, p_new_password text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_teacher teachers%rowtype;
begin
  select * into v_teacher from teachers where teachers.username = trim(p_username) and teachers.email = trim(p_email);
  if not found then
    raise exception '아이디와 이메일이 일치하는 계정을 찾을 수 없어요';
  end if;
  if length(coalesce(p_new_password, '')) < 4 then
    raise exception '비밀번호는 4자 이상으로 입력해주세요';
  end if;
  update teachers set password_hash = crypt(p_new_password, gen_salt('bf')) where teachers.id = v_teacher.id;
end;
$$;
grant execute on function teacher_reset_password(text, text, text) to anon, authenticated;

-- ── 학급: 만들기 / 내 학급 목록 / 코드 수정 ──────────────────

create or replace function create_class(p_name text)
returns table(id uuid, name text, code text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_teacher_id uuid;
  v_code text;
  v_row classes%rowtype;
begin
  select teachers.id into v_teacher_id from teachers where teachers.auth_user_id = auth.uid();
  if v_teacher_id is null then
    raise exception '로그인이 필요해요. 다시 로그인해주세요';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception '학급 이름을 입력해주세요';
  end if;
  loop
    v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from classes c where c.code = v_code);
  end loop;
  insert into classes (name, code, teacher_id)
  values (trim(p_name), v_code, v_teacher_id)
  returning * into v_row;
  return query select v_row.id, v_row.name, v_row.code;
end;
$$;
grant execute on function create_class(text) to anon, authenticated;

create or replace function get_my_classes()
returns table(id uuid, name text, code text, created_at timestamptz)
language plpgsql security definer set search_path = public, extensions as $$
begin
  return query
    select c.id, c.name, c.code, c.created_at
    from classes c
    join teachers t on t.id = c.teacher_id
    where t.auth_user_id = auth.uid()
    order by c.created_at desc;
end;
$$;
grant execute on function get_my_classes() to anon, authenticated;

create or replace function assert_class_owner(p_class_id uuid)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (
    select 1 from classes c
    join teachers t on t.id = c.teacher_id
    where c.id = p_class_id and t.auth_user_id = auth.uid()
  ) then
    raise exception '이 학급에 대한 권한이 없어요. 다시 로그인해주세요';
  end if;
end;
$$;

create or replace function admin_update_class_code(p_class_id uuid, p_new_code text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_code text;
begin
  perform assert_class_owner(p_class_id);
  v_code := upper(trim(p_new_code));
  if v_code !~ '^[A-Z0-9]{4,12}$' then
    raise exception '학급 코드는 영문 대문자/숫자 4~12자로 입력해주세요';
  end if;
  if exists (select 1 from classes c where c.code = v_code and c.id <> p_class_id) then
    raise exception '이미 사용 중인 학급 코드예요';
  end if;
  update classes set code = v_code where classes.id = p_class_id;
end;
$$;
grant execute on function admin_update_class_code(uuid, text) to anon, authenticated;

-- ── 일차: 만들기 / 수정 / 삭제 (학급 소유자만) ──────────────

create or replace function assert_day_owner(p_day_id uuid)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (
    select 1 from days d
    join classes c on c.id = d.class_id
    join teachers t on t.id = c.teacher_id
    where d.id = p_day_id and t.auth_user_id = auth.uid()
  ) then
    raise exception '이 일차에 대한 권한이 없어요. 다시 로그인해주세요';
  end if;
end;
$$;

drop function if exists admin_create_day(uuid, text, int);
create or replace function admin_create_day(p_class_id uuid, p_title text, p_order_index int default 0, p_gem_url text default null)
returns days
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_row days%rowtype;
begin
  perform assert_class_owner(p_class_id);
  if coalesce(trim(p_title), '') = '' then
    raise exception '일차 제목을 입력해주세요';
  end if;
  insert into days (class_id, title, order_index, gem_url)
  values (p_class_id, trim(p_title), coalesce(p_order_index, 0), nullif(trim(p_gem_url), ''))
  returning * into v_row;
  return v_row;
end;
$$;
grant execute on function admin_create_day(uuid, text, int, text) to anon, authenticated;

drop function if exists admin_update_day(uuid, uuid, text, int);
create or replace function admin_update_day(p_class_id uuid, p_id uuid, p_title text, p_order_index int, p_gem_url text default null)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_class_owner(p_class_id);
  update days set title = p_title, order_index = coalesce(p_order_index, 0), gem_url = nullif(trim(p_gem_url), '')
  where days.id = p_id and days.class_id = p_class_id;
end;
$$;
grant execute on function admin_update_day(uuid, uuid, text, int, text) to anon, authenticated;

create or replace function admin_delete_day(p_class_id uuid, p_id uuid)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_class_owner(p_class_id);
  delete from days where days.id = p_id and days.class_id = p_class_id;
end;
$$;
grant execute on function admin_delete_day(uuid, uuid) to anon, authenticated;

-- ── 학생: 로그인 ──────────────────────────────────────────

create or replace function student_login(p_class_code text, p_student_number text, p_name text, p_pin text)
returns table(id uuid, class_id uuid, student_number text, name text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_class classes%rowtype;
  v_student students%rowtype;
begin
  if p_pin !~ '^[0-9]{4}$' then
    raise exception 'PIN은 숫자 4자리로 입력해주세요';
  end if;
  select * into v_class from classes where classes.code = upper(trim(p_class_code));
  if not found then
    raise exception '학급 코드를 찾을 수 없어요';
  end if;

  select * into v_student from students
    where students.class_id = v_class.id
      and students.student_number = trim(p_student_number)
      and students.name = trim(p_name);

  if not found then
    insert into students (class_id, student_number, name, pin_hash, auth_user_id)
    values (v_class.id, trim(p_student_number), trim(p_name), crypt(p_pin, gen_salt('bf')), auth.uid())
    returning * into v_student;
  else
    if v_student.pin_hash <> crypt(p_pin, v_student.pin_hash) then
      raise exception 'PIN이 올바르지 않아요';
    end if;
    update students set auth_user_id = auth.uid() where students.id = v_student.id;
  end if;

  return query select v_student.id, v_student.class_id, v_student.student_number, v_student.name;
end;
$$;
grant execute on function student_login(text, text, text, text) to anon, authenticated;

-- ── 내 장비 ──────────────────────────────────────────────

create or replace function save_equipment(
  p_bow_number text, p_lane_info text,
  p_sight_vertical text, p_sight_horizontal text, p_sight_note text
) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_student_id uuid;
begin
  select students.id into v_student_id from students where students.auth_user_id = auth.uid();
  if v_student_id is null then
    raise exception '로그인 정보를 찾을 수 없어요. 다시 로그인해주세요';
  end if;
  insert into equipment (student_id, bow_number, lane_info, sight_vertical, sight_horizontal, sight_note, updated_at)
  values (v_student_id, p_bow_number, p_lane_info, p_sight_vertical, p_sight_horizontal, p_sight_note, now())
  on conflict (student_id) do update set
    bow_number = excluded.bow_number,
    lane_info = excluded.lane_info,
    sight_vertical = excluded.sight_vertical,
    sight_horizontal = excluded.sight_horizontal,
    sight_note = excluded.sight_note,
    updated_at = now();
end;
$$;
grant execute on function save_equipment(text, text, text, text, text) to anon, authenticated;

create or replace function get_my_equipment()
returns table(bow_number text, lane_info text, sight_vertical text, sight_horizontal text, sight_note text, updated_at timestamptz)
language plpgsql security definer set search_path = public, extensions as $$
begin
  return query
    select e.bow_number, e.lane_info, e.sight_vertical, e.sight_horizontal, e.sight_note, e.updated_at
    from equipment e
    join students s on s.id = e.student_id
    where s.auth_user_id = auth.uid();
end;
$$;
grant execute on function get_my_equipment() to anon, authenticated;

-- ── 기록하기 (탄착·조준 보정, 일차별) ──────────────────────

create or replace function save_shooting_log(
  p_day_id uuid, p_bow_number text,
  p_markers jsonb, p_hit_count int,
  p_group_center_x numeric, p_group_center_y numeric,
  p_aim_advice text, p_sight_before text, p_sight_after text,
  p_miss_count int default 0
) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_student students%rowtype;
  v_day days%rowtype;
begin
  select * into v_student from students where students.auth_user_id = auth.uid();
  if not found then
    raise exception '로그인 정보를 찾을 수 없어요. 다시 로그인해주세요';
  end if;
  select * into v_day from days where days.id = p_day_id;
  if not found or v_day.class_id <> v_student.class_id then
    raise exception '일차를 찾을 수 없어요';
  end if;

  insert into shooting_logs (
    student_id, day_id, class_id, class_name, student_name, student_number, day_title,
    bow_number, markers, hit_count, miss_count,
    group_center_x, group_center_y, aim_advice, sight_before, sight_after
  ) values (
    v_student.id, p_day_id, v_student.class_id,
    (select name from classes where classes.id = v_student.class_id),
    v_student.name, v_student.student_number, v_day.title,
    p_bow_number, coalesce(p_markers, '[]'::jsonb), coalesce(p_hit_count, 0), coalesce(p_miss_count, 0),
    p_group_center_x, p_group_center_y, p_aim_advice, p_sight_before, p_sight_after
  )
  on conflict (student_id, day_id) do update set
    bow_number = excluded.bow_number,
    markers = excluded.markers,
    hit_count = excluded.hit_count,
    miss_count = excluded.miss_count,
    group_center_x = excluded.group_center_x,
    group_center_y = excluded.group_center_y,
    aim_advice = excluded.aim_advice,
    sight_before = excluded.sight_before,
    sight_after = excluded.sight_after;
end;
$$;
grant execute on function save_shooting_log(uuid, text, jsonb, int, numeric, numeric, text, text, text, int) to anon, authenticated;

create or replace function get_my_shooting_log(p_day_id uuid)
returns table(bow_number text, markers jsonb, hit_count int, miss_count int)
language plpgsql security definer set search_path = public, extensions as $$
begin
  return query
    select l.bow_number, l.markers, l.hit_count, l.miss_count
    from shooting_logs l
    join students s on s.id = l.student_id
    where s.auth_user_id = auth.uid() and l.day_id = p_day_id;
end;
$$;
grant execute on function get_my_shooting_log(uuid) to anon, authenticated;

create or replace function get_my_shooting_history(p_limit int default 10)
returns table(day_id uuid, day_title text, hit_count int, miss_count int, created_at timestamptz)
language plpgsql security definer set search_path = public, extensions as $$
begin
  return query
    select l.day_id, l.day_title, l.hit_count, l.miss_count, l.created_at
    from shooting_logs l
    join students s on s.id = l.student_id
    where s.auth_user_id = auth.uid()
    order by l.created_at desc
    limit p_limit;
end;
$$;
grant execute on function get_my_shooting_history(int) to anon, authenticated;

-- ── 성찰하기 (심리기법 체크+메모, 일차별) ──────────────────

create or replace function save_reflection(p_day_id uuid, p_used_skills text[], p_short_note text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_student students%rowtype;
  v_day days%rowtype;
begin
  select * into v_student from students where students.auth_user_id = auth.uid();
  if not found then
    raise exception '로그인 정보를 찾을 수 없어요. 다시 로그인해주세요';
  end if;
  select * into v_day from days where days.id = p_day_id;
  if not found or v_day.class_id <> v_student.class_id then
    raise exception '일차를 찾을 수 없어요';
  end if;

  insert into reflections (
    student_id, day_id, class_id, class_name, student_name, student_number, day_title,
    used_skills, short_note
  ) values (
    v_student.id, p_day_id, v_student.class_id,
    (select name from classes where classes.id = v_student.class_id),
    v_student.name, v_student.student_number, v_day.title,
    coalesce(p_used_skills, '{}'), p_short_note
  )
  on conflict (student_id, day_id) do update set
    used_skills = excluded.used_skills,
    short_note = excluded.short_note;
end;
$$;
grant execute on function save_reflection(uuid, text[], text) to anon, authenticated;

create or replace function get_my_reflection(p_day_id uuid)
returns table(used_skills text[], short_note text)
language plpgsql security definer set search_path = public, extensions as $$
begin
  return query
    select r.used_skills, r.short_note
    from reflections r
    join students s on s.id = r.student_id
    where s.auth_user_id = auth.uid() and r.day_id = p_day_id;
end;
$$;
grant execute on function get_my_reflection(uuid) to anon, authenticated;

create or replace function save_reflection_answer(p_question_id uuid, p_answer_text text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_student students%rowtype;
  v_question reflection_questions%rowtype;
  v_day days%rowtype;
begin
  select * into v_student from students where students.auth_user_id = auth.uid();
  if not found then
    raise exception '로그인 정보를 찾을 수 없어요. 다시 로그인해주세요';
  end if;
  select * into v_question from reflection_questions where reflection_questions.id = p_question_id;
  if not found then
    raise exception '문항을 찾을 수 없어요';
  end if;
  select * into v_day from days where days.id = v_question.day_id;
  if not found or v_day.class_id <> v_student.class_id then
    raise exception '문항을 찾을 수 없어요';
  end if;

  insert into reflection_answers (
    student_id, day_id, class_id, question_id, class_name, student_name, student_number, answer_text
  ) values (
    v_student.id, v_day.id, v_student.class_id, p_question_id,
    (select name from classes where classes.id = v_student.class_id),
    v_student.name, v_student.student_number, p_answer_text
  )
  on conflict (student_id, question_id) do update set
    answer_text = excluded.answer_text;
end;
$$;
grant execute on function save_reflection_answer(uuid, text) to anon, authenticated;

create or replace function get_my_reflection_answers(p_day_id uuid)
returns table(question_id uuid, answer_text text)
language plpgsql security definer set search_path = public, extensions as $$
begin
  return query
    select a.question_id, a.answer_text
    from reflection_answers a
    join students s on s.id = a.student_id
    where s.auth_user_id = auth.uid() and a.day_id = p_day_id;
end;
$$;
grant execute on function get_my_reflection_answers(uuid) to anon, authenticated;

-- ── 관리자: 일차별 콘텐츠 관리 (일차 소유자만) ──────────────

create or replace function admin_list_read_contents(p_day_id uuid)
returns setof read_contents
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_day_owner(p_day_id);
  return query select * from read_contents where read_contents.day_id = p_day_id order by order_index, created_at;
end;
$$;
grant execute on function admin_list_read_contents(uuid) to anon, authenticated;

create or replace function admin_upsert_read_content(
  p_day_id uuid, p_id uuid,
  p_title text, p_category text, p_image_urls text, p_order_index int, p_visible boolean
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
begin
  perform assert_day_owner(p_day_id);
  if p_id is null then
    insert into read_contents (day_id, title, category, image_urls, order_index, visible)
    values (p_day_id, p_title, p_category, p_image_urls, coalesce(p_order_index, 0), coalesce(p_visible, true))
    returning read_contents.id into v_id;
  else
    update read_contents set
      title = p_title, category = p_category, image_urls = p_image_urls,
      order_index = coalesce(p_order_index, 0), visible = coalesce(p_visible, true)
    where read_contents.id = p_id and read_contents.day_id = p_day_id
    returning read_contents.id into v_id;
  end if;
  return v_id;
end;
$$;
grant execute on function admin_upsert_read_content(uuid, uuid, text, text, text, int, boolean) to anon, authenticated;

create or replace function admin_delete_read_content(p_day_id uuid, p_id uuid)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_day_owner(p_day_id);
  delete from read_contents where read_contents.id = p_id and read_contents.day_id = p_day_id;
end;
$$;
grant execute on function admin_delete_read_content(uuid, uuid) to anon, authenticated;

create or replace function admin_list_learn_contents(p_day_id uuid)
returns setof learn_contents
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_day_owner(p_day_id);
  return query select * from learn_contents where learn_contents.day_id = p_day_id order by order_index, created_at;
end;
$$;
grant execute on function admin_list_learn_contents(uuid) to anon, authenticated;

create or replace function admin_upsert_learn_content(
  p_day_id uuid, p_id uuid,
  p_title text, p_category text, p_video_url text, p_image_urls text, p_description text,
  p_order_index int, p_visible boolean
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
begin
  perform assert_day_owner(p_day_id);
  if p_id is null then
    insert into learn_contents (day_id, title, category, video_url, image_urls, description, order_index, visible)
    values (p_day_id, p_title, p_category, p_video_url, p_image_urls, p_description, coalesce(p_order_index, 0), coalesce(p_visible, true))
    returning learn_contents.id into v_id;
  else
    update learn_contents set
      title = p_title, category = p_category, video_url = p_video_url,
      image_urls = p_image_urls, description = p_description,
      order_index = coalesce(p_order_index, 0), visible = coalesce(p_visible, true)
    where learn_contents.id = p_id and learn_contents.day_id = p_day_id
    returning learn_contents.id into v_id;
  end if;
  return v_id;
end;
$$;
grant execute on function admin_upsert_learn_content(uuid, uuid, text, text, text, text, text, int, boolean) to anon, authenticated;

create or replace function admin_delete_learn_content(p_day_id uuid, p_id uuid)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_day_owner(p_day_id);
  delete from learn_contents where learn_contents.id = p_id and learn_contents.day_id = p_day_id;
end;
$$;
grant execute on function admin_delete_learn_content(uuid, uuid) to anon, authenticated;

create or replace function admin_list_reflection_questions(p_day_id uuid)
returns setof reflection_questions
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_day_owner(p_day_id);
  return query select * from reflection_questions where reflection_questions.day_id = p_day_id order by order_index, created_at;
end;
$$;
grant execute on function admin_list_reflection_questions(uuid) to anon, authenticated;

create or replace function admin_upsert_reflection_question(
  p_day_id uuid, p_id uuid,
  p_question_text text, p_activity_sheet_url text, p_order_index int, p_visible boolean
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
begin
  perform assert_day_owner(p_day_id);
  if coalesce(trim(p_question_text), '') = '' then
    raise exception '문항 내용을 입력해주세요';
  end if;
  if p_id is null then
    insert into reflection_questions (day_id, question_text, activity_sheet_url, order_index, visible)
    values (p_day_id, p_question_text, p_activity_sheet_url, coalesce(p_order_index, 0), coalesce(p_visible, true))
    returning reflection_questions.id into v_id;
  else
    update reflection_questions set
      question_text = p_question_text, activity_sheet_url = p_activity_sheet_url,
      order_index = coalesce(p_order_index, 0), visible = coalesce(p_visible, true)
    where reflection_questions.id = p_id and reflection_questions.day_id = p_day_id
    returning reflection_questions.id into v_id;
  end if;
  return v_id;
end;
$$;
grant execute on function admin_upsert_reflection_question(uuid, uuid, text, text, int, boolean) to anon, authenticated;

create or replace function admin_delete_reflection_question(p_day_id uuid, p_id uuid)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_day_owner(p_day_id);
  delete from reflection_questions where reflection_questions.id = p_id and reflection_questions.day_id = p_day_id;
end;
$$;
grant execute on function admin_delete_reflection_question(uuid, uuid) to anon, authenticated;

create or replace function admin_list_reflection_questions_by_class(p_class_id uuid)
returns setof reflection_questions
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_class_owner(p_class_id);
  return query
    select rq.* from reflection_questions rq
    join days d on d.id = rq.day_id
    where d.class_id = p_class_id
    order by d.order_index, rq.order_index, rq.created_at;
end;
$$;
grant execute on function admin_list_reflection_questions_by_class(uuid) to anon, authenticated;

-- ── 관리자: 학생·기록 조회 (학급 소유자만) ──────────────────

create or replace function admin_list_students(p_class_id uuid)
returns table(
  student_id uuid, student_number text, name text, created_at timestamptz,
  has_equipment boolean, shooting_log_count bigint, reflection_count bigint
)
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_class_owner(p_class_id);
  return query
    select s.id, s.student_number, s.name, s.created_at,
      exists(select 1 from equipment e where e.student_id = s.id),
      (select count(*) from shooting_logs l where l.student_id = s.id),
      (select count(*) from reflections r where r.student_id = s.id)
    from students s
    where s.class_id = p_class_id
    order by s.student_number;
end;
$$;
grant execute on function admin_list_students(uuid) to anon, authenticated;

create or replace function admin_list_shooting_logs(p_class_id uuid, p_limit int default 300)
returns setof shooting_logs
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_class_owner(p_class_id);
  return query select * from shooting_logs where shooting_logs.class_id = p_class_id order by created_at desc limit p_limit;
end;
$$;
grant execute on function admin_list_shooting_logs(uuid, int) to anon, authenticated;

create or replace function admin_list_reflections(p_class_id uuid, p_limit int default 300)
returns setof reflections
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_class_owner(p_class_id);
  return query select * from reflections where reflections.class_id = p_class_id order by created_at desc limit p_limit;
end;
$$;
grant execute on function admin_list_reflections(uuid, int) to anon, authenticated;

create or replace function admin_list_reflection_answers(p_class_id uuid, p_limit int default 500)
returns setof reflection_answers
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_class_owner(p_class_id);
  return query select * from reflection_answers where reflection_answers.class_id = p_class_id order by created_at desc limit p_limit;
end;
$$;
grant execute on function admin_list_reflection_answers(uuid, int) to anon, authenticated;

-- ── 콘텐츠 파일 업로드(Storage): 읽어보기/배워보기 이미지·영상 직접 업로드 ──
-- 버킷은 공개 읽기(콘텐츠 자체가 민감하지 않음)이고, 업로드/수정/삭제는
-- teachers 테이블에 auth_user_id가 연결된 사람(=로그인한 교사)만 가능하다.
--
-- 주의: storage.objects의 RLS 정책 본문은 "정책을 평가하는 요청자 권한"으로
-- 실행되기 때문에, 정책 안에서 바로 `exists (select 1 from teachers ...)`처럼
-- teachers 테이블을 조회하면 teachers 테이블 자체의 RLS(직접 select 정책 없음,
-- SECURITY DEFINER 함수를 통해서만 읽도록 잠가둠)에 막혀 항상 결과가 없다고
-- 나온다 — 그래서 로그인한 교사인데도 "new row violates row-level security
-- policy"가 났던 것. 아래처럼 SECURITY DEFINER 함수로 감싸서 그 함수 안에서만
-- teachers를 조회하게 하면 함수 소유자 권한으로 실행되어 RLS를 우회한다.

insert into storage.buckets (id, name, public)
values ('content-uploads', 'content-uploads', true)
on conflict (id) do update set public = true;

create or replace function is_current_teacher()
returns boolean
language sql security definer set search_path = public, extensions as $$
  select exists (select 1 from teachers where teachers.auth_user_id = auth.uid());
$$;
grant execute on function is_current_teacher() to anon, authenticated;

drop policy if exists "content-uploads_select" on storage.objects;
create policy "content-uploads_select" on storage.objects
  for select using (bucket_id = 'content-uploads');

drop policy if exists "content-uploads_insert" on storage.objects;
create policy "content-uploads_insert" on storage.objects
  for insert with check (
    bucket_id = 'content-uploads' and is_current_teacher()
  );

drop policy if exists "content-uploads_update" on storage.objects;
create policy "content-uploads_update" on storage.objects
  for update using (
    bucket_id = 'content-uploads' and is_current_teacher()
  );

drop policy if exists "content-uploads_delete" on storage.objects;
create policy "content-uploads_delete" on storage.objects
  for delete using (
    bucket_id = 'content-uploads' and is_current_teacher()
  );

-- ── 관리자: 학생 상세(일차별 기록 조회·삭제) + 비밀번호(PIN) 재설정 ──

create or replace function assert_student_owner(p_student_id uuid)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (
    select 1 from students s
    join classes c on c.id = s.class_id
    join teachers t on t.id = c.teacher_id
    where s.id = p_student_id and t.auth_user_id = auth.uid()
  ) then
    raise exception '이 학생에 대한 권한이 없어요. 다시 로그인해주세요';
  end if;
end;
$$;

create or replace function admin_list_student_shooting_logs(p_student_id uuid)
returns setof shooting_logs
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_student_owner(p_student_id);
  return query
    select * from shooting_logs
    where shooting_logs.student_id = p_student_id
    order by created_at desc;
end;
$$;
grant execute on function admin_list_student_shooting_logs(uuid) to anon, authenticated;

create or replace function admin_list_student_reflection_answers(p_student_id uuid)
returns table(
  id uuid, day_id uuid, day_title text,
  question_id uuid, question_text text, answer_text text, created_at timestamptz
)
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_student_owner(p_student_id);
  return query
    select ra.id, ra.day_id, d.title, ra.question_id, rq.question_text, ra.answer_text, ra.created_at
    from reflection_answers ra
    join days d on d.id = ra.day_id
    join reflection_questions rq on rq.id = ra.question_id
    where ra.student_id = p_student_id
    order by d.order_index, rq.order_index;
end;
$$;
grant execute on function admin_list_student_reflection_answers(uuid) to anon, authenticated;

create or replace function admin_delete_student_day_record(p_student_id uuid, p_day_id uuid)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_student_owner(p_student_id);
  delete from shooting_logs where shooting_logs.student_id = p_student_id and shooting_logs.day_id = p_day_id;
  delete from reflection_answers where reflection_answers.student_id = p_student_id and reflection_answers.day_id = p_day_id;
end;
$$;
grant execute on function admin_delete_student_day_record(uuid, uuid) to anon, authenticated;

create or replace function admin_reset_student_pin(p_student_id uuid, p_new_pin text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_student_owner(p_student_id);
  if p_new_pin !~ '^[0-9]{4}$' then
    raise exception 'PIN은 숫자 4자리로 입력해주세요';
  end if;
  update students set pin_hash = crypt(p_new_pin, gen_salt('bf')) where students.id = p_student_id;
end;
$$;
grant execute on function admin_reset_student_pin(uuid, text) to anon, authenticated;

-- ── 관리자: 일차를 다른 학급으로 복사 (읽어보기/배워보기/성찰 문항 포함) ──

create or replace function admin_copy_day(p_day_id uuid, p_target_class_id uuid, p_title text default null)
returns days
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_source days%rowtype;
  v_new days%rowtype;
  v_next_order int;
begin
  perform assert_day_owner(p_day_id);
  perform assert_class_owner(p_target_class_id);

  select * into v_source from days where days.id = p_day_id;

  select coalesce(max(order_index) + 1, 0) into v_next_order
  from days where days.class_id = p_target_class_id;

  insert into days (class_id, title, order_index, gem_url)
  values (p_target_class_id, coalesce(nullif(trim(p_title), ''), v_source.title), v_next_order, v_source.gem_url)
  returning * into v_new;

  insert into read_contents (day_id, title, category, image_urls, order_index, visible)
  select v_new.id, rc.title, rc.category, rc.image_urls, rc.order_index, rc.visible
  from read_contents rc where rc.day_id = p_day_id;

  insert into learn_contents (day_id, title, category, video_url, image_urls, description, order_index, visible)
  select v_new.id, lc.title, lc.category, lc.video_url, lc.image_urls, lc.description, lc.order_index, lc.visible
  from learn_contents lc where lc.day_id = p_day_id;

  insert into reflection_questions (day_id, question_text, activity_sheet_url, order_index, visible)
  select v_new.id, rq.question_text, rq.activity_sheet_url, rq.order_index, rq.visible
  from reflection_questions rq where rq.day_id = p_day_id;

  return v_new;
end;
$$;
grant execute on function admin_copy_day(uuid, uuid, text) to anon, authenticated;

-- ── 수행평가 채점 (과녁 구멍 통과/실패, 일차와 무관한 별도 기록) ──────

create table if not exists assessment_results (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  class_name text,
  student_name text,
  student_number text,
  passed boolean not null,
  detected_by text not null default 'auto' check (detected_by in ('auto', 'manual')),
  created_at timestamptz not null default now()
);
create index if not exists idx_assessment_results_student on assessment_results(student_id, created_at);
create index if not exists idx_assessment_results_class on assessment_results(class_id, created_at desc);

alter table assessment_results enable row level security;
-- 직접 select/insert/update/delete는 막고 전부 아래 security definer 함수로만 접근

create or replace function admin_add_assessment_result(p_student_id uuid, p_passed boolean, p_detected_by text default 'auto')
returns assessment_results
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_student students%rowtype;
  v_row assessment_results%rowtype;
begin
  perform assert_student_owner(p_student_id);
  select * into v_student from students where students.id = p_student_id;
  insert into assessment_results (student_id, class_id, class_name, student_name, student_number, passed, detected_by)
  values (
    p_student_id, v_student.class_id,
    (select name from classes where classes.id = v_student.class_id),
    v_student.name, v_student.student_number,
    p_passed, coalesce(nullif(trim(p_detected_by), ''), 'auto')
  )
  returning * into v_row;
  return v_row;
end;
$$;
grant execute on function admin_add_assessment_result(uuid, boolean, text) to anon, authenticated;

create or replace function admin_list_assessment_results(p_student_id uuid)
returns setof assessment_results
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_student_owner(p_student_id);
  return query select * from assessment_results where assessment_results.student_id = p_student_id order by created_at asc;
end;
$$;
grant execute on function admin_list_assessment_results(uuid) to anon, authenticated;

create or replace function admin_update_assessment_result(p_id uuid, p_passed boolean)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_student_id uuid;
begin
  select student_id into v_student_id from assessment_results where assessment_results.id = p_id;
  if v_student_id is null then
    raise exception '기록을 찾을 수 없어요';
  end if;
  perform assert_student_owner(v_student_id);
  update assessment_results set passed = p_passed, detected_by = 'manual' where assessment_results.id = p_id;
end;
$$;
grant execute on function admin_update_assessment_result(uuid, boolean) to anon, authenticated;

create or replace function admin_delete_assessment_result(p_id uuid)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_student_id uuid;
begin
  select student_id into v_student_id from assessment_results where assessment_results.id = p_id;
  if v_student_id is null then
    raise exception '기록을 찾을 수 없어요';
  end if;
  perform assert_student_owner(v_student_id);
  delete from assessment_results where assessment_results.id = p_id;
end;
$$;
grant execute on function admin_delete_assessment_result(uuid) to anon, authenticated;

create or replace function admin_summarize_assessment_results(p_class_id uuid)
returns table(student_id uuid, student_number text, student_name text, total_count int, pass_count int)
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_class_owner(p_class_id);
  return query
    select ar.student_id, ar.student_number, ar.student_name,
      count(*)::int as total_count,
      count(*) filter (where ar.passed)::int as pass_count
    from assessment_results ar
    where ar.class_id = p_class_id
    group by ar.student_id, ar.student_number, ar.student_name
    order by ar.student_number;
end;
$$;
grant execute on function admin_summarize_assessment_results(uuid) to anon, authenticated;

-- ── 수행평가 성적(정확도10 + 자세5 + 성찰5 = 20점, 학생당 1행 upsert) ──────

create table if not exists archery_grades (
  student_id uuid primary key references students(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  class_name text,
  student_name text,
  student_number text,
  hits int not null default 0 check (hits between 0 and 8),
  shots boolean[], -- 1~8번 화살의 명중(true)/불발(false). hits는 여기서 센 값
  acc_absent boolean not null default false,
  stance boolean not null default false,
  draw boolean not null default false,
  anchor boolean not null default false,
  pos_absent boolean not null default false,
  sincerity int not null default 0 check (sincerity in (0, 1, 2)),
  technique int not null default 0 check (technique in (0, 1, 2)),
  lifelink int not null default 0 check (lifelink in (0, 1, 2)),
  ref_absent boolean not null default false,
  accuracy_score int not null default 0,
  posture_score int not null default 0,
  reflection_score int not null default 0,
  total_score int not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists idx_archery_grades_class on archery_grades(class_id, student_number);
alter table archery_grades add column if not exists shots boolean[];

alter table archery_grades enable row level security;
-- 직접 select/insert/update/delete는 막고 전부 아래 security definer 함수로만 접근

-- 환산 규칙(SPEC.md)을 그대로 구현. 클라이언트(archeryScore.js)의 실시간 미리보기와
-- 똑같은 계산을 서버에서도 하도록 해서, 저장되는 점수는 항상 서버가 계산한 값만 쓴다
-- (클라이언트가 점수 필드를 직접 조작해서 보낼 수 없게).
-- p_shots(발별 명중/불발)가 오면 명중 발수는 서버가 거기서 직접 센다.
drop function if exists admin_upsert_archery_grade(uuid, int, boolean, boolean, boolean, boolean, boolean, int, int, int, boolean);
create or replace function admin_upsert_archery_grade(
  p_student_id uuid,
  p_hits int,
  p_acc_absent boolean,
  p_stance boolean,
  p_draw boolean,
  p_anchor boolean,
  p_pos_absent boolean,
  p_sincerity int,
  p_technique int,
  p_lifelink int,
  p_ref_absent boolean,
  p_shots boolean[] default null
)
returns archery_grades
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_student students%rowtype;
  v_hits int := p_hits;
  v_accuracy int;
  v_posture int;
  v_reflection int;
  v_g int;
  v_s int;
  v_row archery_grades%rowtype;
begin
  perform assert_student_owner(p_student_id);
  select * into v_student from students where students.id = p_student_id;

  if p_shots is not null then
    if coalesce(array_length(p_shots, 1), 0) <> 8 then
      raise exception '발별 기록은 8발이어야 해요';
    end if;
    select count(*) filter (where s) into v_hits from unnest(p_shots) as s;
  end if;

  if p_acc_absent then
    v_accuracy := 4;
  elsif v_hits >= 6 then
    v_accuracy := 10;
  elsif v_hits = 5 then
    v_accuracy := 9;
  elsif v_hits = 4 then
    v_accuracy := 8;
  elsif v_hits = 3 then
    v_accuracy := 7;
  elsif v_hits = 2 then
    v_accuracy := 6;
  else
    v_accuracy := 5;
  end if;

  if p_pos_absent then
    v_posture := 2;
  else
    v_g := (case when p_stance then 1 else 0 end) + (case when p_draw then 1 else 0 end) + (case when p_anchor then 1 else 0 end);
    if v_g = 3 then
      v_posture := 5;
    elsif v_g = 2 then
      v_posture := 4;
    else
      v_posture := 3;
    end if;
  end if;

  if p_ref_absent then
    v_reflection := 2;
  else
    v_s := coalesce(p_sincerity, 0) + coalesce(p_technique, 0) + coalesce(p_lifelink, 0);
    if v_s >= 5 then
      v_reflection := 5;
    elsif v_s >= 3 then
      v_reflection := 4;
    elsif v_s >= 1 then
      v_reflection := 3;
    else
      v_reflection := 2;
    end if;
  end if;

  insert into archery_grades (
    student_id, class_id, class_name, student_name, student_number,
    hits, shots, acc_absent, stance, draw, anchor, pos_absent,
    sincerity, technique, lifelink, ref_absent,
    accuracy_score, posture_score, reflection_score, total_score, updated_at
  ) values (
    p_student_id, v_student.class_id, (select name from classes where classes.id = v_student.class_id),
    v_student.name, v_student.student_number,
    v_hits, p_shots, p_acc_absent, p_stance, p_draw, p_anchor, p_pos_absent,
    coalesce(p_sincerity, 0), coalesce(p_technique, 0), coalesce(p_lifelink, 0), p_ref_absent,
    v_accuracy, v_posture, v_reflection, v_accuracy + v_posture + v_reflection, now()
  )
  on conflict (student_id) do update set
    class_id = excluded.class_id,
    class_name = excluded.class_name,
    student_name = excluded.student_name,
    student_number = excluded.student_number,
    hits = excluded.hits,
    shots = excluded.shots,
    acc_absent = excluded.acc_absent,
    stance = excluded.stance,
    draw = excluded.draw,
    anchor = excluded.anchor,
    pos_absent = excluded.pos_absent,
    sincerity = excluded.sincerity,
    technique = excluded.technique,
    lifelink = excluded.lifelink,
    ref_absent = excluded.ref_absent,
    accuracy_score = excluded.accuracy_score,
    posture_score = excluded.posture_score,
    reflection_score = excluded.reflection_score,
    total_score = excluded.total_score,
    updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;
grant execute on function admin_upsert_archery_grade(uuid, int, boolean, boolean, boolean, boolean, boolean, int, int, int, boolean, boolean[]) to anon, authenticated;

create or replace function admin_get_archery_grade(p_student_id uuid)
returns setof archery_grades
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_student_owner(p_student_id);
  return query select * from archery_grades where archery_grades.student_id = p_student_id;
end;
$$;
grant execute on function admin_get_archery_grade(uuid) to anon, authenticated;

create or replace function admin_list_archery_grades(p_class_id uuid)
returns setof archery_grades
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_class_owner(p_class_id);
  return query select * from archery_grades where archery_grades.class_id = p_class_id order by archery_grades.student_number;
end;
$$;
grant execute on function admin_list_archery_grades(uuid) to anon, authenticated;

-- ── 수행평가 영상 제출 (학생 폰 → 학급 담당 교사의 구글 드라이브) ──────
-- 영상 파일은 드라이브에, 제출 기록만 여기에. 드라이브 열쇠·제출 기록 쓰기는 엣지 함수
-- (supabase/functions/archery-drive, service role)만 한다. 학생이 다른 학생 이름으로 기록을
-- 남기지 못하게, 기록은 함수가 드라이브 파일의 주인(appProperties.student_id)을 확인한 뒤에만 넣는다.

create table if not exists teacher_drive (
  teacher_id uuid primary key references teachers(id) on delete cascade,
  refresh_token text,
  email text,
  root_folder_id text,
  connected boolean not null default false,
  oauth_nonce text,
  oauth_return_to text,
  oauth_expires_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table teacher_drive enable row level security;
-- 정책 없음 = 화면(anon/authenticated)에서는 못 읽음. 열쇠는 엣지 함수만 다룬다.

create table if not exists video_submissions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  class_name text,
  student_number text,
  student_name text,
  drive_file_id text not null unique,
  drive_link text,
  file_name text,
  size_bytes bigint,
  mime_type text,
  duration_sec int,
  created_at timestamptz not null default now()
);
create index if not exists idx_video_submissions_class on video_submissions(class_id, created_at desc);
create index if not exists idx_video_submissions_student on video_submissions(student_id, created_at desc);
alter table video_submissions enable row level security;
-- 영상 종류: posture(자세평가 영상) | record(기록 영상). 종류를 나누기 전에 낸 영상은 record 로 둔다.
alter table video_submissions add column if not exists kind text not null default 'record' check (kind in ('posture', 'record'));

-- 돌려주는 칸(kind)이 늘어서 create or replace 로는 못 바꿈 → 지우고 다시 만든다(인자는 그대로라 예전 화면도 그대로 동작).
drop function if exists my_video_submissions();
create or replace function my_video_submissions()
returns table(id uuid, kind text, file_name text, size_bytes bigint, duration_sec int, created_at timestamptz)
language sql security definer set search_path = public, extensions as $$
  select v.id, v.kind, v.file_name, v.size_bytes, v.duration_sec, v.created_at
  from video_submissions v
  join students s on s.id = v.student_id
  where s.auth_user_id = auth.uid()
  order by v.created_at desc;
$$;
grant execute on function my_video_submissions() to anon, authenticated;

create or replace function admin_list_video_submissions(p_class_id uuid)
returns setof video_submissions
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_class_owner(p_class_id);
  return query select * from video_submissions where video_submissions.class_id = p_class_id order by video_submissions.created_at desc;
end;
$$;
grant execute on function admin_list_video_submissions(uuid) to anon, authenticated;

-- 기록을 지우고 드라이브 파일 id를 돌려준다(브라우저가 그 파일을 드라이브 휴지통으로 보냄).
create or replace function admin_delete_video_submission(p_id uuid)
returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_row video_submissions%rowtype;
begin
  select * into v_row from video_submissions where video_submissions.id = p_id;
  if v_row.id is null then
    raise exception '영상 기록을 찾을 수 없어요';
  end if;
  perform assert_student_owner(v_row.student_id);
  delete from video_submissions where video_submissions.id = p_id;
  return v_row.drive_file_id;
end;
$$;
grant execute on function admin_delete_video_submission(uuid) to anon, authenticated;

-- ── 친구 폰으로 영상 내기 (명렬표에서 이름 골라 대신 제출) ──────────────
-- 누가(어느 학생 폰으로) 냈는지 남긴다. 기록은 여전히 엣지 함수만 넣고, 같은 반 친구만 고를 수 있다.
alter table video_submissions add column if not exists submitted_by uuid references students(id) on delete set null;
alter table video_submissions add column if not exists submitted_by_name text;

-- 우리 반 명렬표 + 종류별 가장 최근 제출 시각(영상 내용·링크는 안 보여 줌)
create or replace function my_class_video_roster()
returns table(student_id uuid, student_number text, name text, is_me boolean, posture_at timestamptz, record_at timestamptz)
language sql security definer set search_path = public, extensions as $$
  with me as (select s.id, s.class_id from students s where s.auth_user_id = auth.uid() limit 1)
  select s.id, s.student_number, s.name, s.id = me.id,
    (select max(v.created_at) from video_submissions v where v.student_id = s.id and v.kind = 'posture'),
    (select max(v.created_at) from video_submissions v where v.student_id = s.id and v.kind = 'record')
  from students s join me on s.class_id = me.class_id
  order by s.student_number, s.name;
$$;
grant execute on function my_class_video_roster() to anon, authenticated;

-- ── 로그인 없이 수행평가 영상 제출 (첫 화면 → 반 고르기 → 명렬표에서 이름) ─────────
-- 캐치볼 앱처럼 로그인 없이 명렬표에서 이름을 골라 낸다. 영상 파일·제출 기록은 여전히
-- 엣지 함수(service role)만 다루고, 학생은 그 반 명렬표에 있는 학생만 고를 수 있다.

-- 선생님이 명렬표를 미리 넣을 수 있게: 아직 로그인 안 한 학생은 PIN 이 비어 있다가
-- 처음 로그인할 때 그 PIN 으로 정해진다.
alter table students alter column pin_hash drop not null;

create or replace function student_login(p_class_code text, p_student_number text, p_name text, p_pin text)
returns table(id uuid, class_id uuid, student_number text, name text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_class classes%rowtype;
  v_student students%rowtype;
begin
  if p_pin !~ '^[0-9]{4}$' then
    raise exception 'PIN은 숫자 4자리로 입력해주세요';
  end if;
  select * into v_class from classes where classes.code = upper(trim(p_class_code));
  if not found then
    raise exception '학급 코드를 찾을 수 없어요';
  end if;

  select * into v_student from students
    where students.class_id = v_class.id
      and students.student_number = trim(p_student_number)
      and students.name = trim(p_name);

  if not found then
    insert into students (class_id, student_number, name, pin_hash, auth_user_id)
    values (v_class.id, trim(p_student_number), trim(p_name), crypt(p_pin, gen_salt('bf')), auth.uid())
    returning * into v_student;
  elsif v_student.pin_hash is null then
    -- 선생님이 명렬표로 넣어 둔 학생의 첫 로그인: 이 PIN 으로 정한다
    update students set pin_hash = crypt(p_pin, gen_salt('bf')), auth_user_id = auth.uid() where students.id = v_student.id;
  else
    if v_student.pin_hash <> crypt(p_pin, v_student.pin_hash) then
      raise exception 'PIN이 올바르지 않아요';
    end if;
    update students set auth_user_id = auth.uid() where students.id = v_student.id;
  end if;

  return query select v_student.id, v_student.class_id, v_student.student_number, v_student.name;
end;
$$;
grant execute on function student_login(text, text, text, text) to anon, authenticated;

-- 선생님: 명렬표 붙여 넣기. 한 줄에 "학번 이름"(탭·쉼표·공백 구분). 이미 있는 학생은 건너뜀.
create or replace function admin_add_students(p_class_id uuid, p_lines text)
returns int
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_line text;
  v_num text;
  v_name text;
  v_added int := 0;
begin
  perform assert_class_owner(p_class_id);
  foreach v_line in array regexp_split_to_array(coalesce(p_lines, ''), E'\\r?\\n') loop
    v_line := btrim(regexp_replace(v_line, E'[\\t,]+', ' ', 'g'));
    continue when v_line = '';
    v_num := split_part(v_line, ' ', 1);
    v_name := btrim(substr(v_line, length(v_num) + 1));
    continue when v_num !~ '^[0-9]{1,10}$' or v_name = '' or length(v_name) > 30;
    insert into students (class_id, student_number, name)
    values (p_class_id, v_num, v_name)
    on conflict (class_id, student_number, name) do nothing;
    if found then v_added := v_added + 1; end if;
  end loop;
  return v_added;
end;
$$;
grant execute on function admin_add_students(uuid, text) to anon, authenticated;

-- 첫 화면 "영상 제출": 영상을 받을 준비(드라이브 연결)가 된 선생님의 반만 보여 준다.
create or replace function public_video_classes()
returns table(class_id uuid, class_name text, teacher_name text)
language sql security definer set search_path = public, extensions as $$
  select c.id, c.name, t.username
  from classes c
  join teachers t on t.id = c.teacher_id
  join teacher_drive d on d.teacher_id = c.teacher_id and d.connected and d.refresh_token is not null
  where exists (select 1 from students s where s.class_id = c.id)
  order by c.name, t.username;
$$;
grant execute on function public_video_classes() to anon, authenticated;

-- 그 반 명렬표 + 종류별 가장 최근 제출 시각(영상 내용·링크는 안 보여 줌)
create or replace function public_class_roster(p_class_id uuid)
returns table(student_id uuid, student_number text, name text, posture_at timestamptz, record_at timestamptz)
language sql security definer set search_path = public, extensions as $$
  select s.id, s.student_number, s.name,
    (select max(v.created_at) from video_submissions v where v.student_id = s.id and v.kind = 'posture'),
    (select max(v.created_at) from video_submissions v where v.student_id = s.id and v.kind = 'record')
  from students s
  where s.class_id = p_class_id
  order by s.student_number, s.name;
$$;
grant execute on function public_class_roster(uuid) to anon, authenticated;

-- ── 같은 학생이 두 줄로 생긴 경우 합치기 (학번을 잘못 쳐서 로그인 → 새 학생 줄이 생김) ──────
-- p_from 의 기록·영상·채점을 p_into 로 옮기고 p_from 을 지운다. 같은 일차/문항 기록이 둘 다
-- 있으면 p_into 쪽을 남긴다. 이 폰의 로그인(auth_user_id)·PIN 도 비어 있으면 넘겨 받는다.
create or replace function admin_merge_students(p_from uuid, p_into uuid)
returns int
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_from students%rowtype;
  v_into students%rowtype;
  v_moved int := 0;
  n int;
begin
  if p_from = p_into then raise exception '같은 학생이에요'; end if;
  perform assert_student_owner(p_from);
  perform assert_student_owner(p_into);
  select * into v_from from students where id = p_from;
  select * into v_into from students where id = p_into;
  if v_from.class_id <> v_into.class_id then raise exception '같은 반 학생끼리만 합칠 수 있어요'; end if;

  update video_submissions set student_id = p_into, student_number = v_into.student_number, student_name = v_into.name where student_id = p_from;
  get diagnostics n = row_count; v_moved := v_moved + n;
  update video_submissions set submitted_by = p_into where submitted_by = p_from;
  update assessment_results set student_id = p_into where student_id = p_from;
  get diagnostics n = row_count; v_moved := v_moved + n;

  update shooting_logs l set student_id = p_into, student_number = v_into.student_number, student_name = v_into.name
    where l.student_id = p_from and not exists (select 1 from shooting_logs x where x.student_id = p_into and x.day_id = l.day_id);
  get diagnostics n = row_count; v_moved := v_moved + n;
  update reflections r set student_id = p_into, student_number = v_into.student_number, student_name = v_into.name
    where r.student_id = p_from and not exists (select 1 from reflections x where x.student_id = p_into and x.day_id = r.day_id);
  get diagnostics n = row_count; v_moved := v_moved + n;
  update reflection_answers a set student_id = p_into, student_number = v_into.student_number, student_name = v_into.name
    where a.student_id = p_from and not exists (select 1 from reflection_answers x where x.student_id = p_into and x.question_id = a.question_id);
  get diagnostics n = row_count; v_moved := v_moved + n;
  update archery_grades set student_id = p_into where student_id = p_from and not exists (select 1 from archery_grades where student_id = p_into);
  update equipment set student_id = p_into where student_id = p_from and not exists (select 1 from equipment where student_id = p_into);

  update students set
    auth_user_id = coalesce(v_into.auth_user_id, v_from.auth_user_id),
    pin_hash = coalesce(v_into.pin_hash, v_from.pin_hash)
  where id = p_into;
  delete from students where id = p_from; -- 남은(겹친) 기록은 함께 지워짐
  return v_moved;
end;
$$;
grant execute on function admin_merge_students(uuid, uuid) to anon, authenticated;

-- ── 명렬표로 반 명단 정리 (다른 반 코드로 로그인해 엉뚱한 반에 들어간 학생 등) ─────────
-- admin_merge_students 를 다시 만듦(시그니처 같음): 다른 반 사이에서도 합칠 수 있고(같은 선생님 반끼리),
-- 옮긴 기록의 반 정보도 into 학생 반으로 고친다.
create or replace function admin_merge_students(p_from uuid, p_into uuid)
returns int
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_from students%rowtype;
  v_into students%rowtype;
  v_cls classes%rowtype;
  v_moved int := 0;
  n int;
begin
  if p_from = p_into then raise exception '같은 학생이에요'; end if;
  perform assert_student_owner(p_from);
  perform assert_student_owner(p_into);
  select * into v_from from students where id = p_from;
  select * into v_into from students where id = p_into;
  select * into v_cls from classes where id = v_into.class_id;

  update video_submissions set student_id = p_into, student_number = v_into.student_number, student_name = v_into.name,
    class_id = v_cls.id, class_name = v_cls.name where student_id = p_from;
  get diagnostics n = row_count; v_moved := v_moved + n;
  update video_submissions set submitted_by = p_into where submitted_by = p_from;
  update assessment_results set student_id = p_into, class_id = v_cls.id, student_number = v_into.student_number, student_name = v_into.name where student_id = p_from;
  get diagnostics n = row_count; v_moved := v_moved + n;
  update shooting_logs l set student_id = p_into, class_id = v_cls.id, class_name = v_cls.name, student_number = v_into.student_number, student_name = v_into.name
    where l.student_id = p_from and not exists (select 1 from shooting_logs x where x.student_id = p_into and x.day_id = l.day_id);
  get diagnostics n = row_count; v_moved := v_moved + n;
  update reflections r set student_id = p_into, class_id = v_cls.id, class_name = v_cls.name, student_number = v_into.student_number, student_name = v_into.name
    where r.student_id = p_from and not exists (select 1 from reflections x where x.student_id = p_into and x.day_id = r.day_id);
  get diagnostics n = row_count; v_moved := v_moved + n;
  update reflection_answers a set student_id = p_into, class_id = v_cls.id, class_name = v_cls.name, student_number = v_into.student_number, student_name = v_into.name
    where a.student_id = p_from and not exists (select 1 from reflection_answers x where x.student_id = p_into and x.question_id = a.question_id);
  get diagnostics n = row_count; v_moved := v_moved + n;
  update archery_grades set student_id = p_into, class_id = v_cls.id, student_number = v_into.student_number, student_name = v_into.name
    where student_id = p_from and not exists (select 1 from archery_grades where student_id = p_into);
  update equipment set student_id = p_into where student_id = p_from and not exists (select 1 from equipment where student_id = p_into);

  update students set
    auth_user_id = coalesce(v_into.auth_user_id, v_from.auth_user_id),
    pin_hash = coalesce(v_into.pin_hash, v_from.pin_hash)
  where id = p_into;
  delete from students where id = p_from; -- 남은(겹친) 기록은 함께 지워짐
  return v_moved;
end;
$$;
grant execute on function admin_merge_students(uuid, uuid) to anon, authenticated;

-- 학생을 명렬표의 반·학번으로: 그 반에 같은 학번·이름 학생이 있으면 그 학생으로 합치고, 없으면 옮긴다.
create or replace function admin_move_student(p_student uuid, p_target_class uuid, p_number text)
returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_s students%rowtype;
  v_cls classes%rowtype;
  v_into uuid;
begin
  perform assert_student_owner(p_student);
  perform assert_class_owner(p_target_class);
  if coalesce(trim(p_number), '') !~ '^[0-9]{1,10}$' then raise exception '학번이 올바르지 않아요'; end if;
  select * into v_s from students where id = p_student;
  select * into v_cls from classes where id = p_target_class;
  select id into v_into from students
    where class_id = p_target_class and student_number = trim(p_number) and name = v_s.name and id <> p_student limit 1;
  if v_into is not null then
    perform admin_merge_students(p_student, v_into);
    return 'merged';
  end if;
  update students set class_id = p_target_class, student_number = trim(p_number) where id = p_student;
  update video_submissions set class_id = v_cls.id, class_name = v_cls.name, student_number = trim(p_number) where student_id = p_student;
  update assessment_results set class_id = v_cls.id, student_number = trim(p_number) where student_id = p_student;
  update shooting_logs set class_id = v_cls.id, class_name = v_cls.name, student_number = trim(p_number) where student_id = p_student;
  update reflections set class_id = v_cls.id, class_name = v_cls.name, student_number = trim(p_number) where student_id = p_student;
  update reflection_answers set class_id = v_cls.id, class_name = v_cls.name, student_number = trim(p_number) where student_id = p_student;
  update archery_grades set class_id = v_cls.id, student_number = trim(p_number) where student_id = p_student;
  return 'moved';
end;
$$;
grant execute on function admin_move_student(uuid, uuid, text) to anon, authenticated;

-- 명렬표에 없는 학생 지우기(기록·영상 기록도 함께 지워짐 — 드라이브 영상 파일은 남음)
create or replace function admin_delete_student(p_student uuid)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_student_owner(p_student);
  delete from students where id = p_student;
end;
$$;
grant execute on function admin_delete_student(uuid) to anon, authenticated;

-- 선생님 반 전체 학생 한 번에(명렬표 맞추기 화면용): 반·학번·이름 + 영상·기록 수
create or replace function admin_list_my_students()
returns table(student_id uuid, class_id uuid, class_name text, student_number text, name text, has_login boolean, video_count bigint, log_count bigint)
language sql security definer set search_path = public, extensions as $$
  select s.id, c.id, c.name, s.student_number, s.name, s.pin_hash is not null,
    (select count(*) from video_submissions v where v.student_id = s.id),
    (select count(*) from shooting_logs l where l.student_id = s.id)
  from students s
  join classes c on c.id = s.class_id
  join teachers t on t.id = c.teacher_id
  where t.auth_user_id = auth.uid()
  order by c.name, s.student_number, s.name;
$$;
grant execute on function admin_list_my_students() to anon, authenticated;

-- ── 채점 메모(선생님만 보는 학생별 메모, 점수와 따로 저장 → 메모만 써도 "채점함"이 되지 않음) ──
create table if not exists archery_grade_memos (
  student_id uuid primary key references students(id) on delete cascade,
  memo text not null default '',
  updated_at timestamptz not null default now()
);
alter table archery_grade_memos enable row level security;
-- 직접 접근은 막고 아래 함수로만

create or replace function admin_set_grade_memo(p_student_id uuid, p_memo text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_student_owner(p_student_id);
  if coalesce(btrim(p_memo), '') = '' then
    delete from archery_grade_memos where student_id = p_student_id;
  else
    insert into archery_grade_memos (student_id, memo, updated_at)
    values (p_student_id, left(p_memo, 2000), now())
    on conflict (student_id) do update set memo = excluded.memo, updated_at = now();
  end if;
end;
$$;
grant execute on function admin_set_grade_memo(uuid, text) to anon, authenticated;

create or replace function admin_list_grade_memos(p_class_id uuid)
returns table (student_id uuid, memo text, updated_at timestamptz)
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform assert_class_owner(p_class_id);
  return query
    select m.student_id, m.memo, m.updated_at
    from archery_grade_memos m join students s on s.id = m.student_id
    where s.class_id = p_class_id;
end;
$$;
grant execute on function admin_list_grade_memos(uuid) to anon, authenticated;

-- ── 평가한 영상 표시(선생님이 채점하면서 본 영상) ──
alter table video_submissions add column if not exists reviewed_at timestamptz;

create or replace function admin_mark_video_reviewed(p_id uuid, p_reviewed boolean default true)
returns timestamptz
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_row video_submissions%rowtype;
begin
  select * into v_row from video_submissions where video_submissions.id = p_id;
  if v_row.id is null then
    raise exception '영상 기록을 찾을 수 없어요';
  end if;
  perform assert_student_owner(v_row.student_id);
  update video_submissions
    set reviewed_at = case when p_reviewed then coalesce(v_row.reviewed_at, now()) else null end
    where video_submissions.id = p_id
    returning reviewed_at into v_row.reviewed_at;
  return v_row.reviewed_at;
end;
$$;
grant execute on function admin_mark_video_reviewed(uuid, boolean) to anon, authenticated;
