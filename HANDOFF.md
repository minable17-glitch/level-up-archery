# LEVEL-UP ARCHERY (양궁 성장일지) — 프로젝트 인수인계 문서

이 문서는 다른 AI 코딩 도구/세션이 처음부터 맥락을 파악할 수 있도록 작성된 인수인계 문서입니다.

## 1. 프로젝트 개요

- **무엇**: 중학교 체육(양궁) 수업용 웹앱. 학생이 (1) 활 번호를 적고 과녁에 맞은 자리를 기록하며(빨강·금색만 명중으로 집계, 탄착군에 따른 자동 피드백 포함), (2) 심리기술을 읽고·배우고·성찰 문항에 답하며, (3) 이 기록이 수행평가 자료로 축적되게 한다. (초기 버전엔 앱이 사이트(조준기) 세팅값을 어느 방향으로 옮길지 제안하는 "조준 보정 코치" 기능이 있었으나, 교사가 학생을 의도적으로 오조준시켜 스스로 물리적 사이트를 조정하게 하는 수업 방식이라 그 부분은 제거했다. 다만 탄착군을 보고 "다음엔 어느 방향으로 조준하라"/"자세를 점검하라" 정도의 가벼운 피드백은 다시 필요하다고 해서 별도 로직(`aimFeedback.js`)으로 다시 넣었다 — 아래 §5 참고.)
- **누구를 위해**: 비개발자 교사(minable17@gmail.com)가 실제 학급에서 운영할 예정. 학생은 모바일에서 주로 사용.
- **다른 프로젝트와의 관계**: 같은 교사가 운영하는 "새싹책방"(독서 챌린지 앱, `minable17-glitch/Mingit1` 저장소)이 별도로 있다. **처음에는 이 앱도 그 저장소의 브랜치 하나로 같이 만들었다가, GitHub Pages 배포 주소가 같은 저장소 안에서 서로 충돌하는 문제 때문에 이 저장소(`level-up-archery`)로 완전히 분리했다.** 그래서 코드 스타일/패턴이 그 저장소의 것과 많이 닮아 있다 (의도적으로 재사용함). **두 앱은 서로 다른 Supabase 프로젝트를 쓴다** — 절대 같은 Supabase 프로젝트/키를 공유하면 안 됨.
- **원본 기획서**: 교사가 제공한 구현 명세서(사용자 메시지)와, 같은 교사의 러닝 성찰일지 앱에서 얻은 교훈을 정리한 인수인계서(업로드 파일)를 함께 참고해서 만들었다. 명세서는 Google Apps Script 스택을 제안했지만, 실제로는 새싹책방에서 이미 검증된 **React + Vite + Supabase** 스택을 그대로 재사용했다 (같은 교사가 관리하기 쉽고, 이미 겪은 함정을 피할 수 있어서).

## 2. 기술 스택

```
React 19 + Vite 8, 단일 페이지 앱 (탭 전환은 JS state로 구현, 라우터 없음)
Supabase (Postgres + Auth) — 이 앱 전용 프로젝트를 새로 만들어야 함
vite-plugin-pwa (기존 새싹책방과 동일한 캐싱 전략 재사용)
```

인증 방식: 학생/교사 로그인 모두 내부적으로 Supabase **익명 인증**을 사용한다 (`ensureFreshAnonSession()` → signOut 후 signInAnonymously). 실제 신원 확인은 SECURITY DEFINER RPC 함수 안에서 `crypt()`/`gen_salt('bf')`로 해시된 PIN(학생)/관리자 코드(교사)를 검증한다. 이메일 인증은 전혀 쓰지 않는다.

### 환경변수

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

`.env.example` 참고. 로컬 개발 시 `.env`로 복사해서 채운다 (`.gitignore`에 이미 등록됨).

### 배포

`.github/workflows/deploy.yml`이 `main` 브랜치 push 시 GitHub Pages로 빌드/배포한다. publishable(anon) key는 공개해도 안전한 값이라 워크플로 파일에 직접 넣어뒀다 (Secrets 등록 불필요). 배포 주소: **https://minable17-glitch.github.io/level-up-archery/**

저장소를 처음 만들면 GitHub Pages 소스를 "GitHub Actions"로 설정해야 할 수 있다 (Settings → Pages → Build and deployment → Source). 새 저장소의 `github-pages` 배포 환경(Settings → Environments)에 브랜치 제한이 걸려있으면 배포가 원인 불명으로 실패하니, 실패하면 이것부터 확인할 것 (새싹책방 저장소에서 실제로 겪은 문제였다).

## 3. 화면 구조

**v3: "일차(day)" 구조.** 학급 안에 여러 "일차"가 있고, 읽어보기/배워보기/성찰 문항과 학생의 기록은 전부 특정 일차에 속한다(러닝 성찰일지 앱의 classes → days → day_questions/records 구조를 그대로 따름). 학생은 먼저 일차를 고른 뒤, 그 일차 안에서 STEP1~4를 진행한다.

```
RoleGate   "역할을 선택하세요" — 학생으로 로그인 / 선생님으로 로그인
  ├ 학생으로 로그인
  │  StudentLoginGate   학급 코드 + 학번 + 이름 + PIN(4자리) 로그인 (최초 로그인 = 자동 등록)
  │    └ 하단 탭 2개 — 일차 / 내 기록 ("내 장비" 탭은 삭제됨)
  │        일차       DayList(일차 목록) → 일차 선택 → DayView, 안에 STEP 1~4 pill 네비게이션
  │                      STEP 1 읽어보기   이미지 콘텐츠 카드 목록 → 상세(이미지 세로 스크롤)
  │                      STEP 2 배워보기   영상(유튜브 embed/직접 재생) + 이미지 + 설명, 박스 호흡 타이머 포함
  │                      STEP 3 기록하기   활 번호를 이 화면에서 직접 입력 + 과녁 탭 마커 기록(최대 50발,
  │                                        빨강·금색만 명중) + "빗나간 화살 수" 스테퍼로 총 발수/명중 집계 +
  │                                        탄착군 기반 조준/자세 피드백
  │                      STEP 4 성찰하기   교사가 만든 성찰 문항에 답변만 (일차당 1건 업서트)
  │        내 기록     MyRecordsTab — 지금까지의 모든 일차를 나열하며 일차별 기록 요약(총발수/명중)과
  │                    내가 쓴 성찰 문항 답변을 한 번에 모아볼 수 있는 화면 (읽기 전용)
  └ 선생님으로 로그인 → AdminTab
       AuthScreen       아이디/비밀번호 로그인, 계정 만들기, 아이디 찾기(이메일), 비밀번호 찾기(아이디+이메일)
       ClassPicker      로그인한 교사가 만든 학급 목록 + 새 학급 만들기 (교사 1명이 여러 학급 가능)
       학급 선택 후     2개 서브탭 — 학생·기록 / 일차 관리
                        일차 관리(AdminDayManager) = 일차 목록(추가·수정·삭제) → 일차 선택 →
                          STEP 1 읽어보기 / STEP 2 배워보기 / STEP 4 성찰 문항 CRUD
                        헤더에서 학급 코드도 직접 수정 가능
```

학생 화면 상단에도 작은 "관리자" 버튼이 있어서 로그아웃 없이 바로 관리자 화면으로 전환할 수 있다(같은 기기를 교사가 테스트할 때 편하도록).

## 4. 파일 지도

```
src/
  App.jsx                     세션 상태 + 하단 탭(일차/내 기록) 네비게이션 셸 ("내 장비" 탭은 삭제됨)
  index.css                   디자인 토큰(CSS 변수) + 유틸리티 클래스 (인라인 스타일 대신 클래스 사용)
  lib/
    supabaseClient.js         Supabase 클라이언트 (그대로 재사용 가능한 범용 코드)
    date.js                   KST 날짜 유틸 (그대로 재사용 가능한 범용 코드)
    session.js                localStorage 학생 세션 + 저장된 학급 코드
    api.js                    모든 Supabase RPC 호출 래퍼
    media.js                   유튜브 URL → embed 변환, 쉼표구분 URL 파싱
    upload.js                  Supabase Storage(`content-uploads` 버킷)로 이미지/영상 파일 업로드 후 공개 URL 반환
    aimFeedback.js              명중 판정 반지름(HIT_RADIUS)과 탄착군 기반 조준/자세 피드백 로직 (순수 함수, 아래 §5 참고)
    offlineCache.js              cachedFetch(key, fetchFn) — 목록성 조회(일차 목록/읽어보기·배워보기 자료/성찰 문항) 결과를 localStorage에 남겨뒀다가, 네트워크 요청이 실패하면(오프라인) 그 캐시로 대체
    offlineQueue.js               markPending/attemptSync/flushAll/startAutoFlush — 기록하기·성찰하기 저장을 항상 먼저 localStorage 큐에 남기고 서버 저장을 시도, 실패(오프라인)하면 큐에 남겨뒀다가 'online' 이벤트·주기적 재시도로 자동 재전송
    useOnlineStatus.js            navigator.onLine + online/offline 이벤트를 구독하는 훅. RecordTab/ReflectTab의 오프라인 배너에 사용
  components/
    RoleGate.jsx                 첫 화면 역할 선택(학생/선생님)
    StudentLoginGate.jsx
    DayList.jsx                  학생용 일차 목록 (classId → 일차 카드 리스트, 로그인 직후 바로 보임)
    DayView.jsx                  학생용 일차 상세: STEP1~4 pill 네비게이션 + Read/Learn/Record/ReflectTab을 dayId로 렌더
    MyRecordsTab.jsx             "내 기록" 탭: classId의 모든 일차를 `<details>`로 접어서 나열(일차가 많아지면 전부 펼쳐진 채로 한없이 길어지던 문제 — 아래 §10 참고). 기본은 제일 최근 일차만 펼쳐져 있고, 접힌 상태에서도 명중 발수·답변 완료 개수가 요약 태그로 보임. 펼치면 성찰 문항+내 답변 표시(읽기 전용, 새 API 없이 기존 per-day 엔드포인트를 일차 수만큼 병렬 호출)
    ReadTab.jsx / LearnTab.jsx    dayId prop 기준으로 콘텐츠 조회 (이전엔 classId 기준)
    TargetFace.jsx               과녁 SVG스러운 원형 탭 UI (실제로는 절대위치 div 레이어), MAX_MARKERS=50. 마커는 pointer-events:none이라 탭해도 지워지지 않음 — 삭제는 RecordTab의 "마지막 취소"/"전체 지우기" 버튼으로만 가능. 명중(빨강·금색, HIT_RADIUS 이내)은 초록 ●, 그 외(과녁엔 맞았지만 비명중)는 흐린 ✕로 표시
    RecordTab.jsx                 기록하기 화면 본체 (dayId prop, 활 번호를 이 화면에서 직접 입력, 장비 등록 개념 없음, 명중 마커 + "빗나간 화살 수" 스테퍼로 총 발수/명중 집계, 탄착군 기반 조준/자세 피드백(aimFeedback.js) 표시, 일차당 1건 업서트). 변경사항이 있으면 800ms 디바운스로 자동 저장하고, 컴포넌트가 언마운트될 때(STEP 전환·일차 목록으로 나가기 등) 저장 대기 중이던 값을 즉시 flush함
    BoxBreathing.jsx              박스 호흡(4-4-4-4) 타이머 위젯
    PostureCheck.jsx              "내 자세 평가해보기" — 배워보기 화면에서 진입. 학생이 옆모습 사진을 찍으면 기기(브라우저) 안에서 MediaPipe Pose Landmarker(@mediapipe/tasks-vision)로 포즈를 추출해 발 간격/뻗은 팔 펴짐/당기는 팔 팔꿈치 높이/상체 기울기/머리 위치 5가지를 체크해서 보여줌. 사진은 서버로 전송·저장되지 않음(완전 클라이언트 사이드). 아래 §9 참고
    ReflectTab.jsx                 dayId prop 기준, 교사 문항 답변만 (일차당 1건 업서트). RecordTab과 같은 방식으로 문항별 답변을 800ms 디바운스 자동 저장 + 언마운트 시 즉시 flush
    AdminTab.jsx                  교사 계정 로그인/가입/찾기(AuthScreen) + 학급 선택(ClassPicker) + 서브탭 셸(학생·기록/일차 관리)
    AdminDayManager.jsx           일차 목록 CRUD → 일차 선택 시 STEP1/2/4 콘텐츠 편집 UI를 감싸서 보여줌. 일차별 "다른 반에 복사" 버튼(교사의 다른 학급 목록 중 골라서 admin_copy_day 호출, 읽어보기/배워보기/성찰 문항까지 통째로 복사). 일차 수정 폼에 구글 Gem 링크 입력란(선택) — 아래 참고. 일차 상세 화면 맨 위 "학생 화면으로 미리보기" 버튼 → DayPreview로 전환(아래 참고)
    DayPreview.jsx                교사가 특정 일차를 학생이 보는 화면 그대로 미리보는 컴포넌트. ReadTab/LearnTab/RecordTab/ReflectTab을 학생 화면과 똑같이 재사용(그래서 자세 평가·Gem 버튼도 자동으로 같이 보임). STEP3/4는 저장 RPC가 로그인한 학생 본인 것만 저장하게 돼 있어 교사 계정으로는 저장이 안 되므로, 그 두 단계에서는 "미리보기라 저장 안 됨" 안내 배너를 보여줌 — 아래 §11 참고
    icons.jsx                     이모지 대신 쓰는 선 아이콘(line icon) 모음. stroke=currentColor라 글자색이 바뀌면 같이 바뀜(러닝 성찰일지 앱 EventBottomNav.tsx 방식 참고). 하단 탭·브랜드 헤더·목록 행 chevron·배워보기 CTA에 사용
    AdminContentEditor.jsx        읽어보기/배워보기 콘텐츠 CRUD (kind prop으로 공용화, dayId 기준)
    AdminReflectionEditor.jsx     성찰 문항 CRUD (일차별로 교사가 자유롭게 문항 추가/수정/삭제, dayId 기준)
    AdminRecords.jsx              🏆 명중 랭킹(TOP 20, 학급 내 모든 일차 명중 발수 합산, 새 RPC 없이 이미 불러온 슈팅 기록을 클라이언트에서 집계) + 학급 전체 슈팅기록/성찰기록 요약 표 + 학생 명단(이름 클릭 시 AdminStudentDetail로 드릴다운)
    AdminStudentDetail.jsx        특정 학생의 기록을 일차별로 묶어 보여줌(슈팅 기록 + 성찰 답변), 일차별 "기록 삭제" 버튼, 비밀번호(PIN) 재설정 폼

supabase/schema.sql            전체 스키마 + RPC 함수 (Supabase SQL Editor에서 실행)
```

