-- @나 #으로 쓴 지시와 요청도 업무로 만든다. 진행 상황은 업무마다 줄로 쌓이고, status가 없는 줄은 처음 쓴 글이다
alter table public.tasks add column ordered boolean not null default false;
create table public.task_steps(id bigint generated always as identity primary key, task_id bigint not null references public.tasks on delete cascade, author uuid not null references public.members,
  status smallint check (status between 0 and 3), body text not null default '' check (char_length(body)<=4000), created_at timestamptz not null default now());
create index on public.task_steps(task_id,id); alter table public.task_steps enable row level security;
revoke all on public.task_steps from anon, authenticated; grant select on public.task_steps to authenticated;
create policy r on public.task_steps for select to authenticated using (private.sees(task_id));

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
    or case y.kind when 'task' then exists(select 1 from public.task_steps c where c.task_id=y.ref::bigint and c.author<>auth.uid()
        and c.created_at>greatest(now()-interval '3 days',(select d.read_at from public.message_reads d where d.task_id=y.ref::bigint and d.member_id=auth.uid())))
      when 'report' then exists(select 1 from public.report_comments c where c.report_id=y.ref::bigint and c.author<>auth.uid() and c.created_at>greatest(now()-interval '3 days',y.last_at))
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

-- ── @·# 지시와 요청 ────────────────────────────────────────
-- 대표·팀장이 쓰면 지시(중요 표시), 다른 사람이 쓰면 요청. 직원은 받아서 진행 상황만 쓰고, 알바는 쓰지도 받지도 않는다
-- 본사 사람이 그 회사를 맡고 있는지. p_draw면 디자이너만
create function private.covers(p_member uuid,p_company text,p_draw boolean default false) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.members m join public.roles r on r.id=m.role_id where m.id=p_member and m.active and r.side='hq' and (not p_draw or r.see_design)
  and (r.see_all or exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=p_company))) $$;
revoke execute on function private.covers from public, anon, authenticated;
alter table public.tasks add column edited_at timestamptz;   -- 내용을 고친 시각 (상태, 담당, 중요 표시는 빼고)
create or replace function private.task_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare m private.me_t; boss boolean; ord boolean := coalesce(current_setting('app.order',true),'')='1';   -- send_order와 step_task만 켠다
begin
  select * into m from private.me();
  if tg_op='INSERT' then
    new.created_by := auth.uid(); new.has_cost := false; new.created_at := now(); new.ordered := ord;
    if (m.r).side='store' and not ord then
      new.shared:=true; new.status:=0; new.priority:=0; new.visit_at:=null;
      if new.store_id is null then raise exception '매장을 골라주세요'; end if;
      -- 매장은 디자인 요청에 한해, 이 매장 회사를 맡은 디자이너만 고를 수 있다
      if new.assignee is not null and (new.kind<>'design' or not private.covers(new.assignee,(select s.company_id from public.stores s where s.id=new.store_id),true)) then raise exception '이 매장을 맡은 디자이너가 아니에요'; end if;
    end if;
  else
    new.created_by := old.created_by; new.created_at := old.created_at; new.kind := old.kind; new.ordered := old.ordered;
    new.has_cost := exists(select 1 from public.task_costs c where c.task_id=new.id);
    boss := coalesce((m.r).see_all or (m.r).see_company, false);
    -- 디자인 담당은 상태와 담당자(본인)만 바꾸고, 완료는 확정하는 사람이 누른다
    if auth.uid() is not null and not boss and not ord and pg_trigger_depth()=1 then
      if (new.company_id,new.title,new.client,new.priority,new.shared) is distinct from (old.company_id,old.title,old.client,old.priority,old.shared)
         or new.store_id is distinct from old.store_id or new.due is distinct from old.due or new.visit_at is distinct from old.visit_at
         or (new.assignee is distinct from old.assignee and new.assignee is distinct from m.id)
         or (new.status is distinct from old.status and 3 in (new.status, old.status)) then
        raise exception '이 내용을 바꿀 권한이 없어요' using errcode='42501';
      end if;
    end if;
  end if;
  if new.store_id is not null then select s.company_id into strict new.company_id from public.stores s where s.id=new.store_id; end if;
  if new.assignee is not null and not ord and (tg_op='INSERT' or new.assignee is distinct from old.assignee) and not exists(
     select 1 from public.members x join public.roles r on r.id=x.role_id where x.id=new.assignee and x.active and r.side='hq' and not r.see_paid) then
    raise exception '담당자로 지정할 수 없는 사람이에요'; end if;
  if new.assignee is not null and not ord and (tg_op='INSERT' or new.assignee is distinct from old.assignee) and not private.covers(new.assignee,new.company_id) then
    raise exception '이 회사를 맡지 않은 사람이에요'; end if;
  -- 요청 양식을 고친 것은 아래 방아쇠가 적어 준다
  if tg_op='INSERT' then new.edited_at := null;
  elsif (new.title,new.client) is distinct from (old.title,old.client) or new.store_id is distinct from old.store_id or new.due is distinct from old.due or new.visit_at is distinct from old.visit_at then new.edited_at := now();
  elsif pg_trigger_depth()=1 then new.edited_at := old.edited_at; end if;
  new.updated_at := now();
  new.done_at := case when new.status<3 then null when tg_op='UPDATE' and old.status=3 then old.done_at else now() end;
  return new;
