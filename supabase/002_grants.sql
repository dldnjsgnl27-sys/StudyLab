-- StudyLab 002 — 「permission denied for table study_state」 고치기
-- 원인: 2026-05-30 이후 만든 Supabase 프로젝트는 SQL로 만든 표를 사이트(Data API)에 자동으로 열어 주지 않아요.
--       RLS 정책이 있어도, 표에 GRANT(사용 허락)가 없으면 Postgres가 정책을 보기 전에 막아요.
-- 고치는 것: 로그인한 사람(authenticated)에게만 필요한 것만 허락 + 정책은 「로그인한 본인 줄만」.
--            로그인 안 한 사람(anon)은 아무것도 못 해요. 지우기(delete)는 아무도 못 해요.
-- StudyLab 프로젝트 SQL Editor → 붙여넣기 → Run. 다시 실행해도 자료는 안 지워요.

grant usage on schema public to authenticated;

-- 기록 표: 읽기 · 처음 만들기 · 고치기
revoke all on table public.study_state from anon, authenticated;
grant select, insert, update on table public.study_state to authenticated;
alter table public.study_state enable row level security;
drop policy if exists own on public.study_state;
create policy own on public.study_state for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- 이력 표: 읽기만 (넣기는 트리거가 함)
revoke all on table public.study_state_history from anon, authenticated;
grant select on table public.study_state_history to authenticated;
alter table public.study_state_history enable row level security;
drop policy if exists own_read on public.study_state_history;
create policy own_read on public.study_state_history for select to authenticated
  using (owner = (select auth.uid()));

-- 확인: 아래 결과에 authenticated · SELECT / INSERT / UPDATE (study_state), SELECT (history) 가 보이면 성공
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name in ('study_state', 'study_state_history') and grantee in ('anon', 'authenticated')
order by table_name, grantee, privilege_type;