## 5. 명중 판정 + 탄착군 피드백 로직 (`src/lib/aimFeedback.js`)

- 최초엔 사이트(조준기) 세팅값을 어느 방향으로 옮길지 제안하는 "조준 보정 코치"(`src/lib/aimCoach.js`)가 있었는데, 학생을 의도적으로 오조준시켜 스스로 물리적 사이트를 조정하게 하는 수업 방식이라 **완전히 삭제**했었다. 그 다음에 "명중 판정을 빨강·금색 안쪽으로만 제한하고, 탄착군을 보고 조준 방향/자세 피드백을 달라"는 요청이 들어와서, **사이트 세팅과 무관한 훨씬 가벼운 형태로 다시 만들었다** — `aimCoach.js`(삭제됨, 사이트 값 입력·저장까지 다루던 구버전)와는 별개의 새 파일 `aimFeedback.js`다.
- **명중(명중 수) 판정**: 과녁 중심에서 반지름의 `HIT_RADIUS = 0.4` 이내(빨강+금색 영역)에 탭한 것만 "명중"으로 집계한다. `TargetFace.jsx`에서 각 마커의 중심 거리를 계산해 그 안쪽이면 초록 `●`(hit), 바깥쪽(흰색/검정/파랑 영역, 과녁에는 맞았지만 명중은 아님)이면 흐린 흰색 `✕`(non-hit)로 다르게 표시한다. `RecordTab`은 `hitCount = markers.filter(안쪽).length`를 계산해서 저장한다(더 이상 `markers.length` 전체가 아님).
- **다음 조준 지점 표시(참고용)**: 탄착군이 잘 모였는데 중앙에서 벗어난 경우(`kind: 'warn'`, offset 케이스), `computeAimFeedback`이 탄착군 중심을 과녁 중심 기준으로 대칭 이동한 좌표를 `suggestedAimPoint`로 함께 반환한다. `TargetFace`가 그 위치에 파란 `◎`를 펄스 애니메이션으로 표시해서 "대략 이 방향으로 조준해보라"는 시각적 힌트를 준다(탄착군이 흩어진 경우·잘 모인 경우엔 `suggestedAimPoint`가 `null`이라 표시 안 됨).
- **탄착군 피드백**: 명중 여부와 무관하게 **과녁에 맞은 모든 마커**(non-hit 포함)의 평균 좌표(탄착군 중심)와 평균 퍼짐(각 마커의 중심으로부터 거리 평균)을 계산한다.
  - 마커 3발 미만 → "더 쏴야 피드백 가능" 안내.
  - 퍼짐이 넓으면(`GROUP_SPREAD_THRESHOLD=0.35` 초과) → 방향 안내 대신 **자세 피드백**("탄착군이 고르게 모이지 않았어요... 자세 문제일 수 있어요").
  - 퍼짐은 좁은데(잘 모였는데) 중심이 과녁 중심에서 `CENTER_OFFSET_THRESHOLD=0.15` 넘게 벗어났으면 → **반대 방향으로 조준하라는 안내**(탄착군이 위로 몰렸으면 "아래로 조준", 오른쪽으로 몰렸으면 "왼쪽으로 조준" 등 — 사이트를 옮기라는 게 아니라 다음 발의 조준점 자체를 그렇게 잡으라는 의미라 방향이 이전 sight-coach 로직과 반대다).
  - 잘 모였고 중심도 맞으면 → "잘하고 있어요" 긍정 피드백.
  - `RecordTab`의 `.advice-box`(`pending`/`good`/`warn` 클래스, `index.css`에 이미 있던 스타일 재사용)에 표시된다.
- `save_shooting_log` RPC는 하위 호환을 위해 `p_group_center_x/y`, `p_aim_advice`, `p_sight_before/after` 파라미터를 여전히 받지만, 프런트엔드는 전부 `null`을 보낸다(탄착군 피드백은 매번 클라이언트에서 실시간 계산하고 DB에는 저장하지 않음).

## 6. DB 스키마 요약 (`supabase/schema.sql`)

| 테이블 | 용도 |
|---|---|
| `teachers` | 교사 계정: 아이디(unique)+비밀번호 해시+이메일, `auth_user_id`로 현재 익명 세션과 연결 |
| `classes` | 학급 이름, 학급 코드(학생용), `teacher_id`로 소유 교사 연결 |
| `students` | 학번+이름+PIN해시, `auth_user_id`로 현재 익명 세션과 연결 |
| `equipment` | **더 이상 프런트엔드에서 쓰지 않음** — "내 장비" 탭을 통째로 없앴다. 테이블/`save_equipment`/`get_my_equipment` RPC는 DB에 남아있지만(호출하는 코드 없음, 데이터 손실 없이 안전하게 방치) 활 번호는 이제 `shooting_logs.bow_number`에 기록 시점마다 직접 입력됨 |
| `days` | **(v3 신규)** 학급 안의 "일차". `class_id` 소유, `order_index`로 정렬, `title` |
| `read_contents` / `learn_contents` | 교사가 등록하는 콘텐츠. **(v3) `day_id` 소유로 변경**(이전엔 `class_id`). 이미지 URL은 쉼표로 여러 개, 학생에게는 `visible=true`만 노출 |
| `shooting_logs` | 학생당 일차 1건(`unique(student_id, day_id)`) 탄착 마커·명중수(`hit_count`)·빗나간 화살 수(`miss_count`, 신규). 총 발수는 `hit_count + miss_count`로 계산. `group_center_x/y`/`aim_advice`/`sight_before`/`sight_after` 컬럼은 남아있지만 조준 보정 코치 제거 이후 항상 null. `day_title` 등 조회 편의용 비정규화 컬럼 포함 |
| `reflections` | 학생당 일차 1건(`unique(student_id, day_id)`). `used_skills`/`short_note` 컬럼은 남아있지만 학생 화면에서 UI가 빠져서 항상 빈 값(`{}`/null)으로 저장됨 — 이 행 자체는 성찰 문항 답변을 관리자 화면에 묶어 보여주기 위한 뼈대로 계속 저장됨 |
| `reflection_questions` | 교사가 **일차별로** 만드는 성찰 문항 (러닝앱의 day_questions 대응, **v3에서 `class_id`→`day_id` 소유로 변경**) |
| `reflection_answers` | 학생별·문항별 답변 (`unique(student_id, question_id)`, **v3에서 `log_date` 제거** — 문항 자체가 일차에 속하므로 날짜가 불필요해짐) |

**보안 설계**: 모든 테이블에 RLS를 켜두고, `days`/`read_contents`/`learn_contents`/`reflection_questions`의 "select만 허용"(콘텐츠 조회용) 정책 외에는 **직접 테이블 접근을 전부 막는다**. 모든 읽기/쓰기는 SECURITY DEFINER RPC 함수를 통해서만 하고, 함수 내부에서 `auth.uid()`로 신원(학생 또는 교사)을 확인한다. 관리자 함수들은 `assert_class_owner(p_class_id)`(학급 단위), `assert_day_owner(p_day_id)`(일차 단위, 내부적으로 `days.class_id`를 거쳐 교사 소유를 확인), 또는 `assert_student_owner(p_student_id)`(학생 단위, `students.class_id`를 거쳐 확인)로 권한을 확인한다. 이 패턴(익명 인증 + SECURITY DEFINER RPC + RLS)은 새싹책방 앱에서 실제로 검증된 방식을 그대로 따른 것이다.

**관리자: 학생별 기록 조회·삭제·PIN 재설정**: `AdminRecords`의 학생 명단에서 이름을 누르면 `AdminStudentDetail`로 드릴다운되어, 그 학생의 기록을 **일차별로 묶어서** 보여준다(슈팅 기록 + 그 일차의 성찰 문항 답변). 관련 RPC: `admin_list_student_shooting_logs(p_student_id)`, `admin_list_student_reflection_answers(p_student_id)`(reflection_answers를 days/reflection_questions와 조인해 day_title·question_text까지 한 번에 반환), `admin_delete_student_day_record(p_student_id, p_day_id)`(그 학생의 그 일차 슈팅 기록 + 성찰 답변을 한 번에 삭제 — 행 단위가 아니라 "일차 단위" 삭제), `admin_reset_student_pin(p_student_id, p_new_pin)`(학생이 PIN을 잊어버렸을 때 교사가 4자리 숫자로 재설정). 전부 `assert_student_owner`로 권한 확인.

**v3 마이그레이션 주의**: `read_contents`/`learn_contents`/`reflection_questions`/`shooting_logs`/`reflections`/`reflection_answers` 6개 테이블은 구조가 바뀌어 `schema.sql`이 `DROP TABLE ... CASCADE` 후 재생성한다(당시 실제 콘텐츠·기록 데이터가 없어서 안전하게 내린 선택). `teachers`/`classes`/`students`/`equipment`는 그대로 유지된다. 이미 콘텐츠·기록을 입력한 뒤에 이 SQL을 다시 실행하면 그 데이터는 사라지니 주의할 것.

**교사 계정 (v2, 최초 버전의 "학급코드+관리자코드" 방식에서 교체됨)**: 아이디+비밀번호 계정 시스템. 교사 1명이 여러 학급을 만들 수 있고, 로그인 후 `ClassPicker`에서 관리할 학급을 고른다. "아이디 찾기"/"비밀번호 찾기"는 **이메일 발송 인프라가 없어서** 실제 이메일을 보내지 않고, 가입 시 등록한 이메일이 일치하면 그 자리에서 바로 아이디를 보여주거나 새 비밀번호를 설정하게 해준다 — 진짜 이메일 인증 루프는 아니지만, 학교 내부용 저위험 도구라 이 정도면 충분하다고 판단했다. 나중에 진짜 이메일을 보내고 싶으면 러닝 앱 인수인계서에서 설명한 `supabase.functions.invoke('send-password-reset')` 패턴(Supabase Edge Function + 이메일 서비스)을 참고할 것.

## 7. 배포 상태 & 아직 안 한 것

- **Supabase 프로젝트**: 만들어졌다. 프로젝트명 `level-up-archery`, 프로젝트 ref `uufwydjebpxydyjjseix` (`minable17` 계정, 새싹책방과는 별개의 Supabase 계정 — Free 플랜 "계정당 프로젝트 2개" 제한 때문에 새 계정으로 만들었다). Anonymous Sign-Ins도 켜져 있다. `supabase/schema.sql`은 안전하게 재실행 가능하게 작성되어 있으니(IF EXISTS 가드), 스키마를 더 바꾸면 SQL Editor에서 전체 파일을 다시 실행하면 된다.
- **배포**: `.github/workflows/deploy.yml`이 `main` push마다 GitHub Pages로 빌드/배포한다. 배포 주소: **https://minable17-glitch.github.io/level-up-archery/**
  - 이 앱은 원래 `minable17-glitch/Mingit1` 저장소의 브랜치 하나로 시작했는데, 그 저장소가 이미 새싹책방의 GitHub Pages 사이트로 쓰이고 있어서 같은 주소를 두고 배포가 서로 덮어쓰는 문제가 있었다. 그래서 이 저장소로 통째로 옮겼다 — 지금은 완전히 독립된 배포 주소를 쓴다.
  - Mingit1 저장소 쪽에는 더 이상 양궁 앱 배포 워크플로가 없어야 한다(옮기면서 지웠음). 혹시 다시 생기면 똑같은 충돌이 날 수 있으니 주의.
- **앱 아이콘**: ~~새싹책방 아이콘이 남아있던 문제~~ 해결됨. `public/icon-192.png`/`icon-512.png`를 `favicon.svg`와 똑같은 과녁 색(흰색/검정/파랑/빨강/금색, 과녁면 TargetFace.jsx의 RINGS 색과 동일)으로 새로 그려서 교체했다(PIL로 생성, 사과 터치 아이콘도 `index.html`에서 이미 `icon-192.png`를 쓰고 있어 자동으로 같이 바뀜).
- **콘텐츠 업로드**: 읽어보기/배워보기 이미지·영상, 성찰 문항의 참고 이미지는 이제 관리자 화면에서 **파일을 직접 선택해서 업로드**할 수 있다(Supabase Storage `content-uploads` 버킷, 공개 읽기 + 교사만 업로드 가능한 RLS 정책). URL을 직접 붙여넣는 방식도 여전히 지원한다(유튜브 링크 등). 버킷/정책은 `schema.sql` 맨 아래에 포함되어 있다.
- **성장 그래프**: `getMyShootingHistory()`로 최근 기록을 가져오는 API는 만들어뒀고 `RecordTab`에서 간단한 리스트로만 보여준다. "성장" 느낌을 살리려면 `/my-records` 스타일의 꺾은선 그래프를 추가하면 좋다(러닝 앱 인수인계서 §8의 제안과 동일한 방향).
- **사진 증빙/AI 자동인식**: 이번 구현에는 포함하지 않았다. 필요해지면 러닝 앱 인수인계서 §6-6(구글 드라이브 업로드), §6-7(AI는 항상 선택지)의 패턴을 참고할 것.
- **관리자 학생 삭제/PIN 초기화**: 명세서에 명시되지 않아 이번 버전에는 없다. 필요하면 새싹책방의 `teacher_delete_student`, `teacher_reset_student_pin` RPC 패턴을 그대로 가져오면 된다.
- **진짜 이메일 발송**: 위 §6 참고 — 아이디/비밀번호 찾기가 지금은 이메일을 안 보내고 화면에 바로 보여주는 방식이다.
- **자동 저장 + 오프라인 지원 (RecordTab/ReflectTab)**: 변경이 생기면 항상 먼저 `offlineQueue.markPending()`으로 localStorage에 즉시 기록해두고(오프라인이어도 안전), 800ms 디바운스 뒤 서버 저장을 시도한다(`attemptSync`). 서버 저장이 성공하면 큐에서 지우고, 실패(오프라인 등)하면 큐에 남겨둔 채로 `window`의 `online` 이벤트나 8초 주기 재시도에서 자동으로 다시 시도한다(`startAutoFlush`, App.jsx에서 앱 시작 시 1회 등록). 화면을 나갈 때(STEP 전환, 일차 목록으로 나가기 등 컴포넌트 언마운트)도 대기 중인 저장을 즉시 한 번 더 시도한다. 화면에 다시 들어오면(같은 화면 재마운트든, 완전히 새로고침이든) localStorage에 아직 서버로 못 보낸 값이 있으면 서버 값보다 그걸 우선해서 보여준다 — 오프라인 중에 쓴 내용이 그대로 이어진다.
  - 성찰 문항 목록(`listReflectionQuestions`)·읽어보기/배워보기 자료(`listReadContents`/`listLearnContents`)·일차 목록(`listDays`)은 `offlineCache.cachedFetch()`로 감싸 마지막으로 성공한 응답을 localStorage에 캐싱해둔다. 오프라인이라 이 조회들이 실패하면 캐시를 대신 보여줘서, 한 번이라도 열어본 화면은 오프라인에서도 계속 이어서 쓸 수 있다. (처음부터 한 번도 안 연결된 상태로 새 일차에 처음 들어가는 경우는 지원 대상이 아님 — 그 일차의 문항/자료를 아직 받아온 적이 없어서.)
  - 브라우저 탭을 강제로 닫거나 기기 전원이 꺼지는 등 JS 실행이 즉시 중단되는 극단적인 경우엔 마지막 변경 후 800ms 이내의 아주 짧은 구간만 로컬 큐에 남고 화면에 반영은 안 됐을 수 있지만, 다음에 그 기기로 다시 열면 큐에 남아있던 값이 그대로 이어진다. `navigator.sendBeacon`은 Supabase 인증 헤더를 실어보낼 수 없어 쓰지 않았다.
