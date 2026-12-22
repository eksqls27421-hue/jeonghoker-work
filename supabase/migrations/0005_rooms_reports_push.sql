-- 플로우와 카톡을 대신하는 기능: 대화방, 1:1, 사진·파일, 보고, 지출, 휴대폰 알림
alter table public.roles add column can_report boolean not null default false,   -- 자기 매장 보고를 쓰고 봄
  add column see_report boolean not null default false;                         -- 담당 회사 매장 보고를 봄
update public.roles set can_report=true where id in ('owner','manager','submanager');
update public.roles set see_report=true where id in ('ceo','lead','marketer','accountant');

-- ── 대화방 ─────────────────────────────────────────────────
-- notice(전 직원 공지, 대표·팀장만 씀)·hq·company·store 방은 역할과 담당에 따라 자동으로 들어가고, group·dm만 사람을 직접 넣는다
create table public.rooms(
  id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('notice','hq','company','store','group','dm')),
  name text not null default '' check (char_length(name) <= 40),
  company_id text references public.companies, store_id uuid unique references public.stores on delete cascade, dm_key text unique,
  created_by uuid references public.members, created_at timestamptz not null default now());
create table public.room_members(
  room_id uuid references public.rooms on delete cascade, member_id uuid references public.members on delete cascade,
  joined_at timestamptz not null default now(), primary key(room_id, member_id));
create index on public.room_members(member_id);
create table public.room_reads(
  room_id uuid references public.rooms on delete cascade, member_id uuid references public.members on delete cascade,
  read_at timestamptz not null default '-infinity', muted boolean not null default false, primary key(room_id, member_id));
create table public.room_posts(
  id bigint generated always as identity primary key, room_id uuid not null references public.rooms on delete cascade,
  author uuid not null default auth.uid() references public.members, body text not null default '' check (char_length(body) <= 4000),
  file_path text unique, file_name text check (char_length(file_name) <= 200), is_image boolean not null default false,
  deleted boolean not null default false, created_at timestamptz not null default now(),
  check (deleted or body <> '' or file_path is not null));
create index on public.room_posts(room_id, id desc);

create function private.room_has(p_room uuid,p_member uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.rooms x join public.members m on m.id=p_member and m.active join public.roles r on r.id=m.role_id
  left join public.stores s on s.id=x.store_id where x.id=p_room and case x.kind
  when 'notice' then r.side='hq' or r.chat_st
  when 'hq' then r.side='hq'
  when 'company' then r.side='hq' and (r.see_all or exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=x.company_id))
  when 'store' then (r.side='store' and r.chat_st and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=x.store_id))
    or r.see_all or ((r.see_company or r.see_design) and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=s.company_id))
  else exists(select 1 from public.room_members c where c.room_id=x.id and c.member_id=m.id) end) $$;
create function private.in_room(p_room uuid) returns boolean language sql stable security definer set search_path='' as
$$ select private.room_has(p_room,auth.uid()) $$;
create function private.may_post(p_room uuid) returns boolean language sql stable security definer set search_path='' as
$$ select private.in_room(p_room) and (private.has('see_all') or not exists(select 1 from public.rooms where id=p_room and kind='notice')) $$;
-- 직접 초대된 방은 들어온 뒤의 대화만 보인다
create function private.my_rooms() returns table(id uuid,since timestamptz) language sql stable security definer set search_path='' as $$
select x.id, coalesce(c.joined_at,'-infinity') from public.rooms x left join public.room_members c on c.room_id=x.id and c.member_id=auth.uid() where private.room_has(x.id,auth.uid()) $$;
create function private.opens_room() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from private.me() m where (m.r).side='hq' or (m.r).can_invite_store) $$;

create or replace function private.sees_member(p uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m where m.id=p or (m.r).side='hq'
  or exists(select 1 from public.members x join public.roles r on r.id=x.role_id where x.id=p and r.side='hq')
  or exists(select 1 from public.member_stores a join public.member_stores b using(store_id) where a.member_id=m.id and b.member_id=p)
  or exists(select 1 from public.room_members a join public.room_members b using(room_id) where a.member_id=m.id and b.member_id=p)) $$;

