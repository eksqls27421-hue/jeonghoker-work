-- 지점 현황: 예약현황(book), 리뷰(voc), 본사가 대신 적은 매출(sales), 날씨(weather). 날짜·지점마다 한 장
create table public.boards(
  id bigint generated always as identity primary key, store_id uuid references public.stores, day date not null,
  kind text not null check (kind in ('book','voc','sales','weather')),
  data jsonb not null check (jsonb_typeof(data)='object' and pg_column_size(data) < 200000),
  updated_by uuid not null references public.members, updated_at timestamptz not null default now(),
  check ((kind='weather') = (store_id is null)), unique nulls not distinct (store_id, day, kind));
create index on public.boards(day, kind);

-- 예약과 리뷰: 대표·팀장, 담당 마케터, 그 매장 사람(알바 빼고). 매출: 매장 보고를 볼 수 있는 사람. 날씨: 본사
create function private.sees_board(p_store uuid,p_kind text) returns boolean language sql stable security definer set search_path='' as $$
select case p_kind when 'weather' then exists(select 1 from private.me() m where (m.r).side='hq') when 'sales' then private.sees_store_report(p_store)
  else exists(select 1 from private.me() m where (m.r).see_all
    or ((m.r).see_company and exists(select 1 from public.member_companies c join public.stores s on s.company_id=c.company_id where c.member_id=m.id and s.id=p_store))
    or ((m.r).side='store' and (m.r).chat_st and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=p_store))) end $$;
-- 쓰기: 대표·팀장과 담당 마케터. 자기 매장 예약과 리뷰는 점주·점장·매니저도
create function private.may_board(p_store uuid,p_kind text) returns boolean language sql stable security definer set search_path='' as $$
select private.sees_board(p_store,p_kind) and exists(select 1 from private.me() m where (m.r).see_all or (m.r).see_company or ((m.r).can_report and p_kind in ('book','voc'))) $$;

create function public.save_board(p_store uuid,p_day date,p_kind text,p_data jsonb) returns void language plpgsql security definer set search_path='' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if not coalesce(private.may_board(p_store,p_kind),false) then raise exception '이 지점 현황을 적을 권한이 없어요' using errcode='42501'; end if;
  if p_day not between v_today-400 and v_today+60 then raise exception '날짜를 확인해 주세요'; end if;
  insert into public.boards(store_id,day,kind,data,updated_by) values(p_store,p_day,p_kind,p_data,auth.uid())
    on conflict(store_id,day,kind) do update set data=excluded.data,updated_by=excluded.updated_by,updated_at=now();
  -- 손님 이름·연락처·요청은 30일이 지나면 지우고 시간과 인원만 남긴다
  if p_kind='book' then
    update public.boards b set data=jsonb_set(b.data,'{rows}',(select coalesce(jsonb_agg(x-'n'-'tel'-'q'),'[]') from jsonb_array_elements(b.data->'rows') x))||'{"cleared":true}'
      where b.kind='book' and b.day<v_today-30 and not b.data ? 'cleared' and jsonb_typeof(b.data->'rows')='array';
  end if;
end $$;

alter table public.boards enable row level security;
revoke all on public.boards from anon, authenticated; grant select on public.boards to authenticated;
create policy r on public.boards for select to authenticated using (private.sees_board(store_id,kind));
revoke execute on function public.save_board from public, anon, authenticated; grant execute on function public.save_board to authenticated;
revoke execute on function private.may_board from public, anon, authenticated;
