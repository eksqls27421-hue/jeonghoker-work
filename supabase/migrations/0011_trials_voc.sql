-- ── 리뷰 VOC 아래 글: 대표·팀장과 그 매장 점주·점장이 의견과 조치를 적는다. 정리본이 없는 날에도 쓸 수 있다 ──
create table public.voc_posts(
  id bigint generated always as identity primary key, store_id uuid not null references public.stores, day date not null, kind text not null check (kind in ('voice','action')),
  author uuid not null references public.members, body text not null check (char_length(body) between 1 and 4000), created_at timestamptz not null default now(), edited_at timestamptz);
create index on public.voc_posts(day,store_id);
create function private.writes_voc(p_store uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m where (m.r).see_all or ((m.r).can_invite_store and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=p_store))) $$;
alter table public.voc_posts enable row level security;
revoke all on public.voc_posts from anon, authenticated; grant select on public.voc_posts to authenticated;
create policy r on public.voc_posts for select to authenticated using (private.sees_board(store_id,'voc'));

-- ── 받을 사람과 내용을 미리 정해 둔 알림 ─────────────────────
alter table private.outbox add column note jsonb;
create function private.notify(p_ids uuid[],p_title text,p_body text,p_url text) returns void language plpgsql security definer set search_path='' as $$
declare v uuid; url text := (select value from private.settings where key='push_url');
begin
  if url is null or not exists(select 1 from private.push_subs where member_id=any(p_ids)) then return; end if;
  insert into private.outbox(kind,ref,by_member,note) values('ready',0,auth.uid(),jsonb_build_object('ids',to_jsonb(p_ids),'title',left(p_title,80),'body',left(p_body,400),'url',p_url)) returning id into v;
  perform net.http_post(url:=url, body:=jsonb_build_object('id',v));
end $$;
alter function public.take_push(uuid) rename to take_push_change; alter function public.take_push_change(uuid) set schema private;
create function public.take_push(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare o private.outbox;
begin
  delete from private.outbox where id=p_id and kind='ready' returning * into o; if not found then return private.take_push_change(p_id); end if;
  return (o.note-'ids')||jsonb_build_object('subs',(select coalesce(jsonb_agg(jsonb_build_object('endpoint',s.endpoint,'keys',jsonb_build_object('p256dh',s.p256dh,'auth',s.auth))),'[]') from private.push_subs s join public.members m on m.id=s.member_id and m.active where o.note->'ids' ? s.member_id::text));
end $$;
revoke execute on function private.notify, private.take_push_change(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.take_push(uuid) from public, anon, authenticated; grant execute on function public.take_push(uuid) to service_role;

create function public.save_voc(p_id bigint,p_store uuid,p_day date,p_kind text,p_body text) returns void language plpgsql security definer set search_path='' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; st public.stores;
begin
  if p_id is not null then
    update public.voc_posts set kind=p_kind,body=trim(p_body),edited_at=now() where id=p_id and author=auth.uid() and private.writes_voc(store_id);
    if not found then raise exception '내가 쓴 글만 고칠 수 있어요' using errcode='42501'; end if; return;
  end if;
  if not private.writes_voc(p_store) then raise exception 'VOC 글은 대표·팀장과 그 매장 점주·점장이 써요' using errcode='42501'; end if;
  if p_day not between v_today-400 and v_today then raise exception '날짜를 확인해 주세요'; end if;
  insert into public.voc_posts(store_id,day,kind,author,body) values(p_store,p_day,p_kind,auth.uid(),trim(p_body));
  select * into st from public.stores where id=p_store;
  -- 대표·팀장, 담당 마케터, 그 매장 점주·점장·매니저에게 (쓴 사람 빼고)
  perform private.notify((select coalesce(array_agg(m.id),'{}') from public.members m join public.roles r on r.id=m.role_id where m.active and m.id<>auth.uid() and (r.see_all
    or (r.see_company and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=st.company_id)) or (r.can_report and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=p_store)))),
    st.name||' VOC '||case p_kind when 'action' then '조치' else '의견' end,(select name from public.members where id=auth.uid())||': '||trim(p_body),'shops/voc-'||p_day);
