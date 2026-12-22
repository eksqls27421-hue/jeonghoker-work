import { useState } from "react";
import type { Task } from "../api";
import { byDue, dayKey, hm, manages, myCompanies, place, today, useApp, won } from "../lib";
import { Page, TaskList, TaskRow } from "../ui";

type Tile = { id: string; name: string; tone: string; items: Task[]; hint: string; empty: string };

export function Home() {
  const a = useApp(), r = a.role, now = today(), go = a.tasks.filter((t) => t.status < 3), money = (n: number) => a.tasks.filter((t) => t.cost_status === n);
  const sum = (l: Task[]) => won(l.reduce((x, t) => x + (t.amount ?? 0), 0)), first = (l: Task[], none: string) => [...l].sort(byDue)[0]?.title ?? none;
  const mine = go.filter((t) => t.assignee === a.me.id), dueMine = (r.see_all ? go : mine).filter((t) => t.due && t.due <= now);
  const check = go.filter((t) => t.kind === "design" && t.status === 2), fresh = go.filter((t) => t.status === 0), talk = a.tasks.filter((t) => t.unread > 0);
  const visits = go.filter((t) => t.visit_at && dayKey(t.visit_at) === now), coming = go.filter((t) => t.visit_at && dayKey(t.visit_at) > now);
  const T = (id: string, name: string, tone: string, items: Task[], empty: string, hint = first(items, empty)): Tile => ({ id, name, tone, items, hint, empty });
  const visitTiles = [T("visit", "오늘 방문", "sky", visits, "오늘 방문이 없어요", visits.length ? visits.map((t) => hm(t.visit_at!)).sort()[0] + "부터" : undefined), T("coming", "다음 방문", "mint", coming, "예정된 방문이 없어요")];
  const chat = T("talk", "새 대화", "peach", talk, "새 대화가 없어요");
  let tiles: Tile[];
  if (r.see_paid) tiles = [T("pay", "지급할 건", "rose", money(1), "지급할 건이 없어요", sum(money(1))), T("wait", "승인 기다리는 건", "lemon", money(0), "승인 대기가 없어요", sum(money(0))), chat, T("paid", "지급 완료", "mint", money(2), "최근 지급이 없어요", sum(money(2)))];
  else if (r.visits_only) tiles = visitTiles;
  else if (r.side === "store") tiles = [...visitTiles, ...(r.can_art ? [T("check", "의견 남길 시안", "rose", check, "확인할 시안이 없어요")] : []), chat];
  else if (r.see_design) tiles = [T("new", "새 요청", "rose", fresh, "새 요청이 없어요"), T("doing", "작업 중", "sky", go.filter((t) => t.status === 1), "작업 중인 시안이 없어요"), T("check", "확인 기다리는 중", "lemon", check, "확인 대기가 없어요"), chat];
  else tiles = [
    ...(r.see_all ? [T("ok", "승인할 비용", "rose", money(0), "승인할 비용이 없어요", sum(money(0)))] : [T("new", "새 요청", "rose", fresh, "새 요청이 없어요")]),
    T("due", r.see_all ? "오늘까지 끝낼 일" : "내가 오늘 끝낼 일", "lemon", dueMine, "밀린 일이 없어요"), T("check", "확인할 시안", "lilac", check, "확인할 시안이 없어요"), visitTiles[0], chat];
  const [sel, setSel] = useState<string | null>(null), cur = tiles.find((t) => t.id === sel);
  return (
    <Page title={`${a.me.name}님, 안녕하세요`} action={r.can_create && <button className="main" onClick={() => a.create()}>{r.side === "store" ? "본사에 요청하기" : "업무 추가"}</button>}>
      <div className="tiles">{tiles.map((t) => (
        <button key={t.id} className={`tile ${t.tone}`} aria-expanded={sel === t.id} onClick={() => setSel(sel === t.id ? null : t.id)}><span>{t.name}</span><strong>{t.items.length}</strong><small>{t.hint}</small></button>))}
      </div>
      {cur && <section className="panel"><h2>{cur.name}</h2>
        {["visit", "coming"].includes(cur.id) ? (cur.items.length ? <div className="list">{[...cur.items].sort((x, y) => x.visit_at!.localeCompare(y.visit_at!)).map((t) => <TaskRow key={t.id} t={t} note={`${cur.id === "coming" ? dayKey(t.visit_at!).slice(5).replace("-", "/") + " " : ""}${hm(t.visit_at!)} · ${place(a, t)}`} />)}</div> : <p className="empty">{cur.empty}</p>)
          : <TaskList items={cur.items} empty={cur.empty + "."} />}</section>}
      {manages(a) && !a.co && myCompanies(a).length > 1 && <section className="panel"><h2>회사별 진행</h2><div className="cos">{myCompanies(a).map((c) => {
        const l = go.filter((t) => t.company_id === c.id), n = (s: number) => l.filter((t) => t.status === s).length;
        return <button key={c.id} className="co" onClick={() => a.setCo(c.id)}><b>{c.name}</b><span className="bar" aria-hidden="true">{[0, 1, 2].map((s) => n(s) > 0 && <i key={s} className={`s${s}`} style={{ flex: n(s) }} />)}</span><small>{l.length ? `요청 ${n(0)} · 진행 ${n(1)} · 확인 ${n(2)}` : "진행 중인 업무 없음"}</small></button>;
      })}</div></section>}
    </Page>
  );
}
