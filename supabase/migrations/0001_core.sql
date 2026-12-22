-- 정호커 업무 어플: 회사·매장·직원·업무와 역할별 권한.
-- 권한은 roles 표의 칸으로 정하고, 모든 표의 RLS가 private 함수로 같은 규칙을 쓴다.
create schema if not exists private;
grant usage on schema private to authenticated;

create table public.companies(id text primary key, name text not null, sort int not null default 0);
create table public.stores(
  id uuid primary key default gen_random_uuid(),
  company_id text not null references public.companies, name text not null, sort int not null default 0,
  active boolean not null default true, unique(company_id, name));

create table public.roles(
  id text primary key, name text not null, side text not null check (side in ('hq','store')),
  rank int not null,                        -- 매장 안에서 위아래. 작을수록 위
  see_all boolean not null default false,       -- 전체 업무, 비용 승인
  see_company boolean not null default false,   -- 담당 회사 업무
  see_design boolean not null default false,    -- 모든 디자인 요청
  see_paid boolean not null default false,      -- 비용이 있는 업무
  visits_only boolean not null default false,   -- 매장 업무 중 방문 일정만
  can_memo boolean not null default false, can_art boolean not null default false,
  can_cost boolean not null default false, can_pay boolean not null default false,
  can_draw boolean not null default false, can_create boolean not null default false,
  chat_in boolean not null default false, chat_st boolean not null default false, chat_pay boolean not null default false,
  can_invite_store boolean not null default false);

create table public.members(
  id uuid primary key references auth.users on delete restrict,
  name text not null check (char_length(name) between 1 and 30),
  role_id text not null references public.roles, is_admin boolean not null default false,
  active boolean not null default true, created_at timestamptz not null default now());
create table public.member_companies(member_id uuid references public.members on delete cascade, company_id text references public.companies, primary key(member_id, company_id));
create table public.member_stores(member_id uuid references public.members on delete cascade, store_id uuid references public.stores, primary key(member_id, store_id));
create index on public.member_stores(store_id);

create table private.invites(
  id uuid primary key default gen_random_uuid(), code_hash text not null unique,
  member_id uuid references public.members on delete cascade,   -- 있으면 비밀번호 재설정
  name text, role_id text references public.roles, is_admin boolean not null default false,
  company_ids text[] not null default '{}', store_ids uuid[] not null default '{}',
  created_by uuid references public.members, created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days', used_at timestamptz);
alter table private.invites enable row level security;

create table public.tasks(
  id bigint generated always as identity primary key,
  company_id text not null references public.companies, store_id uuid references public.stores,   -- 매장 없이 회사 업무만 할 수도 있다(위펀)
  client text not null default '' check (char_length(client) <= 60),   -- 위펀 거래처 이름
  kind text not null check (kind in ('influencer','trial','ad','content','design','sales','settle','etc')),
  title text not null check (char_length(title) between 1 and 80),
  status smallint not null default 0 check (status between 0 and 3),   -- 요청, 진행, 확인 대기, 완료
  priority smallint not null default 0 check (priority between 0 and 2),
  assignee uuid references public.members, created_by uuid not null default auth.uid() references public.members,
  due date, visit_at timestamptz, shared boolean not null default false, has_cost boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), done_at timestamptz);
create index on public.tasks(company_id, status); create index on public.tasks(store_id, status);
create index on public.tasks(assignee); create index on public.tasks(visit_at); create index on public.tasks(due);

create table public.task_notes(task_id bigint primary key references public.tasks on delete cascade, memo text not null default '' check (char_length(memo) <= 5000));
create table public.task_costs(
  task_id bigint primary key references public.tasks on delete cascade,
  amount bigint not null check (amount > 0), payee text not null default '' check (char_length(payee) <= 80),
  status smallint not null default 0 check (status between 0 and 2),   -- 승인 대기, 지급 대기, 지급 완료
  approved_by uuid references public.members, approved_at timestamptz, paid_by uuid references public.members, paid_at timestamptz);
create table public.design_briefs(
  task_id bigint primary key references public.tasks on delete cascade,
  used_for text not null default '' check (char_length(used_for) <= 200), size text not null default '' check (char_length(size) <= 200), copy text not null default '' check (char_length(copy) <= 3000));
