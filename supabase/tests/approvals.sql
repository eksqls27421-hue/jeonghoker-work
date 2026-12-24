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

-- 요청 취소
select pg_temp.be('점장'); select public.ask_approval('report',pg_temp.rp()) \g /dev/null
select pg_temp.be('팀장'); select pg_temp.no('요청 안 한 사람은 승인 요청 취소 불가',$$select public.cancel_approval('report',pg_temp.rp())$$);
select pg_temp.be('점장'); select public.cancel_approval('report',pg_temp.rp()) \g /dev/null
select pg_temp.is('승인 요청 취소됨',pg_temp.st('report',pg_temp.rp()),null::text); select pg_temp.no('없는 요청 취소 불가',$$select public.cancel_approval('report',pg_temp.rp())$$);
select public.ask_approval('report',pg_temp.rp()) \g /dev/null
select pg_temp.be('대표'); select public.decide_approval('report',pg_temp.rp(),true) \g /dev/null
select pg_temp.be('점장'); select pg_temp.no('답이 온 요청은 취소 불가',$$select public.cancel_approval('report',pg_temp.rp())$$);
select pg_temp.be('마1'); select public.save_task('{"company_id":"jhk","kind":"ad","title":"거둘비용","cost":{"amount":7000}}') \g /dev/null
select public.cancel_approval('cost',pg_temp.nt('거둘비용')) \g /dev/null
select pg_temp.is('비용 요청을 거두면 금액도 없음',(select count(*) from public.task_costs where task_id=pg_temp.nt('거둘비용')),0::bigint); select pg_temp.is('비용 승인도 없음',pg_temp.st('cost',pg_temp.nt('거둘비용')),null::text);
select pg_temp.be('점장'); select public.save_task(jsonb_build_object('store_id',pg_temp.sid('대목'),'kind','design','title','거둘디자인','due','2027-01-05','assignee',pg_temp.uid('디둘'),'brief','{}'::jsonb)) \g /dev/null
select public.move_task(pg_temp.nt('거둘디자인'),'2027-01-08',null,pg_temp.uid('디둘')) \g /dev/null
select pg_temp.is('요청한 매장은 시작 전에 마감을 바꿈',(select due from public.tasks where title='거둘디자인'),'2027-01-08'::date);
select pg_temp.no('요청한 매장은 담당을 못 바꿈',$$select public.move_task(pg_temp.nt('거둘디자인'),'2027-01-08',null,null)$$);
select pg_temp.be('디둘'); select pg_temp.no('받은 사람은 취소 불가',$$select public.cancel_task(pg_temp.nt('거둘디자인'))$$); select pg_temp.no('받은 사람은 마감 변경 불가',$$select public.move_task(pg_temp.nt('거둘디자인'),'2027-02-01',null,pg_temp.uid('디둘'))$$);
select pg_temp.no('취소 표시 직접 고치기 불가',$$update public.tasks set cancelled_at=now() where title='거둘디자인'$$);
select pg_temp.be('점장'); select public.cancel_task(pg_temp.nt('거둘디자인')) \g /dev/null
select pg_temp.is('취소는 지우지 않고 남음',(select status||'|'||(cancelled_at is not null) from public.tasks where title='거둘디자인'),'3|true'); select pg_temp.no('두 번 취소 불가',$$select public.cancel_task(pg_temp.nt('거둘디자인'))$$);
select public.restore_task(pg_temp.nt('거둘디자인')) \g /dev/null
select pg_temp.is('되살리면 요청으로',(select status||'|'||(cancelled_at is null) from public.tasks where title='거둘디자인'),'0|true');
select pg_temp.be('디둘'); update public.tasks set status=1 where title='거둘디자인'; select pg_temp.be('점장'); select pg_temp.no('시작한 요청은 매장이 취소 불가',$$select public.cancel_task(pg_temp.nt('거둘디자인'))$$);
select pg_temp.be('마2'); select pg_temp.no('다른 회사 마케터 취소 불가',$$select public.cancel_task(pg_temp.nt('거둘디자인'))$$);
select pg_temp.be('마1'); select public.move_task(pg_temp.nt('거둘디자인'),'2027-01-09',null,null) \g /dev/null
select public.ask_approval('task',pg_temp.nt('거둘디자인')) \g /dev/null
select public.cancel_task(pg_temp.nt('거둘디자인')) \g /dev/null
select pg_temp.is('담당 마케터는 진행 중에도 취소',(select status||'|'||due from public.tasks where title='거둘디자인'),'3|2027-01-09'); select pg_temp.is('승인 요청도 함께 빠짐',pg_temp.st('task',pg_temp.nt('거둘디자인')),null::text);

