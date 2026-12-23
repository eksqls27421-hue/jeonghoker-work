-- 역할별 권한 검사. 하나라도 틀리면 오류로 멈춘다.
create function pg_temp.mk(n text,r text,cs text[],ss text[],adm boolean default false) returns void language plpgsql as $$
declare u uuid; begin insert into auth.users(email) values(n) returning id into u;
 insert into public.members(id,name,role_id,is_admin) values(u,n,r,adm); insert into public.member_companies select u,unnest(cs);
 insert into public.member_stores select u,id from public.stores where name=any(ss); end $$;
create function pg_temp.uid(n text) returns uuid language sql security definer as $$ select id from public.members where name=n $$;
create function pg_temp.sid(n text) returns uuid language sql security definer as $$ select id from public.stores where name=n $$;
create function pg_temp.be(n text) returns void language plpgsql as $$ begin reset role; perform set_config('request.jwt.claims',json_build_object('sub',(select id from public.members where name=n))::text,false); set role authenticated; end $$;
create function pg_temp.is(what text,got anyelement,want anyelement) returns void language plpgsql as $$ begin if got is distinct from want then raise exception 'FAIL %: got % want %',what,got,want; end if; raise notice 'PASS %',what; end $$;
create function pg_temp.no(what text,q text) returns void language plpgsql as $$ declare n int; begin
 begin execute q; get diagnostics n=row_count; exception when others then raise notice 'PASS % (%)',what,sqlerrm; return; end;
 if n>0 then raise exception 'FAIL %: allowed',what; end if; raise notice 'PASS % (0 rows)',what; end $$;
select pg_temp.mk('대표','ceo','{}','{}'),pg_temp.mk('팀장','lead','{}','{}',true),pg_temp.mk('마1','marketer','{jhk,schedule}','{}'),pg_temp.mk('마2','marketer','{wefun}','{}'),
 pg_temp.mk('디','designer','{jhk}','{}'),pg_temp.mk('경','accountant','{jhk,wefun}','{}'),pg_temp.mk('점주','owner','{}','{대목}'),pg_temp.mk('타점주','owner','{}','{해정집}'),
 pg_temp.mk('점장','manager','{}','{대목}'),pg_temp.mk('매니저','submanager','{}','{대목}'),pg_temp.mk('직원','staff','{}','{대목}'),pg_temp.mk('알바','parttime','{}','{대목}'),pg_temp.mk('퇴사','ceo','{}','{}');
update public.members set active=false where name='퇴사';

select pg_temp.be('마1');
select pg_temp.is('마케터가 업무 등록', public.save_task(jsonb_build_object('store_id',pg_temp.sid('대목'),'kind','design','title','배너','due','2027-01-05','shared',true,'memo','비밀','brief','{"size":"A3"}'::jsonb,'cost','{"amount":77000,"payee":"인쇄소"}'::jsonb,'assignee',pg_temp.uid('디'))), 1::bigint);
select public.save_task(jsonb_build_object('store_id',pg_temp.sid('대목'),'kind','trial','title','방문','visit_at','2027-01-05T19:00+09','shared',true));
select public.save_task(jsonb_build_object('store_id',pg_temp.sid('대목'),'kind','ad','title','비공개','shared',false));
select public.save_task('{"company_id":"schedule","kind":"design","title":"스케줄디자인","cost":{"amount":5000}}');
insert into public.messages(task_id,channel,body) values(1,'in','본사만'),(1,'st','점주와'),(1,'pay','정산만');
select pg_temp.no('마케터 비용 승인 불가','update public.task_costs set status=1 where task_id=1');
select pg_temp.no('담당 밖 회사 등록 불가','select public.save_task(''{"company_id":"wefun","kind":"ad","title":"x"}'')');
select pg_temp.no('아직 비공개 업무엔 점주 대화 불가','insert into public.messages(task_id,channel,body) values(3,''st'',''x'')');
select pg_temp.no('알바를 담당자로 지정 불가',format('update public.tasks set assignee=%L where id=1',pg_temp.uid('알바')));

