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
