import { useEffect, useState } from "react";
import { findReport, loadBoards, loadNumbers, loadSky, saveReport, type Board, type Numbers, type ReportDetail, type Sky } from "../api";
import { addDays, APPS, BOOKS, dayKey, fmtDay, hm, KIND, man, nameOf, NUMBERS, place, today, useApp, VIA, won } from "../lib";
import { heads, skyOf, srcSum, type Book as Booked } from "../boards";
import { Sheet, TaskRow } from "../ui";

/** 지난주 같은 요일과의 차이: 금액과 증감률 */
export function Diff({ now, was, short }: { now: number | null; was: number | null; short?: boolean }) {
  if (now === null || !was) return null;
  const d = now - was, sign = d > 0 ? "+" : "", p = Math.round(d / was * 100);
  return <span className={`diff ${d < 0 ? "down" : "up"}`}>{!short && "지난주보다 "}{sign}{Math.abs(d) < 1e4 ? won(d) : man(d)} ({sign}{p}%)</span>;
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

/** 고른 날의 매출·예약·촬영. 매장 보고에 적은 숫자를 모아 보여준다 */
export function Overview({ day, stores, n, onQuick }: { day: string; stores: Store[]; n: number; onQuick?: (store: string) => void }) {
  const a = useApp(), [rows, setRows] = useState<Numbers[]>(), [boards, setBoards] = useState<Board[]>([]), [bad, setBad] = useState(false), [kind, setKind] = useState(""), hq = a.role.side === "hq", now = today();
  useEffect(() => { let on = true; Promise.all([loadNumbers([0, -1, -7, -8].map((x) => addDays(day, x))), loadBoards([0, -1, -7, -8].map((x) => addDays(day, x)), ["sales", "book"])]).then(([x, b]) => { if (on) { setBoards(b); setRows(x); setBad(false); } }, () => on && setBad(true)); return () => { on = false; }; }, [day, a.tick.reports, n]);
  // 오늘 매출이 아직이면 어제 매출을 보여주므로 이틀 날씨를 함께 읽는다
  const [sky, setSky] = useState<Record<string, Sky>>({});
  useEffect(() => { let on = true; loadSky([day, addDays(day, -1)].filter((d) => d <= today())).then((x) => on && setSky(x)); return () => { on = false; }; }, [day]);
  if (bad) return <p className="alert" role="alert">숫자를 불러오지 못했어요. 잠시 뒤 다시 열어주세요.</p>;
  if (!rows) return <p className="empty">불러오는 중</p>;
  const { cut, book: bookAt } = pickers(rows, boards);
  // 오늘 매출은 밤에 올라온다: 아직 하나도 없으면 어제 것을 보여준다
  const any = (d: string) => stores.some((s) => cut(s.id, d)?.total != null), prev = addDays(day, -1), sday = hq && day === now && !any(day) && any(prev) ? prev : day;
  const week = addDays(sday, -7), sales = stores.map((s) => ({ s, c: cut(s.id, sday), w: cut(s.id, week) })), both = sales.filter((x) => x.c?.total != null && !x.c.wip && x.w?.total != null), bnow = both.reduce((t, x) => t + x.c!.total!, 0), bwas = both.reduce((t, x) => t + x.w!.total!, 0), tot = (f: "card" | "cash" | "delivery" | "total") => sales.reduce((t, x) => t + (x.c?.[f] ?? 0), 0);
  const book = (s: string) => bookAt(s, day);
  const books = stores.map((s) => ({ s, k: book(s.id) })), bsum = (k: string) => books.reduce((t, x) => t + (x.k ? num(x.k.d[k === "sum" ? x.k.b.sum : k === "people" ? x.k.b.people : x.k.b.pre + k]) ?? 0 : 0), 0), via = VIA.filter(([k]) => bsum(k) > 0);
  const end = addDays(day, 7), ids = new Set(stores.map((s) => s.id)), shoots = a.tasks.filter((t) => t.visit_at && ["influencer", "trial", "content"].includes(t.kind) && (!kind || t.kind === kind) && dayKey(t.visit_at) >= day && dayKey(t.visit_at) < end && (!t.store_id || ids.has(t.store_id))).sort((x, y) => x.visit_at!.localeCompare(y.visit_at!));
  const first = shoots.filter((t) => dayKey(t.visit_at!) === day), money = (v: number | null | undefined) => (v == null ? <span className="soft">-</span> : hq ? man(v) : won(v)), days = [...new Set(shoots.map((t) => dayKey(t.visit_at!)))];
  return <>
    {hq && <div className="tiles see"><div className="tile lilac"><span>{fmtDay(sday)} 매출</span><strong className="mid">{man(tot("total"))}</strong><small>{both.length > 0 && <Diff now={bnow} was={bwas} />}카드 {man(tot("card"))} · 현금 {man(tot("cash"))} · 배달 {man(tot("delivery"))}</small></div>
      <div className="tile sky"><span>{fmtDay(day)} 예약</span><strong className="mid">{bsum("sum")}건</strong><small>{via.map(([k, name]) => `${name} ${bsum(k)}`).join(" · ") || "경로별 숫자 없음"}</small></div>
      <div className="tile peach"><span>{fmtDay(day)} 촬영</span><strong className="mid">{first.length}건</strong><small>{first.map((t) => `${hm(t.visit_at!)} ${place(a, t)}`).join(", ") || "예정된 촬영이 없어요"}</small></div></div>}
    <section className="panel"><div className="secthead"><h2>매출 <small className="off">{fmtDay(sday)}{sday !== day && " · 오늘 것은 아직이에요"}</small></h2>{onQuick && stores.map((s) => <button key={s.id} onClick={() => onQuick(s.id)}>{stores.length > 1 ? `${s.name} ` : ""}숫자 적기</button>)}</div>
      <table className="sheetlike cash"><thead><tr><th>매장</th><th>카드</th><th>현금</th><th>배달</th><th>합계</th></tr></thead>
        <tbody>{sales.map(({ s, c, w }) => <tr key={s.id}><td>{c?.id ? <button className="link" onClick={() => { location.hash = `#/reports/${c.id}`; }}>{s.name}</button> : s.name}<SkyLine sky={sky[sday]} name={s.name} />{c?.wip && c.total !== null && <small>집계 중</small>}{c?.id === 0 && <small>본사가 적은 총매출</small>}{c?.apps && <small>{c.apps}</small>}</td><td data-l="카드">{money(c?.card)}</td><td data-l="현금">{money(c?.cash)}</td><td data-l="배달">{money(c?.delivery)}</td><td><b>{money(c?.total)}</b>{c?.total != null && !c.wip && (w?.total != null ? <Diff now={c.total} was={w.total} short /> : <small>지난주 자료 없음</small>)}</td></tr>)}</tbody>
        {stores.length > 1 && <tfoot><tr><td>합계</td><td data-l="카드">{money(tot("card"))}</td><td data-l="현금">{money(tot("cash"))}</td><td data-l="배달">{money(tot("delivery"))}</td><td>{money(tot("total"))}{both.length > 0 && <Diff now={bnow} was={bwas} short />}</td></tr></tfoot>}</table>{Object.keys(sky[sday] ?? {}).length > 0 && <p className="hint">날씨는 매장에서 가까운 공항(김포·성남·오산)에서 잰 값이에요. 오전은 6~12시, 오후는 12시 이후예요.</p>}{both.length > 0 && <p className="hint">합계 아래 숫자는 지난주 같은 요일({fmtDay(week)})과의 차이예요.{both.length < sales.filter((x) => x.c?.total != null).length && ` 맨 아래 합계는 양쪽 자료가 있는 ${both.length}곳만 비교했어요.`}</p>}</section>
    <section className="panel"><h2>예약 <small className="off">{fmtDay(day)}</small></h2>
      {books.some((x) => x.k) ? <div className="list">{books.filter((x) => x.k || !hq).map(({ s, k }) => <div key={s.id} className="row still"><span className="rowt"><b>{s.name}</b>{k ? <Bookings d={k.d} b={k.b} /> : <small>아직 안 적었어요</small>}</span>{k?.old && <small className="at">전날 보고 기준</small>}</div>)}</div> : <p className="empty">적어둔 예약이 없어요. 매장에서 ‘숫자 적기’나 홀 보고에 예약을 적으면 여기에 모여요.</p>}
      {hq && books.some((x) => x.k) && books.some((x) => !x.k) && <p className="hint">아직 안 적은 매장: {books.filter((x) => !x.k).map((x) => x.s.name).join(", ")}</p>}</section>
    <section className="panel"><div className="secthead"><h2>촬영 <small className="off">{fmtDay(day)}부터 7일</small></h2><div className="chips" role="group" aria-label="촬영 종류">{[["", "모두"], ["influencer", "먹스타"], ["trial", "샤오홍슈"]].map(([k, name]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{name}</button>)}{hq && a.role.can_create && <button onClick={() => a.create({ kind: kind || "influencer" })}>촬영 추가</button>}</div></div>
      {shoots.length ? days.map((d) => <div key={d}><p className="daygap">{fmtDay(d)}{d === now && " 오늘"}</p><div className="list">{shoots.filter((t) => dayKey(t.visit_at!) === d).map((t) => <TaskRow key={t.id} t={t} note={`${hm(t.visit_at!)} · ${place(a, t)} · ${KIND[t.kind]} · ${nameOf(a, t.assignee)}`} />)}</div></div>) : <p className="empty">예정된 촬영이 없어요. 업무를 추가할 때 ‘촬영·방문 일시’를 적으면 여기에 보여요.</p>}</section>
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
