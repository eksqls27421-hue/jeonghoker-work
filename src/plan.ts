import { useCallback, useEffect, useState } from "react";
import { loadEvents, loadMyDays, loadMenuDays, loadVisitDays, type DayVisit, type MyNote, type PlanEvent, type Task } from "./api";
import { LEAVE, loadLeaves, type Leave } from "./apiStaff";
import { dayIn } from "./boards";
import { addDays, dayKey, hm, inCo, KIND, nameOf, place, useApp, type App } from "./lib";

export const EVENT: Record<PlanEvent["kind"], string> = { meeting: "미팅", conference: "회의", pnl: "손익 보고", etc: "그 밖" };
/** 달력에 오르는 것 */
export const PLAN = { event: ["미팅·회의", "lilac"], visit: ["촬영·방문", "sky"], menu: ["신메뉴·메뉴 변경", "mint"], due: ["마감", "lemon"], off: ["쉬는 날", "peach"], mine: ["내 할 일", "pink"] } as const;
export type Item = { key: string; type: keyof typeof PLAN; day: string; at: string; title: string; sub: string; kind?: string; task?: Task; event?: PlanEvent; go?: string; done?: boolean; /** 어느 매장 일정인지. 매장이 없으면 co:회사 */ at_store?: string[] };

const last = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate();
/** 반복 일정이 그날 있는지 (서버의 event_on과 같은 규칙) */
export function eventOn(e: Pick<PlanEvent, "day" | "repeat" | "until">, d: string) {
  if (d < e.day || (e.until && d > e.until)) return false;
  if (e.repeat === "week") return (+new Date(d) - +new Date(e.day)) / 864e5 % 7 === 0;
  return e.repeat === "month" ? +d.slice(8) === Math.min(+e.day.slice(8), last(d)) : d === e.day;
}
const bare = (s: string) => s.replace(/\s/g, "").toLowerCase();
/** 업무에 적은 촬영과 시트에서 온 방문이 같은 건인지: 같은 매장에 45분 안이거나, 같은 날 업무 제목에 그 사람 이름이 있다 */
const same = (v: DayVisit, s: { title: string; store_id: string | null; visit_at: string | null }) => {
  const t = Math.abs(+new Date(v.visit_at!) - +new Date(s.visit_at!)); if (dayKey(v.visit_at!) !== dayKey(s.visit_at!)) return false;
  return (!!s.store_id && s.store_id === v.list.store_id && t <= 45 * 6e4) || (bare(v.name).length > 1 && bare(s.title).includes(bare(v.name)));
};

