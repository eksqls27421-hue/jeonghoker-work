import { useEffect, useState } from "react";
import { loadBoards, loadNumbers, type Board, type Numbers, type Store } from "../api";
import { addDays, fmtDay, fmtRate, man, today, useApp, won } from "../lib";
import { Excel, type XRow } from "../excel";
import { MonthGrid, monthDays, MonthHead } from "../month";
import { Sheet, StorePick } from "../ui";
import { Diff, pickers } from "./Numbers";

const LOOK = "work-app-sales-look";
export type Look = "list" | "month";
/** 매출을 목록으로 볼지 달력으로 볼지. 마지막에 고른 것을 이 기기에 기억한다 */
export function useLook(): [Look, (v: Look) => void] {
  const [v, set] = useState<Look>(() => { try { return localStorage.getItem(LOOK) === "month" ? "month" : "list"; } catch { return "list"; } });
  return [v, (x) => { set(x); try { localStorage.setItem(LOOK, x); } catch { /* 저장이 막혀도 이번에는 바뀐다 */ } }];
}
export const LookPick = ({ look, set }: { look: Look; set: (v: Look) => void }) => <div className="chips tight" role="group" aria-label="보는 방식"><button type="button" aria-pressed={look === "list"} onClick={() => set("list")}>목록</button><button type="button" aria-pressed={look === "month"} onClick={() => set("month")}>매출 달력</button></div>;
/** 좁은 칸에 들어가게: 428만, 1.2억 */
const tiny = (n: number) => { const m = Math.round(n / 1e4); return m >= 1e4 ? `${(m / 1e4).toFixed(1)}억` : `${m.toLocaleString("ko-KR")}만`; };

/** 서버는 한 번에 1000줄까지 준다: 13곳 × 49일이라 두 번에 나눠 읽는다 */
async function readSales(all: string[]) {
  const half = Math.ceil(all.length / 2), r = await Promise.all([all.slice(0, half), all.slice(half)].filter((l) => l.length).map((l) => Promise.all([loadNumbers(l), loadBoards(l, ["sales"])])));
  return { n: r.flatMap((x) => x[0]), b: r.flatMap((x) => x[1]) };
}
const upto = (from: string, to: string) => { const l: string[] = []; for (let x = from; x <= to && x <= today(); x = addDays(x, 1)) l.push(x); return l; };
/** 그 달 매출을 매장마다 하루 한 줄로 */
export function SalesExcel({ month, stores }: { month: string; stores: Store[] }) {
  const rows = async (): Promise<XRow[]> => { const days = monthDays(month + "-01").filter((d) => d.startsWith(month)), got = await readSales(upto(addDays(days[0], -7), days.at(-1)!)), { cut } = pickers(got.n, got.b);
    return days.flatMap((d) => stores.flatMap((s) => { const c = cut(s.id, d); if (!c || c.wip || c.total === null) return []; const was = cut(s.id, addDays(d, -7))?.total ?? null; return [{ id: `${s.id}${d}`, name: `${s.name} ${fmtDay(d)}`, sub: `${won(c.total)}${was ? ` · ${fmtRate(c.total, was)}` : ""}`, cells: [d, s.name, c.card, c.cash, c.delivery, c.total, was, was === null ? null : c.total - was, was ? fmtRate(c.total, was) : ""] }]; })); };
  return <Excel key={month + stores.length} name={`매출 ${month}`} cols={["날짜", "매장", "카드", "현금", "배달", "합계", "지난주 같은 요일", "차이", "차이(%)"]} rows={rows} />;
}