end $$;

drop function public.task_summaries(int);
create function public.task_summaries(p_done_days int default 14) returns table(
  id bigint, company_id text, store_id uuid, client text, kind text, title text, status smallint, priority smallint, assignee uuid, created_by uuid, due date, visit_at timestamptz,
  shared boolean, amount bigint, payee text, cost_status smallint, versions int, last_path text, last_body text, last_author uuid, last_at timestamptz, last_channel text, unread int, ordered boolean, step text, step_by uuid,
  created_at timestamptz, edited_at timestamptz, version_at timestamptz)
language sql stable security invoker set search_path='' as $$
select t.id,t.company_id,t.store_id,t.client,t.kind,t.title,t.status,t.priority,t.assignee,t.created_by,t.due,t.visit_at,t.shared,
  c.amount,c.payee,c.status,coalesce(v.no,0),v.path,left(l.body,80),l.author,l.created_at,l.channel,coalesce(u.n,0),t.ordered,left(p.body,80),p.author,t.created_at,t.edited_at,v.created_at
from public.tasks t
left join public.task_costs c on c.task_id=t.id
left join lateral (select no,path,created_at from public.design_versions x where x.task_id=t.id order by no desc limit 1) v on true
left join lateral (select body,author,created_at,channel from public.messages x where x.task_id=t.id order by x.id desc limit 1) l on true
left join lateral (select count(*)::int n from public.messages x where x.task_id=t.id and x.author<>(select auth.uid())
  and x.created_at>coalesce((select read_at from public.message_reads r where r.task_id=t.id and r.member_id=(select auth.uid())),'-infinity')) u on true
left join lateral (select body,author from public.task_steps x where x.task_id=t.id and x.status is not null order by x.id desc limit 1) p on true
where t.status<3 or t.done_at>now()-make_interval(days=>p_done_days) or c.status<2
order by t.priority desc, t.due nulls last, t.id $$;
-- 요청 양식을 고치면 업무에도 고친 시각을 남긴다. 처음 저장할 때 이어서 채우는 1분은 뺀다
create function private.brief_edited() returns trigger language plpgsql security definer set search_path='' as $$
begin update public.tasks set edited_at=now() where id=new.task_id and created_at<now()-interval '1 minute'; return null; end $$;
revoke execute on function private.brief_edited from public, anon, authenticated;
create trigger edited after update on public.design_briefs for each row when (old is distinct from new) execute function private.brief_edited();
drop trigger push_new on public.tasks; create trigger push_new after insert on public.tasks for each row when (not new.ordered) execute function private.queue_push('assign');

-- 업무 알림에 누가 누구에게 요청했는지 적는다: "대목 점장 ○○", 본사는 "마케터 ○○"
create function private.who(p_id uuid,p_store uuid) returns text language sql stable security definer set search_path='' as $$
select concat_ws(' ',case when r.side='store' then coalesce((select s.name from public.stores s join public.member_stores a on a.store_id=s.id where a.member_id=m.id and s.id=p_store),
    (select s.name from public.stores s join public.member_stores a on a.store_id=s.id where a.member_id=m.id order by s.sort limit 1)) end,r.name,m.name)
