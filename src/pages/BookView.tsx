import { useEffect, useState } from "react";
import { loadBoards, type Store } from "../api";
import { bookText, heads, hours, lunch, must, SRC, srcSum, TAGS, tagsOf, type Book, type Row } from "../boards";
import { fmtDay, today, useApp } from "../lib";
import { Fold } from "../ui";
import { Share, useStores } from "./Shops";

const ICON: Record<string, string> = { big: "👥", care: "🧡", party: "🎂", tree: "🎄", view: "🪟", photo: "📷", quiet: "🛋️", warn: "🚩", etc: "💬" };
const byTime = (x: Row, y: Row) => x.t.localeCompare(y.t);

/** 하루 예약 한 판: 왼쪽은 합계와 꼭 챙길 손님, 오른쪽은 시간대별 인원과 요청. 숫자를 누르면 그 손님들이 나온다 */
export function BookBoard({ name, day, b }: { name: string; day: string; b: Book }) {
  const l = b.rows, hs = hours(l), max = Math.max(...hs.map((h) => heads(h.l)), 1), big = [...must(l)].sort(byTime), half = [["점심 ~15시", l.filter(lunch)], ["저녁 16시~", l.filter((r) => !lunch(r))]] as const, [cell, setCell] = useState("");
  const rows = TAGS.map(([k, n]) => ({ k, n, l: l.filter((r) => tagsOf(r).includes(k)) })).filter((x) => x.l.length), [ck, ch] = cell.split("|"), hit = cell ? hs.find((h) => String(h.h) === ch)?.l.filter((r) => ck === "all" || tagsOf(r).includes(ck)) ?? [] : [];
  const key = (k: string, h: number) => `${k}|${h}`, flip = (k: string) => setCell(cell === k ? "" : k), col = { gridTemplateColumns: `var(--tagw) repeat(${hs.length},minmax(0,1fr))` };
  return <div className="bookwrap"><section className="bookboard"><div className="bookside"><p><b>{name}</b> {fmtDay(day)}{b.asof && <small> {b.asof.split(" ").pop()} 기준</small>}</p>
    <p className="bigsum"><strong>{l.length}</strong>팀 <strong>{heads(l)}</strong>명</p>
    <div className="halves">{half.map(([n, x]) => <span key={n}><small>{n}</small><b>{x.length}팀 {heads(x)}명</b></span>)}</div>
    {big.length > 0 && <><h2>꼭 챙길 손님 {big.length}팀</h2><ul>{big.slice(0, 4).map((r, i) => <li key={i}><b>{r.t}</b> {r.n || "손님"} {r.p}명<small>{tagsOf(r).filter((k) => k !== "etc").map((k) => ICON[k]).join(" ")}{r.seat && ` ${r.seat}`}</small></li>)}</ul>{big.length > 4 && <small>외 {big.length - 4}팀은 아래에서 볼 수 있어요</small>}</>}</div>
    <div className="bookgrid"><h2>시간대별 인원 <small className="off">{srcSum(l).map((x) => `${SRC[x.k]} ${x.n}`).join(" · ")}</small></h2>
      <div className="bars" style={col}><span aria-hidden="true" />{hs.map((h) => { const n = heads(h.l); return <button key={h.h} type="button" disabled={!n} aria-pressed={cell === key("all", h.h)} aria-label={`${h.h}시 ${h.l.length}팀 ${n}명`} className={n === max ? "top" : h.h < 16 ? "noon" : ""} onClick={() => flip(key("all", h.h))}><em>{n || ""}</em><i style={{ height: `${n / max * 92}px` }} /><span>{h.h}시</span></button>; })}</div>
      {rows.map((x) => <div key={x.k} className="tagrow" style={col}><span><span aria-hidden="true">{ICON[x.k]}</span> <b>{x.n}</b> {x.l.length}</span>{hs.map((h) => { const n = h.l.filter((r) => tagsOf(r).includes(x.k)).length; return n ? <button key={h.h} type="button" aria-pressed={cell === key(x.k, h.h)} aria-label={`${h.h}시 ${x.n} ${n}팀`} onClick={() => flip(key(x.k, h.h))}>{n}</button> : <i key={h.h} aria-hidden="true" />; })}</div>)}
      {cell && hit.length > 0 ? <div className="picked"><h3>{ch}시 {ck === "all" ? "예약" : rows.find((x) => x.k === ck)?.n} {hit.length}팀</h3><Guests l={hit} /></div> : <p className="hint">막대나 숫자를 누르면 그 손님들이 나와요.</p>}</div></section></div>;
}

