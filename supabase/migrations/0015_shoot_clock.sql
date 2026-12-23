-- 디자이너에게 촬영 요청(날짜 맞추기, 알림), 출퇴근과 쉬는 시간 기록

-- ── 촬영 요청: 디자인 업무(form.type='shoot')에 날짜를 맞추는 줄을 하나 둔다 ─────
-- ask 요청한 쪽이 날짜를 냄, offer 찍는 쪽이 다른 날짜를 냄, set 정해짐, shot 촬영 끝
create table public.shoot_plans(task_id bigint primary key references public.tasks on delete cascade, at timestamptz not null, state text not null default 'ask' check (state in ('ask','offer','set','shot')),
  by_member uuid not null references public.members, note text not null default '' check (char_length(note)<=500), updated_at timestamptz not null default now());
alter table public.shoot_plans enable row level security; revoke all on public.shoot_plans from anon, authenticated; grant select on public.shoot_plans to authenticated;
create policy r on public.shoot_plans for select to authenticated using (private.sees(task_id));

-- 찍는 쪽: 담당자. 담당이 없으면 그 회사를 맡은 디자이너
create function private.shoots_it(p bigint) returns boolean language sql stable security definer set search_path='' as $$
select private.on_duty() and exists(select 1 from public.tasks t where t.id=p and t.status<3 and (t.assignee=auth.uid() or (t.assignee is null and private.covers(auth.uid(),t.company_id,true)))) $$;
-- 요청한 쪽: 쓴 사람, 그 회사 마케터와 대표·팀장, 그 매장의 점주·점장·매니저·캡틴
create function private.asks_it(p bigint) returns boolean language sql stable security definer set search_path='' as $$
select private.writes_brief(p) or (private.sees(p) and exists(select 1 from private.me() m where (m.r).side='store' and (m.r).can_art)) $$;
create function private.shoot_people(p bigint,p_asker boolean,p_shooter boolean) returns uuid[] language sql stable security definer set search_path='' as $$
select coalesce(array_agg(m.id),'{}') from public.tasks t, public.members m join public.roles r on r.id=m.role_id where t.id=p and m.active and m.id is distinct from auth.uid() and (
  (p_shooter and (m.id=t.assignee or (t.assignee is null and private.covers(m.id,t.company_id,true))))
  or (p_asker and (m.id=t.created_by or (r.side='store' and r.can_art and exists(select 1 from public.member_stores s where s.member_id=m.id and s.store_id=t.store_id))))) $$;
create function private.shoot_time(p timestamptz) returns text language sql immutable set search_path='' as $$ select to_char(p at time zone 'Asia/Seoul','FMMM/FMDD HH24:MI') $$;

