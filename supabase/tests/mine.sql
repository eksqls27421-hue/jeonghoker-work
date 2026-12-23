-- 나만 보는 메모장과 할 일 (orders.sql 다음에 같은 연결에서 실행)
reset role; delete from private.outbox;
insert into private.push_subs(endpoint,member_id,p256dh,auth) select 'https://fcm.googleapis.com/m'||id,id,'p','a' from public.members where name in ('알바','팀장') on conflict do nothing;
select pg_temp.be('알바'); insert into public.my_notes(kind,body,pinned) values('note','알바 메모',true); insert into public.my_notes(kind,body,due) values('todo','우산 챙기기','2027-03-02');
select pg_temp.is('알바도 메모장 있음',(select count(*) from public.my_notes),2::bigint); select pg_temp.no('남의 이름으로 못 씀','insert into public.my_notes(kind,body,member_id) values(''note'',''x'',pg_temp.uid(''대표''))'); select pg_temp.no('메모에 날짜 불가','insert into public.my_notes(kind,body,due) values(''note'',''x'',current_date)');
select pg_temp.be('대표'); select pg_temp.is('대표도 남의 메모장 못 봄',(select count(*) from public.my_notes),0::bigint); select pg_temp.no('대표도 못 고침','update public.my_notes set body=''x'''); select pg_temp.no('대표도 못 지움','delete from public.my_notes');
select pg_temp.be('팀장'); select pg_temp.is('관리자도 못 봄',(select count(*) from public.my_notes)+(select count(*) from public.task_notes),0::bigint);
insert into public.my_notes(kind,body,due,at) values('todo',E'견적 전화\n둘째 줄','2027-03-02','14:30');
reset role; delete from private.outbox; select private.remind_mine('2027-03-02 07:59+09') \g /dev/null
select pg_temp.is('시각 전에는 조용',(select count(*) from private.outbox),0::bigint);
select private.remind_mine('2027-03-02 08:01+09') \g /dev/null
select pg_temp.is('날짜만 적으면 아침 8시',(select note->>'title' from private.outbox),'내 할 일: 우산 챙기기'); select pg_temp.is('본인에게만',(select note->'ids' from private.outbox),jsonb_build_array(pg_temp.uid('알바')));
delete from private.outbox; select private.remind_mine('2027-03-02 14:31+09') \g /dev/null
select private.remind_mine('2027-03-02 14:36+09') \g /dev/null
select pg_temp.is('적은 시각에 한 번만',(select string_agg(note->>'title'||'|'||(note->>'body'),',') from private.outbox),'내 할 일: 견적 전화|14:30');
select pg_temp.be('팀장'); update public.my_notes set due='2027-03-03'; reset role; select pg_temp.is('날짜를 바꾸면 다시 알림',(select told from public.my_notes where body like '견적%'),false);
delete from private.outbox; select private.remind_mine('2027-03-09 08:00+09') \g /dev/null
select pg_temp.is('오래 지난 것은 안 알림',(select count(*) from private.outbox),0::bigint);