/** 한 매장의 예약 전체: 한 판, 요청별, 시간대별 */
export function BookView({ store, day, b, onSave }: { store: Store; day: string; b: Book; onSave?: (b: Book) => void }) {
  const l = b.rows, hs = hours(l), max = Math.max(...hs.map((h) => heads(h.l)), 1), tags = TAGS.map(([k, n]) => ({ k, n, l: l.filter((r) => tagsOf(r).includes(k)).sort(byTime) })).filter((x) => x.l.length), [add, setAdd] = useState(false);
  const del = onSave && ((r: Row) => { if (confirm(`${r.t} ${r.n || "이 예약"}을 목록에서 뺄까요?`)) onSave({ ...b, rows: l.filter((x) => x !== r) }); });
  return <>
    {l.length ? <BookBoard name={store.name} day={day} b={b} /> : <section className="panel"><p className="empty">{fmtDay(day)} 예약이 없어요.</p></section>}
    {b.cleared && <p className="hint">30일이 지나 손님 이름과 요청은 지웠고, 시간과 인원만 남아 있어요.</p>}
    {tags.length > 0 && <section className="panel slim"><h2>요청사항·챙길 것 <small className="off">눌러서 펼치기</small></h2>{tags.map((x) => <Fold key={x.k} title={`${ICON[x.k]} ${x.n}`} sum={`${x.l.length}팀 · ${x.l.slice(0, 2).map((r) => `${r.t} ${r.n ?? ""}`).join(" · ")}${x.l.length > 2 ? ` 외 ${x.l.length - 2}` : ""}`}><Guests l={x.l} /></Fold>)}</section>}
    {l.length > 0 && <section className="panel slim"><h2>전체 예약</h2>{hs.filter((h) => h.l.length).map((h) => <Fold key={h.h} title={`${h.h}시`} sum={`${h.l.length}팀 ${heads(h.l)}명${heads(h.l) === max ? " · 가장 붐빔" : ""}`}><Guests l={[...h.l].sort(byTime)} onDel={del} /></Fold>)}</section>}
    {onSave && (add ? <AddRow onAdd={(r) => { onSave({ ...b, rows: [...l, r].sort(byTime) }); setAdd(false); }} /> : <button className="wide" onClick={() => setAdd(true)}>예약 한 팀 더하기</button>)}
    {l.length > 0 && <Share text={bookText(store.name, day, b)} store={store.id} />}
  </>;
}
/** 매장마다 한 줄 요약. 붐비는 매장이 위에 오고, 누르면 그 매장의 자세한 예약이 열린다 */
export function BookToday() {
  const a = useApp(), stores = useStores(), day = today(), [got, setGot] = useState<Map<string, Book>>(), [bad, setBad] = useState(false), [all, setAll] = useState(false);
  useEffect(() => { let on = true; loadBoards([day], ["book"]).then((l) => { if (on) { setGot(new Map(l.map((x) => [x.store_id!, x.data as unknown as Book]))); setBad(false); } }, () => on && setBad(true)); return () => { on = false; }; }, [day, a.tick.reports]);
  if (!stores.length) return null;
  const l = stores.flatMap((s) => { const b = got?.get(s.id); return b?.rows.length ? [{ s, r: b.rows, n: heads(b.rows) }] : []; }).sort((x, y) => y.n - x.n), sum = l.flatMap((x) => x.r), big = must(sum).length;
  return <section className="panel booktoday"><div className="secthead"><h2>오늘 예약 <small className="off">{fmtDay(day)}</small></h2>{l.length > 0 && <button onClick={() => { location.hash = `#/shops/book-${day}`; }}>전체 보기</button>}</div>
    {l.length ? <><p className="booksum"><strong>{sum.length}팀 {heads(sum)}명</strong><span>점심 {sum.filter(lunch).length}팀</span><span>저녁 {sum.filter((r) => !lunch(r)).length}팀</span>{big > 0 && <span>챙길 손님 {big}팀</span>}</p>
      {(all ? l : l.slice(0, 5)).map(({ s, r, n }) => { const c = must(r).length; return <button key={s.id} type="button" className="row" onClick={() => { location.hash = `#/shops/book-${day}-${s.id}`; }}><span className="rowt"><b>{s.name}</b><small>점심 {r.filter(lunch).length}팀 · 저녁 {r.filter((x) => !lunch(x)).length}팀{c > 0 && ` · 챙길 손님 ${c}팀`}</small></span><b className="num">{r.length}팀 {n}명</b></button>; })}
      {l.length > 5 && <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "접기" : `${l.length - 5}곳 더 보기`}</button>}</> : <p className="empty">{bad ? "예약을 불러오지 못했어요." : got ? "아직 들어온 예약이 없어요." : "불러오는 중"}</p>}</section>;
}
export const Guests = ({ l, onDel }: { l: Row[]; onDel?: (r: Row) => void }) => <ul className="guests">{l.map((r, i) => <li key={i}><b>{r.t}</b><span><b>{r.n || "손님"}</b>{r.tel && <small> *{r.tel}</small>}{r.src && r.src !== "etc" && <em className={`tag via ${r.src}`}>{SRC[r.src]}</em>}{(r.v ?? 0) > 1 && <em className="tag via">{r.v}번째 방문</em>}{!!r.x && <em className="tag via hot">노쇼 {r.x}번</em>}{r.q && <small className="q">{r.q}</small>}</span><span className="pp">{r.p}명{r.seat && <small>{r.seat}</small>}</span>{onDel && <button className="link" aria-label={`${r.t} ${r.n ?? ""} 빼기`} onClick={() => onDel(r)}>빼기</button>}</li>)}</ul>;
function AddRow({ onAdd }: { onAdd: (r: Row) => void }) {
  const [f, set] = useState({ t: "18:00", n: "", p: "2", src: "phone", seat: "", q: "" }), on = (k: string) => (e: { target: { value: string } }) => set({ ...f, [k]: e.target.value });
  return <form className="form panel" onSubmit={(e) => { e.preventDefault(); onAdd({ hand: true, t: f.t, p: Math.max(1, +f.p || 1), n: f.n.trim(), src: f.src as Row["src"], ...(f.seat && { seat: f.seat }), ...(f.q && { q: f.q }) }); }}><label>시간<input type="time" required value={f.t} onChange={on("t")} /></label><label>이름<input required maxLength={40} value={f.n} onChange={on("n")} /></label><label>인원<input type="number" min="1" max="300" required value={f.p} onChange={on("p")} /></label><label>경로<select value={f.src} onChange={on("src")}>{Object.entries(SRC).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label><label>자리<input maxLength={20} value={f.seat} onChange={on("seat")} /></label><label className="wide">요청<input maxLength={300} value={f.q} onChange={on("q")} /></label><button className="main wide">더하기</button></form>;
}
