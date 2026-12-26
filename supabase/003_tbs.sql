-- StudyLab 003 — TBS(시뮬레이션) 전용 표 · 서버 채점
-- StudyLab 프로젝트 SQL Editor → 이 내용 전체 붙여넣기 → Run. 다시 실행해도 자료는 안 지워요.
-- 기존 기록 표(study_state · study_state_history)는 고치지 않아요. 맨 처음에 한 벌 복사만 해 둬요.

-- ⓪ 기존 기록 백업 (처음 한 번만) — 되돌릴 때는 맨 아래 「되돌리기」 참고
create table if not exists public.study_state_backup_tbs as select *, now() as backed_up_at from public.study_state;
alter table public.study_state_backup_tbs enable row level security;
revoke all on table public.study_state_backup_tbs from anon, authenticated;

-- ① 볼 수 있는 사람 · 고칠 수 있는 사람 (admin) — 여기에 없는 계정은 로그인해도 교재 자료를 못 봐요
create table if not exists public.tbs_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'reader' check (role in ('reader', 'admin'))
);
insert into public.tbs_members (user_id, role)
  select id, 'admin' from auth.users order by created_at limit 1          -- 맨 처음 만든 계정(본인)을 관리자로
  on conflict (user_id) do nothing;

-- ② 문제(지문·표·자료·해석) / 정답·해설 / 원본 쪽 그림 / 수정 이력
create table if not exists public.tbs_problems (
  id text primary key, unit text not null, sort int not null default 0,
  pub jsonb not null, study jsonb not null default '{}'::jsonb,
  version int not null default 1, updated_at timestamptz not null default now()
);
create table if not exists public.tbs_keys (                               -- 정답표: 화면에서 바로 읽을 수 없음 (아래 함수로만)
  id text primary key references public.tbs_problems(id) on delete cascade,
  key jsonb not null, gen jsonb
);
create table if not exists public.tbs_pages (page int primary key, data text not null);
create table if not exists public.tbs_revisions (
  rid bigserial primary key, id text not null, version int not null, snapshot jsonb not null, note text, saved_at timestamptz not null default now()
);

