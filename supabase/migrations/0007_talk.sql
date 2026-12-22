-- 카톡처럼 쓰는 대화: 답장, 공감, 메시지 수정, 방 이름·삭제, 고정·숨기기, 내 폴더, 누가 읽었는지
alter table public.room_posts add column edited_at timestamptz, add column reply_to bigint references public.room_posts on delete set null;
create index on public.room_posts(reply_to) where reply_to is not null;
alter table public.rooms add column deleted_at timestamptz;   -- 지운 방은 아무에게도 안 보이고, 되살릴 수 있다
alter table public.room_reads add column pinned boolean not null default false, add column hidden_at timestamptz;
grant insert(reply_to) on public.room_posts to authenticated;

create or replace function private.room_has(p_room uuid,p_member uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.rooms x join public.members m on m.id=p_member and m.active join public.roles r on r.id=m.role_id
  left join public.stores s on s.id=x.store_id where x.id=p_room and x.deleted_at is null and case x.kind
  when 'notice' then r.side='hq' or r.chat_st
  when 'hq' then r.side='hq'
  when 'company' then r.side='hq' and (r.see_all or exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=x.company_id))
  when 'store' then (r.side='store' and r.chat_st and exists(select 1 from public.member_stores c where c.member_id=m.id and c.store_id=x.store_id))
    or r.see_all or ((r.see_company or r.see_design) and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=s.company_id))
  else exists(select 1 from public.room_members c where c.room_id=x.id and c.member_id=m.id) end) $$;
-- 내가 볼 수 있는 글: 초대된 방은 들어온 뒤의 글만
create function private.post_room(p_post bigint) returns uuid language sql stable security definer set search_path='' as
$$ select p.room_id from public.room_posts p join private.my_rooms() r on r.id=p.room_id and p.created_at>=r.since where p.id=p_post and not p.deleted $$;

create or replace function private.post_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
  new.author:=auth.uid(); new.created_at:=now(); new.body:=trim(new.body);
  if new.file_path is not null and not starts_with(new.file_path,'room/'||new.room_id||'/'||auth.uid()||'/') then raise exception '잘못된 파일 위치예요'; end if;
  if new.reply_to is not null and private.post_room(new.reply_to) is distinct from new.room_id then raise exception '답장할 메시지가 없어요'; end if;
  return new;
end $$;
create function public.edit_post(p_post bigint,p_body text) returns void language plpgsql security definer set search_path='' as $$
begin
  if trim(p_body)='' then raise exception '내용을 적어주세요'; end if;
  update public.room_posts set body=trim(p_body),edited_at=now() where id=p_post and author=auth.uid() and not deleted and file_path is null and private.may_post(room_id);
  if not found then raise exception '내가 보낸 메시지만 고칠 수 있어요' using errcode='42501'; end if;
end $$;

-- 공감은 한 사람이 글마다 하나. 거두면 빈 칸으로 남긴다
create table public.post_reactions(post_id bigint references public.room_posts on delete cascade, member_id uuid references public.members on delete cascade,
  emoji text not null check (emoji in ('','👍','❤️','😆','😮','😢','✅')), primary key(post_id,member_id));
create function public.react(p_post bigint,p_emoji text) returns void language plpgsql security definer set search_path='' as $$
begin
  if private.post_room(p_post) is null then raise exception '공감할 수 없는 메시지예요' using errcode='42501'; end if;
  insert into public.post_reactions values(p_post,auth.uid(),p_emoji) on conflict(post_id,member_id) do update set emoji=excluded.emoji;
end $$;

