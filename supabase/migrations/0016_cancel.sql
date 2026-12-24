-- 요청·승인 요청·일정의 취소와 날짜 변경. 취소한 것은 지우지 않고 "취소됨"으로 남긴다
alter table public.tasks add column cancelled_at timestamptz, add column cancelled_by uuid references public.members;
create index on public.tasks(cancelled_by);
alter table public.events add column cancelled_at timestamptz, add column cancelled_by uuid references public.members, add column skips date[] not null default '{}' check (cardinality(skips)<=400);   -- skips: 반복 일정에서 그날만 취소
create index on public.events(cancelled_by);

-- 소식을 받을 사람: 요청한 사람, 담당자, 매장에도 보이는 일이면 그 매장 점주·점장·매니저
create function private.task_people(t public.tasks) returns uuid[] language sql stable security definer set search_path='' as $$
select coalesce(array_agg(distinct m.id),'{}') from public.members m join public.roles r on r.id=m.role_id where m.active and m.id is distinct from auth.uid() and (m.id in (t.created_by,t.assignee)
  or ((t.shared or t.ordered) and r.can_report and exists(select 1 from public.member_stores s where s.member_id=m.id and s.store_id=t.store_id))) $$;

-- 대표에게 보낸 승인 요청: 요청한 사람이 답이 오기 전까지. 비용은 적는 순간이 곧 승인 요청이라 금액을 함께 뺀다
create function public.cancel_approval(p_kind text,p_ref bigint) returns void language plpgsql security definer set search_path='' as $$
declare v public.approvals; v_name text;
begin
  select * into v from public.approvals where kind=p_kind and ref=p_ref for update;
  if not found or v.asked_by<>auth.uid() or not private.on_duty() or not private.sees_approval(p_kind,p_ref) then raise exception '승인을 요청한 사람만 취소할 수 있어요' using errcode='42501'; end if;
  if v.status<>0 then raise exception '이미 대표님이 답했어요. 새로고침해 주세요'; end if;
  v_name := private.approval_name(p_kind,p_ref);
  if p_kind='cost' then delete from public.task_costs where task_id=p_ref and status=0; end if;
  delete from public.approvals where kind=p_kind and ref=p_ref;
  perform private.notify(private.bosses(),'승인 요청 취소: '||v_name,private.who(auth.uid(),null)||' 님이 요청을 취소했어요',private.approval_link(p_kind,p_ref));
end $$;