-- 처음 보내거나 날짜를 다시 낸다. 정해진 날짜를 바꾸면 다시 답을 기다린다
create function public.ask_shoot(p_task bigint,p_at timestamptz,p_note text default '') returns void language plpgsql security definer set search_path='' as $$
declare t public.tasks; me uuid := auth.uid(); v_ask boolean := private.asks_it(p_task); v_shoot boolean := private.shoots_it(p_task); s public.shoot_plans;
begin
  select * into t from public.tasks where id=p_task for update;
  if t.id is null or t.kind<>'design' or t.status=3 or not (v_ask or v_shoot) then raise exception '촬영 날짜를 정할 권한이 없어요' using errcode='42501'; end if;
  if p_at is null or p_at<now()-interval '1 hour' or p_at>now()+interval '1 year' then raise exception '촬영 날짜를 확인해 주세요'; end if;
  select * into s from public.shoot_plans where task_id=p_task;
  if s.state='shot' then raise exception '이미 촬영을 마친 요청이에요'; end if;
  if s.task_id is null and not v_ask then raise exception '촬영 요청이 아니에요'; end if;
  -- 찍는 사람이 직접 낸 날짜는 요청한 쪽이 답한다. 두 쪽 다 맡은 사람이면 자기 업무이므로 바로 정한다
  insert into public.shoot_plans(task_id,at,state,by_member,note) values(p_task,p_at,case when v_ask and v_shoot and t.assignee=me then 'set' when v_shoot and s.task_id is not null then 'offer' else 'ask' end,me,trim(coalesce(p_note,'')))
    on conflict(task_id) do update set at=excluded.at,state=excluded.state,by_member=excluded.by_member,note=excluded.note,updated_at=now() returning * into s;
  perform set_config('app.order','1',true);
  update public.tasks set visit_at=case when s.state='set' then s.at end,assignee=case when s.state='offer' then coalesce(assignee,me) else assignee end where id=p_task;
  perform set_config('app.order','',true);
  if s.state='offer' then perform private.notify(private.shoot_people(p_task,true,false),'다른 촬영 날짜를 제안했어요',left(t.title,50)||E'\n'||private.shoot_time(s.at)||case when s.note<>'' then ' · '||s.note else '' end,'task/'||p_task);
  elsif s.state='ask' and t.created_at<now()-interval '1 minute' then perform private.notify(private.shoot_people(p_task,false,true),'촬영 날짜 확인이 필요해요',left(t.title,50)||E'\n'||private.shoot_time(s.at)||case when s.note<>'' then ' · '||s.note else '' end,'task/'||p_task); end if;
end $$;
-- 상대가 낸 날짜로 정한다. p_at은 화면에서 본 날짜라, 그사이 바뀌었으면 다시 보게 한다
create function public.take_shoot(p_task bigint,p_at timestamptz) returns void language plpgsql security definer set search_path='' as $$
declare t public.tasks; s public.shoot_plans;
begin
  select * into t from public.tasks where id=p_task for update; select * into s from public.shoot_plans where task_id=p_task;
  if s.task_id is null or not ((s.state='ask' and private.shoots_it(p_task)) or (s.state='offer' and private.asks_it(p_task))) then raise exception '이 날짜로 정할 권한이 없어요' using errcode='42501'; end if;
  if s.at<>p_at then raise exception '그사이 날짜가 바뀌었어요. 다시 확인해 주세요'; end if;
  update public.shoot_plans set state='set',updated_at=now() where task_id=p_task;
  perform set_config('app.order','1',true);
  update public.tasks set visit_at=s.at,status=greatest(status,1),assignee=coalesce(assignee,case when s.state='ask' then auth.uid() else s.by_member end) where id=p_task;
  perform set_config('app.order','',true);
  perform private.notify(private.shoot_people(p_task,true,true),'촬영 날짜가 정해졌어요',left(t.title,50)||E'\n'||private.shoot_time(s.at),'task/'||p_task);
end $$;
-- 촬영을 마친다. p_design이면 같은 요청에서 디자인 작업을 이어 하고, 아니면 여기서 끝낸다
create function public.end_shoot(p_task bigint,p_design boolean) returns void language plpgsql security definer set search_path='' as $$
declare t public.tasks;
begin
  select * into t from public.tasks where id=p_task for update;
  if t.id is null or not (private.shoots_it(p_task) or private.judges(p_task)) then raise exception '촬영을 마칠 권한이 없어요' using errcode='42501'; end if;
  update public.shoot_plans set state='shot',updated_at=now() where task_id=p_task and state='set';
  if not found then raise exception '촬영 날짜가 정해진 요청만 마칠 수 있어요'; end if;
  if not exists(select 1 from public.design_photos where task_id=p_task and slot='food') then raise exception '찍은 사진을 먼저 올려주세요'; end if;
  if p_design then update public.design_briefs set form=form||jsonb_build_object('type','design','tell',concat_ws(E'\n','촬영한 것: '||nullif(form->>'what',''),nullif(form->>'tell',''))) where task_id=p_task; end if;
  perform set_config('app.order','1',true); update public.tasks set status=case when p_design then 1 else 3 end where id=p_task; perform set_config('app.order','',true);
  perform private.notify(private.shoot_people(p_task,true,false),'촬영을 마쳤어요',left(t.title,50)||E'\n'||case when p_design then '찍은 사진으로 디자인을 시작해요.' else '찍은 사진을 확인해 주세요.' end,'task/'||p_task);
