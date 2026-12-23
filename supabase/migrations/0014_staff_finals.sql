-- 직원 관리(입사·퇴사·휴가·특이사항), 직원 개인정보와 서류, 완성 이미지 공유와 출력·적용 확인

-- ── 누가 무엇을 보는지. 범위를 넓힐 때는 이 표시만 바꾼다 ──────────
alter table public.roles add column see_sick boolean not null default false,   -- 병가·특이사항·남은 휴가·서류를 냈는지
  add column see_private boolean not null default false;                        -- 주소·생년월일·계좌·서류 원본
update public.roles set see_sick=true where id in ('ceo','lead','manager','accountant'); update public.roles set see_private=true where id='accountant';

create function private.member_cos(p uuid) returns text[] language sql stable security definer set search_path='' as $$
select array(select company_id from public.member_companies where member_id=p union select s.company_id from public.member_stores a join public.stores s on s.id=a.store_id where a.member_id=p) $$;
-- 내가 맡은 사람인지: 대표·팀장은 모두, 본사는 담당 회사, 매장은 우리 매장의 아래 직급. 나 자신은 아니다. 관리자 표시는 보지 않는다
create function private.hr_reach(p uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m, public.members t join public.roles r on r.id=t.role_id where t.id=p and t.id<>m.id and ((m.r).see_all
  or ((m.r).side='hq' and (r.see_all or private.member_cos(p) && private.member_cos(m.id)))
  or ((m.r).side='store' and r.side='store' and r.rank>(m.r).rank and exists(select 1 from public.member_stores a join public.member_stores b on b.store_id=a.store_id where a.member_id=m.id and b.member_id=p)))) $$;
create function private.sees_sick(p uuid) returns boolean language sql stable security definer set search_path='' as $$ select private.has('see_sick') and private.hr_reach(p) $$;
create function private.sees_private(p uuid) returns boolean language sql stable security definer set search_path='' as $$ select private.has('see_private') and private.hr_reach(p) $$;
-- 같은 매장이나 같은 본사 회사 사람. 근속과 쉬는 날을 서로 본다
create function private.mates(p uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m, public.members t join public.roles r on r.id=t.role_id where t.id=p and (t.id=m.id or (m.r).see_all
  or ((m.r).side='store' and r.side='store' and exists(select 1 from public.member_stores a join public.member_stores b on b.store_id=a.store_id where a.member_id=m.id and b.member_id=p))
  or ((m.r).side='hq' and r.side='hq' and (r.see_all or private.member_cos(p) && private.member_cos(m.id))))) $$;
-- 휴가를 승인하는 사람: 그 매장 점장. 점장 자신, 점주, 본사, 점장이 없는 매장은 대표·팀장. 대표의 휴가는 다른 대표만
create function private.leave_bosses(p uuid) returns uuid[] language sql stable security definer set search_path='' as $$
with t as (select m.id,r.side,r.rank,r.can_approve from public.members m join public.roles r on r.id=m.role_id where m.id=p),
 b as (select m.id from t, public.members m join public.roles r on r.id=m.role_id where t.side='store' and m.active and m.id<>p and r.can_staff and r.rank<t.rank
   and exists(select 1 from public.member_stores x join public.member_stores y on y.store_id=x.store_id where x.member_id=m.id and y.member_id=p))
select coalesce((select array_agg(id) from b),(select array_agg(m.id) from t, public.members m join public.roles r on r.id=m.role_id where m.active and m.id<>p and r.see_all and (r.can_approve or not t.can_approve)),'{}') $$;
create function private.hr_write(p uuid) returns boolean language sql stable security definer set search_path='' as
$$ select private.on_duty() and (auth.uid()=any(private.leave_bosses(p)) or private.sees_private(p)) $$;
create function private.no_rrn(p text) returns boolean language sql immutable set search_path='' as $$ select p !~ '\d{6}\s*[-–]\s*[1-8]\d{6}' and p !~ '(^|\D)\d{6}[1-8]\d{6}(\D|$)' $$;

-- ── 입사·퇴사와 휴가 ─────────────────────────────────────────
create table private.staff(member_id uuid primary key references public.members on delete cascade, hired date check (hired between '1980-01-01' and '2100-01-01'), left_on date, check (left_on is null or hired is null or left_on>=hired),
  leave_mode text not null default 'law' check (leave_mode in ('law','none','fix')), leave_fix numeric(5,1) check (leave_fix between 0 and 60), fixed_at date, check (leave_mode<>'fix' or leave_fix is not null),
  updated_by uuid references public.members, updated_at timestamptz not null default now());
create table private.leaves(id bigint generated always as identity primary key, member_id uuid not null references public.members on delete cascade,
  kind text not null check (kind in ('annual','monthly','sick','absent','etc')), from_day date not null, to_day date not null, days numeric(5,1) not null, reason text not null default '' check (char_length(reason)<=500 and private.no_rrn(reason)),
  status smallint not null default 1 check (status in (0,1,2)), answer text not null default '' check (char_length(answer)<=500), asked_by uuid not null references public.members, created_at timestamptz not null default now(), decided_by uuid references public.members, decided_at timestamptz,
  check (to_day between from_day and from_day+366), check (days>0 and days*2=trunc(days*2) and days<=to_day-from_day+1));
