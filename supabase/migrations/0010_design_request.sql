-- 디자인 요청 양식(항목은 화면에서 정함)과 음식 사진 여러 장
alter table public.design_briefs add column form jsonb not null default '{}' check (jsonb_typeof(form)='object' and pg_column_size(form)<60000);
create table public.design_photos(
  id bigint generated always as identity primary key, task_id bigint not null references public.tasks on delete cascade, path text not null unique,
  slot text not null default 'food' check (slot in ('food','ref')), caption text not null default '' check (char_length(caption)<=200), added_by uuid not null default auth.uid() references public.members, created_at timestamptz not null default now());
create index on public.design_photos(task_id);
alter table public.design_photos enable row level security;
revoke all on public.design_photos from anon, authenticated;
grant select, delete on public.design_photos to authenticated; grant insert(task_id,path,slot,caption), update(caption) on public.design_photos to authenticated;

-- 파일 이름은 업무번호/p-올린사람-번호.jpg. 시안(업무번호/번호.jpg)과 섞이지 않는다
create function private.photo_mine(p text) returns boolean language sql stable set search_path='' as $$ select split_part(p,'/',2) like 'p-'||auth.uid()::text||'-%' $$;
create function private.adds_photo(p bigint) returns boolean language sql stable security definer set search_path='' as
$$ select private.has('can_art') and private.sees(p) and exists(select 1 from public.tasks t where t.id=p and t.kind='design' and t.status<3) $$;
create function private.photo_limit() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.tasks where id=new.task_id for update;
  if (select count(*) from public.design_photos where task_id=new.task_id)>=30 then raise exception '사진은 한 요청에 30장까지 올릴 수 있어요'; end if;
  return new;
end $$;
create trigger photo_limit before insert on public.design_photos for each row execute function private.photo_limit();
create policy r on public.design_photos for select to authenticated using ((select private.has('can_art')) and private.sees(task_id));
create policy c on public.design_photos for insert to authenticated with check (private.adds_photo(task_id) and private.path_task(path)=task_id and private.photo_mine(path));
create policy u on public.design_photos for update to authenticated using (added_by=(select auth.uid()) and private.adds_photo(task_id));
create policy d on public.design_photos for delete to authenticated using (private.adds_photo(task_id) and (added_by=(select auth.uid()) or private.writes_brief(task_id)));
create policy photos_c on storage.objects for insert to authenticated with check (bucket_id='designs' and private.photo_mine(name) and private.adds_photo(private.path_task(name)));
create policy photos_d on storage.objects for delete to authenticated using (bucket_id='designs' and split_part(name,'/',2) like 'p-%' and private.adds_photo(private.path_task(name)) and (private.photo_mine(name) or private.writes_brief(private.path_task(name))));
revoke execute on function private.photo_mine, private.adds_photo, private.photo_limit from public, anon, authenticated;
grant execute on function private.photo_mine, private.adds_photo to authenticated;

-- ── 메뉴 변경·매장 특이사항은 담당 디자이너와 마케터가 모두 알아야 한다 ─
create function private.is_change(p bigint) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.design_briefs b where b.task_id=p and b.form->>'type'='menu') $$;
-- 알아야 할 사람과 본 때 (안 봤으면 비어 있음). 업무를 볼 수 있는 사람만 부른다
create function public.change_seen(p_task bigint) returns table(member_id uuid,seen_at timestamptz) language plpgsql stable security definer set search_path='' as $$
begin
  if not private.has('can_art') or not private.sees(p_task) or not private.is_change(p_task) then return; end if;
  return query select m.id,coalesce(d.read_at,case when m.id=t.created_by then t.created_at end) from public.tasks t join public.members m on m.active join public.roles r on r.id=m.role_id and (r.see_company or r.see_design)
    join public.member_companies c on c.member_id=m.id and c.company_id=t.company_id left join public.message_reads d on d.task_id=t.id and d.member_id=m.id where t.id=p_task order by r.rank desc,m.name;
end $$;
-- 내가 아직 열어보지 않은 메뉴 변경 (디자인과 마케터만)
create function public.unseen_changes() returns setof bigint language sql stable security definer set search_path='' as $$
select t.id from public.tasks t join public.design_briefs b on b.task_id=t.id and b.form->>'type'='menu' where t.status<3 and t.created_by<>auth.uid() and (private.has('see_company') or private.has('see_design')) and private.sees(t.id)
  and not exists(select 1 from public.message_reads d where d.task_id=t.id and d.member_id=auth.uid()) $$;

create function private.queue_change() returns trigger language plpgsql security definer set search_path='' as $$
declare v uuid; url text := (select value from private.settings where key='push_url');
begin
  if url is null or not exists(select 1 from private.push_subs) then return null; end if;
  insert into private.outbox(kind,ref,by_member) values('change',new.task_id,auth.uid()) returning id into v;
  perform net.http_post(url:=url, body:=jsonb_build_object('id',v));
  return null;