from public.members m join public.roles r on r.id=m.role_id where m.id=p_id $$;
create function private.asked(p_by uuid,p_who uuid,p_store uuid,p_word text default '요청',p_all boolean default false) returns text language sql stable security definer set search_path='' as
$$ select p_word||': '||private.who(p_by,p_store)||' → 담당: '||coalesce(private.who(p_who,p_store),(select name||' 모두' from public.stores where id=p_store and p_all),'미정') $$;
revoke execute on function private.who, private.asked from public, anon, authenticated;
do $do$
declare d text := pg_get_functiondef('private.take_push(uuid)'::regprocedure); n text;
begin
  n := replace(d,$x$txt := t.title; link := 'task/'||t.id;$x$,$x$txt := left(t.title,50)||E'\n'||private.asked(t.created_by,t.assignee,t.store_id); link := 'task/'||t.id;$x$);
  if n=d then raise exception '알림 문구를 바꾸지 못했어요'; end if;
  execute n;
end $do$;

-- 내가 보낼 수 있는 사람. 매장은 자기 매장 사람과 담당 본사, 본사는 담당 회사 안, 대표·팀장은 모두
create function public.order_targets() returns table(member_id uuid,role_id text,stores uuid[],companies text[]) language sql stable security definer set search_path='' as $$
select m.id,m.role_id,array(select a.store_id from public.member_stores a where a.member_id=m.id),
  case when r.see_all then array(select c.id from public.companies c) when r.side='hq' then array(select c.company_id from public.member_companies c where c.member_id=m.id)
    else array(select distinct s.company_id from public.member_stores a join public.stores s on s.id=a.store_id where a.member_id=m.id) end
from public.members m join public.roles r on r.id=m.role_id cross join private.me() x
where m.active and m.id<>x.id and not r.visits_only and ((x.r).side='hq' or (x.r).can_report) and ((x.r).see_all or r.see_all
  or ((x.r).side='hq' and r.side='hq' and exists(select 1 from public.member_companies a join public.member_companies b using(company_id) where a.member_id=x.id and b.member_id=m.id))
  or ((x.r).side='hq' and r.side='store' and exists(select 1 from public.member_stores a join public.stores s on s.id=a.store_id join public.member_companies b on b.company_id=s.company_id where a.member_id=m.id and b.member_id=x.id))
  or ((x.r).side='store' and r.side='store' and exists(select 1 from public.member_stores a join public.member_stores b using(store_id) where a.member_id=x.id and b.member_id=m.id))
  or ((x.r).side='store' and r.side='hq' and exists(select 1 from public.member_stores a join public.stores s on s.id=a.store_id join public.member_companies b on b.company_id=s.company_id where a.member_id=x.id and b.member_id=m.id))) $$;

-- p: title, due, body(쓴 글 그대로), to: [{store_id, company_id, assignee}]
create function public.send_order(p jsonb) returns bigint[] language plpgsql security definer set search_path='' as $$
declare m private.me_t; e jsonb; v_store uuid; v_co text; v_who uuid; v_id bigint; v_ids bigint[] := '{}'; v_title text := left(trim(p->>'title'),80); v_due date := (p->>'due')::date;
begin
  select * into m from private.me();
  if m.id is null or not ((m.r).side='hq' or (m.r).can_report) then raise exception '지시와 요청을 쓸 권한이 없어요' using errcode='42501'; end if;
  if coalesce(v_title,'')='' then raise exception '할 일을 적어주세요'; end if;
  if jsonb_typeof(p->'to') is distinct from 'array' or jsonb_array_length(p->'to') not between 1 and 60 then raise exception '받는 곳을 골라주세요'; end if;
  for e in select * from jsonb_array_elements(p->'to') loop
    v_store := (e->>'store_id')::uuid; v_who := (e->>'assignee')::uuid; v_co := e->>'company_id';
    if v_store is not null then v_co := (select s.company_id from public.stores s where s.id=v_store and s.active); end if;
    if v_co is null or (v_store is null and v_who is null)
       or ((m.r).side='store' and not exists(select 1 from public.member_stores a where a.member_id=m.id and a.store_id=v_store))
       or ((m.r).side='hq' and not (m.r).see_all and not exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=v_co))
       or (v_who is not null and not exists(select 1 from public.order_targets() o join public.roles r on r.id=o.role_id where o.member_id=v_who and case when r.side='store' then v_store=any(o.stores) else v_co=any(o.companies) end))
      then raise exception '이 사람이나 매장에는 보낼 수 없어요' using errcode='42501'; end if;
    perform set_config('app.order','1',true);
    insert into public.tasks(company_id,store_id,kind,title,priority,assignee,due,shared) values(v_co,v_store,'etc',v_title,case when (m.r).see_all then 1 else 0 end,v_who,v_due,v_store is not null) returning id into v_id;
    perform set_config('app.order','',true);
    insert into public.task_steps(task_id,author,body) values(v_id,m.id,left(coalesce(p->>'body',''),4000));
    perform private.notify(array(select x.id from public.members x join public.roles r on r.id=x.role_id where x.active and x.id<>m.id
        and case when v_who is not null then x.id=v_who else not r.visits_only and exists(select 1 from public.member_stores a where a.member_id=x.id and a.store_id=v_store) end),
      case when (m.r).see_all then '지시: ' else '요청: ' end||v_title,private.asked(m.id,v_who,v_store,case when (m.r).see_all then '지시' else '요청' end,true)||coalesce(' · 마감 '||to_char(v_due,'FMMM/FMDD'),''),'task/'||v_id);
    v_ids := v_ids||v_id;
  end loop;
  return v_ids;