-- 일정 취소
reset role; create function pg_temp.eon(d date) returns boolean language sql security definer as $$ select private.event_on(e,d) from public.events e where e.title='거둘회의' $$;
select pg_temp.be('마1'); create temp table ev as select public.save_event(jsonb_build_object('kind','meeting','title','거둘회의','day','2027-03-01','repeat','week','companies',array['jhk'])) id; grant select on ev to authenticated;
select public.cancel_event((select id from ev),'2027-03-08') \g /dev/null
select pg_temp.is('반복에서 그날만 취소',pg_temp.eon('2027-03-01')::text||pg_temp.eon('2027-03-08')||pg_temp.eon('2027-03-15'),'truefalsetrue');
select public.cancel_event((select id from ev),'2027-03-08',true) \g /dev/null
select pg_temp.is('그날 되살림',pg_temp.eon('2027-03-08'),true);
select pg_temp.be('디'); select pg_temp.no('만들지 않은 사람은 일정 취소 불가',$$select public.cancel_event((select id from ev))$$);
select pg_temp.be('대표'); select public.cancel_event((select id from ev)) \g /dev/null
select pg_temp.is('대표가 일정 취소, 알림 멈춤',pg_temp.eon('2027-03-01'),false); select pg_temp.no('두 번 취소 불가',$$select public.cancel_event((select id from ev))$$);

-- 고친 시각
select pg_temp.be('마1'); select public.save_task('{"company_id":"jhk","kind":"ad","title":"시각시험"}') \g /dev/null
update public.tasks set status=1 where title='시각시험'; select pg_temp.is('상태만 바꾸면 고친 시각 없음',(select edited_at from public.tasks where title='시각시험'),null::timestamptz);
update public.tasks set due='2027-05-05' where title='시각시험'; select pg_temp.is('마감을 바꾸면 고친 시각',(select edited_at is not null from public.tasks where title='시각시험'),true);

-- 달 목표와 시험 알림
select pg_temp.be('점장'); select public.save_goal(pg_temp.sid('대목'),'2027-03',50000000,28) \g /dev/null
select pg_temp.is('점장이 자기 매장 목표',(select sales from public.store_goals where month='2027-03'),50000000::bigint);
select pg_temp.no('다른 매장 목표 불가',$$select public.save_goal((select id from public.stores where name='스케줄 성수'),'2027-03',1000)$$);
select pg_temp.no('목표 직접 쓰기 불가',$$insert into public.store_goals(store_id,month,sales) values(pg_temp.sid('대목'),'2027-04',1)$$);
select pg_temp.be('대표'); select public.save_goal(pg_temp.sid('대목'),'2027-03',60000000) \g /dev/null
select pg_temp.is('대표가 고침',(select sales from public.store_goals where month='2027-03'),60000000::bigint);
select pg_temp.be('디'); select pg_temp.no('디자이너는 목표 불가',$$select public.save_goal(pg_temp.sid('대목'),'2027-03',1000)$$); select pg_temp.is('디자이너는 목표 안 보임',(select count(*) from public.store_goals),0::bigint);
select pg_temp.is('시험 알림은 켠 기기 수',public.ping_me(),2);

-- 보고 임시저장
select pg_temp.be('점장'); select public.save_draft('hall|'||pg_temp.sid('대목')||'|2027-03-02','{"text":"쓰는 중"}',now()-interval '1 minute') \g /dev/null
select public.save_draft('hall|'||pg_temp.sid('대목')||'|2027-03-02','{"text":"늦게 온 옛 글"}',now()-interval '1 hour') \g /dev/null
select pg_temp.is('옛 글이 새 글을 안 덮음',(select body->>'text' from public.report_drafts),'쓰는 중');
select pg_temp.no('이상한 이름 불가',$$select public.save_draft('x','{}',now())$$); select pg_temp.no('임시저장 직접 쓰기 불가',$$insert into public.report_drafts(key,body,at) values('work||2027-03-02','{}',now())$$);
select pg_temp.be('대표'); select pg_temp.is('대표도 남의 임시저장 안 보임',(select count(*) from public.report_drafts),0::bigint);
select pg_temp.be('점장'); select public.save_draft('hall|'||pg_temp.sid('대목')||'|2027-03-02',null,now()) \g /dev/null
select pg_temp.is('버리면 지워짐',(select count(*) from public.report_drafts),0::bigint);

