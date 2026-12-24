import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { dropDraft, findReport, keepDraft, loadDrafts, saveReport, server, workFor, type Attached, type Draft, type Item, type ReportDetail } from "../api";
import { BOOKS, dayKey, fmtDay, fmtTime, myCompanies, NATIONS, NUMBERS, PART, TEXTS, TIMES, today, useApp, won, writeDay } from "../lib";
import { fillNumbers, totalSales } from "./Numbers";
import { useStores } from "./Shops";
import { lineOf, readNumbers } from "../readReport";
import { AddLink, Attach, Sheet } from "../ui";

export type Target = { part: "hall" | "kitchen" | "work"; store: string; day: string };
/** 임시저장의 이름. 사람마다 따로 저장되니 이름에는 무엇에 대한 보고인지만 적는다 */
const keyOf = (t: Target) => `${t.part}|${t.store}|${t.day}`, targetOf = (k: string): Target => { const [part, store, day] = k.split("|"); return { part: part as Target["part"], store, day }; };
const FRAME = { hall: "1. VOC\n\n2. 매장 운영\n\n3. 시설\n\n4. 근무 인원\n", kitchen: "1. 주방 운영\n\n2. 시설·위생\n\n3. 메뉴\n\n4. 근무 인원\n" };
const CUTS = ["card", "cash", "delivery"];
const tied = (items: Item[] = [], files: Attached[]) => files.filter((f) => items.some((i) => i.f?.includes(f.path)));
const listText = (l: Item[]) => l.map((i) => `${i.done ? "✅ " : "- "}${i.t}${i.n ? `\n${i.n}` : ""}`).join("\n");

/** 쓰다 만 보고. 누르면 이어서 쓴다 */
export function Drafts({ onOpen, n }: { onOpen: (t: Target) => void; n: number }) {
  const a = useApp(), [l, setL] = useState<Draft[]>([]);
  useEffect(() => { let on = true; loadDrafts(a.me.id).then((x) => on && setL(x)); return () => { on = false; }; }, [a.me.id, n]);
  return l.length ? <section className="panel slim drafts"><h2>쓰던 보고 <em className="count">{l.length}</em></h2>{l.map((d) => { const t = targetOf(d.key); return <button key={d.key} className="row" onClick={() => onOpen(t)}><span className="rowt"><b>{t.part === "work" ? `${a.companies.find((c) => c.id === t.store)?.name ?? "본사"} 보고` : `${a.stores.find((s) => s.id === t.store)?.name} ${PART[t.part]} 보고`} <small className="off">{fmtDay(t.day)}</small></b><small className="one">{d.body.text.trim().split("\n")[0] || `사진·파일 ${d.body.files.length}개`} · 임시저장 {fmtTime(d.at)}</small></span><em className="tag">이어 쓰기</em></button>; })}</section> : null;
}

/** 어디의 보고인지 고르고, 큰 칸에 쓰고, 사진을 붙여 올린다 */
export function Write({ first, onClose, onSaved }: { first?: Target; onClose: () => void; onSaved: () => void }) {
  const a = useApp(), stores = useStores(), hq = a.role.side === "hq", cos = myCompanies(a), last = `report-co|${a.me.id}`,
    // 본사 보고는 store 자리에 회사를 적는다. 하나만 맡으면 묻지 않고, 여럿이면 지난번에 고른 회사부터
    home = () => { let was = ""; try { was = localStorage.getItem(last) ?? ""; } catch { /* 못 읽으면 첫 회사 */ } return cos.length === 1 ? cos[0].id : a.co || cos.find((c) => c.id === was)?.id || (a.role.see_all ? "" : cos[0]?.id ?? ""); },
    [t, setT] = useState<Target>(first ? (first.part === "work" && !first.store ? { ...first, store: home() } : first) : (hq ? { part: "work", store: home(), day: today() } : { part: "hall", store: stores[0]?.id ?? "", day: writeDay() }));
  const name = t.part === "work" ? [a.companies.find((c) => c.id === t.store)?.name, `${a.me.name} 보고`].filter(Boolean).join(" - ") : `${a.stores.find((s) => s.id === t.store)?.name ?? ""} - ${a.me.name} ${PART[t.part]} 보고`, pickCo = (store: string) => { setT({ ...t, store }); try { localStorage.setItem(last, store); } catch { /* 기억하지 못해도 된다 */ } };
  return <Sheet label="보고 쓰기" onClose={onClose}><header className="head sm"><div><h1>{name}</h1><label className="daypick">{fmtDay(t.day)}<input type="date" aria-label="날짜" max={today()} value={t.day} onChange={(e) => e.target.value && setT({ ...t, day: e.target.value })} /></label></div><button onClick={onClose}>닫기</button></header>
    {t.part === "work" && cos.length > 1 && <div className="filters where"><div className="seg" role="group" aria-label="어느 회사 보고">{[...(a.role.see_all ? [{ id: "", name: "전체" }] : []), ...cos].map((c) => <button key={c.id} type="button" aria-pressed={t.store === c.id} onClick={() => pickCo(c.id)}>{c.name}</button>)}</div></div>}
    {t.part !== "work" && <div className="filters where">{stores.length > 1 && <select aria-label="매장" value={t.store} onChange={(e) => setT({ ...t, store: e.target.value })}>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}<div className="seg" role="group" aria-label="보고 종류">{(["hall", "kitchen"] as const).map((p) => <button key={p} type="button" aria-pressed={t.part === p} onClick={() => setT({ ...t, part: p })}>{PART[p]}</button>)}</div></div>}
    <Paper key={keyOf(t)} t={t} onClose={onClose} onSaved={onSaved} /></Sheet>;
}