end $$;

-- 진행 상황 쓰기와 상태 바꾸기. 그 지시를 볼 수 있는 사람(알바 빼고)이 쓰고, 시킨 사람과 담당에게 알린다
create function public.step_task(p_task bigint,p_status int,p_body text) returns void language plpgsql security definer set search_path='' as $$
declare m private.me_t; t public.tasks; v_body text := trim(coalesce(p_body,'')); v_name text;
begin
  select * into m from private.me(); select * into t from public.tasks where id=p_task and ordered;
  if m.id is null or t.id is null or (m.r).visits_only or not private.sees(p_task) then raise exception '진행 상황을 쓸 권한이 없어요' using errcode='42501'; end if;
  if p_status is null or p_status not between 0 and 3 then raise exception '상태를 골라주세요'; end if;
  if v_body='' and p_status=t.status then raise exception '진행 상황을 적어주세요'; end if;
  if p_status<>t.status then perform set_config('app.order','1',true); update public.tasks set status=p_status where id=p_task; perform set_config('app.order','',true); end if;
  insert into public.task_steps(task_id,author,status,body) values(p_task,m.id,p_status,v_body);
  select name into v_name from public.members where id=m.id;
  perform private.notify(array(select distinct x from unnest(array[t.created_by,t.assignee]) x where x is not null and x<>m.id),t.title,
    v_name||': '||concat_ws(' · ',case when p_status<>t.status then (array['요청','진행','확인 대기','완료'])[p_status+1] end,nullif(v_body,'')),'task/'||p_task);
end $$;
revoke execute on function public.task_summaries, public.order_targets, public.send_order, public.step_task from public, anon, authenticated;
grant execute on function public.task_summaries, public.order_targets, public.send_order, public.step_task to authenticated;
alter publication supabase_realtime add table public.task_steps;

-- 메모는 쓴 사람만 본다. 업무마다 사람마다 한 장. 이미 적힌 메모는 업무를 만든 사람 것으로 남긴다
alter table public.task_notes add column member_id uuid references public.members on delete cascade;
update public.task_notes n set member_id=t.created_by from public.tasks t where t.id=n.task_id;
alter table public.task_notes alter column member_id set not null, alter column member_id set default auth.uid(), drop constraint task_notes_pkey, add primary key(task_id,member_id);
create index on public.task_notes(member_id);
drop policy r on public.task_notes; drop policy c on public.task_notes; drop policy u on public.task_notes;
create policy r on public.task_notes for select to authenticated using (member_id=(select auth.uid()) and private.sees(task_id));
create policy c on public.task_notes for insert to authenticated with check (member_id=(select auth.uid()) and private.sees(task_id));
create policy u on public.task_notes for update to authenticated using (member_id=(select auth.uid()) and private.sees(task_id)) with check (member_id=(select auth.uid()) and private.sees(task_id));
do $do$ declare d text := pg_get_functiondef('public.save_task(jsonb)'::regprocedure); n text; begin
  n := replace(d,$a$insert into public.task_notes values(v,p->>'memo') on conflict(task_id) do$a$,$b$insert into public.task_notes(task_id,memo) values(v,p->>'memo') on conflict(task_id,member_id) do$b$);
  if n=d then raise exception 'save_task 메모 부분을 찾지 못했어요'; end if; execute n;
end $do$;