create index on private.leaves(member_id,from_day);
create table private.staff_notes(id bigint generated always as identity primary key, member_id uuid not null references public.members on delete cascade, body text not null check (char_length(body) between 1 and 2000 and private.no_rrn(body)), author uuid not null references public.members, created_at timestamptz not null default now());
create index on private.staff_notes(member_id);
alter table private.staff enable row level security; alter table private.leaves enable row level security; alter table private.staff_notes enable row level security;

-- 근로기준법 제60조: 1년이 안 됐으면 한 달 개근마다 1일(최대 11일), 1년부터 15일, 3년부터 2년마다 1일을 더해 25일까지. 입사일 기준.
-- 결근이 있는 달은 개근이 아니므로 뺀다. 1년 80% 출근 여부, 5인 미만 매장, 짧게 일하는 사람은 경리가 직접 정한다
create function private.leave_law(p_member uuid,p_hired date,p_on date,out from_day date,out till date,out total numeric) language plpgsql stable security definer set search_path='' as $$
declare n int;
begin
  if p_hired is null or p_on<p_hired then return; end if;
  n := extract(year from age(p_on,p_hired))::int; if (p_hired+make_interval(years=>n+1))::date<=p_on then n := n+1; end if;
  from_day := (p_hired+make_interval(years=>n))::date; till := (p_hired+make_interval(years=>n+1))::date-1;
  if n>0 then total := least(25,15+(n-1)/2); return; end if;
  select count(*) into total from generate_series(1,11) k where (p_hired+make_interval(months=>k))::date<=p_on
    and not exists(select 1 from private.leaves l where l.member_id=p_member and l.kind='absent' and l.status=1 and l.from_day<(p_hired+make_interval(months=>k))::date and l.to_day>=(p_hired+make_interval(months=>k-1))::date);
end $$;
-- 퇴사 처리: 점장은 자기 매장 직원만, 대표·팀장과 계정 관리자는 나머지. 대표는 대표만
create function private.may_leave(p uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m, public.members t join public.roles r on r.id=t.role_id where t.id=p and t.id<>m.id and (((m.r).can_staff and private.manages(p)) or (((m.r).see_all or m.is_admin) and ((m.r).can_approve or not r.can_approve)))) $$;

create function public.save_staff(p_member uuid,p_hired date) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.hr_write(p_member) then raise exception '입사일을 적을 권한이 없어요' using errcode='42501'; end if;
  if p_hired>(now() at time zone 'Asia/Seoul')::date+90 then raise exception '입사일을 확인해 주세요'; end if;
  insert into private.staff(member_id,hired,updated_by) values(p_member,p_hired,auth.uid()) on conflict(member_id) do update set hired=excluded.hired,updated_by=excluded.updated_by,updated_at=now();
end $$;
-- 법 기준과 다르게 볼 때 경리가 정한다: 연차 없음(none), 직접 정한 개수(fix)
create function public.save_leave_rule(p_member uuid,p_mode text,p_fix numeric) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.sees_private(p_member) then raise exception '휴가 개수는 담당 경리만 고칠 수 있어요' using errcode='42501'; end if;
  insert into private.staff(member_id,leave_mode,leave_fix,fixed_at,updated_by) values(p_member,p_mode,case when p_mode='fix' then p_fix end,(now() at time zone 'Asia/Seoul')::date,auth.uid())
    on conflict(member_id) do update set leave_mode=excluded.leave_mode,leave_fix=excluded.leave_fix,fixed_at=excluded.fixed_at,updated_by=excluded.updated_by,updated_at=now();
end $$;
-- 퇴사일부터 로그인할 수 없다. 기록은 남는다. 날짜를 비우면 퇴사를 취소한다
create function public.set_left(p_member uuid,p_day date) returns void language plpgsql security definer set search_path='' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; v_old date;
begin
  if not private.may_leave(p_member) then raise exception '퇴사 처리할 권한이 없어요' using errcode='42501'; end if;
  if p_day not between v_today-400 and v_today+400 then raise exception '퇴사일을 확인해 주세요'; end if;
  select left_on into v_old from private.staff where member_id=p_member;
  insert into private.staff(member_id,left_on,updated_by) values(p_member,p_day,auth.uid()) on conflict(member_id) do update set left_on=excluded.left_on,updated_by=excluded.updated_by,updated_at=now();
  if p_day<=v_today then update public.members set active=false where id=p_member and active; elsif v_old<=v_today then update public.members set active=true where id=p_member and not active; end if;