end $$;
-- 전날과 당일 알림에 촬영을 더한다
create or replace function private.remind_events(p_day date,p_word text) returns void language plpgsql security definer set search_path='' as $$
declare e public.events; k record;
begin
  for e in select * from public.events x where private.event_on(x,p_day) and (x.to_day is null or x.day=p_day) loop perform private.notify(private.event_people(e),p_word||' 일정: '||e.title,private.event_line(e,p_day),'calendar/'||p_day); end loop;
  for k in select t.id,t.title,s.at,b.name from public.shoot_plans s join public.tasks t on t.id=s.task_id left join public.stores b on b.id=t.store_id where s.state='set' and t.status<3 and (s.at at time zone 'Asia/Seoul')::date=p_day loop
    perform private.notify(private.shoot_people(k.id,true,true),p_word||' 촬영: '||k.title,concat_ws(' · ',private.shoot_time(k.at),k.name),'task/'||k.id); end loop;
end $$;

-- ── 출퇴근: 시각은 모두 서버 시각. day는 출근한 날이라 밤 12시를 넘겨도 한 줄이다 ─────
create table private.shifts(id bigint generated always as identity primary key, member_id uuid not null references public.members on delete cascade, store_id uuid references public.stores, day date not null, in_at timestamptz not null, out_at timestamptz,
  rests jsonb not null default '[]',   -- [{"f":시작,"t":끝}] 쉬는 중이면 마지막 t가 비어 있다
  lost boolean not null default false,   -- 퇴근을 안 누른 채 하루가 지난 것
  proof jsonb,   -- 매장 안에서 눌렀는지 확인하는 값 (QR이나 위치). 지금은 쓰지 않는다
  edited_by uuid references public.members, edited_at timestamptz, check (out_at>in_at));
create index on private.shifts(member_id,day); create unique index on private.shifts(member_id) where out_at is null and not lost;
create table private.shift_fixes(id bigint generated always as identity primary key, shift_id bigint references private.shifts on delete set null, member_id uuid not null references public.members on delete cascade, store_id uuid references public.stores, day date not null,
  old_in timestamptz, old_out timestamptz, old_rests jsonb, new_in timestamptz, new_out timestamptz, new_rests jsonb not null default '[]', reason text not null check (char_length(reason) between 1 and 500 and private.no_rrn(reason)),
  status smallint not null default 0 check (status in (0,1,2)), asked_by uuid not null references public.members, created_at timestamptz not null default now(), decided_by uuid references public.members, decided_at timestamptz, answer text not null default '' check (char_length(answer)<=500));
create index on private.shift_fixes(member_id,day);
alter table private.shifts enable row level security; alter table private.shift_fixes enable row level security;
-- 본인, 자기 매장 점장, 담당 경리, 대표·팀장
create function private.sees_shift(p uuid) returns boolean language sql stable security definer set search_path='' as $$ select private.on_duty() and (p=auth.uid() or private.sees_sick(p)) $$;
create function private.shift_min(p_in timestamptz,p_out timestamptz,p_rests jsonb) returns int language sql stable set search_path='' as $$
select greatest(0,floor((extract(epoch from p_out-p_in)-coalesce((select sum(extract(epoch from coalesce((x->>'t')::timestamptz,p_out)-(x->>'f')::timestamptz)) from jsonb_array_elements(p_rests) x),0))/60))::int $$;

