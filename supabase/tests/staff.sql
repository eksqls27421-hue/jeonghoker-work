-- 직원 관리, 휴가, 개인정보와 서류, 완성 이미지 공유 검사 (approvals.sql 다음에 같은 연결에서 실행)
reset role; delete from private.outbox;
create function pg_temp.doc() returns bigint language sql security definer as $$ select max(id) from private.staff_docs $$;
create function pg_temp.fi(n text) returns bigint language sql security definer as $$ select max(id) from public.finals where title=n $$;
create function pg_temp.td() returns date language sql as $$ select (now() at time zone 'Asia/Seoul')::date $$;
create function pg_temp.sl(n text) returns setof record language sql as $$ select * from public.staff_list() where member_id=pg_temp.uid(n) $$;
create function pg_temp.lv(n text) returns bigint language sql security definer as $$ select max(id) from private.leaves where member_id=pg_temp.uid(n) $$;
create function pg_temp.act(n text) returns boolean language sql security definer as $$ select active from public.members where name=n $$;
create function pg_temp.lg(n text) returns text language sql security definer as $$ select string_agg(m.name||':'||l.act,',' order by l.id) from private.hr_log l join public.members m on m.id=l.by_member where l.member_id=pg_temp.uid(n) $$;
insert into auth.users(email) values('타점장'),('위경'),('스경'); insert into public.members(id,name,role_id) select id,email,case when email='타점장' then 'manager' else 'accountant' end from auth.users where email in ('타점장','위경','스경');
insert into public.member_stores values(pg_temp.uid('타점장'),pg_temp.sid('해정집')); insert into public.member_companies values(pg_temp.uid('스경'),'schedule'),(pg_temp.uid('위경'),'wefun');

-- 연차 계산 (근로기준법 제60조, 입사일 기준)
create function pg_temp.lw(h date,d date) returns text language sql security definer as $$ select from_day||' '||till||' '||total from private.leave_law(pg_temp.uid('직원'),h,d) $$;
select pg_temp.is('입사 당일 0개',pg_temp.lw('2026-01-15','2026-01-15'),'2026-01-15 2027-01-14 0'); select pg_temp.is('한 달 전날 0개',pg_temp.lw('2026-01-15','2026-02-14'),'2026-01-15 2027-01-14 0');
select pg_temp.is('한 달 뒤 1개',pg_temp.lw('2026-01-15','2026-02-15'),'2026-01-15 2027-01-14 1'); select pg_temp.is('1년 전날 11개',pg_temp.lw('2026-01-15','2027-01-14'),'2026-01-15 2027-01-14 11');
select pg_temp.is('1년 15개',pg_temp.lw('2026-01-15','2027-01-15'),'2027-01-15 2028-01-14 15'); select pg_temp.is('2년 15개',pg_temp.lw('2025-01-15','2027-01-15'),'2027-01-15 2028-01-14 15');
select pg_temp.is('3년 16개',pg_temp.lw('2024-01-15','2027-01-15'),'2027-01-15 2028-01-14 16'); select pg_temp.is('5년 17개',pg_temp.lw('2022-01-15','2027-01-15'),'2027-01-15 2028-01-14 17');
select pg_temp.is('21년 25개',pg_temp.lw('2006-01-15','2027-01-15'),'2027-01-15 2028-01-14 25'); select pg_temp.is('30년도 25개',pg_temp.lw('1997-01-15','2027-01-15'),'2027-01-15 2028-01-14 25');
select pg_temp.is('2월 29일 입사',pg_temp.lw('2024-02-29','2025-02-28'),'2025-02-28 2026-02-27 15');

