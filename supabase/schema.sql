-- =========================================================
--  POV 사진 미션 — Supabase 스키마
--  Supabase 대시보드 > SQL Editor에 통째로 붙여넣고 Run 하세요.
--
--  구조
--    teams          조 (1조 ~ 10조)
--    participants   개인 코드 → 소속 조 (이름표에 인쇄)
--    topics         시선 주제 + 공개/마감/발표 시각
--    photos         주제마다 조당 1장
--    votes          주제마다 1인 1표
--    upload_tokens  업로드 허가증 (코드 없는 업로드 차단용)
--
--  보안: 모든 테이블에 RLS를 켜고 정책을 두지 않아서, anon 키로는
--  테이블을 직접 읽거나 쓸 수 없습니다. 모든 동작은 아래의
--  SECURITY DEFINER 함수(RPC)를 통해서만, 코드 검사를 거쳐 실행됩니다.
-- =========================================================

create extension if not exists pgcrypto;

-- ---------- 테이블 ----------
create table if not exists public.teams (
  id   int primary key,
  name text not null
);

create table if not exists public.participants (
  code    text primary key,
  team_id int  not null references public.teams(id),
  label   text                                   -- 선택: 이름 메모
);

create table if not exists public.topics (
  id          serial primary key,
  title       text not null,
  description text,
  opens_at    timestamptz not null,   -- 주제 공개 + 사진 제출 시작
  closes_at   timestamptz not null,   -- 제출 마감 + 투표 시작
  results_at  timestamptz not null,   -- 투표 마감 + 결과 공개
  sort        int default 0,
  check (opens_at < closes_at and closes_at <= results_at)
);

create table if not exists public.upload_tokens (
  path       text primary key,
  team_id    int  not null references public.teams(id),
  topic_id   int  not null references public.topics(id) on delete cascade,
  expires_at timestamptz not null,
  used       boolean not null default false
);

create table if not exists public.photos (
  id         uuid primary key default gen_random_uuid(),
  topic_id   int  not null references public.topics(id) on delete cascade,
  team_id    int  not null references public.teams(id),
  path       text not null,
  created_at timestamptz not null default now(),
  unique (topic_id, team_id)
);

create table if not exists public.votes (
  topic_id   int  not null references public.topics(id) on delete cascade,
  voter_code text not null references public.participants(code),
  photo_id   uuid not null references public.photos(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (topic_id, voter_code)
);

alter table public.teams         enable row level security;
alter table public.participants  enable row level security;
alter table public.topics        enable row level security;
alter table public.upload_tokens enable row level security;
alter table public.photos        enable row level security;
alter table public.votes         enable row level security;

-- ---------- 내부 헬퍼 ----------
create or replace function public.pov_phase(t public.topics)
returns text language sql stable as $$
  select case
    when now() < t.opens_at   then 'upcoming'
    when now() < t.closes_at  then 'open'
    when now() < t.results_at then 'voting'
    else 'results' end
$$;

create or replace function public.pov_team_of(p_code text)
returns int language sql stable security definer set search_path = public as $$
  select team_id from participants where code = upper(trim(p_code))
$$;

create or replace function public.pov_random_code(n int default 6)
returns text language sql volatile as $$
  -- 헷갈리는 글자(0/O, 1/I/L) 제외
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, n)
$$;

-- 스토리지 업로드 정책에서 쓰는 함수: 유효한 업로드 허가증이 있는 경로만 허용
create or replace function public.pov_upload_allowed(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from upload_tokens
    where path = p_name and not used and expires_at > now()
  )
$$;

-- ---------- RPC: 로그인 ----------
create or replace function public.pov_login(p_code text)
returns json language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  select p.code, t.id as team_id, t.name as team_name into r
  from participants p join teams t on t.id = p.team_id
  where p.code = upper(trim(p_code));
  if not found then raise exception '등록되지 않은 코드예요'; end if;
  return json_build_object('code', r.code, 'team_id', r.team_id, 'team_name', r.team_name);
end $$;