end $$;
create function private.close_left() returns void language sql security definer set search_path='' as $$
update public.members m set active=false from private.staff s where s.member_id=m.id and m.active and s.left_on<=(now() at time zone 'Asia/Seoul')::date $$;
select cron.schedule('staff-left','1 15 * * *',$$select private.close_left()$$);
-- 이용 정지를 풀면 지난 퇴사일도 지운다. 안 그러면 다음 날 다시 막힌다
create function private.came_back() returns trigger language plpgsql security definer set search_path='' as $$
begin update private.staff set left_on=null where member_id=new.id and left_on<=(now() at time zone 'Asia/Seoul')::date; return null; end $$;
create trigger came_back after update of active on public.members for each row when (new.active and not old.active) execute function private.came_back();

create function private.leave_line(l private.leaves) returns text language sql stable set search_path='' as $$
select to_char(l.from_day,'FMMM/FMDD')||case when l.to_day>l.from_day then '~'||to_char(l.to_day,'FMMM/FMDD') else '' end||' '||case l.kind when 'annual' then '연차' when 'monthly' then '월차' when 'sick' then '병가' when 'absent' then '결근' else '휴가' end||case when l.days=0.5 then ' 반차' else '' end $$;
-- 본인이 쓰면 신청, 점장·대표·팀장·경리가 맡은 사람 것을 쓰면 바로 기록
create function public.save_leave(p_member uuid,p_kind text,p_from date,p_to date,p_days numeric,p_reason text) returns bigint language plpgsql security definer set search_path='' as $$
declare l private.leaves; me uuid := auth.uid(); bosses uuid[];
begin
  if not private.on_duty() then raise exception '로그인이 필요해요' using errcode='42501'; end if;
  if p_member<>me and not private.hr_write(p_member) then raise exception '이 직원의 휴가를 적을 권한이 없어요' using errcode='42501'; end if;
  if p_member=me and p_kind='absent' then raise exception '결근은 점장이 적어요'; end if;
  perform 1 from public.members where id=p_member for update;
  if exists(select 1 from private.leaves x where x.member_id=p_member and x.status<2 and x.from_day<=p_to and x.to_day>=p_from) then raise exception '그날은 이미 적은 휴가가 있어요'; end if;
  bosses := private.leave_bosses(p_member);
  insert into private.leaves(member_id,kind,from_day,to_day,days,reason,status,asked_by,decided_by,decided_at)
    select p_member,p_kind,p_from,p_to,p_days,trim(p_reason),case when x then 0 else 1 end,me,case when x then null else me end,case when x then null else now() end from (select p_member=me and cardinality(bosses)>0 and not private.has('can_approve') x) y returning * into l;
  if l.status=0 then perform private.notify(bosses,'휴가 신청: '||private.who(p_member,null),private.leave_line(l),'leave');
  elsif p_member<>me and l.kind<>'absent' then perform private.notify(array[p_member],'쉬는 날이 적혔어요',private.leave_line(l),'leave'); end if;
  return l.id;
end $$;
create function public.decide_leave(p_id bigint,p_ok boolean,p_answer text default '') returns void language plpgsql security definer set search_path='' as $$
declare l private.leaves;
begin
  select * into l from private.leaves where id=p_id for update;
  if l.id is null or not private.on_duty() or not auth.uid()=any(private.leave_bosses(l.member_id)) then raise exception '이 휴가를 승인할 권한이 없어요' using errcode='42501'; end if;
  if l.status<>0 then raise exception '이미 답한 신청이에요'; end if;
  if not p_ok and trim(coalesce(p_answer,''))='' then raise exception '반려하는 이유를 적어주세요'; end if;
  update private.leaves set status=case when p_ok then 1 else 2 end,answer=trim(coalesce(p_answer,'')),decided_by=auth.uid(),decided_at=now() where id=p_id;
  perform private.notify(array[l.member_id],case when p_ok then '휴가가 승인됐어요' else '휴가가 반려됐어요' end,private.leave_line(l)||case when trim(coalesce(p_answer,''))<>'' then E'\n'||trim(p_answer) else '' end,'leave');