-- ── 내 메모장과 내 할 일: 본인만 읽고 쓴다. 대표와 관리자도 못 본다 ──
create table public.my_notes(
  id bigint generated always as identity primary key, member_id uuid not null default auth.uid() references public.members on delete cascade,
  kind text not null check (kind in ('note','todo')), body text not null check (char_length(body) between 1 and 10000), pinned boolean not null default false, done boolean not null default false,
  due date, at time, told boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check (kind='todo' or (due is null and not done)), check (at is null or due is not null));
create index on public.my_notes(member_id); create index on public.my_notes(due) where not told and not done;
alter table public.my_notes enable row level security;
revoke all on public.my_notes from anon, authenticated;
grant select, delete, insert(kind,body,pinned,done,due,at), update(body,pinned,done,due,at) on public.my_notes to authenticated;
create function private.on_duty() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from private.me()) $$;
create policy mine on public.my_notes for all to authenticated using (member_id=(select auth.uid()) and (select private.on_duty())) with check (member_id=(select auth.uid()) and (select private.on_duty()));
create function private.my_note_touch() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='UPDATE' and new.told=old.told and (new.due,new.at) is distinct from (old.due,old.at) then new.told := false; end if;
  if tg_op='INSERT' or new.body is distinct from old.body then new.updated_at := now(); end if;
  return new;
end $$;
create trigger touch before insert or update on public.my_notes for each row execute function private.my_note_touch();
-- 시각을 적었으면 그 시각에, 날짜만 적었으면 아침 8시에 본인에게만 알린다. 하루 넘게 지난 것은 알리지 않는다
create function private.remind_mine(p_now timestamptz) returns void language plpgsql security definer set search_path='' as $$
declare n public.my_notes;
begin
  for n in update public.my_notes x set told=true where not x.told and not x.done and x.due is not null and (x.due+coalesce(x.at,time '08:00')) at time zone 'Asia/Seoul'<=p_now returning x.* loop
    if (n.due+coalesce(n.at,time '08:00')) at time zone 'Asia/Seoul'>p_now-interval '1 day' then perform private.notify(array[n.member_id],'내 할 일: '||left(split_part(n.body,E'\n',1),60),coalesce(to_char(n.at,'HH24:MI'),'오늘'),'mine'); end if;
  end loop;
end $$;
select cron.schedule('my-notes','*/5 * * * *',$$select private.remind_mine(now())$$);
revoke execute on function private.on_duty from public, anon; grant execute on function private.on_duty to authenticated;
revoke execute on function private.my_note_touch, private.remind_mine from public, anon, authenticated;
alter publication supabase_realtime add table public.my_notes;

-- ── 업무를 맡길 수 있는 본사 사람과 담당 회사 ─────────────────
-- 본사는 자기 담당 회사가 겹치는 사람을, 매장은 자기 매장 회사를 맡은 디자이너만 본다
create function public.task_doers() returns table(member_id uuid,companies text[]) language sql stable security definer set search_path='' as $$
select y.id,y.cos from (select m.id,r.see_design,array(select c.id from public.companies c where (r.see_all or exists(select 1 from public.member_companies a where a.member_id=m.id and a.company_id=c.id))
    and case when (x.r).see_all then true when (x.r).side='hq' then exists(select 1 from public.member_companies a where a.member_id=x.id and a.company_id=c.id)
      else exists(select 1 from public.member_stores a join public.stores s on s.id=a.store_id where a.member_id=x.id and s.company_id=c.id) end) cos
  from private.me() x, public.members m join public.roles r on r.id=m.role_id
  where m.active and r.side='hq' and not r.see_paid and (x.r).can_create and ((x.r).side='hq' or r.see_design)) y where cardinality(y.cos)>0 $$;
-- 매장이 디자이너를 골라 보내도 담당 마케터가 새 요청을 알게 한다
do $do$ declare d text := pg_get_functiondef('private.take_push(uuid)'::regprocedure); n text; begin
  n := replace(d,'(t.assignee is null and (u.see_company or u.see_design) and private.sees(t.id)','((u.see_company or (u.see_design and t.assignee is null)) and t.status=0 and private.sees(t.id)');
  n := replace(n,$x$when t.assignee is null then '새 요청이 들어왔어요'$x$,$x$when t.assignee is null or t.created_by=o.by_member and exists(select 1 from public.members m2 join public.roles r2 on r2.id=m2.role_id where m2.id=t.created_by and r2.side='store') then '새 요청이 들어왔어요'$x$);
  if n=d or position('t.assignee is null))' in n)=0 then raise exception '새 요청 알림을 바꾸지 못했어요'; end if; execute n;
end $do$;