- **일차별 구글 Gem 링크 (배워보기)**: `days` 테이블에 `gem_url text` (nullable) 컬럼을 추가했다. 교사가 일차 관리 → 해당 일차 "수정"에서 입력/수정하면(`admin_update_day`에 `p_gem_url` 파라미터 추가, `admin_create_day`도 동일) 학생 화면의 STEP 2 배워보기 상단에 "✨ AI 코치와 대화하기" 버튼이 새 탭으로 뜬다(`LearnTab`이 `gemUrl` prop을 받아 비어있으면 버튼 자체를 숨김). `admin_copy_day`로 다른 반에 일차를 복사할 때도 Gem 링크가 함께 복사된다. Gem 링크 자체는 임베드되는 게 아니라 Gemini 앱으로 새 탭 이동하는 외부 링크일 뿐이다(Gem은 API/임베드를 공식 지원하지 않음).

## 8. 스모크 테스트 이력

`npm run build`, `npm run lint` 통과 확인. Playwright로 (구버전 기준) 역할 선택 화면·학생 로그인·학생 5개 탭·과녁 탭 마커 찍기→저장(조준 보정 문구 포함)·교사 로그인/가입/아이디찾기/비밀번호찾기 화면·학급 선택(ClassPicker)·학급 관리 서브탭까지 목(mock) Supabase 응답으로 콘솔 에러 없이 동작하는 것을 확인했다. **v3(일차 구조) 이후에는** 학생 플로우(학생 로그인 → 일차 탭 → 일차 목록 → 일차 선택 → STEP1~4 전환 → 일차 목록으로 돌아가기)와 관리자 플로우(교사 로그인 → 학급 선택 → 일차 관리 탭 → 새 일차 추가 → 일차 선택 → STEP1/2/4 콘텐츠 편집 화면 진입)를 각각 목 Supabase 응답으로 다시 확인했고 콘솔 에러 없음. GitHub Actions 빌드+배포도 실제로 성공해서 라이브 URL에 올라가 있다 (§7 참고). 다만 실제 Supabase 프로젝트에 대고 진짜 로그인/회원가입까지 이 세션의 샌드박스에서 직접 눌러보지는 못했다 — 샌드박스의 아웃바운드 네트워크 정책이 임의의 외부 도메인(발급받은 Supabase 프로젝트 서브도메인 포함)을 막고 있기 때문. 실제 브라우저(교사/학생 기기)에서는 문제 없이 접속된다.

**아직 사용자가 확인해주지 않은 부분**: v2(교사 계정 시스템 전환) 때 "column reference username is ambiguous" 오류가 있었고, 수정 SQL을 재실행하라고 안내한 뒤 사용자가 "함"이라고만 답해서 실제로 계정 만들기가 성공했는지 최종 확인을 못 받았다. v3 SQL을 실행하면서 계정 만들기/로그인부터 다시 한 번 정상 동작하는지 확인해보는 게 좋다.

## 9. 자체 자세 평가 도구 (`PostureCheck.jsx` / `postureAngles.js` / `poseModel.js`)

교사가 외부 AI(구글 Gem)에 의존하지 않고 자체적으로 자세를 점검할 수 있게 해달라고 해서, Google의 **MediaPipe Pose Landmarker**(`@mediapipe/tasks-vision`)를 학생 브라우저 안에서 직접 돌리는 방식으로 구현했다. 서버/DB 변경 없음 — 전부 클라이언트 사이드.

- **플로우(실시간 카메라, 기본)**: 학생이 배워보기(STEP 2)에서 "📸 내 자세 평가해보기" → 기본은 "실시간 카메라" 모드. `getUserMedia()`로 카메라를 켜고(기본 후면 카메라, "카메라 전환" 버튼으로 전/후면 전환) `poseModel.js`의 `loadPoseLandmarkerForVideo()`(`runningMode: 'VIDEO'`)로 `PoseLandmarker`를 1회 생성 → `requestAnimationFrame` 루프에서 매 프레임 `detectForVideo()`로 포즈를 뽑아 캔버스에 영상+스켈레톤(선+점)을 그리고, 체크리스트는 300ms마다(매 프레임 state를 갱신하면 너무 자주 리렌더돼서) `postureAngles.js`의 `evaluatePosture()`로 갱신. 화면을 나가거나 "카메라 끄기"를 누르면 `MediaStream`의 모든 트랙을 `stop()`해서 카메라를 확실히 끈다.
- **플로우(사진 한 장, 대체 수단)**: "사진으로 하기" 탭으로 전환하면 기존 방식 그대로 — 사진을 찍거나 고르면(`<input type="file" accept="image/*" capture="environment">`) `poseModel.js`의 `loadPoseLandmarker()`(`runningMode: 'IMAGE'`)로 한 장만 분석. `getUserMedia`를 아예 못 쓰는 브라우저(구형 웹뷰 등)에서는 처음부터 이 모드로 시작한다(`navigator.mediaDevices?.getUserMedia` 존재 여부로 판단). 카메라 권한이 막혀 있거나(`NotAllowedError`) 카메라가 없는 기기(`NotFoundError`)에서도 이 모드로 전환하라고 안내한다.
- **두 모드 모두** 분석 자체는 `postureAngles.js`의 `evaluatePosture()`(5개 항목, 아래)를 그대로 공유하고, `PostureCheck.jsx`가 사진/영상 프레임 위에 스켈레톤을 그려 보여준 뒤 항목별 피드백 문구를 나열하는 것도 동일하다.
- **왜 "측면" 사진인가**: 정면/뒤 사진은 좌우 대칭(어깨 수평 등)을 보기엔 좋지만 팔꿈치가 굽었는지·몸이 앞뒤로 기울었는지는 옆에서 봐야 더 잘 보인다. 그래서 체크 5개도 전부 옆모습에서 실제로 측정 가능한 것들로 구성했다(스탠스 폭처럼 옆모습에서 안 보이는 축은 애초에 체크 항목에서 뺐다):
  1. 발 간격(스탠스) — 두 발목의 가로 거리(= 옆모습 기준 앞뒤 벌어짐)를 상체 길이로 정규화
  2. 앞으로 뻗은 팔(활 든 팔) 펴짐 — 어깨-팔꿈치-손목 각도. 두 팔 중 더 곧게 펴진 쪽을 자동으로 "뻗은 팔"로 판단(손잡이를 어느 손으로 잡는지 입력받지 않음)
  3. 당기는 팔(나머지 한 팔) 팔꿈치 높이 — 팔꿈치 y좌표와 어깨 y좌표 차이
  4. 상체 기울기 — 어깨-엉덩이 선이 수직에서 벗어난 각도
  5. 머리/목 위치 — 귀(또는 코) x좌표가 어깨보다 얼마나 앞으로 나왔는지
  - 모든 거리 기준값(threshold)은 실제 코칭 데이터로 캘리브레이션한 게 아니라 상식적인 범위로 잡은 **참고용 추정치**다. 화면에도 "참고용, 정확한 코칭을 대신하지 않음"이라고 명시해뒀다. 교사가 써보고 기준이 너무 엄격/느슨하면 `postureAngles.js`의 숫자(0.5, 160/140, 0.12/0.25, 10/20, 0.15/0.3)만 조정하면 된다.
  - 한쪽 팔·발·몸통이 사진에 잘 안 보이면(MediaPipe visibility < 0.5) 해당 항목은 good/warn/bad 대신 "skip"으로 표시하고 이유를 알려준다(억지로 틀린 판정을 내지 않음).
- **개인정보**: 사진은 Supabase에 업로드되지 않고, `URL.createObjectURL`로 그 기기 메모리에서만 처리 후 즉시 해제(`revokeObjectURL`)한다. 분석 결과(체크리스트)도 저장하지 않음 — 매번 그 자리에서만 보여주고 끝. (나중에 "내 기록"에 이력으로 남기고 싶다고 하면 별도 테이블+RLS를 추가하면 됨.)
- **네트워크 의존성**: 처음 쓸 때 jsdelivr(wasm 런타임, ~백몇십KB)와 storage.googleapis.com(포즈 모델 파일)에서 내려받는다. 이후엔 브라우저가 캐싱하지만, 학교 와이파이가 해당 도메인을 막아두면 "카메라를 불러오지 못했어요"/"분석 도구를 불러오지 못했어요" 에러가 뜬다 — 그럴 땐 다른 네트워크(핫스팟 등)로 한 번 열어서 캐싱해두면 그 다음부터는 괜찮을 가능성이 높다.
- **카카오톡 등 인앱 브라우저 주의**: 실시간 카메라(`getUserMedia`)는 인앱 브라우저에서 권한 자체가 막혀 있거나 불안정한 경우가 있다. 그래서 "사진으로 하기"를 완전히 없애지 않고 대체 수단으로 남겨뒀다 — 카메라가 안 되면 사진 모드로 전환하라고 화면에 안내한다.
- **테스트 한계**: 이 세션의 샌드박스는 jsdelivr/storage.googleapis.com 같은 임의 외부 도메인 접근이 막혀 있어서, 실제 MediaPipe 모델을 불러와 진짜로 분석하는 전체 플로우(사진이든 실시간 카메라든)는 샌드박스에서 끝까지 돌려보지 못했다. 대신 (1) Playwright를 `--use-fake-device-for-media-stream` 플래그로 띄워 카메라 권한 허용 → "카메라 시작하기" → 모델 로딩 실패(샌드박스 네트워크 차단으로 예상된 실패) → 에러 메시지로 깔끔하게 전환 → "사진으로 하기"로 전환까지 되는 것을 확인했고(카메라가 중간에 꺼지지 않고 멈추지 않음), (2) `postureAngles.js`의 판정 로직은 합성(가짜) 랜드마크 좌표로 좋은 자세/나쁜 자세/몸통 안 보임/미검출 케이스를 각각 직접 돌려서 의도대로 good/warn/bad/skip이 나오는 것을 확인했다. 실제 카메라로 모델이 제대로 랜드마크를 뽑아내는지, 저사양 기기에서 실시간 프레임 처리가 버벅이지 않는지는 실제 배포 후 학생 기기에서 확인이 필요하다.
- **관리자 화면에서 미리보기**: §11의 `DayPreview`로 일차 전체를 미리보는 기능 안에 포함됨 — STEP 2 배워보기를 미리볼 때 자세 평가 도구도 자연스럽게 같이 보인다.

## 11. 교사용 일차 미리보기 (`DayPreview.jsx`)

"선생님 화면에서 일차 미리보기 가능하게" 요청으로 추가했다. `AdminDayManager`에서 일차를 선택하면 상단에 "👁 학생 화면으로 미리보기" 버튼이 있고, 누르면 `DayPreview`로 전환된다.

- **구현 방식**: 학생용 `DayView.jsx`와 똑같은 STEP1~4 pill 네비게이션을 그대로 복제하되, `ReadTab`/`LearnTab`/`RecordTab`/`ReflectTab`을 새로 만들지 않고 **그대로 재사용**한다. 별도의 "미리보기 전용 컴포넌트"를 안 만든 이유: 읽어보기·배워보기는 애초에 로그인 사용자를 구분하지 않는 순수 조회(`listReadContents`/`listLearnContents`가 `visible=true`만 보는 공개 select)라서 교사 계정으로 열어도 학생과 완전히 똑같이 동작한다.
- **기록하기·성찰하기는 "보기"는 되지만 "저장"은 안 됨**: `get_my_shooting_log`/`get_my_reflection_answers`는 로그인한 사람 기준으로 조회하는데, 교사의 auth 계정은 `students` 테이블에 없어서 그냥 빈 결과가 온다(에러 아님 — 화면은 빈 과녁/빈 답변칸으로 정상적으로 뜸). 반대로 `save_shooting_log`/`save_reflection`/`save_reflection_answer`는 "로그인한 사람에 대응하는 학생 행이 없으면" `raise exception '로그인 정보를 찾을 수 없어요'`로 명시적으로 막아뒀다 — 즉 교사가 저장을 눌러도 서버에 반영되지 않는다(의도된 동작, 학생 데이터에 교사 계정으로 잘못된 행이 들어가는 걸 막기 위한 안전장치). 다만 RecordTab/ReflectTab은 원래 오프라인 대비용으로 저장 실패를 "지금 오프라인이에요, 나중에 자동 재시도할게요" 식으로 조용히 처리하도록 짜여 있어서, 이 실패가 "권한 없음"인지 "진짜 오프라인"인지 화면만 봐서는 구분이 안 된다. 그래서 `DayPreview`가 STEP3/4에 들어가면 미리 "여기서 저장해도 실제로는 저장 안 됨" 배너를 보여줘서 교사가 헷갈리지 않게 했다.
- **DB/스키마 변경 없음** — 전부 기존 컴포넌트·RPC 재사용.

