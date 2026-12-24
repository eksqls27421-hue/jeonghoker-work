import { useEffect, useState } from "react";
import { loadShootPlans, type ShootPlan, type Task } from "../api";
import { ShootAsk, shootSide } from "./ShootPlan";
import { fmtDay, homeDay, joinedStores, inCo, manages, myCompanies, storeCo, today, useApp, won } from "../lib";
import { Alerts } from "./Alerts";
import { usePlan, type Item } from "../plan";
import { PlanRow } from "./Calendar";
import { PunchCard, punches } from "./Clock";
import { ShopToday } from "./ShopToday";
import { BossTiles, StoreTodos } from "./Boss";
import { InstallCard } from "./Install";
import { ApprovalPanel, waitingApprovals } from "../approve";
import { byFirst } from "../marks";
import { MyWork } from "./Todo";
import { Desk } from "./Desk";
import { BookToday } from "./BookView";
import { OrderButton } from "../order";
import { Page, TaskList } from "../ui";

type Tile = { id: string; name: string; tone: string; items: Task[]; hint: string; empty: string; /** 있으면 목록 대신 그 화면으로 간다 */ go?: string; n?: number; /** 달력에서 온 일정 */ plan?: Item[] };

export function Home() {
  const a = useApp(), r = a.role, now = today(), go = a.tasks.filter((t) => t.status < 3), money = (n: number) => a.tasks.filter((t) => t.cost_status === n);
  const sum = (l: Task[]) => won(l.reduce((x, t) => x + (t.amount ?? 0), 0)), first = (l: Task[], none: string) => [...l].sort(byFirst(a))[0]?.title ?? none;
  const mine = go.filter((t) => t.assignee === a.me.id), dueMine = (r.see_all ? go : mine).filter((t) => t.due && t.due <= now);
  const check = go.filter((t) => t.kind === "design" && t.status === 2), fresh = go.filter((t) => t.status === 0);
  const T = (id: string, name: string, tone: string, items: Task[], empty: string, hint = first(items, empty)): Tile => ({ id, name, tone, items, hint, empty });
  const { items: whole } = usePlan(now, 15), plan = whole.filter((x) => !x.cancelled), when = (x: Item) => `${x.day === now ? "" : `${fmtDay(x.day)} `}${x.at}`.trim(), P = (id: string, name: string, tone: string, l: Item[], empty: string): Tile => ({ id, name, tone, items: [], plan: l, n: l.length, empty, hint: l.length ? `${when(l[0])} ${l[0].title}` : empty });
  // 오늘 할 일과 연락은 맨 위 세 칸(Desk)에 있으므로 아래 칸에는 그 밖의 것만 둔다
  // 업무에 적은 촬영과 시트에서 온 먹스타·체험단은 한 칸에 모으고 같은 건은 한 번만 센다
  const shoots = plan.filter((x) => x.type === "visit"), coming = P("coming", "다음 방문·촬영", "mint", shoots.filter((x) => x.day > now), "예정된 방문이 없어요");
  const G = (id: string, name: string, tone: string, n: number, hint: string, go: string): Tile => ({ id, name, tone, items: [], n, hint, go, empty: "" });
  const day = homeDay(a), here = joinedStores(a), shops = a.stores.filter((s) => s.active && here.has(s.id) && inCo(a, s.company_id) && (r.side === "store" || r.see_all || a.memberCompanies.some((c) => c.member_id === a.me.id && c.company_id === s.company_id))), halls = a.dayRows.filter((x) => shops.some((s) => s.id === x.store_id) && x.part === "hall" && x.sales !== null && inCo(a, storeCo(a, x.store_id)));
  const report = !shops.length || r.can_report ? [] : r.see_report ? [G("report", `${fmtDay(day)} 매장 보고`, "sky", halls.length, halls.length < shops.length ? `${shops.length}곳 중, ${shops.length - halls.length}곳 남음` : "모두 올렸어요", "reports")] : [];
  const pays = a.waiting.filter((w) => inCo(a, w.company_id)), ask = pays.filter((w) => w.status === 0), back = pays.filter((w) => w.status === 2 && w.created_by === a.me.id), backTile = back.length ? [G("back", "다시 확인할 지출", "lemon", back.length, back[0].payee, "pay")] : [];
  let tiles: Tile[];
  if (r.see_paid) tiles = [G("ask", "입금 요청", "rose", ask.length, ask.length ? won(ask.reduce((x, y) => x + y.amount, 0)) : "입금할 건이 없어요", "pay"), T("pay", "지급할 업무 비용", "rose", money(1), "지급할 건이 없어요", sum(money(1))), ...report];
  else if (r.visits_only) tiles = [coming];
  else if (r.side === "store") tiles = [...backTile, coming, ...(r.can_art ? [T("check", "의견 남길 시안", "rose", check, "확인할 시안이 없어요")] : [])];
  else if (r.see_design) tiles = [P("shoot", "촬영 스케줄", "sky", shoots.filter((x) => !x.done), "2주 안에 촬영이 없어요"), P("menu", "출시 예정 신메뉴", "mint", plan.filter((x) => x.type === "menu"), "2주 안에 바뀌는 메뉴가 없어요"), T("new", "새 요청", "rose", fresh, "새 요청이 없어요"), T("doing", "작업 중", "peach", go.filter((t) => t.status === 1), "작업 중인 시안이 없어요"), T("check", "확인 기다리는 중", "lemon", check, "확인 대기가 없어요")];
  else tiles = [
    T("new", "새 요청", "rose", fresh, "새 요청이 없어요"), T("check", "확인할 시안", "lilac", check, "확인할 시안이 없어요"), coming, ...report, ...backTile];
  const [dates, setDates] = useState<ShootPlan[]>([]), beat = a.tick.tasks; useEffect(() => { let on = true; loadShootPlans().then((x) => on && setDates(x), () => { /* 못 읽으면 요청 목록에서 볼 수 있다 */ }); return () => { on = false; }; }, [beat, a.tasks]);
  // 촬영 날짜에 내가 답할 차례인 요청
  const asked = dates.flatMap((p) => go.filter((t) => t.id === p.task_id && shootSide(a, t)[p.state === "ask" ? "shoots" : "asks"]));
  // @·#으로 보낸 일의 진행. 받은 일은 위의 ‘온 연락’에 있다
  const sent = go.filter((t) => t.ordered && t.created_by === a.me.id); if (sent.length) tiles.unshift(T("sent", "보낸 지시·요청", "sky", sent, ""));
  const shop = new Set(a.memberStores.filter((m) => m.member_id === a.me.id).map((m) => m.store_id)), taken = go.filter((t) => t.ordered && t.status > 0 && t.created_by !== a.me.id && (t.assignee ? t.assignee === a.me.id : r.side === "store" && shop.has(t.store_id!)));
  if (taken.length) tiles.unshift(T("taken", "받아서 하는 일", "peach", taken, ""));
  const waits = waitingApprovals(a);
  const [sel, setSel] = useState<string | null>(null), cur = tiles.find((t) => t.id === sel);
  return (
    <Page title={`${a.me.name}님, 안녕하세요`} action={<div className="btns">{r.side === "hq" && <OrderButton />}{!r.see_paid && <ShootAsk />}{r.can_create && <button className="main" onClick={() => a.create()}>{r.side === "store" ? "본사에 요청하기" : "업무 추가"}</button>}</div>}>
      {punches(a) && <PunchCard />}
      <Alerts />
      <Desk plan={plan.filter((x) => x.day === now)} due={dueMine} asked={asked} report={r.can_report ? { day, names: shops.filter((x) => !halls.some((h) => h.store_id === x.id)).map((x) => x.name) } : undefined} onApprove={() => setSel("ok")} />
      {r.side === "store" && <ShopToday />}
      <InstallCard />
      {r.see_all && <><BossTiles open={sel === "ok"} onApprove={() => setSel(sel === "ok" ? null : "ok")} approve={{ n: waits.length, hint: waits[0]?.title ?? "기다리는 승인이 없어요" }}>{sel === "ok" && <ApprovalPanel />}</BossTiles></>}
      {r.side === "hq" && !r.see_design && !r.see_paid && <BookToday />}
      {r.see_all && <><StoreTodos items={a.tasks} />
        <div className="chips" role="group" aria-label="그 밖의 소식">{tiles.filter((t) => t.id !== "report" && (t.n ?? t.items.length) > 0).map((t) => <button key={t.id} aria-pressed={sel === t.id} onClick={() => { if (t.go !== undefined) location.hash = `#/${t.go}`; else setSel(sel === t.id ? null : t.id); }}>{t.name} {t.n ?? t.items.length}</button>)}</div></>}
      {!r.see_all && <div className="tiles">{tiles.map((t) => (
        <button key={t.id} className={`tile ${t.tone}`} aria-expanded={t.go ? undefined : sel === t.id} onClick={() => { if (t.go !== undefined) location.hash = `#/${t.go}`; else setSel(sel === t.id ? null : t.id); }}><span>{t.name}</span><strong>{t.n ?? t.items.length}</strong><small>{t.hint}</small></button>))}
      </div>}
      {r.see_paid && <MyWork />}
      {cur && cur.id !== "ok" && <section className="panel"><h2>{cur.name}</h2>
        {cur.plan ? (cur.plan.length ? <div className="list">{cur.plan.map((x) => <PlanRow key={x.key} x={x} withDay={x.day !== now} />)}</div> : <p className="empty">{cur.empty}.</p>) : <TaskList items={cur.items} empty={cur.empty + "."} />}</section>}
      {manages(a) && !r.see_all && !a.co && myCompanies(a).length > 1 && <section className="panel"><h2>회사별 진행</h2><div className="cos">{myCompanies(a).map((c) => {
        const l = go.filter((t) => t.company_id === c.id), n = (s: number) => l.filter((t) => t.status === s).length;
        return <button key={c.id} className="co" onClick={() => a.setCo(c.id)}><b>{c.name}</b><span className="bar" aria-hidden="true">{[0, 1, 2].map((s) => n(s) > 0 && <i key={s} className={`s${s}`} style={{ flex: n(s) }} />)}</span><small>{l.length ? `요청 ${n(0)} · 진행 ${n(1)} · 확인 ${n(2)}` : "진행 중인 업무 없음"}</small></button>;
      })}</div></section>}
    </Page>
  );
}