-- 입사일
select pg_temp.be('점장'); select public.save_staff(pg_temp.uid('직원'),(pg_temp.td()-interval '100 days')::date) \g /dev/null
select pg_temp.no('다른 매장 직원 불가',$$select public.save_staff(pg_temp.uid('타점장'),'2025-01-01')$$); select pg_temp.no('자기 입사일 불가',$$select public.save_staff(pg_temp.uid('점장'),'2025-01-01')$$);
select pg_temp.no('개수 고치기는 점장 불가',$$select public.save_leave_rule(pg_temp.uid('직원'),'fix',3)$$); select pg_temp.no('표 직접 읽기 불가','select * from private.staff');
select pg_temp.be('매니저'); select pg_temp.no('매니저 불가',$$select public.save_staff(pg_temp.uid('직원'),'2025-01-01')$$);
select pg_temp.be('경'); select public.save_staff(pg_temp.uid('점장'),'2023-01-01') \g /dev/null
select pg_temp.be('스경'); select pg_temp.no('담당 아닌 경리 불가',$$select public.save_staff(pg_temp.uid('직원'),'2025-01-01')$$);

-- 누가 어느 매장·회사인지
create function pg_temp.belong(n text) returns bigint language sql as $$ select (select count(*) from public.member_stores where member_id=pg_temp.uid(n))+(select count(*) from public.member_companies where member_id=pg_temp.uid(n)) $$;
select pg_temp.be('경'); select pg_temp.is('담당 경리는 매장 직원 소속을 봄',pg_temp.belong('직원'),1::bigint); select pg_temp.be('대표'); select pg_temp.is('대표도 봄',pg_temp.belong('직원'),1::bigint);
select pg_temp.be('스경'); select pg_temp.is('담당 아닌 경리는 못 봄',pg_temp.belong('직원'),0::bigint); select pg_temp.be('알바'); select pg_temp.is('같은 매장은 서로 봄',pg_temp.belong('직원'),1::bigint); select pg_temp.is('다른 매장은 못 봄',pg_temp.belong('타점장'),0::bigint);
select pg_temp.no('소속 직접 고치기 불가',$$insert into public.member_stores values(pg_temp.uid('알바'),pg_temp.sid('해정집'))$$);