create table public.design_versions(
  id bigint generated always as identity primary key, task_id bigint not null references public.tasks on delete cascade,
  no int not null default 0, path text not null unique, uploaded_by uuid not null default auth.uid() references public.members,
  created_at timestamptz not null default now(), unique(task_id, no));
create table public.messages(
  id bigint generated always as identity primary key, task_id bigint not null references public.tasks on delete cascade,
  channel text not null check (channel in ('in','st','pay')), author uuid not null default auth.uid() references public.members,
  body text not null check (char_length(body) between 1 and 4000), created_at timestamptz not null default now());
create index on public.messages(task_id, created_at);
create table public.message_reads(member_id uuid not null default auth.uid() references public.members on delete cascade, task_id bigint not null references public.tasks on delete cascade, read_at timestamptz not null default now(), primary key(member_id, task_id));

-- ── 권한 함수 ───────────────────────────────────────────────
create type private.me_t as (id uuid, is_admin boolean, r public.roles);
create function private.me() returns setof private.me_t language sql stable security definer set search_path='' as
$$ select m.id, m.is_admin, r from public.members m join public.roles r on r.id=m.role_id where m.id=auth.uid() and m.active $$;

create function private.is_admin() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from private.me() m where m.is_admin) $$;

create function private.can_see(p_company text,p_store uuid,p_kind text,p_shared boolean,p_by uuid,p_who uuid,p_cost boolean,p_visit timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m where
  (m.r).see_all
  or ((m.r).side='hq' and (p_by=m.id or p_who=m.id))
  or ((m.r).see_company and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=p_company))
  or ((m.r).see_design and p_kind='design')
  or ((m.r).see_paid and p_cost)
  or ((m.r).side='store' and (p_shared or p_by=m.id) and (not (m.r).visits_only or p_visit is not null)
      and exists(select 1 from public.member_stores s where s.member_id=m.id and s.store_id=p_store))) $$;

create function private.sees(p_task bigint) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.tasks t where t.id=p_task and private.can_see(t.company_id,t.store_id,t.kind,t.shared,t.created_by,t.assignee,t.has_cost,t.visit_at)) $$;

-- 업무를 관리하는 사람: 대표·팀장, 담당 회사 마케터
create function private.judges(p_task bigint) returns boolean language sql stable security definer set search_path='' as
$$ select private.sees(p_task) and exists(select 1 from private.me() m where (m.r).see_all or (m.r).see_company) $$;

create function private.has(p_cap text) returns boolean language sql stable security definer set search_path='' as
$$ select coalesce((select (to_jsonb(m.r)->>p_cap)::boolean from private.me() m), false) $$;

create function private.in_channel(p_task bigint,p_ch text) returns boolean language sql stable security definer set search_path='' as $$
select private.sees(p_task) and exists(select 1 from private.me() m, public.tasks t where t.id=p_task and case p_ch
  when 'in' then (m.r).chat_in
  when 'st' then (m.r).chat_st and (t.shared or exists(select 1 from public.members b join public.roles r on r.id=b.role_id where b.id=t.created_by and r.side='store'))
  when 'pay' then (m.r).chat_pay and t.has_cost else false end) $$;

-- ── 규칙 트리거 ─────────────────────────────────────────────
create function private.task_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare m private.me_t; boss boolean;
begin
  select * into m from private.me();
  if tg_op='INSERT' then
    new.created_by := auth.uid(); new.has_cost := false; new.created_at := now();
    if (m.r).side='store' then
      new.shared:=true; new.status:=0; new.priority:=0; new.assignee:=null; new.visit_at:=null;
      if new.store_id is null then raise exception '매장을 골라주세요'; end if;
    end if;
  else
    new.created_by := old.created_by; new.created_at := old.created_at; new.kind := old.kind;
    new.has_cost := exists(select 1 from public.task_costs c where c.task_id=new.id);
    boss := coalesce((m.r).see_all or (m.r).see_company, false);
    -- 디자인 담당은 상태와 담당자(본인)만 바꾸고, 완료는 확정하는 사람이 누른다
    if auth.uid() is not null and not boss and pg_trigger_depth()=1 then
      if (new.company_id,new.title,new.client,new.priority,new.shared) is distinct from (old.company_id,old.title,old.client,old.priority,old.shared)
         or new.store_id is distinct from old.store_id or new.due is distinct from old.due or new.visit_at is distinct from old.visit_at
         or (new.assignee is distinct from old.assignee and new.assignee is distinct from m.id)
         or (new.status is distinct from old.status and 3 in (new.status, old.status)) then
        raise exception '이 내용을 바꿀 권한이 없어요' using errcode='42501';
      end if;
    end if;
  end if;
  if new.store_id is not null then select s.company_id into strict new.company_id from public.stores s where s.id=new.store_id; end if;
  if new.assignee is not null and (tg_op='INSERT' or new.assignee is distinct from old.assignee) and not exists(
     select 1 from public.members x join public.roles r on r.id=x.role_id where x.id=new.assignee and x.active and r.side='hq' and not r.see_paid) then
    raise exception '담당자로 지정할 수 없는 사람이에요'; end if;
  new.updated_at := now();
  new.done_at := case when new.status<3 then null when tg_op='UPDATE' and old.status=3 then old.done_at else now() end;
  return new;