select pg_temp.be('마2'); select pg_temp.is('다른 회사 마케터',(select count(*) from public.tasks),0::bigint);
select public.save_task('{"company_id":"wefun","client":"거래처","kind":"sales","title":"영업 연락"}'); select pg_temp.is('위펀 업무 보임',(select client from public.tasks),'거래처'::text);
select pg_temp.be('디');
select pg_temp.no('디자인이 담당 밖 회사 등록 불가','select public.save_task(''{"company_id":"schedule","kind":"design","title":"x"}'')'); select pg_temp.no('디자인이 광고 업무 등록 불가','select public.save_task(''{"company_id":"jhk","kind":"ad","title":"x"}'')');
select pg_temp.is('디자인 업무 수',(select count(*) from public.tasks),1::bigint); select pg_temp.is('디자인 비용',(select count(*) from public.task_costs),0::bigint);
select pg_temp.is('디자인 대화',(select string_agg(channel,',' order by id) from public.messages),'in,st'); select pg_temp.is('남의 메모는 안 보임',(select count(*) from public.task_notes),0::bigint);
insert into public.task_notes(task_id,memo) values(1,'디자인만'); select pg_temp.is('메모는 각자 한 장',(select memo from public.task_notes),'디자인만'); select pg_temp.no('남의 이름으로 메모 불가','insert into public.task_notes(task_id,memo,member_id) values(1,''x'',pg_temp.uid(''마''))');
insert into public.design_versions(task_id,path) values(1,'1/a.jpg'); insert into public.design_versions(task_id,path) values(1,'1/b.jpg');
select pg_temp.is('시안 차수·확인 대기',(select versions::text||status::text from public.task_summaries()),'22');
select pg_temp.no('디자인이 확정 불가','update public.tasks set status=3 where id=1'); select pg_temp.no('디자인이 공개 변경 불가','update public.tasks set shared=false where id=1');
select pg_temp.no('다른 업무 폴더에 시안 불가','insert into public.design_versions(task_id,path) values(1,''2/a.jpg'')');
insert into storage.objects(bucket_id,name) values('designs','1/a.jpg'); select pg_temp.no('안 보이는 업무 파일 불가','insert into storage.objects(bucket_id,name) values(''designs'',''2/a.jpg'')');

