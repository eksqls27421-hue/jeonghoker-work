import { useCallback, useEffect, useState } from "react";
import { loadBoards, loadNumbers, loadSky, saveBoard, say, type Board, type Numbers, type Sky, type Store } from "../api";
import { pet, rate, readTrend, REGIONS, skyText, trendOf, trendText, type Card } from "../boards";
import { addDays, fmtDay, manages, today, useApp, won } from "../lib";
import { SkyLine, splitSales } from "./Numbers";
import { Sheet } from "../ui";
import { Out } from "./Shops";

const money = (n: number) => n.toLocaleString("ko-KR");
/** 전 지점 매출추이: 날씨, 매출 순위, 지난주 같은 요일과 비교. 매장 보고의 매출을 쓰고, 없으면 본사가 적은 값을 쓴다 */
export function TrendView({ day, stores }: { day: string; stores: Store[] }) {
  const a = useApp(), prev = addDays(day, -7), [d, setD] = useState<{ n: Numbers[]; b: Board[] }>(), [bad, setBad] = useState(false), [edit, setEdit] = useState(false);
  const load = useCallback(() => Promise.all([loadNumbers([day, prev]), loadBoards([day, prev], ["sales", "weather"])]).then(([n, b]) => { setD({ n, b }); setBad(false); }, () => setBad(true)), [day, prev]);
  useEffect(() => { setD(undefined); void load(); }, [load, a.tick.reports]);
  const [sky, setSky] = useState<Record<string, Sky>>({});
  useEffect(() => { let on = true; loadSky([day, prev].filter((d) => d <= today())).then((x) => on && setSky(x)); return () => { on = false; }; }, [day, prev]);
  if (bad) return <p className="alert" role="alert">매출을 불러오지 못했어요. <button onClick={() => void load()}>다시 시도</button></p>;
  if (!d) return <p className="empty">불러오는 중</p>;
  const told = (s: string, x: string) => { const r = d.n.find((y) => y.store_id === s && y.day === x); return r && r.sales !== null ? splitSales(r.sales, r.detail).total : null; }, hq = (s: string, x: string) => { const v = d.b.find((y) => y.store_id === s && y.day === x && y.kind === "sales")?.data.sales; return typeof v === "number" ? v : null; };
  const typed = (x: string) => (d.b.find((y) => y.kind === "weather" && y.day === x)?.data ?? {}) as Record<string, string>, wx = (x: string) => Object.fromEntries(REGIONS.map((k) => [k, typed(x)[k] || skyText(sky[x], k)])) as Record<string, string>, l = stores.map((s) => ({ name: s.name, now: told(s.id, day) ?? hq(s.id, day), was: told(s.id, prev) ?? hq(s.id, prev) })), t = trendOf(l), W = REGIONS.filter((k) => wx(day)[k] || wx(prev)[k]), top = Math.max(...t.sold.map((x) => x.now!), 1), of = (n: string) => t.both.find((x) => x.name === n);
  const card = (): Card => ({ title: "전 지점 매출추이", sub: `${fmtDay(day)} · 비교 ${fmtDay(prev)}`, tiles: [["총매출", `${money(t.total)}원`, `${t.sold.length}곳`], ...(t.both.length ? [["지난주 같은 요일", rate(t.now, t.was), `${t.now >= t.was ? "+" : ""}${money(t.now - t.was)}원`] as [string, string, string]] : [])],
    parts: [...(W.length ? [{ title: "날씨", rows: W.map((k) => [k, `${wx(day)[k] || "-"} | ${wx(prev)[k] || "-"}`] as [string, string]) }] : []), { title: "매출 순위", rows: t.sold.map((x, i) => [`${i + 1}위  ${x.name}`, `${money(x.now!)}원`] as [string, string]) }, ...(t.both.length ? [{ title: "증감률 순위", rows: t.both.map((x, i) => [`${i + 1}위  ${x.name}`, rate(x.now!, x.was!), x.now! < x.was! ? "down" : "up"] as [string, string, "up" | "down"]) }] : [])] });
  return <>
    {t.sold.length > 0 && <div className="tiles see"><div className="tile lilac"><span>{fmtDay(day)} 총매출</span><strong className="mid">{money(t.total)}원</strong><small>{t.sold.length}곳 합계</small></div>{t.both.length > 0 && <div className={`tile ${t.now < t.was ? "rose" : "mint"}`}><span>{fmtDay(prev)}과 비교</span><strong className="mid">{rate(t.now, t.was)}</strong><small>{t.now >= t.was ? "+" : ""}{won(t.now - t.was)}{t.both.length < t.sold.length && ` · 비교되는 ${t.both.length}곳`}</small></div>}</div>}
    <section className="panel"><div className="secthead"><h2>매출 순위</h2>{manages(a) && <button onClick={() => setEdit(true)}>매출·날씨 적기</button>}</div>
      {t.sold.length ? <ol className="rank">{t.sold.map((x, i) => { const b = of(x.name); return <li key={x.name}><b>{i + 1}</b><span>{x.name}<SkyLine sky={sky[day]} name={x.name} /><i style={{ width: `${x.now! / top * 100}%` }} /></span><span className="won">{won(x.now!)}<small className={b ? (b.now! < b.was! ? "down" : "up") : "off"}>{b ? rate(b.now!, b.was!) : "지난주 자료 없음"}</small></span></li>; })}</ol> : <p className="empty">{fmtDay(day)} 매출이 아직 없어요. 매장에서 홀 보고를 올리면 자동으로 모이고, ‘매출·날씨 적기’에 지금 쓰는 매출추이 글을 붙여넣어도 돼요.</p>}
      {t.sold.length > 0 && t.miss.length > 0 && <p className="hint">아직 없는 매장: {t.miss.map((x) => x.name).join(", ")}</p>}</section>
    {t.both.length > 0 && <section className="panel"><h2>증감률 순위 <small className="off">비교 {fmtDay(prev)}</small></h2><ol className="rank thin">{t.both.map((x, i) => <li key={x.name}><b>{i + 1}</b><span>{x.name}</span><span className={`won ${x.now! < x.was! ? "down" : "up"}`}>{rate(x.now!, x.was!)}</span></li>)}</ol></section>}
    {W.length > 0 && <section className="panel"><h2>날씨</h2><table className="sheetlike wrapx"><thead><tr><th>지역</th><th>{fmtDay(day)}</th><th>{fmtDay(prev)}</th></tr></thead><tbody>{W.map((k) => <tr key={k}><td>{k}</td><td>{wx(day)[k] || "-"}</td><td>{wx(prev)[k] || "-"}</td></tr>)}</tbody></table></section>}
    {t.sold.length > 0 && <Out text={trendText(day, l, wx(day), wx(prev))} card={card} />}
    {edit && <Edit day={day} prev={prev} stores={stores} told={told} hq={hq} wx={typed} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); void load(); }} />}
  </>;
}
function Edit({ day, prev, stores, told, hq, wx, onClose, onSaved }: { day: string; prev: string; stores: Store[]; told: (s: string, d: string) => number | null; hq: (s: string, d: string) => number | null; wx: (d: string) => Record<string, string>; onClose: () => void; onSaved: () => void }) {
  const days = [day, prev], str = (n: number | null) => (n === null ? "" : String(n)), [s, setS] = useState(() => Object.fromEntries(days.flatMap((d) => stores.map((x) => [d + x.id, str(hq(x.id, d))])))), [w, setW] = useState(() => Object.fromEntries(days.flatMap((d) => REGIONS.map((k) => [d + k, wx(d)[k] ?? ""])))), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const paste = (t: string) => { const r = readTrend(t, stores), n = Object.keys(r.sales).length; if (r.day && r.day !== day) { setNote(`이 글은 ${fmtDay(r.day)} 자료예요. 위에서 날짜를 ${fmtDay(r.day)}로 바꾼 뒤 붙여넣어 주세요.`); return; }
    setS((x) => ({ ...x, ...Object.fromEntries(Object.entries(r.sales).map(([k, v]) => [day + k, String(v)])) })); setW((x) => ({ ...x, ...Object.fromEntries([...Object.entries(r.wx).map(([k, v]) => [day + k, v]), ...Object.entries(r.wy).map(([k, v]) => [prev + k, v])]) })); setNote(t.trim() ? `매장 ${n}곳의 매출과 날씨 ${Object.keys(r.wx).length}곳을 읽었어요.` : ""); };
  const save = async () => {
    setBusy(true); setErr("");
    try { for (const d of days) { for (const x of stores) { const v = s[d + x.id]; if (v !== str(hq(x.id, d))) await saveBoard(x.id, d, "sales", v ? { sales: +v } : {}); } const o = Object.fromEntries(REGIONS.map((k) => [k, w[d + k].trim()]).filter(([, v]) => v)); if (JSON.stringify(o) !== JSON.stringify(Object.fromEntries(REGIONS.map((k) => [k, wx(d)[k]]).filter(([, v]) => v)))) await saveBoard(null, d, "weather", { ...o, ...(wx(d).auto && { auto: wx(d).auto }) }); } onSaved(); } catch (e) { setErr(say(e)); }
    setBusy(false);
  };
  return <Sheet label="매출과 날씨 적기" onClose={onClose}><header className="head sm"><div><h1>매출과 날씨</h1><p className="hint">날씨는 비워두면 자동으로 채워져요. 매장 보고에 매출이 있으면 그 값을 써요. 없는 매장만 적으면 돼요.</p></div><button onClick={onClose}>닫기</button></header>
    <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}><label className="wide">지금 쓰는 매출추이 글 붙여넣기<textarea rows={4} placeholder="[12/2(수) 전지점 매출추이 공유드립니다] …" onChange={(e) => paste(e.target.value)} /></label>{note && <p className="readout wide" role="status">{note}</p>}
      <table className="sheetlike fill wide"><thead><tr><th>매출(원)</th>{days.map((d) => <th key={d}>{fmtDay(d)}</th>)}</tr></thead><tbody>{stores.map((x) => <tr key={x.id}><td>{x.name}</td>{days.map((d) => { const v = told(x.id, d); return <td key={d}>{v !== null ? <span title="매장 보고">{money(v)}</span> : <input inputMode="numeric" aria-label={`${pet(x.name)} ${fmtDay(d)} 매출`} value={s[d + x.id] ? money(+s[d + x.id]) : ""} onChange={(e) => setS({ ...s, [d + x.id]: e.target.value.replace(/\D/g, "").slice(0, 11) })} />}</td>; })}</tr>)}</tbody>
        <thead><tr><th>날씨</th>{days.map((d) => <th key={d}>{fmtDay(d)}</th>)}</tr></thead><tbody>{REGIONS.map((k) => <tr key={k}><td>{k}</td>{days.map((d) => <td key={d}><input aria-label={`${k} ${fmtDay(d)} 날씨`} maxLength={40} placeholder="흐림 2~10℃" value={w[d + k]} onChange={(e) => setW({ ...w, [d + k]: e.target.value })} /></td>)}</tr>)}</tbody></table>
      {err && <p className="late wide" role="alert">{err}</p>}<button className="main wide" disabled={busy || day > today()}>{busy ? "저장하는 중" : "저장"}</button></form></Sheet>;
}
