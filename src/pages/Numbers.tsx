import { useEffect, useState } from "react";
import { findReport, loadBoards, loadNumbers, loadSky, saveReport, type Board, type Numbers, type ReportDetail, type Sky } from "../api";
import { addDays, APPS, BOOKS, fmtDay, man, NUMBERS, today, useApp, VIA, won } from "../lib";
import { heads, lunch, must, skyOf, srcSum, type Book as Booked } from "../boards";
import { usePlan } from "../plan";
import { Sheet } from "../ui";
import { PlanRow } from "./Calendar";

/** 지난주 같은 요일과의 차이: 금액과 증감률 */
export function Diff({ now, was, short }: { now: number | null; was: number | null; short?: boolean }) {
  if (now === null || !was) return null;
  const d = now - was, sign = d > 0 ? "+" : "", p = Math.round(d / was * 100);
  return <span className={`diff ${d < 0 ? "down" : "up"}`}>{!short && "지난주보다 "}{sign}{Math.abs(d) < 1e4 ? won(d) : man(d)} ({sign}{p}%)</span>;
}

export type Sold = { s: Store; total: number; was: number | null; id?: number; wip?: boolean; /** 카드·현금·배달 */ parts?: string };
/** 매장별 매출을 1위부터. 금액과 지난주 같은 요일 대비 증감이 함께 보이고, 보고가 있는 매장은 누르면 열린다. top만큼만 먼저 보인다 */
export function SalesRank({ l, sky, top = 99 }: { l: Sold[]; sky?: Sky; top?: number }) {
  const [all, setAll] = useState(false), r = [...l].sort((x, y) => y.total - x.total), max = Math.max(r[0]?.total ?? 1, 1);
  return <><ol className="rank">{r.slice(0, all ? undefined : top).map((x, i) => <li key={x.s.id}><b>{i + 1}<span className="sr">위</span></b><span>{x.id ? <button className="link" onClick={() => { location.hash = `#/reports/${x.id}`; }}>{x.s.name}</button> : x.s.name}{x.wip && <em className="tag">집계 중</em>}<SkyLine sky={sky} name={x.s.name} /><i style={{ width: `${x.total / max * 100}%` }} />{x.parts && <small className="parts">{x.parts}</small>}</span><span className="won">{won(x.total)}{x.wip ? null : x.was ? <Diff now={x.total} was={x.was} short /> : <small className="off">지난주 자료 없음</small>}</span></li>)}</ol>
    {r.length > top && <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? `${top}위까지만 보기` : `${r.length}위까지 모두 보기`}</button>}</>;
}

/** 매장 이름 옆 날씨: 오전 ☀️ -2° 오후 🌧️ 비 5° */
export function SkyLine({ sky, name }: { sky?: Sky; name: string }) {
  const l = skyOf(sky, name); if (!l.length) return null;
  return <span className="wx">{l.map((x) => <span key={x.n} title={x.wet ? `${x.word} ${x.h}시간` : x.word}>{x.n} <i role="img" aria-label={x.word}>{x.icon}</i> {x.wet && <b>{x.word}</b>} {x.t}°</span>)}</span>;
}

type Store = { id: string; name: string; company_id: string };
export type Nums = Record<string, string>;
type Book = (typeof BOOKS)[number];
const num = (v: unknown) => (typeof v === "number" ? v : null), add = (l: (number | null)[]) => (l.some((x) => x !== null) ? l.reduce<number>((s, x) => s + (x ?? 0), 0) : null);

/** 카드, 현금, 배달. 총 매출만 적은 보고는 나눈 값 없이 합계만 보인다 */
export function splitSales(sales: number | null, d: ReportDetail) {
  const delivery = num(d.delivery) ?? add(APPS.map(([k]) => num(d[k]))), card = num(d.card), cash = num(d.cash);
  return { card, cash, delivery, total: sales ?? add([card, cash, delivery]), apps: APPS.filter(([k]) => num(d[k])).map(([k, n]) => `${n} ${won(d[k] as number)}`).join(", ") };
}
const PARTS = ["card", "cash", "delivery"];
const n0 = (n: Nums, k: string) => (n[k] ? Number(n[k]) : null);
export const totalSales = (n: Nums) => add(PARTS.map((k) => n0(n, k))) ?? Number(n.sales || 0);
/** 적은 숫자만 보고에 넣을 모양으로 */
export const fillNumbers = (n: Nums) => Object.fromEntries(NUMBERS.filter((k) => n0(n, k) !== null).map((k) => [k, Number(n[k])]));