create function public.punch(p_act text,p_store uuid default null,p_proof jsonb default null) returns void language plpgsql security definer set search_path='' as $$
declare s private.shifts; me uuid := auth.uid(); n int; v_store uuid := p_store; resting boolean;
begin
  if not private.on_duty() then raise exception '로그인이 필요해요' using errcode='42501'; end if;
  perform 1 from public.members where id=me for update;
  update private.shifts set lost=true where member_id=me and out_at is null and not lost and in_at<now()-interval '20 hours';
  select * into s from private.shifts where member_id=me and out_at is null and not lost; resting := s.id is not null and jsonb_array_length(s.rests)>0 and s.rests->-1->>'t' is null;
  if p_act='in' then
    if s.id is not null then raise exception '이미 출근했어요'; end if;
    select count(*),coalesce(p_store,(array_agg(store_id))[1]) into n,v_store from public.member_stores where member_id=me;
    if n>1 and p_store is null then raise exception '어느 매장인지 골라주세요'; end if;
    if v_store is not null and not exists(select 1 from public.member_stores where member_id=me and store_id=v_store) then raise exception '내 매장이 아니에요' using errcode='42501'; end if;
    if exists(select 1 from private.shifts where member_id=me and out_at>now()) then raise exception '이미 적힌 근무 시간이에요'; end if;
    insert into private.shifts(member_id,store_id,day,in_at,proof) values(me,v_store,(now() at time zone 'Asia/Seoul')::date,now(),p_proof); return;
  end if;
  if s.id is null then raise exception '먼저 출근을 눌러주세요'; end if;
  if p_act='rest' then if resting then raise exception '이미 쉬는 중이에요'; end if; update private.shifts set rests=rests||jsonb_build_object('f',now(),'t',null) where id=s.id;
  elsif p_act='back' then if not resting then raise exception '쉬는 중이 아니에요'; end if; update private.shifts set rests=jsonb_set(rests,'{-1,t}',to_jsonb(now())) where id=s.id;
  elsif p_act='out' then update private.shifts set out_at=now(),rests=case when resting then jsonb_set(rests,'{-1,t}',to_jsonb(now())) else rests end where id=s.id;
  else raise exception '알 수 없는 단추예요'; end if;
end $$;
create function public.shift_list(p_from date,p_to date,p_member uuid default null) returns table(id bigint,member_id uuid,store_id uuid,day date,in_at timestamptz,out_at timestamptz,rests jsonb,lost boolean,minutes int,edited_by uuid,edited_at timestamptz,waiting boolean,may_write boolean) language sql stable security definer set search_path='' as $$
select s.id,s.member_id,s.store_id,s.day,s.in_at,s.out_at,s.rests,s.lost or (s.out_at is null and s.in_at<now()-interval '20 hours'),case when s.out_at is null and (s.lost or s.in_at<now()-interval '20 hours') then null else private.shift_min(s.in_at,coalesce(s.out_at,now()),s.rests) end,s.edited_by,s.edited_at,
  exists(select 1 from private.shift_fixes f where f.shift_id=s.id and f.status=0),s.member_id<>auth.uid() and private.hr_write(s.member_id)
from private.shifts s where s.day between p_from and p_to and (p_member is null or s.member_id=p_member) and private.sees_shift(s.member_id) order by s.in_at desc $$;
create function public.shift_fixes(p_from date,p_to date) returns table(id bigint,shift_id bigint,member_id uuid,store_id uuid,day date,old_in timestamptz,old_out timestamptz,old_rests jsonb,new_in timestamptz,new_out timestamptz,new_rests jsonb,reason text,status smallint,asked_by uuid,created_at timestamptz,decided_by uuid,decided_at timestamptz,answer text,may_decide boolean) language sql stable security definer set search_path='' as $$
select f.id,f.shift_id,f.member_id,f.store_id,f.day,f.old_in,f.old_out,f.old_rests,f.new_in,f.new_out,f.new_rests,f.reason,f.status,f.asked_by,f.created_at,f.decided_by,f.decided_at,f.answer,f.status=0 and auth.uid()=any(private.leave_bosses(f.member_id))
from private.shift_fixes f where (f.day between p_from and p_to or f.status=0) and private.sees_shift(f.member_id) order by f.id desc $$;

