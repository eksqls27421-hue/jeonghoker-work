import { Approve } from "../approve";
import { useCallback, useEffect, useRef, useState } from "react";
import { commentReport, loadBy, loadDay, loadReport, loadReports, saveReport, type Comment, type Report, type ReportRow } from "../api";
import { addDays, BOOKS, fmtDay, fmtTime, homeDay, joinedStores, myCompanies, NATIONS, nameOf, PART, roleOf, stampOf, TEXTS, TIMES, today, useApp, won, type App } from "../lib";
import { Bookings, Diff, splitSales } from "./Numbers";
import { useStores } from "./Shops";
import { useOrder } from "../order";
import { Marks, noteOf, NoteTags, Seen } from "../marks";
import { sectionsOf } from "../readReport";
import { Files, Fold, LinkList, Long, Page, Picture, Sheet } from "../ui";
import { Drafts, Write, type Target } from "./Write";

const num = (v: unknown) => (typeof v === "number" ? v : null), STEP = 4;
/** 어느 회사 보고인지. 적혀 있지 않으면 그 사람이 맡은 회사가 하나일 때만 안다 */
const coOf = (a: App, x: Report) => { if (x.detail.co) return x.detail.co; const l = a.memberCompanies.filter((c) => c.member_id === x.author); return l.length === 1 ? l[0].company_id : ""; };
const placeOf = (a: App, x: Report) => (x.part === "work" ? a.companies.find((c) => c.id === coOf(a, x)) : a.stores.find((s) => s.id === x.store_id))?.name ?? "";
const nameFor = (a: App, x: Report) => `${[placeOf(a, x), nameOf(a, x.author)].filter(Boolean).join(" - ")}${x.part === "work" ? "" : " " + PART[x.part]} 보고`;
const NOTE = "\u2003";   // 할 일 아래 설명 줄
/** 카드에 보일 앞부분: 쓴 글, 없으면 예전 칸의 글이나 할 일 목록 */
const wordsOf = ({ part, detail: d }: Report) => (d.text || (part === "work" ? [(d.items ?? []).map((i) => `${i.done ? "✅" : "-"} ${i.t}${i.n ? `\n${NOTE}${i.n.split("\n")[0]}` : ""}`).join("\n"), String(d.note ?? "")].filter(Boolean).join("\n") : TEXTS[part].filter(([k]) => d[k]).map(([k, n]) => `${n}: ${d[k]}`).join("\n"))).replace(/\n\s*\n+/g, "\n").trim();
const flat = (t: string) => t.replace(/[\s[\]()<>:]/g, "");
/** 글의 줄마다 모양을 정한다. 끝난 일은 체크, 할 일은 점, 매장·회사 이름만 있는 줄은 소제목 */
function linesOf(a: App, text: string) {
  const names = [...a.stores, ...a.companies].map((s) => flat(s.name));
  return text.split("\n").filter((x) => x.trim() && !/^[\s=━─\-_*]+$/.test(x)).map((y) => {
    const x = y.trim(); if (y.startsWith(NOTE)) return { t: x, k: "sub" };
    const done = /[✅☑✔]/u.test(x), mark = /^([-•·*▪▫■□◾◽]|>)\uFE0F?\s*/u, t = x.replace(/[✅☑✔]\uFE0F?/gu, "").trim().replace(mark, ""), n = flat(t);
    return { t, k: n.length > 1 && names.some((z) => z.startsWith(n)) ? "place" : done ? "ok" : mark.test(x) ? "dot" : "" };
  }).filter((x) => x.t);
}
const MAX = 7;
function Lines({ text }: { text: string }) { const l = linesOf(useApp(), text); return l.length ? <ul className="lines">{l.slice(0, MAX).map((x, i) => <li key={i} className={x.k ? `l-${x.k}` : undefined}>{x.k === "ok" && <span className="sr">끝남 </span>}{x.t}</li>)}{l.length > MAX && <li className="l-sub">{l.length - MAX}줄 더</li>}</ul> : null; }