-- 휴가 신청과 승인
select pg_temp.be('직원'); select public.save_leave(pg_temp.uid('직원'),'monthly',pg_temp.td()+3,pg_temp.td()+3,1,'가족 행사') \g /dev/null
select pg_temp.no('겹치는 날 불가',$$select public.save_leave(pg_temp.uid('직원'),'sick',pg_temp.td()+2,pg_temp.td()+4,3,'')$$); select pg_temp.no('스스로 결근 불가',$$select public.save_leave(pg_temp.uid('직원'),'absent',pg_temp.td()-2,pg_temp.td()-2,1,'')$$);
select pg_temp.no('스스로 승인 불가',$$select public.decide_leave(pg_temp.lv('직원'),true)$$); select pg_temp.no('남의 휴가 신청 불가',$$select public.save_leave(pg_temp.uid('알바'),'sick',pg_temp.td(),pg_temp.td(),1,'')$$); select pg_temp.no('날수가 기간보다 많으면 불가',$$select public.save_leave(pg_temp.uid('직원'),'etc',pg_temp.td()+20,pg_temp.td()+20,2,'')$$);
select pg_temp.is('본인은 남은 수를 봄',(select total||'/'||used||'/'||waiting from public.staff_list() where member_id=pg_temp.uid('직원')),'3/0/1.0');
select pg_temp.be('알바'); select pg_temp.is('기다리는 신청은 동료에게 안 보임',(select count(*) from public.leave_list(pg_temp.td(),pg_temp.td()+9)),0::bigint);
select pg_temp.be('대표'); select pg_temp.no('점장이 있으면 대표도 승인 안 함',$$select public.decide_leave(pg_temp.lv('직원'),true)$$);
select pg_temp.be('타점장'); select pg_temp.no('다른 매장 점장 승인 불가',$$select public.decide_leave(pg_temp.lv('직원'),true)$$); select pg_temp.is('다른 매장 휴가 안 보임',(select count(*) from public.leave_list(pg_temp.td(),pg_temp.td()+9)),0::bigint);
select pg_temp.be('점장'); select pg_temp.no('이유 없는 반려 불가',$$select public.decide_leave(pg_temp.lv('직원'),false,' ')$$); select public.decide_leave(pg_temp.lv('직원'),true) \g /dev/null
select public.save_leave(pg_temp.uid('직원'),'sick',pg_temp.td()+5,pg_temp.td()+6,2,'독감') \g /dev/null
select public.save_leave(pg_temp.uid('직원'),'absent',pg_temp.td()-80,pg_temp.td()-80,1,'') \g /dev/null
select pg_temp.is('결근한 달은 빠짐',(select total||'/'||used from public.staff_list() where member_id=pg_temp.uid('직원')),'2/1.0');
select pg_temp.be('알바'); select pg_temp.is('동료에게는 쉬는 날만',(select string_agg(kind||reason||coalesce(asked_by::text,''),',') from public.leave_list(pg_temp.td()-99,pg_temp.td()+9)),'off,off'); select pg_temp.is('동료에게는 입사일만',(select (hired is not null)||coalesce(total::text,'없음')||coalesce(array_length(docs,1),0) from public.staff_list() where member_id=pg_temp.uid('직원')),'true없음0');
select pg_temp.be('점주'); select pg_temp.is('점주에게도 병가는 쉬는 날',(select string_agg(distinct kind,',') from public.leave_list(pg_temp.td()-99,pg_temp.td()+9)),'off');
select pg_temp.be('팀장'); select pg_temp.is('팀장은 병가를 봄',(select reason from public.leave_list(pg_temp.td(),pg_temp.td()+9) where kind='sick'),'독감');
select pg_temp.be('마1'); select pg_temp.is('마케터는 매장 휴가 안 보임',(select count(*) from public.leave_list(pg_temp.td(),pg_temp.td()+9)),0::bigint);
select pg_temp.be('직원'); select pg_temp.no('승인된 휴가 본인이 못 지움',$$select public.drop_leave(pg_temp.lv('직원'))$$); select pg_temp.is('본인은 병가 기록을 봄',(select count(*) from public.leave_list(pg_temp.td(),pg_temp.td()+9) where kind='sick'),1::bigint);
select pg_temp.be('점장'); select public.save_leave(pg_temp.uid('점장'),'annual',pg_temp.td()+1,pg_temp.td()+1,0.5,'') \g /dev/null
select pg_temp.no('점장 자기 휴가 승인 불가',$$select public.decide_leave(pg_temp.lv('점장'),true)$$);
select pg_temp.be('팀장'); select public.decide_leave(pg_temp.lv('점장'),true) \g /dev/null
select public.save_leave(pg_temp.uid('팀장'),'annual',pg_temp.td()+1,pg_temp.td()+1,1,'') \g /dev/null
select pg_temp.no('팀장 자기 휴가 승인 불가',$$select public.decide_leave(pg_temp.lv('팀장'),true)$$);
select pg_temp.be('대표'); select pg_temp.is('대표는 바로 기록',(select status from public.leave_list(pg_temp.td(),pg_temp.td()+9,pg_temp.uid('대표')) where id=public.save_leave(pg_temp.uid('대표'),'annual',pg_temp.td()+1,pg_temp.td()+1,1,'')),null::smallint);
select public.decide_leave(pg_temp.lv('팀장'),false,'그날 회의가 있어요') \g /dev/null
select pg_temp.be('팀장'); select pg_temp.is('반려 이유를 봄',(select status||answer from public.leave_list(pg_temp.td(),pg_temp.td()+9,pg_temp.uid('팀장'))),'2그날 회의가 있어요');
select pg_temp.be('경'); select public.save_leave_rule(pg_temp.uid('직원'),'fix',7.5) \g /dev/null
select pg_temp.is('경리가 정한 개수',(select mode||total from public.staff_list() where member_id=pg_temp.uid('직원')),'fix7.5'); select public.save_leave_rule(pg_temp.uid('알바'),'none',null) \g /dev/null

