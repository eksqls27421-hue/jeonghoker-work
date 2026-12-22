-- 디자인과 경리도 마케터처럼 담당 회사만 본다 (직원마다 회사를 지정)
create or replace function private.can_see(p_company text,p_store uuid,p_kind text,p_shared boolean,p_by uuid,p_who uuid,p_cost boolean,p_visit timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from private.me() m where
  (m.r).see_all
  or ((m.r).side='hq' and (p_by=m.id or p_who=m.id))
  or (((m.r).see_company or ((m.r).see_design and p_kind='design') or ((m.r).see_paid and p_cost))
      and exists(select 1 from public.member_companies c where c.member_id=m.id and c.company_id=p_company))
  or ((m.r).side='store' and (p_shared or p_by=m.id) and (not (m.r).visits_only or p_visit is not null)
      and exists(select 1 from public.member_stores s where s.member_id=m.id and s.store_id=p_store))) $$;
drop policy c on public.tasks;
create policy c on public.tasks for insert to authenticated with check ((select private.has('can_create')) and private.can_see(company_id,store_id,kind,shared,created_by,null,false,visit_at)
  and (kind='design' or not (select private.has('see_design')))
  and (not ((select private.has('see_company')) or (select private.has('see_design'))) or exists(select 1 from public.member_companies c where c.member_id=(select auth.uid()) and c.company_id=tasks.company_id)));
drop policy u on public.tasks;
create policy u on public.tasks for update to authenticated
  using (private.judges(id) or (kind='design' and (select private.has('can_draw')) and private.sees(id)) or (assignee=(select auth.uid())))
  with check (private.can_see(company_id,store_id,kind,shared,created_by,assignee,has_cost,visit_at));