export function planItems(a: App, days: string[], got: { events: PlanEvent[]; visits: DayVisit[]; leaves: Leave[]; menus: { task_id: number; when: string | null }[]; mine: MyNote[] }): Item[] {
  const spot = (x: { store_id: string | null; company_id: string }) => [x.store_id ?? `co:${x.company_id}`];
  const has = new Set(days), out: Item[] = [];
  // 디자이너의 촬영은 음식·메뉴 촬영뿐이다. 먹스타·체험단 방문은 넣지 않는다
  const jobs = a.tasks.filter((t) => t.visit_at && (!a.role.see_design || t.kind === "design"));
  for (const e of got.events) for (const d of days) if (eventOn(e, d)) out.push({ key: `e${e.id}${d}`, type: "event", day: d, at: e.at?.slice(0, 5) ?? "", title: e.title, sub: EVENT[e.kind] + (e.repeat ? (e.repeat === "week" ? " · 매주" : " · 매달") : ""), event: e, at_store: [...e.stores, ...e.companies.map((c) => `co:${c}`)] });
  for (const t of jobs) out.push({ key: `v${t.id}`, type: "visit", day: dayKey(t.visit_at!), at: hm(t.visit_at!), title: t.title, sub: `${t.kind === "design" ? "음식·메뉴 촬영" : KIND[t.kind]} · ${place(a, t)}`, kind: t.kind, task: t, done: t.status === 3, at_store: spot(t) });
  for (const v of got.visits) if (inCo(a, v.list.company_id) && !jobs.some((s) => same(v, s))) out.push({ key: `t${v.list_id}${v.key}`, type: "visit", day: dayKey(v.visit_at!), at: hm(v.visit_at!), title: v.name, sub: `${v.list.name} ${{ trial: "체험단", wanghong: "왕홍", mukstar: "먹스타" }[v.list.kind]}${v.people ? ` · ${v.people}` : ""}${v.state === "noshow" ? " · 노쇼" : ""}`, kind: v.list.kind === "mukstar" ? "influencer" : "trial", go: "calendar/trials", done: v.state !== "wait", at_store: spot(v.list) });
  for (const m of got.menus) { const t = a.tasks.find((x) => x.id === m.task_id), d = m.when && dayIn(m.when); if (t && d) out.push({ key: `m${t.id}`, type: "menu", day: d, at: "", title: t.title, sub: `${place(a, t)} · 적용 ${m.when}`, task: t, at_store: spot(t) }); }
  for (const t of a.tasks) if (t.due && t.status < 3) out.push({ key: `d${t.id}`, type: "due", day: t.due, at: "", title: t.title, sub: place(a, t), kind: t.kind, task: t, at_store: spot(t) });
  for (const l of got.leaves) if (l.status < 2) { const shops = a.memberStores.filter((m) => m.member_id === l.member_id).map((m) => m.store_id), cos = a.memberCompanies.filter((c) => c.member_id === l.member_id).map((c) => c.company_id); if (a.co && l.member_id !== a.me.id && !a.stores.some((s) => shops.includes(s.id) && s.company_id === a.co) && !cos.includes(a.co)) continue;
    for (const d of days) if (d >= l.from_day && d <= l.to_day) out.push({ key: `l${l.id}${d}`, type: "off", day: d, at: "", title: `${nameOf(a, l.member_id)} 쉬는 날`, sub: `${LEAVE[l.kind]}${l.days % 1 ? " 반차" : ""}${l.status ? "" : " · 승인 기다리는 중"}`, go: "leave", at_store: [...shops, ...cos.map((c) => `co:${c}`)] }); }
  for (const n of got.mine) if (n.due) out.push({ key: `n${n.id}`, type: "mine", day: n.due, at: n.at?.slice(0, 5) ?? "", title: n.body.split("\n")[0], sub: "나만 보여요", go: "mine", done: n.done });
  const order = { event: 0, visit: 1, menu: 2, due: 3, mine: 4, off: 5 };
  return out.filter((x) => has.has(x.day)).sort((x, y) => x.day.localeCompare(y.day) || (x.at || "99").localeCompare(y.at || "99") || order[x.type] - order[y.type]);
}

/** from부터 n일 동안의 일정. 한 가지를 못 읽어도 나머지는 보인다 */
export function usePlan(from: string, n: number) {
  const a = useApp(), [got, setGot] = useState<Parameters<typeof planItems>[2]>({ events: [], visits: [], leaves: [], menus: [], mine: [] }), [bad, setBad] = useState(false), to = addDays(from, n - 1);
  const load = useCallback(async () => {
    const r = await Promise.allSettled([loadEvents(from, to), a.role.see_paid || a.role.see_design ? [] : loadVisitDays(from, addDays(to, 1)), loadLeaves(from, to), a.role.can_art ? loadMenuDays() : [], loadMyDays(from, to)]);
    setBad(r.some((x) => x.status === "rejected")); const v = <X,>(x: PromiseSettledResult<X[]>) => (x.status === "fulfilled" ? x.value : []);
    setGot({ events: v(r[0]), visits: v(r[1]), leaves: v(r[2]), menus: v(r[3]), mine: v(r[4]) });
  }, [from, to, a.role]);
  useEffect(() => { void load(); }, [load, a.tick.notes, a.tick.tasks]);
  return { items: planItems(a, Array.from({ length: n }, (_, i) => addDays(from, i)), got), bad, reload: load };
}
