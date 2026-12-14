-- StudyLab 001 — 기기 사이 동기화 표 (PC·휴대폰 같은 기록)
-- StudyLab 전용 새 Supabase 프로젝트에서: 왼쪽 SQL Editor → 이 내용 전체 붙여넣기 → Run
-- 다시 실행해도 자료는 안 지워요. (E-chon 프로젝트에서 실행하지 마세요)
-- ⚠ 2026-05-30 이후 만든 프로젝트는 표를 만든 뒤 GRANT가 꼭 필요해요 — 이 파일 맨 아래에 넣어 뒀어요 (따로 고칠 때는 002_grants.sql)

-- ① 기록 표: 한 사람당 두 줄 — main(회독·풀이·해석·개념·단어장·카드·이론) · data(올린 문제·TBS)
create table if not exists study_state (
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null check (key in ('main', 'data')),
  value jsonb not null,
  rev bigint not null default 1,                 -- 고친 횟수 (겹침 확인용)
  updated_at timestamptz not null default now(),
  primary key (owner, key)
);
alter table study_state enable row level security;
drop policy if exists own on study_state;
create policy own on study_state for all to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- ② 이력 보관: 고칠 때 바로 전 내용을 10분에 한 번씩 남김 (main 60개 · data 10개) → 날아가도 되살릴 수 있게
create table if not exists study_state_history (
  id bigserial primary key,
  owner uuid not null,
  key text not null,
  value jsonb not null,
  rev bigint,
  updated_at timestamptz,
  saved_at timestamptz default now()
);
alter table study_state_history enable row level security;
drop policy if exists own_read on study_state_history;
create policy own_read on study_state_history for select to authenticated using (owner = (select auth.uid()));
-- 넣기는 아래 트리거만 (화면에서 고치거나 지울 수 없음)

create or replace function study_state_keep() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from study_state_history h
                 where h.owner = old.owner and h.key = old.key and h.saved_at > now() - interval '10 minutes') then
    insert into study_state_history (owner, key, value, rev, updated_at) values (old.owner, old.key, old.value, old.rev, old.updated_at);
    delete from study_state_history h where h.owner = old.owner and h.key = old.key
      and h.id not in (select id from study_state_history x where x.owner = old.owner and x.key = old.key
                       order by id desc limit (case when old.key = 'data' then 10 else 60 end));
  end if;
  return new;
end $$;
drop trigger if exists study_state_keep on study_state;
create trigger study_state_keep before update on study_state for each row execute function study_state_keep();

-- ③ 사이트(로그인한 사람)에 허락 — 이게 없으면 「permission denied for table study_state」
grant usage on schema public to authenticated;
revoke all on table public.study_state from anon;
revoke all on table public.study_state_history from anon;
grant select, insert, update on table public.study_state to authenticated;
grant select on table public.study_state_history to authenticated;
