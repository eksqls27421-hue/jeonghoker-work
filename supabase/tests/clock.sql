-- 촬영 요청과 출퇴근 기록 검사 (staff.sql 다음에 같은 연결에서 실행)
reset role; delete from told; create function pg_temp.tk(n text) returns bigint language sql security definer as $$ select max(id) from public.tasks where title=n $$;
create function pg_temp.sp(n text) returns text language sql security definer as $$ select coalesce(s.state,'-')||'|'||coalesce(m.name,'-')||'|'||(t.visit_at is not null)||'|'||t.status from public.tasks t left join public.shoot_plans s on s.task_id=t.id left join public.members m on m.id=t.assignee where t.title=n $$;
create function pg_temp.at(h int) returns timestamptz language sql as $$ select date_trunc('hour',now())+make_interval(hours=>h) $$;
create function pg_temp.mk(n text) returns bigint language sql as $$ select public.save_task(jsonb_build_object('kind','design','title',n,'store_id',pg_temp.sid('대목'),'company_id','jhk','shared',true,'brief',jsonb_build_object('used_for','메뉴판'))) $$;
create function pg_temp.old(h int) returns void language sql security definer as $$ update private.shifts set in_at=in_at-make_interval(hours=>h),day=((in_at-make_interval(hours=>h)) at time zone 'Asia/Seoul')::date where id=(select max(id) from private.shifts) $$;
create function pg_temp.rest(m int) returns void language sql security definer as $$ update private.shifts set rests=jsonb_build_array(jsonb_build_object('f',now()-make_interval(mins=>m),'t',null)) where id=(select max(id) from private.shifts) $$;
create function pg_temp.lastshift() returns bigint language sql security definer as $$ select max(id) from private.shifts $$;
create function pg_temp.lastfix() returns bigint language sql security definer as $$ select max(id) from private.shift_fixes $$;
create function pg_temp.sh1(n text) returns text language sql as $$ select minutes||'|'||(out_at is not null)||'|'||lost||'|'||waiting||'|'||may_write from public.shift_list(pg_temp.td()-3,pg_temp.td(),pg_temp.uid(n)) order by in_at desc limit 1 $$;