-- 특이사항
select pg_temp.be('점장'); select public.add_staff_note(pg_temp.uid('직원'),'주말 근무 어려움') \g /dev/null
select pg_temp.no('주민번호 적으면 막힘',$$select public.add_staff_note(pg_temp.uid('직원'),'900101-1234567')$$);
select pg_temp.be('직원'); select pg_temp.is('본인은 특이사항 안 보임',(select count(*) from public.staff_notes(pg_temp.uid('직원'))),0::bigint); select pg_temp.is('있는지도 안 보임',(select notes from public.staff_list() where member_id=pg_temp.uid('직원')),null::int);
select pg_temp.be('점주'); select pg_temp.is('점주 특이사항 안 보임',(select count(*) from public.staff_notes(pg_temp.uid('직원'))),0::bigint);
select pg_temp.be('팀장'); select pg_temp.is('팀장 특이사항 보임',(select count(*) from public.staff_notes(pg_temp.uid('직원'))),1::bigint); select pg_temp.no('남이 쓴 특이사항 못 지움',$$select public.drop_staff_note((select id from public.staff_notes(pg_temp.uid('직원'))))$$);
select pg_temp.be('경'); select pg_temp.is('경리 특이사항 보임',(select count(*) from public.staff_notes(pg_temp.uid('직원'))),1::bigint); select pg_temp.be('위경'); select pg_temp.is('담당 아닌 경리는 안 보임',(select count(*) from public.staff_notes(pg_temp.uid('직원'))),0::bigint);

-- 개인정보와 서류
select pg_temp.be('직원'); select public.save_staff_private(pg_temp.uid('직원'),'서울 어딘가','1999-01-02','예시은행','110-22-333333','직원') \g /dev/null
select pg_temp.no('주소에 주민번호 불가',$$select public.save_staff_private(pg_temp.uid('직원'),'990102-1234567',null,'','','')$$); select pg_temp.no('계좌 칸에 주민번호 불가',$$select public.save_staff_private(pg_temp.uid('직원'),'',null,'','990102-1234567','')$$); select pg_temp.no('남의 개인정보 불가',$$select * from public.staff_private(array[pg_temp.uid('점장')])$$);
create function pg_temp.dp(n text,k text) returns text language sql as $$ select pg_temp.uid(n)||'/'||auth.uid()||'/'||k||'0000000-0000-4000-8000-000000000001.jpg' $$;
insert into storage.objects(bucket_id,name) values('hr',pg_temp.dp('직원','1')); select public.add_staff_doc(pg_temp.uid('직원'),'health',pg_temp.dp('직원','1'),'보건증.jpg') \g /dev/null
select pg_temp.is('기록 없이는 본인도 파일을 못 엶',(select count(*) from storage.objects where bucket_id='hr'),0::bigint); select public.open_staff_doc((select id from public.staff_docs(pg_temp.uid('직원')))) \g /dev/null
select pg_temp.is('연 뒤에는 열림',(select count(*) from storage.objects where bucket_id='hr'),1::bigint);
select pg_temp.no('남의 폴더에 올리기 불가',$$insert into storage.objects(bucket_id,name) values('hr',pg_temp.dp('점장','2'))$$);
select pg_temp.be('대표'); select pg_temp.no('대표도 개인정보 불가',$$select * from public.staff_private(array[pg_temp.uid('직원')])$$); select pg_temp.no('대표도 서류 불가',$$select public.open_staff_doc(pg_temp.doc())$$); select pg_temp.is('대표에게 파일 안 보임',(select count(*) from storage.objects where bucket_id='hr'),0::bigint);
select pg_temp.is('대표는 냈는지만',(select array_to_string(docs,',')||may_private from public.staff_list() where member_id=pg_temp.uid('직원')),'healthfalse'); select pg_temp.is('대표는 서류 목록도 비어 있음',(select count(*) from public.staff_docs(pg_temp.uid('직원'))),0::bigint);
select pg_temp.be('팀장'); select pg_temp.no('관리자여도 개인정보 불가',$$select * from public.staff_private(array[pg_temp.uid('직원')])$$); select pg_temp.no('관리자여도 서류 불가',$$select public.open_staff_doc(pg_temp.doc())$$);
select pg_temp.be('점장'); select pg_temp.no('점장 개인정보 불가',$$select * from public.staff_private(array[pg_temp.uid('직원')])$$); select pg_temp.is('점장은 냈는지만',(select array_to_string(docs,',') from public.staff_list() where member_id=pg_temp.uid('직원')),'health');
select pg_temp.be('위경'); select pg_temp.no('담당 아닌 경리 불가',$$select * from public.staff_private(array[pg_temp.uid('직원')])$$);
select pg_temp.be('경'); select pg_temp.is('담당 경리는 봄',(select account from public.staff_private(array[pg_temp.uid('직원')])),'110-22-333333'); select pg_temp.is('파일은 열기 전에 안 보임',(select count(*) from storage.objects where bucket_id='hr'),0::bigint);
select public.open_staff_doc(pg_temp.doc()) \g /dev/null
select pg_temp.is('열면 보임',(select count(*) from storage.objects where bucket_id='hr'),1::bigint); select * from public.staff_private(array[pg_temp.uid('직원'),pg_temp.uid('알바')],true) \g /dev/null
select pg_temp.no('한 명이라도 권한 밖이면 내려받기 불가',$$select * from public.staff_private(array[pg_temp.uid('직원'),pg_temp.uid('디스')],true)$$);
select pg_temp.is('열람 기록',pg_temp.lg('직원'),'직원:save,직원:add,직원:open,경:info,경:open,경:excel'); select pg_temp.no('기록은 못 지움','delete from private.hr_log');
select pg_temp.be('대표'); select pg_temp.is('대표는 기록을 봄',(select count(*) from public.hr_log(pg_temp.uid('직원'))),6::bigint); select pg_temp.be('점장'); select pg_temp.is('점장은 기록 안 보임',(select count(*) from public.hr_log(pg_temp.uid('직원'))),0::bigint);
reset role; update private.staff_docs set created_at=now()-interval '2 days'; update private.hr_log set at=now()-interval '5 minutes';
select pg_temp.be('경'); select pg_temp.is('2분이 지나면 다시 닫힘',(select count(*) from storage.objects where bucket_id='hr'),0::bigint);
select pg_temp.be('직원'); select pg_temp.no('하루 지난 서류는 본인이 못 지움',$$select public.drop_staff_doc(pg_temp.doc())$$); select pg_temp.no('파일도 못 지움',$$delete from storage.objects where bucket_id='hr'$$);
select pg_temp.be('경'); select public.open_staff_doc(pg_temp.doc(),true) \g /dev/null
delete from storage.objects where bucket_id='hr'; select public.drop_staff_doc(pg_temp.doc()) \g /dev/null
reset role; select pg_temp.is('경리가 지움',(select count(*) from storage.objects where bucket_id='hr')+(select count(*) from private.staff_docs),0::bigint);

