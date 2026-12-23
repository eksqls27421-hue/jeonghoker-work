-- 승인·반려, 담당 회사, 점장 직원 관리 검사 (mine.sql 다음에 같은 연결에서 실행)
reset role; delete from private.outbox;
create function pg_temp.st(k text,r bigint) returns text language sql security definer as $$ select status||'|'||reason from public.approvals where kind=k and ref=r $$;
create function pg_temp.nt(n text) returns bigint language sql security definer as $$ select max(id) from public.tasks where title=n $$;
create function pg_temp.out() returns text language sql security definer as $$ select string_agg(note->>'title',',' order by created_at) from private.outbox where kind='ready' $$;
insert into auth.users(email) values('디둘'),('디스'); insert into public.members(id,name,role_id) select id,email,'designer' from auth.users where email in ('디둘','디스');
insert into public.member_companies select pg_temp.uid('디둘'),unnest(array['jhk','schedule']); insert into public.member_companies values(pg_temp.uid('디스'),'schedule');

-- 디자이너 담당 회사
select pg_temp.be('점장'); select pg_temp.is('매장은 자기 회사 디자이너만',(select string_agg(m.name,',' order by m.name) from public.task_doers() d join public.members m on m.id=d.member_id),'디,디둘');
select public.save_task(jsonb_build_object('store_id',pg_temp.sid('대목'),'kind','design','title','고른디자인','assignee',pg_temp.uid('디둘'),'brief','{}'::jsonb)) \g /dev/null
select pg_temp.is('매장이 디자이너 고름',(select assignee from public.tasks where title='고른디자인'),pg_temp.uid('디둘'));
select pg_temp.no('담당 아닌 디자이너 불가',$$select public.save_task(jsonb_build_object('store_id',pg_temp.sid('대목'),'kind','design','title','x','assignee',pg_temp.uid('디스')))$$);
select pg_temp.no('매장이 마케터 지정 불가',$$select public.save_task(jsonb_build_object('store_id',pg_temp.sid('대목'),'kind','design','title','x','assignee',pg_temp.uid('마1')))$$);
select pg_temp.be('디스'); select pg_temp.is('다른 회사 디자인 안 보임',(select count(*) from public.tasks where company_id='jhk'),0::bigint); select pg_temp.is('자기 회사 디자인 보임',(select count(*)>0 from public.tasks where company_id='schedule'),true);
select pg_temp.be('디둘'); select pg_temp.is('두 회사 디자이너는 둘 다',(select count(distinct company_id) from public.tasks),2::bigint);
select pg_temp.be('마1'); select pg_temp.no('본사도 담당 밖 사람 지정 불가',$$update public.tasks set assignee=pg_temp.uid('디스') where title='고른디자인'$$);
select pg_temp.is('마케터가 고를 수 있는 사람의 회사',(select array_to_string(companies,',') from public.task_doers() where member_id=pg_temp.uid('디둘')),'jhk,schedule');

