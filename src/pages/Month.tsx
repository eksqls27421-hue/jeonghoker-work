import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { loadBoards, loadBuys, loadGoals, loadNumbers, saveGoal, server, type Board, type Buy, type Goal, type Numbers, type Store } from "../api";
import { fmtDay, man, today, useApp, won } from "../lib";
import { Sheet } from "../ui";
import { pickers } from "./Numbers";

type Point = { day: string; v: number };
/** 하루하루를 더해 가는 선. 자료가 없는 날은 건너뛴다 */
const pile = (days: string[], of: (d: string) => number | null): Point[] => { let sum = 0; return days.flatMap((day) => { const v = of(day); return v === null ? [] : [{ day, v: (sum += v) }]; }); };
const last = (l: Point[]) => l[l.length - 1]?.v ?? 0, pct = (a: number, b: number) => `${Math.round(a / b * 1000) / 10}%`;
const monthDays = (m: string) => { const n = new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate(); return Array.from({ length: n }, (_, i) => `${m}-${String(i + 1).padStart(2, "0")}`); };
const step = (m: string, n: number) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

/** 달의 누적 매출과 사입비. 매장이 여럿이면 한 줄 요약이 먼저 보이고, 누르면 그 매장의 그래프가 열린다 */
export function MonthView({ stores }: { stores: Store[] }) {
  const a = useApp(), now = today(), [month, setMonth] = useState(now.slice(0, 7)), days = monthDays(month).filter((d) => d <= now), key = `${month}${days.length}`, [got, setGot] = useState<{ n: Numbers[]; b: Board[]; buys: Buy[]; goals: Goal[] }>(), [bad, setBad] = useState(false), [pick, setPick] = useState<string | null>(null);
  const load = useCallback(() => Promise.all([loadNumbers(days), loadBoards(days, ["sales"]), loadBuys(days), loadGoals(month)]).then(([n, b, buys, goals]) => { setGot({ n, b, buys, goals }); setBad(false); }, () => setBad(true)), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setGot(undefined); }, [key]); useEffect(() => { void load(); }, [load, a.tick.reports]);
  const { cut } = pickers(got?.n ?? [], got?.b ?? []);
  const rows = stores.map((s) => ({ s, sales: pile(days, (d) => cut(s.id, d)?.total ?? null), buys: pile(days, (d) => got?.buys.find((x) => x.store_id === s.id && x.day === d)?.purchase ?? null), goal: got?.goals.find((g) => g.store_id === s.id) })).sort((x, y) => last(y.sales) - last(x.sales)), sold = rows.filter((x) => x.sales.length);
  const one = stores.length === 1 ? rows[0] : rows.find((x) => x.s.id === pick), nav = <div className="monthbar tight"><button aria-label="지난달" onClick={() => setMonth(step(month, -1))}>‹</button><b>{+month.slice(0, 4)}년 {+month.slice(5)}월</b><button aria-label="다음 달" disabled={month >= now.slice(0, 7)} onClick={() => setMonth(step(month, 1))}>›</button></div>;
  if (bad) return <>{nav}<p className="alert" role="alert">매출을 불러오지 못했어요. <button onClick={() => void load()}>다시 시도</button></p></>;
  if (!got) return <>{nav}<p className="empty">불러오는 중</p></>;
  const card = one && <StoreMonth key={one.s.id + month} {...one} month={month} days={days} reload={load} />;
  if (stores.length === 1) return <>{nav}{card}</>;
  const top = Math.max(1, ...sold.map((x) => last(x.sales)));
  return <>{nav}<section className="panel"><div className="secthead"><h2>이달 누적 매출 <small className="off">{sold.length}곳 합계 {man(sold.reduce((t, x) => t + last(x.sales), 0))}</small></h2></div>
    {sold.length ? <div className="list monthrows">{sold.map(({ s, sales, buys, goal }) => { const t = last(sales), b = last(buys); return <button key={s.id} className="row" onClick={() => setPick(s.id)}><span className="rowt"><b>{s.name}</b><small>{[goal && `목표의 ${pct(t, goal.sales)}`, b > 0 && `사입비 ${man(b)}`].filter(Boolean).join(" · ") || `${sales.length}일 자료`}</small><i aria-hidden="true" style={{ width: `${t / top * 100}%` }} /></span><b className="num">{man(t)}</b></button>; })}</div> : <p className="empty">이달 매출이 아직 없어요. 매장에서 홀 보고를 올리면 자동으로 쌓여요.</p>}</section>
    {one && <Sheet label={`${one.s.name} ${+month.slice(5)}월`} onClose={() => setPick(null)}><header className="head sm"><h1>{one.s.name} {+month.slice(5)}월</h1><button onClick={() => setPick(null)}>닫기</button></header>{card}</Sheet>}</>;
}

