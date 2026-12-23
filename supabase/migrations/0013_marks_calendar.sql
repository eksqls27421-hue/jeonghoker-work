-- 업무·보고·리뷰마다 누가 봤는지, 이모티콘, 답장, 중요 표시. ref는 업무·보고 번호나 '매장:날짜'(리뷰)
-- 업무를 본 때는 message_reads에 이미 남으므로 여기에는 이모티콘만 둔다
create table public.item_marks(kind text not null check (kind in ('task','report','voc')), ref text not null check (char_length(ref)<=60), member_id uuid not null references public.members on delete cascade,
  seen_at timestamptz, last_at timestamptz, emoji text not null default '' check (emoji in ('','👍','❤️','😆','😮','😢','✅')), primary key(kind,ref,member_id));
create table private.item_stars(kind text not null, ref text not null, by_member uuid references public.members on delete set null, created_at timestamptz not null default now(), primary key(kind,ref));

create function private.sees_item(p_kind text,p_ref text) returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  if p_kind in ('task','report') and p_ref ~ '^\d{1,15}$' then return case p_kind when 'task' then private.sees(p_ref::bigint) else private.sees_report(p_ref::bigint) end; end if;
  if p_kind='voc' and p_ref ~ '^[0-9a-f-]{36}:\d{4}-\d\d-\d\d$' then return private.sees_board(split_part(p_ref,':',1)::uuid,'voc'); end if;
  return false;
end $$;
create function private.item_author(p_kind text,p_ref text) returns uuid language plpgsql stable security definer set search_path='' as $$
begin
  return case p_kind when 'task' then (select created_by from public.tasks where id=p_ref::bigint) when 'report' then (select author from public.reports where id=p_ref::bigint)
    else (select updated_by from public.boards where kind='voc' and store_id=split_part(p_ref,':',1)::uuid and day=split_part(p_ref,':',2)::date) end;
end $$;
alter table public.item_marks enable row level security;
revoke all on public.item_marks from anon, authenticated; grant select on public.item_marks to authenticated;
create policy r on public.item_marks for select to authenticated using (private.sees_item(kind,ref));