## 10. UI 다듬기 — 러닝 성찰일지 앱 참고

사용자가 같은 세션에서 만든 다른 프로젝트 `minable17-glitch/running-journal`(Next.js + Tailwind v4)을 디자인 참고용으로 보여달라고 해서, 그 앱의 `globals.css`·`EventBottomNav.tsx` 등을 읽고 **포팅 가능한 부분만** 가져왔다(이 앱은 Vite + 순수 CSS라 프레임워크를 바꾸진 않음):

- **이모지 → 선 아이콘(line icon)**: 러닝 앱이 하단 탭에서 이모지 대신 `stroke="currentColor"` SVG를 쓰는 이유(기기마다 이모지 그림이 달라 나란히 두면 지저분해 보임)를 그대로 따와서 `src/components/icons.jsx`를 만들었다(TargetIcon/ChartIcon/CameraIcon/BreathIcon/SparkleIcon/TrophyIcon/BookIcon/ChevronIcon). 적용한 곳: 하단 탭(일차/내 기록), 모든 화면의 "🎯 LEVEL-UP ARCHERY"/"🎯 관리자" 등 브랜드 헤더(`.brand-row` 클래스), 배워보기의 CTA 버튼들. **적용 안 한 곳**(일부러 남김, 러닝 앱도 전부 다 바꾸진 않았음): `PostureCheck.jsx`의 ✅⚠️❗ 상태 표시, `AdminRecords.jsx`의 🏆·🥇🥈🥉 랭킹 — 정보 전달용 글자라 위험 대비 이득이 적어서 남겨둠.
- **카드/목록 다듬기**: `index.css`에 `--shadow-sm`/`--shadow-md` 토큰을 추가해 `.card`/`.content-card`/`.btn-primary`/`.btn-accent`에 은은한 그림자를 줬다(기존엔 그림자가 아예 없었음). `.content-card`에 `>`(ChevronIcon) 붙여서 "누르면 들어가는 행"이라는 걸 더 분명하게 했다(DayList/ReadTab/LearnTab/AdminTab 클래스 목록에 적용).
- **CTA 카드**: `.cta-card` 클래스(그라데이션 배경 + 아이콘 뱃지 + 제목/부제)를 새로 만들어서, 배워보기 화면에서 가장 중요한 기능인 "내 자세 평가해보기"를 다른 버튼들보다 시각적으로 도드라지게 했다(러닝 앱이 "나의 성장 리포트" 카드 하나만 그라데이션으로 강조하고 나머지는 평범한 버튼으로 두는 "화면당 하나의 강조"를 참고).
- **스코프**: "전체적으로" 라고 하셨지만, 시간상 학생이 가장 자주 보는 화면(역할선택·로그인·일차목록·배워보기)과 교사 쪽 학급목록 화면 위주로 적용했다. RecordTab/ReflectTab/AdminRecords/AdminStudentDetail 등 나머지 화면은 아직 손대지 않았다 — 더 해달라고 하면 같은 패턴(그림자 토큰 + 아이콘 + chevron)으로 이어서 적용하면 된다.

**2차 — 토스(Toss) 스타일 참고, 이번엔 진짜 전체 적용.** 사용자가 "시중 앱 중 참고해달라"고 해서, 한국 앱 UI의 대표격인 토스 스타일(테두리보다 그림자로 뜬 느낌, 넉넉한 여백·둥근 모서리, 입력칸은 테두리 대신 옅은 회색 채움)을 참고했다. 이번엔 컴포넌트 파일을 하나씩 고치는 대신 `index.css`의 **공용 토큰/클래스만** 바꿔서, 그 클래스를 쓰는 모든 화면에 한 번에 적용되게 했다(그래서 1차 때 "아직 손 안 댐"이라고 적어둔 RecordTab/ReflectTab/AdminRecords도 전부 자동으로 같이 바뀜):
- `--radius-card` 16→20px, `--radius-sm` 10→12px(더 둥글게), `--shadow-md` 조금 더 뚜렷하게
- `.card`/`.content-card` 테두리를 진한 `--border-color` 대신 아주 옅은 `--border-soft`(rgba, 6% 불투명도)로 — 그림자가 경계를 대신 지게 함
- `.field input/textarea/select`: 흰 배경+테두리 → **옅은 회색 채움(`--surface-alt`) + 테두리 없음**, `:focus`일 때만 `--primary` 색 테두리가 생기고 배경이 흰색으로 바뀜(포커스 상태 표시는 꼭 필요해서 추가함 — 이전엔 브라우저 기본 파란 아웃라인이라 남색 톤이랑 안 어울렸음)
- `.btn-primary`/`.btn-accent`의 그림자를 뺐다(버튼은 색+굵은 글씨로만 눌리는 느낌을 주는 토스 스타일; 그림자는 카드처럼 "떠 있는 면"에만 남김). `.btn-outline`도 테두리를 빼고 옅은 회색 채움으로 바꿈(역할선택 화면의 "선생님으로 로그인" 등)
- `.pill`(STEP 네비게이션 등)도 흰 배경+테두리 → 옅은 회색 채움으로
- 하단 탭(`.bottom-nav`)의 위쪽 테두리 선을 없애고 위로 뜨는 은은한 그림자로 교체
- 결과적으로 로그인 폼·기록하기·성찰하기·관리자 학생기록 화면까지 전부 자동으로 "흰 카드가 크림색 배경 위에 둥실 떠 있고, 입력칸은 연한 회색 알약 모양" 톤으로 통일됨. Playwright로 로그인 폼/기록하기/성찰하기/관리자 랭킹 화면을 스크린샷 찍어서 눈으로 확인함.

**3차 — 화면 레이아웃(정보 밀도) 효율화, 파라런 "일차 드롭다운" 패턴 참고.** 색/그림자 같은 스타일이 아니라 **구조** 쪽 참고 요청이라, 러닝 앱의 `HomeDayList.tsx`를 다시 읽었다. 거기엔 "2026-10-11 선생님 '위아래로 너무 길다 → 드롭다운으로'" 라는 코멘트와 함께, 성찰일지 일차 목록을 `<details>/<summary>`로 접어둔 코드가 있었다 — 일차가 쌓일수록 화면이 한없이 길어지는 문제를 그렇게 해결한 것.
- 이 앱에서 똑같은 문제가 있는 화면은 `MyRecordsTab.jsx`("내 기록")였다 — 예전엔 일차마다 카드 하나씩, 그 안에 성찰 문항+내 답변이 전부 펼쳐진 채로 쌓여서, 학기가 지날수록(일차가 많아질수록) 스크롤이 끝없이 길어지는 구조였다. `DayList.jsx`(일차 탭, 목록을 눌러서 **들어가는** 용도)는 애초에 다른 문제라 그대로 뒀다 — 각 항목을 펼칠 이유가 없고 한 줄짜리라 길어져도 평범한 목록 스크롤이라 괜찮음.
- `MyRecordsTab.jsx`를 일차마다 `<details className="journal-day">`로 바꿨다. 접힌 상태(summary)에선 일차 제목 + 요약 태그만 보인다(명중 "5/6발", 성찰 "답변 1/1"처럼 접힌 채로도 한눈에 상태를 알 수 있게 — 파라런 리포트 카드의 "✅ 제출 완료/✏️ 쓰는 중" 미리보기와 같은 생각). 기본으로는 **가장 최근 일차 하나만 펼쳐진 채** 시작하고(`days` 배열의 마지막 항목), 나머지는 접혀 있다가 눌러야 펼쳐진다. 여러 개를 동시에 펼쳐둘 수도 있다(네이티브 `<details>`라 서로 독립적).
- CSS: `.journal-day`/`.journal-day summary`/`.journal-day-title`/`.journal-day-meta`/`.journal-day-chevron`/`.journal-day-body`를 `index.css`에 새로 추가. 기본 삼각형 마커는 `list-style:none` + `::-webkit-details-marker{display:none}`로 숨기고, 대신 `ChevronIcon`을 펼침 상태에 따라 90도 회전시킨다.

**4차 — 일차 상세 화면들의 중복된 "뒤로가기" 줄 줄이기.** 사용자가 관리자 화면(일차 관리 → 일차 선택) 스크린샷을 보여주며 "이것도 효율적으로" 라고 해서 보니, `← 일차 목록`(단독 줄) → 제목만 담은 카드 → `미리보기` 버튼(전체 너비) → STEP pill 순으로 **같은 내용을 두 번 세 번 나눠서** 쌓고 있었다 — "콘텐츠 추가" 폼에 닿기 전에 화면을 한참 내려야 했다. 똑같은 구조(뒤로가기 버튼 한 줄 + 제목만 담은 카드 한 줄)가 쓰인 5곳을 전부 "뒤로가기 화살표 + 제목(+필요하면 보조 버튼)"을 **한 줄짜리 카드**로 합쳤다:
- `DayView.jsx`(학생, 일차 상세) · `AdminDayManager.jsx`(교사, 일차 상세 — 제목 옆에 "👁 미리보기" 버튼도 같은 줄로) · `DayPreview.jsx`(교사, 미리보기 화면) · `AdminStudentDetail.jsx`(교사, 학생 상세) · `AdminTab.jsx`(학급 선택 후 "← 학급 목록" + 학생·기록/일차관리 pill을 한 줄로)
- 뒤로가기 버튼은 글자(`← 일차 목록`) 대신 화살표 아이콘만(`←`, `aria-label`로 스크린리더 텍스트는 유지) 쓰고, 제목은 `text-overflow: ellipsis`로 길면 "..." 처리. 화면마다 한 줄씩 줄어서, 교사용 "일차 상세 → 콘텐츠 추가" 화면은 스크롤 없이 바로 폼이 보일 정도로 짧아졌다(Playwright 스크린샷으로 전/후 비교 확인).

## 11. Figma 디자인 파일 (일부만 완료)

"UI 개선 figma 활용하자" 요청으로 새 Figma 파일을 만들어서 앱의 색상 토큰(`index.css`와 동일)·버튼 컴포넌트(Primary/Accent/Outline)·"역할 선택" 화면 하나까지 재현해뒀다. 파일: https://www.figma.com/design/GUkZLC3Qkuz13ZHGn5jXb1 — 사용자 Figma 계정이 **Starter 플랜이라 MCP 호출 한도**가 있어서, 그 한도에 걸려 일차 목록·배워보기 등 나머지 화면은 아직 못 만들었다. 사용자가 "지금까지만 해달라"고 해서 여기서 멈췄다. 나중에 이어서 하려면: 플랜 업그레이드 또는 한도 초기화를 기다린 뒤, 같은 파일(`fileKey: GUkZLC3Qkuz13ZHGn5jXb1`)에 이어서 화면을 더 만들면 된다(색상 변수·버튼 컴포넌트는 이미 있으니 재사용).

## 12. 교사용 MCP 서버 (`mcp-server/`)

"mcp 만들어줘" 요청으로, 교사가 Claude(Claude Code/Desktop)에서 양궁 앱 데이터를 직접 물어볼 수 있는 **읽기 전용** 로컬 MCP 서버를 추가했다. Node.js(`@modelcontextprotocol/sdk`) + `@supabase/supabase-js`로 Supabase 테이블을 직접 조회한다(RLS를 우회하는 **service_role 키** 사용 — 교사 본인 컴퓨터에서만 돌리는 신뢰된 로컬 도구라는 전제. 앱 자체의 학생/교사 익명 인증 흐름과는 무관).

- 도구 6개: `list_classes`/`list_students`/`list_days`/`get_shooting_logs`/`get_reflection_answers`/`get_class_summary`(학급 전체 집계 — 총 명중률, 학생별 랭킹 TOP 20). 쓰기/삭제 도구는 의도적으로 없음(실수 방지, 수정은 앱 관리자 화면에서).
- 설치·연결 방법은 `mcp-server/README.md`에 자세히 적어뒀다(Claude Code `claude mcp add`, Claude Desktop 설정 JSON 둘 다 안내). `service_role` 키를 Supabase 대시보드에서 직접 발급받아 `.env`에 넣어야 하는데, 이 키는 모든 보안 검사를 건너뛰므로 README에 강조 경고를 남겨뒀다.
- `shooting_logs`/`reflections`/`reflection_answers` 테이블이 이미 `class_name`/`student_name`/`day_title`을 같이 저장해두고 있어서(비정규화), 복잡한 조인 없이 바로 쓸만한 결과가 나온다. 성찰 답변만 `reflection_questions`와 PostgREST 임베드(`reflection_questions(question_text)`)로 질문 내용을 같이 가져온다.
- **테스트 한계**: 이 세션 샌드박스는 Supabase 서브도메인 접근이 막혀 있어서(기존에도 반복된 제약) 실제 데이터 조회까지는 확인 못 했다. 대신 (1) 서버가 MCP 핸드셰이크에 정상 응답하고 도구 6개가 올바른 스키마로 등록되는 것, (2) 네트워크 실패 시 서버가 죽지 않고 `isError: true`로 에러를 깔끔하게 돌려주는 것(Supabase 키가 틀렸거나 네트워크가 막혔을 때도 서버 자체는 안정적으로 동작)을 Node 스크립트로 직접 stdio 핸드셰이크를 주고받아 확인했다. 실제 `service_role` 키로 진짜 데이터가 잘 나오는지는 사용자 컴퓨터에서 연결해본 뒤 확인이 필요하다.

## 13. 로그인 시도마다 익명 세션을 새로 만들던 문제 수정 (Supabase 익명 로그인 횟수 제한)