function StoreMonth({ s, sales, buys, goal, month, days, reload }: { s: Store; sales: Point[]; buys: Point[]; goal?: Goal; month: string; days: string[]; reload: () => Promise<void> }) {
  const a = useApp(), all = monthDays(month), t = last(sales), b = last(buys), [edit, setEdit] = useState(false), may = server.cancel && (a.role.see_all || a.role.can_invite_store), full = days.length === all.length;
  // 사입비를 적은 날의 매출만 견줘야 비율이 맞는다
  const paid = new Set(buys.map((x) => x.day)), day = (l: Point[]) => l.map((x, i) => ({ day: x.day, v: x.v - (l[i - 1]?.v ?? 0) })), base = day(sales).filter((x) => paid.has(x.day)), both = base.reduce((x, y) => x + y.v, 0), spent = day(buys).filter((x) => base.some((y) => y.day === x.day)).reduce((x, y) => x + y.v, 0);
  // 오늘 매출은 밤에 올라오므로 마지막 자료가 있는 날까지의 목표와 견준다
  const until = sales.length ? +sales[sales.length - 1].day.slice(8) : 0, pace = goal ? goal.sales * until / all.length : 0, gap = sales.length ? days.slice(0, until).length - sales.length : 0;
  const allow = goal?.buy_pct ? pile(base.map((x) => x.day), (d) => (day(sales).find((x) => x.day === d)?.v ?? 0) * goal.buy_pct! / 100) : [];
  return <>
    <div className="tiles see"><div className="tile lilac"><span>누적 매출</span><strong className="mid">{man(t)}</strong><small>{goal && sales.length ? <span className={t >= pace ? "up" : "down"}>{full ? "목표" : `${until}일까지 목표`}보다 {t >= pace ? "+" : "-"}{man(Math.abs(t - pace))}</span> : `${sales.length}일 자료`}</small></div>
      <div className="tile peach"><span>누적 사입비</span><strong className="mid">{b ? man(b) : "-"}</strong><small>{both ? <>매출의 {pct(spent, both)}{goal?.buy_pct ? ` · 기준 ${goal.buy_pct}%` : ""}</> : "주방 보고에 적으면 쌓여요"}</small></div></div>
    <section className="panel"><div className="secthead"><h2>누적 매출{goal && <small className="off"> 이달 목표 {man(goal.sales)}</small>}</h2>{may && <button onClick={() => setEdit(true)}>{goal ? "목표 고치기" : "목표 적기"}</button>}</div>
      {sales.length ? <Pile name="누적 매출" line={sales} days={all} limit={goal ? all.map((d, i) => ({ day: d, v: goal.sales * (i + 1) / all.length })) : []} limitName="목표" /> : <p className="empty">이달 매출이 아직 없어요.</p>}
      {gap > 0 && <p className="hint">매출이 없는 {gap}일은 빠져 있어요.</p>}</section>
    {buys.length > 0 && <section className="panel"><h2>누적 사입비</h2><Pile name="누적 사입비" line={buys} days={all} limit={allow} limitName={`매출의 ${goal?.buy_pct}%`} />{sales.length > base.length && <p className="hint">사입비를 안 적은 {sales.length - base.length}일은 빼고 견줬어요.</p>}</section>}
    {edit && <GoalSheet s={s} month={month} goal={goal} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); void reload(); }} />}</>;
}