end $$;
-- 답을 기다리는 신청은 본인이, 적힌 휴가는 점장·대표·팀장·경리가 지운다
create function public.drop_leave(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
begin
  delete from private.leaves l where l.id=p_id and private.on_duty() and ((l.member_id=auth.uid() and l.status=0) or (l.member_id<>auth.uid() and private.hr_write(l.member_id)));
  if not found then raise exception '답을 받은 휴가는 승인한 사람만 지울 수 있어요' using errcode='42501'; end if;
end $$;
-- 동료에게는 종류와 사유 없이 '쉬는 날'만. 병가만 따로 가리면 오히려 드러나므로 모두 같게 보인다
create function public.leave_list(p_from date,p_to date,p_member uuid default null) returns table(id bigint,member_id uuid,kind text,from_day date,to_day date,days numeric,reason text,status smallint,answer text,asked_by uuid,created_at timestamptz,decided_by uuid,may_decide boolean,may_drop boolean) language sql stable security definer set search_path='' as $$
select l.id,l.member_id,case when k.full_ then l.kind else 'off' end,l.from_day,l.to_day,l.days,case when k.full_ then l.reason else '' end,l.status,case when k.full_ then l.answer else '' end,case when k.full_ then l.asked_by end,case when k.full_ then l.created_at end,case when k.full_ then l.decided_by end,
  l.status=0 and auth.uid()=any(k.b),(l.member_id=auth.uid() and l.status=0) or (l.member_id<>auth.uid() and private.hr_write(l.member_id))
from private.leaves l cross join lateral (select private.leave_bosses(l.member_id) b,l.member_id=auth.uid() or private.sees_sick(l.member_id) or private.hr_write(l.member_id) full_) k
where private.on_duty() and (p_member is null or l.member_id=p_member) and ((l.from_day<=p_to and l.to_day>=p_from) or (l.status=0 and auth.uid()=any(k.b))) and (k.full_ or (l.status=1 and l.kind<>'absent' and private.mates(l.member_id))) order by l.from_day desc,l.id desc $$;

-- 특이사항: 본인에게는 보이지 않는다
create function public.staff_notes(p_member uuid) returns table(id bigint,body text,author uuid,created_at timestamptz) language sql stable security definer set search_path='' as
$$ select n.id,n.body,n.author,n.created_at from private.staff_notes n where n.member_id=p_member and private.sees_sick(p_member) order by n.id desc $$;
create function public.add_staff_note(p_member uuid,p_body text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.sees_sick(p_member) then raise exception '특이사항을 적을 권한이 없어요' using errcode='42501'; end if;
  insert into private.staff_notes(member_id,body,author) values(p_member,trim(p_body),auth.uid());
end $$;
create function public.drop_staff_note(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
begin delete from private.staff_notes n where n.id=p_id and n.author=auth.uid() and private.sees_sick(n.member_id); if not found then raise exception '내가 쓴 것만 지울 수 있어요' using errcode='42501'; end if; end $$;

-- ── 개인정보와 서류: 담당 경리와 본인만. 주민등록번호 칸은 두지 않는다 ─────
create table private.staff_private(member_id uuid primary key references public.members on delete cascade, address text not null default '' check (char_length(address)<=200 and private.no_rrn(address)), birth date, bank text not null default '' check (char_length(bank)<=30),
  account text not null default '' check (account ~ '^[0-9-]{0,30}$'), holder text not null default '' check (char_length(holder)<=30 and private.no_rrn(holder)), updated_by uuid references public.members, updated_at timestamptz not null default now());
create table private.staff_docs(id bigint generated always as identity primary key, member_id uuid not null references public.members on delete cascade, kind text not null check (kind in ('contract','health','bank','etc')), path text not null unique, name text not null check (char_length(name) between 1 and 200 and private.no_rrn(name)), uploaded_by uuid not null references public.members, created_at timestamptz not null default now());
create index on private.staff_docs(member_id);
-- 누가 언제 무엇을 열거나 내려받았는지. 지워지지 않는다
create table private.hr_log(id bigint generated always as identity primary key, member_id uuid not null references public.members on delete cascade, by_member uuid not null references public.members, act text not null check (act in ('info','save','open','add','drop','excel')), what text not null default '', path text, at timestamptz not null default now());
create index on private.hr_log(member_id,at); create index on private.hr_log(path) where path is not null;
alter table private.staff_private enable row level security; alter table private.staff_docs enable row level security; alter table private.hr_log enable row level security;
create function private.mine_or_private(p uuid) returns boolean language sql stable security definer set search_path='' as $$ select private.on_duty() and (p=auth.uid() or private.sees_private(p)) $$;

create function public.staff_private(p_members uuid[],p_excel boolean default false) returns table(member_id uuid,address text,birth date,bank text,account text,holder text) language plpgsql security definer set search_path='' as $$
begin
  if coalesce(cardinality(p_members),0)=0 or exists(select 1 from unnest(p_members) x where not private.mine_or_private(x)) then raise exception '직원 개인정보는 담당 경리와 본인만 볼 수 있어요' using errcode='42501'; end if;
  insert into private.hr_log(member_id,by_member,act) select distinct x,auth.uid(),case when p_excel then 'excel' else 'info' end from unnest(p_members) x where p_excel or x<>auth.uid();
  return query select m.id,coalesce(p.address,''),p.birth,coalesce(p.bank,''),coalesce(p.account,''),coalesce(p.holder,'') from public.members m left join private.staff_private p on p.member_id=m.id where m.id=any(p_members);
end $$;
create function public.save_staff_private(p_member uuid,p_address text,p_birth date,p_bank text,p_account text,p_holder text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.mine_or_private(p_member) then raise exception '직원 개인정보는 담당 경리와 본인만 적을 수 있어요' using errcode='42501'; end if;
  if not (private.no_rrn(p_address) and private.no_rrn(p_holder) and p_account !~ '^\d{6}-[1-8]\d{6}$') then raise exception '주민등록번호는 적지 말아 주세요'; end if;
  insert into private.staff_private values(p_member,trim(p_address),p_birth,trim(p_bank),trim(p_account),trim(p_holder),auth.uid(),now()) on conflict(member_id) do update set address=excluded.address,birth=excluded.birth,bank=excluded.bank,account=excluded.account,holder=excluded.holder,updated_by=excluded.updated_by,updated_at=now();
  insert into private.hr_log(member_id,by_member,act) values(p_member,auth.uid(),'save');
end $$;
-- 본인은 잘못 올린 서류를 하루 안에만 지운다. 그 뒤로는 경리가 지운다
create function private.may_drop_doc(d private.staff_docs) returns boolean language sql stable security definer set search_path='' as $$ select private.sees_private(d.member_id) or (d.member_id=auth.uid() and d.uploaded_by=auth.uid() and d.created_at>now()-interval '1 day' and private.on_duty()) $$;
create function public.staff_docs(p_member uuid) returns table(id bigint,kind text,name text,uploaded_by uuid,created_at timestamptz,may_drop boolean) language sql stable security definer set search_path='' as $$
select d.id,d.kind,d.name,d.uploaded_by,d.created_at,private.may_drop_doc(d) from private.staff_docs d where d.member_id=p_member and private.mine_or_private(p_member) order by d.kind,d.id desc $$;
create function public.add_staff_doc(p_member uuid,p_kind text,p_path text,p_name text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.may_put_doc(p_path) or split_part(p_path,'/',1)<>p_member::text then raise exception '서류를 올릴 권한이 없어요' using errcode='42501'; end if;
  if not private.no_rrn(p_name) then raise exception '파일 이름에 주민등록번호가 있어요. 이름을 바꿔 주세요'; end if;
  insert into private.staff_docs(member_id,kind,path,name,uploaded_by) values(p_member,p_kind,p_path,p_name,auth.uid());
  insert into private.hr_log(member_id,by_member,act,what) values(p_member,auth.uid(),'add',p_kind);
end $$;
-- 서류는 여기서 기록을 남긴 뒤 2분 동안만 열린다. 파일 저장소도 이 기록을 확인한다
create function public.open_staff_doc(p_id bigint,p_drop boolean default false) returns text language plpgsql security definer set search_path='' as $$
declare d private.staff_docs;
begin
  select * into d from private.staff_docs where id=p_id;
  if d.id is null or not private.mine_or_private(d.member_id) or (p_drop and not private.may_drop_doc(d)) then raise exception '이 서류를 열 권한이 없어요' using errcode='42501'; end if;
  insert into private.hr_log(member_id,by_member,act,what,path) values(d.member_id,auth.uid(),case when p_drop then 'drop' else 'open' end,d.kind,d.path);
  return d.path;
end $$;
create function public.drop_staff_doc(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
declare d private.staff_docs;
begin
  select * into d from private.staff_docs where id=p_id;
  if d.id is null or not private.may_drop_doc(d) then raise exception '서류를 지울 권한이 없어요' using errcode='42501'; end if;
  delete from private.staff_docs where id=p_id;
end $$;
-- 열어본 기록은 본인, 담당 경리, 대표·팀장이 본다. 내용은 들어 있지 않다
create function public.hr_log(p_member uuid) returns table(by_member uuid,act text,what text,at timestamptz) language sql stable security definer set search_path='' as
$$ select l.by_member,l.act,l.what,l.at from private.hr_log l where l.member_id=p_member and (private.mine_or_private(p_member) or private.has('see_all')) order by l.id desc limit 200 $$;

-- 보이는 만큼만 채워서 준다. 동료에게는 입사일만, 맡은 사람에게는 휴가 개수와 서류를 냈는지까지
create function public.staff_list() returns table(member_id uuid,hired date,left_on date,mode text,total numeric,used numeric,waiting numeric,from_day date,till date,recheck boolean,docs text[],notes int,may_see boolean,may_write boolean,may_private boolean,may_leave boolean) language sql stable security definer set search_path='' as $$
with d as (select (now() at time zone 'Asia/Seoul')::date t),
 v as (select m.id,m.id=auth.uid() me,private.sees_sick(m.id) sick,private.hr_write(m.id) wr,private.sees_private(m.id) pr,private.may_leave(m.id) lv from public.members m where private.mates(m.id) or private.hr_reach(m.id) or private.may_leave(m.id))
select v.id,s.hired,case when v.sick or v.wr or v.lv then s.left_on end,case when v.me or v.sick or v.wr then coalesce(s.leave_mode,'law') end,
  case when v.me or v.sick or v.wr then case s.leave_mode when 'none' then 0 when 'fix' then s.leave_fix else w.total end end,
  case when v.me or v.sick or v.wr then coalesce(u.used,0) end,case when v.me or v.sick or v.wr then coalesce(u.waiting,0) end,
  case when v.me or v.sick or v.wr then w.from_day end,case when v.me or v.sick or v.wr then w.till end,(v.sick or v.wr) and s.leave_mode='fix' and s.fixed_at<w.from_day,
  case when v.me or v.sick then array(select distinct x.kind from private.staff_docs x where x.member_id=v.id order by 1) end,case when v.sick then (select count(*)::int from private.staff_notes x where x.member_id=v.id) end,v.sick,v.wr,v.pr,v.lv
from d,v left join private.staff s on s.member_id=v.id left join lateral private.leave_law(v.id,s.hired,least(d.t,coalesce(s.left_on,d.t))) w on true
left join lateral (select sum(l.days) filter (where l.status=1) used,sum(l.days) filter (where l.status=0) waiting from private.leaves l where l.member_id=v.id and l.kind in ('annual','monthly') and (w.from_day is null or l.from_day between w.from_day and w.till)) u on true $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('hr','hr',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']);
create function private.may_put_doc(p text) returns boolean language plpgsql stable security definer set search_path='' as $$
declare a text[] := string_to_array(p,'/');
begin return coalesce(array_length(a,1)=3 and a[1] ~ '^[0-9a-f-]{36}$' and a[2]=auth.uid()::text and a[3] ~ '^[0-9a-f-]{36}\.[a-z]{3,4}$' and private.mine_or_private(a[1]::uuid),false); end $$;
create function private.may_open_doc(p text) returns boolean language sql stable security definer set search_path='' as $$
select (private.may_put_doc(p) and not exists(select 1 from private.staff_docs d where d.path=p)) or exists(select 1 from private.hr_log l where l.path=p and l.by_member=auth.uid() and l.at>now()-interval '2 minutes' and private.mine_or_private(l.member_id)) $$;
create function private.may_erase_doc(p text) returns boolean language sql stable security definer set search_path='' as $$
select (private.may_put_doc(p) and not exists(select 1 from private.staff_docs d where d.path=p)) or exists(select 1 from private.staff_docs d where d.path=p and private.may_drop_doc(d)) $$;
create policy hr_r on storage.objects for select to authenticated using (bucket_id='hr' and private.may_open_doc(name));
create policy hr_c on storage.objects for insert to authenticated with check (bucket_id='hr' and private.may_put_doc(name));
create policy hr_d on storage.objects for delete to authenticated using (bucket_id='hr' and private.may_erase_doc(name));

-- ── 완성 이미지 공유 → 출력 → 매장 적용 ─────────────────────────
create table public.finals(id bigint generated always as identity primary key, store_id uuid not null references public.stores, make text not null check (char_length(make) between 1 and 40), title text not null check (char_length(title) between 1 and 80), memo text not null default '' check (char_length(memo)<=2000),
  task_id bigint references public.tasks on delete set null, bucket text not null check (bucket in ('designs','finals')), path text not null, preview text, name text not null check (char_length(name) between 1 and 200), size bigint, link text not null default '' check (link='' or (link ~ '^https?://' and char_length(link)<=2000)),
  print boolean not null default true, created_by uuid not null references public.members, created_at timestamptz not null default now(), printed_by uuid references public.members, printed_at timestamptz, applied_by uuid references public.members, applied_at timestamptz, photo text);
create index on public.finals(store_id); create index on public.finals(path);
create table public.final_people(final_id bigint references public.finals on delete cascade, member_id uuid references public.members on delete cascade, seen_at timestamptz, ok_at timestamptz, primary key(final_id,member_id));
create index on public.final_people(member_id);
create table public.final_notes(id bigint generated always as identity primary key, final_id bigint not null references public.finals on delete cascade, author uuid not null references public.members, body text not null check (char_length(body) between 1 and 2000), created_at timestamptz not null default now());
create index on public.final_notes(final_id);
-- 만든 사람, 공유받은 사람, 대표·팀장만
create function private.sees_final(p bigint) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m, public.finals f where f.id=p and ((m.r).see_all or f.created_by=m.id or exists(select 1 from public.final_people x where x.final_id=f.id and x.member_id=m.id))) $$;
alter table public.finals enable row level security; alter table public.final_people enable row level security; alter table public.final_notes enable row level security;
revoke all on public.finals, public.final_people, public.final_notes from anon, authenticated; grant select on public.finals, public.final_people, public.final_notes to authenticated;
create policy r on public.finals for select to authenticated using (private.sees_final(id)); create policy r on public.final_people for select to authenticated using (private.sees_final(final_id)); create policy r on public.final_notes for select to authenticated using (private.sees_final(final_id));

insert into storage.buckets(id,name,public,file_size_limit) values('finals','finals',false,52428800);
create function private.has_final(p_bucket text,p text) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.finals f where ((f.bucket=p_bucket and f.path=p) or (p_bucket='finals' and (f.preview=p or f.photo=p))) and private.sees_final(f.id)) $$;
create function private.final_loose(p text) returns boolean language sql stable security definer set search_path='' as $$
select split_part(p,'/',1)=auth.uid()::text and private.on_duty() and not exists(select 1 from public.finals f where (f.bucket='finals' and f.path=p) or f.preview=p or f.photo=p) $$;
create policy finals_r on storage.objects for select to authenticated using ((bucket_id='finals' and (private.final_loose(name) or private.has_final('finals',name))) or (bucket_id='designs' and private.has_final('designs',name)));
create policy finals_c on storage.objects for insert to authenticated with check (bucket_id='finals' and split_part(name,'/',1)=(select auth.uid())::text and split_part(name,'/',3)='' and private.on_duty()
  and (private.has('can_draw') or exists(select 1 from public.final_people x where x.member_id=(select auth.uid()))));
create policy finals_d on storage.objects for delete to authenticated using (bucket_id='finals' and private.final_loose(name));

-- 고를 수 있는 사람: 그 매장 회사를 맡은 마케터와 그 매장 점주·점장·매니저·캡틴
create function private.final_targets(p_store uuid) returns table(member_id uuid,store_side boolean,preset boolean) language sql stable security definer set search_path='' as $$
select m.id,r.side='store',r.can_staff from public.members m join public.roles r on r.id=m.role_id where m.active and m.id<>auth.uid() and ((r.see_company and exists(select 1 from public.member_companies c join public.stores s on s.company_id=c.company_id where c.member_id=m.id and s.id=p_store))
  or (r.side='store' and r.can_report and exists(select 1 from public.member_stores a where a.member_id=m.id and a.store_id=p_store))) $$;
create function private.may_share(p_store uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m, public.stores s where s.id=p_store and s.active and (m.r).can_draw and private.covers(m.id,s.company_id,false)) $$;
create function public.final_targets(p_store uuid) returns table(member_id uuid,store_side boolean,preset boolean) language sql stable security definer set search_path='' as $$ select t.* from private.final_targets(p_store) t where private.may_share(p_store) $$;
create function public.share_final(p jsonb,p_people uuid[]) returns bigint language plpgsql security definer set search_path='' as $$
declare f public.finals; me uuid := auth.uid();
begin
  f := jsonb_populate_record(null::public.finals,p);
  if not coalesce(private.may_share(f.store_id),false) then raise exception '담당 매장의 완성 이미지만 공유할 수 있어요' using errcode='42501'; end if;
  if coalesce(cardinality(p_people),0)=0 then raise exception '받을 사람을 한 명 이상 골라주세요'; end if;
  if exists(select 1 from unnest(p_people) x where x not in (select member_id from private.final_targets(f.store_id))) then raise exception '이 매장의 담당 마케터와 매장 사람에게만 공유할 수 있어요' using errcode='42501'; end if;
  if f.bucket='designs' then
    if not exists(select 1 from public.design_versions v join public.tasks t on t.id=v.task_id where v.path=f.path and v.task_id=f.task_id and t.store_id=f.store_id and private.sees(t.id)) then raise exception '이 매장의 시안만 고를 수 있어요' using errcode='42501'; end if;
  elsif not private.final_loose(f.path) or (f.preview is not null and not private.final_loose(f.preview)) then raise exception '내가 올린 파일만 공유할 수 있어요' using errcode='42501'; end if;
  insert into public.finals(store_id,make,title,memo,task_id,bucket,path,preview,name,size,link,print,created_by) values(f.store_id,trim(f.make),trim(f.title),trim(coalesce(f.memo,'')),case when f.bucket='designs' then f.task_id end,f.bucket,f.path,f.preview,f.name,f.size,trim(coalesce(f.link,'')),coalesce(f.print,true),me) returning * into f;
  insert into public.final_people(final_id,member_id) select f.id,x from (select distinct unnest(p_people) x) y;
  perform private.notify(p_people,'완성 이미지: '||f.title,(select name from public.stores where id=f.store_id)||' · '||f.make||' · '||private.who(me,null),'design/f'||f.id);
  return f.id;
end $$;
create function private.final_others(p bigint) returns uuid[] language sql stable security definer set search_path='' as $$
select coalesce(array_agg(x),'{}') from (select created_by x from public.finals where id=p union select member_id from public.final_people where final_id=p) y where x<>auth.uid() $$;
-- 열면 본 것으로, 확인을 누르면 확인한 것으로
create function public.see_final(p_id bigint,p_ok boolean default false) returns void language sql security definer set search_path='' as $$
update public.final_people set seen_at=coalesce(seen_at,now()),ok_at=case when p_ok then coalesce(ok_at,now()) else ok_at end where final_id=p_id and member_id=auth.uid() and private.on_duty() and (seen_at is null or (p_ok and ok_at is null)) $$;
create function public.say_final(p_id bigint,p_body text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.sees_final(p_id) then raise exception '이 이미지를 볼 권한이 없어요' using errcode='42501'; end if;
  insert into public.final_notes(final_id,author,body) values(p_id,auth.uid(),trim(p_body)); perform public.see_final(p_id);
  perform private.notify(private.final_others(p_id),'답장: '||(select title from public.finals where id=p_id),private.who(auth.uid(),null)||': '||trim(p_body),'design/f'||p_id);
end $$;
-- 출력과 적용은 공유받은 매장 사람이 누른다. 0 출력 전으로, 1 출력 완료, 2 매장 적용 완료
create function public.step_final(p_id bigint,p_step int,p_photo text default null) returns void language plpgsql security definer set search_path='' as $$
declare f public.finals; me uuid := auth.uid(); v_done boolean;
begin
  select * into f from public.finals where id=p_id for update;
  if f.id is null or not private.on_duty() or not exists(select 1 from public.final_people x join public.members m on m.id=x.member_id join public.roles r on r.id=m.role_id where x.final_id=p_id and x.member_id=me and r.side='store') then raise exception '공유받은 매장 사람만 표시할 수 있어요' using errcode='42501'; end if;
  if p_step not in (0,1,2) or (p_step=1 and not f.print) then raise exception '단계를 확인해 주세요'; end if;
  if p_photo is not null and (p_step<>2 or not private.final_loose(p_photo)) then raise exception '내가 올린 사진만 붙일 수 있어요' using errcode='42501'; end if;
  v_done := f.applied_at is not null;
  update public.finals set printed_at=case when p_step=0 or not print then null else coalesce(printed_at,now()) end,printed_by=case when p_step=0 or not print then null else coalesce(printed_by,me) end,
    applied_at=case when p_step=2 then coalesce(applied_at,now()) end,applied_by=case when p_step=2 then coalesce(applied_by,me) end,photo=case when p_step=2 then coalesce(p_photo,photo) end where id=p_id;
  perform public.see_final(p_id,true);
  if p_step=2 and not v_done then perform private.notify(private.final_others(p_id),'매장 적용 완료: '||f.title,private.who(me,f.store_id),'design/f'||p_id); end if;
end $$;
create function public.drop_final(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
begin delete from public.finals f where f.id=p_id and private.on_duty() and (f.created_by=auth.uid() or private.has('see_all')); if not found then raise exception '공유한 사람과 대표·팀장만 지울 수 있어요' using errcode='42501'; end if; end $$;
-- 공유한 지 3일이 지나도 적용 전이면 매장에 알리고, 그 뒤로 3일마다 다시 알린다
create function private.remind_finals(p_day date) returns void language plpgsql security definer set search_path='' as $$
declare f public.finals; n int;
begin
  for f in select * from public.finals where applied_at is null loop
    n := p_day-(f.created_at at time zone 'Asia/Seoul')::date; if n<3 or n>30 or n%3<>0 then continue; end if;
    perform private.notify((select coalesce(array_agg(x.member_id),'{}') from public.final_people x join public.members m on m.id=x.member_id join public.roles r on r.id=m.role_id where x.final_id=f.id and m.active and r.side='store'),
      '아직 매장에 적용 전이에요: '||f.title,'공유받은 지 '||n||'일 됐어요. '||case when f.print and f.printed_at is null then '출력하셨으면 출력 완료를 눌러주세요.' else '적용하셨으면 매장 적용 완료를 눌러주세요.' end,'design/f'||f.id);
  end loop;
end $$;
select cron.schedule('finals-late','0 1 * * *',$$select private.remind_finals((now() at time zone 'Asia/Seoul')::date)$$);

do $do$ declare x text; begin
  foreach x in array array['member_cos','hr_reach','sees_sick','sees_private','mates','leave_bosses','hr_write','no_rrn','leave_law','may_leave','close_left','came_back','leave_line','mine_or_private','may_drop_doc','has_final','final_loose','may_put_doc','may_open_doc','may_erase_doc','sees_final','final_targets','may_share','final_others','remind_finals'] loop
    execute format('revoke execute on function private.%I from public, anon, authenticated',x); end loop;
  foreach x in array array['has_final','final_loose','may_put_doc','may_open_doc','may_erase_doc','sees_final'] loop execute format('grant execute on function private.%I to authenticated',x); end loop;
  foreach x in array array['staff_list','save_staff','save_leave_rule','set_left','save_leave','decide_leave','drop_leave','leave_list','staff_notes','add_staff_note','drop_staff_note','staff_private','save_staff_private','staff_docs','add_staff_doc','open_staff_doc','drop_staff_doc','hr_log','final_targets','share_final','see_final','say_final','step_final','drop_final'] loop
    execute format('revoke execute on function public.%I from public, anon',x); execute format('grant execute on function public.%I to authenticated',x); end loop;
end $do$;
alter publication supabase_realtime add table public.finals, public.final_notes, public.final_people;

-- 직원 관리와 출퇴근에서 누가 어느 매장·회사인지 보여야 한다. 관리하는 사람과 함께 일하는 사람까지만
grant execute on function private.hr_reach, private.mates to authenticated;
drop policy r on public.member_stores; create policy r on public.member_stores for select to authenticated using (member_id=(select auth.uid()) or (select private.is_admin()) or private.hr_reach(member_id) or private.mates(member_id));
drop policy r on public.member_companies; create policy r on public.member_companies for select to authenticated using (member_id=(select auth.uid()) or (select private.is_admin()) or private.hr_reach(member_id) or private.mates(member_id));