end $$;
create function public.drop_voc(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
begin
  delete from public.voc_posts where id=p_id and author=auth.uid(); if not found then raise exception '내가 쓴 글만 지울 수 있어요' using errcode='42501'; end if;
end $$;

-- ── 체험단 시트: 구글 시트 주인의 앱스 스크립트가 읽어서 보내 준다. 시트는 비공개 그대로이고 여기서는 고치지 않는다 ──
create table public.trial_lists(
  id text primary key, name text not null, kind text not null check (kind in ('trial','wanghong')), company_id text not null references public.companies, store_id uuid references public.stores,
  active boolean not null default true, goal text not null default '', offer text not null default '', url text not null default '', sort int not null default 0, synced_at timestamptz);
create table public.trial_visits(
  list_id text not null references public.trial_lists on delete cascade, key text not null, no int, name text not null, followers text not null default '', visit_at timestamptz, offer text not null default '', people text not null default '',
  note text not null default '', state text not null check (state in ('wait','done','noshow','cancel')), post_url text not null default '', review_url text not null default '', primary key(list_id,key));
create index on public.trial_visits(visit_at);
create function private.sees_trial(p_company text,p_store uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m where (m.r).see_all or ((m.r).see_company and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=p_company))
  or ((m.r).side='store' and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=p_store))) $$;
alter table public.trial_lists enable row level security; alter table public.trial_visits enable row level security;
revoke all on public.trial_lists, public.trial_visits from anon, authenticated; grant select on public.trial_lists, public.trial_visits to authenticated;
create policy r on public.trial_lists for select to authenticated using (private.sees_trial(company_id,store_id));
create policy r on public.trial_visits for select to authenticated using (exists(select 1 from public.trial_lists l where l.id=list_id));
grant execute on function private.sees_trial to authenticated;

create function public.trial_summary() returns table(id text,name text,kind text,company_id text,store_id uuid,active boolean,goal text,offer text,url text,synced_at timestamptz,booked bigint,visited bigint,posted bigint,noshow bigint,next_at timestamptz) language sql stable set search_path='' as $$
select l.id,l.name,l.kind,l.company_id,l.store_id,l.active,l.goal,l.offer,l.url,l.synced_at,count(*) filter (where v.state<>'cancel'),count(*) filter (where v.state='done'),count(*) filter (where v.post_url<>''),count(*) filter (where v.state='noshow'),min(v.visit_at) filter (where v.state='wait' and v.visit_at>now())
from public.trial_lists l left join public.trial_visits v on v.list_id=l.id group by l.id order by l.active desc,l.sort $$;

-- 관리자가 연결 열쇠를 만든다. 새로 만들면 예전 열쇠는 못 쓴다. 열쇠는 이때 한 번만 보인다
create function public.trial_setup(p_master text default null,p_bot text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare k text;
begin
  if not private.is_admin() then raise exception '관리자만 연결할 수 있어요' using errcode='42501'; end if;
  if coalesce(p_master,'')<>'' then insert into private.settings values('trial_master',p_master) on conflict(key) do update set value=excluded.value; end if;
  if coalesce(p_bot,'')<>'' then insert into private.settings values('trial_bot',p_bot) on conflict(key) do update set value=excluded.value; end if;
  if (select count(*) from private.settings where key in ('trial_master','trial_bot'))<2 then return jsonb_build_object('need',true); end if;
  k := private.new_code()||private.new_code();
  insert into private.settings values('trial_key',private.hash(k)) on conflict(key) do update set value=excluded.value;
  return jsonb_build_object('key',k,'master',(select value from private.settings where key='trial_master'),'bot',(select value from private.settings where key='trial_bot'));
end $$;

create function private.trial_people(l public.trial_lists,p_all boolean) returns uuid[] language sql stable security definer set search_path='' as $$
select coalesce(array_agg(m.id),'{}') from public.members m join public.roles r on r.id=m.role_id where m.active and ((r.see_company and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=l.company_id))
  or (r.side='store' and (p_all or r.chat_st) and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=l.store_id))) $$;
