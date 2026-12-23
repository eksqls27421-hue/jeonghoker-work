-- VOC 글, 체험단 시트 받기 검사 (photos.sql 다음에 같은 연결에서 실행)
reset role;
create schema if not exists net; create or replace function net.http_post(url text,body jsonb) returns bigint language sql as $$ select 1::bigint $$;
create function pg_temp.api() returns void language plpgsql as $$ begin reset role; perform set_config('request.jwt.claims','',false); set role anon; end $$;
create function pg_temp.at(n numeric) returns text language sql as $$ select (date_trunc('minute',now())+n*interval '1 hour')::text $$;
create function pg_temp.row(k text,h numeric,st text default 'wait',pp text default '2인') returns jsonb language sql as $$ select jsonb_build_object('key',k,'no',1,'name',k,'visit_at',pg_temp.at(h),'people',pp,'state',st,'post_url','javascript:x') $$;
create function pg_temp.lst(i text,nm text,rows jsonb,act boolean default true) returns jsonb language sql as $$ select jsonb_strip_nulls(jsonb_build_object('id',i,'name',nm,'kind','trial','active',act,'goal','10팀','rows',rows)) $$;
create function pg_temp.sent() returns text language sql security definer as $$ with d as (delete from private.outbox where kind='ready' returning note) select coalesce(string_agg(note->>'title'||'|'||(note->>'body')||'|'||jsonb_array_length(note->'ids'),E'\n'),'') from d $$;
create temp table k(v text); grant all on k to anon, authenticated;
insert into private.settings values('push_url','http://x/push') on conflict(key) do update set value=excluded.value;
insert into private.push_subs(endpoint,member_id,p256dh,auth) select 'https://fcm.googleapis.com/'||id,id,'p','a' from public.members where name in ('대표','마1','점장') on conflict do nothing;
select pg_temp.sent();

-- VOC 글
select pg_temp.be('점주'); select public.save_voc(null,pg_temp.sid('대목'),pg_temp.d(0),'voice','의견이에요'); select pg_temp.is('점주 VOC 글',(select body from public.voc_posts),'의견이에요');
reset role; select pg_temp.is('VOC 알림',(select pg_temp.sent()) ~ '^대목 VOC 의견\|점주: 의견이에요',true);
select pg_temp.be('점주'); select pg_temp.no('점주 다른 매장 VOC 불가','select public.save_voc(null,pg_temp.sid(''해정집''),pg_temp.d(0),''voice'',''x'')'); select pg_temp.no('빈 글 불가','select public.save_voc(null,pg_temp.sid(''대목''),pg_temp.d(0),''voice'','' '')');
select pg_temp.be('대표'); select public.save_voc(null,pg_temp.sid('대목'),pg_temp.d(0),'action','조치해요'); select pg_temp.is('대표는 두 글 다 봄',(select count(*) from public.voc_posts),2::bigint);
select pg_temp.no('남의 VOC 글 수정 불가','select public.save_voc((select id from public.voc_posts where body=''의견이에요''),null,null,''voice'',''x'')'); select pg_temp.no('남의 VOC 글 삭제 불가','select public.drop_voc((select id from public.voc_posts where body=''의견이에요''))'); select pg_temp.no('직접 쓰기 불가','update public.voc_posts set body=''x''');
select pg_temp.be('마1'); select pg_temp.is('담당 마케터는 봄',(select count(*) from public.voc_posts),2::bigint); select pg_temp.no('마케터는 VOC 글 못 씀','select public.save_voc(null,pg_temp.sid(''대목''),pg_temp.d(0),''voice'',''x'')');
select pg_temp.be('매니저'); select pg_temp.no('매니저는 VOC 글 못 씀','select public.save_voc(null,pg_temp.sid(''대목''),pg_temp.d(0),''voice'',''x'')');
select pg_temp.be('알바'); select pg_temp.is('알바는 VOC 글 안 보임',(select count(*) from public.voc_posts),0::bigint); select pg_temp.be('타점주'); select pg_temp.is('다른 매장 VOC 글 안 보임',(select count(*) from public.voc_posts),0::bigint);
select pg_temp.be('점주'); select public.save_voc((select id from public.voc_posts where body='의견이에요'),null,null,'voice','고친 의견'); select public.drop_voc((select id from public.voc_posts where body='고친 의견')); select pg_temp.is('내 글 고치고 지우기',(select count(*) from public.voc_posts),1::bigint);