type Body = Draft["body"];
/** 글 하나와 사진이면 끝. 매출과 팀 수는 글에서 읽고, 없으면 두 칸만 적는다. 쓰는 동안 저절로 임시저장된다 */
function Paper({ t, onClose, onSaved }: { t: Target; onClose: () => void; onSaved: () => void }) {
  const max = t.part === "work" && server.clip ? 30 : 10, a = useApp(), { part, store, day } = t, key = keyOf(t), /** 회사를 고르기 전에 쓰던 글 */ bare = `work||${day}`, uid = a.me.id, hall = part === "hall", shop = part !== "work", num = (x: string) => (shop ? readNumbers(x, part as "hall" | "kitchen") : {});
  const [id, setId] = useState<number | null>(null), [f, setF] = useState<Body>(), [base, setBase] = useState<Body>(), [todo, setTodo] = useState<Item[]>([]), [busy, setBusy] = useState(false), [bad, setBad] = useState(false), [fix, setFix] = useState(false), [kept, setKept] = useState(""), [sure, setSure] = useState(false), wait = useRef<{ timer: ReturnType<typeof setTimeout>; v: Body } | null>(null), flying = useRef<Promise<unknown>>(Promise.resolve()), [where, setWhere] = useState<"all" | "here">("all");
  useEffect(() => {
    let on = true;
    Promise.all([shop ? findReport(part as "hall" | "kitchen", day, store).then((mine) => ({ mine, items: [] as Item[] })) : workFor(uid, day, store), loadDrafts(uid)]).then(([{ mine: r, items }, l]) => {
      if (!on) return;
      const d = r?.detail ?? {}, s = (v: unknown) => (typeof v === "number" ? String(v) : ""), n: Record<string, string> = shop ? { sales: s(r?.sales), teams: s(r?.teams), purchase: s(r?.purchase) } : {}, draft = l.find((x) => x.key === key) ?? (shop ? undefined : l.find((x) => x.key === bare));
      if (shop) { NUMBERS.forEach((k) => { n[k] = s(d[k]); }); NATIONS.forEach(([k]) => { n["f_" + k] = s(d.foreign?.[k]); }); if (!n.sales && CUTS.some((k) => n[k])) n.sales = String(totalSales(n)); }
      // 칸이 나뉘어 있던 예전 보고는 제목을 붙여 글 하나로 잇는다
      const old = d.text ?? (shop ? TEXTS[part as "hall" | "kitchen"].filter(([k]) => d[k]).map(([k, name], i) => `${i + 1}. ${name}\n${d[k]}`).join("\n\n") : String(d.note ?? "")), now: Body = { text: old, n, own: Object.keys(n).filter((k) => n[k]), files: r?.files ?? [], links: d.links ?? [] };
      // 쓰는 사이 할 일에 새로 붙인 파일도 함께 올라가게 한다
      const add = draft ? tied(d.items, now.files).filter((x) => !draft.body.files.some((y) => y.path === x.path)) : [];
      setId(r?.id ?? null); setTodo(items); setBase(now); setF(draft ? { ...now, ...draft.body, n: { ...n, ...draft.body.n }, files: [...draft.body.files, ...add] } : !shop && !old.trim() && d.items?.length ? { ...now, text: listText(d.items) } : now); setKept(draft?.at ?? "");
    }, () => on && setBad(true));
    return () => { on = false; };
  }, [key, bare, part, day, store, uid, shop]);
  /** 이 기기에는 바로, 다른 기기에서도 이어 쓰도록 서버에는 잠깐 쉴 때 저장한다 */
  const push = useCallback(async () => { const w = wait.current; if (!w) return; clearTimeout(w.timer); wait.current = null; const job = keepDraft(uid, key, w.v, true); flying.current = job; setWhere(await job ? "all" : "here"); }, [uid, key]);
  useEffect(() => { const hide = () => { if (document.visibilityState === "hidden") void push(); }; document.addEventListener("visibilitychange", hide); return () => { document.removeEventListener("visibilitychange", hide); void push(); }; }, [push]);
  const set = (v: Body) => { setF(v); setSure(false); setKept(new Date().toISOString()); void keepDraft(uid, key, v, false); if (wait.current) clearTimeout(wait.current.timer); wait.current = { v, timer: setTimeout(() => void push(), 1500) }; };
  const forget = async () => { if (wait.current) clearTimeout(wait.current.timer); wait.current = null; await flying.current; await dropDraft(uid, key); if (!shop && key !== bare) await dropDraft(uid, bare); setKept(""); };
  const write = (text: string) => { const own = f!.own, was = num(f!.text), got = num(text), n = { ...f!.n }; Object.keys({ ...was, ...got }).forEach((k) => { if (!own.includes(k)) n[k] = got[k] ?? ""; }); set({ ...f!, text, n }); };
  const fill = (x: Record<string, string>) => {
    const n = { ...f!.n, ...x }, sum = (m: Record<string, string>) => String(CUTS.reduce((t, k) => t + Number(m[k] || 0), 0));
    if (Object.keys(x).some((k) => CUTS.includes(k)) && (!f!.n.sales || f!.n.sales === sum(f!.n))) n.sales = sum(n);   // 나눠 적은 만큼 합계를 맞춘다
    set({ ...f!, n, own: [...new Set([...f!.own, ...Object.keys(x), ...(n.sales !== f!.n.sales ? ["sales"] : [])])] });
  };
  const N = ({ k, label, req }: { k: string; label: string; req?: boolean }) => <label key={k}>{label}<input required={req} inputMode="numeric" value={f!.n[k] ? Number(f!.n[k]).toLocaleString("ko-KR") : ""} onChange={(e) => fill({ [k]: e.target.value.replace(/\D/g, "").slice(0, 11) })} /></label>;
  const val = (k: string) => (f?.n[k] ? Number(f.n[k]) : null);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!f) return;
    const text = f.text.trim(), detail: ReportDetail = {}, foreign: Record<string, number> = {};
    setBusy(true);
    if (hall) Object.assign(detail, fillNumbers(f.n)); if (text) { detail.text = text; const line = lineOf(text); if (line) detail.voc = line; } NATIONS.forEach(([k]) => { const v = val("f_" + k); if (v) foreign[k] = v; });
    const total = Object.values(foreign).reduce((x, y) => x + y, 0); if (total) detail.foreign = foreign; if (f.links?.length) detail.links = f.links;
    const done = await a.quick(async () => {
      if (shop) return saveReport(id, { part, day, store_id: store }, { sales: hall ? val("sales") : null, teams: hall ? val("teams") : null, foreign_teams: hall ? total : null, purchase: hall ? null : val("purchase"), detail, files: f.files });
      const { mine: x } = await workFor(uid, day, store); return saveReport(x?.id ?? null, { part, day }, { detail: { ...detail, ...(store && { co: store }), ...(x?.detail.items && { items: x.detail.items }) }, files: [...f.files, ...tied(x?.detail.items, x?.files ?? []).filter((y) => ![...f.files, ...base!.files].some((z) => z.path === y.path))].slice(0, max) });   // 그사이 체크하거나 붙인 할 일은 그대로 둔다
    }, "보고를 올렸어요.");
    if (done) { await forget(); onSaved(); } else setBusy(false);
  };
  // 글에서 읽었으면 칸 대신 읽은 값만 보여주고, 다를 때만 고치게 한다
  const read = f ? num(f.text) : {}, seen = !fix && !!f && (hall ? !!read.sales && !!read.teams && !!f.n.sales && !!f.n.teams : !!read.purchase && !!f.n.purchase);
  const told = f ? [f.n.sales && `매출 ${won(+f.n.sales)}`, f.n.teams && `${f.n.teams}팀`, f.n.purchase && `사입 ${won(+f.n.purchase)}`, f.n.bookToday && `오늘 예약 ${f.n.bookToday}건`, f.n.bookNext && `내일 예약 ${f.n.bookNext}건`, NATIONS.some(([k]) => read["f_" + k]) && `외국인 ${NATIONS.reduce((t, [k]) => t + Number(f.n["f_" + k] || 0), 0)}팀`].filter((x): x is string => !!x) : [];
  const more = f ? [CUTS.some((k) => f.n[k]) && "카드·현금·배달", TIMES.some(([k]) => f.n[k]) && "시간대", NATIONS.some(([k]) => f.n["f_" + k]) && "외국인", BOOKS.some((b) => f.n[b.sum]) && "예약"].filter(Boolean).join(", ") : "";
  const same = !!base && f?.text === base.text && f.files.length === base.files.length;
  if (bad) return <p className="empty">불러오지 못했어요. 창을 닫고 다시 열어주세요.</p>;
  if (!f) return <p className="empty">불러오는 중</p>;
  return <form className="form easy" onSubmit={submit}>
      {id && !kept && <p className="hint wide">이미 올린 보고예요. 고쳐서 다시 올릴 수 있어요.{!shop && !server.clip && " 지금은 하루에 하나만 올릴 수 있어요."}</p>}
      <label className="wide"><span className="sr">보고 글</span><textarea className="paper" rows={12} maxLength={12000} placeholder="쓰던 보고 글을 붙여넣거나, 편하게 써주세요." value={f.text} onChange={(e) => write(e.target.value)} /></label>
      {!f.text.trim() && (shop ? <button type="button" className="link wide left0" onClick={() => write(FRAME[part as "hall" | "kitchen"])}>양식 넣기</button> : todo.length > 0 && <button type="button" className="link wide left0" onClick={() => write(listText(todo))}>오늘 할 일 {todo.length}개 넣기</button>)}
      {!shop ? null : seen ? <div className="readout wide"><span>{told.map((x) => <em key={x} className="tag">{x}</em>)}</span><button type="button" className="link" onClick={() => setFix(true)}>고치기</button></div>
        : hall ? <>{N({ k: "sales", label: "총 매출(원)", req: true })}{N({ k: "teams", label: "팀 수(건)", req: true })}</> : N({ k: "purchase", label: "오늘 사입(원)" })}
      <Attach dir={shop ? `store/${store}` : `work/${uid}`} uid={uid} list={f.files} max={max} keep={base?.files} onChange={(files) => set({ ...f, files })} label="사진·파일 붙이기" />
      <More title={hall ? "더 적기" : "링크"} sum={more || (f.links?.length ? `${f.links.length}개` : hall ? "카드, 현금, 예약, 외국인, 링크" : "시트, 문서 주소")}>
        {hall && <><p className="hint wide">매출 나눠 적기</p>{N({ k: "card", label: "카드" })}{N({ k: "cash", label: "현금" })}{N({ k: "delivery", label: "배달" })}{TIMES.map(([k, n]) => N({ k, label: n }))}
          <p className="hint wide">예약</p>{BOOKS.map((b) => <Fragment key={b.sum}>{N({ k: b.sum, label: `${b.name}(건)` })}{N({ k: b.people, label: "인원(명)" })}</Fragment>)}
          <p className="hint wide">외국인 팀 수</p>{NATIONS.map(([k, n]) => N({ k: "f_" + k, label: n }))}</>}
        {todo.some((i) => i.l?.length) && <p className="hint wide">오늘 할 일에 붙인 링크 {todo.reduce((n, i) => n + (i.l?.length ?? 0), 0)}개도 보고에 같이 보여요.</p>}<AddLink list={f.links ?? []} onChange={(links) => set({ ...f, links })} /></More>
      <div className="sendbar wide"><p className="hint" role="status">{!kept ? "쓰는 동안 저절로 임시저장돼요." : `${dayKey(kept) === today() ? "" : fmtDay(dayKey(kept)) + " "}${new Date(kept).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" })} 임시저장됨${where === "here" ? " (이 기기에만)" : ""}`}{kept && (sure ? <> · <button type="button" className="link late" onClick={() => { const b = base!; void forget().then(() => { setF(b); setSure(false); }); }}>쓰던 글 버리기</button> <button type="button" className="link" onClick={() => setSure(false)}>그만두기</button></> : <> · <button type="button" className="link" onClick={() => setSure(true)}>처음부터</button></>)}</p>
        <div className="btns"><button type="button" disabled={busy || same} onClick={() => void a.quick(push, "임시저장했어요. 보고 화면에서 이어 쓸 수 있어요.").then(onClose)}>임시저장</button><button className="main" disabled={busy || (!hall && !f.text.trim() && !f.files.length && !f.n.purchase)}>{busy ? "올리는 중" : id ? "고친 내용 올리기" : "올리기"}</button></div></div></form>;
}
function More({ title, sum, children }: { title: string; sum: string; children: React.ReactNode }) {
  const [open, set] = useState(false);
  return <section className={"fold wide" + (open ? " on" : "")}><button type="button" aria-expanded={open} onClick={() => set(!open)}><b>{title}</b><span>{sum}</span><i aria-hidden="true" /></button>{open && <div className="form foldin">{children}</div>}</section>;
}