/** 플로우처럼 올라온 보고가 카드로 쭉 보이고, 누르면 전체 내용과 댓글이 열린다. 볼 수 있는 범위는 데이터베이스가 정한다 */
export function Reports({ reportId }: { reportId?: string }) {
  const a = useApp(), r = a.role, hq = r.side === "hq", canStore = r.can_report || r.see_report, may = hq || r.can_report, stores = useStores(), ids = new Set(stores.map((s) => s.id));
  const [upto, setUpto] = useState(today()), [n, setN] = useState(STEP), [spot, setSpot] = useState(""), who = reportId?.match(/^by-([0-9a-f-]{36})$/)?.[1] ?? "", kind = spot === "work" || spot === "store" ? spot : spot ? "store" : "", store = kind === "store" && spot !== "store" ? spot : "", [got, setGot] = useState<{ l: Report[]; rows: Map<number, ReportRow> }>(), [bad, setBad] = useState(false), [write, setWrite] = useState<Target | true | null>(null), [seq, bump] = useState(0);
  const again = useCallback(() => bump((x) => x + 1), []);
  useEffect(() => { setN(STEP); setGot(undefined); }, [who]);
  useEffect(() => { let on = true; const span = Array.from({ length: n }, (_, i) => addDays(upto, -i)); (who ? loadBy(who, n * 3) : loadReports(span)).then((l) => Promise.all([l, ...(who ? [...new Set(l.map((x) => x.day))] : span).map(loadDay)])).then(([l, ...d]) => { if (on) { setGot({ l: l as Report[], rows: new Map((d as ReportRow[][]).flat().map((x) => [x.id, x])) }); setBad(false); } }, () => on && setBad(true)); return () => { on = false; }; }, [upto, n, who, a.tick.reports, seq]);
  const arg = reportId; useEffect(() => { const t = arg?.match(/^trend-(\d{4}-\d\d-\d\d)$/)?.[1]; if (t) location.replace(`#/sales/${t}`); else if (arg === "write") { if (may) setWrite(true); location.replace("#/reports"); } }, [arg, may]);
  // 위에서 회사를 고르면 그 회사 보고만. 회사를 모르는 보고는 그 회사를 맡은 사람 것이면 보인다
  const inCo = (x: Report) => !a.co || coOf(a, x) === a.co || (!coOf(a, x) && a.memberCompanies.some((c) => c.member_id === x.author && c.company_id === a.co));
  // 매출만 적힌 빈 보고는 아직 쓰는 중이라 카드로 보이지 않는다
  const list = (got?.l ?? []).filter((x) => who ? x.author === who && (x.part === "work" || ids.has(x.store_id!)) : (x.part === "work" ? kind !== "store" && inCo(x) : kind !== "work" && ids.has(x.store_id!) && (!store || x.store_id === store))).filter((x) => (x.part !== "hall" || x.sales !== null) && (x.part !== "work" || wordsOf(x) || x.files.length)).sort((x, y) => y.day.localeCompare(x.day) || y.created_at.localeCompare(x.created_at)), days = [...new Set(list.map((x) => x.day))];
  const people = a.members.filter((m) => m.active && (hq ? (a.roles.find((q) => q.id === m.role_id)?.side === "hq" ? !a.co || a.memberCompanies.some((c) => c.member_id === m.id && c.company_id === a.co) : canStore && a.roles.find((q) => q.id === m.role_id)?.can_report && a.memberStores.some((s) => s.member_id === m.id && ids.has(s.store_id))) : a.memberStores.some((s) => s.member_id === m.id && ids.has(s.store_id)) && a.roles.find((q) => q.id === m.role_id)?.can_report)), go = (id: string) => { location.hash = id ? `#/reports/by-${id}` : "#/reports"; };
  const joined = joinedStores(a);
  const last = homeDay(a), miss = !who && got && upto >= last && canStore && kind !== "work" ? stores.filter((s) => joined.has(s.id) && !got.l.some((x) => x.store_id === s.id && x.day === last && x.part === "hall" && x.sales !== null)) : [];
  return (
    <Page title="보고" action={may ? <button className="main writebtn" onClick={() => setWrite(true)}>보고 쓰기</button> : undefined}>
      {may && <Drafts n={seq} onOpen={setWrite} />}
      <div className="filters feedbar">{!who && canStore && (hq || stores.length > 1) && <select aria-label="회사·매장" value={spot} onChange={(e) => setSpot(e.target.value)}><option value="">{hq ? "본사·매장 모두" : "모든 매장"}</option>{hq && <><option value="work">본사 보고만</option><option value="store">매장 보고만</option></>}{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        {(people.length > 1 || who) && <select aria-label="사람" value={who} onChange={(e) => go(e.target.value)}><option value="">모든 사람</option>{who && !people.some((m) => m.id === who) && <option value={who}>{nameOf(a, who)}</option>}{([["본사", "hq"], ["매장", "store"]] as const).map(([g, side]) => { const l = people.filter((m) => a.roles.find((q) => q.id === m.role_id)?.side === side); return l.length > 0 && <optgroup key={g} label={g}>{l.map((m) => <option key={m.id} value={m.id}>{side === "store" && hq ? `${a.stores.find((s) => a.memberStores.some((q) => q.member_id === m.id && q.store_id === s.id))?.name ?? ""} ${m.name}` : m.name}</option>)}</optgroup>; })}</select>}
        {!who && <input type="date" aria-label="이 날부터 거꾸로 보기" max={today()} value={upto} onChange={(e) => { if (e.target.value) { setUpto(e.target.value); setN(STEP); } }} />}</div>
      {who && <header className="head sm byone"><h2>{nameOf(a, who)} <small className="off">{roleOf(a, who)} · 지난 보고 모두</small></h2><button onClick={() => go("")}>전체 보고로</button></header>}
      {bad && <p className="alert" role="alert">보고를 불러오지 못했어요. <button onClick={again}>다시 시도</button></p>}
      {miss.length > 0 && <p className="hint missing"><b>{fmtDay(last)} 홀 보고 안 올린 매장 {miss.length}곳</b> {miss.map((s) => s.name).join(", ")}</p>}
      {!got && !bad && <p className="empty">불러오는 중</p>}
      <div className="feed">{days.map((d) => <section key={d}><h2>{fmtDay(d)}{d === today() && " 오늘"}</h2>{list.filter((x) => x.day === d).map((x) => <Card key={x.id} x={x} row={got!.rows.get(x.id)} one={!!who} onChanged={again} />)}</section>)}</div>
      {got && !list.length && <p className="empty">{who ? "아직 올린 보고가 없어요." : "이 기간에 올라온 보고가 없어요."}</p>}
      {got && (!who || got.l.length >= n * 3) && <button className="older" onClick={() => setN(n + STEP)}>이전 보고 더 보기</button>}
      {write && <Write first={write === true ? undefined : write} onClose={() => { setWrite(null); again(); }} onSaved={() => { setWrite(null); setUpto(today()); again(); }} />}
      {reportId && /^\d+$/.test(reportId) && <ReportSheet key={reportId} id={+reportId} onClose={() => { location.hash = "#/reports"; }} onChanged={again} onEdit={setWrite} />}
    </Page>
  );
}

function Card({ x, row, one, onChanged }: { x: Report; row?: ReportRow; onChanged: () => void; /** 이미 이 사람 것만 보는 중 */ one?: boolean }) {
  const a = useApp(), note = noteOf(a, "report", x.id), who = nameOf(a, x.author), pics = x.files.filter((f) => f.img), rest = x.files.length - Math.min(3, pics.length), links = new Set([...(x.detail.links ?? []), ...(x.detail.items ?? []).flatMap((i) => i.l ?? [])]).size, short = x.part === "work" ? "" : placeOf(a, x).replace(/^(스케줄|샤브인서울|우나|더기와|공감) /, "");
  return <article className={pics.length ? "post wide" : "post"}><header><span className={`face ${x.part === "work" ? "k-dm" : x.part === "hall" ? "k-store" : "k-group"}`} aria-hidden="true">{(short || who).slice(0, 2)}</span><div><h3><a href={`#/reports/${x.id}`}>{nameFor(a, x)}</a></h3><small>{roleOf(a, x.author)} · {stampOf(x.created_at, x.updated_at)}</small></div><NoteTags n={note} /></header>
    {(x.sales !== null || x.purchase !== null) && <p className="nums1">{x.sales !== null && <b>매출 {won(x.sales)}</b>}{row && <Diff now={x.sales} was={row.last_week} />}{x.teams !== null && <span>{x.teams}팀</span>}{x.purchase !== null && <b>사입 {won(x.purchase)}</b>}</p>}
    <Lines text={wordsOf(x)} />
    <AskCo x={x} onChanged={onChanged} />
    {pics.length > 0 && <div className="shots">{pics.slice(0, 3).map((f) => <Picture key={f.path} path={f.path} bucket="files" alt={f.name} />)}</div>}
    <footer>{rest > 0 && <span>{pics.length ? `사진·파일 ${rest}개 더` : `파일 ${rest}개`}</span>}{links > 0 && <span>링크 {links}개</span>}<span>댓글 {row?.comments ?? 0}</span>{(note?.seen ?? row?.checks ?? 0) > 0 ? <span><Bare n={note} fallback={row?.checks ?? 0} /></span> : <span>아직 확인 전</span>}{!one && <a className="past" href={`#/reports/by-${x.author}`}>{who} 지난 보고</a>}</footer></article>;
}
/** 회사가 적히지 않은 예전 보고. 여러 회사를 맡은 글쓴이가 한 번 누르면 제목에 붙는다 */
function AskCo({ x, onChanged }: { x: Report; onChanged: () => void }) {
  const a = useApp(), [busy, setBusy] = useState(false), cos = myCompanies(a);
  if (x.part !== "work" || x.author !== a.me.id || coOf(a, x) || cos.length < 2) return null;
  const put = async (co: string) => { setBusy(true); await a.quick(async () => { const now = await loadReport(x.id); await saveReport(x.id, { part: "work", day: x.day }, { detail: { ...(now?.report ?? x).detail, co } }); onChanged(); }, "제목에 회사를 붙였어요."); setBusy(false); };
  return <div className="askco" role="group" aria-label="어느 회사 보고인지 고르기"><span>어느 회사 보고예요?</span>{cos.map((c) => <button key={c.id} disabled={busy} onClick={() => void put(c.id)}>{c.name}</button>)}</div>;
}
const Bare = ({ n, fallback }: { n: Parameters<typeof Seen>[0]["n"]; fallback: number }) => <>확인 {n?.seen || fallback}{n && n.emojis.length > 0 && ` ${[...new Set(n.emojis)].join("")}`}</>;

function ReportSheet({ id, onClose, onChanged, onEdit }: { id: number; onClose: () => void; onChanged: () => void; onEdit: (t: Target) => void }) {
  const a = useApp(), box = useRef<HTMLTextAreaElement>(null), [d, setD] = useState<{ report: Report; comments: Comment[]; checks: string[] } | null>(), [row, setRow] = useState<ReportRow>(), [text, setText] = useState("");
  const load = useCallback(async () => { try { const x = await loadReport(id); setD(x); if (x) setRow((await loadDay(x.report.day)).find((y) => y.id === id)); } catch { setD(null); } }, [id]);
  useEffect(() => { void load(); }, [load, a.tick.reports]);
  const order = useOrder({ store: d?.report.store_id, people: d && !d.report.store_id && d.report.author !== a.me.id ? [d.report.author] : [] });
  const post = async () => { const t = text.trim(); if (t && await a.quick(async () => { await commentReport(id, t); await load(); onChanged(); })) setText(""); };
  if (!d) return <Sheet label="보고" onClose={onClose}><header className="head sm"><h1>보고</h1><button onClick={onClose}>닫기</button></header><p className="empty">{d === undefined ? "불러오는 중" : "보고를 열 수 없어요. 볼 권한이 없거나 연결이 끊겼어요."}</p></Sheet>;
  const x = d.report, v = x.detail, title = nameFor(a, x), mine = x.author === a.me.id, mayEdit = x.part === "work" ? mine : a.role.can_report && (mine || a.role.can_invite_store);
  const nations = NATIONS.filter(([k]) => v.foreign?.[k]).map(([k, n]) => `${n} ${v.foreign![k]}팀`).join(", "), cut = splitSales(x.sales, v);
  const facts: [string, React.ReactNode][] = x.part === "work" ? [] : [["매출", x.sales !== null && <><b>{won(x.sales)}</b> {row && <Diff now={x.sales} was={row.last_week} />}</>], ["팀 수", x.teams !== null && `${x.teams}팀`], ["테이블 단가", x.sales && x.teams ? won(Math.round(x.sales / x.teams)) : null], ["카드", cut.card !== null && won(cut.card)], ["현금", cut.cash !== null && won(cut.cash)], ["배달", cut.delivery !== null && <>{won(cut.delivery)}{cut.apps && <small className="off"> {cut.apps}</small>}</>], ...TIMES.map(([k, n]) => [n, num(v[k]) !== null && won(v[k] as number)] as [string, React.ReactNode]),
    ["오늘 사입", x.purchase !== null && won(x.purchase)], ["이번 달 매출", x.part === "hall" && row?.month_sales ? won(row.month_sales) : null], ["이번 달 사입", x.part === "kitchen" && row?.month_purchase ? won(row.month_purchase) : null], ["외국인", nations], ...BOOKS.map((b) => [b.name, num(v[b.sum]) !== null && <Bookings d={v} b={b} />] as [string, React.ReactNode])];
  const todo = <ul className="todo">{(v.items ?? []).map((i, n) => <li key={n}><span className={i.done ? "done" : ""}>{i.t}</span>{i.n && <Long text={i.n} />}{!v.text && <Files list={x.files.filter((f) => i.f?.includes(f.path))} />}<LinkList list={i.l ?? []} /></li>)}</ul>, tied = v.text ? [] : (v.items ?? []).flatMap((i) => i.f ?? []);
  return (
    <Sheet label={title} onClose={onClose}>
      <header className="head sm"><div><h1>{title}</h1><p className="sumline">{fmtDay(x.day)} · {nameOf(a, x.author)} · {stampOf(x.created_at, x.updated_at)}</p></div><button onClick={onClose}>닫기</button></header>
      {facts.some(([, y]) => y) && <dl>{facts.filter(([, y]) => y).map(([k, y]) => <div key={k} className="pair"><dt>{k}</dt><dd>{y}</dd></div>)}</dl>}
      {v.text ? (sectionsOf(v.text)?.map((y, n) => <section key={n} className="part">{y.name && <h3>{y.name}</h3>}<Long text={y.body} max={3000} /></section>) ?? <Long text={v.text} max={3000} />) : x.part !== "work" && TEXTS[x.part].filter(([k]) => v[k]).map(([k, name]) => <section key={k} className="part"><h3>{name}</h3><Long text={String(v[k])} max={3000} /></section>)}
      {x.part === "work" && (v.items ?? []).length > 0 && (v.text ? <Fold title="할 일" sum={`${v.items!.length}개 중 ${v.items!.filter((i) => i.done).length}개 끝`}>{todo}</Fold> : todo)}{x.part === "work" && !v.text && typeof v.note === "string" && v.note && <Long text={v.note} />}
      <Files list={x.files.filter((f) => !tied.includes(f.path))} /><LinkList list={[...new Set([...(v.links ?? []), ...(v.text ? (v.items ?? []).flatMap((i) => i.l ?? []) : [])])]} />
      <div className="btns gap">{mayEdit && <button onClick={() => { onClose(); onEdit({ part: x.part, store: x.store_id ?? v.co ?? "", day: x.day }); }}>고치기</button>}</div>
      <Approve kind="report" id={id} ask={mine} />
      <Marks kind="report" id={id} author={x.author} />
      <h2 className="gap">댓글 {d.comments.length || ""}</h2>
      <div className="msgs free">{d.comments.map((c) => <div key={c.id} className={c.author === a.me.id ? "msg me" : "msg"}><small>{nameOf(a, c.author)} · {fmtTime(c.created_at)}</small><Long text={c.body} /></div>)}</div>
      <form className="say" onSubmit={(e) => { e.preventDefault(); if (!order.ask(text, post)) void post(); }}>{order.tip(text, setText, box)}<textarea ref={box} rows={2} maxLength={4000} aria-label="댓글" placeholder="댓글" value={text} onChange={(e) => setText(e.target.value)} /><button className="main" disabled={!text.trim()}>보내기</button></form>{order.sheet}
    </Sheet>
  );
}