-- ── 매장 직원 관리는 점장이 한다 ─────────────────────────────
-- 초대, 가입 승인, 이용 정지, 재설정. 점장이 없는 매장은 관리자가 한다
alter table public.roles add column can_staff boolean not null default false, add column can_approve boolean not null default false;
update public.roles set can_staff=true where id='manager'; update public.roles set can_approve=true where id='ceo';
create or replace function private.may_manage(p_role text,p_stores uuid[]) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m, public.roles r where r.id=p_role and (m.is_admin or (
  (m.r).can_staff and r.side='store' and r.rank>(m.r).rank and cardinality(p_stores)>0
  and p_stores <@ (select coalesce(array_agg(store_id),'{}') from public.member_stores where member_id=m.id)))) $$;
-- 점주는 직원을 관리하지 않지만 자기 매장 사람의 연락처는 전처럼 본다
create or replace function public.member_cards() returns table(member_id uuid,email text,phone text,title text) language sql stable security definer set search_path='' as $$
select m.id,case when u.email like '%.invalid' then '' else u.email::text end,coalesce(i.phone,''),coalesce(i.title,'') from public.members m join auth.users u on u.id=m.id left join private.member_info i on i.member_id=m.id
where exists(select 1 from private.me()) and (m.id=auth.uid() or private.has('see_all') or private.manages(m.id)
  or exists(select 1 from private.me() x join public.roles r on r.id=m.role_id where (x.r).can_invite_store and r.side='store' and r.rank>(x.r).rank
    and exists(select 1 from public.member_stores a where a.member_id=m.id) and not exists(select 1 from public.member_stores a where a.member_id=m.id and a.store_id not in (select b.store_id from public.member_stores b where b.member_id=x.id)))) $$;

-- ── 대표님 승인·반려 ───────────────────────────────────────
-- 업무(시안 포함)와 보고는 담당자가 승인을 요청하고, 비용은 적는 순간 승인 대기가 된다. 승인과 반려는 can_approve(대표)만 하고 관리자 권한으로는 못 한다
create table public.approvals(kind text not null check (kind in ('task','report','cost')), ref bigint not null, status smallint not null default 0 check (status between 0 and 2),   -- 0 대기, 1 승인, 2 반려
  asked_by uuid not null references public.members, asked_at timestamptz not null default now(), reason text not null default '' check (char_length(reason)<=1000), decided_by uuid references public.members, decided_at timestamptz, primary key(kind,ref));
create index on public.approvals(asked_by); create index on public.approvals(decided_by);
alter table public.approvals enable row level security;
create function private.sees_approval(p_kind text,p_ref bigint) returns boolean language sql stable security definer set search_path='' as
$$ select case p_kind when 'report' then private.sees_report(p_ref) when 'task' then private.sees(p_ref) else private.has('can_cost') and private.sees(p_ref) end $$;
create policy r on public.approvals for select to authenticated using (private.sees_approval(kind,ref));
revoke all on public.approvals from anon, authenticated;
grant select(kind,ref,status,asked_by,asked_at,decided_by,decided_at) on public.approvals to authenticated;   -- 반려 이유는 아래 함수로만
create function private.near_approval(p_kind text,p_ref bigint,p_asked uuid) returns boolean language sql stable security definer set search_path='' as $$
select private.has('can_approve') or p_asked=auth.uid() or case p_kind when 'report' then exists(select 1 from public.reports x where x.id=p_ref and x.author=auth.uid())
  else exists(select 1 from public.tasks t where t.id=p_ref and auth.uid() in (t.created_by,t.assignee)) end $$;
create function public.approval_list() returns table(kind text,ref bigint,status smallint,asked_by uuid,asked_at timestamptz,decided_at timestamptz,reason text,store_id uuid,company_id text,title text) language sql stable security definer set search_path='' as $$
select v.kind,v.ref,v.status,v.asked_by,v.asked_at,v.decided_at,case when private.near_approval(v.kind,v.ref,v.asked_by) then v.reason else '' end,coalesce(t.store_id,q.store_id),coalesce(t.company_id,s.company_id),
  coalesce(t.title,to_char(q.day,'FMMM/FMDD')||' '||case q.part when 'hall' then '홀 보고' when 'kitchen' then '주방 보고' else '업무 보고' end)
