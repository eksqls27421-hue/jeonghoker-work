-- @·# 지시와 요청 권한 검사 (calendar.sql 다음에 같은 연결에서 실행)
reset role; delete from private.outbox;
create function pg_temp.od(p jsonb,t text default '지시시험') returns bigint[] language sql as $$ select public.send_order(jsonb_build_object('title',t,'body','#지시 '||t,'to',jsonb_build_array(p))) $$;
create function pg_temp.ot(t text default '지시시험') returns bigint language sql security definer as $$ select max(id) from public.tasks where title=t $$;
create function pg_temp.at(s text) returns jsonb language sql as $$ select jsonb_build_object('store_id',pg_temp.sid(s)) $$;
create function pg_temp.at(s text,w text) returns jsonb language sql as $$ select jsonb_build_object('store_id',pg_temp.sid(s),'assignee',pg_temp.uid(w)) $$;
create function pg_temp.co(c text,w text) returns jsonb language sql as $$ select jsonb_build_object('company_id',c,'assignee',pg_temp.uid(w)) $$;
create function pg_temp.ow(n text) returns boolean language sql as $$ select exists(select 1 from public.order_targets() o where o.member_id=pg_temp.uid(n)) $$;
select pg_temp.be('대표'); select pg_temp.od(pg_temp.at('대목')) \g /dev/null
select pg_temp.is('대표 지시는 중요, 매장 공개',(select ordered||'/'||priority||'/'||shared||'/'||coalesce(assignee::text,'-') from public.tasks where id=pg_temp.ot()),'true/1/true/-');
select pg_temp.is('매장 사람에게 누가 시켰는지 알림',pg_temp.sent() like '%지시: 지시시험|지시: 대표 % → 담당: 대목 모두%',true);
select pg_temp.is('알바는 보낼 수 없음',pg_temp.ow('알바'),false);
select pg_temp.be('직원'); select pg_temp.is('직원에게 보임',private.sees(pg_temp.ot()),true); select pg_temp.no('직원은 요청 못 씀','select pg_temp.od(pg_temp.at(''대목''))'); select pg_temp.is('직원은 받을 사람 목록 없음',(select count(*) from public.order_targets()),0::bigint);
select public.step_task(pg_temp.ot(),1,'사진 찍는 중'); select pg_temp.is('진행 상황이 목록에',(select status||'/'||step from public.task_summaries() where id=pg_temp.ot()),'1/사진 찍는 중');
select public.step_task(pg_temp.ot(),3,''); select pg_temp.is('받은 사람이 끝냄',(select status from public.tasks where id=pg_temp.ot())::int,3); select pg_temp.no('빈 글 불가','select public.step_task(pg_temp.ot(),3,'''')');
select pg_temp.no('줄 직접 쓰기 불가','insert into public.task_steps(task_id,author,body) values(pg_temp.ot(),auth.uid(),''x'')');
select pg_temp.be('대표'); select pg_temp.is('대표에게 새 글',pg_temp.nt('task',pg_temp.ot()::text) like '%/true/%',true);
select pg_temp.be('알바'); select pg_temp.no('알바 진행 불가','select public.step_task(pg_temp.ot(),1,''x'')'); select pg_temp.is('알바에게 안 보임',(select count(*) from public.task_steps),0::bigint);
select pg_temp.be('타점주'); select pg_temp.is('다른 매장에 안 보임',(select count(*) from public.task_steps where task_id=pg_temp.ot()),0::bigint); select pg_temp.no('다른 매장 진행 불가','select public.step_task(pg_temp.ot(),1,''x'')'); select pg_temp.no('다른 매장에 요청 불가','select pg_temp.od(pg_temp.at(''대목''))');
select pg_temp.be('점장'); select pg_temp.od(pg_temp.at('대목','마1'),'점장요청') \g /dev/null
select pg_temp.is('점장이 쓰면 보통 요청',(select ordered||'/'||priority||'/'||(assignee=pg_temp.uid('마1')) from public.tasks where id=pg_temp.ot('점장요청')),'true/0/true');
select pg_temp.no('점장은 매장 없이 못 보냄','select pg_temp.od(pg_temp.co(''jhk'',''마1''))'); select pg_temp.no('다른 매장 사람 불가','select pg_temp.od(pg_temp.at(''대목'',''타점주''))'); select pg_temp.no('담당 아닌 본사 불가','select pg_temp.od(pg_temp.at(''대목'',''마2''))');
select pg_temp.be('마2'); select pg_temp.no('담당 아닌 회사 매장 불가','select pg_temp.od(pg_temp.at(''대목''))'); select pg_temp.be('마1'); select pg_temp.od(pg_temp.co('jhk','경'),'경리요청') \g /dev/null
select pg_temp.be('경'); select pg_temp.is('경리도 받은 요청은 보임',private.sees(pg_temp.ot('경리요청')),true); select public.step_task(pg_temp.ot('경리요청'),1,'확인할게요'); select pg_temp.is('경리도 쓸 수 있음',(select count(*)>0 from public.order_targets()),true);
select pg_temp.be('마1'); select pg_temp.no('직접 지시로 못 만듦','insert into public.tasks(company_id,kind,title,ordered) values(''jhk'',''etc'',''몰래'',true)');
reset role; select pg_temp.is('요청한 사람과 담당',private.asked(pg_temp.uid('점장'),pg_temp.uid('마1'),pg_temp.sid('대목')),'요청: 대목 점장 점장 → 담당: 마케터 마1');
delete from private.outbox; insert into private.outbox(kind,ref,by_member) values('assign',1,pg_temp.uid('마1')); select pg_temp.is('새 업무 알림에 요청한 사람',(select public.take_push(id)->>'body' from private.outbox) like '%요청: 마케터 마1 → 담당: %',true);
set role anon; select pg_temp.no('로그인 없이 불가','select * from public.order_targets()'); reset role;