-- 열어 본 것으로 남긴다
create function public.mark_item(p_kind text,p_ref text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.sees_item(p_kind,p_ref) then return; end if;
  if p_kind='task' then perform public.read_task(p_ref::bigint); return; end if;
  insert into public.item_marks(kind,ref,member_id,seen_at,last_at) values(p_kind,p_ref,auth.uid(),now(),now()) on conflict(kind,ref,member_id) do update set seen_at=coalesce(public.item_marks.seen_at,now()),last_at=now();
  -- 보고 목록의 '확인' 수도 함께 맞춘다 (본사 사람만 센다)
  if p_kind='report' and exists(select 1 from private.me() m where (m.r).side='hq') and private.item_author(p_kind,p_ref)<>auth.uid() then
    insert into public.report_checks(report_id,member_id) values(p_ref::bigint,auth.uid()) on conflict do nothing; end if;
end $$;
create function public.cheer_item(p_kind text,p_ref text,p_emoji text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.sees_item(p_kind,p_ref) then raise exception '이 글에는 남길 수 없어요' using errcode='42501'; end if;
  insert into public.item_marks(kind,ref,member_id,emoji) values(p_kind,p_ref,auth.uid(),p_emoji) on conflict(kind,ref,member_id) do update set emoji=excluded.emoji;
end $$;
-- 중요 표시: 글쓴이와 대표·팀장. 끄면 업무의 중요도(중요·긴급)도 보통으로 돌린다
create function public.star_item(p_kind text,p_ref text,p_on boolean) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.sees_item(p_kind,p_ref) or not (private.has('see_all') or coalesce(private.item_author(p_kind,p_ref)=auth.uid(),false)) then raise exception '중요 표시는 글쓴이와 대표·팀장이 할 수 있어요' using errcode='42501'; end if;
  if p_on then insert into private.item_stars(kind,ref,by_member) values(p_kind,p_ref,auth.uid()) on conflict do nothing;
  else
    delete from private.item_stars where kind=p_kind and ref=p_ref;
    if p_kind='task' and (private.has('see_all') or private.has('see_company')) then update public.tasks set priority=0 where id=p_ref::bigint and priority>0; end if;
  end if;
end $$;
-- 볼 수 있는 사람마다 본 때와 이모티콘. 그 사람의 권한으로 보이는지 한 명씩 확인한다
create function public.item_people(p_kind text,p_ref text) returns table(member_id uuid,seen_at timestamptz,emoji text) language plpgsql security definer set search_path='' as $$
declare v_was text := current_setting('request.jwt.claims',true); v_by uuid; ids uuid[] := '{}'; u uuid;
begin
  if not private.sees_item(p_kind,p_ref) then return; end if;
  v_by := private.item_author(p_kind,p_ref);
  for u in select m.id from public.members m where m.active loop
    perform set_config('request.jwt.claims',jsonb_build_object('sub',u)::text,true);
    if private.sees_item(p_kind,p_ref) then ids := ids||u; end if;
  end loop;
  perform set_config('request.jwt.claims',v_was,true);
  return query select m.id,case when p_kind='task' then coalesce(d.read_at,case when m.id=v_by then t.created_at end) else coalesce(k.seen_at,case when m.id=v_by then now() end) end,coalesce(k.emoji,'')
    from public.members m join public.roles r on r.id=m.role_id left join public.item_marks k on k.kind=p_kind and k.ref=p_ref and k.member_id=m.id
      left join public.tasks t on p_kind='task' and t.id=p_ref::bigint left join public.message_reads d on d.task_id=t.id and d.member_id=m.id
    where m.id=any(ids) order by r.side,r.rank,m.name;
end $$;
-- 목록에 붙일 요약: 본 사람 수, 이모티콘, 내가 아직 안 본 새 글이나 답장이 있는지, 중요 표시. 볼 수 있는 최근 2주 것만
create function public.item_notes() returns table(kind text,ref text,store_id uuid,day date,part text,seen bigint,emojis text[],fresh boolean,star boolean) language sql stable security definer set search_path='' as $$
with x as (
  select 'task' kind,t.id::text ref,t.store_id,null::date as day,null::text as part,t.created_by who,t.created_at born from public.tasks t where (t.status<3 or t.done_at>now()-interval '14 days') and private.sees(t.id)
  union all select 'report',p.id::text,p.store_id,p.day,p.part,p.author,p.created_at from public.reports p where p.day>(now() at time zone 'Asia/Seoul')::date-14 and private.sees_report(p.id)
  union all select 'voc',b.store_id||':'||b.day,b.store_id,b.day,null,b.updated_by,b.updated_at from public.boards b where b.kind='voc' and b.day>(now() at time zone 'Asia/Seoul')::date-14 and private.sees_board(b.store_id,'voc')),
y as (select x.*,k.seen_at,k.last_at from x left join public.item_marks k on k.kind=x.kind and k.ref=x.ref and k.member_id=auth.uid())
select y.kind,y.ref,y.store_id,y.day,y.part,
  case when y.kind='task' then (select count(*) from public.message_reads d where d.task_id=y.ref::bigint and d.member_id is distinct from y.who) else (select count(*) from public.item_marks k where k.kind=y.kind and k.ref=y.ref and k.seen_at is not null and k.member_id is distinct from y.who) end,
  (select coalesce(array_agg(k.emoji order by k.emoji),'{}') from public.item_marks k where k.kind=y.kind and k.ref=y.ref and k.emoji<>''),
  (y.who is distinct from auth.uid() and y.born>now()-interval '3 days' and not case when y.kind='task' then exists(select 1 from public.message_reads d where d.task_id=y.ref::bigint and d.member_id=auth.uid()) else y.seen_at is not null end)
    or case y.kind when 'report' then exists(select 1 from public.report_comments c where c.report_id=y.ref::bigint and c.author<>auth.uid() and c.created_at>greatest(now()-interval '3 days',y.last_at))
      when 'voc' then exists(select 1 from public.voc_posts c where c.store_id=y.store_id and c.day=y.day and c.author<>auth.uid() and c.created_at>greatest(now()-interval '3 days',y.last_at)) else false end,
  exists(select 1 from private.item_stars s where s.kind=y.kind and s.ref=y.ref)
from y $$;

-- 리뷰 답장: 그 매장 리뷰를 볼 수 있는 사람은 누구나. 의견과 조치는 지금처럼 대표·팀장과 점주·점장
alter table public.voc_posts drop constraint voc_posts_kind_check;
alter table public.voc_posts add constraint voc_posts_kind_check check (kind in ('voice','action','reply'));
create or replace function public.save_voc(p_id bigint,p_store uuid,p_day date,p_kind text,p_body text) returns void language plpgsql security definer set search_path='' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; st public.stores;
begin
  if p_id is not null then
    update public.voc_posts set kind=p_kind,body=trim(p_body),edited_at=now() where id=p_id and author=auth.uid() and (private.writes_voc(store_id) or (kind='reply' and p_kind='reply' and private.sees_board(store_id,'voc')));
    if not found then raise exception '내가 쓴 글만 고칠 수 있어요' using errcode='42501'; end if; return;
  end if;
  if not (private.writes_voc(p_store) or (p_kind='reply' and private.sees_board(p_store,'voc'))) then raise exception 'VOC 글은 대표·팀장과 그 매장 점주·점장이 써요' using errcode='42501'; end if;
  if p_day not between v_today-400 and v_today then raise exception '날짜를 확인해 주세요'; end if;
  insert into public.voc_posts(store_id,day,kind,author,body) values(p_store,p_day,p_kind,auth.uid(),trim(p_body));
  select * into st from public.stores where id=p_store;
  -- 대표·팀장, 담당 마케터, 그 매장 점주·점장·매니저에게 (쓴 사람 빼고)
  perform private.notify((select coalesce(array_agg(m.id),'{}') from public.members m join public.roles r on r.id=m.role_id where m.active and m.id<>auth.uid() and (r.see_all
    or (r.see_company and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=st.company_id)) or (r.can_report and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=p_store)))),
    st.name||' VOC '||case p_kind when 'action' then '조치' when 'reply' then '답장' else '의견' end,(select name from public.members where id=auth.uid())||': '||trim(p_body),'shops/voc-'||p_day);