-- 승인·반려
select pg_temp.be('마2'); select pg_temp.no('안 보이는 업무 요청 불가',$$select public.ask_approval('task',pg_temp.nt('고른디자인'))$$);
select pg_temp.be('디둘'); insert into public.design_versions(task_id,path) select pg_temp.nt('고른디자인'),pg_temp.nt('고른디자인')||'/z.jpg'; select public.ask_approval('task',pg_temp.nt('고른디자인')) \g /dev/null
select pg_temp.no('두 번 요청 불가',$$select public.ask_approval('task',pg_temp.nt('고른디자인'))$$); select pg_temp.no('디자이너 승인 불가',$$select public.decide_approval('task',pg_temp.nt('고른디자인'),true)$$); select pg_temp.no('표 직접 고치기 불가','update public.approvals set status=1'); select pg_temp.no('이유 직접 읽기 불가','select reason from public.approvals');
select pg_temp.be('마1'); select pg_temp.no('승인 대기 중 완료 불가',$$update public.tasks set status=3 where title='고른디자인'$$);
select pg_temp.be('팀장'); select pg_temp.no('팀장(관리자) 승인 불가',$$select public.decide_approval('task',pg_temp.nt('고른디자인'),true)$$); select pg_temp.is('팀장은 대기 상태를 봄',(select status from public.approval_list() where kind='task' and ref=pg_temp.nt('고른디자인')),0::smallint);
select pg_temp.be('대표'); select pg_temp.no('이유 없는 반려 불가',$$select public.decide_approval('task',pg_temp.nt('고른디자인'),false,' ')$$); select public.decide_approval('task',pg_temp.nt('고른디자인'),false,'글씨가 작아요') \g /dev/null
select pg_temp.is('반려 저장',pg_temp.st('task',pg_temp.nt('고른디자인')),'2|글씨가 작아요');
select pg_temp.be('디둘'); select pg_temp.is('요청한 사람은 이유를 봄',(select reason from public.approval_list() where kind='task'),'글씨가 작아요');
select pg_temp.be('팀장'); select pg_temp.is('다른 사람은 결과만',(select status||reason from public.approval_list() where kind='task'),'2');
select pg_temp.be('디둘'); select public.ask_approval('task',pg_temp.nt('고른디자인')) \g /dev/null
select pg_temp.be('대표'); select public.decide_approval('task',pg_temp.nt('고른디자인'),true) \g /dev/null
select pg_temp.no('두 번 승인 불가',$$select public.decide_approval('task',pg_temp.nt('고른디자인'),true)$$);
select pg_temp.be('디둘'); insert into public.design_versions(task_id,path) select pg_temp.nt('고른디자인'),pg_temp.nt('고른디자인')||'/y.jpg'; select pg_temp.is('새 시안을 올리면 승인이 풀림',pg_temp.st('task',pg_temp.nt('고른디자인')),null::text);
select pg_temp.be('마1'); update public.tasks set status=3 where title='고른디자인'; select pg_temp.is('요청하지 않은 업무는 전처럼 완료',(select status from public.tasks where title='고른디자인'),3::smallint);
select public.save_task('{"company_id":"jhk","kind":"ad","title":"승인비용","cost":{"amount":30000}}') \g /dev/null
select pg_temp.is('비용은 적으면 바로 승인 대기',pg_temp.st('cost',pg_temp.nt('승인비용')),'0|');
select pg_temp.be('대표'); select public.decide_approval('cost',pg_temp.nt('승인비용'),false,'견적서 주세요') \g /dev/null
select pg_temp.be('경'); select pg_temp.no('반려된 비용 지급 불가',$$update public.task_costs set status=2 where task_id=pg_temp.nt('승인비용')$$); select pg_temp.is('경리는 이유 없이 결과만',(select status||reason from public.approval_list() where kind='cost' and ref=pg_temp.nt('승인비용')),'2');
select pg_temp.be('마1'); update public.task_costs set amount=25000 where task_id=pg_temp.nt('승인비용'); select pg_temp.is('금액을 고치면 다시 대기',pg_temp.st('cost',pg_temp.nt('승인비용')),'0|');
select pg_temp.be('대표'); select public.decide_approval('cost',pg_temp.nt('승인비용'),true) \g /dev/null
select pg_temp.is('비용 승인됨',(select status from public.task_costs where task_id=pg_temp.nt('승인비용')),1::smallint); select public.decide_approval('cost',pg_temp.nt('승인비용'),null) \g /dev/null
select pg_temp.is('승인 취소',(select status from public.task_costs where task_id=pg_temp.nt('승인비용')),0::smallint);
select pg_temp.be('디'); select pg_temp.is('디자이너는 비용 승인 안 보임',(select count(*) from public.approval_list() where kind='cost'),0::bigint);
select pg_temp.be('점장'); insert into public.reports(store_id,part,day,sales) values(pg_temp.sid('대목'),'hall','2020-02-03',1000);
create function pg_temp.rp() returns bigint language sql security definer as $$ select id from public.reports where day='2020-02-03' and part='hall' $$;
select public.ask_approval('report',pg_temp.rp()) \g /dev/null
select pg_temp.be('마2'); select pg_temp.is('안 보이는 보고 승인도 안 보임',(select count(*) from public.approval_list() where kind='report'),0::bigint);
select pg_temp.be('대표'); select public.decide_approval('report',pg_temp.rp(),true) \g /dev/null
select pg_temp.be('점장'); update public.reports set sales=2000 where id=pg_temp.rp(); select pg_temp.is('보고를 고치면 승인이 풀림',pg_temp.st('report',pg_temp.rp()),null::text);

-- 고친 시각
select pg_temp.be('마1'); select public.save_task('{"company_id":"jhk","kind":"ad","title":"시각시험"}') \g /dev/null
update public.tasks set status=1 where title='시각시험'; select pg_temp.is('상태만 바꾸면 고친 시각 없음',(select edited_at from public.tasks where title='시각시험'),null::timestamptz);
update public.tasks set due='2027-05-05' where title='시각시험'; select pg_temp.is('마감을 바꾸면 고친 시각',(select edited_at is not null from public.tasks where title='시각시험'),true);