-- 연결 열쇠
select pg_temp.no('관리자만 연결','select public.trial_setup(''m'',''b'')'); select pg_temp.is('관리자 아니면 상태 안 보임',(select public.sheet_status()),null::jsonb);
select pg_temp.be('팀장'); select pg_temp.is('시트 번호가 먼저',(select public.trial_setup()->>'need'),'true'); insert into k select public.trial_setup('m','b')->>'key'; select pg_temp.is('열쇠 길이',(select char_length(v)>=16 from k),true);
select pg_temp.api(); select pg_temp.no('틀린 열쇠 불가','select public.push_trials(''x'',''[{}]'')'); select pg_temp.no('열쇠 없이 목록 못 봄','select count(*) from public.trial_visits');

-- 처음 받기: 알림 없음
select pg_temp.is('처음 받기',(select public.push_trials((select v from k),jsonb_build_array(pg_temp.lst('L1','대목 2차',jsonb_build_array(pg_temp.row('가',30),pg_temp.row('나',50),pg_temp.row('다',-30,'done'))),pg_temp.lst('L2','거래처식당',jsonb_build_array(pg_temp.row('라',30))))))-'x','{"bad": [], "lists": 2}'::jsonb);
reset role; select pg_temp.is('처음에는 예약 알림 없음',pg_temp.sent() ~ '새 예약|변경|취소',false); select pg_temp.is('매장 찾기',(select string_agg(company_id||coalesce((select name from public.stores where id=store_id),'-'),',' order by id) from public.trial_lists),'jhk대목,wefun-'); select pg_temp.is('이상한 링크 버림',(select max(post_url) from public.trial_visits),'');
-- 바뀐 것만 알림
select pg_temp.api(); select public.push_trials((select v from k),jsonb_build_array(pg_temp.lst('L1','대목 2차',jsonb_build_array(pg_temp.row('가',31),pg_temp.row('마',60),pg_temp.row('다',-30,'done'))),pg_temp.lst('L2','거래처식당',null)));
reset role; create temp table m as select pg_temp.sent() t; select pg_temp.is('새 예약·변경·취소 알림',(select t ~ '^대목 2차 체험단 새 예약 1, 변경 1, 취소 1\|새 예약: .*마 2인\n변경: .*가 2인 \(전: .*\)\n취소: .*나 2인\|' from m),true); select pg_temp.is('안 읽은 목록은 그대로',(select count(*) from public.trial_visits where list_id='L2'),1::bigint);
select pg_temp.api(); select public.push_trials((select v from k),jsonb_build_array(pg_temp.lst('L1','대목 2차',jsonb_build_array(pg_temp.row('가',31),pg_temp.row('마',60),pg_temp.row('다',-31,'noshow'))),pg_temp.lst('L2','거래처식당',null))); reset role; select pg_temp.is('지난 방문은 알리지 않음',pg_temp.sent(),'');
select pg_temp.api(); select pg_temp.is('모두 사라지면 반영 안 함',(select public.push_trials((select v from k),jsonb_build_array(pg_temp.lst('L1','대목 2차','[]'),pg_temp.lst('L2','거래처식당',null)))->'bad'->>0) ~ '모두 사라져',true);
reset role; select pg_temp.is('그대로 남음',(select count(*) from public.trial_visits where list_id='L1'),3::bigint); select pg_temp.is('실패 알림 없음',pg_temp.sent(),'');
-- 보는 사람
select pg_temp.be('마1'); select pg_temp.is('정호커 마케터',(select string_agg(name||booked||visited||noshow,',') from public.trial_summary()),'대목 2차301'); select pg_temp.be('마2'); select pg_temp.is('위펀 마케터',(select string_agg(name,',') from public.trial_summary()),'거래처식당');
select pg_temp.be('알바'); select pg_temp.is('알바는 자기 매장 방문',(select count(*) from public.trial_visits),3::bigint); select pg_temp.be('타점주'); select pg_temp.is('다른 매장 체험단 안 보임',(select count(*) from public.trial_visits),0::bigint); select pg_temp.be('디'); select pg_temp.is('디자이너는 먹스타·체험단을 안 봄',(select count(*) from public.trial_lists),0::bigint);
select pg_temp.no('직접 고치기 불가','update public.trial_visits set name=''x'''); select pg_temp.no('로그인한 사람도 열쇠로 못 보냄','select public.push_trials((select v from k),''[{}]'')');
-- 목록에서 빠지면 끝난 것으로
select pg_temp.api(); select public.push_trials((select v from k),jsonb_build_array(pg_temp.lst('L1','대목 2차',null))); reset role; select pg_temp.is('빠진 목록은 끝남',(select string_agg(active::text,',' order by id) from public.trial_lists),'true,false');