end $$;

-- 메뉴마다 5장씩 받으므로 한 요청에 100장까지
create or replace function private.photo_limit() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.tasks where id=new.task_id for update;
  if (select count(*) from public.design_photos where task_id=new.task_id)>=100 then raise exception '사진은 한 요청에 100장까지 올릴 수 있어요'; end if;
  return new;
end $$;

revoke execute on function private.item_author from public, anon, authenticated; revoke execute on function private.sees_item from public, anon; grant execute on function private.sees_item to authenticated;
revoke execute on function public.mark_item, public.cheer_item, public.star_item, public.item_people, public.item_notes from public, anon, authenticated;
grant execute on function public.mark_item, public.cheer_item, public.star_item, public.item_people, public.item_notes to authenticated;
alter publication supabase_realtime add table public.item_marks, public.voc_posts;

-- ── 매장 직급: 캡틴 추가, 직원·알바는 자기 매장 예약을 연락처 없이 본다 ──
update public.roles set rank=rank+1 where id in ('staff','parttime');
insert into public.roles select (jsonb_populate_record(null::public.roles,to_jsonb(r)||'{"id":"captain","name":"캡틴","rank":4}')).* from public.roles r where r.id='submanager';
-- 매출·보고를 못 보는 매장 사람은 예약 원본을 바로 읽지 못하고 아래 함수로만 본다
create function private.book_masked() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from private.me() m where (m.r).side='store' and not (m.r).can_report) $$;
drop policy r on public.boards;
create policy r on public.boards for select to authenticated using (private.sees_board(store_id,kind) and (kind<>'book' or not (select private.book_masked())));
create function private.no_phone(p text) returns text language sql immutable set search_path='' as $$ select regexp_replace(p,'(\+?82[-. ]?|0)1\d[-. ]?\d{3,4}[-. ]?\d{4}','(연락처 가림)','g') $$;
create function public.my_books(p_days date[]) returns table(store_id uuid,day date,kind text,data jsonb,updated_by uuid,updated_at timestamptz) language sql stable security definer set search_path='' as $$
select b.store_id,b.day,b.kind,jsonb_build_object('asof',b.data->'asof','rows',(select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('t',x->'t','p',x->'p','n',private.no_phone(x->>'n'),'seat',x->'seat','src',x->'src','q',private.no_phone(x->>'q'))) order by i),'[]') from jsonb_array_elements(b.data->'rows') with ordinality y(x,i))),b.updated_by,b.updated_at
from public.boards b where b.kind='book' and b.day=any(p_days) and private.book_masked() and exists(select 1 from public.member_stores c where c.member_id=auth.uid() and c.store_id=b.store_id) $$;

