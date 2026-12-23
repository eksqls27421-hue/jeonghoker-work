import { useEffect, useState } from "react";
import { loadShootPlans, type ShootPlan, type Task } from "../api";
import { ShootAsk, shootSide } from "./ShootPlan";
import { fmtDay, homeDay, inCo, manages, myCompanies, roomName, storeCo, today, useApp, won } from "../lib";
import { Alerts } from "./Alerts";
import { usePlan, type Item } from "../plan";
import { PlanRow } from "./Calendar";
import { PunchCard, punches } from "./Clock";
import { ShopToday } from "./ShopToday";
import { BossTiles, StoreTodos } from "./Boss";
import { InstallCard } from "./Install";
import { ApprovalPanel, waitingApprovals } from "../approve";
import { byFirst, First } from "../marks";
import { OrderButton } from "../order";
import { Page, TaskList } from "../ui";

type Tile = { id: string; name: string; tone: string; items: Task[]; hint: string; empty: string; /** 있으면 목록 대신 그 화면으로 간다 */ go?: string; n?: number; /** 달력에서 온 일정 */ plan?: Item[] };

export function Home() {
  const a = useApp(), r = a.role, now = today(), go = a.tasks.filter((t) => t.status < 3), money = (n: number) => a.tasks.filter((t) => t.cost_status === n);
  const sum = (l: Task[]) => won(l.reduce((x, t) => x + (t.amount ?? 0), 0)), first = (l: Task[], none: string) => [...l].sort(byFirst(a))[0]?.title ?? none;
  const mine = go.filter((t) => t.assignee === a.me.id), dueMine = (r.see_all ? go : mine).filter((t) => t.due && t.due <= now);
  const check = go.filter((t) => t.kind === "design" && t.status === 2), fresh = go.filter((t) => t.status === 0), talk = a.tasks.filter((t) => t.unread > 0);
  const T = (id: string, name: string, tone: string, items: Task[], empty: string, hint = first(items, empty)): Tile => ({ id, name, tone, items, hint, empty });
  const { items: plan } = usePlan(now, 15), when = (x: Item) => `${x.day === now ? "" : `${fmtDay(x.day)} `}${x.at}`.trim(), P = (id: string, name: string, tone: string, l: Item[], empty: string): Tile => ({ id, name, tone, items: [], plan: l, n: l.length, empty, hint: l.length ? `${when(l[0])} ${l[0].title}` : empty });
  // 업무에 적은 촬영과 시트에서 온 먹스타·체험단은 한 칸에 모으고 같은 건은 한 번만 센다
  const shoots = plan.filter((x) => x.type === "visit"), visitToday = P("visit", "오늘 방문·촬영", "sky", shoots.filter((x) => x.day === now), "오늘 방문이나 촬영이 없어요"), visitTiles = [visitToday, P("coming", "다음 방문·촬영", "mint", shoots.filter((x) => x.day > now), "예정된 방문이 없어요")];
  const G = (id: string, name: string, tone: string, n: number, hint: string, go: string): Tile => ({ id, name, tone, items: [], n, hint, go, empty: "" });
  const fresh2 = a.rooms.filter((x) => x.unread > 0 && !x.muted && inCo(a, x.company_id)), notice = a.rooms.find((x) => x.kind === "notice" && x.unread > 0);
  const chat = G("talk", notice ? "새 공지와 대화" : "새 대화", "peach", fresh2.reduce((x, y) => x + y.unread, 0) + talk.reduce((x, y) => x + y.unread, 0), notice ? "읽지 않은 공지가 있어요" : [...fresh2.map((x) => roomName(a, x)), ...talk.map((t) => t.title)][0] ?? "새 대화가 없어요", "chat");
  const day = homeDay(a), halls = a.dayRows.filter((x) => x.part === "hall" && x.sales !== null && inCo(a, storeCo(a, x.store_id))), shops = a.stores.filter((s) => s.active && inCo(a, s.company_id) && (r.side === "store" || r.see_all || a.memberCompanies.some((c) => c.member_id === a.me.id && c.company_id === s.company_id)));
  const report = !shops.length ? [] : r.can_report ? [G("report", `${fmtDay(day)} 보고`, halls.length < shops.length ? "rose" : "mint", halls.length, halls.length < shops.length ? "아직 안 썼어요" : "올렸어요", "reports")] : r.see_report ? [G("report", `${fmtDay(day)} 매장 보고`, "sky", halls.length, halls.length < shops.length ? `${shops.length}곳 중, ${shops.length - halls.length}곳 남음` : "모두 올렸어요", "reports")] : [];
  const pays = a.waiting.filter((w) => inCo(a, w.company_id)), ask = pays.filter((w) => w.status === 0), back = pays.filter((w) => w.status === 2 && w.created_by === a.me.id), backTile = back.length ? [G("back", "다시 확인할 지출", "lemon", back.length, back[0].payee, "pay")] : [];
  let tiles: Tile[];
  if (r.see_paid) tiles = [G("ask", "입금 요청", "rose", ask.length, ask.length ? won(ask.reduce((x, y) => x + y.amount, 0)) : "입금할 건이 없어요", "pay"), T("pay", "지급할 업무 비용", "rose", money(1), "지급할 건이 없어요", sum(money(1))), chat, ...report];
  else if (r.visits_only) tiles = [...visitTiles, chat];
  else if (r.side === "store") tiles = [...report, ...backTile, chat, ...visitTiles, ...(r.can_art ? [T("check", "의견 남길 시안", "rose", check, "확인할 시안이 없어요")] : [])];
  else if (r.see_design) tiles = [P("shoot", "촬영 스케줄", "sky", shoots.filter((x) => !x.done), "2주 안에 촬영이 없어요"), P("menu", "출시 예정 신메뉴", "mint", plan.filter((x) => x.type === "menu"), "2주 안에 바뀌는 메뉴가 없어요"), T("new", "새 요청", "rose", fresh, "새 요청이 없어요"), T("doing", "작업 중", "peach", go.filter((t) => t.status === 1), "작업 중인 시안이 없어요"), T("check", "확인 기다리는 중", "lemon", check, "확인 대기가 없어요"), chat];
  else tiles = [
    T("new", "새 요청", "rose", fresh, "새 요청이 없어요"), T("due", r.see_all ? "오늘까지 끝낼 일" : "내가 오늘 끝낼 일", "lemon", dueMine, "밀린 일이 없어요"), T("check", "확인할 시안", "lilac", check, "확인할 시안이 없어요"), visitToday, ...report, ...backTile, chat];
  const [dates, setDates] = useState<ShootPlan[]>([]), beat = a.tick.tasks; useEffect(() => { let on = true; loadShootPlans().then((x) => on && setDates(x), () => { /* 못 읽으면 요청 목록에서 볼 수 있다 */ }); return () => { on = false; }; }, [beat, a.tasks]);
  // 촬영 날짜에 내가 답할 차례인 요청
  const asked = dates.flatMap((p) => go.filter((t) => t.id === p.task_id && shootSide(a, t)[p.state === "ask" ? "shoots" : "asks"]));
  if (asked.length) tiles.unshift(T("dates", "촬영 날짜 확인", "rose", asked, ""));
  const meets = plan.filter((x) => x.type === "event" && x.day === now); if (meets.length) tiles.unshift(P("meet", "오늘 일정", "lilac", meets, ""));
  // @·#으로 주고받은 일
  const shop = new Set(a.memberStores.filter((m) => m.member_id === a.me.id).map((m) => m.store_id)), orders = go.filter((t) => t.ordered), taken = orders.filter((t) => t.created_by !== a.me.id && (t.assignee ? t.assignee === a.me.id : r.side === "store" && shop.has(t.store_id!))), sent = orders.filter((t) => t.created_by === a.me.id);
  if (sent.length) tiles.unshift(T("sent", "보낸 지시·요청", "sky", sent, ""));
  if (taken.length) tiles.unshift(T("taken", "받은 지시·요청", "rose", taken, ""));
  const waits = waitingApprovals(a), sentBack = a.approvals.filter((x) => x.status === 2 && x.kind !== "report").flatMap((x) => a.tasks.filter((t) => t.id === x.ref && (x.asked_by === a.me.id || t.assignee === a.me.id))), badReport = a.approvals.filter((x) => x.status === 2 && x.kind === "report" && x.asked_by === a.me.id);
  if (sentBack.length) tiles.unshift(T("sentback", "대표님이 반려한 일", "rose", [...new Set(sentBack)], ""));
  if (badReport.length) tiles.unshift(G("badreport", "대표님이 반려한 보고", "rose", badReport.length, badReport[0].reason || badReport[0].title, `reports/${badReport[0].ref}`));
  const news = go.filter((t) => a.changes.includes(t.id));
  if (news.length) tiles.unshift(T("change", "새 메뉴 변경·특이사항", "rose", news, ""));
  if (a.signups.length) tiles.unshift(G("join", "가입 신청", "peach", a.signups.length, a.signups.map((s) => s.name).join(", "), "people"));
  const [sel, setSel] = useState<string | null>(null), cur = tiles.find((t) => t.id === sel);
  return (
    <Page title={`${a.me.name}님, 안녕하세요`} action={<div className="btns">{r.side === "hq" && <OrderButton />}{!r.see_paid && <ShootAsk />}{r.can_create && <button className="main" onClick={() => a.create()}>{r.side === "store" ? "본사에 요청하기" : "업무 추가"}</button>}</div>}>
      {punches(a) && <PunchCard />}
      <First />
      {r.side === "store" && <ShopToday />}
      <InstallCard />
      <Alerts />
      {r.see_all && <><BossTiles open={sel === "ok"} onApprove={() => setSel(sel === "ok" ? null : "ok")} approve={{ n: waits.length, hint: waits[0]?.title ?? "기다리는 승인이 없어요" }} />
        {sel === "ok" && <ApprovalPanel />}</>}
      {r.see_all && <><StoreTodos items={a.tasks} />
        <div className="chips" role="group" aria-label="그 밖의 소식">{tiles.filter((t) => t.id !== "report" && (t.n ?? t.items.length) > 0).map((t) => <button key={t.id} aria-pressed={sel === t.id} onClick={() => { if (t.go !== undefined) location.hash = `#/${t.go}`; else setSel(sel === t.id ? null : t.id); }}>{t.name} {t.n ?? t.items.length}</button>)}</div></>}
      {!r.see_all && <div className="tiles">{tiles.map((t) => (
        <button key={t.id} className={`tile ${t.tone}`} aria-expanded={t.go ? undefined : sel === t.id} onClick={() => { if (t.go !== undefined) location.hash = `#/${t.go}`; else setSel(sel === t.id ? null : t.id); }}><span>{t.name}</span><strong>{t.n ?? t.items.length}</strong><small>{t.hint}</small></button>))}
      </div>}
      {cur && cur.id !== "ok" && <section className="panel"><h2>{cur.name}</h2>
        {cur.plan ? (cur.plan.length ? <div className="list">{cur.plan.map((x) => <PlanRow key={x.key} x={x} withDay={x.day !== now} />)}</div> : <p className="empty">{cur.empty}.</p>) : <TaskList items={cur.items} empty={cur.empty + "."} />}</section>}
      {manages(a) && !r.see_all && !a.co && myCompanies(a).length > 1 && <section className="panel"><h2>회사별 진행</h2><div className="cos">{myCompanies(a).map((c) => {
        const l = go.filter((t) => t.company_id === c.id), n = (s: number) => l.filter((t) => t.status === s).length;
        return <button key={c.id} className="co" onClick={() => a.setCo(c.id)}><b>{c.name}</b><span className="bar" aria-hidden="true">{[0, 1, 2].map((s) => n(s) > 0 && <i key={s} className={`s${s}`} style={{ flex: n(s) }} />)}</span><small>{l.length ? `요청 ${n(0)} · 진행 ${n(1)} · 확인 ${n(2)}` : "진행 중인 업무 없음"}</small></button>;
      })}</div></section>}
    </Page>
  );
}