-- 먹스타: 같은 길로 받고, 계정 주소도 받는다
select pg_temp.api(); select pg_temp.is('먹스타 받기',(select public.push_trials((select v from k),jsonb_build_array(pg_temp.lst('muk:대목','대목',jsonb_build_array(pg_temp.row('바',30)||'{"offer":"일본 · 릴스","link":"https://www.instagram.com/x/"}'))||'{"kind":"mukstar"}')))->'bad','[]'::jsonb);
select public.push_trials((select v from k),jsonb_build_array(pg_temp.lst('muk:대목','대목','[]')||'{"kind":"mukstar"}')); reset role; select pg_temp.is('마지막 먹스타 취소 알림',(select pg_temp.sent()) ~ '^대목 먹스타 취소 1\|취소: .*바 2인\|',true);
select pg_temp.api(); select public.push_trials((select v from k),jsonb_build_array(pg_temp.lst('muk:대목','대목',jsonb_build_array(pg_temp.row('바',30)||'{"link":"javascript:x"}'))||'{"kind":"mukstar"}')); reset role; select pg_temp.is('이상한 계정 주소 버림',(select link from public.trial_visits where list_id='muk:대목'),''); select pg_temp.is('먹스타 새 예약 알림',(select pg_temp.sent()) ~ '^대목 먹스타 새 예약 1\|',true);

-- 새 열쇠를 만들면 예전 것은 못 쓴다
select pg_temp.be('팀장'); select public.trial_setup(); select pg_temp.api(); select pg_temp.no('예전 열쇠 불가','select public.push_trials((select v from k),''[{}]'')'); reset role;