-- 퇴사
select pg_temp.be('매니저'); select pg_temp.no('매니저 퇴사 처리 불가',$$select public.set_left(pg_temp.uid('알바'),pg_temp.td())$$); select pg_temp.be('경'); select pg_temp.no('경리 퇴사 처리 불가',$$select public.set_left(pg_temp.uid('알바'),pg_temp.td())$$);
select pg_temp.be('타점장'); select pg_temp.no('다른 매장 퇴사 처리 불가',$$select public.set_left(pg_temp.uid('알바'),pg_temp.td())$$);
select pg_temp.be('팀장'); select pg_temp.no('팀장이 대표 퇴사 처리 불가',$$select public.set_left(pg_temp.uid('대표'),pg_temp.td())$$);
select pg_temp.be('점장'); select public.set_left(pg_temp.uid('알바'),pg_temp.td()+1) \g /dev/null
select pg_temp.is('퇴사일 전에는 그대로',pg_temp.act('알바'),true); reset role; update private.staff set left_on=pg_temp.td() where member_id=pg_temp.uid('알바'); select private.close_left(); select pg_temp.is('퇴사일부터 막힘',pg_temp.act('알바'),false);
select pg_temp.be('알바'); select pg_temp.is('퇴사자는 아무것도 못 봄',(select count(*) from public.staff_list())+(select count(*) from public.leave_list(pg_temp.td()-99,pg_temp.td()+99)),0::bigint); select pg_temp.no('퇴사자는 자기 서류도 못 올림',$$insert into storage.objects(bucket_id,name) values('hr',pg_temp.dp('알바','3'))$$);
select pg_temp.be('점장'); select pg_temp.is('퇴사 기록은 남음',(select left_on from public.staff_list() where member_id=pg_temp.uid('알바')),pg_temp.td()); select public.set_left(pg_temp.uid('알바'),null) \g /dev/null
select pg_temp.is('퇴사 취소',pg_temp.act('알바'),true); select public.set_left(pg_temp.uid('알바'),pg_temp.td()) \g /dev/null
select public.set_member_active(pg_temp.uid('알바'),true) \g /dev/null
reset role; select private.close_left(); select pg_temp.is('이용 정지를 풀면 다시 막히지 않음',pg_temp.act('알바'),true);