from public.approvals v left join public.tasks t on v.kind<>'report' and t.id=v.ref left join public.reports q on v.kind='report' and q.id=v.ref left join public.stores s on s.id=q.store_id
where (v.status=0 or v.decided_at>now()-interval '90 days') and private.sees_approval(v.kind,v.ref) order by v.asked_at desc $$;
create function private.bosses() returns uuid[] language sql stable security definer set search_path='' as
$$ select coalesce(array_agg(m.id),'{}') from public.members m join public.roles r on r.id=m.role_id where m.active and r.can_approve and m.id is distinct from auth.uid() $$;
create function private.approval_name(p_kind text,p_ref bigint) returns text language sql stable security definer set search_path='' as $$
select case when p_kind='report' then (select concat_ws(' ',coalesce((select name from public.stores where id=x.store_id),(select name from public.members where id=x.author)),to_char(x.day,'FMMM/FMDD'),'보고') from public.reports x where x.id=p_ref)
  else (select t.title||case when p_kind='cost' then coalesce(' · 비용 '||(select to_char(c.amount,'FM999,999,999,999') from public.task_costs c where c.task_id=t.id)||'원','') else '' end from public.tasks t where t.id=p_ref) end $$;
create function private.approval_link(p_kind text,p_ref bigint) returns text language sql immutable set search_path='' as $$ select case when p_kind='report' then 'reports/' else 'task/' end||p_ref $$;
create function public.ask_approval(p_kind text,p_ref bigint) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.sees_approval(p_kind,p_ref) or private.has('visits_only') or not (case when p_kind='report' then exists(select 1 from public.reports x where x.id=p_ref and x.author=auth.uid())
      when p_kind='cost' then private.judges(p_ref) and exists(select 1 from public.task_costs c where c.task_id=p_ref and c.status=0)
      else private.judges(p_ref) or exists(select 1 from public.tasks t where t.id=p_ref and auth.uid() in (t.created_by,t.assignee)) end) then
    raise exception '승인을 요청할 권한이 없어요' using errcode='42501'; end if;
  insert into public.approvals(kind,ref,asked_by) values(p_kind,p_ref,auth.uid()) on conflict(kind,ref) do update set status=0,asked_by=auth.uid(),asked_at=now(),reason='',decided_by=null,decided_at=null where approvals.status<>0;
  if not found then raise exception '이미 승인을 기다리고 있어요'; end if;
  perform private.notify(private.bosses(),'승인 요청: '||private.approval_name(p_kind,p_ref),private.who(auth.uid(),null)||' 님이 승인을 요청했어요',private.approval_link(p_kind,p_ref));
end $$;
-- p_ok가 비어 있으면 승인이나 반려를 거둔다
create function public.decide_approval(p_kind text,p_ref bigint,p_ok boolean,p_reason text default '') returns void language plpgsql security definer set search_path='' as $$
declare v public.approvals; v_cost smallint; v_reason text := trim(coalesce(p_reason,'')); v_to uuid[];
begin
  if not private.has('can_approve') or not private.sees_approval(p_kind,p_ref) then raise exception '승인과 반려는 대표님만 할 수 있어요' using errcode='42501'; end if;
  if p_ok is false and v_reason='' then raise exception '반려하는 이유를 적어주세요'; end if;
  if p_kind='cost' then
    select status into v_cost from public.task_costs where task_id=p_ref for update;
    if v_cost is null then raise exception '비용을 찾을 수 없어요'; elsif v_cost=2 then raise exception '이미 지급이 끝났어요'; end if;
    insert into public.approvals(kind,ref,asked_by) select 'cost',p_ref,t.created_by from public.tasks t where t.id=p_ref on conflict do nothing;
  end if;
  select * into v from public.approvals where kind=p_kind and ref=p_ref for update; if not found then raise exception '승인 요청을 찾을 수 없어요'; end if;
  if (p_ok is null)=(v.status=0) then raise exception '이미 처리했어요. 새로고침해 주세요'; end if;
  update public.approvals set status=case when p_ok is null then 0 when p_ok then 1 else 2 end,reason=case when p_ok is null then '' else v_reason end,decided_by=case when p_ok is not null then auth.uid() end,decided_at=case when p_ok is not null then now() end where kind=p_kind and ref=p_ref;
  if p_kind='cost' and v_cost<>(p_ok is true)::int then update public.task_costs set status=(p_ok is true)::int where task_id=p_ref; end if;
  if p_ok is null then return; end if;
  select array_agg(distinct x) into v_to from unnest(array[v.asked_by,(select assignee from public.tasks where id=p_ref and p_kind<>'report')]) x where x is not null and x<>auth.uid();
  perform private.notify(coalesce(v_to,'{}'),case when p_ok then '승인됨: ' else '반려됨: ' end||private.approval_name(p_kind,p_ref),case when v_reason<>'' then v_reason else '대표님이 승인했어요' end,private.approval_link(p_kind,p_ref));