-- 수집기: 예약·리뷰 받기
delete from public.boards;
create function pg_temp.it(s text,k text,d jsonb,q boolean default false) returns jsonb language sql as $$ select jsonb_build_object('store',s,'day',pg_temp.d(0),'kind',k,'data',d,'quiet',q) $$;
select pg_temp.be('점장'); select pg_temp.no('점장은 수집기 연결 불가','select public.collect_setup()'); select pg_temp.be('팀장'); create temp table c as select public.collect_setup() v; grant all on c to anon;
create function pg_temp.pb(variadic i jsonb[]) returns jsonb language sql as $$ select public.push_boards((select v from c),to_jsonb(i)) $$;
select pg_temp.api(); select pg_temp.no('틀린 수집기 열쇠 불가','select public.push_boards(''x'',''[{}]'')'); select pg_temp.no('체험단 열쇠로는 불가','select public.push_boards((select v from k),''[{}]'')');
select pg_temp.is('예약·리뷰 받기',pg_temp.pb(pg_temp.it('대목','book','{"rows":[{"t":"12:00","p":4,"n":"예시"},{"t":"18:00","p":2}]}'),pg_temp.it('대목','voc','{"list":[{"src":"naver","star":2,"text":"짜요","bad":true}],"sum":{"summary":"요약이에요"},"reply":[0,1]}'),pg_temp.it('없는곳','book','{"rows":[]}'),pg_temp.it('대목','sales','{"sales":1}')),'{"bad": ["없는곳: 없는 매장이에요", "대목: 날짜나 내용이 맞지 않아요"], "saved": 2}'::jsonb);
reset role; update m set t=pg_temp.sent(); select pg_temp.is('예약 알림',(select t ~ '대목 예약 2팀\|6명' and t ~ '대목 리뷰 1건\|요약이에요' from m),true);
select pg_temp.api(); select pg_temp.pb(pg_temp.it('대목','book','{"rows":[{"t":"12:00","p":5}]}')); reset role; select pg_temp.is('같은 날 다시 알리지 않음',pg_temp.sent(),''); select pg_temp.is('새 예약으로 바뀜',(select data#>>'{rows,0,p}' from public.boards where kind='book'),'5');
select pg_temp.be('점장'); select public.save_board(pg_temp.sid('대목'),pg_temp.d(0),'book','{"rows":[{"t":"12:00","p":5},{"t":"19:00","p":3,"hand":true}],"auto":true}'); select public.save_board(pg_temp.sid('대목'),pg_temp.d(0),'voc','{"list":[{"src":"naver","star":2,"text":"짜요"}]}');
select pg_temp.is('사람이 저장하면 자동 표시 사라짐',(select count(*) from public.boards where data ? 'auto'),0::bigint);
select pg_temp.api(); select pg_temp.pb(pg_temp.it('대목','book','{"rows":[{"t":"13:00","p":6}]}'),pg_temp.it('대목','voc','{"list":[{"src":"naver","star":2,"text":"짜요","bad":true}],"reply":[1,1]}'));
select pg_temp.be('점장'); select pg_temp.is('손으로 더한 예약은 남음',(select string_agg(x->>'t',',') from public.boards,jsonb_array_elements(data->'rows') x where kind='book'),'13:00,19:00'); select pg_temp.is('사람이 고친 리뷰 표시는 남고 답글 수만 새로',(select (data#>>'{list,0,bad}' is null)||(data->>'reply') from public.boards where kind='voc'),'true[1, 1]');
select pg_temp.be('팀장'); select pg_temp.is('연결 상태',(select (public.sheet_status()->>'boards') is not null),true); reset role;
select pg_temp.api(); select pg_temp.no('틀린 열쇠로 로그인 상태 불가','select public.push_logins(''x'',''[{}]'')');
select pg_temp.is('로그인 상태 받기',public.push_logins((select v from c),'[{"store":"대목","site":"naver","ok":true},{"store":"대목","site":"catch","ok":false},{"store":"없는곳","site":"naver","ok":true}]'),2);
reset role; select pg_temp.is('풀린 로그인 알림',pg_temp.sent() ~ '^대목 캐치테이블 로그인 필요\|[^\n]*$',true); select pg_temp.api(); select public.push_logins((select v from c),'[{"store":"대목","site":"catch","ok":false}]'); reset role; select pg_temp.is('같은 상태는 다시 알리지 않음',pg_temp.sent(),'');
select pg_temp.be('마1'); select pg_temp.is('담당 마케터가 봄',(select count(*) from public.site_logins),2::bigint); select pg_temp.be('점주'); select pg_temp.is('매장은 안 보임',(select count(*) from public.site_logins),0::bigint); reset role;

-- 매출 시트
select pg_temp.be('팀장'); create temp table w as select public.trial_setup(p_sales=>'시트') v; grant all on w to anon, authenticated; select pg_temp.is('시트 번호 네 개',(select v-'key' from w),'{"bot":"b","muk":"","master":"m","sales":"시트","dazong":"","pay":""}'::jsonb);
create function pg_temp.ps(variadic i jsonb[]) returns jsonb language sql as $$ select public.push_sales((select v->>'key' from w),to_jsonb(i)) $$;
create function pg_temp.sl(s text,d int,n bigint) returns jsonb language sql as $$ select jsonb_build_object('store',s,'day',pg_temp.d(d),'sales',n) $$;
reset role; create function pg_temp.sold(s text,d int) returns text language sql security definer as $$ select data->>'sales' from public.boards where kind='sales' and store_id=pg_temp.sid(s) and day=pg_temp.d(d) $$;
select pg_temp.api(); select pg_temp.no('틀린 열쇠로 매출 불가','select public.push_sales(''x'',''[{}]'')'); select pg_temp.no('수집기 열쇠로 매출 불가','select public.push_sales((select v from c),''[{}]'')');
select pg_temp.is('매출 받기',pg_temp.ps(pg_temp.sl('대목',40,1000),pg_temp.sl('샤브 합정',40,2000),pg_temp.sl('우나용산',40,3000),pg_temp.sl('없는곳',40,1),pg_temp.sl('대목',-3,9)),'{"bad": ["없는곳"], "saved": 3}'::jsonb);
select pg_temp.is('같은 숫자는 그대로',pg_temp.ps(pg_temp.sl('대목',40,1000))->>'saved','0'); select pg_temp.is('바뀐 숫자만 고침',pg_temp.ps(pg_temp.sl('대목',40,1100),pg_temp.sl('우나용산',40,3000))->>'saved','1');
reset role; select pg_temp.is('이름이 달라도 같은 매장',(select data->>'sales' from public.boards b join public.stores s on s.id=b.store_id where b.kind='sales' and s.name like '샤브인서울%합정' and b.day=pg_temp.d(40)),'2000'); select pg_temp.is('매출은 알리지 않음',pg_temp.sent(),'');
select pg_temp.be('대표'); select public.save_board(pg_temp.sid('대목'),pg_temp.d(40),'sales','{"sales":5000}'); select pg_temp.api(); select pg_temp.ps(pg_temp.sl('대목',40,1200)); reset role; select pg_temp.is('본사가 적은 숫자는 지킴',pg_temp.sold('대목',40),'5000');
select pg_temp.be('대표'); select public.save_board(pg_temp.sid('대목'),pg_temp.d(40),'sales','{}'); select pg_temp.api(); select pg_temp.ps(pg_temp.sl('대목',40,1200)); reset role; select pg_temp.is('지우면 다시 시트 숫자',pg_temp.sold('대목',40),'1200');
select pg_temp.be('타점주'); select pg_temp.is('다른 매장 매출 안 보임',(select count(*) from public.boards where kind='sales' and store_id=pg_temp.sid('대목')),0::bigint); select pg_temp.be('알바'); select pg_temp.is('알바는 매출 안 보임',(select count(*) from public.boards where kind='sales'),0::bigint);
select pg_temp.be('팀장'); select pg_temp.is('매출 연결 상태',(select (s->>'sales') is not null and s->'sheets'='["sales"]' from public.sheet_status() s),true); reset role;

-- 따종 입점 기간과 대행사 입금현황
create function pg_temp.pt(k text,r text) returns int language sql as $$ select public.push_tables((select v->>'key' from w),k,r::jsonb) $$;
select pg_temp.api(); select pg_temp.no('틀린 열쇠로 표 불가','select public.push_tables(''x'',''pay'',''[{}]'')'); select pg_temp.no('모르는 표 불가','select pg_temp.pt(''etc'',''[{}]'')'); select pg_temp.no('빈 표는 지우지 않음','select pg_temp.pt(''pay'',''[]'')');
select pg_temp.is('입금현황 받기',pg_temp.pt('pay','[{"store":"대목","agency":"가","co":"jhk"},{"store":"우나 마곡(인계)","agency":"나","co":"jhk"},{"store":"스케줄 성수","agency":"다","co":"schedule"},{"store":"","agency":"라","co":"schedule"}]'),4);
select pg_temp.is('따종 받기',pg_temp.pt('dazong',jsonb_build_array(jsonb_build_object('store','대목 합정점','to',pg_temp.d(-30)),jsonb_build_object('store','거래처','to',pg_temp.d(-29)))::text),2);
reset role; select pg_temp.is('매장 이름으로 회사 나눔',(select string_agg(kind||company_id||jsonb_array_length(rows),',' order by kind,company_id) from public.sheet_lists),'dazongjhk1,dazongwefun1,payjhk2,payschedule2');
select pg_temp.is('따종 30일 전 알림',(select case when extract(hour from now() at time zone 'Asia/Seoul')>=9 then t ~ '^대목 합정점 따종 입점 30일 남음' and t !~ '거래처' else t='' end from (select pg_temp.sent() t) x),true);
select pg_temp.api(); select pg_temp.pt('pay','[{"store":"대목","agency":"가"}]'); reset role; select pg_temp.is('표에서 빠진 회사는 지움',(select string_agg(company_id,',') from public.sheet_lists where kind='pay'),'jhk');
select pg_temp.be('대표'); select pg_temp.is('대표는 모두',(select count(*) from public.sheet_lists),3::bigint); select pg_temp.be('마1'); select pg_temp.is('마케터는 입금현황 안 보임',(select count(*) from public.sheet_lists where kind='pay'),0::bigint); select pg_temp.is('마케터는 담당 회사 따종만',(select count(*)>0 and bool_and(exists(select 1 from public.member_companies c where c.member_id=auth.uid() and c.company_id=l.company_id)) from public.sheet_lists l),true);
select pg_temp.be('점장'); select pg_temp.is('점장은 둘 다 안 보임',(select count(*) from public.sheet_lists),0::bigint); select pg_temp.no('직접 못 고침','delete from public.sheet_lists'); reset role;
