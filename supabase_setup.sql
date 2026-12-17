-- ============================================================
--  치이카와 합동 피클 비서실 — Supabase 설정 SQL (방 키 헤더 보안)
--  Supabase 대시보드 → SQL Editor 에 이 파일 전체를 붙여넣고 Run (한 번만)
--  프로젝트: uvynuojxjnsyzslitkwr.supabase.co
--
--  구조
--    · public.room_keys       방마다 방 키의 SHA-256 해시를 보관 (외부 API 로 조회 불가, RLS 정책 0개)
--    · public.room_key_guard  키 추측 실패를 세어 잠그는 표 (외부 API 로 조회 불가, RLS 정책 0개)
--    · public.has_room_access(room)  요청 헤더 x-room-key 의 해시가 room_keys 와 같은지 검사
--    · public.register_room_key(room, key)  아직 키가 없는 새 방에만 키 등록 (처음 한 번)
--    · public.pickle_items    RLS 켜고 select/insert/update/delete 모두 has_room_access(room) 검사
--
--  ⚠️ 실제 방 키(비밀번호)와 그 해시는 이 공개 파일에 적지 마세요.
--     키는 각 브라우저의 localStorage 에만 있고, 해시는 SQL Editor 에서만 넣습니다.
-- ============================================================

-- 1) 테이블: 방(room)마다의 모든 항목(출근 멤버·포스트잇·한마디·방 정보·가계부)
--    한 행씩 저장합니다. (항목 단위 저장이라 여러 명이 동시에 써도 서로 덮어쓰지 않아요)
create table if not exists public.pickle_items (
  id         text primary key,
  room       text not null,
  kind       text not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists pickle_items_room_idx on public.pickle_items (room);
create index if not exists pickle_items_room_kind_idx on public.pickle_items (room, kind);

-- 2) 방 키 해시 보관 테이블 ─ RLS 켜고 정책 0개 + anon/authenticated 권한 회수 → 외부에서 절대 못 읽음
create table if not exists public.room_keys (
  room       text primary key,
  key_hash   text not null,
  created_at timestamptz not null default now()
);
alter table public.room_keys enable row level security;
revoke all on table public.room_keys from anon, authenticated;

-- 3) 무차별 대입(키 추측) 완화용 실패 기록 ─ 역시 외부 접근 불가
create table if not exists public.room_key_guard (
  room              text primary key,
  fails             integer not null default 0,
  window_started_at timestamptz,
  last_fail_at      timestamptz,
  locked_until      timestamptz
);
alter table public.room_key_guard enable row level security;
revoke all on table public.room_key_guard from anon, authenticated;