-- ③ 풀이 기록 / 쓰던 답안 — 한 사람 것은 본인만
create table if not exists public.tbs_attempts (
  id uuid primary key, owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  problem_id text not null, kind text not null check (kind in ('main', 'retry', 'mock', 'variant')),
  round_id text, round text, answers jsonb not null, result jsonb not null, score numeric not null default 0,
  time_ms bigint not null default 0, key_version int, meta jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists tbs_attempts_owner on public.tbs_attempts (owner, problem_id, created_at);
create table if not exists public.tbs_drafts (
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null, value jsonb not null, upd bigint not null default 0, primary key (owner, id)
);

-- ④ 권한 (RLS)
create or replace function public.tbs_role() returns text language sql stable security definer set search_path = '' as
$$ select role from public.tbs_members where user_id = (select auth.uid()) $$;

alter table public.tbs_members   enable row level security;
alter table public.tbs_problems  enable row level security;
alter table public.tbs_keys      enable row level security;
alter table public.tbs_pages     enable row level security;
alter table public.tbs_revisions enable row level security;
alter table public.tbs_attempts  enable row level security;
alter table public.tbs_drafts    enable row level security;

drop policy if exists own_read on public.tbs_members;
create policy own_read on public.tbs_members for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists member_read on public.tbs_problems;
create policy member_read on public.tbs_problems for select to authenticated using ((select public.tbs_role()) is not null);
drop policy if exists member_read on public.tbs_pages;
create policy member_read on public.tbs_pages for select to authenticated using ((select public.tbs_role()) is not null);
drop policy if exists own_read on public.tbs_attempts;
create policy own_read on public.tbs_attempts for select to authenticated using (owner = (select auth.uid()));
drop policy if exists own_meta on public.tbs_attempts;
create policy own_meta on public.tbs_attempts for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists own on public.tbs_drafts;
create policy own on public.tbs_drafts for all to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
-- tbs_keys · tbs_revisions 는 정책이 없음 = 아무도 바로 못 읽음

revoke all on table public.tbs_members, public.tbs_problems, public.tbs_keys, public.tbs_pages, public.tbs_revisions, public.tbs_attempts, public.tbs_drafts from anon, authenticated;
grant usage on schema public to authenticated;
grant select on table public.tbs_members, public.tbs_problems, public.tbs_pages, public.tbs_attempts to authenticated;
grant update (meta) on table public.tbs_attempts to authenticated;                 -- 오답 유형·메모만 고침 (답안·점수는 못 고침)
grant select, insert, update on table public.tbs_drafts to authenticated;

-- ⑤ 숫자 읽기 · 채점 (web/tbs-core.js 의 normNum · gradeCells 와 같은 규칙)
create or replace function public.tbs_num(v text) returns numeric language plpgsql immutable set search_path = '' as $$
declare s text := translate(regexp_replace(coalesce(v, ''), '[[:space:]' || chr(160) || ']', '', 'g'), chr(8722) || chr(8211) || chr(8212), '---'); neg boolean := false;
begin
  if s = '' then return null; end if;
  if s ~ '^-?\$?\(.*\)$' then neg := left(s, 1) <> '-'; s := regexp_replace(s, '^-?\$?\((.*)\)$', '\1'); end if;
  s := regexp_replace(replace(replace(s, '$', ''), ',', ''), '%$', '');
  if left(s, 1) = '-' then neg := not neg; s := substr(s, 2); end if;
  if s !~ '^([0-9]+\.?[0-9]*|\.[0-9]+)$' then return 'NaN'::numeric; end if;
  return case when neg then -(s::numeric) else s::numeric end;
end $$;
create or replace function public.tbs_text(v text) returns text language sql immutable set search_path = '' as
$$ select lower(regexp_replace(btrim(coalesce(v, ''), E' \t\n\r'), '\s+', ' ', 'g')) $$;
create or replace function public.tbs_date(v text) returns text language plpgsql immutable set search_path = '' as $$
declare m text[];
begin
  m := regexp_match(btrim(coalesce(v, '')), '^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$');
  if m is not null then return m[1] || '-' || lpad(m[2], 2, '0') || '-' || lpad(m[3], 2, '0'); end if;
  m := regexp_match(btrim(coalesce(v, '')), '^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$');
  if m is not null then return m[3] || '-' || lpad(m[1], 2, '0') || '-' || lpad(m[2], 2, '0'); end if;
  return lower(btrim(coalesce(v, '')));
end $$;
create or replace function public.tbs_grade_cells(p_key jsonb, p_ans jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare c record; v text; kind text; r text; n numeric; cells jsonb := '{}'; ok int := 0; bad int := 0; blank int := 0; pend int := 0; total int; hit boolean;
begin
  for c in select key as id, value as k from jsonb_each(p_key -> 'cells') loop
    v := p_ans ->> c.id; kind := coalesce(c.k ->> 'k', 'money');
    if c.k ->> 's' = 'pending' then r := 'pend'; pend := pend + 1;
    elsif public.tbs_text(v) = '' then r := 'blank'; blank := blank + 1;
    else
      if kind in ('money', 'num', 'pct') then
        n := public.tbs_num(v);
        select coalesce(bool_or(n <> 'NaN'::numeric and abs(public.tbs_num(a) - n) <= coalesce((c.k ->> 'tol')::numeric, 0)), false) into hit
          from (select c.k ->> 'a' as a union all select jsonb_array_elements_text(coalesce(c.k -> 'alt', '[]'))) x;
      elsif kind = 'date' then
        select coalesce(bool_or(public.tbs_date(a) = public.tbs_date(v)), false) into hit from (select c.k ->> 'a' as a union all select jsonb_array_elements_text(coalesce(c.k -> 'alt', '[]'))) x;
      else
        select coalesce(bool_or(public.tbs_text(a) = public.tbs_text(v)), false) into hit from (select c.k ->> 'a' as a union all select jsonb_array_elements_text(coalesce(c.k -> 'alt', '[]'))) x;
      end if;
      if hit then r := 'ok'; ok := ok + 1; else r := 'bad'; bad := bad + 1; end if;
    end if;
    cells := cells || jsonb_build_object(c.id, r);
  end loop;
  total := ok + bad + blank;
  return jsonb_build_object('cells', cells, 'ok', ok, 'bad', bad, 'blank', blank, 'pend', pend, 'total', total, 'score', case when total > 0 then round(ok * 100.0 / total, 1) else 0 end);
end $$;

-- ⑥ 제출: 채점하고 기록한 뒤에야 정답·해설을 돌려줌. 같은 제출(id)이 두 번 와도 한 번만 기록
create or replace function public.tbs_submit(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); k jsonb; ver int; res jsonb; a public.tbs_attempts; knd text := coalesce(p ->> 'kind', 'main');
begin
  if uid is null or public.tbs_role() is null then raise exception 'tbs: no access' using errcode = '42501'; end if;
  select x.key, q.version into k, ver from public.tbs_keys x join public.tbs_problems q on q.id = x.id where x.id = p ->> 'problem_id';
  if k is null then raise exception 'tbs: no such problem'; end if;
  select * into a from public.tbs_attempts where id = (p ->> 'id')::uuid and owner = uid;
  if not found then
    if knd = 'variant' then res := p -> 'result'; else res := public.tbs_grade_cells(k, coalesce(p -> 'answers', '{}')); end if;
    insert into public.tbs_attempts (id, owner, problem_id, kind, round_id, round, answers, result, score, time_ms, key_version, meta, created_at)
    values ((p ->> 'id')::uuid, uid, p ->> 'problem_id', knd, p ->> 'round_id', p ->> 'round', coalesce(p -> 'answers', '{}'), res, coalesce((res ->> 'score')::numeric, 0),
            coalesce((p ->> 'time_ms')::bigint, 0), ver, coalesce(p -> 'meta', '{}'), coalesce((p ->> 'created_at')::timestamptz, now()))
    returning * into a;
  end if;
  return jsonb_build_object('attempt', to_jsonb(a), 'key', case when knd = 'variant' then null else k end);
end $$;
-- 복습: 이미 제출한 문제만 정답·해설을 볼 수 있음
create or replace function public.tbs_review(p_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if public.tbs_role() is null then raise exception 'tbs: no access' using errcode = '42501'; end if;
  if not exists (select 1 from public.tbs_attempts where owner = (select auth.uid()) and problem_id = p_id and kind <> 'variant') then return null; end if;
  return (select key from public.tbs_keys where id = p_id);
end $$;
-- 변형 연습용 틀 (원본을 한 번 이상 제출한 뒤)
create or replace function public.tbs_gen(p_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if public.tbs_role() is null then raise exception 'tbs: no access' using errcode = '42501'; end if;
  if not exists (select 1 from public.tbs_attempts where owner = (select auth.uid()) and problem_id = p_id and kind <> 'variant') then return null; end if;
  return (select gen from public.tbs_keys where id = p_id);
end $$;

-- ⑦ 관리자: 전체 보기 · 저장(고치기 전 내용은 이력에) · 이력 · 원본 쪽 그림
create or replace function public.tbs_admin_get(p_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if public.tbs_role() is distinct from 'admin' then raise exception 'tbs: admin only' using errcode = '42501'; end if;
  return (select jsonb_build_object('id', q.id, 'unit', q.unit, 'sort', q.sort, 'pub', q.pub, 'study', q.study, 'key', k.key, 'gen', k.gen, 'version', q.version)
          from public.tbs_problems q join public.tbs_keys k on k.id = q.id where q.id = p_id);
end $$;
create or replace function public.tbs_admin_save(p jsonb, p_note text default '') returns int language plpgsql security definer set search_path = '' as $$
declare old jsonb; v int; pid text := p ->> 'id';
begin
  if public.tbs_role() is distinct from 'admin' then raise exception 'tbs: admin only' using errcode = '42501'; end if;
  if coalesce(pid, '') = '' or p -> 'pub' is null or p -> 'key' -> 'cells' is null then raise exception 'tbs: bad data'; end if;
  old := public.tbs_admin_get(pid);
  if old is null then
    insert into public.tbs_problems (id, unit, sort, pub, study) values (pid, p ->> 'unit', coalesce((p ->> 'sort')::int, 0), p -> 'pub', coalesce(p -> 'study', '{}'));
    insert into public.tbs_keys (id, key, gen) values (pid, p -> 'key', nullif(p -> 'gen', 'null'::jsonb));
    return 1;
  end if;
  if old -> 'pub' = p -> 'pub' and old -> 'study' = coalesce(p -> 'study', '{}') and old -> 'key' = p -> 'key' and coalesce(old -> 'gen', 'null') = coalesce(p -> 'gen', 'null') then return (old ->> 'version')::int; end if;   -- 같은 내용이면 그대로 (중복 업로드 방지)
  insert into public.tbs_revisions (id, version, snapshot, note) values (pid, (old ->> 'version')::int, old, p_note);
  update public.tbs_problems set unit = coalesce(p ->> 'unit', unit), sort = coalesce((p ->> 'sort')::int, sort), pub = p -> 'pub', study = coalesce(p -> 'study', '{}'), version = version + 1, updated_at = now() where id = pid returning version into v;
  update public.tbs_keys set key = p -> 'key', gen = nullif(p -> 'gen', 'null'::jsonb) where id = pid;
  return v;
end $$;
create or replace function public.tbs_admin_revisions(p_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if public.tbs_role() is distinct from 'admin' then raise exception 'tbs: admin only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('rid', rid, 'version', version, 'note', note, 'saved_at', saved_at) order by rid desc), '[]') from public.tbs_revisions where id = p_id);
end $$;
create or replace function public.tbs_admin_restore(p_rid bigint) returns int language plpgsql security definer set search_path = '' as $$
declare s jsonb;
begin
  if public.tbs_role() is distinct from 'admin' then raise exception 'tbs: admin only' using errcode = '42501'; end if;
  select snapshot into s from public.tbs_revisions where rid = p_rid;
  if s is null then raise exception 'tbs: no such revision'; end if;
  return public.tbs_admin_save(s, '복원 v' || (s ->> 'version'));
end $$;
create or replace function public.tbs_admin_page(p_page int, p_data text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.tbs_role() is distinct from 'admin' then raise exception 'tbs: admin only' using errcode = '42501'; end if;
  insert into public.tbs_pages (page, data) values (p_page, p_data) on conflict (page) do update set data = excluded.data;
end $$;

-- ⑧ 함수 실행 허락 — 로그인한 사람만 (안에서 다시 member/admin 확인)
do $$ declare f text; begin
  foreach f in array array['tbs_role()', 'tbs_num(text)', 'tbs_text(text)', 'tbs_date(text)', 'tbs_grade_cells(jsonb,jsonb)', 'tbs_submit(jsonb)', 'tbs_review(text)', 'tbs_gen(text)',
    'tbs_admin_get(text)', 'tbs_admin_save(jsonb,text)', 'tbs_admin_revisions(text)', 'tbs_admin_restore(bigint)', 'tbs_admin_page(int,text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
revoke all on sequence public.tbs_revisions_rid_seq from anon, authenticated;

-- 확인: 관리자 1명 · 백업 줄 수가 보이면 성공
select (select count(*) from public.tbs_members where role = 'admin') as admins, (select count(*) from public.study_state_backup_tbs) as backup_rows, (select count(*) from public.study_state) as current_rows;

-- 되돌리기 (필요할 때만, 한 줄씩 직접): 기존 기록을 이 백업 시점으로
--   update public.study_state s set value = b.value, rev = s.rev + 1, updated_at = now() from public.study_state_backup_tbs b where b.owner = s.owner and b.key = s.key;