create function private.store_room() returns trigger language plpgsql security definer set search_path='' as
$$ begin insert into public.rooms(kind,store_id) values('store',new.id); return null; end $$;
create trigger store_room after insert on public.stores for each row execute function private.store_room();
insert into public.rooms(kind,name) values('notice','전체 공지'),('hq','본사 전체');
insert into public.rooms(kind,company_id) select 'company',id from public.companies;
insert into public.rooms(kind,store_id) select 'store',id from public.stores;

create function private.post_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
  new.author:=auth.uid(); new.created_at:=now(); new.body:=trim(new.body);
  if new.file_path is not null and not starts_with(new.file_path,'room/'||new.room_id||'/'||auth.uid()||'/') then raise exception '잘못된 파일 위치예요'; end if;
  return new;
end $$;
create trigger post_guard before insert on public.room_posts for each row execute function private.post_guard();

create function public.start_dm(p_member uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare k text := least(auth.uid(),p_member)||':'||greatest(auth.uid(),p_member); v uuid;
begin
  if p_member=auth.uid() or not private.sees_member(p_member) or not exists(select 1 from public.members where id=p_member and active) then raise exception '대화할 수 없는 사람이에요' using errcode='42501'; end if;
  insert into public.rooms(kind,dm_key,created_by) values('dm',k,auth.uid()) on conflict(dm_key) do nothing returning id into v;
  if v is null then select id into v from public.rooms where dm_key=k;
  else insert into public.room_members(room_id,member_id) values(v,auth.uid()),(v,p_member); end if;
  return v;
end $$;
create function public.create_room(p_name text,p_members uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
  if not private.opens_room() then raise exception '방을 만들 권한이 없어요' using errcode='42501'; end if;
  if char_length(trim(p_name)) not between 1 and 40 then raise exception '방 이름을 적어주세요'; end if;
  if exists(select 1 from unnest(p_members) x where not private.sees_member(x)) then raise exception '초대할 수 없는 사람이 있어요' using errcode='42501'; end if;
  insert into public.rooms(kind,name,created_by) values('group',trim(p_name),auth.uid()) returning id into v;
  insert into public.room_members(room_id,member_id) select v,x from (select auth.uid() x union select unnest(p_members)) u;
  return v;
end $$;
-- 방을 만든 사람과 그 방의 본사 사람이 초대한다
create function public.add_to_room(p_room uuid,p_members uuid[]) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.in_room(p_room) or not exists(select 1 from public.rooms x, private.me() m where x.id=p_room and x.kind='group' and (x.created_by=m.id or (m.r).side='hq'))
    or exists(select 1 from unnest(p_members) x where not private.sees_member(x)) then raise exception '초대할 권한이 없어요' using errcode='42501'; end if;
  insert into public.room_members(room_id,member_id) select p_room,unnest(p_members) on conflict do nothing;
end $$;
create function public.leave_room(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.rooms where id=p_room and kind='group') then raise exception '나갈 수 없는 방이에요'; end if;
  delete from public.room_members where room_id=p_room and member_id=auth.uid();
  delete from public.room_reads where room_id=p_room and member_id=auth.uid();
end $$;
create function public.read_room(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.in_room(p_room) then return; end if;
  insert into public.room_reads(room_id,member_id,read_at) values(p_room,auth.uid(),now()) on conflict(room_id,member_id) do update set read_at=now();
end $$;
create function public.mute_room(p_room uuid,p_muted boolean) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.in_room(p_room) then return; end if;
  insert into public.room_reads(room_id,member_id,muted) values(p_room,auth.uid(),p_muted) on conflict(room_id,member_id) do update set muted=p_muted;
end $$;
create function public.unsend(p_post bigint) returns void language plpgsql security definer set search_path='' as $$
begin
  update public.room_posts set deleted=true,body='',file_path=null,file_name=null,is_image=false where id=p_post and author=auth.uid() and private.in_room(room_id);
  if not found then raise exception '내가 보낸 메시지만 지울 수 있어요' using errcode='42501'; end if;
end $$;
create function public.room_people(p_room uuid) returns table(member_id uuid,read_at timestamptz) language sql stable security definer set search_path='' as $$
select m.id, s.read_at from public.members m left join public.room_reads s on s.room_id=p_room and s.member_id=m.id where private.in_room(p_room) and private.room_has(p_room,m.id) $$;
-- 휴대폰 시계가 틀려도 되도록 읽은 시각은 서버가 적는다
create function public.read_task(p_task bigint) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.sees(p_task) then return; end if;
  insert into public.message_reads(member_id,task_id,read_at) values(auth.uid(),p_task,now()) on conflict(member_id,task_id) do update set read_at=now();
end $$;

-- ── 보고: 매장 홀·주방 일일보고, 본사 사람의 하루 업무 ────────────
-- detail 칸 이름은 화면(src/lib.ts)의 양식과 같다. 합계·단가·누적은 저장하지 않고 계산한다
create table public.reports(
  id bigint generated always as identity primary key, part text not null check (part in ('hall','kitchen','work')),
  store_id uuid references public.stores, day date not null, author uuid not null default auth.uid() references public.members,
  sales bigint check (sales >= 0), teams int check (teams >= 0), foreign_teams int check (foreign_teams >= 0), purchase bigint check (purchase >= 0),
  detail jsonb not null default '{}' check (jsonb_typeof(detail)='object' and pg_column_size(detail) < 60000),
  files jsonb not null default '[]' check (jsonb_typeof(files)='array' and jsonb_array_length(files) <= 10),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((part='work') = (store_id is null)), unique(store_id, day, part));
create unique index on public.reports(author, day) where part='work';
create index on public.reports(day); create index on public.reports using gin(files jsonb_path_ops);
create table public.report_comments(
  id bigint generated always as identity primary key, report_id bigint not null references public.reports on delete cascade,
  author uuid not null default auth.uid() references public.members, body text not null check (char_length(body) between 1 and 4000), created_at timestamptz not null default now());
create index on public.report_comments(report_id);
create table public.report_checks(report_id bigint references public.reports on delete cascade, member_id uuid default auth.uid() references public.members on delete cascade, created_at timestamptz not null default now(), primary key(report_id, member_id));

-- 매장이 비면 본사 업무 보고: 본사 사람끼리 본다
create function private.sees_store_report(p_store uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m where (m.r).see_all or (p_store is null and (m.r).side='hq')
  or ((m.r).see_report and exists(select 1 from public.member_companies c join public.stores s on s.company_id=c.company_id where c.member_id=m.id and s.id=p_store))
  or ((m.r).can_report and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=p_store))) $$;
create function private.sees_report(p bigint) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.reports x where x.id=p and private.sees_store_report(x.store_id)) $$;
create function private.files_ok(p_files jsonb,p_prefix text) returns boolean language sql immutable set search_path='' as
$$ select not exists(select 1 from jsonb_array_elements(p_files) f where not coalesce(starts_with(f->>'path',p_prefix),false) or char_length(coalesce(f->>'name',''))>200) $$;
create function private.report_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then new.author:=auth.uid(); new.created_at:=now(); end if;
  new.updated_at:=now();
  if new.day > (now() at time zone 'Asia/Seoul')::date then raise exception '아직 오지 않은 날의 보고는 쓸 수 없어요'; end if;
  if not private.files_ok(new.files,case when new.part='work' then 'work/'||new.author else 'store/'||new.store_id end||'/') then raise exception '잘못된 파일 위치예요'; end if;
  return new;
end $$;
create trigger report_guard before insert or update on public.reports for each row execute function private.report_guard();
create trigger stamp before insert on public.report_comments for each row execute function private.stamp_msg();

-- 하루 요약: 지난주 같은 요일 매출과 이번 달 누적을 같이 준다
create function public.report_day(p_day date) returns table(
  id bigint, part text, store_id uuid, day date, author uuid, sales bigint, teams int, foreign_teams int, purchase bigint, last_week bigint, month_sales bigint, month_purchase bigint,
  line text, items int, done int, files int, comments int, last_comment uuid, checked boolean, checks int, created_at timestamptz)
language sql stable security invoker set search_path='' as $$
select x.id,x.part,x.store_id,x.day,x.author,x.sales,x.teams,x.foreign_teams,x.purchase,
  (select w.sales from public.reports w where w.store_id=x.store_id and w.part=x.part and w.day=x.day-7),
  (select sum(w.sales)::bigint from public.reports w where w.store_id=x.store_id and w.part=x.part and w.day between date_trunc('month',x.day)::date and x.day),
  (select sum(w.purchase)::bigint from public.reports w where w.store_id=x.store_id and w.part=x.part and w.day between date_trunc('month',x.day)::date and x.day),
  left(coalesce(nullif(x.detail->>'voc',''),nullif(x.detail->>'ops',''),x.detail#>>'{items,0,t}',''),80),
  case when x.part='work' and jsonb_typeof(x.detail->'items')='array' then jsonb_array_length(x.detail->'items') end,
  case when x.part='work' and jsonb_typeof(x.detail->'items')='array' then (select count(*)::int from jsonb_array_elements(x.detail->'items') i where i->>'done'='true') end,
  jsonb_array_length(x.files),
  (select count(*)::int from public.report_comments c where c.report_id=x.id),(select c.author from public.report_comments c where c.report_id=x.id order by c.id desc limit 1),
  exists(select 1 from public.report_checks k where k.report_id=x.id and k.member_id=(select auth.uid())),(select count(*)::int from public.report_checks k where k.report_id=x.id),x.created_at
from public.reports x where x.day=p_day order by x.part, x.created_at $$;

-- ── 지출: 법인카드·간편결제 기록과 입금 요청 ──────────────────────
create table public.expenses(
  id bigint generated always as identity primary key, company_id text not null references public.companies, store_id uuid references public.stores, day date not null,
  part text not null check (part in ('hall','kitchen','bar','hq')), pay_by text not null check (pay_by in ('card','easy','transfer')),
  category text not null check (category in ('food','drink','supply','fixture','repair','parttime','meal','ad','etc')),
  payee text not null check (char_length(payee) between 1 and 80), memo text not null default '' check (char_length(memo) <= 500),
  amount bigint not null check (amount > 0), account text not null default '' check (char_length(account) <= 100),
  files jsonb not null default '[]' check (jsonb_typeof(files)='array' and jsonb_array_length(files) <= 10),
  status smallint not null default 0 check (status between 0 and 2),   -- 입금 요청일 때: 요청, 입금 완료, 다시 확인
  reply text not null default '' check (char_length(reply) <= 300),
  created_by uuid not null default auth.uid() references public.members, created_at timestamptz not null default now(), paid_by uuid references public.members, paid_at timestamptz,
  check (memo||payee||account !~ '\d{6}\s*-\s*[1-4]\d{6}'));   -- 주민등록번호는 받지 않는다
create index on public.expenses(company_id, day); create index on public.expenses(store_id, day); create index on public.expenses(status) where pay_by='transfer'; create index on public.expenses using gin(files jsonb_path_ops);

create function private.sees_expense(p_company text,p_store uuid,p_by uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m where (m.r).see_all or p_by=m.id
  or ((m.r).see_paid and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=p_company))
  or ((m.r).can_report and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=p_store))) $$;
-- 자기 매장(점주·점장·매니저) 또는 담당 회사(본사)의 지출을 올린다
create function private.may_spend(p_company text,p_store uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m where ((m.r).can_report and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=p_store))
  or ((m.r).side='hq' and ((m.r).see_all or exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=coalesce((select s.company_id from public.stores s where s.id=p_store),p_company))))) $$;