사용자가 "비밀번호 오류로 횟수 제한하는 거 없애줘"라고 해서 찾아보니, 우리 코드에는 그런 횟수 제한이 전혀 없었다(`teacher_login` RPC는 그냥 틀리면 예외만 던짐). 진짜 원인은 `ensureFreshAnonSession()`(로그인 직전 `signOut()` + `signInAnonymously()`로 완전히 새 세션을 받는 함수)이 **제출할 때마다** 호출되고 있었던 것 — 비밀번호를 5번 틀리면 익명 로그인도 5번 새로 발급받는 구조였다. Supabase 프로젝트는 익명 로그인 자체에 (IP당) 횟수 제한을 걸어두기 때문에, 로그인을 몇 번 재시도하면 금방 "너무 많이 시도했다"는 에러에 걸렸다.

- `api.js`: `ensureFreshAnonSession()`은 그대로 두되 **export**해서(로그인 화면이 마운트될 때 1번만 호출하는 용도) `teacherSignup`/`teacherLogin`/`studentLogin` 내부에서는 새로 만든 `ensureAnonSession()`(세션이 이미 있으면 그대로 쓰고, 없을 때만 새로 만듦)을 쓰도록 바꿨다.
- `AdminTab.jsx`의 `AuthScreen`과 `StudentLoginGate.jsx`에 `useEffect(() => { ensureFreshAnonSession() }, [])`를 추가해서, **그 로그인 화면에 들어올 때 딱 한 번만** 새 익명 세션을 받는다. 그 화면에 머무는 동안(비밀번호를 몇 번을 틀리든) 같은 세션을 계속 재사용하고, 로그인에 성공하면 그 세션에 교사/학생 신원이 묶인다. 다른 사람과 세션이 섞이지 않게 하려던 원래 의도(세션 리셋)는 "로그인 화면에 새로 들어올 때"로 그대로 유지된다 — 로그아웃 후 다시 로그인 화면에 오거나, 학생↔관리자 화면을 전환할 때마다 그 컴포넌트가 새로 마운트되므로 여전히 신선한 세션을 받는다.
- Playwright로 확인: 로그인 화면 진입 후 비밀번호를 5번 연속 틀려도 `signInAnonymously` 호출(=`/auth/v1/signup` 요청)은 늘어나지 않고, `teacher_login` RPC만 5번 호출되는 것을 확인했다(테스트에서 마운트 시 호출이 2번으로 찍힌 건 `main.jsx`의 `<StrictMode>`가 개발 모드에서 effect를 일부러 두 번 실행하기 때문 — 프로덕션 빌드에서는 1번만 실행됨).
- DB 스키마 변경 없음.

## 14. 양궁 수행평가 자동 채점 (카메라로 과녁 구멍 통과 여부 실시간 판정)

사용자 요청: "애들이 활을 쏴서 원안에 통과하면 성공, 아니면 실패로, 카메라로 실시간 자동 판정하고 기록, 오류 대비 수기 수정도 가능하게". 처음엔 "교사가 버튼을 눌러 기록하는 반자동" 방식을 추천하며 확인을 구했지만, 사용자가 명확히 거부하고 "완전 자동인식으로해 ... 과녁에는 가운데 구멍이 뚫려있어 이 구멍 안에 집어넣으면 성공 튕겨나오면 실패야"라고 구체적으로 지시해서, **완전 자동 인식**으로 구현했다.

**판정 원리 (MediaPipe 등 ML 모델이 아니라 직접 만든 캔버스 프레임 차이 비교 휴리스틱).** "화살"을 인식하는 기성 모델이 없어서, 자세평가 때처럼 포즈 모델을 재사용할 수 없었다. 대신:
1. 교사가 카메라를 과녁 정면으로 맞춘 뒤, 화면을 드래그해서 구멍 위치/크기(원)를 한 번 지정(캘리브레이션).
2. 매 분석 주기(150ms)마다 작은 해상도(가로 160px)로 다운스케일한 프레임을 기준 프레임과 비교해서, 구멍 주변 "관심 영역"(구멍 반지름의 3배 범위 — 과녁 표면으로 간주하는 범위)의 평균 밝기 변화가 갑자기 커지면 "화살이 맞았다"로 보고 대기 상태로 전환.
3. 화살이 멈출 시간(450ms)만큼 기다린 뒤, 맞기 전 기준 프레임과 비교해서 **구멍 바깥·관심 영역 안쪽**만의 변화량을 다시 계산 — 변화가 작으면(화살이 사라짐=구멍 속으로 들어감) 성공, 크면(화살이 과녁에 보임) 실패로 판정하고 기준 프레임을 갱신.
- 분석을 전체 프레임이 아니라 "구멍 반지름의 3배" 관심 영역으로 제한한 이유: 처음엔 프레임 전체(또는 구멍 바깥 전체)로 평균을 냈는데, 화면에서 과녁이 차지하는 비율이 작으면 화살 하나의 변화가 배경에 묻혀서 움직임도, 실패도 거의 감지되지 않는 문제가 있었다(합성 픽셀 데이터로 직접 재현해서 확인함). 관심 영역을 구멍 크기에 비례해서 좁히면 이 문제가 줄어든다.
- 이 로직은 `src/lib/shotDetector.js`에 **카메라/DOM과 완전히 분리된 순수 함수**로 만들어서(픽셀 버퍼 + 좌표만 입력받음), 합성 프레임(Uint8ClampedArray)으로 성공/실패/엔진 상태 전환을 직접 검증했다(Node 스크립트로 `averageLuminanceDiff`/`classifyShot`/`createShotDetectionEngine` 단위 테스트 — 이 샌드박스엔 vitest 등 테스트 러너가 없어서 임시 스크립트로 확인, 리포지토리에는 포함 안 함).
- **중요한 한계**: 이건 전문적인 컴퓨터 비전이 아니라 밝기 변화 기반 근사치 휴리스틱이다. 조명이 바뀌거나, 과녁이 흔들리거나, 화살이 아닌 다른 움직임(손이 지나가는 등)에도 오판할 수 있다. 그래서 사용자가 요청한 대로 **모든 자동 판정 결과를 수기로 성공/실패 전환하거나 삭제할 수 있는 기능을 필수로** 같이 만들었다.

**UI: `src/components/AdminAssessment.jsx`** — 관리자 탭에 새 서브탭 "수행평가"로 추가(`AdminTab.jsx`).
- 학생 목록(학번·이름)에서 학생을 고르면 그 학생의 평가 화면으로 들어간다.
- 카메라/캘리브레이션(구멍 위치)은 **학생을 바꿔도 유지**된다 — 과녁과 카메라는 그대로 두고 학생들이 번갈아 쏘는 상황을 가정해서, 학생마다 다시 조정할 필요가 없게 했다. "구멍 다시 조정" 버튼으로 언제든 재조정 가능.
- "판정 시작"을 누르면 실시간 자동 채점이 시작되고, 성공/실패가 감지될 때마다 바로 DB에 기록되고 화면 테두리가 초록/빨강으로 잠깐 반짝인다.
- 기록 목록에는 각 샷마다 "성공으로/실패로 수정" 버튼과 "삭제" 버튼이 있다(수기로 바꾼 기록은 "(수기 수정)" 표시). 자동 기록에 오류가 있으면 바로 교사가 고칠 수 있다.
- 카메라를 쓸 수 없는 기기/브라우저에서는 안내 메시지만 보여준다(자세평가처럼 사진 대체 모드는 없음 — 과녁에 들어갔는지 여부는 "그 순간"을 봐야 해서 사진 한 장으로는 의미가 없기 때문).

**스키마 (`supabase/schema.sql`에 추가, 아직 미실행 — 아래 SQL을 Supabase에서 실행해야 함):**
- `assessment_results` 테이블(학생/학급 참조 + 성공여부 + `detected_by`('auto'|'manual') + 시각). 일차(`days`)와 무관한 독립 기록이라 `day_id`가 없다.
- SECURITY DEFINER 함수 5개 — `admin_add_assessment_result`/`admin_list_assessment_results`/`admin_update_assessment_result`/`admin_delete_assessment_result`/`admin_summarize_assessment_results`(학급 전체 집계용, 아직 UI에선 안 씀 — 필요하면 나중에 랭킹처럼 노출 가능). 전부 기존 `assert_student_owner`/`assert_class_owner`로 소유권 확인.
- `src/lib/api.js`에 다섯 함수에 대응하는 래퍼 추가.

**테스트**: `shotDetector.js`의 판정 로직은 합성 픽셀 데이터로 직접 검증(위에 설명). UI는 Playwright로 학생 선택 → 학생 상세 진입 → 기록 2건 로딩 → (헤드리스 환경엔 실제 카메라가 없어 카메라 에러 메시지가 뜨는 것까지 확인) → 수기 수정("성공으로 수정" 클릭 시 RPC 호출 + "(수기 수정)" 라벨 노출) → 삭제(RPC 호출 + 행 감소) → 뒤로가기까지 전부 모킹된 Supabase RPC로 확인했다. **실제 카메라로 실물 과녁을 촬영했을 때 밝기 임계값(움직임 10, 실패 판정 10)이 적절한지는 이 샌드박스에서 확인할 방법이 없다** — 조명/거리/과녁 색상에 따라 값 조정이 필요할 수 있고, 그래서 수기 수정 기능이 필수다.