-- 완성 이미지 공유
create function pg_temp.fp(k text,e text) returns text language sql as $$ select auth.uid()||'/'||k||e $$; 
select pg_temp.be('디'); insert into storage.objects(bucket_id,name) values('finals',pg_temp.fp('a','.pdf')),('finals',pg_temp.fp('b','.jpg')),('finals',pg_temp.fp('c','.jpg'));
select pg_temp.is('고를 사람: 마케터와 매장, 점장만 미리',(select string_agg(m.name||case when t.preset then '*' else '' end,',' order by m.name) from public.final_targets(pg_temp.sid('대목')) t join public.members m on m.id=t.member_id),'마1,매니저,점장*,점주');
select pg_temp.is('담당 밖 매장은 비어 있음',(select count(*) from public.final_targets(pg_temp.sid('스케줄 성수'))),0::bigint);
create function pg_temp.sh(s text,t text,pa text,who text[],b text default 'finals',pv text default null,ti bigint default null) returns bigint language sql as $$ select public.share_final(jsonb_build_object('store_id',pg_temp.sid(s),'make','POP','title',t,'bucket',b,'path',pa,'preview',pv,'name','원본.pdf','size',100,'task_id',ti),(select coalesce(array_agg(pg_temp.uid(x)),'{}') from unnest(who) x)) $$;
select pg_temp.no('담당 밖 매장 공유 불가',$$select pg_temp.sh('스케줄 성수','x',pg_temp.fp('a','.pdf'),'{마1}')$$); select pg_temp.no('다른 회사 마케터 불가',$$select pg_temp.sh('대목','x',pg_temp.fp('a','.pdf'),'{마2}')$$); select pg_temp.no('직원에게 공유 불가',$$select pg_temp.sh('대목','x',pg_temp.fp('a','.pdf'),'{직원}')$$); select pg_temp.no('받는 사람 없이 불가',$$select pg_temp.sh('대목','x',pg_temp.fp('a','.pdf'),'{}')$$); select pg_temp.no('남의 파일 불가',$$select pg_temp.sh('대목','x',pg_temp.uid('마1')||'/a.pdf','{마1}')$$);
select pg_temp.sh('대목','완성포스터',pg_temp.fp('a','.pdf'),'{점장}','finals',pg_temp.fp('b','.jpg')) \g /dev/null
select pg_temp.no('공유한 파일은 못 지움',$$delete from storage.objects where bucket_id='finals' and name=pg_temp.fp('a','.pdf')$$);
select pg_temp.be('마1'); select pg_temp.is('공유받지 않은 마케터에게 안 보임',(select count(*) from public.finals)+(select count(*) from storage.objects where bucket_id='finals'),0::bigint); select pg_temp.no('답장도 불가',$$select public.say_final(pg_temp.fi('완성포스터'),'x')$$);
select pg_temp.be('점주'); select pg_temp.is('공유받지 않은 점주에게 안 보임',(select count(*) from public.finals),0::bigint); select pg_temp.no('공유받지 않은 매장 사람은 출력 표시 불가',$$select public.step_final(pg_temp.fi('완성포스터'),1)$$);
select pg_temp.be('팀장'); select pg_temp.is('팀장은 봄',(select count(*) from public.finals)+(select count(*) from storage.objects where bucket_id='finals'),3::bigint); select pg_temp.no('팀장은 대신 적용 못 누름',$$select public.step_final(pg_temp.fi('완성포스터'),2)$$);
select pg_temp.be('점장'); select pg_temp.is('점장은 원본과 미리보기를 엶',(select count(*) from storage.objects where bucket_id='finals'),2::bigint); select public.see_final(pg_temp.fi('완성포스터'),true) \g /dev/null
select public.say_final(pg_temp.fi('완성포스터'),'잘 받았어요') \g /dev/null
select public.step_final(pg_temp.fi('완성포스터'),1) \g /dev/null
insert into storage.objects(bucket_id,name) values('finals',pg_temp.fp('붙임','.jpg')); select public.step_final(pg_temp.fi('완성포스터'),2,pg_temp.fp('붙임','.jpg')) \g /dev/null
select pg_temp.be('디'); select pg_temp.is('디자이너가 상태를 봄',(select (printed_by=pg_temp.uid('점장'))||''||(applied_by=pg_temp.uid('점장'))||(photo is not null) from public.finals where title='완성포스터'),'truetruetrue'); select pg_temp.is('확인과 답장',(select count(*) from public.final_people where ok_at is not null)+(select count(*) from public.final_notes),2::bigint); select pg_temp.is('붙인 사진을 봄',(select count(*) from storage.objects where bucket_id='finals' and name like '%붙임%'),1::bigint);
select pg_temp.be('점장'); select public.step_final(pg_temp.fi('완성포스터'),0) \g /dev/null
select pg_temp.is('되돌리기',(select printed_at is null and applied_at is null from public.finals where title='완성포스터'),true);
-- 시안에서 고르기: 받은 사람은 업무를 못 봐도 그 파일은 열린다
select pg_temp.be('디'); insert into storage.objects(bucket_id,name) values('designs','1/b.jpg'); select pg_temp.sh('대목','시안완성','1/b.jpg','{마1}','designs',null,1) \g /dev/null
select pg_temp.no('다른 매장 시안 불가',$$select pg_temp.sh('해정집','x','1/b.jpg','{마1}','designs',null,1)$$);
reset role; alter table public.tasks disable trigger user; update public.tasks set shared=false,created_by=pg_temp.uid('마1') where id=1; alter table public.tasks enable trigger user; select pg_temp.be('점주'); select pg_temp.is('공유 전 시안은 매장에 안 보임',(select count(*) from storage.objects where name='1/b.jpg'),0::bigint);
select pg_temp.be('디'); select pg_temp.sh('대목','시안완성2','1/b.jpg','{점주}','designs',null,1) \g /dev/null
select pg_temp.be('점주'); select pg_temp.is('공유받으면 시안 파일이 열림',(select count(*) from storage.objects where name='1/b.jpg'),1::bigint); select pg_temp.no('남이 공유한 것 지우기 불가',$$select public.drop_final(pg_temp.fi('시안완성2'))$$);
-- 3일 뒤 알림은 매장에만, 적용하면 멈춤
reset role; create temp table told(ids uuid[],t text); grant all on told to public; create or replace function private.notify(p_ids uuid[],p_title text,p_body text,p_url text) returns void language sql security definer set search_path='' as $$ insert into pg_temp.told values(p_ids,p_title) $$;
select private.remind_finals(pg_temp.td()+2); select pg_temp.is('2일째는 조용',(select count(*) from told),0::bigint); select private.remind_finals(pg_temp.td()+3); select pg_temp.is('3일째 매장 사람에게만',(select string_agg(t||cardinality(ids),',' order by t) from told where cardinality(ids)>0),'아직 매장에 적용 전이에요: 시안완성21,아직 매장에 적용 전이에요: 완성포스터1');
delete from told; update public.finals set applied_at=now(); select private.remind_finals(pg_temp.td()+3); select pg_temp.is('적용하면 멈춤',(select count(*) from told),0::bigint);