create function private.apply_fix(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
declare f private.shift_fixes; s private.shifts; me uuid := auth.uid();
begin
  select * into f from private.shift_fixes where id=p_id; select * into s from private.shifts where id=f.shift_id for update;
  if f.old_in is not null and s.id is null then raise exception '이미 지운 기록이에요'; end if;
  if (s.in_at,s.out_at,s.rests) is distinct from (f.old_in,f.old_out,case when s.id is not null then f.old_rests end) then raise exception '그사이 기록이 바뀌었어요. 다시 신청해 주세요'; end if;
  if exists(select 1 from private.shifts x where x.member_id=f.member_id and x.id is distinct from s.id and not x.lost and tstzrange(x.in_at,coalesce(x.out_at,now()+interval '1 second'))&&tstzrange(f.new_in,coalesce(f.new_out,now()+interval '1 second'))) then raise exception '다른 근무 기록과 시간이 겹쳐요'; end if;
  if s.id is not null then update private.shifts set in_at=f.new_in,out_at=f.new_out,rests=f.new_rests,day=f.day,lost=false,edited_by=me,edited_at=now() where id=s.id;
  else insert into private.shifts(member_id,store_id,day,in_at,out_at,rests,edited_by,edited_at) values(f.member_id,f.store_id,f.day,f.new_in,f.new_out,f.new_rests,me,now()) returning * into s; update private.shift_fixes set shift_id=s.id where id=p_id; end if;
end $$;
-- 본인이 쓰면 신청, 점장·경리·대표·팀장이 맡은 사람 것을 쓰면 바로 고친다. 고치기 전 시각은 늘 남는다
create function public.save_fix(p_shift bigint,p_member uuid,p_store uuid,p_in timestamptz,p_out timestamptz,p_rests jsonb,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare s private.shifts; me uuid := auth.uid(); v_member uuid := p_member; v_store uuid := p_store; v bigint; bosses uuid[]; r jsonb; at timestamptz := p_in; v_rests jsonb := '[]'; direct boolean; n int;
begin
  if p_shift is not null then select * into s from private.shifts where id=p_shift for update; if s.id is null then raise exception '기록을 찾을 수 없어요'; end if; v_member := s.member_id; v_store := s.store_id; end if;
  if not private.on_duty() or (v_member<>me and not private.hr_write(v_member)) then raise exception '이 기록을 고칠 권한이 없어요' using errcode='42501'; end if;
  if p_shift is null then select count(*),coalesce(p_store,(array_agg(store_id))[1]) into n,v_store from public.member_stores where member_id=v_member;
    if (n>1 and p_store is null) or (v_store is not null and not exists(select 1 from public.member_stores where member_id=v_member and store_id=v_store)) then raise exception '매장을 확인해 주세요'; end if; end if;
  if p_in is null or p_in>now() or p_out>now() or p_out<=p_in or p_out>p_in+interval '24 hours' or p_in<now()-interval '400 days' then raise exception '출근과 퇴근 시각을 확인해 주세요'; end if;
  if p_out is null and (s.id is null or s.out_at is not null or s.lost or p_in<now()-interval '20 hours') then raise exception '퇴근 시각을 적어주세요'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_rests,'[]')) loop
    if (r->>'f')::timestamptz<at or coalesce((r->>'t')::timestamptz,'infinity')<=(r->>'f')::timestamptz or coalesce((r->>'t')::timestamptz,now())>coalesce(p_out,now()) or (r->>'t' is null and p_out is not null) then raise exception '쉬는 시간이 근무 시간 안에 차례대로 있어야 해요'; end if;
    at := coalesce((r->>'t')::timestamptz,'infinity'); v_rests := v_rests||jsonb_build_object('f',(r->>'f')::timestamptz,'t',(r->>'t')::timestamptz); end loop;
  if exists(select 1 from private.shift_fixes f where f.member_id=v_member and f.status=0 and (f.shift_id=p_shift or (p_shift is null and f.shift_id is null and f.day=(p_in at time zone 'Asia/Seoul')::date))) then raise exception '이미 답을 기다리는 수정 요청이 있어요'; end if;
  bosses := private.leave_bosses(v_member); direct := v_member<>me or cardinality(bosses)=0;
  insert into private.shift_fixes(shift_id,member_id,store_id,day,old_in,old_out,old_rests,new_in,new_out,new_rests,reason,status,asked_by,decided_by,decided_at)
    values(p_shift,v_member,v_store,(p_in at time zone 'Asia/Seoul')::date,s.in_at,s.out_at,s.rests,p_in,p_out,v_rests,trim(p_reason),case when direct then 1 else 0 end,me,case when direct then me end,case when direct then now() end) returning id into v;
  if direct then perform private.apply_fix(v); if v_member<>me then perform private.notify(array[v_member],'출퇴근 기록이 고쳐졌어요',private.shoot_time(p_in)||' 출근 · '||trim(p_reason),'leave/clock'); end if;
  else perform private.notify(bosses,'출퇴근 수정 요청: '||private.who(v_member,v_store),private.shoot_time(p_in)||' 출근 · '||trim(p_reason),'leave/clock'); end if;
