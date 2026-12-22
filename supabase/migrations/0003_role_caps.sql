-- 스케줄·위펀은 디자인 담당이 없어 마케터가 시안을 직접 올린다
update public.roles set can_draw=true where id='marketer';
-- 스케줄은 경리가 앱을 쓰지 않아 대표·팀장도 지급 완료로 표시할 수 있다
update public.roles set can_pay=true where id in ('ceo','lead');
