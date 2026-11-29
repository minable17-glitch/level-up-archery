# 구글 드라이브 연결 설정 (archery-drive 엣지 함수)

학생이 낸 수행평가 영상을 **그 학급 담당 선생님의 구글 드라이브**에 저장합니다.
선생님이 앱의 채점 탭에서 "구글 드라이브 연결"을 한 번 눌러 허락하면, 그 뒤로 학생은 구글 로그인 없이 올려도
선생님 드라이브 `양궁 수행평가 영상 › 학급 › 날짜` 폴더에 `학번_이름_시각.webm` 으로 들어갑니다.

- 선생님마다 따로 연결합니다(`teacher_drive` 표). 학생 영상은 자기 학급 선생님 드라이브로만 갑니다.
- 열쇠(refresh token)는 수파베이스 DB 에만 있고 이 함수만 읽습니다. 화면으로는 나가지 않습니다.
- 권한은 `drive.file` 하나: 이 앱이 만든 파일·폴더만 다룹니다.
- 영상은 학생 폰에서 드라이브로 바로 갑니다(함수는 업로드 주소만 열어 줌). 바로 못 가면 함수가 4MB 조각으로 대신 보냅니다.
- 제출 기록(`video_submissions`)은 함수가 드라이브 파일의 주인(appProperties.student_id)을 확인한 뒤에만 남깁니다.

## 1. 구글 클라우드: OAuth 클라이언트 만들기

파라런·캐치볼 때 만든 구글 클라우드 프로젝트를 그대로 써도 됩니다.

1. https://console.cloud.google.com/apis/credentials (위쪽에서 그 프로젝트 선택)
2. **+ 사용자 인증 정보 만들기 › OAuth 클라이언트 ID** → 애플리케이션 유형 **웹 애플리케이션**, 이름 `양궁`
3. **승인된 리디렉션 URI**(※ "승인된 JavaScript 원본" 칸이 아님)에 아래 한 줄:
   `https://uufwydjebpxydyjjseix.supabase.co/functions/v1/archery-drive`
4. 만들기 → **클라이언트 ID**와 **클라이언트 보안 비밀번호** 복사 (채팅에 붙여 넣지 말 것)
5. Google Drive API 사용 설정, OAuth 동의 화면 "프로덕션" 확인 (테스트 상태면 7일마다 연결이 끊김)

## 2. 수파베이스 비밀값

https://supabase.com/dashboard/project/uufwydjebpxydyjjseix/functions/secrets

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`

## 3. 함수 배포

https://supabase.com/dashboard/project/uufwydjebpxydyjjseix/functions

1. **Deploy a new function › Via Editor**, 이름 `archery-drive` (정확히)
2. `index.ts` 내용을 모두 지우고 이 폴더의 `index.ts` 전체를 붙여 넣기 → **Deploy**
3. 함수 설정에서 **Enforce JWT verification 끄기** → 저장
4. https://uufwydjebpxydyjjseix.supabase.co/functions/v1/archery-drive 를 열어 `{"ok":true,"service":"archery-drive","configured":true}` 확인

CLI: `supabase functions deploy archery-drive --no-verify-jwt --project-ref uufwydjebpxydyjjseix`

## 문제가 생기면

| 보이는 문구 | 할 일 |
|---|---|
| 드라이브 연결 함수(archery-drive)가 아직 배포되지 않았어요 | 3단계 (이름이 정확히 `archery-drive` 인지) |
| 엣지 함수 비밀값(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET)… / `configured:false` | 2단계 |
| 구글 화면에 "redirect_uri_mismatch" | 1단계 3번 주소가 한 글자도 틀리지 않았는지 |
| 로그인 정보가 없어요 / 401 (구글 허락 직후) | 3단계 3번 JWT 확인 끄기 |
| 선생님이 아직 구글 드라이브를 연결하지 않았어요 | 그 학급 선생님이 채점 탭에서 연결 |
| 구글 드라이브 연결이 끊겼어요 | 채점 탭에서 다시 연결 (동의 화면이 테스트 상태면 7일마다 끊김) |