-- ── 디자이너도 담당 회사의 촬영 일정을 본다 (비용과 내용은 빼고) ──
create or replace function private.sees_trial(p_company text,p_store uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m where (m.r).see_all or (((m.r).see_company or (m.r).see_design) and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=p_company))
  or ((m.r).side='store' and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=p_store))) $$;
create function public.shoots(p_from date,p_to date) returns table(id bigint,title text,kind text,company_id text,store_id uuid,visit_at timestamptz,status smallint) language sql stable security definer set search_path='' as $$
select t.id,t.title,t.kind,t.company_id,t.store_id,t.visit_at,t.status::smallint from public.tasks t where (t.visit_at at time zone 'Asia/Seoul')::date between p_from and p_to
  and exists(select 1 from private.me() m join public.member_companies c on c.member_id=m.id where (m.r).see_design and c.company_id=t.company_id) order by t.visit_at $$;

-- ── 함께 쓰는 달력: 미팅, 회의, 손익 보고일 ──────────────────
create table public.events(
  id bigint generated always as identity primary key, kind text not null check (kind in ('meeting','conference','pnl','etc')), title text not null check (char_length(title) between 1 and 80),
  day date not null, at time, repeat text not null default '' check (repeat in ('','week','month')), until date, memo text not null default '' check (char_length(memo)<=2000),
  everyone boolean not null default false, people uuid[] not null default '{}', stores uuid[] not null default '{}', companies text[] not null default '{}',
  created_by uuid not null references public.members, created_at timestamptz not null default now(), check (until is null or until>=day), check (cardinality(people)<=200 and cardinality(stores)<=60 and cardinality(companies)<=10));
-- 만든 사람과 고른 사람·매장·회사만. 회사는 그 회사 담당과 대표·팀장
create function private.in_event(p_member uuid,p_by uuid,p_all boolean,p_people uuid[],p_stores uuid[],p_companies text[]) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.members m join public.roles r on r.id=m.role_id where m.id=p_member and m.active and (p_all or m.id=p_by or m.id=any(p_people)
  or exists(select 1 from public.member_stores s where s.member_id=m.id and s.store_id=any(p_stores)) or (r.see_all and cardinality(p_companies)>0) or exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=any(p_companies)))) $$;
alter table public.events enable row level security;
revoke all on public.events from anon, authenticated; grant select on public.events to authenticated;
create policy r on public.events for select to authenticated using (private.in_event((select auth.uid()),created_by,everyone,people,stores,companies));
-- 반복 일정이 그날 있는지. 31일처럼 없는 날은 그달 마지막 날로 본다
create function private.event_on(e public.events,d date) returns boolean language sql immutable set search_path='' as $$
select d>=e.day and (e.until is null or d<=e.until) and case e.repeat when 'week' then (d-e.day)%7=0
  when 'month' then extract(day from d)=least(extract(day from e.day),extract(day from (date_trunc('month',d::timestamp)+interval '1 month -1 day'))) else d=e.day end $$;
create function private.event_people(e public.events) returns uuid[] language sql stable security definer set search_path='' as
$$ select coalesce(array_agg(m.id),'{}') from public.members m where private.in_event(m.id,e.created_by,e.everyone,e.people,e.stores,e.companies) $$;
create function private.event_line(e public.events,d date) returns text language sql stable set search_path='' as
$$ select to_char(d,'FMMM/FMDD')||coalesce(' '||to_char(e.at,'HH24:MI'),'')||case when e.memo<>'' then ' · '||e.memo else '' end $$;