-- 업무·디자인·촬영 요청과 지시: 보낸 사람은 시작하기 전까지, 대표·팀장과 담당 마케터는 끝나기 전까지
create function public.cancel_task(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
declare t public.tasks;
begin
  select * into t from public.tasks where id=p_id for update;
  if t.id is null or not private.on_duty() or not private.sees(p_id) or not (private.judges(p_id) or t.created_by=auth.uid()) then raise exception '요청한 사람과 담당 마케터, 대표·팀장만 취소할 수 있어요' using errcode='42501'; end if;
  if t.status=3 then raise exception '이미 끝났거나 취소한 일이에요'; end if;
  if not private.judges(p_id) and t.status>0 and not exists(select 1 from public.shoot_plans s where s.task_id=p_id and s.state<>'shot') then raise exception '이미 시작한 일이에요. 대화로 말해 주세요'; end if;
  if exists(select 1 from public.task_costs c where c.task_id=p_id and c.status>0) then raise exception '승인된 비용이 있어요. 비용을 먼저 정리해 주세요'; end if;
  delete from public.task_costs where task_id=p_id; delete from public.approvals where kind='task' and ref=p_id;
  perform set_config('app.order','1',true); update public.tasks set status=3,cancelled_at=now(),cancelled_by=auth.uid() where id=p_id; perform set_config('app.order','',true);
  perform private.notify(private.task_people(t),'취소됨: '||t.title,private.who(auth.uid(),t.store_id)||' 님이 취소했어요','task/'||p_id);
end $$;
create function public.restore_task(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
declare t public.tasks;
begin
  select * into t from public.tasks where id=p_id and cancelled_at is not null for update;
  if t.id is null or not private.on_duty() or not private.sees(p_id) or not (private.judges(p_id) or t.cancelled_by=auth.uid()) then raise exception '취소한 사람과 담당 마케터, 대표·팀장만 되살릴 수 있어요' using errcode='42501'; end if;
  perform set_config('app.order','1',true); update public.tasks set status=0 where id=p_id; perform set_config('app.order','',true);
  perform private.notify(private.task_people(t),'다시 진행: '||t.title,private.who(auth.uid(),t.store_id)||' 님이 취소를 되돌렸어요','task/'||p_id);
end $$;
create function private.uncancel() returns trigger language plpgsql set search_path='' as $$ begin new.cancelled_at := null; new.cancelled_by := null; return new; end $$;
create trigger uncancel before update of status on public.tasks for each row when (old.cancelled_at is not null and new.status<3) execute function private.uncancel();

-- 달력에서 바로 마감, 촬영·방문 시각, 담당을 바꾼다. 보낸 사람은 시작하기 전까지 마감만
create function public.move_task(p_id bigint,p_due date,p_visit timestamptz,p_assignee uuid) returns void language plpgsql security definer set search_path='' as $$
declare t public.tasks;
begin
  select * into t from public.tasks where id=p_id for update;
  if t.id is null or not private.on_duty() or not private.sees(p_id) or t.status=3 then raise exception '바꿀 수 없는 일이에요' using errcode='42501'; end if;
  if p_visit is distinct from t.visit_at and exists(select 1 from public.shoot_plans s where s.task_id=p_id) then raise exception '촬영 날짜는 요청을 열어 ‘날짜 바꾸기’로 서로 맞춰주세요'; end if;
  if private.judges(p_id) then update public.tasks set due=p_due,visit_at=p_visit,assignee=p_assignee where id=p_id;
  elsif t.created_by=auth.uid() and t.status=0 and p_visit is not distinct from t.visit_at and p_assignee is not distinct from t.assignee then
    perform set_config('app.order','1',true); update public.tasks set due=p_due where id=p_id; perform set_config('app.order','',true);
  else raise exception '요청한 사람은 시작하기 전까지 마감만 바꿀 수 있어요' using errcode='42501'; end if;
end $$;
create function private.task_moved() returns trigger language plpgsql security definer set search_path='' as $$
declare f text := 'FMMM/FMDD'; v_line text;
begin
  if auth.uid() is null then return null; end if;
  v_line := concat_ws(E'\n',case when new.due is distinct from old.due then '마감 '||coalesce(to_char(old.due,f),'미정')||' → '||coalesce(to_char(new.due,f),'미정') end,
    -- 촬영 요청의 날짜는 서로 맞추는 쪽에서 따로 알린다
    case when new.visit_at is distinct from old.visit_at and not exists(select 1 from public.shoot_plans s where s.task_id=new.id) then '촬영·방문 '||coalesce(to_char(old.visit_at at time zone 'Asia/Seoul',f||' HH24:MI'),'미정')||' → '||coalesce(to_char(new.visit_at at time zone 'Asia/Seoul',f||' HH24:MI'),'미정') end);
  if v_line<>'' then perform private.notify(private.task_people(new),'일정 변경: '||new.title,v_line,'task/'||new.id); end if;
  return null;
end $$;
create trigger moved after update on public.tasks for each row when (new.status<3 and (new.due is distinct from old.due or new.visit_at is distinct from old.visit_at)) execute function private.task_moved();

-- 일정: 취소하면 알림이 멈추고 달력에 "취소됨"으로 남는다. 반복 일정은 하루만 뺄 수도 있다
create or replace function private.event_on(e public.events,d date) returns boolean language sql immutable set search_path='' as $$
select e.cancelled_at is null and not d=any(e.skips) and d>=e.day and (e.until is null or d<=e.until) and case e.repeat when 'week' then (d-e.day)%7=0
  when 'month' then extract(day from d)=least(extract(day from e.day),extract(day from (date_trunc('month',d::timestamp)+interval '1 month -1 day'))) else d<=coalesce(e.to_day,e.day) end $$;
create function public.cancel_event(p_id bigint,p_day date default null,p_undo boolean default false) returns void language plpgsql security definer set search_path='' as $$
declare e public.events;
begin
  select * into e from public.events x where x.id=p_id and (x.created_by=auth.uid() or (private.has('see_all') and private.in_event(auth.uid(),x.created_by,x.everyone,x.people,x.stores,x.companies,x.kind))) for update;
  if e.id is null or not private.on_duty() then raise exception '만든 사람과 대표·팀장만 취소할 수 있어요' using errcode='42501'; end if;
  if p_day is not null and e.repeat<>'' then
    if p_undo=(not p_day=any(e.skips)) then raise exception '이미 처리했어요. 새로고침해 주세요'; end if;
    update public.events set skips=case when p_undo then array_remove(skips,p_day) else skips||p_day end where id=p_id;
  else
    if p_undo=(e.cancelled_at is null) then raise exception '이미 처리했어요. 새로고침해 주세요'; end if;
    update public.events set cancelled_at=case when p_undo then null else now() end,cancelled_by=case when p_undo then null else auth.uid() end where id=p_id;
  end if;
  perform private.notify(array_remove(private.event_people(e),auth.uid()),case when p_undo then '다시 진행: ' else '일정 취소: ' end||e.title,private.event_line(e,coalesce(p_day,e.day)),'calendar/'||coalesce(p_day,e.day));
end $$;
-- 날짜나 시간을 고치면 전에 보던 사람과 새로 보는 사람에게 알린다
do $do$ declare d text := pg_get_functiondef('public.save_event(jsonb)'::regprocedure); n text; begin
  n := replace(d,'companies=e.companies where id=v_id; return v_id;',$r$companies=e.companies where id=v_id;
    if (old.title,old.day,old.repeat) is distinct from (e.title,e.day,e.repeat) or old.to_day is distinct from e.to_day or old.at is distinct from e.at then
      perform private.notify(array(select distinct x from unnest(private.event_people(e)||private.event_people(old)) x where x<>m.id),'일정 변경: '||e.title,'바뀐 일정: '||private.event_line(e,e.day),'calendar/'||e.day); end if;
    return v_id;$r$);
  if n=d then raise exception '일정 고치기를 바꾸지 못했어요'; end if; execute n;
end $do$;

revoke execute on function private.task_people, private.uncancel, private.task_moved, public.cancel_approval, public.cancel_task, public.restore_task, public.move_task, public.cancel_event from public, anon, authenticated;
grant execute on function public.cancel_approval, public.cancel_task, public.restore_task, public.move_task, public.cancel_event to authenticated;

-- 매장의 달 목표: 누적 매출과 사입비를 목표와 견준다. 보고를 볼 수 있는 사람이 보고, 대표·팀장과 그 매장 점주·점장이 적는다
create table public.store_goals(
  store_id uuid not null references public.stores on delete cascade, month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  sales bigint not null check (sales between 1 and 100000000000), buy_pct numeric(4,1) check (buy_pct between 1 and 99),
  updated_by uuid not null default auth.uid() references public.members, updated_at timestamptz not null default now(), primary key(store_id,month));
create index on public.store_goals(updated_by);
alter table public.store_goals enable row level security;
create policy r on public.store_goals for select to authenticated using (private.sees_store_report(store_id));
revoke all on public.store_goals from anon, authenticated; grant select on public.store_goals to authenticated;
create function public.save_goal(p_store uuid,p_month text,p_sales bigint,p_buy numeric default null) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.on_duty() or not private.sees_store_report(p_store) or not (private.has('see_all') or private.has('can_invite_store')) then raise exception '대표·팀장과 이 매장 점주·점장만 목표를 적을 수 있어요' using errcode='42501'; end if;
  if p_sales is null then delete from public.store_goals where store_id=p_store and month=p_month; return; end if;
  insert into public.store_goals(store_id,month,sales,buy_pct) values(p_store,p_month,p_sales,p_buy)
    on conflict(store_id,month) do update set sales=excluded.sales,buy_pct=excluded.buy_pct,updated_by=auth.uid(),updated_at=now();
end $$;

-- 쓰다 만 보고. 본인만 보고, 올리거나 버리면 지운다
create table public.report_drafts(member_id uuid not null default auth.uid() references public.members on delete cascade, key text not null check (key ~ '^(hall|kitchen|work)\|[0-9a-z-]{0,36}\|\d{4}-\d\d-\d\d$'),
  body jsonb not null check (jsonb_typeof(body)='object' and pg_column_size(body)<60000), at timestamptz not null, primary key(member_id,key));
alter table public.report_drafts enable row level security;
create policy r on public.report_drafts for select to authenticated using (member_id=(select auth.uid()));
revoke all on public.report_drafts from anon, authenticated; grant select on public.report_drafts to authenticated;
-- 늦게 도착한 옛 글이 새 글을 덮지 않게 쓴 시각을 견준다
create function public.save_draft(p_key text,p_body jsonb,p_at timestamptz) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.on_duty() then raise exception '권한이 없어요' using errcode='42501'; end if;
  if p_body is null then delete from public.report_drafts where member_id=auth.uid() and key=p_key; return; end if;
  if (select count(*) from public.report_drafts where member_id=auth.uid() and key<>p_key)>=60 then delete from public.report_drafts d where d.member_id=auth.uid() and d.key=(select x.key from public.report_drafts x where x.member_id=auth.uid() and x.key<>p_key order by x.at limit 1); end if;
  insert into public.report_drafts(member_id,key,body,at) values(auth.uid(),p_key,p_body,least(p_at,now())) on conflict(member_id,key) do update set body=excluded.body,at=excluded.at where public.report_drafts.at<=excluded.at;
end $$;
revoke execute on function public.save_draft from public, anon, authenticated; grant execute on function public.save_draft to authenticated;

-- 내 기기로 시험 알림. 알림을 켠 기기 수를 돌려준다
create function public.ping_me() returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  if not private.on_duty() then raise exception '권한이 없어요' using errcode='42501'; end if;
  select count(*) into n from private.push_subs where member_id=auth.uid();
  perform private.notify(array[auth.uid()],'시험 알림','이 창이 보이면 알림이 잘 켜진 거예요','me'); return n;
end $$;
revoke execute on function public.save_goal, public.ping_me from public, anon, authenticated; grant execute on function public.save_goal, public.ping_me to authenticated;

-- 업무마다 붙이는 사진·파일과 링크. 그 업무를 볼 수 있는 사람까지만 보인다
create table public.task_clips(id bigint generated always as identity primary key, task_id bigint not null references public.tasks on delete cascade,
  path text unique, name text not null default '' check (char_length(name)<=200), img boolean not null default false, url text check (url ~ '^https?://' and char_length(url)<=2000),
  added_by uuid not null default auth.uid() references public.members, created_at timestamptz not null default now(),
  check ((path is null)<>(url is null)), check (path is null or path ~ ('^task/'||task_id||'/'||added_by||'/[^/]+$')), unique(task_id,url));
create index on public.task_clips(added_by);
create function private.clips(p_task bigint) returns boolean language sql stable security definer set search_path='' as
$$ select private.on_duty() and private.sees(p_task) and (private.has('can_create') or exists(select 1 from public.tasks t where t.id=p_task and auth.uid() in (t.assignee,t.created_by))) $$;
create function private.clip_task(p text) returns bigint language sql immutable set search_path='' as $$ select substring(p from '^task/(\d{1,18})/')::bigint $$;
alter table public.task_clips enable row level security;
create policy r on public.task_clips for select to authenticated using (private.sees(task_id));
create policy c on public.task_clips for insert to authenticated with check (added_by=(select auth.uid()) and private.clips(task_id));
create policy d on public.task_clips for delete to authenticated using (private.clips(task_id) and (added_by=(select auth.uid()) or private.judges(task_id)));
revoke all on public.task_clips from anon, authenticated; grant select, delete, insert(task_id,path,name,img,url) on public.task_clips to authenticated;
create function private.clip_changed() returns trigger language plpgsql security definer set search_path='' as $$
declare v bigint := coalesce(new.task_id,old.task_id);
begin
  if tg_op='INSERT' then perform 1 from public.tasks where id=v for update; if (select count(*) from public.task_clips where task_id=v)>30 then raise exception '업무 하나에 30개까지 붙일 수 있어요'; end if; end if;
  -- 보고 있는 다른 화면도 새로 고쳐지게 한다
  perform set_config('app.order','1',true); update public.tasks set updated_at=now() where id=v; perform set_config('app.order','',true); return null;
end $$;
create trigger changed after insert or delete on public.task_clips for each row execute function private.clip_changed();
create function public.task_clip_counts() returns table(task_id bigint,pics int,links int) language sql stable set search_path='' as
$$ select c.task_id,count(c.path)::int,count(c.url)::int from public.task_clips c where exists(select 1 from public.tasks t where t.id=c.task_id and (t.status<3 or t.done_at>now()-interval '60 days')) group by c.task_id order by c.task_id desc $$;
create policy clips_r on storage.objects for select to authenticated using (bucket_id='files' and private.sees(private.clip_task(name)));
create policy clips_c on storage.objects for insert to authenticated with check (bucket_id='files' and name ~ ('^task/\d{1,18}/'||(select auth.uid())||'/[^/]+$') and private.clips(private.clip_task(name)));
create policy clips_d on storage.objects for delete to authenticated using (bucket_id='files' and private.judges(private.clip_task(name)));
revoke execute on function private.clips, private.clip_task, private.clip_changed, public.task_clip_counts from public, anon, authenticated;
grant execute on function private.clips, private.clip_task, public.task_clip_counts to authenticated;
-- 할 일 줄마다 붙인 사진은 그날 보고의 파일로 담긴다. 줄이 여러 개라 30개까지
do $do$ declare n text; begin
  select conname into strict n from pg_constraint where conrelid='public.reports'::regclass and contype='c' and pg_get_constraintdef(oid) like '%jsonb_array_length(files)%';
  execute format('alter table public.reports drop constraint %I, add constraint reports_files_check check (jsonb_typeof(files)=''array'' and jsonb_array_length(files)<=30)',n);
end $do$;

-- 여러 회사를 맡은 사람은 하루에 회사마다 보고 하나. 어느 회사 보고인지는 detail.co에 있다
drop index public.reports_author_day_idx;
create unique index reports_author_day_co on public.reports(author,day,coalesce(detail->>'co','')) where part='work';
alter table public.reports add constraint reports_co_check check (not detail ? 'co' or (part='work' and detail->>'co' ~ '^[a-z]{1,20}$'));