**DB 변경 있음 — 아래 SQL을 Supabase SQL Editor(https://supabase.com/dashboard/project/uufwydjebpxydyjjseix/sql/new)에서 실행해주세요.**

## 15. 수행평가 성적 채점 기능 (정확도10 + 자세5 + 성찰5 = 20점)

사용자가 교사가 쓰는 공식 채점 명세서(SPEC.md, 업로드 파일)를 그대로 올려주며 "양궁 관리자 화면에서 채점 기능 넣어줘"라고 요청. 이건 §14의 카메라 자동판정(과녁 구멍 통과/실패 로그)과는 다른, **학교 수행평가 성적 산출** 기능이다 — 교사가 발수/체크박스/선택지를 입력하면 명세서의 환산표대로 점수가 자동 계산·합산되고, 학생별로 저장(덮어쓰기)된다.

- `src/lib/archeryScore.js`: `scoreAccuracy`/`scorePosture`/`scoreReflection`/`scoreTotal` — SPEC.md의 JS 코드를 그대로 옮긴 순수 함수. **모든 조건의 경계값**(정확도 hits 0~8 전부, 자세 g=0~3, 성찰 s=0~6의 조합)을 Node 스크립트로 직접 검증해서 명세서 표와 한 글자도 다르지 않게 맞춰뒀다(샌드박스에 vitest 등 테스트 러너가 없어서 임시 스크립트로 확인, 리포지토리엔 미포함).
- **클라이언트와 서버가 같은 계산을 이중으로 한다**: 화면에서는 입력하는 즉시 점수가 바로 보이도록(실시간 미리보기) `archeryScore.js`를 쓰고, 실제 저장되는 점수는 `schema.sql`의 `admin_upsert_archery_grade` 함수가 서버에서 **똑같은 로직으로 다시 계산**해서 그 값만 저장한다 — 클라이언트가 점수 필드를 조작해서 보낼 수 없게(성적 데이터라 더 엄격하게 다뤘다).
- `archery_grades` 테이블: 학생 1명당 1행(`student_id` PK, upsert로 덮어쓰기). 입력 원본값(hits, 체크박스, 선택지, 미참여 토글)과 계산된 점수(accuracy_score/posture_score/reflection_score/total_score)를 함께 저장해서 반별 일람·CSV 추출 때 재계산 없이 바로 쓸 수 있게 했다.
- `src/components/AdminGrading.jsx`: 관리자 탭에 **"채점"** 서브탭으로 추가(`AdminTab.jsx`). 학생 명단(이미 채점된 학생은 점수가 바로 표에 보임) → 학생 클릭 → 채점 화면(① 정확도: 미참여 토글 + 발수 스테퍼, ② 자세: 미참여 토글 + 체크박스 3개, ③ 성찰: 미참여 토글 + 3항목 각각 미흡/부분/충족 선택, 각 항목마다 실시간 점수와 총점 표시) → 저장.
  - **작은 편의 기능**: 아직 채점 안 한 학생을 열면, §14의 카메라 자동판정에서 이미 기록된 성공 발수가 있으면 그걸로 명중 발수 기본값을 채워준다(최대 8발로 자름). 두 기능이 서로 무관한 별개 테이블이지만, 실제로는 같은 수행(활쏘기)을 다르게 기록하는 것이라 자연스럽게 이어준 것 — 교사가 원하면 바로 고칠 수 있다.
  - 명단 화면에 "CSV로 내보내기" 버튼 추가(명세서의 "반별 일람·CSV 내보내기" 항목). 학교 공문서 제출 등에 쓸 수 있게 학번/이름/입력값/점수를 전부 포함한 CSV를 클라이언트에서 바로 만들어 다운로드한다(서버 왕복 없음). **다운로드 파일명은 한글(`양궁_수행평가_성적.csv`) 대신 영문(`archery_grades.csv`)으로 했다** — Playwright로 확인해보니 `<a download="한글.csv">` 속성에 한글을 넣으면 브라우저가 파일명을 못 읽고 그냥 "download"(확장자도 없음)로 저장하는 문제가 있었다(CSV 내용 자체는 한글이 멀쩍 잘 나옴 — 속성값만 문제). 영문 파일명으로 바꾸니 바로 해결됐다.
- 테스트: 학생 선택 → 자동판정 기록 기반 발수 프리필 → 체크박스/선택지 조작 시 점수 실시간 반영(정확도/자세/성찰/총점 모두) → 저장 RPC 호출 및 저장 완료 메시지 → 명단 화면에 저장된 점수 반영 → CSV 다운로드까지 Playwright로 전부 모킹된 Supabase RPC로 확인했다.

**DB 변경 있음 — 아래 SQL을 Supabase SQL Editor(https://supabase.com/dashboard/project/uufwydjebpxydyjjseix/sql/new)에서 실행해주세요.** (`archery_grades` 테이블 + `admin_upsert_archery_grade`/`admin_get_archery_grade`/`admin_list_archery_grades` 함수 3개 — schema.sql 맨 아래 §15 해당 부분 참고)

**(추가) 정확도를 발별 명중/불발로 입력.** 사용자 요청("1번 명중, 2번 불발 이렇게"). −/+ 스테퍼 대신 1~8번 버튼을 누를 때마다 명중↔불발이 바뀌고, 명중 개수가 곧 명중 발수가 된다. 어느 화살이 맞았는지를 다시 열어도 그대로 보이게 `archery_grades.shots boolean[]` 컬럼을 추가해 발별 결과를 저장한다 — `admin_upsert_archery_grade`에 `p_shots`를 추가했고, 값이 오면 **서버가 직접 명중 개수를 세서** 점수를 계산한다(클라이언트가 보낸 p_hits는 무시). 함수 인자가 바뀌어서 예전 시그니처는 `drop function`으로 지운 뒤 다시 만든다(안 지우면 오버로드가 두 개 생겨 RPC 호출이 모호해짐). 아직 채점 안 한 학생은 카메라 자동판정의 첫 8발을 **순서대로** 프리필한다. CSV에도 `발별(1~8번)` 열(예: `OOXOOXOO`)을 추가했다. 예전에 발별 기록 없이 저장된 학생은 앞에서부터 명중 발수만큼 명중으로 보여준다.

## 16. 수행평가 촬영 영상 제출 (학생 폰 → 학급 담당 교사 구글 드라이브) + 영상 보며 채점

캐치볼 평가 앱(`minable17-glitch/catchball-eval`)에서 실제 수업(190명·영상 300여 편)으로 다듬은 기능을 인수인계서(영상제출-인수인계.md)대로 옮겨 왔다. 학생은 구글 로그인 없이 올리고, 영상은 선생님 드라이브에, 제출 기록만 DB에. 자동 판정은 하지 않고 **영상을 보며 사람이 채점**(인수인계서 7-8).

**캐치볼과 다른 점 — 선생님이 여러 명.** 엣지 함수 `supabase/functions/archery-drive`가 부른 사람을 직접 확인한다: 선생님(`teachers.auth_user_id`)이면 그 선생님 드라이브, 학생(`students.auth_user_id` → `classes.teacher_id`)이면 **그 학급 담당 선생님** 드라이브. 열쇠는 교사별 `teacher_drive` 표(RLS 켜고 정책 없음 = service role 만), 액세스 토큰 캐시·OAuth state 도 교사별.

**보안:** 제출 기록(`video_submissions`)은 클라이언트 RPC 가 아니라 함수가 `finish_upload` 에서 넣는다. 업로드를 시작할 때 드라이브 파일에 `appProperties.student_id` 를 심어 두고, 끝날 때 그게 부른 학생과 같은지 확인한다 — 같은 반 다른 학생 파일 id 로 기록을 남길 수 없다. 파일·폴더 이름(학번_이름, 학급)도 클라이언트 값이 아니라 DB 값으로 함수가 정한다. 같은 파일을 두 번 finish 해도 기록은 하나(`drive_file_id unique`).

- 브라우저: `lib/drive.js`(캐치볼 drive.js — 조각 업로드·이어 올리기·멈춤 감지·중계 경로 그대로. 바뀐 것: 함수 이름, **세션이 없으면 익명 세션을 새로 만들지 않고 "다시 로그인" 안내**(§13), 학생 정보는 안 보냄), `lib/keepAwake.js`(그대로), `lib/recorder.js`(live.js 앞부분).
- 학생: 하단 탭 **"영상 제출"**(`VideoSubmit.jsx` + `VideoCapture.jsx`). 앱 안 촬영(전체 화면 카메라 → 촬영 → **확인 화면** → 올리기/다시 찍기, 최대 3분) 또는 찍어 둔 영상(`capture` 속성 없음, "파일 앱에서 고르기" 예비 입력, 고르자마자 `probeFile`). 담당 선생님이 드라이브를 연결 안 했으면 들어오자마자 안내하고 버튼을 끈다(`ready` 액션). 수파베이스 저장소로의 대체 저장은 넣지 않았다(기존 `content-uploads` 버킷은 공개라 학생 영상에 부적합).
- 선생님: 채점 탭 위에 **드라이브 연결/끊기**(`DriveConnect.jsx`), 명단에 🎥 영상 개수, 학생 채점 화면 맨 위에 **영상**(`VideoReview.jsx`: 최신 영상 기본·고르기, 0.5~2배, ±5초, 브라우저 녹화 webm 길이 알아내기, 지우기 = 기록 삭제 + 드라이브 휴지통), **"저장하고 다음 학생 ▶"**(영상은 냈는데 미채점인 다음 학생 우선). 구글 허락 후 `?drive=ok` 로 돌아오면 학급 선택 화면에 안내.
- 영상 목록을 못 불러와도(SQL 미실행 등) 채점 화면은 그대로 쓸 수 있게 따로 불러온다.

**시험(인수인계서 9장 방식):** ① `schema.sql` 전체를 로컬 Postgres 16 에 스텁(auth.uid, 역할, storage)과 함께 실행 + 새 구역 두 번 실행해도 안전 + 권한(남의 학급 조회·삭제 거부, anon 은 열쇠 표 0행). ② **실제 함수 코드**를 Node + 작은 Deno 흉내로 띄우고 가짜 수파베이스·가짜 구글(OAuth, Drive 폴더·파일, 이어 올리기 308/200)에 연결해 29가지 확인(OAuth 왕복, 교사별 드라이브 분리, 남의 파일로 기록 거부, 역할 검사, 중계 경로, 끊기/재연결). ③ Playwright + 가짜 카메라로 선생님 연결 → 학생 촬영·확인·업로드 → 30MB 파일 8MB 조각 4번 → 선생님 영상 재생·속도·지우기 → 채점 후 다음 학생까지 18가지. 시험 스크립트는 세션 임시 폴더라 저장소에 없음.

**운영 주의(인수인계서 7-1):** 수업에서 쓰기 시작한 뒤에는 이 RPC/함수 액션의 인자를 바꾸지 말 것 — 새로고침 안 한 폰(+PWA 캐시)이 예전 모양으로 불러서 막힌다. 바꿔야 하면 새 이름으로 추가.

**설정(선생님이 할 일):** `supabase/functions/archery-drive/README.md` — SQL 실행 → 구글 OAuth 클라이언트(리디렉션 URI `https://uufwydjebpxydyjjseix.supabase.co/functions/v1/archery-drive`) → Secrets(`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) → 함수 배포 + JWT 확인 끄기 → 앱 채점 탭에서 연결.

## 17. 교사용 "학생 화면 미리보기" (앱 전체)

학급 화면 머리글의 **"👁 학생 화면 미리보기"** 버튼 → 학생 앱과 같은 화면(하단 탭 일차·내 기록·영상 제출)을 그 학급 기준으로 둘러본다(`StudentPreview.jsx`, "미리보기 닫기"로 복귀). §10의 일차 미리보기(`DayPreview`)를 일차 탭 안에서 그대로 재사용. 영상 제출은 `VideoSubmit preview` — 교사 계정은 학생 전용 함수(`ready`/`start_upload`)를 부를 수 없으므로 미리보기에서는 부르지 않고, 촬영·영상 고르기까지는 똑같이 해 보되 "올리기"를 누르면 서버 호출 없이 "미리보기라 실제로 올라가지 않아요"만 보여준다. 하단 탭 목록은 `App.jsx`와 `StudentPreview.jsx` 두 곳에 있으니 탭을 바꾸면 둘 다 고칠 것(순환 import를 피하려고 공유하지 않음). DB 변경 없음.

## 18. 영상 제출을 "자세평가 영상" / "기록 영상" 두 종류로

`video_submissions.kind`(posture|record, 기본 record — 나누기 전에 낸 영상은 기록 영상으로 봄)를 추가하고 `my_video_submissions` 가 kind 를 돌려주게 했다(돌려주는 칸이 바뀌어 drop 후 재생성 — 인자는 그대로라 예전 화면도 동작). 종류 목록은 `src/lib/videoKinds.js` 한 곳.

- 엣지 함수: `start_upload` 의 `kind` 로 폴더(`양궁 수행평가 영상 › 학급 › 자세평가 영상|기록 영상 › 날짜`)·파일 이름(`학번_이름_자세|기록_시각`)을 정하고 `appProperties.kind` 에 심는다. `finish_upload` 는 클라이언트 값이 아니라 그 appProperties 의 종류로 기록한다(끝낼 때 종류를 바꿔 보내도 무시). 모르는 값·안 보냄 → record. 예전 함수가 시작한 업로드도 record 로 처리.
- 학생: 종류를 먼저 골라야 촬영·올리기 화면이 나온다(종류마다 "✅ 냈어요" 표시·촬영 안내). 종류를 바꾸면 찍어 둔 영상·고른 파일을 버리고 새로 시작(다른 종류로 잘못 올라가지 않게).
- 교사 채점: 영상 카드에 종류 탭(기본은 채점 순서대로 기록 영상부터), 명단 영상 칸은 낸 종류 아이콘(🧍🎯).
- **배포 순서 주의:** SQL(kind 칸) → 엣지 함수 다시 배포. 함수를 먼저 바꾸면 없는 칸에 넣으려다 제출이 실패한다. 앱 화면은 kind 가 없는 응답도 기록 영상으로 다룬다.

## 19. 친구 폰으로 영상 내기 (명렬표에서 이름 골라 제출)

- 학생 「영상 제출」 탭 맨 위에서 **누구 영상인지 이름을 먼저 누른다**(기본 선택 없음 — 폰 주인 이름으로 잘못 내는 실수 방지). 🙋 이 폰 주인 버튼 + 같은 반 명렬표(🧍🎯 제출 여부 표시). 고르면 한 줄로 접히고 "바꾸기"로 다시 연다. 친구를 고르면 주황 경고 + 올리기 버튼에 친구 이름.
- 명렬표: `my_class_video_roster()` — 로그인한 학생과 같은 반 학생 번호·이름 + 종류별 최근 제출 시각만(영상·링크 없음). 명렬표엔 **앱에 한 번이라도 로그인한 학생만** 나온다(학생 행은 첫 로그인 때 생김).
- 엣지 함수: `start_upload` 가 `forStudentId` 를 받아 **같은 반인지 확인**(다른 반 403)하고, 파일 이름·폴더·appProperties.student_id 를 그 친구로, `appProperties.uploaded_by` 에 폰 주인을 심는다. `finish_upload` 는 주인 또는 올린 폰 주인만 기록 가능, `video_submissions.submitted_by / submitted_by_name` 에 올린 폰 주인을 남긴다.
- 선생님 채점 화면: 친구 폰으로 낸 영상이면 "📱 10103 김선웅 폰으로 낸 영상이에요." 표시(선택 목록에 "· 친구 폰").
- 보안 한계: 같은 반 친구 이름으로는 누구나 낼 수 있다(대신 누구 폰으로 냈는지 남음). 더 막으려면 친구 PIN 확인을 추가하면 된다.
- **배포 순서: SQL → 함수 다시 배포.** 함수가 새 칸(submitted_by)에 쓰므로 SQL이 먼저여야 업로드가 안 깨진다. 화면이 먼저 배포돼도: 명렬표 RPC가 없으면 예전처럼 내 영상만, 함수가 예전 버전이면 친구 영상 올리기를 시작 전에 막는다(`studentName` 응답 없음 → 오류 안내).

## 20. 일부 폰(특히 아이폰)이 몇 주씩 예전 화면에 머물던 문제

- 원인: `vite.config.js` 가 `injectRegister: false` 라서 vite-plugin-pwa 가 `skipWaiting/clientsClaim` 을 자동으로 켜 주지 않았다. 새 서비스워커가 설치돼도 "대기"에만 머물고, 그 앱을 연 탭이 하나라도 살아 있으면 교체되지 않는다(새로고침도 소용없음). 아이폰 사파리는 탭을 계속 살려 둬서 10월 이전 화면(하단 탭 이모지 🎯📈, 영상 제출 없음)에 머문 폰이 있었다.
- 수정: workbox `skipWaiting: true, clientsClaim: true`. 예전 화면에 갇힌 폰도 다음에 앱을 열거나 화면으로 돌아오면(예전 코드도 update() 확인을 함) 새 서비스워커가 바로 교체되고 자동 새로고침된다. Playwright 로 "예전 설정 → 예전 설정 배포"는 탭을 안 닫으면 계속 예전 버전, "예전 설정 → 이번 수정 배포"는 탭을 안 닫아도 새 버전이 되는 것을 확인.
- 바로 교체되면 영상 촬영·업로드 중에도 새로고침될 수 있어서 `src/lib/updateGuard.js`(holdReload/requestReload)로 그동안은 새로고침을 미룬다(VideoCapture 촬영~올리기, VideoSubmit 올리기).

## 21. "학생으로 로그인해야 영상을 낼 수 있어요" — 폰의 로그인이 풀린 학생

- 원인: 학생 신원은 `students.auth_user_id`(그 폰의 익명 로그인 id) 하나로 확인한다. 학생 화면은 localStorage 의 학생 정보만 보고 "로그인됨"으로 보이지만, ① 다른 폰에서 같은 이름으로 로그인하면 auth_user_id 가 그 폰으로 옮겨 가고, ② 이 폰에서 머리글 '관리자' → 교사 로그인 화면에 들어가면 익명 로그인이 새로 바뀐다. 그러면 서버는 이 폰을 그 학생으로 못 알아봐서 영상 제출(엣지 함수 403)과 기록 저장이 막힌다.
- 수정(DB 변경 없음): 학생 화면에 들어오면 엣지 함수 `ready` 로 한 번 확인해서 401/403(학생 아님)이면 맨 위에 "이 폰의 로그인이 풀렸어요 → 다시 로그인하기"를 띄운다(`studentAuthLost`). 영상 제출 탭·업로드 중에도 같은 판단. 머리글 '관리자'는 확인 후 학생 로그인을 지우고 간다.
- 근본적으로는 한 학생이 여러 폰에서 동시에 로그인 상태를 유지하게 하려면 auth_user_id 대신 (익명 id → 학생) 매핑 테이블이 필요하다(모든 학생 RPC 수정). 친구 폰으로 낼 때는 명렬표 기능(§19)을 쓰면 되므로 보류.

## 22. 로그인 없이 수행평가 영상 제출 (첫 화면 → 반 → 명렬표, 캐치볼 방식)

- 첫 화면(RoleGate)에 「📹 수행평가 영상 제출」 카드. 주소 끝 `#video`(제출용 QR)면 바로 이 화면. `PublicVideoSubmit` → 반 고르기(`public_video_classes`: 드라이브 연결된 선생님 반 + 학생이 있는 반만, 같은 반 이름이 겹치면 선생님 아이디 표시, 고른 반은 이 기기에 기억) → `VideoSubmit publicClassId` (명렬표 `public_class_roster` → 이름 → 종류 → 촬영/올리기 → "다음 사람 영상 내기").
- 엣지 함수: `public_ready / public_start_upload / public_finish_upload`. 익명 로그인이라도 있어야 하고(`requireSignedIn`, 앱이 `ensureSignedIn` 으로 없을 때만 한 번 받음 — 이미 학생/교사 로그인이 있으면 그대로 씀), 고른 학생이 그 반 학생인지 확인. 파일 appProperties.uploaded_by = `public:<익명 id>` 로 남겨 같은 기기만 끝낼 수 있다. 기록은 submitted_by = null, submitted_by_name = '로그인 없이(명렬표)' → 채점 화면에 "📋 로그인 없이 명렬표에서…" 표시. relay 는 로그인한 누구나(업로드 주소는 구글 업로드 주소만).
- 명렬표: 학생 행은 원래 첫 로그인 때 생겨서, 선생님 「학생·기록」 탭에 📋 명렬표 넣기(`admin_add_students`, "학번 이름" 한 줄씩, 엑셀 두 칸 복사 가능, 이미 있으면 건너뜀). `students.pin_hash` 를 null 허용으로 바꾸고 `student_login` 은 PIN 이 비어 있는 학생의 첫 로그인 PIN 을 그 학생 PIN 으로 정한다(시그니처 그대로).
- 보안 한계(캐치볼과 같음): 앱 주소를 아는 사람은 드라이브 연결된 반의 반 이름·명렬표(번호·이름)를 볼 수 있고, 누구 이름으로든 영상을 낼 수 있다. 파일은 선생님 드라이브로만 가고 선생님이 지울 수 있다. 더 막으려면 반 고를 때 학급 코드를 입력하게 바꾸면 된다.
- 배포 순서: SQL → 함수 다시 배포.
- (추가) 첫 화면 맨 위에 「🧍 자세평가 영상 제출」「🎯 기록 영상 제출」 버튼 두 개(`VideoEntryCard`) — 누르면 그 종류가 골라진 채로 반 → 명렬표. 선생님 학급 목록에도 같은 카드 + 학생에게 보낼 링크 복사(`#video-posture`, `#video-record`). 주소가 그 링크면 바로 그 화면. "다음 사람"을 눌러도 들어온 종류를 유지.
- (추가) 명렬표 넣기는 학교 명렬표 시트(학년·반·번호·성명·성별, 여러 반이 옆으로 나란히)를 통째로 붙여 넣어도 된다(`src/lib/roster.js`). 반 이름(「1학년3반」 등)에서 반을 알아내 그 반만 고르고(못 알아내면 고르는 칸), 학번은 로그인 모양(학년+반2자리+번호2자리)으로 만든다. 같은 학번에 이름이 둘이면(시트 오타) 경고. 카드는 「학생·기록」 맨 위.

## 23. 자세/기록이 바뀌어 들어가거나 선생님 화면에 안 보이던 영상 (12/7 3반 수업)

드라이브 실제 파일로 확인한 원인(코드 버그가 아니라 실수를 막지 못한 것):
- **종류 잘못 고름**: 기록 링크·QR로 들어오면 기록이 미리 골라져 있어 자세 영상을 기록으로 냄(예: 한 학생 기록 2개·자세 0개).
- **같은 이름 두 줄**: 학번을 잘못 쳐서 로그인한 학생이 새 줄로 생김(예: 10302·10303 강찬우) → 명렬표에서 다른 줄을 눌러 영상이 나뉨 → 채점 화면에서 "안 넘어옴".
- **같은 파일을 다른 학생 이름으로**: 한 폰 앨범에서 최근 영상을 그대로 골라 다른 학생 이름으로 냄(같은 크기 파일 두 개).
- 채점 화면 영상 목록이 처음 한 번만 불러와져서 수업 중 낸 영상이 안 보였음.

막는 장치(학생): 종류마다 색(초록=자세, 주황=기록), "지금 내는 영상: 🧍 자세평가 영상 · 10325 정수현" 띠, 카메라 화면·올리기 버튼에도 같은 글, 올리기 직전 "OO 학생의 ○○ 영상으로 올릴까요?" 확인 창, 이 폰에서 이미 올린 파일(이름·크기·수정 시각)을 다른 학생으로 고르면 경고, 명렬표에 같은 이름이 있으면 번호에 ⚠️.
고치는 도구(선생님): 채점 화면 영상 카드에 「종류 바꾸기」「다른 학생 영상으로 옮기기」(엣지 함수 `fix_video`: 기록 + 드라이브 파일 이름·폴더·appProperties 함께), 명단 영상 칸에 종류별 개수(🎯2), 영상 목록 30초마다·화면 복귀 때 자동 새로고침 + 🔄 버튼. 「학생·기록」에 ⚠️ 이름이 같은 학생 카드 → 맞는 학번으로 합치기(`admin_merge_students`: 영상·기록·채점·로그인·PIN 옮기고 다른 줄 삭제, 겹치는 일차 기록은 맞는 쪽 유지).
배포: SQL(admin_merge_students) → 함수 다시 배포(fix_video).

## 24. 찍어 둔 영상 올리기가 너무 오래 걸림 → 폰에서 줄여서 올리기

- 12/7 드라이브: 모든 영상이 폰 카메라 원본(중간값 300MB, 최대 2.1GB)을 「찍어 둔 영상 올리기」로 낸 것. 한 반이 동시에 학교 와이파이로 올리면 한 명당 수 Mbps → 300MB 에 10분 이상.
- 40MB 넘는 찍어 둔 영상은 기본으로 **⚡ 영상 줄여서 올리기**(`src/lib/compress.js`): 영상을 한 번 재생하며 캔버스로 다시 녹화(긴 변 1280px·1.6Mbps, 가능하면 H.264 MP4). 걸리는 시간 = 영상 길이, 크기는 약 1/10(테스트: 20초 1080p 53MB → 7MB, 줄이기+올리기 22초). 재생이 10초 멈추거나(화면 꺼짐 등) 브라우저가 못 하면 원본을 그대로 올림. 줄이는 동안 화면 켜짐 유지·새 버전 새로고침 보류. 체크를 끄면 원본.
- 줄여도 원본보다 커지면 원본을 올림. 드라이브 용량도 1/10 로 준다(12/7 기준 영상 100개에 약 33GB).
- (추가) 재생하며 녹화하는 방식은 영상 길이만큼 걸려서, 먼저 **WebCodecs(폰 영상 칩)로 바로 다시 압축**한다(`compressFast`, 라이브러리 mediabunny 1.66.2 — 줄일 때만 불러옴, MPL-2.0). 긴 변 1280px·30fps·H.264·1.6Mbps·소리 없음, 회전은 프레임에 반영(세로 영상이 눕지 않게). 15초 동안 진행이 없거나 폰이 못 하면 재생하며 녹화 → 그것도 안 되면 원본. 테스트(소프트웨어 인코딩): 20초 1080p 53MB → 4~8MB, 10~15초. 폰은 하드웨어라 더 빠름. iPhone 은 iOS 16.4 이상에서 빠른 방법.

## 25. 명렬표로 반 명단 정리 · 정확도/자세 따로 채점 · 쏜 순서대로 O/X

- **반 명단 정리**(학급 목록 화면 「🧹 명렬표로 반 명단 정리」, `RosterCleanup` + `planCleanup` in `lib/roster.js`): 명렬표 시트를 통째로 붙여 넣으면 선생님 모든 반 학생(`admin_list_my_students`)과 비교해 [다른 반 학생]·[학번 다름]·[명렬표에 없음]·[앱에 그 반이 없음]·[직접 확인]과 빠진 학생을 보여 준다. 판단 순서: 제 반에 학번·이름 같음 → 맞음 / 다른 반 명렬표에 학번·이름이 똑같음 → 그 반으로(반 코드만 잘못 넣음) / 제 반에 같은 이름 하나 → 학번 맞추기 / 다른 반에 같은 이름 하나 → 그 반으로 / 여럿이면 직접 확인. 「한 번에 정리」: 옮기기·학번 맞추기(`admin_move_student`: 그 반에 같은 학번·이름 학생이 있으면 `admin_merge_students` 로 합침), 영상·기록 없는 명렬표 밖 학생 지우기(`admin_delete_student`), 다시 계산해 빠진 학생 넣기. `admin_merge_students` 는 이제 다른 반끼리도 합치고 옮긴 기록의 반 정보도 고친다.
- **반 바꾸기**: 반 화면 머리글의 반 이름이 고르는 칸 — 같은 탭 그대로 다른 반으로.
- **채점 보기**: 채점 탭 위 [전체 채점] [🎯 정확도(기록 영상)] [🧍 자세(자세평가 영상)]. 정확도/자세 모드는 그 영상 탭부터 열고 그 항목만 보이며, 「저장하고 다음 학생」은 그 영상을 낸 다음 학생으로. 고른 모드는 기기에 기억.
- **O/X 입력**(`ShotMarker`): 큰 「O 명중」「X 불발」을 누를 때마다 1번 → 2번 … 으로 채우고 "👉 N번째 화살" 표시. 칸을 누르면 그 발로 돌아가 고침, 「하나 지우기」·「처음부터」, 컴퓨터는 O/1/스페이스·X/0·백스페이스. 아직 안 쏜 발은 비어 있고(null), 덜 채우고 저장하면 "불발로 저장할까요?" 확인. 명단 정확도 칸에 OXOO… 표시.
- 배포: SQL(§ 명렬표로 반 명단 정리) — 함수 배포는 필요 없음.
- (추가) 영상 보면서 O/X: 정확도 칸이 보이는 채점 화면에서는 O/X 입력판(`ShotMarker compact`)이 화면 아래에 늘 떠 있고(`.shot-dock`), 영상은 화면 높이의 42%까지만(`.video-box.compact`). 8발을 다 채우면 입력판에 「저장하고 다음 학생 ▶」. 컴퓨터 키: O·1 명중, X·0 불발, 백스페이스 지우기, 스페이스 재생/멈춤, ←/→ 5초.
- (추가) **자동 저장**: 채점 값을 바꿀 때마다 0.7초 뒤 `admin_upsert_archery_grade` 로 저장(입력 안 한 발은 null 그대로 → 다시 열면 빈칸, 점수 계산에선 명중 아님). 화면을 떠날 때 남은 변경도 저장. 「저장」 버튼은 그대로(빈 발을 불발로 확정).
- (추가) **자세 입력판**: 자세 3항목을 크게 누르는 버튼(`PostureToggles`). 화면 아래 떠 있는 입력판에 자세(스탠스·드로우·앵커, 컴퓨터 S·D·A)와 O/X 가 함께 있어 어떤 영상을 보든 바로 누른다(정확도·자세 보기에서는 그 항목만). 영상은 화면 높이 38%까지. 입력판에 자동 저장 상태와 「다음 학생 ▶」.
- (추가) **⛶ 크게 보기**: 브라우저 기본 전체화면은 채점 칸을 가려서(채점 화면 영상은 `controlsList="nofullscreen"`), 영상 아래 「크게 보기」 → `body.theater` 로 같은 영상 요소를 화면 가득(넓은 화면: 영상 왼쪽 + 채점 칸 오른쪽 380px, 799px 이하: 영상 위 + 채점 칸 아래) 배치하고 가능한 기기는 문서 전체화면 요청. 입력판에 학생 이름·5초 앞뒤·재생/멈춤·속도. 다음 학생으로 넘어가도 유지, 「✕ 작게 보기」·Esc 로 나감.

## 26. 채점 화면에서 영상 불러오기가 오래 걸림 → 받으면서 바로 재생
- 원래는 드라이브 파일을 **통째로 다 받은 뒤** 재생했다. 그래서 큰 영상일수록 오래 기다려야 했다.
- 이제는 서비스워커가 영상을 중간에서 이어 준다(`public/drive-stream-sw.js`, `vite.config.js`의 workbox `importScripts`).
  - `<video src="/__drive/<파일ID>?t=토큰&api=…&size=…">` 요청을 받아 드라이브 `alt=media`에 **Range(조각) 요청**으로 넘긴다.
  - 드라이브는 Content-Range를 CORS로 보여 주지 않는다. 그래서 요청한 시작 위치, 받은 길이, 파일 크기로 다시 만들어 206으로 돌려준다.
  - 그 결과 앞부분만 받으면 재생이 시작되고, 건너뛴 곳은 그 부분만 받는다.
- 아래 경우에는 예전 방식(통째로 받기, `fetchDriveVideo`)으로 자동 전환한다.
  - 서비스워커가 페이지를 맡고 있지 않을 때(첫 방문 직후, 개발 서버): 1초 핑에 응답이 없으면 전환.
  - `<video>`에서 오류가 날 때: 토큰을 버리고(`forgetDriveToken`) 전환.
- 테스트: `stream-test.cjs`(빌드 결과물 + 서비스워커). 54MB 영상이 0.5초 만에 재생 준비, 15초로 건너뛰기, 재생 진행 확인.
- **12/10 보완 (끊김 불만):** 요청마다 드라이브로 넘기던 방식은 되감기·건너뛰기 때마다 드라이브에 새로 요청했고, 그때마다 응답이 오기까지 1초 가까이 기다려서 끊겼다. 서비스워커를 이렇게 바꿨다(`DRIVE_STREAM_*` 메시지).
  - 파일 하나를 처음부터 끝까지 한 줄로 쭉 받아 메모리에 모으고, `<video>` 조각 요청은 거기서 꺼내 준다. 먼 곳으로 건너뛰면 그 지점부터 받는 다운로드를 하나 더 연다.
  - 다른 영상을 열면 이전 영상 다운로드는 멈추고, 메모리는 최대 500MB까지만 쓴다(오래된 것부터 지움). 400MB가 넘는 파일은 예전처럼 그대로 넘긴다.
  - 인터넷이 영상 화질보다 느리면(폰 1080p ≈ 20Mbps) 어떤 방식으로 받아도 끊긴다. 그래서 재생을 누르거나 끊길 때 "끝까지 안 끊기려면 몇 초 더 받아야 하나"를 계산해서, 2초가 넘으면 멈추고 안내 띄움(`.stream-hold`, 「그냥 재생」 가능). 충분히 받으면 자동으로 재생한다.
  - 영상 밑에 받은 양 막대("영상 받는 중 NN% · 약 N초 남음" / "✓ 다 받았어요")를 보여 준다. 1초마다 묻는데, 이렇게 계속 물어야 서비스워커도 잠들지 않는다.
  - 지금 영상을 다 받으면 **다음 학생 영상을 미리 받는다**(`drivePrefetch`, AdminGrading의 `prefetch`). 「다음 학생」을 누르면 바로 나온다.
  - 테스트(가짜 드라이브에 MEDIA_BPS/MEDIA_TTFB로 속도 제한):
    - `hold-test.cjs`(2MB/s): 4초 기다린 뒤 끊김 0번, 다음 학생 영상 0.2초 만에 나옴, 드라이브에 다시 요청 안 함.
    - `seek-test.cjs`: 1.5MB/s에서 드라이브 요청 10번 → 3번.
  - 사파리(아이폰·아이패드)에서는 직접 확인 못 함. 실패하면 자동으로 "전부 받은 뒤 재생"으로 넘어간다.

## 27. 채점 메모 (12/10)
- 학생별 메모. 선생님만 본다. 점수와 따로 **`archery_grade_memos`** 테이블에 저장해서, 메모만 써도 "채점한 학생"으로 잡히지 않는다.
  - RPC: `admin_set_grade_memo(student, memo)`. 빈 글이면 지운다. 최대 2000자.
  - RPC: `admin_list_grade_memos(class)`.
- 화면(`AdminGrading.jsx`의 `MemoBox`):
  - 채점 칸(아래 고정 칸·크게 보기)에는 O/X 밑에 한 줄짜리 메모 칸. 누르면 넓어진다.
  - 채점 칸이 없을 때(미참여 등)는 메모 카드.
  - 0.8초 멈추면 자동 저장. 칸을 벗어나거나 화면을 떠날 때도 저장한다.
- 메모 칸에서 o/x/s/d/a/1/0/스페이스를 쳐도 채점 단축키가 동작하지 않는다(입력칸이면 무시).
- 명단 표에 「메모」 열(줄임, 마우스 올리면 전체)이 있고, CSV 내보내기 마지막 열에도 들어간다(쉼표·따옴표 처리).
- SQL을 아직 안 돌렸으면 목록은 조용히 빈 메모로 나온다. 저장할 때는 "새 SQL을 먼저 실행" 안내가 뜬다.
- 학생 합치기(`admin_merge_students`)를 하면 없어지는 쪽 학생의 메모는 같이 지워진다(cascade).
- 테스트: `memo-test.cjs`(9개 확인). 로컬 Postgres: 두 번 실행해도 문제없음, 저장·수정·삭제, 다른 선생님은 거부.
- **12/10 보완:** "체크하는 게 없어졌어"(크게 보기에서 O/X가 안 보임).
  - 원인은 🧍자세 모드였거나 「자율적 미참여」 체크였다. 모드는 localStorage에 남아서 다음에 열어도 그대로다.
  - 숨겨진 칸이 있으면 채점 칸 안에 이유와 다시 켜는 버튼(`DockHint`)을 띄운다: 「O/X도 같이 체크」·「자세도 같이 체크」(→ 전체 채점), 「미참여 풀기」.
  - 메모 칸에서 Enter나 Esc를 누르면 칸에서 빠져나와 O/X·S/D/A 단축키가 바로 다시 먹는다(Shift+Enter는 줄바꿈). 테스트: `hint-test.cjs`.

## 28. 🤖 AI 자세 추천 (채점 칸에서 관절 인식, 12/12)
- 채점 칸(자세 체크 아래)의 「🤖 AI 추천 (관절 인식)」 버튼을 누르면 이렇게 동작한다.
  - 지금 보는 영상을 보이지 않는 `<video>`로 따로 연다(`postureVideoRun.js`). 0.2초 이상 간격으로 최대 160장면을 넘기며 MediaPipe Pose **full** 모델로 관절을 찾는다(`loadPoseLandmarkerForAnalysis`).
  - **IMAGE 모드**를 쓴다: VIDEO 모드는 앞 장면을 이어받아 오차가 쌓였다. 같은 장면만 반복되는 영상에서 손~얼굴 거리가 0.07에서 0.5까지 벌어지는 것을 확인함.
  - 전부 선생님 기기 안에서만 돈다.
- 판단은 `postureVideo.js` `analyzePostureFrames`가 한다(순수 함수, `test-posture.mjs` 13개 확인).
  - 당기는 손: 팔을 든 장면에서 얼굴에 더 가까운 손.
  - 당긴 구간을 묶어 "몇 발"인지 센다.
  - 거리·높이·기울기는 **3D 좌표(worldLandmarks)**로 잰다. 뒤에서 비스듬히 찍으면 화면 좌표로는 손이 얼굴에서 떨어져 보였다. 흔들림·발 움직임만 화면 좌표로 잰다(3D는 엉덩이가 늘 원점).
  - 스탠스: 상체 기울기 ≤12°, 흔들림·발 움직임이 작으면 ✓. 18° 초과, 흔들림 0.08 초과, 발 0.3 초과면 ✗. 발이 잘 안 보이면 ?.
  - 드로우: 팔꿈치 높이(어깨 대비, 상체 길이 비율) ≤0.12이고 버티는 중 처짐 ≤0.12면 ✓. 높이 0.22 초과나 처짐 0.2 초과면 ✗.
  - 앵커: 각 발 뒷부분(버티는 순간)에서 손~얼굴(입·코) 거리 ≤0.35가 80% 이상이고 발마다 위치 차이 ≤0.12면 ✓. 절반 이상이 0.55 초과거나 위치 차이 0.16 초과면 ✗.
  - 나머지는 모두 ?.
- 화면(`AiPostureSuggest.jsx`):
  - 보통 화면에서는 칩 3개 한 줄로 접혀 있다(칩을 누르면 근거 장면으로 이동). 「이유 보기」로 펼친다. 크게 보기에서는 기본으로 펼친다.
  - 「추천대로 체크」를 누르면 ✓/✗만 반영하고 ?는 그대로 둔다. 이것도 자동 저장된다.
  - 결과는 드라이브 파일 id로 기억해서, 다시 열어도 분석을 다시 돌리지 않는다(새로고침하면 잊음).
- 채점 칸 높이가 바뀌면 아래 빈칸(`shot-dock-spacer`)도 따라 바뀐다(ResizeObserver).
- 실제 스크린샷(뒤에서 비스듬히, 당긴 순간)으로 만든 6초 영상 결과: 드로우 ✓, 앵커 ✓, 스탠스 ?(한쪽 발이 가려짐). 분석 4초. 테스트: `ai-test.cjs`(모델·wasm은 로컬 파일로 바꿔 끼움).
- 한계:
  - 실제 학생 영상 여러 개로 기준을 맞춰 보지는 못했다.
  - 앵커·활 든 팔은 촬영 각도에 따라 잘 틀린다.
  - 다음 단계: 선생님 판정과 AI 추천을 숫자로만 기록해서 기준 조정하기.

## 29. 평가한 영상 표시 (12/12)
- `video_submissions.reviewed_at` 열과 RPC `admin_mark_video_reviewed(id, reviewed)`(false면 지움)를 추가했다. 목록 RPC(`setof video_submissions`)는 새 열을 그대로 돌려준다.
- 자동 표시(`GradingForm.autoMark`):
  - 자세 체크(스탠스·드로우·앵커·미참여, AI 추천 반영 포함)를 하면 → 자세평가 영상에 표시. 지금 보는 영상이 자세 영상이면 그것, 아니면 그 학생의 최신 자세 영상.
  - O/X·정확도 미참여를 하면 → 기록 영상에 표시.
  - 「다음 학생」·「저장」을 누르면 → 지금 보는 영상에 표시.
  - 영상마다 요청은 한 번만 보낸다. SQL 전이라 실패해도 다시 보내지 않고, 목록 위에 안내가 뜬다.
- 화면:
  - 영상 위에 "✓ 평가한 영상 · 시각 [표시 지우기]" 또는 "아직 평가 안 한 영상 [✓ 평가함]".
  - 종류 탭에 ✓ / 「안 봄」. 여러 개면 고르는 칸에 "· ✓평가함 / · 안 봄".
  - 명단 표 영상 칸: 초록 ✓(평가함) / 주황 테두리(안 본 영상 있음).
  - 「👀 안 본 영상만 (N명)」으로 거르기.
  - 「다음 학생」은 안 본 영상이 있는 다음 학생을 먼저 고른다.
- 테스트: `review-test.cjs`(12개 확인). 로컬 Postgres: 두 번 실행해도 문제없음, 표시·지우기, 다른 선생님은 거부.
- 12/12 미제출 명단은 드라이브 파일 이름(`학번_이름_자세|기록_시각`, 휴지통 제외)을 명렬표(sheet.json 188명)와 맞춰서 뽑았다. 원본 파일: scratchpad `drive/status.json`.

## 30. 채점 칸에서 볼 영상 바꾸기 (12/12)
- 채점 칸(아래 고정 칸, 크게 보기의 옆·아래 칸) 맨 위에 「🧍 자세평가 영상 / 🎯 기록 영상」 버튼을 달았다. 지금 보는 종류는 색이 채워지고, 그 종류 영상이 없으면 "없음"으로 눌리지 않는다.
- 동작 방식:
  - GradingForm이 `kindReq {kind, at}`를 보낸다.
  - VideoReview는 `requestKind`를 받아, 렌더 중 상태를 맞추는 방식(effect 안 씀)으로 탭을 바꾼다.
  - 바뀐 종류는 `onSelect`/`onKindChange`로 `viewKind`에 다시 들어온다.
  - 크게 보기는 그대로 유지된다(새 영상 요소에도 크게 보기 CSS가 그대로 적용됨).
- 테스트: `kind-test.cjs`(PC·폰, 12개 확인).

## 31. 성찰(양궁 성장일지) 전원 만점 (12/14)
- 선생님 요청: "양궁 성장일지는 다 만점으로 체크".
- 앱: `AdminGrading.jsx`의 `DEFAULT_GRADE` 성찰 기본값을 0·0·0에서 **2·2·2(5점)**로 바꿨다. 새로 채점하는 학생은 처음부터 만점이고, 학생별로 낮출 수 있다.
- 이미 저장된 성적은 선생님이 SQL로 한 번에 바꾼다(성적 행이 있는 학생만, 없는 학생에게 행을 새로 만들지는 않음):
  `update archery_grades set sincerity=2, technique=2, lifelink=2, ref_absent=false, reflection_score=5, total_score=accuracy_score+posture_score+5, updated_at=now();`
  로컬 Postgres에서 확인: 서버 계산(admin_upsert_archery_grade)과 같은 총점이 나온다.
- 테스트 환경 메모: 가짜 구글 포트를 54500에서 **18500**으로 옮겼다. 54500은 임시(ephemeral) 포트 범위라 바깥으로 나가는 연결과 겹쳐 EADDRINUSE가 났다.
- **12/15 보완:** "채점 안 한 학생도 성찰은 최고점".
  - 명단 표의 「성찰」 칸과 CSV 내보내기에서, 성적 행이 없는 학생도 성찰 **5점**(CSV는 2·2·2·5)으로 나오게 했다.
  - DB에 성적 행을 새로 만들지는 않았다. 만들면 "채점한 학생"으로 잡혀서 「다음 학생」·명단 표시가 틀어진다. 정확도·자세·총점은 채점 전이면 "-" 그대로다.
  - 채점해서 저장하면 기본값(2·2·2)이 그대로 저장된다.

## 32. 📥 기록 엑셀로 받기 (12/22)
- 학급 목록 화면(`AdminTab` 「반 고르기」)에 `RecordsExport` 카드를 넣었다. 전체 반 또는 한 반을 골라 .xlsx 파일 하나로 받는다.
- 엑셀 라이브러리: `write-excel-file@4.1.1`(MIT, fflate만 씀). 누를 때만 불러온다.
- `src/lib/recordsExport.js`:
  - 기존 RPC로 반마다 불러온다: `admin_list_students`, `days`, `admin_list_reflection_questions_by_class`, `admin_list_shooting_logs`, `admin_list_reflections`, `admin_list_reflection_answers`.
  - 서버가 한 번에 최대 1000줄만 주므로 `.range()`로 나눠서 전부 받는다(`p_limit` 100000).
  - `buildRecordSheets`가 시트 5개를 만든다: 정확도 요약(학생별: 횟수·총 명중·명중률·최고·첫/마지막·일차별), 정확도 기록(일차별: 명중·불발·명중률·활 번호·조준 조언·조준기 전/후), 성장일지 모음(학생별, 세특 쓸 때 보기 좋게 일차 순으로 한 칸에), 성장일지(일차별: 사용한 방법·한 줄 기록·질문별 답), 성찰 질문별 답.
  - 파일 이름은 영어(`archery_records_all_월-일.xlsx`). 한글 파일 이름은 일부 브라우저에서 깨진다.
- SQL이나 함수 배포는 필요 없다. 테스트: `export-test.cjs`. 가짜 서버로 답 1101개가 모두 들어오는 것(1000줄 넘김 처리)을 확인하고, 시트 내용은 xlsx를 풀어서 확인했다.