create function private.expense_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then if old.status=1 then raise exception '입금이 끝난 지출은 지울 수 없어요'; end if; return old; end if;
  if new.store_id is not null then select s.company_id into strict new.company_id from public.stores s where s.id=new.store_id; end if;
  if tg_op='INSERT' then new.created_by:=auth.uid(); new.created_at:=now(); new.status:=0; new.reply:='';
  elsif (new.status,new.reply) is distinct from (old.status,old.reply) then
    if not private.has('can_pay') or old.pay_by<>'transfer' then raise exception '입금 처리를 할 권한이 없어요' using errcode='42501'; end if;
    if to_jsonb(new)-'status'-'reply' is distinct from to_jsonb(old)-'status'-'reply' then raise exception '내용과 입금 처리를 한 번에 바꿀 수 없어요'; end if;
    new.paid_by:=case when new.status=1 then auth.uid() end; new.paid_at:=case when new.status=1 then now() end; return new;
  else
    if old.created_by<>auth.uid() or old.status=1 then raise exception '이 지출은 바꿀 수 없어요' using errcode='42501'; end if;
    new.status:=0; new.reply:='';      -- 고치면 다시 요청 상태
  end if;
  if new.day > (now() at time zone 'Asia/Seoul')::date then raise exception '지출한 날짜를 확인해 주세요'; end if;
  if new.pay_by<>'transfer' then new.account:=''; elsif trim(new.account)='' then raise exception '입금할 계좌를 적어주세요'; end if;
  if not private.files_ok(new.files,case when new.store_id is null then 'work/'||new.created_by else 'store/'||new.store_id end||'/') then raise exception '잘못된 파일 위치예요'; end if;
  return new;