end $$;
create function public.decide_fix(p_id bigint,p_ok boolean,p_answer text default '') returns void language plpgsql security definer set search_path='' as $$
declare f private.shift_fixes;
begin
  select * into f from private.shift_fixes where id=p_id for update;
  if f.id is null or not private.on_duty() or not auth.uid()=any(private.leave_bosses(f.member_id)) then raise exception '이 요청에 답할 권한이 없어요' using errcode='42501'; end if;
  if f.status<>0 then raise exception '이미 답한 요청이에요'; end if;
  if not p_ok and trim(coalesce(p_answer,''))='' then raise exception '반려하는 이유를 적어주세요'; end if;
  if p_ok then perform private.apply_fix(p_id); end if;
  update private.shift_fixes set status=case when p_ok then 1 else 2 end,answer=trim(coalesce(p_answer,'')),decided_by=auth.uid(),decided_at=now() where id=p_id;
  perform private.notify(array[f.member_id],case when p_ok then '출퇴근 수정이 승인됐어요' else '출퇴근 수정이 반려됐어요' end,private.shoot_time(f.new_in)||' 출근'||case when trim(coalesce(p_answer,''))<>'' then E'\n'||trim(p_answer) else '' end,'leave/clock');
end $$;

do $do$ declare x text; begin
  foreach x in array array['shoots_it','asks_it','shoot_people','shoot_time','sees_shift','shift_min','apply_fix','remind_events'] loop execute format('revoke execute on function private.%I from public, anon, authenticated',x); end loop;
  foreach x in array array['ask_shoot','take_shoot','end_shoot','punch','shift_list','shift_fixes','save_fix','decide_fix'] loop execute format('revoke execute on function public.%I from public, anon',x); execute format('grant execute on function public.%I to authenticated',x); end loop;
end $do$;
alter publication supabase_realtime add table public.shoot_plans;