const Num = ({ n, k, label, off, req, set }: { n: Nums; k: string; label: string; off?: boolean; req?: boolean; set: (v: string) => void }) => <label>{label}<input required={req} disabled={off} inputMode="numeric" value={n[k] ? Number(n[k]).toLocaleString("ko-KR") : ""} onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 11))} /></label>;
const sumOf = (n: Nums, keys: string[]) => { const s = add(keys.map((k) => n0(n, k))); return s === null ? "" : String(s); };
export function SalesFields({ n, set, total }: { n: Nums; set: (x: Nums) => void; total?: boolean }) {
  const apps = APPS.map(([k]) => k), byApp = apps.some((k) => n[k]), [open, setOpen] = useState(byApp), auto = PARTS.some((k) => n[k]);
  const app = (k: string, v: string) => { const x = { ...n, [k]: v }; set({ [k]: v, delivery: sumOf(x, apps) }); };
  return <><Num n={n} k="card" label="카드 매출(원)" set={(v) => set({ card: v })} /><Num n={n} k="cash" label="현금 매출(원)" set={(v) => set({ cash: v })} /><Num n={n} k="delivery" label="배달 매출(원)" off={byApp} set={(v) => set({ delivery: v })} />
    {open ? APPS.map(([k, name]) => <Num key={k} n={n} k={k} label={`${name}(원)`} set={(v) => app(k, v)} />) : <button type="button" className="link wide left0" onClick={() => setOpen(true)}>배달앱별로 나눠 적기</button>}
    {total && <Num n={auto ? { sales: String(totalSales(n)) } : n} k="sales" label={auto ? "총 매출(원, 자동 합계)" : "총 매출(원)"} req off={auto} set={(v) => set({ sales: v })} />}</>;
}
export function BookFields({ n, set }: { n: Nums; set: (x: Nums) => void }) {
  return <>{BOOKS.map((b) => { const keys = VIA.map(([k]) => b.pre + k), by = keys.some((k) => n[k]); return <fieldset key={b.pre} className="nums"><legend>{b.name}</legend>
    {VIA.map(([k, name]) => <Num key={k} n={n} k={b.pre + k} label={`${name}(건)`} set={(v) => { const x = { ...n, [b.pre + k]: v }; set({ [b.pre + k]: v, [b.sum]: sumOf(x, keys) }); }} />)}
    <Num n={n} k={b.sum} label={by ? "모두(건, 자동 합계)" : "모두(건)"} off={by} set={(v) => set({ [b.sum]: v })} /><Num n={n} k={b.people} label="인원(명)" set={(v) => set({ [b.people]: v })} /></fieldset>; })}</>;
}
export function Bookings({ d, b }: { d: ReportDetail; b: Book }) {
  const l = VIA.filter(([k]) => num(d[b.pre + k]) !== null);
  return <span className="bkchips"><b>{num(d[b.sum])}건{num(d[b.people]) !== null && ` · ${d[b.people]}명`}</b>{l.map(([k, n]) => <span key={k}>{n} {d[b.pre + k] as number}</span>)}</span>;
}

/** 매장과 날짜로 매출과 예약을 찾는다. 매장 보고가 먼저고, 없으면 본사가 넣은 숫자 */
export function pickers(rows: Numbers[], boards: Board[]) {
  const on = (s: string, d: string, k: string) => boards.find((x) => x.store_id === s && x.day === d && x.kind === k), at = (s: string, d: string) => rows.find((x) => x.store_id === s && x.day === d);
  const cut = (s: string, d: string) => { const x = at(s, d); if (x && splitSales(x.sales, x.detail).total !== null) return { ...splitSales(x.sales, x.detail), id: x.id, wip: x.sales === null }; const h = on(s, d, "sales")?.data.sales; return typeof h === "number" ? { card: null, cash: null, delivery: null, total: h, apps: "", id: 0, wip: false } : null; };
  const book = (s: string, d: string) => {
    const x = at(s, d); if (x && num(x.detail.bookToday) !== null) return { d: x.detail, b: BOOKS[0], old: false };
    const l = (on(s, d, "book")?.data as unknown as Booked | undefined)?.rows; if (l) return { d: { bookToday: l.length, bookTodayPeople: heads(l), ...Object.fromEntries(srcSum(l).map((v) => ["t_" + v.k, v.n])) } as ReportDetail, b: BOOKS[0], old: false };
    const y = at(s, addDays(d, -1)); return y && num(y.detail.bookNext) !== null ? { d: y.detail, b: BOOKS[1], old: true } : null;
  };
  return { cut, book };
}

