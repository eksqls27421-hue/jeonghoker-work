-- 지점 현황(예약·리뷰·매출·날씨) 권한 검사 (talk.sql 다음에 같은 연결에서 실행)
reset role;
create function pg_temp.d(n int) returns date language sql as $$ select (now() at time zone 'Asia/Seoul')::date-n $$;
create function pg_temp.bk(s text,n int default 0,k text default 'book') returns void language sql as $$ select public.save_board(pg_temp.sid(s),pg_temp.d(n),k,'{"rows":[{"t":"12:00","p":4,"n":"예시","tel":"0000","q":"창가"}]}') $$;
create function pg_temp.cnt(k text) returns bigint language sql as $$ select count(*) from public.boards where kind=k $$;
select pg_temp.be('점장'); select pg_temp.bk('대목'); select pg_temp.bk('대목',0,'voc'); select pg_temp.is('점장 예약·리뷰',pg_temp.cnt('book')+pg_temp.cnt('voc'),2::bigint);
select pg_temp.no('점장 다른 매장 불가','select pg_temp.bk(''해정집'')'); select pg_temp.no('점장 매출 대신 적기 불가','select pg_temp.bk(''대목'',0,''sales'')'); select pg_temp.no('매장은 날씨 불가','select public.save_board(null,pg_temp.d(0),''weather'',''{}'')');
select pg_temp.no('직접 쓰기 불가','update public.boards set day=day-1'); select pg_temp.no('직접 넣기 불가','insert into public.boards(store_id,day,kind,data,updated_by) values(null,current_date,''weather'',''{}'',auth.uid())'); select pg_temp.no('먼 날짜 불가','select pg_temp.bk(''대목'',-90)');
select pg_temp.be('직원'); select pg_temp.is('직원은 예약 원본을 바로 못 읽음',pg_temp.cnt('book'),0::bigint); select pg_temp.is('직원 예약: 이름·인원·요청만',(select data#>>'{rows,0}' from public.my_books(array[pg_temp.d(0)])),'{"n": "예시", "p": 4, "q": "창가", "t": "12:00"}'); select pg_temp.no('직원 쓰기 불가','select pg_temp.bk(''대목'')');
select pg_temp.be('알바'); select pg_temp.is('알바도 자기 매장 예약 봄',(select count(*) from public.my_books(array[pg_temp.d(0)])),1::bigint); select pg_temp.is('알바는 원본·매출·리뷰 안 보임',(select count(*) from public.boards),0::bigint);
select pg_temp.be('점장'); select pg_temp.is('점장은 원본으로 봄',(select count(*) from public.my_books(array[pg_temp.d(0)])),0::bigint); select pg_temp.be('타점주'); select pg_temp.is('다른 매장 예약 안 보임',pg_temp.cnt('book')+pg_temp.cnt('voc'),0::bigint);
select pg_temp.be('마1'); select pg_temp.bk('해정집'); select pg_temp.bk('해정집',0,'sales'); select public.save_board(null,pg_temp.d(0),'weather','{"성수":"맑음"}'); select public.save_board(null,pg_temp.d(0),'weather','{"성수":"흐림"}');
select pg_temp.is('마케터 담당 회사 예약',pg_temp.cnt('book'),2::bigint); select pg_temp.is('날씨는 하루 한 장',(select data->>'성수' from public.boards where kind='weather'),'흐림'); select pg_temp.no('날짜 종류 확인','select public.save_board(null,pg_temp.d(0),''book'',''{}'')');
select pg_temp.be('경'); select pg_temp.is('경리: 매출만',pg_temp.cnt('sales')*10+pg_temp.cnt('book')+pg_temp.cnt('voc'),10::bigint); select pg_temp.no('경리 쓰기 불가','select pg_temp.bk(''대목'',0,''sales'')');
select pg_temp.be('디'); select pg_temp.is('디자인: 예약·매출 안 보임',pg_temp.cnt('sales')+pg_temp.cnt('book')+pg_temp.cnt('voc'),0::bigint);
select pg_temp.be('점장'); select pg_temp.is('점장: 본사가 적은 다른 매장 매출 안 보임',pg_temp.cnt('sales'),0::bigint);
select pg_temp.bk('대목',40); select pg_temp.is('30일 지난 손님 정보 지움',(select data#>>'{rows,0}' from public.boards where day=pg_temp.d(40)),'{"p": 4, "t": "12:00"}'); select pg_temp.is('최근 것은 그대로',(select data#>>'{rows,0,n}' from public.boards where kind='book' and day=pg_temp.d(0)),'예시');
reset role; set role anon; select pg_temp.no('로그인 없이 불가','select count(*) from public.boards'); reset role;