-- 촬영 요청
select pg_temp.be('점장'); select pg_temp.mk('국밥 촬영') \g /dev/null
select public.save_task('{"kind":"etc","title":"촬영 아님","store_id":null}'::jsonb||jsonb_build_object('store_id',pg_temp.sid('대목'),'company_id','jhk')) \g /dev/null
select public.ask_shoot(pg_temp.tk('국밥 촬영'),pg_temp.at(48),'런치 뒤') \g /dev/null
select pg_temp.is('요청만으로는 달력에 없음',pg_temp.sp('국밥 촬영'),'ask|-|false|0'); select pg_temp.no('요청한 쪽이 스스로 정할 수 없음',$$select public.take_shoot(pg_temp.tk('국밥 촬영'),pg_temp.at(48))$$);
select pg_temp.no('지난 날짜 불가',$$select public.ask_shoot(pg_temp.tk('국밥 촬영'),pg_temp.at(-48))$$); select pg_temp.no('디자인 업무가 아니면 불가',$$select public.ask_shoot(pg_temp.tk('촬영 아님'),pg_temp.at(48))$$);
select pg_temp.no('직접 고치기 불가',$$update public.shoot_plans set state='set'$$);
select pg_temp.be('직원'); select pg_temp.no('직원은 날짜를 못 냄',$$select public.ask_shoot(pg_temp.tk('국밥 촬영'),pg_temp.at(50))$$);
select pg_temp.be('마2'); select pg_temp.is('다른 회사는 안 보임',(select count(*) from public.shoot_plans),0::bigint);
select pg_temp.be('디'); select public.ask_shoot(pg_temp.tk('국밥 촬영'),pg_temp.at(72),'그날은 다른 촬영이 있어요') \g /dev/null
select pg_temp.is('디자이너가 다른 날짜 제안',pg_temp.sp('국밥 촬영'),'offer|디|false|0'); select pg_temp.no('자기가 낸 날짜를 스스로 못 정함',$$select public.take_shoot(pg_temp.tk('국밥 촬영'),pg_temp.at(72))$$);
select pg_temp.be('점장'); select pg_temp.no('화면에서 본 날짜와 다르면 불가',$$select public.take_shoot(pg_temp.tk('국밥 촬영'),pg_temp.at(48))$$); select public.take_shoot(pg_temp.tk('국밥 촬영'),pg_temp.at(72)) \g /dev/null
select pg_temp.is('날짜가 정해져 달력에 오름',pg_temp.sp('국밥 촬영'),'set|디|true|1');
reset role; select pg_temp.is('제안과 결정이 상대에게 감',(select string_agg(distinct split_part(t,E'\n',1),',' order by split_part(t,E'\n',1)) from told where t like '%촬영%'),'다른 촬영 날짜를 제안했어요,촬영 날짜가 정해졌어요'); delete from told;
select set_config('request.jwt.claims','',false) \g /dev/null
select private.remind_events((pg_temp.at(72) at time zone 'Asia/Seoul')::date,'내일'); select pg_temp.is('전날 알림은 디자이너와 매장에',(select bool_or(pg_temp.uid('디')=any(ids) and pg_temp.uid('점장')=any(ids) and pg_temp.uid('점주')=any(ids) and not pg_temp.uid('직원')=any(ids)) from told where t='내일 촬영: 국밥 촬영'),true); delete from told;
select pg_temp.be('디'); select pg_temp.no('사진 없이 못 마침',$$select public.end_shoot(pg_temp.tk('국밥 촬영'),true)$$);
insert into public.design_photos(task_id,path,slot,caption) select pg_temp.tk('국밥 촬영'),pg_temp.tk('국밥 촬영')||'/p-'||auth.uid()||'-1.jpg','food','국밥'; select public.end_shoot(pg_temp.tk('국밥 촬영'),true) \g /dev/null
select pg_temp.is('디자인 작업으로 이어짐',pg_temp.sp('국밥 촬영')||'|'||(select form->>'type' from public.design_briefs where task_id=pg_temp.tk('국밥 촬영')),'shot|디|true|1|design'); select pg_temp.no('마친 뒤 날짜 변경 불가',$$select public.ask_shoot(pg_temp.tk('국밥 촬영'),pg_temp.at(90))$$);
select pg_temp.be('마1'); select pg_temp.mk('마케터 요청') \g /dev/null
select public.ask_shoot(pg_temp.tk('마케터 요청'),pg_temp.at(30)) \g /dev/null
select pg_temp.be('디'); select public.take_shoot(pg_temp.tk('마케터 요청'),pg_temp.at(30)) \g /dev/null
select pg_temp.is('수락하면 바로 정해지고 담당이 됨',pg_temp.sp('마케터 요청'),'set|디|true|1');
select pg_temp.be('마1'); select public.ask_shoot(pg_temp.tk('마케터 요청'),pg_temp.at(40)) \g /dev/null
select pg_temp.is('다시 요청하면 답을 기다림',pg_temp.sp('마케터 요청'),'ask|디|false|1');