-- 이름 바꾸기와 삭제는 방을 만든 사람과 관리자. 1:1은 숨기기만 한다
create function private.keeps_room(p_room uuid) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.rooms where id=p_room and kind<>'dm' and (created_by=auth.uid() or private.is_admin())) $$;
create function public.rename_room(p_room uuid,p_name text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.in_room(p_room) or not private.keeps_room(p_room) then raise exception '방 이름을 바꿀 권한이 없어요' using errcode='42501'; end if;
  if char_length(trim(p_name))>40 or (trim(p_name)='' and exists(select 1 from public.rooms where id=p_room and kind in ('group','notice','hq'))) then raise exception '방 이름을 40자 안으로 적어주세요'; end if;
  update public.rooms set name=trim(p_name) where id=p_room;      -- 매장·회사 방은 비우면 원래 이름으로 돌아간다
end $$;
create function public.remove_room(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.in_room(p_room) or not private.keeps_room(p_room) then raise exception '방을 지울 권한이 없어요' using errcode='42501'; end if;
  update public.rooms set deleted_at=now() where id=p_room;
end $$;
create function private.may_restore(x public.rooms) returns boolean language sql stable security definer set search_path='' as $$
select x.deleted_at is not null and private.keeps_room(x.id) and (x.kind<>'group' or exists(select 1 from public.room_members c where c.room_id=x.id and c.member_id=auth.uid())) $$;
create function public.removed_rooms() returns table(id uuid,kind text,name text,company_id text,store_id uuid,deleted_at timestamptz) language sql stable security definer set search_path='' as
$$ select x.id,x.kind,x.name,x.company_id,x.store_id,x.deleted_at from public.rooms x where x.deleted_at is not null and private.may_restore(x) order by x.deleted_at desc $$;
create function public.restore_room(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  update public.rooms x set deleted_at=null where x.id=p_room and private.may_restore(x);
  if not found then raise exception '되살릴 권한이 없어요' using errcode='42501'; end if;
end $$;

-- 숨긴 방은 새 글이 오면 다시 나온다
create function public.set_room_pref(p_room uuid,p_pinned boolean,p_hidden boolean) returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.in_room(p_room) then return; end if;
  insert into public.room_reads(room_id,member_id,pinned,hidden_at) values(p_room,auth.uid(),p_pinned,case when p_hidden then now() end)
    on conflict(room_id,member_id) do update set pinned=excluded.pinned,hidden_at=excluded.hidden_at;
end $$;
-- 폴더는 나만 본다. 한 방을 여러 폴더에 넣을 수 있다
create table public.room_folders(id uuid primary key default gen_random_uuid(), member_id uuid not null references public.members on delete cascade,
  name text not null check (char_length(name) between 1 and 20), created_at timestamptz not null default now());
create index on public.room_folders(member_id);
create table public.room_folder_items(folder_id uuid references public.room_folders on delete cascade, room_id uuid references public.rooms on delete cascade, primary key(folder_id,room_id));
create function public.save_folder(p_id uuid,p_name text,p_rooms uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid := p_id;
begin
  if not exists(select 1 from private.me()) then raise exception '권한이 없어요' using errcode='42501'; end if;
  if char_length(trim(p_name)) not between 1 and 20 then raise exception '폴더 이름을 20자 안으로 적어주세요'; end if;
  if v is null then
    if (select count(*) from public.room_folders where member_id=auth.uid())>=20 then raise exception '폴더는 20개까지 만들 수 있어요'; end if;
    insert into public.room_folders(member_id,name) values(auth.uid(),trim(p_name)) returning id into v;
  else
    update public.room_folders set name=trim(p_name) where id=v and member_id=auth.uid(); if not found then raise exception '내 폴더가 아니에요' using errcode='42501'; end if;
  end if;
  delete from public.room_folder_items where folder_id=v and room_id<>all(p_rooms);
  insert into public.room_folder_items select v,r.id from private.my_rooms() r where r.id=any(p_rooms) on conflict do nothing;
  return v;
end $$;
create function public.drop_folder(p_id uuid) returns void language sql security definer set search_path='' as $$ delete from public.room_folders where id=p_id and member_id=auth.uid() $$;

-- 방 사람과 읽은 시각. since: 초대된 때(그 앞의 글은 안 보이므로 안 읽음으로 세지 않는다)
create function public.room_seats(p_room uuid) returns table(member_id uuid,read_at timestamptz,since timestamptz) language sql stable security definer set search_path='' as $$
select m.id, s.read_at, greatest(c.joined_at,m.created_at) from public.members m left join public.room_reads s on s.room_id=p_room and s.member_id=m.id left join public.room_members c on c.room_id=p_room and c.member_id=m.id
where private.in_room(p_room) and private.room_has(p_room,m.id) $$;

do $$ declare t text; begin
  foreach t in array array['post_reactions','room_folders','room_folder_items'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
  end loop; end $$;
create policy r on public.post_reactions for select to authenticated using (exists(select 1 from public.room_posts p where p.id=post_id));
create policy r on public.room_folders for select to authenticated using (member_id=(select auth.uid()));
create policy r on public.room_folder_items for select to authenticated using (exists(select 1 from public.room_folders f where f.id=folder_id));

revoke execute on function public.edit_post, public.react, public.rename_room, public.remove_room, public.removed_rooms, public.restore_room, public.set_room_pref, public.save_folder, public.drop_folder, public.room_seats from public, anon, authenticated;
grant execute on function public.edit_post, public.react, public.rename_room, public.remove_room, public.removed_rooms, public.restore_room, public.set_room_pref, public.save_folder, public.drop_folder, public.room_seats to authenticated;
revoke execute on function private.post_room, private.keeps_room, private.may_restore from public, anon, authenticated;

alter publication supabase_realtime add table public.post_reactions, public.rooms;