-- 4) 요청 헤더 x-room-key 검사 함수
--    · PostgREST 는 요청마다 request.headers (JSON) 를 넣어 준다.
--    · 비교는 SHA-256 해시끼리 (room_keys 에는 해시만 저장).
--    · 15분 안에 20번 틀리면 그 방을 10분 잠근다.
create or replace function public.has_room_access(target_room text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  hdr_text  text;
  provided  text;
  stored    text;
  g         public.room_key_guard%rowtype;
  has_guard boolean := false;
  ts        timestamptz := now();
begin
  if target_room is null or target_room = '' then
    return false;
  end if;

  hdr_text := nullif(current_setting('request.headers', true), '');
  if hdr_text is null then
    return false;
  end if;

  begin
    provided := (hdr_text::jsonb) ->> 'x-room-key';
  exception when others then
    return false;
  end;

  if provided is null or provided = '' then
    return false;
  end if;

  select * into g from public.room_key_guard where room = target_room;
  has_guard := found;
  if has_guard and g.locked_until is not null and g.locked_until > ts then
    return false;
  end if;

  select key_hash into stored from public.room_keys where room = target_room;
  if stored is null then
    return false;
  end if;

  if encode(sha256(convert_to(provided, 'UTF8')), 'hex') = stored then
    begin
      if has_guard then
        delete from public.room_key_guard where room = target_room;
      end if;
    exception when others then
      null;
    end;
    return true;
  end if;

  -- 실패 기록: 같은 요청(한 문장) 안에서 정책이 행마다 여러 번 불려도 한 번만 센다.
  begin
    if has_guard and g.last_fail_at is not null and g.last_fail_at = ts then
      return false;
    end if;
    if (not has_guard) or g.window_started_at is null or (ts - g.window_started_at) > interval '15 minutes' then
      insert into public.room_key_guard (room, fails, window_started_at, last_fail_at, locked_until)
      values (target_room, 1, ts, ts, null)
      on conflict (room) do update
        set fails = 1, window_started_at = ts, last_fail_at = ts, locked_until = null;
    else
      update public.room_key_guard
         set fails = fails + 1,
             last_fail_at = ts,
             locked_until = case when fails + 1 >= 20 then ts + interval '10 minutes' else locked_until end
       where room = target_room;
    end if;
  exception when others then
    null;
  end;
  return false;
end;
$$;

revoke all on function public.has_room_access(text) from public;
grant execute on function public.has_room_access(text) to anon, authenticated, service_role;

-- 5) 새 방 키 등록 ─ 아직 키가 없는 방에만 처음 한 번 등록할 수 있다.
create or replace function public.register_room_key(target_room text, new_key text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  clean_room text := lower(trim(coalesce(target_room, '')));
  clean_key  text := trim(coalesce(new_key, ''));
begin
  if clean_room !~ '^[a-z0-9][a-z0-9-]{1,39}$' then
    raise exception 'invalid room code';
  end if;
  if char_length(clean_key) < 4 or char_length(clean_key) > 200 then
    raise exception 'invalid room key';
  end if;
  insert into public.room_keys (room, key_hash)
  values (clean_room, encode(sha256(convert_to(clean_key, 'UTF8')), 'hex'))
  on conflict (room) do nothing;
  return found;
end;
$$;

revoke all on function public.register_room_key(text, text) from public;
grant execute on function public.register_room_key(text, text) to anon, authenticated, service_role;

-- 6) 방 키 해시 등록 (SQL Editor 에서만 실행)
--    예) chii-house 방 키를 '내방비밀번호' 로 정한다면:
--    insert into public.room_keys (room, key_hash)
--    values ('chii-house', encode(sha256(convert_to('내방비밀번호', 'UTF8')), 'hex'))
--    on conflict (room) do update set key_hash = excluded.key_hash;
--
--    웹앱의 「새 방 만들기」는 register_room_key RPC 로 새 방 키를 스스로 등록합니다.

-- 7) pickle_items RLS + 방 키 정책
alter table public.pickle_items enable row level security;

drop policy if exists "pickle_items read"   on public.pickle_items;
drop policy if exists "pickle_items insert" on public.pickle_items;
drop policy if exists "pickle_items update" on public.pickle_items;
drop policy if exists "pickle_items delete" on public.pickle_items;

create policy "pickle_items read"
  on public.pickle_items for select
  to anon, authenticated
  using (public.has_room_access(room));

create policy "pickle_items insert"
  on public.pickle_items for insert
  to anon, authenticated
  with check (public.has_room_access(room) and id is not null and length(id) > 0);

create policy "pickle_items update"
  on public.pickle_items for update
  to anon, authenticated
  using (public.has_room_access(room))
  with check (public.has_room_access(room) and id is not null and length(id) > 0);

create policy "pickle_items delete"
  on public.pickle_items for delete
  to anon, authenticated
  using (public.has_room_access(room));

grant select, insert, update, delete on public.pickle_items to anon, authenticated;

-- 8) Realtime publication 등록
--    (참고: 앱은 x-room-key 헤더가 필요한 RLS 를 Realtime postgres_changes 가 통과하지 못하므로
--     실제 동기화는 REST 폴링(4초)으로 하며, Realtime 은 호환을 위해 켜 둔다)
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'pickle_items'
  ) then
    alter publication supabase_realtime add table public.pickle_items;
  end if;
end $$;

-- 9) 확인용 (선택)
-- select room, left(key_hash, 8) || '…' as hash_prefix, created_at from public.room_keys order by room;
-- select relname, relrowsecurity from pg_class where relname in ('pickle_items','room_keys','room_key_guard');
-- select policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' and tablename = 'pickle_items';
-- select * from pg_publication_tables where pubname = 'supabase_realtime';