create function private.trial_line(p_at timestamptz,p_name text,p_people text) returns text language sql immutable set search_path='' as
$$ select concat_ws(' ',to_char(p_at at time zone 'Asia/Seoul','FMMM/FMDD HH24:MI'),p_name,nullif(p_people,'')) $$;

-- 스크립트만 부른다(열쇠로 확인). 목록마다 지난번과 견줘 바뀐 것만 알린다. 처음 받은 목록은 알리지 않는다
create function public.push_trials(p_key text,p_lists jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e jsonb; l public.trial_lists; had boolean; st public.stores; bad text[] := '{}'; ids text[] := '{}'; n int; a text[]; c text[]; x text[]; i int := 0; v_now timestamp := now() at time zone 'Asia/Seoul'; word text;
begin
  if private.hash(coalesce(p_key,'')) is distinct from (select value from private.settings where key='trial_key') then raise exception '연결 열쇠가 맞지 않아요' using errcode='42501'; end if;
  if jsonb_typeof(p_lists) is distinct from 'array' or jsonb_array_length(p_lists) not between 1 and 300 or pg_column_size(p_lists)>5000000 then raise exception '내용이 비었거나 너무 커요'; end if;
  perform pg_advisory_xact_lock(hashtext('push_trials'));
  for e in select * from jsonb_array_elements(p_lists) loop
    i := i+1; ids := ids||(e->>'id');
    begin
      -- 목록 이름이 매장 이름으로 시작하면 그 매장, 아니면 위펀 거래처
      select s.* into st from public.stores s where starts_with(replace(e->>'name',' ',''),replace(s.name,' ','')) order by char_length(s.name) desc limit 1;
      select synced_at is not null into had from public.trial_lists where id=e->>'id'; had := coalesce(had,false);
      insert into public.trial_lists(id,name,kind,company_id,store_id,active,goal,offer,url,sort) values(e->>'id',left(e->>'name',80),e->>'kind',coalesce(st.company_id,'wefun'),st.id,(e->>'active')::boolean,left(coalesce(e->>'goal',''),80),left(coalesce(e->>'offer',''),500),case when e->>'url' ~ '^https://docs\.google\.com/' then left(e->>'url',300) else '' end,i)
        on conflict(id) do update set name=excluded.name,kind=excluded.kind,company_id=excluded.company_id,store_id=excluded.store_id,active=excluded.active,goal=excluded.goal,offer=case when e ? 'rows' then excluded.offer else public.trial_lists.offer end,url=excluded.url,sort=excluded.sort returning * into l;
      if jsonb_typeof(e->'rows') is distinct from 'array' then continue; end if;   -- 이번에 읽지 않은 목록
      select count(*) into n from public.trial_visits where list_id=l.id;
      if jsonb_array_length(e->'rows')=0 and n>2 then raise exception '예약이 모두 사라져 보여 반영하지 않았어요'; end if;
      create temp table if not exists got(like public.trial_visits) on commit drop; truncate pg_temp.got;
      insert into pg_temp.got select l.id,r.key,r.no,left(r.name,80),left(coalesce(r.followers,''),20),r.visit_at,left(coalesce(r.offer,''),300),left(coalesce(r.people,''),20),left(coalesce(r.note,''),500),r.state,
        case when r.post_url ~ '^https://' then left(r.post_url,300) else '' end,case when r.review_url ~ '^https://' then left(r.review_url,300) else '' end
        from jsonb_to_recordset(e->'rows') r(key text,no int,name text,followers text,visit_at timestamptz,offer text,people text,note text,state text,post_url text,review_url text);
      if had and l.active then
        select coalesce(array_agg(private.trial_line(g.visit_at,g.name,g.people) order by g.visit_at),'{}') into a from pg_temp.got g left join public.trial_visits o on o.list_id=l.id and o.key=g.key where g.state='wait' and g.visit_at>now() and (o.key is null or o.state='cancel');
        select coalesce(array_agg(private.trial_line(g.visit_at,g.name,g.people)||case when o.visit_at is distinct from g.visit_at then ' (전: '||coalesce(to_char(o.visit_at at time zone 'Asia/Seoul','FMMM/FMDD HH24:MI'),'미정')||')' else ' (전: '||o.people||')' end order by g.visit_at),'{}') into c
          from pg_temp.got g join public.trial_visits o on o.list_id=l.id and o.key=g.key and o.state<>'cancel' where g.state='wait' and g.visit_at>now() and (o.visit_at,o.people) is distinct from (g.visit_at,g.people);
        select coalesce(array_agg(private.trial_line(o.visit_at,o.name,o.people) order by o.visit_at),'{}') into x from public.trial_visits o left join pg_temp.got g on g.key=o.key where o.list_id=l.id and o.state='wait' and o.visit_at>now() and (g.key is null or g.state='cancel');
        if cardinality(a)+cardinality(c)+cardinality(x)>0 then
          word := case l.kind when 'wanghong' then '왕홍' else '체험단' end;
          perform private.notify(private.trial_people(l,false),l.name||' '||word||' '||concat_ws(', ','새 예약 '||nullif(cardinality(a),0),'변경 '||nullif(cardinality(c),0),'취소 '||nullif(cardinality(x),0)),
            concat_ws(E'\n','새 예약: '||nullif(array_to_string(a,', '),''),'변경: '||nullif(array_to_string(c,', '),''),'취소: '||nullif(array_to_string(x,', '),'')),'calendar/trials');
        end if;
      end if;
      delete from public.trial_visits o where o.list_id=l.id and not exists(select 1 from pg_temp.got g where g.key=o.key);
      insert into public.trial_visits select * from pg_temp.got on conflict(list_id,key) do update set no=excluded.no,name=excluded.name,followers=excluded.followers,visit_at=excluded.visit_at,offer=excluded.offer,people=excluded.people,note=excluded.note,state=excluded.state,post_url=excluded.post_url,review_url=excluded.review_url;
      update public.trial_lists set synced_at=now() where id=l.id;
    exception when others then bad := bad||(coalesce(e->>'name','')||': '||sqlerrm); end;
  end loop;
  update public.trial_lists set active=false where active and id<>all(ids);   -- 시트 목록에서 빠진 것
  -- 방문 당일 안내: 오전 10시가 지난 첫 번째 연결 때 한 번
  if extract(hour from v_now) between 10 and 20 and coalesce((select value from private.settings where key='trial_day'),'')<>v_now::date::text then
    insert into private.settings values('trial_day',v_now::date::text) on conflict(key) do update set value=excluded.value;
    for l in select * from public.trial_lists where active loop
      select coalesce(array_agg(concat_ws(' ',to_char(visit_at at time zone 'Asia/Seoul','HH24:MI'),name,nullif(people,'')) order by visit_at),'{}') into a from public.trial_visits where list_id=l.id and state='wait' and visit_at>now() and (visit_at at time zone 'Asia/Seoul')::date=v_now::date;
      if cardinality(a)>0 then perform private.notify(private.trial_people(l,true),'오늘 '||l.name||' '||case l.kind when 'wanghong' then '왕홍' else '체험단' end||' '||cardinality(a)||'팀 방문',array_to_string(a,E'\n'),'calendar/trials'); end if;
    end loop;
  end if;
  return jsonb_build_object('lists',i,'bad',to_jsonb(bad));
end $$;
-- ── 수집기: 정해진 컴퓨터가 모은 예약·리뷰를 여기로 보낸다. 사람이 고친 것은 지킨다 ──
-- auto = 수집기가 넣고 아무도 손대지 않은 것. 사람이 저장하면 표시가 사라진다
create function private.mark_auto() returns trigger language plpgsql set search_path='' as $$ begin if auth.uid() is not null then new.data := new.data-'auto'; end if; return new; end $$;
create trigger mark_auto before insert or update on public.boards for each row execute function private.mark_auto();
create function public.collect_setup() returns text language plpgsql security definer set search_path='' as $$
declare k text := private.new_code()||private.new_code();
begin
  if not private.is_admin() then raise exception '관리자만 연결할 수 있어요' using errcode='42501'; end if;
  insert into private.settings values('collect_key',private.hash(k)),('collect_owner',auth.uid()::text) on conflict(key) do update set value=excluded.value;
  return k;
end $$;
-- 한 건 = {store, day, kind: book|voc, data, quiet}. quiet면 알리지 않는다. 알림은 그 매장 그 날짜에 한 번만
create function public.push_boards(p_key text,p_items jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e jsonb; st public.stores; was public.boards; v_owner uuid; v_today date := (now() at time zone 'Asia/Seoul')::date; v_day date; v jsonb; l jsonb; bad text[] := '{}'; n int := 0; ids uuid[];
begin
  if private.hash(coalesce(p_key,'')) is distinct from (select value from private.settings where key='collect_key') then raise exception '연결 열쇠가 맞지 않아요' using errcode='42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception '내용이 비었거나 너무 커요'; end if;
  select value::uuid into v_owner from private.settings where key='collect_owner';
  perform pg_advisory_xact_lock(hashtext('push_boards'));
  for e in select * from jsonb_array_elements(p_items) loop
    begin
      select * into st from public.stores where replace(name,' ','')=replace(e->>'store',' ',''); if not found then raise exception '없는 매장이에요'; end if;
      v_day := (e->>'day')::date; v := e->'data'; l := case e->>'kind' when 'book' then v->'rows' when 'voc' then v->'list' end;
      if v_day is null or v_day not between v_today-60 and v_today+60 or jsonb_typeof(l) is distinct from 'array' then raise exception '날짜나 내용이 맞지 않아요'; end if;
      select * into was from public.boards where store_id=st.id and day=v_day and kind=e->>'kind';
      if found and not was.data ? 'auto' then
        -- 예약: 손으로 더한 팀(hand)은 남긴다. 리뷰: 사람이 고친 목록은 두고 정리와 답글 수만 새로 한다
        v := case when was.kind='book' then v||jsonb_build_object('rows',l||coalesce((select jsonb_agg(x) from jsonb_array_elements(was.data->'rows') x where x ? 'hand'),'[]')) else was.data||(v-'list') end;
      else v := v||'{"auto":true}'; end if;
      insert into public.boards(store_id,day,kind,data,updated_by) values(st.id,v_day,e->>'kind',v,v_owner) on conflict(store_id,day,kind) do update set data=excluded.data,updated_by=excluded.updated_by,updated_at=now();
      n := n+1;
      if not coalesce((e->>'quiet')::boolean,false) and v_day>=v_today-3 and not exists(select 1 from private.told where store_id=st.id and day=v_day and kind=e->>'kind') then
        insert into private.told values(st.id,v_day,e->>'kind');
        select coalesce(array_agg(m.id),'{}') into ids from public.members m join public.roles r on r.id=m.role_id where m.active and ((r.see_company and not r.see_all and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=st.company_id))
          or (r.see_all and e->>'kind'='voc') or (r.side='store' and r.chat_st and (e->>'kind'='book' or r.can_report) and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=st.id)));
        if e->>'kind'='book' then perform private.notify(ids,st.name||' 예약 '||jsonb_array_length(v->'rows')||'팀',(select coalesce(sum((x->>'p')::int),0) from jsonb_array_elements(v->'rows') x)||'명 · 눌러서 시간대와 요청을 확인하세요','shops/book-'||v_day);
        else perform private.notify(ids,st.name||' 리뷰 '||jsonb_array_length(v->'list')||'건',coalesce(nullif(v#>>'{sum,summary}',''),'미흡 '||(select count(*) from jsonb_array_elements(v->'list') x where x->>'bad'='true')||'건 · 눌러서 정리본을 확인하세요'),'shops/voc-'||v_day); end if;
      end if;
    exception when others then bad := bad||(coalesce(e->>'store','')||': '||sqlerrm); end;
  end loop;
  -- 손님 정보는 30일이 지나면 지운다(사람이 저장하지 않아도)
  update public.boards b set data=jsonb_set(b.data,'{rows}',(select coalesce(jsonb_agg(x-'n'-'tel'-'q'),'[]') from jsonb_array_elements(b.data->'rows') x))||'{"cleared":true}'
    where b.kind='book' and b.day<v_today-30 and not b.data ? 'cleared' and jsonb_typeof(b.data->'rows')='array';
  delete from private.told where day<v_today-60;
  insert into private.settings values('collect_at',now()::text) on conflict(key) do update set value=excluded.value;
  return jsonb_build_object('saved',n,'bad',to_jsonb(bad));
end $$;
create table private.told(store_id uuid not null references public.stores on delete cascade, day date not null, kind text not null, primary key(store_id,day,kind));
alter table private.told enable row level security;

-- 수집 컴퓨터의 매장별 로그인 상태. 아이디나 비밀번호는 받지 않는다. 풀리면 한 번 알린다
create table public.site_logins(store_id uuid not null references public.stores on delete cascade, site text not null check (site in ('naver','catch','google','delivery','blog')), ok boolean not null, checked_at timestamptz not null default now(), primary key(store_id,site));
alter table public.site_logins enable row level security;
revoke all on public.site_logins from anon, authenticated; grant select on public.site_logins to authenticated;
create policy r on public.site_logins for select to authenticated using (exists(select 1 from private.me() m where (m.r).see_all or ((m.r).see_company and exists(select 1 from public.member_companies c join public.stores s on s.company_id=c.company_id where c.member_id=m.id and s.id=store_id))));
create function public.push_logins(p_key text,p_items jsonb) returns int language plpgsql security definer set search_path='' as $$
declare e record; n int := 0; had boolean;
begin
  if private.hash(coalesce(p_key,'')) is distinct from (select value from private.settings where key='collect_key') then raise exception '연결 열쇠가 맞지 않아요' using errcode='42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 200 then raise exception '내용이 비었거나 너무 커요'; end if;
  for e in select s.id,s.name,s.company_id,x.site,x.ok from jsonb_to_recordset(p_items) x(store text,site text,ok boolean) join public.stores s on replace(s.name,' ','')=replace(x.store,' ','') where x.ok is not null loop
    select ok into had from public.site_logins where store_id=e.id and site=e.site;
    insert into public.site_logins values(e.id,e.site,e.ok,now()) on conflict(store_id,site) do update set ok=excluded.ok,checked_at=now();
    n := n+1;
    if not e.ok and coalesce(had,true) then perform private.notify((select coalesce(array_agg(m.id),'{}') from public.members m join public.roles r on r.id=m.role_id where m.active and r.see_company and not r.see_all and not r.see_paid and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=e.company_id)),
      e.name||' '||case e.site when 'naver' then '네이버' when 'catch' then '캐치테이블' when 'google' then '구글' when 'blog' then '블로그' else '배달앱' end||' 로그인 필요','수집 컴퓨터의 전용 크롬 창에서 다시 로그인해 주세요','shops'); end if;
  end loop;
  return n;
end $$;

-- 관리자 화면: 마지막으로 받은 시각
create function public.sheet_status() returns jsonb language sql stable security definer set search_path='' as $$
select case when private.is_admin() then jsonb_build_object('key',exists(select 1 from private.settings where key='trial_key'),'ready',(select count(*) from private.settings where key in ('trial_master','trial_bot'))=2,
  'trials',(select max(synced_at) from public.trial_lists),'lists',(select count(*) from public.trial_lists where active),'collect',exists(select 1 from private.settings where key='collect_key'),'boards',(select value from private.settings where key='collect_at')) end $$;

revoke execute on function private.writes_voc, private.trial_people, private.trial_line, private.mark_auto from public, anon, authenticated;
revoke execute on function private.sees_trial from public, anon;
revoke execute on function public.save_voc, public.drop_voc, public.trial_summary, public.trial_setup, public.sheet_status, public.push_trials, public.collect_setup, public.push_boards, public.push_logins from public, anon, authenticated;
grant execute on function public.save_voc, public.drop_voc, public.trial_summary, public.trial_setup, public.sheet_status, public.collect_setup to authenticated;
grant execute on function public.push_trials, public.push_boards, public.push_logins to anon;