end $$;
create trigger expense_guard before insert or update or delete on public.expenses for each row execute function private.expense_guard();

create function public.room_summaries() returns table(
  id uuid, kind text, name text, company_id text, store_id uuid, created_by uuid, peer uuid, muted boolean,
  last_body text, last_author uuid, last_at timestamptz, last_file boolean, last_image boolean, last_deleted boolean, unread int)
language sql stable security invoker set search_path='' as $$
select x.id,x.kind,x.name,coalesce(x.company_id,s.company_id),x.store_id,x.created_by,
  case when x.kind='dm' then (select c.member_id from public.room_members c where c.room_id=x.id and c.member_id<>(select auth.uid())) end,
  coalesce(k.muted,false),left(l.body,80),l.author,l.created_at,l.file_path is not null,l.is_image,l.deleted,
  (select count(*)::int from (select 1 from public.room_posts p where p.room_id=x.id and not p.deleted and p.author<>(select auth.uid()) and p.created_at>coalesce(k.read_at,'-infinity') limit 100) n)
from public.rooms x left join public.stores s on s.id=x.store_id
left join public.room_reads k on k.room_id=x.id and k.member_id=(select auth.uid())
left join lateral (select * from public.room_posts p where p.room_id=x.id order by p.id desc limit 1) l on true
where s.id is null or s.active or l.id is not null
order by l.created_at desc nulls last, s.sort nulls first, x.created_at $$;

