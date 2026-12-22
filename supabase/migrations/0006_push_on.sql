-- 실제 서버에서 새 글 알림을 켠다 (로컬 검사용 Postgres에는 pg_net이 없어 건너뜀)
do $$ begin
  if exists(select 1 from pg_available_extensions where name='pg_net') then
    create extension if not exists pg_net;
    insert into private.settings values('push_url','https://tqbpwvkzubieowaoynnt.supabase.co/functions/v1/push') on conflict(key) do nothing;
  end if;
end $$;