end $$;
create trigger push_change after update of form on public.design_briefs for each row when (new.form->>'type'='menu' and old.form->>'type' is distinct from 'menu') execute function private.queue_change();
-- 메뉴 변경 알림만 여기서 고르고 나머지는 원래 함수에 맡긴다
alter function public.take_push(uuid) set schema private;
create function public.take_push(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare o private.outbox; t public.tasks; u uuid; ids uuid[] := '{}';
begin
  delete from private.outbox where id=p_id and kind='change' returning * into o; if not found then return private.take_push(p_id); end if;
  select * into t from public.tasks where id=o.ref; if not found then return null; end if;
  for u in select m.id from public.members m join public.roles r on r.id=m.role_id where m.active and (r.see_company or r.see_design) and m.id is distinct from o.by_member loop
    perform set_config('request.jwt.claims',jsonb_build_object('sub',u)::text,true);
    if private.sees(t.id) then ids := ids||u; end if;
  end loop;
  perform set_config('request.jwt.claims','',true);
  return jsonb_build_object('title','메뉴 변경·특이사항이 올라왔어요','body',left(concat_ws(' · ',(select name from public.stores where id=t.store_id),t.title),120),'url','task/'||t.id,
    'subs',(select coalesce(jsonb_agg(jsonb_build_object('endpoint',endpoint,'keys',jsonb_build_object('p256dh',p256dh,'auth',auth))),'[]') from private.push_subs where member_id=any(ids)));
end $$;
revoke execute on function private.is_change, private.queue_change, private.take_push(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.take_push(uuid), public.change_seen, public.unseen_changes from public, anon, authenticated;
grant execute on function public.take_push(uuid) to service_role; grant execute on function public.change_seen, public.unseen_changes to authenticated;
alter publication supabase_realtime add table public.design_briefs;

-- ── 메뉴 설명: 매장이 재료를 적고, 4개 언어 설명을 매장이 확인한다 ──
-- 확인한 순간의 내용을 함께 남겨, 그 뒤에 바뀌면 다시 확인해야 한다
create table private.menu_checks(task_id bigint primary key references public.tasks on delete cascade, member_id uuid not null references public.members, checked_at timestamptz not null default now(), items jsonb not null);
create table private.ai_uses(id bigint generated always as identity primary key, member_id uuid references public.members on delete set null, task_id bigint, created_at timestamptz not null default now());
create index on private.ai_uses(created_at);
alter table private.menu_checks enable row level security; alter table private.ai_uses enable row level security;
-- 매장 사람(알바·직원 빼고)과 요청을 쓸 수 있는 사람
create function private.of_store(p bigint) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from private.me() m, public.tasks t join public.member_stores s on s.store_id=t.store_id where t.id=p and s.member_id=m.id and (m.r).side='store' and (m.r).can_art) $$;
create function private.edits_menu(p bigint) returns boolean language sql stable security definer set search_path='' as $$
select private.is_change(p) and private.has('can_art') and private.sees(p) and exists(select 1 from public.tasks t where t.id=p and t.status<3) and (private.writes_brief(p) or private.of_store(p)) $$;
create function public.save_menu(p_task bigint,p_items jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.edits_menu(p_task) then raise exception '메뉴 설명을 고칠 권한이 없어요' using errcode='42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)>40 then raise exception '메뉴는 40개까지 적을 수 있어요'; end if;
  update public.design_briefs set form=form||jsonb_build_object('items',p_items) where task_id=p_task;
end $$;
create function public.menu_check(p_task bigint) returns table(member_id uuid,checked_at timestamptz,may boolean,fix boolean) language sql stable security definer set search_path='' as $$
select c.member_id,c.checked_at,private.of_store(p_task),private.edits_menu(p_task) from (select 1) x left join private.menu_checks c on c.task_id=p_task and c.items=(select b.form->'items' from public.design_briefs b where b.task_id=p_task)
where private.has('can_art') and private.sees(p_task) $$;
create function public.check_menu(p_task bigint,p_items jsonb) returns void language plpgsql security definer set search_path='' as $$
declare v jsonb;
begin
  if not private.of_store(p_task) or not private.edits_menu(p_task) then raise exception '메뉴 설명은 그 매장에서 확인해요' using errcode='42501'; end if;
  select form->'items' into v from public.design_briefs where task_id=p_task;
  if v is null or v is distinct from p_items then raise exception '그사이 내용이 바뀌었어요. 다시 보고 확인해 주세요'; end if;
  insert into private.menu_checks values(p_task,auth.uid(),now(),v) on conflict(task_id) do update set member_id=excluded.member_id,checked_at=excluded.checked_at,items=excluded.items;
end $$;
-- AI를 부르기 전에 권한과 하루 한도(전체 100번, 한 사람 30번)를 확인하고 한 번으로 센다
create function public.use_ai(p_task bigint) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.edits_menu(p_task) then raise exception '메뉴 설명을 만들 권한이 없어요' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtext('ai_uses'));
  if (select count(*) from private.ai_uses where created_at>now()-interval '1 day')>=100 or (select count(*) from private.ai_uses where member_id=auth.uid() and created_at>now()-interval '1 day')>=30 then raise exception '오늘 AI로 쓸 수 있는 횟수를 다 썼어요. 직접 적거나 내일 다시 해주세요'; end if;
  insert into private.ai_uses(member_id,task_id) values(auth.uid(),p_task);
end $$;
revoke execute on function private.edits_menu, private.of_store from public, anon, authenticated;
revoke execute on function public.save_menu, public.menu_check, public.check_menu, public.use_ai from public, anon, authenticated;
grant execute on function public.save_menu, public.menu_check, public.check_menu, public.use_ai to authenticated;