-- ── RLS ────────────────────────────────────────────────────
do $$ declare t text; begin
  foreach t in array array['rooms','room_members','room_reads','room_posts','reports','report_comments','report_checks','expenses'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
  end loop; end $$;
grant insert(room_id,body,file_path,file_name,is_image) on public.room_posts to authenticated;
grant insert(store_id,day,part,sales,teams,foreign_teams,purchase,detail,files), update(sales,teams,foreign_teams,purchase,detail,files) on public.reports to authenticated;
grant insert(company_id,store_id,day,part,pay_by,category,payee,memo,amount,account,files), update(day,part,pay_by,category,payee,memo,amount,account,files,status,reply), delete on public.expenses to authenticated;
grant insert(report_id,body) on public.report_comments to authenticated;
grant insert(report_id), delete on public.report_checks to authenticated;

create policy r on public.rooms for select to authenticated using (id in (select r.id from private.my_rooms() r));
create policy r on public.room_members for select to authenticated using (room_id in (select r.id from private.my_rooms() r));
create policy r on public.room_reads for select to authenticated using (member_id=(select auth.uid()));
create policy r on public.room_posts for select to authenticated using (exists(select 1 from private.my_rooms() r where r.id=room_id and created_at>=r.since));
create policy c on public.room_posts for insert to authenticated with check (private.may_post(room_id));
create policy r on public.reports for select to authenticated using (private.sees_store_report(store_id));
create policy c on public.reports for insert to authenticated with check (case when part='work' then exists(select 1 from private.me() m where (m.r).side='hq') else (select private.has('can_report')) and private.sees_store_report(store_id) end);
create policy u on public.reports for update to authenticated using (case when part='work' then author=(select auth.uid()) else (select private.has('can_report')) and private.sees_store_report(store_id) and (author=(select auth.uid()) or (select private.has('can_invite_store'))) end);
create policy r on public.expenses for select to authenticated using (private.sees_expense(company_id,store_id,created_by));
create policy c on public.expenses for insert to authenticated with check (private.may_spend(company_id,store_id));
create policy u on public.expenses for update to authenticated using (private.sees_expense(company_id,store_id,created_by) and (created_by=(select auth.uid()) or (select private.has('can_pay'))));
create policy d on public.expenses for delete to authenticated using (created_by=(select auth.uid()));
create policy r on public.report_comments for select to authenticated using (private.sees_report(report_id));
create policy c on public.report_comments for insert to authenticated with check (private.sees_report(report_id));
create policy r on public.report_checks for select to authenticated using (private.sees_report(report_id));
create policy c on public.report_checks for insert to authenticated with check (member_id=(select auth.uid()) and exists(select 1 from private.me() m where (m.r).side='hq') and private.sees_report(report_id));
create policy d on public.report_checks for delete to authenticated using (member_id=(select auth.uid()));

-- 파일 위치: room/<방>/<올린 사람>/..., store/<매장>/<올린 사람>/..., work/<올린 사람>/<올린 사람>/...  볼 수 있는 글에 붙은 파일만 열린다
insert into storage.buckets(id,name,public,file_size_limit) values('files','files',false,20971520);
create function private.may_upload(p text) returns boolean language plpgsql stable security definer set search_path='' as $$
declare a text[] := string_to_array(p,'/');
begin
  if cardinality(a)<>4 or a[3]<>auth.uid()::text or a[2] !~ '^[0-9a-f-]{36}$' then return false; end if;
  return case a[1] when 'room' then private.in_room(a[2]::uuid) when 'store' then private.may_spend(null,a[2]::uuid) when 'work' then a[2]=a[3] and exists(select 1 from private.me() m where (m.r).side='hq') else false end;
end $$;
create policy files_r on storage.objects for select to authenticated using (bucket_id='files' and (split_part(name,'/',3)=(select auth.uid())::text
  or exists(select 1 from public.room_posts p where p.file_path=objects.name) or exists(select 1 from public.reports x where x.files @> jsonb_build_array(jsonb_build_object('path',objects.name)))
  or exists(select 1 from public.expenses x where x.files @> jsonb_build_array(jsonb_build_object('path',objects.name)))));
create policy files_c on storage.objects for insert to authenticated with check (bucket_id='files' and private.may_upload(name));
-- 입금이 끝난 지출의 영수증은 올린 사람도 지우지 못한다
create policy files_d on storage.objects for delete to authenticated using (bucket_id='files' and split_part(name,'/',3)=(select auth.uid())::text
  and not exists(select 1 from public.expenses x where x.status=1 and x.files @> jsonb_build_array(jsonb_build_object('path',objects.name))));

-- ── 휴대폰 알림 ─────────────────────────────────────────────
-- 새 글 → outbox에 적고 push 함수를 부름 → 함수가 한 번만 꺼내 갈 수 있는 번호로 받을 사람과 내용을 읽어 보냄
create table private.settings(key text primary key, value text not null);
create table private.outbox(id uuid primary key default gen_random_uuid(), kind text not null, ref bigint not null, by_member uuid, created_at timestamptz not null default now());
create table private.push_subs(
  endpoint text primary key check (char_length(endpoint) < 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  member_id uuid not null references public.members on delete cascade, p256dh text not null check (char_length(p256dh) < 200), auth text not null check (char_length(auth) < 100), created_at timestamptz not null default now());
create index on private.push_subs(member_id);
alter table private.settings enable row level security; alter table private.outbox enable row level security; alter table private.push_subs enable row level security;

create function private.queue_push() returns trigger language plpgsql security definer set search_path='' as $$
declare v uuid; url text := (select value from private.settings where key='push_url');
begin
  if url is null or not exists(select 1 from private.push_subs) then return null; end if;
  delete from private.outbox where created_at < now()-interval '1 day';
  insert into private.outbox(kind,ref,by_member) values(tg_argv[0],new.id,auth.uid()) returning id into v;
  perform net.http_post(url:=url, body:=jsonb_build_object('id',v));
  return null;
end $$;
create trigger push after insert on public.room_posts for each row execute function private.queue_push('room');
create trigger push after insert on public.messages for each row execute function private.queue_push('task');
create trigger push after insert on public.report_comments for each row execute function private.queue_push('report');
create trigger push_new after insert on public.expenses for each row when (new.pay_by='transfer') execute function private.queue_push('spend');
create trigger push_paid after update of status on public.expenses for each row when (new.status is distinct from old.status) execute function private.queue_push('spend');
create trigger push_new after insert on public.tasks for each row execute function private.queue_push('assign');
create trigger push_assign after update of assignee on public.tasks for each row when (new.assignee is not null and new.assignee is distinct from old.assignee) execute function private.queue_push('assign');

create function public.take_push(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare o private.outbox; u record; ids uuid[] := '{}'; yes boolean; head text; txt text; link text; who text;
  p public.room_posts; x public.rooms; g public.messages; t public.tasks; c public.report_comments; q public.reports; e public.expenses; spot text;
begin
  delete from private.outbox where id=p_id returning * into o; if not found then return null; end if;
  select name into who from public.members where id=o.by_member;
  if o.kind='room' then
    select * into p from public.room_posts where id=o.ref; if not found or p.deleted then return null; end if;
    select * into x from public.rooms where id=p.room_id;
    head := case x.kind when 'dm' then who when 'store' then (select name from public.stores where id=x.store_id) when 'company' then (select name from public.companies where id=x.company_id)||' 본사' else x.name end;
    txt := case when x.kind='dm' then '' else who||': ' end||case when p.body<>'' then p.body when p.is_image then '사진을 보냈어요' else '파일을 보냈어요' end; link := 'chat/'||x.id;
  elsif o.kind='task' then
    select * into g from public.messages where id=o.ref; if not found then return null; end if;
    select * into t from public.tasks where id=g.task_id; head := t.title; txt := who||': '||g.body; link := 'task/'||t.id;
  elsif o.kind='assign' then
    select * into t from public.tasks where id=o.ref; if not found then return null; end if;
    head := case when t.assignee is null then '새 요청이 들어왔어요' else '새 업무를 맡았어요' end; txt := t.title; link := 'task/'||t.id;
  elsif o.kind='spend' then
    select * into e from public.expenses where id=o.ref; if not found then return null; end if;
    head := case when e.status=1 then '입금이 끝났어요' when e.status=2 then '지출을 다시 확인해 주세요' else '입금 요청이 왔어요' end;
    txt := e.payee||' '||to_char(e.amount,'FM999,999,999,999')||'원'||case when e.reply<>'' then ' · '||e.reply else '' end; link := 'spend/'||e.id;
  else
    select * into c from public.report_comments where id=o.ref; if not found then return null; end if;
    select * into q from public.reports where id=c.report_id; select name into spot from public.stores where id=q.store_id;
    head := coalesce(spot,(select name from public.members where id=q.author))||' '||to_char(q.day,'FMMM/FMDD')||' 보고'; txt := who||': '||c.body; link := 'reports/'||q.id;
  end if;
  -- 받을 사람마다 그 사람의 권한으로 볼 수 있는지 확인한다
  for u in select m.id, r.side, r.see_paid, r.see_company, r.see_design from public.members m join public.roles r on r.id=m.role_id
    where m.active and m.id is distinct from o.by_member and exists(select 1 from private.push_subs s where s.member_id=m.id) loop
    perform set_config('request.jwt.claims',jsonb_build_object('sub',u.id)::text,true);
    yes := case o.kind
      when 'room' then private.in_room(x.id) and not exists(select 1 from public.room_reads k where k.room_id=x.id and k.member_id=u.id and k.muted)
      when 'task' then private.in_channel(t.id,g.channel) and (u.id=t.assignee or u.id=t.created_by or u.side='store' or u.see_paid or (t.assignee is null and (u.see_company or u.see_design))
        or exists(select 1 from public.messages y where y.task_id=t.id and y.channel=g.channel and y.author=u.id))
      when 'assign' then u.id=t.assignee or (t.assignee is null and (u.see_company or u.see_design) and private.sees(t.id)
        and exists(select 1 from public.members m2 join public.roles r2 on r2.id=m2.role_id where m2.id=t.created_by and r2.side='store'))
      when 'spend' then case when e.status>0 then u.id=e.created_by else u.see_paid and private.sees_expense(e.company_id,e.store_id,e.created_by) end
      else private.sees_report(q.id) and (u.id=q.author or u.side='store' or exists(select 1 from public.report_comments y where y.report_id=q.id and y.author=u.id)) end;
    if yes then ids := ids||u.id; end if;
  end loop;
  perform set_config('request.jwt.claims','',true);
  return jsonb_build_object('title',head,'body',left(txt,120),'url',link,
    'subs',(select coalesce(jsonb_agg(jsonb_build_object('endpoint',endpoint,'keys',jsonb_build_object('p256dh',p256dh,'auth',auth))),'[]') from private.push_subs where member_id=any(ids)));
end $$;
-- 알림 열쇠는 함수가 처음 켜질 때 한 번 만들어 넣는다
create function public.push_keys(p_public text default null,p_private text default null) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_public is not null then insert into private.settings values('vapid',jsonb_build_object('publicKey',p_public,'privateKey',p_private)::text) on conflict do nothing; end if;
  return (select value::jsonb from private.settings where key='vapid');
end $$;
create function public.drop_push(p_endpoint text) returns void language sql security definer set search_path='' as $$ delete from private.push_subs where endpoint=p_endpoint $$;
create function public.save_push(p_endpoint text,p_p256dh text,p_auth text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from private.me()) then raise exception '권한이 없어요' using errcode='42501'; end if;
  insert into private.push_subs values(p_endpoint,auth.uid(),p_p256dh,p_auth) on conflict(endpoint) do update set member_id=auth.uid(),p256dh=excluded.p256dh,auth=excluded.auth;
end $$;
create function public.stop_push(p_endpoint text) returns void language sql security definer set search_path='' as $$ delete from private.push_subs where endpoint=p_endpoint and member_id=auth.uid() $$;

-- ── 실행 권한 ───────────────────────────────────────────────
revoke execute on function public.start_dm, public.create_room, public.add_to_room, public.leave_room, public.read_room, public.mute_room, public.unsend, public.room_people, public.read_task, public.report_day, public.room_summaries,
  public.take_push, public.push_keys, public.drop_push, public.save_push, public.stop_push from public, anon, authenticated;
grant execute on function public.start_dm, public.create_room, public.add_to_room, public.leave_room, public.read_room, public.mute_room, public.unsend, public.room_people, public.read_task, public.report_day, public.room_summaries,
  public.save_push, public.stop_push to authenticated;
grant execute on function public.take_push, public.push_keys, public.drop_push to service_role;
revoke execute on function private.room_has, private.in_room, private.my_rooms, private.opens_room, private.store_room, private.post_guard, private.sees_store_report, private.sees_report, private.report_guard, private.may_upload, private.may_post, private.files_ok, private.sees_expense, private.may_spend, private.expense_guard, private.queue_push from public, anon, authenticated;
grant execute on function private.in_room, private.my_rooms, private.sees_store_report, private.sees_report, private.may_upload, private.may_post, private.sees_expense, private.may_spend to authenticated;

alter publication supabase_realtime add table public.room_posts, public.report_comments, public.reports, public.expenses;