-- 업무에 사진과 링크
create function pg_temp.ck(t text) returns bigint language sql security definer as $$ select id from public.tasks where title=t $$;
create function pg_temp.cp(t text,f text) returns text language sql as $$ select 'task/'||pg_temp.ck(t)||'/'||auth.uid()||'/'||f $$;
create function pg_temp.clip(t text,f text) returns void language sql as $$ insert into storage.objects(bucket_id,name) values('files',pg_temp.cp(t,f)); insert into public.task_clips(task_id,path,name,img) values(pg_temp.ck(t),pg_temp.cp(t,f),f,true) $$;
create function pg_temp.nc(t text) returns text language sql as $$ select (select count(*) from public.task_clips where task_id=pg_temp.ck(t))||'/'||(select count(*) from storage.objects where bucket_id='files' and name like 'task/'||pg_temp.ck(t)||'/%') $$;
select pg_temp.be('마1'); select public.save_task(jsonb_build_object('store_id',pg_temp.sid('대목'),'kind','ad','title','붙임공개','shared',true)),public.save_task(jsonb_build_object('store_id',pg_temp.sid('대목'),'kind','ad','title','붙임비공개','shared',false)) \g /dev/null
select pg_temp.clip('붙임공개','a.jpg'),pg_temp.clip('붙임비공개','a.jpg') \g /dev/null
insert into public.task_clips(task_id,url) values(pg_temp.ck('붙임공개'),'https://example.com/a'); select pg_temp.is('붙인 수',(select pics||'/'||links from public.task_clip_counts() where task_id=pg_temp.ck('붙임공개')),'1/1');
select pg_temp.is('붙여도 고친 시각은 그대로',(select edited_at from public.tasks where title='붙임공개'),null::timestamptz);
select pg_temp.no('위험한 주소 불가',$$insert into public.task_clips(task_id,url) values(pg_temp.ck('붙임공개'),'javascript:alert(1)')$$);
select pg_temp.no('다른 업무 경로 불가',$$insert into public.task_clips(task_id,path) values(pg_temp.ck('붙임공개'),pg_temp.cp('붙임비공개','b.jpg'))$$);
select pg_temp.no('사진과 링크를 한 줄에 불가',$$insert into public.task_clips(task_id,path,url) values(pg_temp.ck('붙임공개'),pg_temp.cp('붙임공개','c.jpg'),'https://a.b')$$);
select pg_temp.be('점장'); select pg_temp.is('점장은 공개 업무 것만',pg_temp.nc('붙임공개')||' '||pg_temp.nc('붙임비공개'),'2/1 0/0'); select pg_temp.clip('붙임공개','p.jpg') \g /dev/null
select pg_temp.no('비공개 업무에 붙이기 불가',$$select pg_temp.clip('붙임비공개','p.jpg')$$); select pg_temp.no('남의 것 빼기 불가',$$delete from public.task_clips where added_by<>auth.uid()$$);
select pg_temp.no('남의 폴더에 올리기 불가',$$insert into storage.objects(bucket_id,name) values('files','task/'||pg_temp.ck('붙임공개')||'/'||pg_temp.uid('마1')||'/x.jpg')$$);
select pg_temp.be('타점주'); select pg_temp.is('다른 매장은 안 보임',pg_temp.nc('붙임공개'),'0/0'); select pg_temp.no('다른 매장은 못 붙임',$$select pg_temp.clip('붙임공개','q.jpg')$$);
select pg_temp.be('마2'); select pg_temp.is('다른 회사 마케터 안 보임',pg_temp.nc('붙임공개'),'0/0'); select pg_temp.be('경'); select pg_temp.is('경리는 비용 없는 업무 것 안 보임',pg_temp.nc('붙임공개'),'0/0');
select pg_temp.be('알바'); select pg_temp.no('알바는 못 붙임',$$select pg_temp.clip('붙임공개','q.jpg')$$);
select pg_temp.be('마1'); delete from public.task_clips where added_by=pg_temp.uid('점장'); delete from storage.objects where name like 'task/%/p.jpg'; select pg_temp.is('담당 마케터는 남이 붙인 것도 정리',pg_temp.nc('붙임공개'),'2/1');
select pg_temp.no('30개까지',$$insert into public.task_clips(task_id,url) select pg_temp.ck('붙임공개'),'https://example.com/'||g from generate_series(1,29) g$$);
reset role; set role anon; select pg_temp.no('로그인 없이 붙임 불가','select * from public.task_clips'); reset role;

-- 회사마다 하루 보고 하나
select pg_temp.be('마1'); insert into public.reports(part,day,detail) values('work',current_date-3,'{"co":"jhk","text":"a"}'),('work',current_date-3,'{"co":"wefun","text":"b"}'),('work',current_date-3,'{"items":[]}');
select pg_temp.is('같은 날 회사별로 따로',(select count(*) from public.reports where author=auth.uid() and day=current_date-3),3::bigint);
select pg_temp.no('같은 회사는 하루 하나',$$insert into public.reports(part,day,detail) values('work',current_date-3,'{"co":"jhk"}')$$);
select pg_temp.no('이상한 회사 이름 불가',$$insert into public.reports(part,day,detail) values('work',current_date-3,'{"co":"<b>"}')$$);
select pg_temp.no('30개 넘는 파일 불가',$$update public.reports set files=(select jsonb_agg(jsonb_build_object('path','work/'||auth.uid()||'/'||auth.uid()||'/'||g)) from generate_series(1,31) g) where author=auth.uid() and detail->>'co'='jhk'$$);
