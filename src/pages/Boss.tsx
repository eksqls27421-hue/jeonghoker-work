import { useEffect, useState, type ReactNode } from "react";
import { loadBoards, loadNumbers, type Board, type Numbers, type Task } from "../api";
import { pet, type Voc } from "../boards";
import { addDays, fmtDay, inCo, isLate, man, myCompanies, STATUS, today, useApp, VIA } from "../lib";
import { byFirst, noteOf, Seen, taskRank, TaskTags } from "../marks";
import { ClipNote, Asked, Fold } from "../ui";
import { Diff, pickers, SalesRank } from "./Numbers";

/** 대표·팀장 홈의 맨 위: 어제 매출, 오늘 예약, 확인할 리뷰, 승인 대기 네 칸과 어제 매출 순위 */
export function BossTiles({ onApprove, approve, open, children }: { onApprove: () => void; approve: { n: number; hint: string }; open: boolean; /** 네 칸 바로 아래에 펼치는 것 */ children?: ReactNode }) {
  const a = useApp(), now = today(), last = addDays(now, -1), [got, setGot] = useState<{ n: Numbers[]; b: Board[] }>(), [bad, setBad] = useState(false);
  useEffect(() => { let on = true; const days = [now, last, addDays(last, -7)]; Promise.all([loadNumbers(days), loadBoards(days, ["sales", "book", "voc"])]).then(([n, b]) => { if (on) { setGot({ n, b }); setBad(false); } }, () => on && setBad(true)); return () => { on = false; }; }, [now, last, a.tick.reports]);
  const stores = a.stores.filter((s) => s.active && inCo(a, s.company_id)), { cut, book } = pickers(got?.n ?? [], got?.b ?? []);
  const sales = stores.map((s) => ({ s, now: cut(s.id, last)?.total ?? null, was: cut(s.id, addDays(last, -7))?.total ?? null })), sold = sales.filter((x) => x.now !== null), both = sold.filter((x) => x.was), sum = (l: typeof sales, k: "now" | "was") => l.reduce((t, x) => t + (x[k] ?? 0), 0);
  const books = stores.flatMap((s) => { const x = book(s.id, now); return x ? [x] : []; }), cnt = (f: (x: (typeof books)[number]) => string) => books.reduce((t, x) => t + (Number(x.d[f(x)]) || 0), 0), via = VIA.map(([k, n]) => [n, cnt((x) => x.b.pre + k)] as const).filter(([, n]) => n);
  const voc = (d: string) => (got?.b ?? []).filter((x) => x.kind === "voc" && x.day === d && stores.some((s) => s.id === x.store_id)), day = voc(now).length ? now : last, poor = voc(day).map((x) => ({ s: stores.find((s) => s.id === x.store_id)!, n: ((x.data as unknown as Voc).list ?? []).filter((r) => r.bad).length })).filter((x) => x.n), wait = bad ? "불러오지 못했어요" : "불러오는 중";
  const go = (to: string) => () => { location.hash = `#/${to}`; };
  return <><div className="tiles boss">
    <button className="tile lilac" onClick={go("today")}><span>어제 총매출</span><strong className="mid">{sold.length ? man(sum(sold, "now")) : "-"}</strong><small>{!got ? wait : !sold.length ? "아직 올라온 매출이 없어요" : <>{both.length > 0 && <Diff now={sum(both, "now")} was={sum(both, "was")} />}{sold.length < stores.length ? `${stores.length}곳 중, ${sold.length}곳 올림` : `${stores.length}곳 모두 올림`}</>}</small></button>
    <button className="tile sky" onClick={go(`shops/book-${now}`)}><span>오늘 예약</span><strong className="mid">{books.length ? `${cnt((x) => x.b.sum)}건` : "-"}</strong><small>{!got ? wait : books.length ? via.map(([n, c]) => `${n} ${c}`).join(" · ") || `${cnt((x) => x.b.people)}명` : "아직 들어온 예약이 없어요"}</small></button>
    <button className="tile peach" onClick={go(`shops/voc-${day}`)}><span>확인할 리뷰</span><strong className="mid">{voc(day).length ? `${poor.reduce((t, x) => t + x.n, 0)}건` : "-"}</strong><small>{!got ? wait : !voc(day).length ? "아직 들어온 리뷰가 없어요" : poor.length ? `${poor.slice(0, 3).map((x) => pet(x.s.name)).join(", ")}${poor.length > 3 ? ` 외 ${poor.length - 3}곳` : ""}` : "아쉬운 리뷰가 없어요"}</small></button>
    <button className="tile rose" aria-expanded={open} onClick={onApprove}><span>승인 대기</span><strong className="mid">{approve.n}건</strong><small>{approve.hint}</small></button>
  </div>{children}
    {sold.length > 0 && <section className="panel"><div className="secthead"><h2>매출 순위 <small className="off">어제 {fmtDay(last)}</small></h2><button onClick={() => { location.hash = `#/sales/${last}`; }}>자세히</button></div><SalesRank top={5} l={sold.map((x) => ({ s: x.s, total: x.now!, was: x.was }))} /></section>}</>;
}