/** 고른 날의 매출·예약·촬영. 매출은 보고를 보는 사람만, 예약은 디자이너만 빼고, 촬영은 경리만 빼고 보인다 */
export function Overview({ day, stores, n, onQuick }: { day: string; stores: Store[]; n: number; onQuick?: (store: string) => void }) {
  const a = useApp(), [rows, setRows] = useState<Numbers[]>(), [boards, setBoards] = useState<Board[]>([]), [bad, setBad] = useState(false), [kind, setKind] = useState(""), hq = a.role.side === "hq", now = today(), sell = a.role.can_report || a.role.see_report, guests = !a.role.see_design, film = !a.role.see_paid, { items: plan } = usePlan(day, 7);
  useEffect(() => { let on = true; Promise.all([sell ? loadNumbers([0, -1, -7, -8].map((x) => addDays(day, x))) : [], guests ? loadBoards([0, -1, -7, -8].map((x) => addDays(day, x)), sell ? ["sales", "book"] : ["book"]) : []]).then(([x, b]) => { if (on) { setBoards(b); setRows(x); setBad(false); } }, () => on && setBad(true)); return () => { on = false; }; }, [day, a.tick.reports, n, sell, guests]);
  // 오늘 매출이 아직이면 어제 매출을 보여주므로 이틀 날씨를 함께 읽는다
  const [sky, setSky] = useState<Record<string, Sky>>({});
  useEffect(() => { if (!sell) return; let on = true; loadSky([day, addDays(day, -1)].filter((d) => d <= today())).then((x) => on && setSky(x)); return () => { on = false; }; }, [day, sell]);
  if (bad) return <p className="alert" role="alert">숫자를 불러오지 못했어요. 잠시 뒤 다시 열어주세요.</p>;
  if (!rows) return <p className="empty">불러오는 중</p>;
  const { cut, book: bookAt } = pickers(rows, boards);
  // 오늘 매출은 밤에 올라온다: 아직 하나도 없으면 어제 것을 보여준다
  const any = (d: string) => stores.some((s) => cut(s.id, d)?.total != null), prev = addDays(day, -1), sday = day === now && !any(day) && any(prev) ? prev : day;
  const week = addDays(sday, -7), sales = stores.map((s) => ({ s, c: cut(s.id, sday), w: cut(s.id, week) })), both = sales.filter((x) => x.c?.total != null && !x.c.wip && x.w?.total != null), bnow = both.reduce((t, x) => t + x.c!.total!, 0), bwas = both.reduce((t, x) => t + x.w!.total!, 0), tot = (f: "card" | "cash" | "delivery" | "total") => sales.reduce((t, x) => t + (x.c?.[f] ?? 0), 0);
  const book = (s: string) => bookAt(s, day);
  const books = stores.map((s) => ({ s, k: book(s.id) })), bsum = (k: string) => books.reduce((t, x) => t + (x.k ? num(x.k.d[k === "sum" ? x.k.b.sum : k === "people" ? x.k.b.people : x.k.b.pre + k]) ?? 0 : 0), 0), via = VIA.filter(([k]) => bsum(k) > 0);
  const shoots = plan.filter((x) => x.type === "visit" && (!kind || x.kind === kind)), first = shoots.filter((x) => x.day === day), days = [...new Set(shoots.map((x) => x.day))];
  const list = (s: string) => [...((boards.find((x) => x.kind === "book" && x.day === day && x.store_id === s)?.data as unknown as Booked | undefined)?.rows ?? [])].sort((x, y) => x.t.localeCompare(y.t));
  const ranked = sales.flatMap(({ s, c, w }): Sold[] => (c?.total == null ? [] : [{ s, total: c.total, was: w?.total ?? null, id: c.id, wip: c.wip, parts: ([["카드", c.card], ["현금", c.cash], ["배달", c.delivery]] as const).filter(([, v]) => v).map(([k, v]) => `${k} ${man(v!)}`).join(" · ") }])), quiet = sales.filter((x) => x.c?.total == null);
  const money = (v: number | null | undefined) => (v == null ? <span className="soft">-</span> : hq ? man(v) : won(v));
  return <>
    {hq && <div className="tiles see">{sell && <div className="tile lilac"><span>{fmtDay(sday)} 매출</span><strong className="mid">{man(tot("total"))}</strong><small>{both.length > 0 && <Diff now={bnow} was={bwas} />}카드 {man(tot("card"))} · 현금 {man(tot("cash"))} · 배달 {man(tot("delivery"))}</small></div>}
      {guests && <div className="tile sky"><span>{fmtDay(day)} 예약</span><strong className="mid">{bsum("sum")}건</strong><small>{via.map(([k, name]) => `${name} ${bsum(k)}`).join(" · ") || "경로별 숫자 없음"}</small></div>}
      {film && <div className="tile peach"><span>{fmtDay(day)} 촬영</span><strong className="mid">{first.length}건</strong><small>{first.slice(0, 3).map((x) => `${x.at} ${x.title}`).join(", ") || "예정된 촬영이 없어요"}</small></div>}</div>}
    {sell && <section className="panel"><div className="secthead"><h2>{stores.length > 1 ? "매출 순위" : "매출"} <small className="off">{fmtDay(sday)}{sday !== day && " · 오늘 것은 아직이에요"}</small></h2>{onQuick && stores.map((s) => <button key={s.id} onClick={() => onQuick(s.id)}>{stores.length > 1 ? `${s.name} ` : ""}숫자 적기</button>)}</div>
      {stores.length > 1 ? <>{ranked.length ? <SalesRank l={ranked} sky={sky[sday]} /> : <p className="empty">아직 올라온 매출이 없어요.</p>}{ranked.length > 0 && quiet.length > 0 && <p className="hint">아직 없는 매장: {quiet.map((x) => x.s.name).join(", ")}</p>}</>
        : <table className="sheetlike cash"><thead><tr><th>매장</th><th>카드</th><th>현금</th><th>배달</th><th>합계</th></tr></thead>
        <tbody>{sales.map(({ s, c, w }) => <tr key={s.id}><td>{c?.id ? <button className="link" onClick={() => { location.hash = `#/reports/${c.id}`; }}>{s.name}</button> : s.name}<SkyLine sky={sky[sday]} name={s.name} />{c?.wip && c.total !== null && <small>집계 중</small>}{c?.id === 0 && <small>총매출만 있어요</small>}{c?.apps && <small>{c.apps}</small>}</td><td data-l="카드">{money(c?.card)}</td><td data-l="현금">{money(c?.cash)}</td><td data-l="배달">{money(c?.delivery)}</td><td><b>{money(c?.total)}</b>{c?.total != null && !c.wip && (w?.total != null ? <Diff now={c.total} was={w.total} short /> : <small>지난주 자료 없음</small>)}</td></tr>)}</tbody>
      </table>}{Object.keys(sky[sday] ?? {}).length > 0 && <p className="hint">날씨는 매장에서 가까운 공항(김포·성남·오산)에서 잰 값이에요. 오전은 6~12시, 오후는 12시 이후예요.</p>}{both.length > 0 && <p className="hint">금액 아래 숫자는 지난주 같은 요일({fmtDay(week)})과의 차이예요.{hq && both.length < ranked.length && ` 위 합계는 양쪽 자료가 있는 ${both.length}곳만 비교했어요.`}</p>}</section>}
    {guests && <section className="panel"><h2>예약 <small className="off">{fmtDay(day)}</small></h2>
      {books.some((x) => x.k) ? <div className="list">{books.filter((x) => x.k || !hq).map(({ s, k }) => { const l = list(s.id), big = must(l).length; return l.length > 0 ? <button key={s.id} className="row" onClick={() => { location.hash = `#/shops/book-${day}-${s.id}`; }}><span className="rowt"><b>{s.name}</b><small>점심 {l.filter(lunch).length}팀 · 저녁 {l.filter((r) => !lunch(r)).length}팀{big > 0 && ` · 챙길 손님 ${big}팀`}</small></span><b className="num">{l.length}팀 {heads(l)}명</b></button>
        : <div key={s.id} className="row still"><span className="rowt"><b>{s.name}</b>{k ? <Bookings d={k.d} b={k.b} /> : <small>아직 들어온 예약이 없어요</small>}</span>{k?.old && <small className="at">전날 보고 기준</small>}</div>; })}</div> : <p className="empty">아직 들어온 예약이 없어요.</p>}
      {hq && books.some((x) => x.k) && books.some((x) => !x.k) && <p className="hint">아직 안 들어온 매장: {books.filter((x) => !x.k).map((x) => x.s.name).join(", ")}</p>}</section>}
    {film && <section className="panel"><div className="secthead"><h2>{a.role.see_design ? "촬영" : "촬영·방문"} <small className="off">{fmtDay(day)}부터 7일</small></h2><div className="chips" role="group" aria-label="촬영 종류">{!a.role.see_design && [["", "모두"], ["influencer", "먹스타"], ["trial", "샤오홍슈"]].map(([k, name]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{name}</button>)}{hq && a.role.can_create && !a.role.see_design && <button onClick={() => a.create({ kind: kind || "influencer" })}>촬영 추가</button>}</div></div>
      {shoots.length ? days.map((d) => <div key={d}><p className="daygap">{fmtDay(d)}{d === now && " 오늘"}</p><div className="list">{shoots.filter((x) => x.day === d).map((x) => <PlanRow key={x.key} x={x} />)}</div></div>) : <p className="empty">7일 안에 예정된 촬영이 없어요.</p>}</section>}
  </>;
}

/** 영업 중에 매출과 예약 숫자만 먼저 적는 창. 마감 뒤 홀 보고를 열면 그대로 들어 있다 */
export function QuickNumbers({ store, day, onClose, onSaved }: { store: string; day: string; onClose: () => void; onSaved: () => void }) {
  const a = useApp(), [n, setN] = useState<Nums>(), [was, setWas] = useState<Awaited<ReturnType<typeof findReport>>>(null), [bad, setBad] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; findReport("hall", day, store).then((r) => { if (!on) return; setWas(r); setN(Object.fromEntries(NUMBERS.map((k) => [k, num(r?.detail[k]) !== null ? String(r!.detail[k]) : ""]))); }, () => on && setBad(true)); return () => { on = false; }; }, [store, day]);
  const save = async () => {
    setBusy(true); const rest = Object.fromEntries(Object.entries(was?.detail ?? {}).filter(([k]) => !NUMBERS.includes(k))), split = PARTS.some((k) => n![k]);
    const ok = await a.quick(() => saveReport(was?.id ?? null, { part: "hall", day, store_id: store }, { detail: { ...rest, ...fillNumbers(n!) }, ...(was?.sales != null && split && { sales: totalSales(n!) }) }), "숫자를 적었어요.");
    setBusy(false); if (ok) onSaved();
  };
  return <Sheet label="숫자 적기" onClose={onClose}><header className="head sm"><div><h1>{a.stores.find((s) => s.id === store)?.name} 숫자</h1><p className="hint">{fmtDay(day)} · 지금까지 숫자만 적어두고, 마감 뒤 홀 보고에서 이어 쓰면 돼요.</p></div><button onClick={onClose}>닫기</button></header>
    {bad ? <p className="empty">불러오지 못했어요. 창을 닫고 다시 열어주세요.</p> : !n ? <p className="empty">불러오는 중</p> : <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}><SalesFields n={n} set={(x) => setN({ ...n, ...x })} /><BookFields n={n} set={(x) => setN({ ...n, ...x })} /><button className="main wide" disabled={busy}>{busy ? "저장하는 중" : "저장"}</button></form>}</Sheet>;
}