-- ---------- RPC: 주제 목록 (단계별로 보이는 정보가 달라짐) ----------
create or replace function public.pov_topics(p_code text)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_code text := upper(trim(p_code));
  v_team int  := pov_team_of(p_code);
  v_out  json;
begin
  if v_team is null then raise exception '등록되지 않은 코드예요'; end if;

  select coalesce(json_agg(row_to_json(x) order by x.sort, x.opens_at), '[]'::json) into v_out
  from (
    select
      t.id, t.sort, t.opens_at, t.closes_at, t.results_at, ph.phase,
      case when ph.phase = 'upcoming' then null else t.title end       as title,
      case when ph.phase = 'upcoming' then null else t.description end as description,
      (select json_build_object('id', p.id, 'path', p.path)
         from photos p where p.topic_id = t.id and p.team_id = v_team) as my_photo,
      (select v.photo_id from votes v
         where v.topic_id = t.id and v.voter_code = v_code)            as my_vote,
      case when ph.phase in ('voting', 'results') then (
        select coalesce(json_agg(json_build_object(
                 'id', p.id,
                 'path', p.path,
                 'is_mine', p.team_id = v_team,
                 -- 투표 중에는 어느 조 사진인지와 득표수를 숨김
                 'team_name', case when ph.phase = 'results' then tm.name end,
                 'votes', case when ph.phase = 'results'
                               then (select count(*) from votes v where v.photo_id = p.id) end
               ) order by md5(p.id::text || v_code)), '[]'::json)   -- 사람마다 다른 순서로 섞기
        from photos p join teams tm on tm.id = p.team_id
        where p.topic_id = t.id
      ) end as photos
    from topics t
    cross join lateral (select pov_phase(t) as phase) ph
  ) x;

  return v_out;
end $$;

-- ---------- RPC: 업로드 허가증 발급 ----------
create or replace function public.pov_request_upload(p_code text, p_topic int)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_team int := pov_team_of(p_code);
  t topics;
  v_path text;
begin
  if v_team is null then raise exception '등록되지 않은 코드예요'; end if;
  select * into t from topics where id = p_topic;
  if not found then raise exception '없는 주제예요'; end if;
  if pov_phase(t) <> 'open' then raise exception '지금은 사진을 올릴 수 없는 시간이에요'; end if;
  if (select count(*) from upload_tokens
        where team_id = v_team and expires_at > now()) >= 10 then
    raise exception '잠시 후 다시 시도해 주세요';
  end if;

  v_path := format('t%s/team%s/%s.jpg', p_topic, v_team, gen_random_uuid());
  insert into upload_tokens (path, team_id, topic_id, expires_at)
  values (v_path, v_team, p_topic, now() + interval '10 minutes');
  return v_path;
end $$;