create function public.save_event(p jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare e public.events; m private.me_t; v_id bigint := (p->>'id')::bigint; old public.events;
begin
  select * into m from private.me(); if m.id is null then raise exception '로그인이 필요해요' using errcode='42501'; end if;
  e := jsonb_populate_record(null::public.events,jsonb_build_object('repeat','','memo','','everyone',false,'people','[]'::jsonb,'stores','[]'::jsonb,'companies','[]'::jsonb)||(p-'id'-'created_by'-'created_at'));
  e.title := trim(e.title); e.created_by := m.id; e.created_at := now();
  if v_id is not null then
    select * into old from public.events x where x.id=v_id and private.in_event(m.id,x.created_by,x.everyone,x.people,x.stores,x.companies);
    if old.id is null or not (old.created_by=m.id or (m.r).see_all) then raise exception '만든 사람과 대표·팀장만 고칠 수 있어요' using errcode='42501'; end if;
  end if;
  -- 매장 사람은 자기 매장까지, 직원·알바는 혼자 보는 일정만. 본사는 자기 담당 회사까지
  if (m.r).side='store' and (e.everyone or cardinality(e.companies)>0 or (not (m.r).can_report and cardinality(e.stores)+cardinality(e.people)>0)
      or exists(select 1 from unnest(e.stores) s where not exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=s))
      or exists(select 1 from unnest(e.people) u where not exists(select 1 from public.member_stores a join public.member_stores b on b.store_id=a.store_id where a.member_id=m.id and b.member_id=u))) then raise exception '우리 매장 사람에게만 알릴 수 있어요' using errcode='42501'; end if;
  if (m.r).side='hq' and not (m.r).see_all and ((e.everyone and not m.is_admin) or exists(select 1 from unnest(e.companies) c where not exists(select 1 from public.member_companies x where x.member_id=m.id and x.company_id=c))
      or exists(select 1 from unnest(e.stores) s where not exists(select 1 from public.stores t join public.member_companies x on x.company_id=t.company_id where t.id=s and x.member_id=m.id))) then raise exception '담당 회사와 매장에만 알릴 수 있어요' using errcode='42501'; end if;
  if v_id is not null then
    update public.events set kind=e.kind,title=e.title,day=e.day,at=e.at,repeat=e.repeat,until=e.until,memo=e.memo,everyone=e.everyone,people=e.people,stores=e.stores,companies=e.companies where id=v_id; return v_id;
  end if;
  insert into public.events(kind,title,day,at,repeat,until,memo,everyone,people,stores,companies,created_by) values(e.kind,e.title,e.day,e.at,e.repeat,e.until,e.memo,e.everyone,e.people,e.stores,e.companies,m.id) returning * into e;
  perform private.notify(array_remove(private.event_people(e),m.id),'새 일정: '||e.title,private.event_line(e,e.day),'calendar/'||e.day);
  return e.id;
end $$;
create function public.drop_event(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
begin
  delete from public.events x where x.id=p_id and (x.created_by=auth.uid() or (private.has('see_all') and private.in_event(auth.uid(),x.created_by,x.everyone,x.people,x.stores,x.companies)));
  if not found then raise exception '만든 사람과 대표·팀장만 지울 수 있어요' using errcode='42501'; end if;
end $$;
-- 전날 저녁 6시와 당일 아침 8시에 알린다
create function private.remind_events(p_day date,p_word text) returns void language plpgsql security definer set search_path='' as $$
declare e public.events;
begin
  for e in select * from public.events x where private.event_on(x,p_day) loop perform private.notify(private.event_people(e),p_word||' 일정: '||e.title,private.event_line(e,p_day),'calendar/'||p_day); end loop;
end $$;
create extension if not exists pg_cron;
select cron.schedule('events-tomorrow','0 9 * * *',$$select private.remind_events((now() at time zone 'Asia/Seoul')::date+1,'내일')$$), cron.schedule('events-today','0 23 * * *',$$select private.remind_events((now() at time zone 'Asia/Seoul')::date,'오늘')$$);

revoke execute on function private.book_masked, private.no_phone, private.in_event, private.event_on, private.event_people, private.event_line, private.remind_events from public, anon, authenticated;
grant execute on function private.book_masked, private.in_event to authenticated;
revoke execute on function public.my_books, public.shoots, public.save_event, public.drop_event from public, anon, authenticated;
grant execute on function public.my_books, public.shoots, public.save_event, public.drop_event to authenticated;
alter publication supabase_realtime add table public.events;