-- ── 매출 시트: 전 지점 일매출 표를 매출추이로 가져온다. 매장 보고가 있으면 화면은 보고를 먼저 쓰고, 사람이 적은 숫자는 덮지 않는다 ──
drop function public.trial_setup(text,text,text);
create function public.trial_setup(p_master text default null,p_bot text default null,p_muk text default null,p_sales text default null,p_dazong text default null,p_pay text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare k text; e record;
begin
  if not private.is_admin() then raise exception '관리자만 연결할 수 있어요' using errcode='42501'; end if;
  for e in select * from (values('trial_master',p_master),('trial_bot',p_bot),('trial_muk',p_muk),('sales_sheet',p_sales),('dazong_sheet',p_dazong),('pay_sheet',p_pay)) x(key,v) where coalesce(v,'')<>'' loop
    insert into private.settings values(e.key,e.v) on conflict(key) do update set value=excluded.value;
  end loop;
  if (select count(*) from private.settings where key in ('trial_master','trial_bot'))<2 then return jsonb_build_object('need',true); end if;
  k := private.new_code()||private.new_code();
  insert into private.settings values('trial_key',private.hash(k)),('trial_owner',auth.uid()::text) on conflict(key) do update set value=excluded.value;
  return (select jsonb_build_object('key',k,'master',coalesce(max(value) filter (where key='trial_master'),''),'bot',coalesce(max(value) filter (where key='trial_bot'),''),'muk',coalesce(max(value) filter (where key='trial_muk'),''),'sales',coalesce(max(value) filter (where key='sales_sheet'),''),'dazong',coalesce(max(value) filter (where key='dazong_sheet'),''),'pay',coalesce(max(value) filter (where key='pay_sheet'),'')) from private.settings);
end $$;
-- 한 건 = {store, day, sales}. 바뀐 것만 고친다. 빈칸과 휴점은 보내지 않는다
create function public.push_sales(p_key text,p_items jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid; v_today date := (now() at time zone 'Asia/Seoul')::date; n int; bad text[];
begin
  if private.hash(coalesce(p_key,'')) is distinct from (select value from private.settings where key='trial_key') then raise exception '연결 열쇠가 맞지 않아요' using errcode='42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 8000 then raise exception '내용이 비었거나 너무 커요'; end if;
  select value::uuid into v_owner from private.settings where key='trial_owner';
  create temp table if not exists sold(store_id uuid,name text,day date,sales bigint) on commit drop; truncate pg_temp.sold;
  -- 시트의 "샤브 합정"과 어플의 "샤브인서울 합정"을 같은 매장으로 본다
  insert into pg_temp.sold select distinct on (x.store,x.day) s.id,x.store,x.day,x.sales from jsonb_to_recordset(p_items) x(store text,day date,sales bigint)
    left join public.stores s on replace(replace(s.name,' ',''),'인서울','')=replace(replace(x.store,' ',''),'인서울','') order by x.store,x.day;
  select coalesce(array_agg(distinct name) filter (where store_id is null),'{}') into bad from pg_temp.sold;
  insert into public.boards as b(store_id,day,kind,data,updated_by) select store_id,day,'sales',jsonb_build_object('sales',sales,'auto',true),v_owner from pg_temp.sold
    where store_id is not null and sales between 0 and 1000000000 and day between v_today-800 and v_today
    on conflict(store_id,day,kind) do update set data=excluded.data,updated_by=excluded.updated_by,updated_at=now() where (b.data ? 'auto' or not b.data ? 'sales') and b.data->'sales' is distinct from excluded.data->'sales';
  get diagnostics n = row_count;
  insert into private.settings values('sales_at',now()::text) on conflict(key) do update set value=excluded.value;
  return jsonb_build_object('saved',n,'bad',to_jsonb(bad));
end $$;
-- 따종 입점 기간(dazong)과 대행사 입금현황(pay)은 표째로 회사마다 한 줄. 입금은 대표·팀장·담당 경리·관리자만, 따종은 담당 마케터도
create table public.sheet_lists(kind text not null check (kind in ('dazong','pay')), company_id text not null references public.companies, rows jsonb not null check (jsonb_typeof(rows)='array'), synced_at timestamptz not null default now(), primary key(kind,company_id));
alter table public.sheet_lists enable row level security;
revoke all on public.sheet_lists from anon, authenticated; grant select on public.sheet_lists to authenticated;
create policy r on public.sheet_lists for select to authenticated using ((select private.is_admin()) or exists(select 1 from private.me() m where (m.r).see_all
  or (((m.r).see_paid or (kind='dazong' and (m.r).see_company)) and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=sheet_lists.company_id))));
-- 줄마다 매장 이름(store)으로 회사를 찾고, 없는 이름이면 보낸 쪽이 적은 회사(co), 그것도 없으면 위펀
create function public.push_tables(p_key text,p_kind text,p_rows jsonb) returns int language plpgsql security definer set search_path='' as $$
declare n int; v_today date := (now() at time zone 'Asia/Seoul')::date; e record;
begin
  if private.hash(coalesce(p_key,'')) is distinct from (select value from private.settings where key='trial_key') then raise exception '연결 열쇠가 맞지 않아요' using errcode='42501'; end if;
  if p_kind not in ('dazong','pay') or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 5000 or pg_column_size(p_rows)>3000000 then raise exception '내용이 비었거나 너무 커요'; end if;
  create temp table if not exists tab(co text,x jsonb,i bigint) on commit drop; truncate pg_temp.tab;
  insert into pg_temp.tab select coalesce((select s.company_id from public.stores s where starts_with(replace(t.x->>'store',' ',''),replace(s.name,' ','')) order by char_length(s.name) desc limit 1),(select id from public.companies where id=t.x->>'co'),'wefun'),t.x-'co',t.i from jsonb_array_elements(p_rows) with ordinality t(x,i);
  insert into public.sheet_lists as l select p_kind,co,jsonb_agg(x order by i),now() from pg_temp.tab group by co on conflict(kind,company_id) do update set rows=excluded.rows,synced_at=now();
  delete from public.sheet_lists where kind=p_kind and company_id not in (select co from pg_temp.tab);
  select count(*) into n from pg_temp.tab;
  -- 따종 입점이 30일, 7일 남으면 한 번씩 알린다
  if p_kind='dazong' and extract(hour from now() at time zone 'Asia/Seoul')>=9 and coalesce((select value from private.settings where key='dazong_day'),'')<>v_today::text then
    insert into private.settings values('dazong_day',v_today::text) on conflict(key) do update set value=excluded.value;
    for e in select co,x->>'store' name,x->>'to' til,(x->>'to')::date-v_today d from pg_temp.tab where x->>'to' ~ '^\d{4}-\d{2}-\d{2}$' and (x->>'to')::date-v_today in (30,7) loop
      perform private.notify((select coalesce(array_agg(m.id),'{}') from public.members m join public.roles r on r.id=m.role_id where m.active and (r.see_all or (r.see_company and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=e.co)))),
        e.name||' 따종 입점 '||e.d||'일 남음',e.til||'에 끝나요. 이어갈지 정해 주세요','calendar/trials');
    end loop;
  end if;
  return n;
end $$;
create or replace function public.sheet_status() returns jsonb language sql stable security definer set search_path='' as $$
select case when private.is_admin() then jsonb_build_object('key',exists(select 1 from private.settings where key='trial_key'),'ready',(select count(*) from private.settings where key in ('trial_master','trial_bot'))=2,
  'trials',(select max(synced_at) from public.trial_lists),'lists',(select count(*) from public.trial_lists where active),'collect',exists(select 1 from private.settings where key='collect_key'),'boards',(select value from private.settings where key='collect_at'),
  'sheets',(select coalesce(jsonb_agg(split_part(key,'_',1)),'[]') from private.settings where key in ('sales_sheet','dazong_sheet','pay_sheet')),'tables',(select max(synced_at) from public.sheet_lists),'sales',(select value from private.settings where key='sales_at')) end $$;
revoke execute on function public.trial_setup, public.push_sales, public.push_tables from public, anon, authenticated; grant execute on function public.trial_setup to authenticated; grant execute on function public.push_sales, public.push_tables to anon;