/** 매출 달력: 칸마다 매출과 지난주 같은 요일 대비. 누르면 매장별로 */
export function SalesMonth({ stores, onDay }: { stores: Store[]; /** 그날 자세히 보기 */ onDay: (d: string) => void }) {
  const a = useApp(), [day, setDay] = useState(today()), [spot, setSpot] = useState(""), [got, setGot] = useState<{ m: string; n: Numbers[]; b: Board[] }>(), [bad, setBad] = useState(false), [open, setOpen] = useState<string | null>(null), month = day.slice(0, 7), beat = a.tick.reports;
  useEffect(() => { let on = true; const d = monthDays(month + "-01"), all = upto(addDays(d[0], -7), d.at(-1)!);
    if (!all.length) { setGot({ m: month, n: [], b: [] }); return; }
    readSales(all).then((r) => { if (on) { setGot({ m: month, ...r }); setBad(false); } }, () => on && setBad(true)); return () => { on = false; }; }, [month, beat]);
  const mine = stores.filter((s) => !spot || s.id === spot || spot === `co:${s.company_id}`), { cut } = pickers(got?.n ?? [], got?.b ?? []);
  const of = (d: string) => { const l = mine.map((s) => { const c = cut(s.id, d); return { s, c, now: c && !c.wip ? c.total : null, was: cut(s.id, addDays(d, -7))?.total ?? null }; }), sold = l.filter((x) => x.now !== null), both = sold.filter((x) => x.was); return { l, sold, sum: sold.reduce((t, x) => t + x.now!, 0), a: both.reduce((t, x) => t + x.now!, 0), b: both.reduce((t, x) => t + x.was!, 0) }; };
  const rate = (x: { a: number; b: number }) => (x.b ? Math.round((x.a - x.b) / x.b * 100) : null), days = monthDays(day).filter((d) => d.startsWith(month)), total = days.reduce((t, d) => t + of(d).sum, 0), cur = open ? of(open) : null;
  return <>
    <MonthHead day={day} set={setDay} />
    {bad && <p className="alert" role="alert">매출을 불러오지 못했어요. 잠시 뒤 다시 열어주세요.</p>}
    <MonthGrid day={day} onPick={(d) => { setDay(d); setOpen(d); }} label={(d) => { const x = of(d); return x.sold.length ? `매출 ${won(x.sum)}` : "매출 없음"; }} cell={(d, lines, slim) => { const x = of(d), r = rate(x); return <><span className="cellhead"><b>{+d.slice(8)}</b>{r !== null && x.sold.length > 0 && <small className={r < 0 ? "down" : "up"}>{r > 0 ? "+" : ""}{r}%</small>}</span>{x.sold.length > 0 && <strong className="cellsum">{slim ? tiny(x.sum) : man(x.sum)}</strong>}{!slim && lines > 2 && x.sold.length > 0 && x.sold.length < mine.length && <small className="more">{mine.length}곳 중 {x.sold.length}곳</small>}</>; }} />
    <p className="hint">{+month.slice(5)}월 합계 {man(total)}. 작은 숫자는 지난주 같은 요일과의 차이예요. 날짜를 누르면 매장별로 보여요.{got?.m !== month && !bad && " 불러오는 중"}</p>
    <div className="btns tools"><StorePick value={spot} onChange={setSpot} count={(v) => stores.filter((s) => !v || s.id === v || v === `co:${s.company_id}`).length} /><SalesExcel month={month} stores={mine} /></div>
    {open && cur && <Sheet label={`${fmtDay(open)} 매출`} onClose={() => setOpen(null)}><header className="head sm"><div><h1>{fmtDay(open)} 매출</h1><p className="sumline"><b className="ink">{won(cur.sum)}</b> <Diff now={cur.a || null} was={cur.b} /></p></div><button onClick={() => setOpen(null)}>닫기</button></header>
      {cur.sold.length ? <div className="list">{[...cur.l].sort((x, y) => (y.now ?? -1) - (x.now ?? -1)).map(({ s, c, now, was }) => <button key={s.id} className="row" onClick={() => { if (c?.id) location.hash = `#/reports/${c.id}`; else { setOpen(null); onDay(open); } }}><span className="rowt"><b>{s.name}</b><small>{now === null ? (c?.wip ? "집계 중" : "아직 없어요") : c?.card != null ? `카드 ${man(c.card)} · 현금 ${man(c.cash ?? 0)} · 배달 ${man(c.delivery ?? 0)}` : "총매출만 있어요"}</small></span><span className="won">{now !== null && <>{won(now)}{was ? <Diff now={now} was={was} short /> : <small className="off">지난주 자료 없음</small>}</>}</span></button>)}</div> : <p className="empty">이날 올라온 매출이 없어요.</p>}
      <div className="btns gap"><button onClick={() => { setOpen(null); onDay(open); }}>이날 목록으로 보기</button></div></Sheet>}
  </>;
}
