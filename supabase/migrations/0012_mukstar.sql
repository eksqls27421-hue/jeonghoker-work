-- 먹스타 일정 시트도 체험단과 같은 길로 받는다. link = 계정 주소. 비용은 받지 않는다
alter table public.trial_lists drop constraint trial_lists_kind_check, add constraint trial_lists_kind_check check (kind in ('trial','wanghong','mukstar'));
alter table public.trial_visits add column link text not null default '';
create function private.trial_word(k text) returns text language sql immutable set search_path='' as $$ select case k when 'wanghong' then '왕홍' when 'mukstar' then '먹스타' else '체험단' end $$;
revoke execute on function private.trial_word from public, anon, authenticated;

create or replace function public.push_trials(p_key text,p_lists jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e jsonb; l public.trial_lists; had boolean; st public.stores; bad text[] := '{}'; ids text[] := '{}'; n int; a text[]; c text[]; x text[]; i int := 0; v_now timestamp := now() at time zone 'Asia/Seoul';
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
        case when r.post_url ~ '^https://' then left(r.post_url,300) else '' end,case when r.review_url ~ '^https://' then left(r.review_url,300) else '' end,case when r.link ~ '^https://' then left(r.link,300) else '' end
        from jsonb_to_recordset(e->'rows') r(key text,no int,name text,followers text,visit_at timestamptz,offer text,people text,note text,state text,post_url text,review_url text,link text);
      if had and l.active then
        select coalesce(array_agg(private.trial_line(g.visit_at,g.name,g.people) order by g.visit_at),'{}') into a from pg_temp.got g left join public.trial_visits o on o.list_id=l.id and o.key=g.key where g.state='wait' and g.visit_at>now() and (o.key is null or o.state='cancel');
        select coalesce(array_agg(private.trial_line(g.visit_at,g.name,g.people)||case when o.visit_at is distinct from g.visit_at then ' (전: '||coalesce(to_char(o.visit_at at time zone 'Asia/Seoul','FMMM/FMDD HH24:MI'),'미정')||')' else ' (전: '||o.people||')' end order by g.visit_at),'{}') into c
          from pg_temp.got g join public.trial_visits o on o.list_id=l.id and o.key=g.key and o.state<>'cancel' where g.state='wait' and g.visit_at>now() and (o.visit_at,o.people) is distinct from (g.visit_at,g.people);
        select coalesce(array_agg(private.trial_line(o.visit_at,o.name,o.people) order by o.visit_at),'{}') into x from public.trial_visits o left join pg_temp.got g on g.key=o.key where o.list_id=l.id and o.state='wait' and o.visit_at>now() and (g.key is null or g.state='cancel');
        if cardinality(a)+cardinality(c)+cardinality(x)>0 then
          perform private.notify(private.trial_people(l,false),l.name||' '||private.trial_word(l.kind)||' '||concat_ws(', ','새 예약 '||nullif(cardinality(a),0),'변경 '||nullif(cardinality(c),0),'취소 '||nullif(cardinality(x),0)),
            concat_ws(E'\n','새 예약: '||nullif(array_to_string(a,', '),''),'변경: '||nullif(array_to_string(c,', '),''),'취소: '||nullif(array_to_string(x,', '),'')),'calendar/trials');
        end if;
      end if;
      delete from public.trial_visits o where o.list_id=l.id and not exists(select 1 from pg_temp.got g where g.key=o.key);
      insert into public.trial_visits select * from pg_temp.got on conflict(list_id,key) do update set no=excluded.no,name=excluded.name,followers=excluded.followers,visit_at=excluded.visit_at,offer=excluded.offer,people=excluded.people,note=excluded.note,state=excluded.state,post_url=excluded.post_url,review_url=excluded.review_url,link=excluded.link;
      update public.trial_lists set synced_at=now() where id=l.id;
    exception when others then bad := bad||(coalesce(e->>'name','')||': '||sqlerrm); end;
  end loop;
  update public.trial_lists set active=false where active and id<>all(ids);   -- 시트 목록에서 빠진 것
  -- 방문 당일 안내: 오전 10시가 지난 첫 번째 연결 때 한 번. 일반 체험단은 보내지 않는다
  if extract(hour from v_now) between 10 and 20 and coalesce((select value from private.settings where key='trial_day'),'')<>v_now::date::text then
    insert into private.settings values('trial_day',v_now::date::text) on conflict(key) do update set value=excluded.value;
    for l in select * from public.trial_lists where active and kind<>'trial' loop
      select coalesce(array_agg(concat_ws(' ',to_char(visit_at at time zone 'Asia/Seoul','HH24:MI'),name,nullif(people,''),case when l.kind='mukstar' and offer<>'' then '('||offer||')' end) order by visit_at),'{}') into a from public.trial_visits where list_id=l.id and state='wait' and visit_at>now() and (visit_at at time zone 'Asia/Seoul')::date=v_now::date;
      if cardinality(a)>0 then perform private.notify(private.trial_people(l,true),'오늘 '||l.name||' '||private.trial_word(l.kind)||' '||cardinality(a)||'팀 방문',array_to_string(a,E'\n'),'calendar/trials'); end if;
    end loop;
  end if;
  return jsonb_build_object('lists',i,'bad',to_jsonb(bad));
end $$;

drop function public.trial_setup(text,text);
create function public.trial_setup(p_master text default null,p_bot text default null,p_muk text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare k text;
begin
  if not private.is_admin() then raise exception '관리자만 연결할 수 있어요' using errcode='42501'; end if;
  if coalesce(p_master,'')<>'' then insert into private.settings values('trial_master',p_master) on conflict(key) do update set value=excluded.value; end if;
  if coalesce(p_bot,'')<>'' then insert into private.settings values('trial_bot',p_bot) on conflict(key) do update set value=excluded.value; end if;
  if coalesce(p_muk,'')<>'' then insert into private.settings values('trial_muk',p_muk) on conflict(key) do update set value=excluded.value; end if;
  if (select count(*) from private.settings where key in ('trial_master','trial_bot'))<2 then return jsonb_build_object('need',true); end if;
  k := private.new_code()||private.new_code();
  insert into private.settings values('trial_key',private.hash(k)) on conflict(key) do update set value=excluded.value;
  return jsonb_build_object('key',k,'master',(select value from private.settings where key='trial_master'),'bot',(select value from private.settings where key='trial_bot'),'muk',coalesce((select value from private.settings where key='trial_muk'),''));
end $$;
revoke execute on function public.trial_setup from public, anon, authenticated; grant execute on function public.trial_setup to authenticated;