/** 매장마다 할 일 한 줄. 누르면 할 일과 담당이 펼쳐지고, 늦은 일이 있는 매장이 먼저 온다 */
export function StoreTodos({ items, title = "매장별 할 일" }: { items: Task[]; title?: string }) {
  const a = useApp(), [empty, setEmpty] = useState(false);
  const groups = [...a.stores.filter((s) => s.active && inCo(a, s.company_id)).map((s) => ({ id: s.id, name: s.name, l: items.filter((t) => t.store_id === s.id) })), ...myCompanies(a).filter((c) => inCo(a, c.id)).map((c) => ({ id: c.id, name: c.id === "wefun" ? "위펀 거래처" : `${c.name} 공통`, l: items.filter((t) => !t.store_id && t.company_id === c.id) }))]
    .map((g) => ({ ...g, l: g.l.filter((t) => !t.cancelled) })).map((g) => ({ ...g, left: g.l.filter((t) => t.status < 3).sort(byFirst(a)), done: g.l.filter((t) => t.status === 3 && !t.cancelled), late: g.l.filter(isLate).length, top: Math.max(0, ...g.l.map((t) => taskRank(a, t))) })), has = groups.filter((g) => g.l.length).sort((x, y) => y.top - x.top || y.late - x.late || y.left.length - x.left.length), none = groups.filter((g) => !g.l.length);
  const row = (t: Task) => <button key={t.id} className={t.status === 3 ? "row fin" : "row"} onClick={() => a.open(t.id)}><span className={`dot s${t.status}`} aria-label={STATUS[t.status]} /><span className="rowt"><b>{t.title}</b><small>{t.status === 3 ? "완료" : <>{STATUS[t.status]} · <span className={isLate(t) ? "late" : ""}>{isLate(t) ? "마감 지남 " : "마감 "}{fmtDay(t.due)}</span></>}<ClipNote pics={t.pics} links={t.links} /><Seen n={noteOf(a, "task", t.id)} /></small><Asked t={t} /></span><TaskTags t={t} /></button>;
  const late = has.reduce((n, g) => n + g.late, 0), left = has.reduce((n, g) => n + g.left.length, 0);
  return <section className="panel todos"><header className="head sm"><div><h2>{title}</h2><p className="hint">남은 일 {left}건{late > 0 && <> · <span className="late">늦은 일 {late}건</span></>} · 완료는 최근 2주</p></div></header>
    {has.map((g) => <Fold key={g.id} title={g.name} sum={<>{g.top > 1 && <em className="tag hot">중요</em>}{g.top % 2 === 1 && <em className="tag new">새 글</em>}{g.late > 0 && <em className="tag">늦음 {g.late}</em>}<progress aria-hidden="true" value={g.done.length} max={g.l.length} />완료 {g.done.length}/{g.l.length}</>}>{g.left.map(row)}{g.done.map(row)}</Fold>)}
    {!has.length && <p className="empty">아직 등록된 할 일이 없어요.</p>}
    {none.length > 0 && <button type="button" className="link" aria-expanded={empty} onClick={() => setEmpty(!empty)}>할 일이 없는 곳 {none.length}곳</button>}{empty && <p className="hint">{none.map((g) => g.name).join(", ")}</p>}</section>;
}