end $$;
create trigger task_guard before insert or update on public.tasks for each row execute function private.task_guard();

create function private.cost_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare m private.me_t;
begin
  if auth.uid() is null then return coalesce(new,old); end if;
  select * into m from private.me();
  if tg_op='DELETE' then
    if old.status=2 and pg_trigger_depth()=1 then raise exception '지급이 끝난 비용은 지울 수 없어요'; end if; return old; end if;
  if tg_op='INSERT' then new.status:=0; new.approved_by:=null; new.approved_at:=null; new.paid_by:=null; new.paid_at:=null; return new; end if;
  new.task_id:=old.task_id; new.approved_by:=old.approved_by; new.approved_at:=old.approved_at; new.paid_by:=old.paid_by; new.paid_at:=old.paid_at;
  if (new.amount,new.payee) is distinct from (old.amount,old.payee) then
    if old.status=2 or not ((m.r).see_all or (m.r).see_company) then raise exception '금액을 바꿀 수 없어요' using errcode='42501'; end if;
    new.status:=0; new.approved_by:=null; new.approved_at:=null;    -- 금액이 바뀌면 다시 승인
  elsif new.status<>old.status then
    if old.status=0 and new.status=1 and (m.r).see_all then new.approved_by:=m.id; new.approved_at:=now();
    elsif old.status=1 and new.status=0 and (m.r).see_all then new.approved_by:=null; new.approved_at:=null;
    elsif old.status=1 and new.status=2 and (m.r).can_pay then new.paid_by:=m.id; new.paid_at:=now();
    elsif old.status=2 and new.status=1 and (m.r).can_pay then new.paid_by:=null; new.paid_at:=null;
    else raise exception '이 처리를 할 권한이 없어요' using errcode='42501'; end if;
  end if;
  return new;
end $$;
create trigger cost_guard before insert or update or delete on public.task_costs for each row execute function private.cost_guard();
create function private.cost_flag() returns trigger language plpgsql security definer set search_path='' as
$$ begin update public.tasks set updated_at=now() where id=coalesce(new.task_id,old.task_id); return null; end $$;
create trigger cost_flag after insert or delete on public.task_costs for each row execute function private.cost_flag();

create function private.version_no() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.tasks where id=new.task_id for update;
  if exists(select 1 from public.tasks where id=new.task_id and status=3) then raise exception '이미 확정된 디자인이에요'; end if;
  if split_part(new.path,'/',1) <> new.task_id::text then raise exception '잘못된 파일 위치예요'; end if;
  select coalesce(max(no),0)+1 into new.no from public.design_versions where task_id=new.task_id;
  new.uploaded_by:=auth.uid(); new.created_at:=now();
  update public.tasks set status=2 where id=new.task_id; return new;
end $$;
create trigger version_no before insert on public.design_versions for each row execute function private.version_no();
create function private.stamp_msg() returns trigger language plpgsql set search_path='' as
$$ begin new.author:=auth.uid(); new.created_at:=now(); return new; end $$;
create trigger stamp_msg before insert on public.messages for each row execute function private.stamp_msg();

