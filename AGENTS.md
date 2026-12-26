# StudyLab — Codex 작업 안내

이 파일은 Codex가 이 저장소를 열 때 자동으로 읽어요. (내용은 CLAUDE.md와 같음 — 고칠 때 둘 다)

## 사용자
- 회계법인 세무 실무자. **코딩을 모름.** 설명은 짧게, 한 일 / 할 일만. 긴 글 싫어함.
- 한국어로 답할 것. 버튼·메뉴 이름은 화면에 보이는 그대로.
- 공부용 사이트: 맨 위 탭 **미국회계사**(TCP·REG·AUD·FAR) · **세무사 2차**(준비 중). 지금은 미국회계사 TCP부터. 「StudyLab」 로고 = 목표관리(2026-12-15).
- 사용자가 정한 세 가지 (2026-12-14): ① 회독 문제풀이(해석·단어·개념 — 「해설」은 2026-12-14 「개념」으로 이름 바꿈, 출제의도는 2026-12-15 개념 탭 안으로, 저장 이름은 `explain`·`intent` 그대로) ② 영어단어장 ③ 개념 플래시카드(이론정리 탭 안)

## E-chon과 따로 (가장 중요)
- 이 저장소는 E-chon(`taxpilot`)과 **완전히 별개**. E-chon 저장소·Vercel 프로젝트·Supabase 프로젝트를 읽거나 고치지 않음.
- 화면 모양만 E-chon(`taxpilot/web/style.css`)과 같은 색·글꼴·탭 모양을 씀 (값을 복사해 옴 — 파일을 같이 쓰지 않음).

