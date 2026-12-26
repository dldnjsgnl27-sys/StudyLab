# StudyLab

개인 공부 사이트 — 미국회계사(TCP·REG·AUD·FAR) · 세무사 2차(준비 중).

| 폴더 | 내용 |
|---|---|
| `web/` | 사이트 (빌드 없음 · Vercel Root Directory = `web`, Framework = Other) |
| `supabase/` | 기기 사이 동기화 표 SQL |
| `tests/` | 규칙·동기화 시험 `node --test tests/*.test.mjs` |

- TBS(시뮬레이션): `supabase/003_tbs.sql` 실행 → 로그인 → TBS → 「파일 가져오기」. 진행 기록은 `TBS_PROGRESS.md`.

기록은 이 브라우저에 먼저 저장되고, 오른쪽 위 「☁ 로그인」을 하면 PC·휴대폰이 같은 기록을 써요 (Supabase — `supabase/001_study_state.sql`, `web/config.js`).
- 가끔 「백업 받기」로 파일도 받아 두세요.
- 예전 「TCP · MCQ Lab」 기록: 예전 파일에서 「백업」 → 이 사이트 「복원」 → 「합치기」.
- 문제 넣기: 「＋ 문제 등록」에 붙여넣기(글·JSON) — 파일은 선택.
- GPT에서 푼 문제 올리기: `GPT_업로드_명령.md`의 명령을 GPT에 보내고, 답을 「📋 학습자료 통합 등록」에 붙여넣기.
- 동기화가 「permission denied」로 안 되면: Supabase SQL Editor에서 `supabase/002_grants.sql` 실행.
- 화면만 보기: 주소 끝에 `?demo=1`.
- E-chon(taxpilot)과는 저장소·배포·자료가 모두 따로예요.