end $$;
-- 비용 승인은 대표만, 승인 표와 비용 상태가 어긋나지 않게 이 함수로만 바꾼다
do $do$ declare d text := pg_get_functiondef('private.cost_guard()'::regprocedure); n text; begin
  n := replace(replace(d,'new.status=1 and (m.r).see_all then','new.status=1 and (m.r).can_approve and exists(select 1 from public.approvals v where v.kind=''cost'' and v.ref=old.task_id and v.status=1) then'),
    'new.status=0 and (m.r).see_all then','new.status=0 and (m.r).can_approve and exists(select 1 from public.approvals v where v.kind=''cost'' and v.ref=old.task_id and v.status<>1) then');
  if length(n)-length(d)<200 then raise exception '비용 승인 규칙을 바꾸지 못했어요'; end if; execute n;
end $do$;
insert into public.approvals(kind,ref,status,asked_by,asked_at,decided_by,decided_at) select 'cost',c.task_id,1,t.created_by,c.approved_at,c.approved_by,c.approved_at from public.task_costs c join public.tasks t on t.id=c.task_id where c.status>0 and c.approved_at is not null;
-- 새 비용이나 고친 금액은 다시 승인 대기가 되고 대표에게 알린다
create function private.cost_ask() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from public.approvals where kind='cost' and ref=coalesce(new.task_id,old.task_id);
  if tg_op<>'DELETE' and auth.uid() is not null then
    insert into public.approvals(kind,ref,asked_by) values('cost',new.task_id,auth.uid());
    perform private.notify(private.bosses(),'승인 요청: '||private.approval_name('cost',new.task_id),private.who(auth.uid(),null)||' 님이 비용을 올렸어요','task/'||new.task_id);
  end if;
  return null;
end $$;
create trigger ask_new after insert or delete on public.task_costs for each row execute function private.cost_ask();
create trigger ask_edit after update on public.task_costs for each row when ((new.amount,new.payee) is distinct from (old.amount,old.payee)) execute function private.cost_ask();
-- 승인받은 뒤 새 시안을 올리거나 보고를 고치면 그 승인은 더 이상 맞지 않으므로 지운다
create function private.approval_stale() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='design_versions' then delete from public.approvals where kind='task' and ref=new.task_id and status=1;
  elsif tg_op='DELETE' then delete from public.approvals where kind='report' and ref=old.id;
  else delete from public.approvals where kind='report' and ref=new.id and status=1; end if;
  return null;
end $$;
create trigger stale after insert on public.design_versions for each row execute function private.approval_stale();
create trigger stale after update on public.reports for each row when ((to_jsonb(new)-'updated_at') is distinct from (to_jsonb(old)-'updated_at')) execute function private.approval_stale();
create trigger gone after delete on public.reports for each row execute function private.approval_stale();
create function private.approval_gone() returns trigger language plpgsql security definer set search_path='' as $$ begin delete from public.approvals where kind<>'report' and ref=old.id; return null; end $$;
create trigger gone after delete on public.tasks for each row execute function private.approval_gone();
-- 승인을 기다리거나 반려된 업무는 완료로 넘길 수 없다
create function private.approval_hold() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and not private.has('can_approve') and exists(select 1 from public.approvals v where v.kind='task' and v.ref=new.id and v.status in (0,2)) then
    raise exception '대표님 승인을 받아야 완료할 수 있어요'; end if;
  return new;
end $$;
create trigger hold before update of status on public.tasks for each row when (new.status=3 and old.status<3) execute function private.approval_hold();
revoke execute on function public.task_doers, public.approval_list, public.ask_approval, public.decide_approval from public, anon, authenticated;
grant execute on function public.task_doers, public.approval_list, public.ask_approval, public.decide_approval to authenticated;
revoke execute on function private.near_approval, private.bosses, private.approval_name, private.approval_link, private.cost_ask, private.approval_stale, private.approval_gone, private.approval_hold from public, anon, authenticated;
revoke execute on function private.sees_approval from public, anon; grant execute on function private.sees_approval to authenticated;
alter publication supabase_realtime add table public.approvals;