-- 출퇴근
select pg_temp.be('직원'); select pg_temp.no('출근 전에 퇴근 불가',$$select public.punch('out')$$); select public.punch('in') \g /dev/null
select pg_temp.no('두 번 출근 불가',$$select public.punch('in')$$); select pg_temp.no('쉬지 않는데 끝 불가',$$select public.punch('back')$$); select pg_temp.no('남의 매장 출근 불가',$$select public.punch('in',pg_temp.sid('해정집'))$$);
select pg_temp.no('표 직접 읽기 불가','select * from private.shifts'); select pg_temp.no('시각을 직접 못 넣음','insert into private.shifts(member_id,day,in_at) values(auth.uid(),current_date,now())');
select pg_temp.old(9),pg_temp.rest(60) \g /dev/null
select pg_temp.no('쉬는 중에 또 쉬기 불가',$$select public.punch('rest')$$); select public.punch('back') \g /dev/null
select public.punch('out') \g /dev/null
select pg_temp.is('9시간에서 쉰 1시간을 뺌',pg_temp.sh1('직원'),'480|true|false|false|false'); select pg_temp.is('남의 기록 안 보임',(select count(*) from public.shift_list(pg_temp.td()-3,pg_temp.td()) where member_id<>auth.uid()),0::bigint);
reset role; select pg_temp.is('밤 12시를 넘겨도 한 줄',private.shift_min('2026-01-01 18:00+09','2026-01-02 02:30+09','[{"f":"2026-01-01T23:30:00+09:00","t":"2026-01-02T00:15:00+09:00"}]'),465);
select pg_temp.is('매장이 하나면 저절로',(select (store_id=pg_temp.sid('대목')) from private.shifts order by id desc limit 1),true);
select pg_temp.be('점장'); select pg_temp.is('점장은 우리 매장 사람을 봄',pg_temp.sh1('직원'),'480|true|false|false|true'); select pg_temp.be('타점장'); select pg_temp.is('다른 매장 점장은 못 봄',(select count(*) from public.shift_list(pg_temp.td()-3,pg_temp.td())),0::bigint);
select pg_temp.be('매니저'); select pg_temp.is('매니저는 못 봄',(select count(*) from public.shift_list(pg_temp.td()-3,pg_temp.td())),0::bigint); select pg_temp.be('팀장'); select pg_temp.is('팀장은 봄',(select count(*) from public.shift_list(pg_temp.td()-3,pg_temp.td())),1::bigint);
select pg_temp.be('경'); select pg_temp.is('담당 경리는 봄',(select count(*) from public.shift_list(pg_temp.td()-3,pg_temp.td())),1::bigint); select pg_temp.be('스경'); select pg_temp.is('담당 아닌 경리는 못 봄',(select count(*) from public.shift_list(pg_temp.td()-3,pg_temp.td())),0::bigint);
-- 고치기
select pg_temp.be('직원'); select pg_temp.no('퇴근이 출근보다 앞이면 불가',$$select public.save_fix(pg_temp.lastshift(),null,null,now()-interval '1 hour',now()-interval '2 hours','[]','x')$$); select pg_temp.no('쉰 시간이 밖이면 불가',$$select public.save_fix(pg_temp.lastshift(),null,null,now()-interval '9 hours',now()-interval '1 hour',jsonb_build_array(jsonb_build_object('f',now()-interval '2 hours','t',now()-interval '30 minutes')),'x')$$);
select pg_temp.no('이유 없이 불가',$$select public.save_fix(pg_temp.lastshift(),null,null,now()-interval '9 hours',now()-interval '1 hour','[]',' ')$$);
select public.save_fix(pg_temp.lastshift(),null,null,now()-interval '10 hours',now()-interval '1 hour','[]','퇴근을 늦게 눌렀어요') \g /dev/null
select pg_temp.is('승인 전에는 그대로',pg_temp.sh1('직원'),'480|true|false|true|false'); select pg_temp.no('스스로 승인 불가',$$select public.decide_fix(pg_temp.lastfix(),true)$$); select pg_temp.no('같은 기록에 또 요청 불가',$$select public.save_fix(pg_temp.lastshift(),null,null,now()-interval '10 hours',now()-interval '1 hour','[]','또')$$);
select pg_temp.be('점장'); select pg_temp.no('이유 없는 반려 불가',$$select public.decide_fix(pg_temp.lastfix(),false)$$); select public.decide_fix(pg_temp.lastfix(),true) \g /dev/null
select pg_temp.is('승인하면 바뀜',pg_temp.sh1('직원'),'540|true|false|false|true'); select pg_temp.is('고치기 전 시각과 고친 사람이 남음',(select (old_out>new_out)||'|'||(decided_by=auth.uid()) from public.shift_fixes(pg_temp.td()-3,pg_temp.td()) limit 1),'true|true');
select public.save_fix(null,pg_temp.uid('직원'),null,now()-interval '30 hours',now()-interval '24 hours','[]','안 누른 날') \g /dev/null
select pg_temp.is('점장이 쓰면 바로 들어감',(select count(*) from public.shift_list(pg_temp.td()-3,pg_temp.td(),pg_temp.uid('직원'))),2::bigint); select pg_temp.no('겹치는 시간 불가',$$select public.save_fix(null,pg_temp.uid('직원'),null,now()-interval '29 hours',now()-interval '25 hours','[]','겹침')$$); select pg_temp.no('다른 매장 사람 불가',$$select public.save_fix(null,pg_temp.uid('타점장'),null,now()-interval '29 hours',now()-interval '25 hours','[]','x')$$);
-- 퇴근을 안 누른 채 하루가 지나면 새로 출근할 수 있고, 지난 기록은 표시된다
select pg_temp.be('매니저'); select public.punch('in') \g /dev/null
select pg_temp.old(22) \g /dev/null
select public.punch('in') \g /dev/null
select pg_temp.is('안 누른 퇴근 표시',(select count(*) from public.shift_list(pg_temp.td()-3,pg_temp.td()) where lost and minutes is null),1::bigint);
select pg_temp.be('디'); select public.punch('in') \g /dev/null
select pg_temp.is('본사도 누름',(select store_id is null from public.shift_list(pg_temp.td(),pg_temp.td()) limit 1),true);