select pg_temp.be('점주');
select pg_temp.is('점주 업무',(select string_agg(title,',' order by id) from public.tasks),'배너,방문'); select pg_temp.is('점주 메모',(select count(*) from public.task_notes),0::bigint);
select pg_temp.is('점주 비용',(select count(*) from public.task_costs),0::bigint); select pg_temp.is('점주 대화',(select string_agg(body,',') from public.messages),'점주와');
select pg_temp.is('점주 시안 파일',(select count(*) from storage.objects),1::bigint);
select pg_temp.no('점주 상태 변경 불가','update public.tasks set status=3 where id=1'); select pg_temp.no('점주 본사 대화 불가','insert into public.messages(task_id,channel,body) values(1,''in'',''x'')');
select pg_temp.no('다른 매장 요청 불가','select public.save_task(jsonb_build_object(''store_id'',pg_temp.sid(''해정집''),''kind'',''design'',''title'',''x''))');
select pg_temp.is('점주 요청',(select public.save_task(jsonb_build_object('store_id',pg_temp.sid('대목'),'kind','design','title','메뉴판','priority',2,'brief','{}'::jsonb,'message','부탁드려요'))>3),true);
select pg_temp.is('점주 요청은 보통·미배정',(select priority::text||coalesce(assignee::text,'-') from public.tasks where title='메뉴판'),'0-');
select pg_temp.no('점주는 직원 초대 불가','select public.create_invite(''x'',''staff'',''{}'',array[pg_temp.sid(''대목'')])');
select pg_temp.no('점주가 마케터 초대 불가','select public.create_invite(''x'',''marketer'')'); select pg_temp.no('다른 매장 초대 불가','select public.create_invite(''x'',''staff'',''{}'',array[pg_temp.sid(''해정집'')])');
select pg_temp.no('초대표 직접 보기 불가','select * from private.invites'); select pg_temp.no('본인 역할 변경 불가','update public.members set role_id=''ceo''');
select pg_temp.no('업무 삭제 불가','delete from public.tasks');
select pg_temp.be('점장'); select pg_temp.is('점장이 직원 초대',length(public.create_invite('새직원','staff','{}',array[pg_temp.sid('대목')])),12); select pg_temp.no('점장이 점주 정지 불가',format('select public.set_member_active(%L,false)',pg_temp.uid('점주'))); select public.set_member_active(pg_temp.uid('알바'),false),public.set_member_active(pg_temp.uid('알바'),true);
select pg_temp.be('매니저'); select pg_temp.is('매니저 업무',(select count(*) from public.tasks),3::bigint); select pg_temp.no('매니저 초대 불가','select public.create_invite(''x'',''staff'',''{}'',array[pg_temp.sid(''대목'')])');
select pg_temp.be('직원'); select pg_temp.is('직원 업무',(select count(*) from public.tasks),3::bigint); select pg_temp.is('직원 시안 안 보임',(select count(*) from public.design_versions),0::bigint); select pg_temp.no('직원 요청 불가','select public.save_task(jsonb_build_object(''store_id'',pg_temp.sid(''대목''),''kind'',''design'',''title'',''x''))');
select pg_temp.be('알바'); select pg_temp.is('알바는 방문만',(select string_agg(title,',') from public.tasks),'방문'); select pg_temp.is('알바 대화',(select count(*) from public.messages),0::bigint);
select pg_temp.is('알바가 보는 사람(다른 매장 제외)',(select count(*) from public.members where name='타점주'),0::bigint);
select pg_temp.be('타점주'); select pg_temp.is('타 매장 점주',(select count(*) from public.tasks),0::bigint);
select pg_temp.be('경'); select pg_temp.is('경리 업무',(select string_agg(title,',') from public.tasks),'배너'); select pg_temp.is('경리 대화',(select string_agg(body,',') from public.messages),'정산만');
select pg_temp.is('경리 시안',(select count(*) from public.design_versions),0::bigint); select pg_temp.no('승인 전 지급 불가','update public.task_costs set status=2 where task_id=1'); select pg_temp.no('경리 금액 변경 불가','update public.task_costs set amount=1 where task_id=1');
select pg_temp.be('팀장'); select pg_temp.no('팀장(관리자) 비용 승인 불가',$$select public.decide_approval('cost',1,true)$$); select pg_temp.be('대표'); select pg_temp.no('승인표 없이 상태만 바꾸기 불가','update public.task_costs set status=1 where task_id=1'); select public.decide_approval('cost',1,true); select pg_temp.be('마1'); select pg_temp.no('마케터 지급 처리 불가','update public.task_costs set status=2 where task_id=1'); insert into public.design_versions(task_id,path) select id,id||'/a.jpg' from public.tasks where title='스케줄디자인'; select pg_temp.is('마케터가 스케줄 시안 등록',(select status from public.tasks where title='스케줄디자인'),2::smallint); select pg_temp.be('대표');
select pg_temp.is('대표 전체',(select count(*) from public.tasks),6::bigint); update public.tasks set status=3 where id=1; select pg_temp.no('확정 뒤 시안 추가 불가','insert into public.design_versions(task_id,path) values(1,''1/c.jpg'')');
select pg_temp.no('관리자 아닌 대표의 초대 불가','select public.create_invite(''x'',''staff'')');
select pg_temp.be('마1'); update public.task_costs set amount=80000 where task_id=1; select pg_temp.is('금액 바뀌면 다시 승인',(select status from public.task_costs where task_id=1),0::smallint);
select pg_temp.be('팀장'); select pg_temp.no('팀장(관리자) 비용 승인 불가',$$select public.decide_approval('cost',1,true)$$); select pg_temp.be('대표'); select pg_temp.no('승인표 없이 상태만 바꾸기 불가','update public.task_costs set status=1 where task_id=1'); select public.decide_approval('cost',1,true); select pg_temp.be('경'); update public.task_costs set status=2 where task_id=1; select pg_temp.is('지급 완료',(select status from public.task_costs where task_id=1),2::smallint);
select pg_temp.be('마1'); select pg_temp.no('지급 뒤 금액 변경 불가','update public.task_costs set amount=1 where task_id=1'); select pg_temp.no('지급 뒤 삭제 불가','delete from public.task_costs where task_id=1');
select pg_temp.be('팀장'); select pg_temp.no('지급된 업무 삭제 불가','delete from public.tasks where id=1');
select pg_temp.be('퇴사'); select pg_temp.is('정지 계정',(select count(*) from public.tasks)+(select count(*) from public.members)+(select count(*) from public.stores),0::bigint);
reset role; select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000000"}',false); set role authenticated;
select pg_temp.is('초대 없이 가입한 계정',(select count(*) from public.tasks)+(select count(*) from public.members)+(select count(*) from public.companies),0::bigint);
set role anon; select pg_temp.no('비로그인 접근 불가','select * from public.tasks'); select pg_temp.no('비로그인 초대 조회 불가','select public.peek_invite(''x'')');
select pg_temp.no('비로그인 초대 만들기 불가','select public.create_invite(''x'',''ceo'')');