-- ---------- RPC: 업로드 완료 → 조 사진으로 등록 (기존 사진은 교체) ----------
create or replace function public.pov_submit_photo(p_code text, p_topic int, p_path text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_team int := pov_team_of(p_code);
  t topics;
  v_id uuid;
begin
  if v_team is null then raise exception '등록되지 않은 코드예요'; end if;
  select * into t from topics where id = p_topic;
  if not found then raise exception '없는 주제예요'; end if;
  if pov_phase(t) <> 'open' then raise exception '사진 제출이 마감됐어요'; end if;

  update upload_tokens set used = true
  where path = p_path and team_id = v_team and topic_id = p_topic and not used;
  if not found then raise exception '업로드 정보가 올바르지 않아요'; end if;

  if not exists (select 1 from storage.objects where bucket_id = 'pov' and name = p_path) then
    raise exception '사진 파일을 찾을 수 없어요';
  end if;

  insert into photos (topic_id, team_id, path) values (p_topic, v_team, p_path)
  on conflict (topic_id, team_id) do update set path = excluded.path, created_at = now()
  returning id into v_id;

  return json_build_object('id', v_id, 'path', p_path);
end $$;

-- ---------- RPC: 투표 (1인 1표, 마감 전 변경 가능) ----------
create or replace function public.pov_vote(p_code text, p_topic int, p_photo uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  v_code text := upper(trim(p_code));
  v_team int  := pov_team_of(p_code);
  t topics;
  v_photo_team int;
begin
  if v_team is null then raise exception '등록되지 않은 코드예요'; end if;
  select * into t from topics where id = p_topic;
  if not found then raise exception '없는 주제예요'; end if;
  if pov_phase(t) <> 'voting' then raise exception '지금은 투표 시간이 아니에요'; end if;

  select team_id into v_photo_team from photos where id = p_photo and topic_id = p_topic;
  if not found then raise exception '없는 사진이에요'; end if;
  if v_photo_team = v_team then raise exception '우리 조 사진에는 투표할 수 없어요'; end if;

  insert into votes (topic_id, voter_code, photo_id) values (p_topic, v_code, p_photo)
  on conflict (topic_id, voter_code) do update set photo_id = excluded.photo_id, created_at = now();

  return json_build_object('ok', true);
end $$;

-- 내부용 함수는 anon이 직접 부르지 못하게
revoke execute on function public.pov_random_code(int) from public, anon, authenticated;
revoke execute on function public.pov_team_of(text)    from public, anon, authenticated;

-- ---------- 스토리지 ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pov', 'pov', true, 3145728, array['image/jpeg'])     -- 공개 읽기, 3MB, JPEG만
on conflict (id) do nothing;

drop policy if exists "pov upload with token" on storage.objects;
create policy "pov upload with token" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'pov' and public.pov_upload_allowed(name));


-- =========================================================
--  초기 데이터
-- =========================================================

-- 조 10개
insert into public.teams (id, name)
select g, g || '조' from generate_series(1, 10) g
on conflict (id) do nothing;

-- 조마다 개인 코드 12개 (조 인원에 맞게 숫자 조정)
insert into public.participants (code, team_id)
select public.pov_random_code(), t
from generate_series(1, 10) t, generate_series(1, 12) i
on conflict do nothing;

-- 시선 주제 (※ 날짜는 받은 스케줄 이미지 기준. 실제 날짜로 바꿔주세요. -05 = 동부 표준시)
insert into public.topics (title, description, opens_at, closes_at, results_at, sort) values
  ('우리 조의 첫 시선',
   '조원 모두가 함께 나온, 우리 조다운 첫 장면.',
   '2025-02-14 22:00-05', '2025-02-15 08:00-05', '2025-02-15 12:00-05', 1),
  ('예수님이 오늘 가장 기뻐하셨을 장면',
   '예수님의 시선으로 볼 때 가장 기뻐하셨을 순간을 찾아보세요.',
   '2025-02-15 08:00-05', '2025-02-15 17:00-05', '2025-02-16 00:00-05', 2),
  ('누군가를 섬기는 손',
   '보이지 않는 곳에서 수고하는 손을 담아주세요.',
   '2025-02-15 08:00-05', '2025-02-15 17:00-05', '2025-02-16 00:00-05', 3),
  ('SNS에는 안 올라가지만 진짜 아름다운 순간',
   '보정도 필터도 없이, 그냥 그대로 아름다운 장면.',
   '2025-02-15 12:00-05', '2025-02-15 17:00-05', '2025-02-16 00:00-05', 4),
  ('누군가의 곁을 지켜주는 순간',
   '함께 있어주는 것만으로 충분한 장면.',
   '2025-02-15 12:00-05', '2025-02-15 17:00-05', '2025-02-16 00:00-05', 5);


-- =========================================================
--  운영용 쿼리 (필요할 때 따로 실행)
-- =========================================================
-- 이름표 인쇄용 코드 목록
--   select t.name as 조, p.code as 코드 from participants p join teams t on t.id = p.team_id order by t.id, p.code;
--
-- 결과를 지금 바로 공개 (예: 3번 주제)
--   update topics set results_at = now() where id = 3;
--
-- 진행 중 득표 현황 (진행팀만, 대시보드에서)
--   select tp.title, tm.name, count(v.*) as votes
--   from photos p join topics tp on tp.id = p.topic_id join teams tm on tm.id = p.team_id
--   left join votes v on v.photo_id = p.id
--   group by tp.id, tp.title, tm.id, tm.name order by tp.id, votes desc;
