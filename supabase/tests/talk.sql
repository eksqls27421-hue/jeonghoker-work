-- 답장·공감·수정·방 관리·폴더 권한 검사 (rooms.sql 다음에 같은 연결에서 실행)
reset role;
create function pg_temp.pid(b text) returns bigint language sql security definer as $$ select id from public.room_posts where body=b order by id desc limit 1 $$;
create function pg_temp.gid() returns uuid language sql security definer as $$ select id from public.rooms where name='점주방' $$;
select pg_temp.be('마1'); select pg_temp.say('정호커','고칠 글');
select public.edit_post(pg_temp.pid('고칠 글'),'고친 글'); select pg_temp.is('내 글 수정',(select body||(edited_at is not null) from public.room_posts where id=pg_temp.pid('고친 글')),'고친 글true');
select pg_temp.no('빈 글로 수정 불가','select public.edit_post(pg_temp.pid(''고친 글''),'' '')');
select pg_temp.be('디'); select pg_temp.no('남의 글 수정 불가','select public.edit_post(pg_temp.pid(''고친 글''),''x'')');
insert into public.room_posts(room_id,body,reply_to) values(pg_temp.room('정호커'),'답장',pg_temp.pid('고친 글')); select pg_temp.is('답장 원본',(select reply_to from public.room_posts where body='답장'),pg_temp.pid('고친 글'));
select pg_temp.no('다른 방 글에 답장 불가','insert into public.room_posts(room_id,body,reply_to) values(pg_temp.room(''대목''),''x'',pg_temp.pid(''고친 글''))');
select public.react(pg_temp.pid('고친 글'),'👍'); select public.react(pg_temp.pid('고친 글'),'❤️'); select pg_temp.is('공감은 하나',(select string_agg(emoji,'') from public.post_reactions),'❤️');
select pg_temp.no('없는 공감 불가','select public.react(pg_temp.pid(''고친 글''),''x'')'); select pg_temp.no('공감 직접 쓰기 불가','update public.post_reactions set emoji=''👍''');
select pg_temp.be('점주'); select pg_temp.no('못 보는 글에 공감 불가','select public.react(pg_temp.pid(''고친 글''),''👍'')'); select pg_temp.is('못 보는 공감',(select count(*) from public.post_reactions),0::bigint);
select pg_temp.is('방 사람 읽음 목록',(select count(*) from public.room_seats(pg_temp.room('대목'))),8::bigint); select pg_temp.is('남의 방 읽음 목록 불가',(select count(*) from public.room_seats(pg_temp.room('해정집'))),0::bigint);
select pg_temp.no('점주는 매장 방 이름 못 바꿈','select public.rename_room(pg_temp.room(''대목''),''x'')'); select pg_temp.no('점주는 매장 방 못 지움','select public.remove_room(pg_temp.room(''대목''))');
-- 점주 모임: 대표가 만듦, 점주는 참여자
select pg_temp.no('참여자는 방 못 지움','select public.remove_room(pg_temp.room(''점주 모임''))');
select pg_temp.be('대표'); select public.rename_room(pg_temp.room('점주 모임'),'점주방'); select pg_temp.is('만든 사람이 이름 변경',(select name from public.room_summaries() where kind='group' and name='점주방'),'점주방'); select pg_temp.no('방 이름 비우기 불가','select public.rename_room(pg_temp.room(''점주방''),'''')');
select public.save_folder(null,'매장',array[pg_temp.gid(),pg_temp.room('대목')]); select pg_temp.is('폴더에 방 둘',(select count(*) from public.room_folder_items),2::bigint);
select public.save_folder((select id from public.room_folders),'매장들',array[pg_temp.room('대목')]); select pg_temp.is('폴더 고치기',(select f.name||count(*) from public.room_folders f join public.room_folder_items i on i.folder_id=f.id group by f.name),'매장들1');
select public.set_room_pref(pg_temp.room('대목'),true,true); select pg_temp.is('고정·숨김',(select pinned and hidden_at is not null from public.room_reads where room_id=pg_temp.room('대목')),true);
select public.remove_room(pg_temp.gid()); select pg_temp.is('지운 방 안 보임',(select count(*) from public.room_summaries() where name='점주방'),0::bigint); select pg_temp.no('지운 방에 쓰기 불가','insert into public.room_posts(room_id,body) values(pg_temp.gid(),''x'')');
select pg_temp.be('점주'); select pg_temp.is('남의 폴더 안 보임',(select count(*) from public.room_folders)+(select count(*) from public.room_folder_items),0::bigint); select pg_temp.no('남의 폴더 수정 불가','select public.save_folder(f,''x'',''{}'') from (select id f from public.rooms limit 1) q');
select pg_temp.is('지운 방 글도 안 보임',position('반가워요' in pg_temp.seen()),0); select pg_temp.no('참여자는 못 되살림','select public.restore_room(pg_temp.gid())'); select pg_temp.is('지운 방 목록도 비었음',(select count(*) from public.removed_rooms()),0::bigint);
select pg_temp.be('대표'); select pg_temp.is('지운 방 목록',(select count(*) from public.removed_rooms()),1::bigint); select public.restore_room(pg_temp.gid()); select pg_temp.is('되살리기',(select count(*) from public.room_summaries() where name='점주방'),1::bigint);
select pg_temp.be('알바'); select pg_temp.no('1:1 방은 삭제 불가','select public.remove_room(id) from public.rooms where kind=''dm''');
