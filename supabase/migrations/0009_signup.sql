-- 이메일로 가입 신청 → 관리자(매장 직원은 자기 매장 점주·점장도)가 확인하면 열린다.
-- 신청서에 적은 소속과 직급은 참고일 뿐이고, 권한은 확인하는 사람이 고른 값으로만 생긴다.
create table private.member_info(member_id uuid primary key references public.members on delete cascade, phone text not null default '' check (phone ~ '^(0\d{8,10})?$'), title text not null default '' check (char_length(title)<=20));
create table private.signups(
  user_id uuid primary key references auth.users on delete cascade, name text not null check (char_length(name) between 1 and 30), phone text not null check (phone ~ '^0\d{8,10}$'),
  company_id text not null references public.companies, store_id uuid references public.stores on delete cascade, role_id text not null references public.roles, title text not null default '' check (char_length(title)<=20), created_at timestamptz not null default now());
alter table private.member_info enable row level security; alter table private.signups enable row level security;

create function private.digits(p text) returns text language sql immutable set search_path='' as $$ select regexp_replace(coalesce(p,''),'\D','','g') $$;
create function private.phone(p text) returns text language plpgsql immutable set search_path='' as $$
declare v text := regexp_replace(private.digits(p),'^82','0');
begin if v !~ '^0\d{8,10}$' then raise exception '휴대폰 번호를 확인해 주세요'; end if; return v; end $$;

-- ── 가입 함수(service_role)만 부른다 ─────────────────────────
create function public.signup_options() returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('companies',(select jsonb_agg(jsonb_build_object('id',id,'name',name) order by sort) from public.companies),
  'stores',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'company_id',company_id) order by sort) from public.stores where active),
  'roles',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'side',side) order by side,rank) from public.roles)) $$;
create function public.start_signup(p_user uuid,p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare s text; st public.stores;
begin
  if (select count(*) from private.signups)>=200 or (select count(*) from private.signups where created_at>now()-interval '1 hour')>=30 then raise exception '지금은 신청이 많아요. 한 시간 뒤에 다시 해주세요'; end if;
  if char_length(trim(coalesce(p->>'name',''))) not between 1 and 30 then raise exception '이름을 적어주세요'; end if;
  select side into s from public.roles where id=p->>'role'; if s is null then raise exception '직급을 골라주세요'; end if;
  if s='store' then select * into st from public.stores where id=(p->>'store')::uuid and active; if not found then raise exception '매장을 골라주세요'; end if;
  elsif not exists(select 1 from public.companies where id=p->>'company') then raise exception '소속을 골라주세요'; end if;
  insert into private.signups(user_id,name,phone,company_id,store_id,role_id,title)
  values(p_user,trim(p->>'name'),private.phone(p->>'phone'),coalesce(st.company_id,p->>'company'),st.id,p->>'role',left(trim(coalesce(p->>'title','')),20));
end $$;
create function public.note_phone(p_user uuid,p_phone text) returns void language sql security definer set search_path='' as
$$ insert into private.member_info(member_id,phone) values(p_user,private.phone(p_phone)) on conflict(member_id) do update set phone=excluded.phone $$;

-- ── 신청 확인 ───────────────────────────────────────────────
create function private.judges_signup(p uuid) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from private.signups s where s.user_id=p and private.may_manage(s.role_id,case when s.store_id is null then '{}'::uuid[] else array[s.store_id] end)) $$;
create function public.my_signup() returns jsonb language sql stable security definer set search_path='' as
$$ select jsonb_build_object('name',s.name,'place',coalesce(t.name,c.name),'role',r.name) from private.signups s join public.roles r on r.id=s.role_id join public.companies c on c.id=s.company_id left join public.stores t on t.id=s.store_id where s.user_id=auth.uid() $$;
create function public.signups_waiting() returns table(user_id uuid,name text,email text,phone text,company_id text,store_id uuid,role_id text,title text,created_at timestamptz) language sql stable security definer set search_path='' as
$$ select s.user_id,s.name,u.email::text,s.phone,s.company_id,s.store_id,s.role_id,s.title,s.created_at from private.signups s join auth.users u on u.id=s.user_id where private.judges_signup(s.user_id) order by s.created_at $$;
create function public.approve_signup(p_user uuid,p_name text,p_role text,p_companies text[] default '{}',p_stores uuid[] default '{}',p_admin boolean default false) returns void language plpgsql security definer set search_path='' as $$
declare s text; q private.signups;
begin
  if not private.judges_signup(p_user) or not private.may_manage(p_role,p_stores) or (p_admin and not private.is_admin()) then raise exception '승인할 권한이 없어요' using errcode='42501'; end if;
  select side into strict s from public.roles where id=p_role;
  if s='store' and (cardinality(p_stores)=0 or p_admin) then raise exception '매장을 골라주세요'; end if;
  delete from private.signups where user_id=p_user returning * into q; if not found then raise exception '이미 처리한 신청이에요'; end if;
  insert into public.members(id,name,role_id,is_admin) values(p_user,trim(p_name),p_role,p_admin);
  insert into private.member_info values(p_user,q.phone,q.title);
  if s='hq' then insert into public.member_companies select p_user,unnest(p_companies); else insert into public.member_stores select p_user,unnest(p_stores); end if;
end $$;
-- 거절하면 신청서와 계정을 함께 지워 같은 이메일로 다시 신청할 수 있다
create function public.reject_signup(p_user uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.judges_signup(p_user) or exists(select 1 from public.members where id=p_user) then raise exception '거절할 권한이 없어요' using errcode='42501'; end if;
  delete from auth.users where id=p_user;
end $$;

-- ── 연락처: 본인, 대표·팀장, 관리자, 자기 매장 점주·점장만 ────
create function public.member_cards() returns table(member_id uuid,email text,phone text,title text) language sql stable security definer set search_path='' as $$
select m.id,case when u.email like '%.invalid' then '' else u.email::text end,coalesce(i.phone,''),coalesce(i.title,'') from public.members m join auth.users u on u.id=m.id left join private.member_info i on i.member_id=m.id
where exists(select 1 from private.me()) and (m.id=auth.uid() or private.has('see_all') or private.manages(m.id)) $$;
create function public.save_my_info(p_phone text,p_title text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from private.me()) then raise exception '권한이 없어요' using errcode='42501'; end if;
  insert into private.member_info values(auth.uid(),private.phone(p_phone),left(trim(p_title),20)) on conflict(member_id) do update set phone=excluded.phone,title=excluded.title;
end $$;

revoke execute on function private.digits, private.phone, private.judges_signup from public, anon, authenticated;
revoke execute on function public.signup_options, public.start_signup, public.note_phone, public.my_signup, public.signups_waiting, public.approve_signup, public.reject_signup, public.member_cards, public.save_my_info from public, anon, authenticated;
grant execute on function public.signup_options, public.start_signup, public.note_phone to service_role;
grant execute on function public.my_signup, public.signups_waiting, public.approve_signup, public.reject_signup, public.member_cards, public.save_my_info to authenticated;
