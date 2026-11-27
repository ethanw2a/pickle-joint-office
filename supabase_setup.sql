-- ============================================================
--  치이카와 합동 피클 비서실 — Supabase 설정 SQL
--  Supabase 대시보드 → SQL Editor 에 이 파일 전체를 붙여넣고 Run (한 번만)
--  프로젝트: uvynuojxjnsyzslitkwr.supabase.co
-- ============================================================

-- 1) 테이블: 방(room)마다의 모든 항목(출근 멤버·포스트잇·한마디·방 정보)을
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

-- 2) RLS: 링크를 아는 사람(anon)이 읽고 쓸 수 있게 열어 둡니다.
--    * 가족·친구끼리 쓰는 비서실 용도예요. 민감한 정보는 올리지 마세요.
alter table public.pickle_items enable row level security;

drop policy if exists "pickle_items read"   on public.pickle_items;
drop policy if exists "pickle_items insert" on public.pickle_items;
drop policy if exists "pickle_items update" on public.pickle_items;
drop policy if exists "pickle_items delete" on public.pickle_items;

create policy "pickle_items read"
  on public.pickle_items for select
  to anon, authenticated
  using (true);

create policy "pickle_items insert"
  on public.pickle_items for insert
  to anon, authenticated
  with check (true);

create policy "pickle_items update"
  on public.pickle_items for update
  to anon, authenticated
  using (true) with check (true);

create policy "pickle_items delete"
  on public.pickle_items for delete
  to anon, authenticated
  using (true);

grant select, insert, update, delete on public.pickle_items to anon, authenticated;

-- 3) Realtime: postgres_changes 로 실시간 구독할 수 있게 publication에 추가
--    (혹시 이 블록에서 오류가 나면 대시보드 → Database → Publications 에서
--     supabase_realtime 에 pickle_items 를 직접 켜 주세요)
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

-- 4) 확인용 (선택) — 아래 select 결과가 0이면 테이블이 비어 있는 정상 상태예요.
-- select room, kind, count(*) from public.pickle_items group by room, kind order by room;

-- 5) Realtime이 켜졌는지 확인 (pickle_items 가 보이면 정상)
-- select * from pg_publication_tables where pubname = 'supabase_realtime';