## 구조 (빌드 없음 · `web/` 폴더 그대로 배포)
| 파일 | 내용 |
|---|---|
| `web/index.html` · `web/style.css` | 화면 틀 · E-chon과 같은 색·글꼴 |
| `web/app.js` | 맨 위 「StudyLab」 로고 = 목표관리(`ui.top = "home"`) · 맨 위 탭(미국회계사·세무사 2차) · 과목 탭(TCP·REG·AUD·FAR) · 백업 받기 / 복원(합치기·통째로 바꾸기) · 오른쪽 위 ☁ 로그인·동기화 상태(로그인 창, 창으로 돌아오면 서버 확인·떠나면 바로 올림) |
| `web/goals-page.js` · `web/goals-core.js` | **목표관리** (2026-12-15, 로고 누르면 · 모양은 E-chon 홈 업무관리와 같게) — 왼쪽 오늘 할 일(‹ › 다른 날 · 「지난 날 못 끝낸 일」 최근 2주 → 「오늘로」/「모두 오늘로」) · 가운데 주별 목표 / 월별 목표 · 오른쪽 연간 목표 + 진행도(오늘·주·달·연 막대, 오늘 푼 문제) + **이번 주 남은 할 일**(할당량은 「N문제 남음」·하루 몇 문제, 나머지는 완료 안 된 목표) · 항목: 글 누르면 고치기 · 상태 시작 전→진행 중→완료 · ✕ 두 번(「지울까요?」) · 「🎯 문제 할당량」(과목·문제 수 → 그 기간 `attempts`의 `at`으로 자동 셈, retry 안 셈) · 저장 `goals{day·week(월요일 키)·month·year}` 항목 `{id,t,st,upd,del?,moved?,quota?}` — 지우면 `del` 표시만(기기 합칠 때 안 되살아남), 합치기는 같은 id면 `upd` 늦은 쪽 · 시험 `tests/goals.test.mjs` |
| `web/mcq-page.js` | 과목 화면 — 왼쪽 섹션 목록(진도) · 안쪽 탭 맨 왼쪽 **총괄표**(2026-12-15: 문제 / 가장 최근 정답 / 해석 / 회독횟수 / 정답률 / 평균 풀이시간 · 맨 위 진도율·한 번이라도 푼 문제·1회독 걸리는 시간(평균×문항수, 다 푼 회독 실제 시간)·전체 정답률 · 머리글 눌러 정렬 · 번호 누르면 그 문제로) · MCQ(회독·오답만·즐겨찾기 · 글자 크기 가−/가＋(`U().fs`, CSS `--fs`) · 해석/**단어**/**개념**(2026-12-15: 출제의도를 개념 탭 안으로 합침 · 개념·출제의도는 사용자가 직접 씀, GPT 정리엔 안 넣음 · 저장은 `explain`·`intent` 그대로) — 한 번에 한 칸만 열림(하나 누르면 나머지 닫힘) · 단어 탭 = `interp.words` 한 줄씩 ＋(영어단어장에)·✕(이 문제에서 지움 + 이 문제에서 넣은 영어단어장 단어도)·직접 추가 · 저장된 칸은 버튼에 초록 점 · 개념의 「용어 | 설명」 줄 → 「🃏 개념 카드로」(단원 고르기, 문제번호 연결)) · TBS(과목별) · 이론정리(섹션×단원 1~6: 📝 이론 노트 / 🃏 개념 카드 — 추가·여러 개 붙여넣기·「이론 노트에서 만들기」(후보 미리보기에서 골라 만듦)·단원/섹션 전체·모르는 카드만) · 영어단어장(섹션별/과목 전체 · 직접 추가·붙여넣기 · 뜻 가리기 · 외울/외운 단어 · 나온 문제로 가기 · 카드로 외우기 영→뜻/뜻→영) · 통계 · **「＋ 문제 등록」**(붙여넣기만으로 됨 — 글·JSON, 파일(JSON·Word·텍스트)은 선택 · 섹션 지정 · 같은 번호 「기존 유지 / 새 내용으로 수정」) · **「📋 학습자료 통합 등록」**(ChatGPT 정리 붙여넣기 한 번 → 문제 원문·정답(새 번호면 문제로 등록)·전체해석·직독직해·암기단어→영어단어장·개념·출제의도·플래시카드→개념 카드(없으면 개념의 「용어 | 설명」 줄) · 미리보기 표(새 문제/수정/기존 유지/변경 없음/자료 추가/오류)·오류는 빼고 등록 · 「암기단어를 영어단어장에도 바로 넣기」는 기본 꺼짐(2026-12-15 — 문제 「단어」 탭에서 ＋로 골라 넣음, 고른 값 `U().regWords` 기억)) · TBS 「📋 TBS 붙여넣기」 — GPT 명령문은 `GPT_업로드_명령.md` (2026-12-14) |
| `web/flash.js` | 카드 공부 화면 (영어단어장·개념 카드 공용 · 개념 카드는 Q./A. 머리 표시) — 카드 누르기/Space 뒤집기 · → 알아요 · ← 모름(이번 공부 끝에 다시) · 끝나면 「다시 본 카드만 한 번 더」. 탭·섹션을 바꾸면 끝남 |
| `web/mcq-core.js` | 규칙(화면 없음) — 붙여넣기 등록 `parseStudyText`(글) · `jsonEntries`(JSON) → `planRegistration`(미리보기·검사: 문제는 추가만, 같은 번호는 고른 대로, 단어·카드 중복 빼기) → `applyRegistration`(회독·풀이 기록 안 건드림) · 문제 읽기·Word(.docx) 읽기·성적·옛 백업 옮기기(`migrate`)·합치기(`mergeStores`)·TBS 채점 · 카드 붙여넣기 형식(`parseCards` — Q./A. 두 줄 · 「Q. … / A. …」 한 줄 · 「앞 | 뒤」, 앞의 Q./A. 머리는 `stripQ`/`stripA`로 뗌, 화면에서 Q./A.를 붙여 보여줌) · 이론 노트 → 카드 후보(`cardsFromTheory`: 「용어: 설명」 줄 · 「## 제목」+내용 · Q/A) |
| `web/store.js` | 저장 — 이 브라우저 localStorage `studylab_store_v1`에 먼저, 저장할 때마다 `hooks.afterSave` → sync.js |
| `web/sync.js` | 기기 사이 동기화 (Supabase 표 `study_state`, 한 사람당 `main`(기록) · `data`(문제·TBS — 바뀔 때만) 두 줄) — 1.5초 뒤 올림 · `rev`로 겹침 확인: 서버가 그대로면 올림 / 바뀌었고 이 기기에 안 올린 변경이 없으면 받음(지운 것도 따라감) / 둘 다 바뀌면 `mergeStores`로 합침 · 이 기기·계정 첫 로그인은 합치기(전 기록 `studylab_store_v1_before_sync`에 보관) · 시험 `tests/sync.test.mjs`(가짜 서버로 두 기기) |
| `web/config.js` | Supabase 주소·**publishable 키만** (비면 동기화 안 보임, 이 기기에만 저장) |
| `supabase/002_grants.sql` | 「permission denied for table study_state」 고치기 — 2026-05-30 이후 만든 Supabase 프로젝트는 표에 GRANT가 따로 필요(RLS만으론 안 됨) · authenticated에만 select·insert·update(이력은 select) · anon 없음 · 정책은 로그인한 본인 줄만 |
| `supabase/001_study_state.sql` | 동기화 표 + 본인만(RLS) + 이력 보관 `study_state_history`(10분마다 한 벌, main 60·data 10) — StudyLab 전용 새 프로젝트 SQL Editor에서 Run |
| `web/tbs-page.js` · `web/tbs-ws.js` · `web/tbs-db.js` · `web/tbs-core.js` · `web/tbs.css` | **TBS 시뮬레이션** (2026-12-26 · TCP 1~4의 MCQ 옆 「TBS」 탭 = 그 단원 문제만, REG·AUD·FAR은 예전 탭 그대로) — 문제·오답노트·실전모의고사·푸는 방법(`web/tbs-guide.js`) · 풀이 화면(개념학습/실전/복습, 자료 창, 계산기, 계산표, 형광펜, 셀별 채점·해설, 최초/연쇄 오류, 변형 문제) · 관리(고치기·이력·JSON) · 진행 기록은 `TBS_PROGRESS.md` |
| `supabase/003_tbs.sql` | TBS 표·권한·서버 채점 — 교재 문제·정답은 이 표에만(비공개). 정답표는 제출 뒤 함수로만 받음 |
| `web/ui.js` | 알림·확인창·모달 |
| `web/demo-data.js` | 주소 끝 `?demo=1` → 샘플 문제로 화면만 (저장 안 함) |
| `GPT_업로드_명령.md` | GPT에 10문제마다 보내는 업로드용 명령 (이 형식을 바꾸면 `parseBulk`·시험 `tests/fixtures/gpt-upload-sample.txt`도 같이) |
| `tests/` | 시험 `node --test tests/*.test.mjs` · Word 시험 파일 다시 만들기 `python3 tests/make-fixtures.py` |

- 예전 「TCP · MCQ Lab」(한 파일 HTML)을 옮긴 것. 규칙은 그대로 + 과목 구분 추가.
- 저장값(맨 위 설명은 `mcq-core.js` 머리글): 출제의도 `intent[문제번호]` · 영어단어장 `wordbook[섹션]`(예전 이름 암기장 — 키 이름은 그대로, `done` = 외움, `q` = 나온 문제) · 개념 카드 `cards[섹션] = [{ id, unit, front, back, known, seen, last, q(나온 문제) }]`
- 섹션 = 문제번호 앞부분: `T2-…` → TCP2 · `R1-…` → REG1 · `A3-…` → AUD3 · `F1-…` → FAR1 (`deriveSectionId`).

## 배포
- GitHub에 올리면 Vercel이 자동 배포. Vercel 설정: **Root Directory = `web`**, Framework = **Other** (E-chon과 같은 방식).
- 저장은 주소(도메인)마다 따로라서, 주소가 바뀌면 옛 주소에서 「백업 받기」 → 새 주소에서 「복원」.

## 꼭 지킬 것
1. **학습기록 덮어쓰기 금지.** 동기화도 같은 원칙 — 서버 rev가 바뀌었는데 이 기기 변경이 있으면 덮지 말고 합치기 (`sync.js`를 고치면 `tests/sync.test.mjs` 통과 확인). `attempts`(그 회독에서 처음 고른 답 = 성적)는 한 번 쓰면 안 바뀜. 「오답만」에서 다시 푼 것은 `retry`(성적에 안 들어감).
2. 문제 데이터를 다시 올려도 기록은 **문제번호(number)** 로 이어짐 — 번호 규칙을 바꾸지 않기.
3. 섹션은 **숨기기만** (문제·기록 안 지움). 지우는 기능을 새로 만들면 확인창 필수.
4. 저장 모양을 바꾸면 `migrate()`가 옛 모양도 받게 하고 시험(`tests/core.test.mjs`) 추가. 옛 「MCQ Lab」 백업(version 1)은 계속 복원돼야 함.
5. 불러오기 실패 시 원본 보관 / 보관 못 하면 저장 멈춤 (`store.js`) — 이 장치를 빼지 않기.
   등록(붙여넣기)은 문제를 **추가만** — 같은 번호는 사용자가 「새 내용으로 수정」을 고를 때만 바꿈. 시험: `tests/core.test.mjs` 「등록」들 · 샘플 `tests/fixtures/unified-sample.txt`.
6. Supabase를 붙일 때: **E-chon과 다른 새 프로젝트**. secret/service_role 키는 절대 코드에 넣지 않기 (publishable 키만, 자료 보호는 RLS).
7. 아직 동작 안 하는 버튼은 `disabled` + title 안내 (모양만 있는 버튼 금지).
8. 교재 문제 데이터(JSON·Word)는 저장소에 올리지 않음 — 사이트에서 「＋ 문제 데이터 올리기」로.
9. 커밋 메시지는 한국어로 무엇을 바꿨는지.
10. 이 저장소는 **공개** — TBS 지문·정답·해설·원본 쪽 그림을 코드·시험·문서에 넣지 않기. 채점 규칙은 `tbs-core.js`와 `003_tbs.sql` 둘을 같이 고치기.

## 다음 할 일
- [x] 동기화 코드 (2026-12-14) — `sync.js` · `supabase/001_study_state.sql`
- [x] StudyLab 전용 Supabase 프로젝트 `emuhlipxlroknmshxjqs`(서울, Free) · 로그인 계정 1개(대시보드에서 만듦) · `config.js`에 URL·publishable 키 (2026-12-14)
- [ ] 사용자: `supabase/002_grants.sql` 실행 (2026-12-14 「permission denied for table study_state」 — 사이트는 「⚠ Supabase 권한 필요」로 보여 주고 이 기기에만 저장, 30초~5분마다 다시 시도) → PC 먼저 로그인 → 휴대폰 · 「Allow new users to sign up」 끄기 권장
- [ ] 세무사 2차 과목 탭 (과목 구성 받으면)
- [ ] REG·AUD·FAR 문제 데이터 (같은 화면 그대로 씀)
