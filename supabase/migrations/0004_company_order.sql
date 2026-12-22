-- 맨 위 회사 고르기 순서: 위펀, 정호커, 스케줄
update public.companies set sort=case id when 'wefun' then 1 when 'jhk' then 2 else 3 end;
