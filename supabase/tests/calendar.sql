-- 함께 쓰는 달력과 캡틴 권한 검사 (marks.sql 다음에 같은 연결에서 실행)
reset role; select pg_temp.sent() \g /dev/null
create function pg_temp.ev(p jsonb) returns bigint language sql as $$ select public.save_event(jsonb_build_object('kind','meeting','title','x','day',pg_temp.d(0))||p) $$;
create function pg_temp.ne() returns bigint language sql as $$ select count(*) from public.events $$;
select pg_temp.is('연락처 가림',private.no_phone('창가 010-1234-5678 부탁, 01012345678'),'창가 (연락처 가림) 부탁, (연락처 가림)');
select pg_temp.is('캡틴은 매니저와 같은 권한',(select (to_jsonb(a)-'id'-'name'-'rank')=(to_jsonb(b)-'id'-'name'-'rank') from public.roles a,public.roles b where a.id='captain' and b.id='submanager'),true);
select pg_temp.be('마1'); select pg_temp.ev(jsonb_build_object('title','매장 회의','stores',jsonb_build_array(pg_temp.sid('대목')))); select pg_temp.ev('{"title":"정호커 미팅","companies":["jhk"]}'); select pg_temp.ev('{"title":"혼자"}');
select pg_temp.no('담당 아닌 회사 불가','select pg_temp.ev(''{"companies":["wefun"]}'')'); select pg_temp.no('직접 넣기 불가','insert into public.events(kind,title,day,created_by) values(''etc'',''x'',current_date,auth.uid())');
select pg_temp.is('마케터는 자기 것 모두',pg_temp.ne(),3::bigint);
select pg_temp.is('고른 사람에게만 알림',pg_temp.sent() like '%새 일정: 매장 회의%' ,true);
select pg_temp.be('직원'); select pg_temp.is('직원은 매장 일정만',(select string_agg(title,',') from public.events),'매장 회의'); select pg_temp.no('직원은 매장에 못 알림','select pg_temp.ev(jsonb_build_object(''stores'',jsonb_build_array(pg_temp.sid(''대목''))))'); select pg_temp.ev('{"title":"내 일정"}'); select pg_temp.no('남의 일정 못 지움','select public.drop_event((select id from public.events where title=''매장 회의''))');
select pg_temp.be('디'); select pg_temp.is('회사 일정은 담당에게',(select string_agg(title,',') from public.events),'정호커 미팅');
select pg_temp.be('마2'); select pg_temp.is('다른 회사는 안 보임',pg_temp.ne(),0::bigint);
select pg_temp.be('대표'); select pg_temp.is('대표는 회사 일정까지만',(select string_agg(title,',') from public.events),'정호커 미팅'); select pg_temp.ev('{"title":"손익 보고","kind":"pnl","day":"2026-01-31","repeat":"month","everyone":true}');
select pg_temp.be('점장'); select pg_temp.no('점장은 회사에 못 알림','select pg_temp.ev(''{"everyone":true}'')'); select pg_temp.no('다른 매장 못 알림','select pg_temp.ev(jsonb_build_object(''stores'',jsonb_build_array(pg_temp.sid(''해정집''))))');
reset role; select pg_temp.is('매달 말일',(select string_agg(d,',') from (select to_char(x,'MM-DD') d from generate_series('2026-01-01'::date,'2026-04-30','1 day') x,public.events e where e.title='손익 보고' and private.event_on(e,x::date)) z),'01-31,02-28,03-31,04-30');
delete from private.outbox; select private.remind_events('2026-02-28','내일') \g /dev/null
select pg_temp.is('전날 알림',pg_temp.sent() like '내일 일정: 손익 보고|2/28|%',true);
-- 여러 날 일정과 먹스타 (디자이너에게는 안 보인다)
select pg_temp.be('마1'); select pg_temp.ev(jsonb_build_object('title','긴 촬영','kind','shoot','day','2026-03-02','to_day','2026-03-04','companies',jsonb_build_array('jhk'))); select pg_temp.ev('{"title":"먹스타 방문","kind":"mukstar","companies":["jhk"]}');
select pg_temp.is('반복이면 끝나는 날 없음',(select to_day from public.events where id=pg_temp.ev('{"title":"매주","day":"2026-03-02","to_day":"2026-03-04","repeat":"week"}')),null::date);
select pg_temp.no('너무 긴 일정 불가','select pg_temp.ev(''{"day":"2026-03-02","to_day":"2028-03-04"}'')');
select pg_temp.be('디'); select pg_temp.is('디자이너에게 먹스타 일정 안 보임',(select string_agg(title,',' order by title) from public.events where title in ('긴 촬영','먹스타 방문')),'긴 촬영');
select pg_temp.be('대표'); select pg_temp.is('대표에게는 보임',(select count(*) from public.events where title='먹스타 방문'),1::bigint);
reset role; select pg_temp.is('여러 날 이어짐',(select string_agg(to_char(x,'DD'),',') from generate_series('2026-03-01'::date,'2026-03-06','1 day') x,public.events e where e.title='긴 촬영' and private.event_on(e,x::date)),'02,03,04');
delete from private.outbox; select private.remind_events('2026-03-03','오늘') \g /dev/null
select pg_temp.is('여러 날 일정은 첫날만 알림',coalesce(pg_temp.sent(),'') like '%긴 촬영%',false);
select private.remind_events('2026-03-02','오늘') \g /dev/null
select pg_temp.is('첫날 알림에 기간',pg_temp.sent() like '%긴 촬영|3/2~3/4%',true);
delete from public.events where title in ('긴 촬영','먹스타 방문','매주');