-- ── RLS ────────────────────────────────────────────────────
do $$ declare t text; begin
  foreach t in array array['companies','stores','roles','members','member_companies','member_stores','tasks','task_notes','task_costs','design_briefs','design_versions','messages','message_reads'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
  end loop; end $$;
grant insert(company_id,store_id,client,kind,title,status,priority,assignee,due,visit_at,shared), update(company_id,store_id,client,title,status,priority,assignee,due,visit_at,shared), delete on public.tasks to authenticated;
grant insert, update on public.task_notes, public.design_briefs to authenticated;
grant insert(task_id,amount,payee), update(amount,payee,status), delete on public.task_costs to authenticated;
grant insert(task_id,path) on public.design_versions to authenticated;
grant insert(task_id,channel,body) on public.messages to authenticated;
grant insert, update on public.message_reads to authenticated;
grant insert(company_id,name,sort), update(name,sort,active) on public.stores to authenticated;

create policy r on public.companies for select to authenticated using ((select exists(select 1 from private.me())));
create policy r on public.roles for select to authenticated using ((select exists(select 1 from private.me())));
create policy r on public.stores for select to authenticated using ((select exists(select 1 from private.me() m where (m.r).side='hq')) or exists(select 1 from public.member_stores s where s.store_id=id and s.member_id=(select auth.uid())));
create policy w on public.stores for insert to authenticated with check ((select private.is_admin()));
create policy u on public.stores for update to authenticated using ((select private.is_admin()));

-- 매장 사람은 본사 사람과 자기 매장 사람만 본다
create function private.sees_member(p uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m where m.id=p or (m.r).side='hq'
  or exists(select 1 from public.members x join public.roles r on r.id=x.role_id where x.id=p and r.side='hq')
  or exists(select 1 from public.member_stores a join public.member_stores b using(store_id) where a.member_id=m.id and b.member_id=p)) $$;
create policy r on public.members for select to authenticated using (private.sees_member(id));
create policy r on public.member_companies for select to authenticated using (member_id=(select auth.uid()) or (select private.is_admin()));
create policy r on public.member_stores for select to authenticated using (member_id=(select auth.uid()) or (select private.is_admin())
  or ((select private.has('can_invite_store')) and private.sees_member(member_id)));

create policy r on public.tasks for select to authenticated using (private.can_see(company_id,store_id,kind,shared,created_by,assignee,has_cost,visit_at));
create policy c on public.tasks for insert to authenticated with check ((select private.has('can_create')) and private.can_see(company_id,store_id,kind,shared,created_by,null,false,visit_at)
  and ((select private.has('see_all')) or kind='design' or not (select private.has('see_design')))
  and ((select private.has('see_all')) or not (select private.has('see_company')) or exists(select 1 from public.member_companies c where c.member_id=(select auth.uid()) and c.company_id=tasks.company_id)));
create policy u on public.tasks for update to authenticated
  using (private.judges(id) or (kind='design' and (select private.has('can_draw'))) or (assignee=(select auth.uid())))
  with check (private.can_see(company_id,store_id,kind,shared,created_by,assignee,has_cost,visit_at));
create policy d on public.tasks for delete to authenticated using ((select private.has('see_all')) and not exists(select 1 from public.task_costs c where c.task_id=id and c.status=2));

create policy r on public.task_notes for select to authenticated using ((select private.has('can_memo')) and private.sees(task_id));
create policy c on public.task_notes for insert to authenticated with check ((select private.has('can_memo')) and private.sees(task_id));
create policy u on public.task_notes for update to authenticated using ((select private.has('can_memo')) and private.sees(task_id));
create policy r on public.task_costs for select to authenticated using ((select private.has('can_cost')) and private.sees(task_id));
create policy c on public.task_costs for insert to authenticated with check (private.judges(task_id));
create policy u on public.task_costs for update to authenticated using ((select private.has('can_cost')) and private.sees(task_id));
create policy d on public.task_costs for delete to authenticated using (private.judges(task_id));
create policy r on public.design_briefs for select to authenticated using ((select private.has('can_art')) and private.sees(task_id));
create function private.writes_brief(p bigint) returns boolean language sql stable security definer set search_path='' as
$$ select private.judges(p) or (private.sees(p) and exists(select 1 from public.tasks t where t.id=p and t.created_by=auth.uid())) $$;
create policy c on public.design_briefs for insert to authenticated with check (private.writes_brief(task_id));
create policy u on public.design_briefs for update to authenticated using (private.writes_brief(task_id));
create policy r on public.design_versions for select to authenticated using ((select private.has('can_art')) and private.sees(task_id));
create policy c on public.design_versions for insert to authenticated with check ((select private.has('can_draw')) and private.sees(task_id) and exists(select 1 from public.tasks t where t.id=task_id and t.kind='design'));
create policy r on public.messages for select to authenticated using (private.in_channel(task_id,channel));
create policy c on public.messages for insert to authenticated with check (private.in_channel(task_id,channel));
create policy a on public.message_reads for all to authenticated using (member_id=(select auth.uid())) with check (member_id=(select auth.uid()) and private.sees(task_id));

-- ── 화면용 함수 (호출한 사람의 권한으로 실행) ─────────────────
-- 요약 목록: 화면은 이것만 먼저 받고, 누르면 업무 하나를 자세히 받는다
create function public.task_summaries(p_done_days int default 14) returns table(
  id bigint, company_id text, store_id uuid, client text, kind text, title text, status smallint, priority smallint, assignee uuid, created_by uuid, due date, visit_at timestamptz,
  shared boolean, amount bigint, payee text, cost_status smallint, versions int, last_path text, last_body text, last_author uuid, last_at timestamptz, last_channel text, unread int)
language sql stable security invoker set search_path='' as $$
select t.id,t.company_id,t.store_id,t.client,t.kind,t.title,t.status,t.priority,t.assignee,t.created_by,t.due,t.visit_at,t.shared,
  c.amount,c.payee,c.status,coalesce(v.no,0),v.path,left(l.body,80),l.author,l.created_at,l.channel,coalesce(u.n,0)
from public.tasks t
left join public.task_costs c on c.task_id=t.id
left join lateral (select no,path from public.design_versions x where x.task_id=t.id order by no desc limit 1) v on true
left join lateral (select body,author,created_at,channel from public.messages x where x.task_id=t.id order by x.id desc limit 1) l on true
left join lateral (select count(*)::int n from public.messages x where x.task_id=t.id and x.author<>(select auth.uid())
  and x.created_at>coalesce((select read_at from public.message_reads r where r.task_id=t.id and r.member_id=(select auth.uid())),'-infinity')) u on true
where t.status<3 or t.done_at>now()-make_interval(days=>p_done_days) or c.status<2
order by t.priority desc, t.due nulls last, t.id $$;

create function public.save_task(p jsonb) returns bigint language plpgsql security invoker set search_path='' as $$
declare v bigint := (p->>'id')::bigint; k text := p->>'kind';
begin
  if v is null then
    insert into public.tasks(company_id,store_id,client,kind,title,priority,assignee,due,visit_at,shared)
    values(p->>'company_id',(p->>'store_id')::uuid,coalesce(p->>'client',''),k,p->>'title',coalesce((p->>'priority')::smallint,0),(p->>'assignee')::uuid,(p->>'due')::date,(p->>'visit_at')::timestamptz,coalesce((p->>'shared')::boolean,false)) returning id into v;
  else
    update public.tasks set company_id=p->>'company_id',store_id=(p->>'store_id')::uuid,client=coalesce(p->>'client',''),title=p->>'title',priority=(p->>'priority')::smallint,assignee=(p->>'assignee')::uuid,
      due=(p->>'due')::date,visit_at=(p->>'visit_at')::timestamptz,shared=(p->>'shared')::boolean where id=v returning kind into k;
    if not found then raise exception '업무를 찾을 수 없어요'; end if;
  end if;
  if p ? 'memo' then insert into public.task_notes values(v,p->>'memo') on conflict(task_id) do update set memo=excluded.memo; end if;
  if k='design' and p ? 'brief' then insert into public.design_briefs values(v,coalesce(p#>>'{brief,used_for}',''),coalesce(p#>>'{brief,size}',''),coalesce(p#>>'{brief,copy}',''))
    on conflict(task_id) do update set used_for=excluded.used_for,size=excluded.size,copy=excluded.copy; end if;
  if p ? 'cost' then
    if p->'cost'='null'::jsonb then delete from public.task_costs where task_id=v;
    elsif exists(select 1 from public.task_costs where task_id=v) then
      update public.task_costs set amount=(p#>>'{cost,amount}')::bigint,payee=coalesce(p#>>'{cost,payee}','') where task_id=v and (amount,payee) is distinct from ((p#>>'{cost,amount}')::bigint,coalesce(p#>>'{cost,payee}',''));
    else insert into public.task_costs(task_id,amount,payee) values(v,(p#>>'{cost,amount}')::bigint,coalesce(p#>>'{cost,payee}','')); end if;
  end if;
  if coalesce(p->>'message','')<>'' then insert into public.messages(task_id,channel,body) values(v,'st',p->>'message'); end if;
  return v;
end $$;

-- ── 초대와 계정 관리 ─────────────────────────────────────────
create function private.new_code() returns text language sql volatile set search_path='' as
$$ select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',1+(get_byte(b,i)%32),1),'') from (select decode(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),'hex') b) x, unnest(array[0,1,2,3,4,5,9,10,11,12,13,14]) i $$;
create function private.hash(p text) returns text language sql immutable set search_path='' as
$$ select encode(sha256(convert_to(upper(regexp_replace(p,'[^A-Za-z0-9]','','g')),'UTF8')),'hex') $$;
-- 관리자는 누구나, 점주·점장은 자기 매장의 아래 직급만
create function private.may_manage(p_role text,p_stores uuid[]) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m, public.roles r where r.id=p_role and (m.is_admin or (
  (m.r).can_invite_store and r.side='store' and r.rank>(m.r).rank and cardinality(p_stores)>0
  and p_stores <@ (select coalesce(array_agg(store_id),'{}') from public.member_stores where member_id=m.id)))) $$;

create function public.create_invite(p_name text,p_role text,p_companies text[] default '{}',p_stores uuid[] default '{}',p_admin boolean default false)
returns text language plpgsql security definer set search_path='' as $$
declare c text := private.new_code(); s text;
begin
  if not private.may_manage(p_role,p_stores) or (p_admin and not private.is_admin()) then raise exception '초대할 권한이 없어요' using errcode='42501'; end if;
  select side into s from public.roles where id=p_role;
  if char_length(trim(p_name)) not between 1 and 30 then raise exception '이름을 적어주세요'; end if;
  if s='store' and (cardinality(p_stores)=0 or p_admin) then raise exception '매장을 골라주세요'; end if;
  insert into private.invites(code_hash,name,role_id,is_admin,company_ids,store_ids,created_by)
  values(private.hash(c),trim(p_name),p_role,p_admin,case when s='hq' then p_companies else '{}' end,case when s='store' then p_stores else '{}' end,auth.uid());
  return c;
end $$;

create function private.manages(p uuid) returns boolean language sql stable security definer set search_path='' as
$$ select p<>auth.uid() and private.may_manage((select role_id from public.members where id=p),(select coalesce(array_agg(store_id),'{}') from public.member_stores where member_id=p)) $$;
create function public.create_reset(p_member uuid) returns text language plpgsql security definer set search_path='' as $$
declare c text := private.new_code();
begin
  if not private.manages(p_member) then raise exception '권한이 없어요' using errcode='42501'; end if;
  insert into private.invites(code_hash,member_id,created_by,expires_at) values(private.hash(c),p_member,auth.uid(),now()+interval '1 day'); return c;
end $$;
create function public.set_member_active(p_member uuid,p_active boolean) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.manages(p_member) then raise exception '권한이 없어요' using errcode='42501'; end if;
  update public.members set active=p_active where id=p_member;
end $$;
create function public.update_member(p_member uuid,p_name text,p_role text,p_companies text[],p_stores uuid[]) returns void language plpgsql security definer set search_path='' as $$
declare s text;
begin
  if not private.is_admin() then raise exception '권한이 없어요' using errcode='42501'; end if;
  select side into strict s from public.roles where id=p_role;
  if s='store' and cardinality(p_stores)=0 then raise exception '매장을 골라주세요'; end if;
  update public.members set name=trim(p_name),role_id=p_role,is_admin=is_admin and s='hq' where id=p_member;
  delete from public.member_companies where member_id=p_member; delete from public.member_stores where member_id=p_member;
  if s='hq' then insert into public.member_companies select p_member,unnest(p_companies);
  else insert into public.member_stores select p_member,unnest(p_stores); end if;
end $$;

-- 가입 함수(Edge Function, service_role)만 부른다
create function public.peek_invite(p_code text) returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('name',coalesce(i.name,m.name),'role',r.name,'member_id',i.member_id) from private.invites i left join public.members m on m.id=i.member_id
join public.roles r on r.id=coalesce(i.role_id,m.role_id) where i.code_hash=private.hash(p_code) and i.used_at is null and i.expires_at>now() $$;
create function public.claim_invite(p_code text,p_user uuid) returns void language plpgsql security definer set search_path='' as $$
declare i private.invites;
begin
  update private.invites set used_at=now() where code_hash=private.hash(p_code) and used_at is null and expires_at>now() returning * into i;
  if not found then raise exception 'invalid_invite'; end if;
  if i.member_id is not null then if i.member_id<>p_user then raise exception 'invalid_invite'; end if; return; end if;
  insert into public.members(id,name,role_id,is_admin) values(p_user,i.name,i.role_id,i.is_admin);
  insert into public.member_companies select p_user,unnest(i.company_ids);
  insert into public.member_stores select p_user,unnest(i.store_ids);
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.task_summaries, public.save_task, public.create_invite, public.create_reset, public.set_member_active, public.update_member to authenticated;
grant execute on function public.peek_invite, public.claim_invite to service_role;
revoke execute on all functions in schema private from authenticated;
grant execute on function private.me, private.is_admin, private.can_see, private.sees, private.judges, private.has, private.in_channel, private.sees_member, private.writes_brief to authenticated;

-- ── 시안 이미지 보관함 ───────────────────────────────────────
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('designs','designs',false,10485760,array['image/jpeg','image/png','image/webp']);
create function private.path_task(p text) returns bigint language sql immutable set search_path='' as
$$ select case when split_part(p,'/',1) ~ '^\d{1,15}$' then split_part(p,'/',1)::bigint end $$;
grant execute on function private.path_task to authenticated;
create policy designs_r on storage.objects for select to authenticated using (bucket_id='designs' and private.has('can_art') and private.sees(private.path_task(name)));
create policy designs_c on storage.objects for insert to authenticated with check (bucket_id='designs' and private.has('can_draw') and private.sees(private.path_task(name)));

alter publication supabase_realtime add table public.tasks, public.messages, public.task_costs, public.design_versions;

-- ── 기본 자료 ───────────────────────────────────────────────
insert into public.companies values('jhk','정호커',1),('schedule','스케줄',2),('wefun','위펀',3);
insert into public.stores(company_id,name,sort) values('schedule','스케줄 성수',1),('schedule','스케줄 합정',2),('schedule','스케줄 동탄',3),
('jhk','더기와 합정',4),('jhk','더기와 압구정',5),('jhk','샤브인서울 합정',6),('jhk','샤브인서울 신용산',7),('jhk','해정집',8),('jhk','대목',9),('jhk','우나 용산',10),('jhk','우나 마곡',11),('jhk','공감 홍대',12),('jhk','공감 합정',13);
insert into public.roles(id,name,side,rank,see_all,see_company,see_design,see_paid,visits_only,can_memo,can_art,can_cost,can_pay,can_draw,can_create,chat_in,chat_st,chat_pay,can_invite_store) values
('ceo','대표','hq',1,true,false,false,false,false,true,true,true,false,true,true,true,true,true,false),
('lead','팀장','hq',2,true,false,false,false,false,true,true,true,false,true,true,true,true,true,false),
('marketer','마케터','hq',3,false,true,false,false,false,true,true,true,false,false,true,true,true,true,false),
('designer','디자인','hq',4,false,false,true,false,false,true,true,false,false,true,true,true,true,false,false),
('accountant','경리','hq',5,false,false,false,true,false,false,false,true,true,false,false,false,false,true,false),
('owner','점주','store',1,false,false,false,false,false,false,true,false,false,false,true,false,true,false,true),
('manager','점장','store',2,false,false,false,false,false,false,true,false,false,false,true,false,true,false,true),
('submanager','매니저','store',3,false,false,false,false,false,false,true,false,false,false,true,false,true,false,false),
('staff','직원','store',4,false,false,false,false,false,false,false,false,false,false,false,false,true,false,false),
('parttime','알바','store',5,false,false,false,false,true,false,false,false,false,false,false,false,false,false,false);