const H = 230, L = 56, R = 18, T = 14, B = 26;
const short = (v: number) => (v >= 1e8 ? `${Math.round(v / 1e6) / 100}억` : v ? `${(v / 1e4).toLocaleString("ko-KR")}만` : "0");
/** 0부터 시작하는 깔끔한 눈금 */
const ticks = (max: number) => { const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw)!; return Array.from({ length: Math.ceil(max / s) + 1 }, (_, i) => i * s); };
/** 누적 선 하나와 점선 기준. 누르거나 가리키면 그날 숫자가 위에 나온다 */
function Pile({ name, line, limit, limitName, days }: { name: string; line: Point[]; limit: Point[]; limitName: string; days: string[] }) {
  const [at, setAt] = useState<string | null>(null), box = useRef<HTMLElement>(null), [W, setW] = useState(640), t = ticks(Math.max(1, last(line), last(limit))), max = t[t.length - 1], x = (d: string) => L + (+d.slice(8) - 1) / (days.length - 1) * (W - L - R), y = (v: number) => H - B - v / max * (H - T - B), path = (l: Point[]) => l.map((p, i) => `${i ? "L" : "M"}${x(p.day).toFixed(1)} ${y(p.v).toFixed(1)}`).join("");
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width)))); o.observe(box.current!); return () => o.disconnect(); }, []);
  const end = line[line.length - 1], cur = line.find((p) => p.day === at) ?? end, aim = limit.find((p) => p.day === cur.day);
  const move = (e: { clientX: number; currentTarget: SVGSVGElement }) => { const r = e.currentTarget.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W; setAt(line.reduce((m, p) => (Math.abs(x(p.day) - px) < Math.abs(x(m.day) - px) ? p : m)).day); };
  const key = (n: number) => { const i = line.indexOf(cur) + n; if (line[i]) setAt(line[i].day); };
  return <figure className="pile" ref={box}><figcaption aria-live="polite"><b>{fmtDay(cur.day)}까지 {won(cur.v)}</b>{aim && <span>{limitName} {won(Math.round(aim.v))}</span>}</figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`${name}. ${fmtDay(end.day)}까지 ${won(end.v)}`} onPointerMove={move} onPointerDown={move} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }} onKeyDown={(e) => { if (e.key === "ArrowLeft") key(-1); if (e.key === "ArrowRight") key(1); }}>
      {t.map((v) => <g key={v}><line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{short(v)}</text></g>)}
      {days.filter((d) => [1, 10, 20].includes(+d.slice(8)) || d === days[days.length - 1]).map((d) => <text key={d} x={x(d)} y={H - 7} textAnchor="middle">{+d.slice(8)}일</text>)}
      {limit.length > 0 && <path className="aim" d={path(limit)} />}
      <path className="wash" d={`${path(line)}L${x(end.day)} ${y(0)}L${x(line[0].day)} ${y(0)}Z`} /><path className="run" d={path(line)} />
      {at && <line className="cross" x1={x(cur.day)} x2={x(cur.day)} y1={T} y2={H - B} />}<circle cx={x(cur.day)} cy={y(cur.v)} r={5} />
    </svg>{limit.length > 0 && <p className="keys"><span><i className="k1" />{name}</span><span><i className="k2" />{limitName}</span></p>}</figure>;
}

function GoalSheet({ s, month, goal, onClose, onSaved }: { s: Store; month: string; goal?: Goal; onClose: () => void; onSaved: () => void }) {
  const a = useApp(), [sales, setSales] = useState(goal ? String(goal.sales) : ""), [buy, setBuy] = useState(goal?.buy_pct ? String(goal.buy_pct) : ""), [busy, setBusy] = useState(false);
  const send = async (n: number | null) => { setBusy(true); if (await a.quick(() => saveGoal(s.id, month, n, buy ? Number(buy) : null), n ? "목표를 저장했어요." : "목표를 지웠어요.")) onSaved(); setBusy(false); };
  return <Sheet label="이달 목표" onClose={onClose}><header className="head sm"><h1>{s.name} {+month.slice(5)}월 목표</h1><button onClick={onClose}>닫기</button></header>
    <form className="form" onSubmit={(e: FormEvent) => { e.preventDefault(); void send(+sales); }}><label className="wide">매출 목표(원)<input required autoFocus inputMode="numeric" value={sales ? Number(sales).toLocaleString("ko-KR") : ""} onChange={(e) => setSales(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 11))} /></label>
      <label className="wide">사입비 기준(매출의 %, 안 적어도 돼요)<input type="number" min={1} max={99} step={0.1} value={buy} onChange={(e) => setBuy(e.target.value)} /></label>
      <button className="main wide" disabled={busy || !sales}>저장</button>{goal && <button type="button" className="link wide" disabled={busy} onClick={() => void send(null)}>목표 지우기</button>}</form></Sheet>;
}
