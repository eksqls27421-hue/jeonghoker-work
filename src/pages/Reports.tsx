import { Approve } from "../approve";
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { commentReport, findReport, loadDay, loadReport, myWork, saveReport, type Attached, type Comment, type Item, type Report, type ReportDetail, type ReportRow } from "../api";
import { addDays, BOOKS, fmtDay, fmtTime, homeDay, man, NATIONS, nameOf, PART, roleOf, NUMBERS, stampOf, TEXTS, TIMES, today, useApp, won, writeDay } from "../lib";
import { Bookings, fillNumbers, Diff, splitSales, totalSales } from "./Numbers";
import { useStores } from "./Shops";
import { TrendView } from "./Trend";
import { MonthView } from "./Month";
import { useOrder } from "../order";
import { Marks, noteOf, noteRank, NoteTags, Seen } from "../marks";
import { lineOf, mergeWork, readNumbers, readWork, sectionsOf } from "../readReport";
import { AddLink, Attach, Files, Fold, LinkList, Long, Page, Sheet } from "../ui";

const num = (v: unknown) => (typeof v === "number" ? v : null);

export function Reports({ reportId }: { reportId?: string }) {
  const a = useApp(), r = a.role, canStore = r.can_report || r.see_report, hq = r.side === "hq", [tab, setTab] = useState<"trend" | "store" | "work" | "month">(canStore && (!hq || r.see_all) ? "store" : "work"), [day, setDay] = useState(canStore && (!hq || r.see_all) ? homeDay(a) : today()), [rows, setRows] = useState<ReportRow[]>(), [bad, setBad] = useState(false), [form, setForm] = useState<{ store: string; part: "hall" | "kitchen" } | null>(null), [n, bump] = useState(0);
  const jump = reportId?.match(/^trend-(\d{4}-\d\d-\d\d)$/)?.[1]; useEffect(() => { if (jump) { setTab("trend"); setDay(jump); location.replace("#/reports"); } }, [jump]);
  /** 본사 보고는 오늘 것을 쓰고, 매장 보고는 마지막 마감 것을, 매출추이는 어제 것을 먼저 본다. 날짜를 직접 골랐으면 그대로 둔다 */
  const firstDay = (k: typeof tab) => (k === "work" ? today() : k === "store" ? homeDay(a) : addDays(today(), -1));
  const again = useCallback(() => bump((x) => x + 1), []);
  useEffect(() => { let on = true; loadDay(day).then((x) => { if (on) { setRows(x); setBad(false); } }, () => on && setBad(true)); return () => { on = false; }; }, [day, a.tick.reports, n]);
  const stores = useStores();
  const get = (s: string, p: string) => rows?.find((x) => x.store_id === s && x.part === p && (p !== "hall" || x.sales !== null)), halls = stores.map((s) => get(s.id, "hall")).filter((x): x is ReportRow => !!x), missing = stores.filter((s) => !get(s.id, "hall"));
  const sum = (f: (x: ReportRow) => number | null) => halls.reduce((t, x) => t + (f(x) ?? 0), 0), both = halls.filter((x) => x.last_week && x.sales !== null), works = (rows ?? []).filter((x) => x.part === "work");
  const top = (s: string) => Math.max(...(["hall", "kitchen"] as const).map((p) => { const x = get(s, p); return x ? noteRank(noteOf(a, "report", x.id)) : 0; }));
  const cell = (s: string, p: "hall" | "kitchen") => { const x = get(s, p); return x ? <button className="row" onClick={() => { location.hash = `#/reports/${x.id}`; }}>
    <span className={`dot ${x.checks ? "s3" : "s2"}`} aria-label={x.checks ? "본사 확인함" : "확인 전"} />
    <span className="rowt"><b>{PART[p]}{x.sales !== null && ` ${won(x.sales)}`}{p === "kitchen" && x.purchase !== null && ` 사입 ${won(x.purchase)}`} <Diff now={x.sales} was={x.last_week} /></b><small className="one">{[x.teams !== null && `${x.teams}팀`, !!x.foreign_teams && `외국인 ${x.foreign_teams}팀`, x.line].filter(Boolean).join(" · ") || "내용 보기"}<span className="when">올림 {fmtTime(x.created_at)}</span><Seen n={noteOf(a, "report", x.id)} /></small></span><NoteTags n={noteOf(a, "report", x.id)} />
    {x.files > 0 && <em className="tag">첨부 {x.files}</em>}{x.comments > 0 && <em className="tag">댓글 {x.comments}</em>}</button>
    : r.can_report ? <button className="write" onClick={() => setForm({ store: s, part: p })}><b>{PART[p]} 보고 쓰기</b><small>{p === "hall" && rows?.some((x) => x.store_id === s && x.part === p) ? "숫자는 적어뒀어요" : "아직 안 썼어요"}</small></button> : null; };
  return (
    <Page title="보고" action={tab === "month" ? undefined : <div className="btns"><button aria-label="전날" onClick={() => setDay(addDays(day, -1))}>이전</button><input type="date" aria-label="날짜" max={today()} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /><button aria-label="다음 날" disabled={day >= today()} onClick={() => setDay(addDays(day, 1))}>다음</button></div>}>
      {canStore && <div className="chips" role="group" aria-label="보고 종류">{(!hq ? ["store", "month"] as const : r.see_all ? ["store", "trend", "month", "work"] as const : ["work", "store", "trend", "month"] as const).map((k) => <button key={k} aria-pressed={tab === k} onClick={() => { if (tab !== k && day === firstDay(tab)) setDay(firstDay(k)); setTab(k); }}>{{ store: "매장 보고", trend: "매출추이", month: "월 누적", work: "본사 보고" }[k]}</button>)}</div>}
      {bad && <p className="alert" role="alert">보고를 불러오지 못했어요. <button onClick={again}>다시 시도</button></p>}
      {tab === "month" ? <MonthView stores={stores} /> : tab === "trend" ? <TrendView key={day} day={day} stores={stores} /> : tab === "work" && hq ? <>
        <MyWork key={day} day={day} />
        <section className="panel"><h2>다른 사람 보고 <small className="off">{fmtDay(day)}</small></h2>{works.filter((x) => x.author !== a.me.id).sort((x, y) => noteRank(noteOf(a, "report", y.id)) - noteRank(noteOf(a, "report", x.id))).map((x) => <button key={x.id} className="row" onClick={() => { location.hash = `#/reports/${x.id}`; }}><span className={`dot ${x.items && x.items === x.done ? "s3" : "s1"}`} aria-hidden="true" /><span className="rowt"><b>{nameOf(a, x.author)} <small className="off">{roleOf(a, x.author)}</small></b><small className="one">{x.items ? `${x.items}개 중 ${x.done}개 끝 · ` : ""}{x.line}</small></span><NoteTags n={noteOf(a, "report", x.id)} />{x.files > 0 && <em className="tag">첨부 {x.files}</em>}{x.comments > 0 && <em className="tag">댓글 {x.comments}</em>}</button>)}
          {works.every((x) => x.author === a.me.id) && <p className="empty">아직 다른 사람이 쓴 보고가 없어요.</p>}</section>
      </> : !rows && !bad ? <p className="empty">불러오는 중</p> : <>
        {hq && <div className="tiles"><div className="tile lilac"><span>매출 합계</span><strong className="mid">{man(sum((x) => x.sales))}</strong><small>{both.length ? <Diff now={both.reduce((t, x) => t + x.sales!, 0)} was={both.reduce((t, x) => t + x.last_week!, 0)} /> : "지난주 자료 없음"}</small></div>
          <div className="tile sky"><span>외국인</span><strong className="mid">{sum((x) => x.foreign_teams)}팀</strong><small>전체 {sum((x) => x.teams)}팀</small></div>
          <div className={`tile ${missing.length ? "rose" : "mint"}`}><span>보고 안 한 매장</span><strong className="mid">{missing.length}곳</strong><small>{missing.map((s) => s.name).join(", ") || "모두 올렸어요"}</small></div></div>}
        {stores.filter((s) => !hq || get(s.id, "hall") || get(s.id, "kitchen")).sort((x, y) => top(y.id) - top(x.id)).map((s) => { const h = get(s.id, "hall"); return <section key={s.id} className="panel slim"><h2>{s.name}{h?.month_sales ? <small className="off">이번 달 {man(h.month_sales)}</small> : null}</h2>{cell(s.id, "hall")}{cell(s.id, "kitchen")}</section>; })}
        {hq && rows && !halls.length && <p className="empty">{fmtDay(day)}에 올라온 매장 보고가 없어요.</p>}
      </>}
      {form && <ReportForm {...form} day={day > writeDay() ? writeDay() : day} onClose={() => setForm(null)} onSaved={(d) => { setForm(null); setDay(d); again(); }} />}
      {reportId && /^\d+$/.test(reportId) && <ReportSheet key={reportId} id={+reportId} onClose={() => { location.hash = "#/reports"; }} onChanged={again} />}
    </Page>
  );
}

function ReportSheet({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const a = useApp(), box = useRef<HTMLTextAreaElement>(null), [d, setD] = useState<{ report: Report; comments: Comment[]; checks: string[] } | null>(), [row, setRow] = useState<ReportRow>(), [edit, setEdit] = useState(false), [text, setText] = useState("");
  const load = useCallback(async () => { try { const x = await loadReport(id); setD(x); if (x) setRow((await loadDay(x.report.day)).find((y) => y.id === id)); } catch { setD(null); } }, [id]);
  useEffect(() => { void load(); }, [load, a.tick.reports]);
  const order = useOrder({ store: d?.report.store_id, people: d && !d.report.store_id && d.report.author !== a.me.id ? [d.report.author] : [] });
  const post = async () => { const t = text.trim(); if (t && await a.quick(async () => { await commentReport(id, t); await load(); onChanged(); })) setText(""); };
  if (!d) return <Sheet label="보고" onClose={onClose}><header className="head sm"><h1>보고</h1><button onClick={onClose}>닫기</button></header><p className="empty">{d === undefined ? "불러오는 중" : "보고를 열 수 없어요. 볼 권한이 없거나 연결이 끊겼어요."}</p></Sheet>;
  const x = d.report, v = x.detail, store = a.stores.find((s) => s.id === x.store_id)?.name, title = `${store ?? nameOf(a, x.author)} ${PART[x.part]} 보고`, mine = x.author === a.me.id, mayEdit = x.part !== "work" && a.role.can_report && (mine || a.role.can_invite_store);
  if (edit) return <ReportForm store={x.store_id!} part={x.part as "hall" | "kitchen"} day={x.day} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); void load(); onChanged(); }} />;
  const nations = NATIONS.filter(([k]) => v.foreign?.[k]).map(([k, n]) => `${n} ${v.foreign![k]}팀`).join(", "), cut = splitSales(x.sales, v);
  const facts: [string, React.ReactNode][] = x.part === "work" ? [] : [["매출", x.sales !== null && <><b>{won(x.sales)}</b> {row && <Diff now={x.sales} was={row.last_week} />}</>], ["팀 수", x.teams !== null && `${x.teams}팀`], ["테이블 단가", x.sales && x.teams ? won(Math.round(x.sales / x.teams)) : null], ["카드", cut.card !== null && won(cut.card)], ["현금", cut.cash !== null && won(cut.cash)], ["배달", cut.delivery !== null && <>{won(cut.delivery)}{cut.apps && <small className="off"> {cut.apps}</small>}</>], ...TIMES.map(([k, n]) => [n, num(v[k]) !== null && won(v[k] as number)] as [string, React.ReactNode]),
    ["오늘 사입", x.purchase !== null && won(x.purchase)], ["이번 달 매출", x.part === "hall" && row?.month_sales ? won(row.month_sales) : null], ["이번 달 사입", x.part === "kitchen" && row?.month_purchase ? won(row.month_purchase) : null], ["외국인", nations], ...BOOKS.map((b) => [b.name, num(v[b.sum]) !== null && <Bookings d={v} b={b} />] as [string, React.ReactNode])];
  return (
    <Sheet label={title} onClose={onClose}>
      <header className="head sm"><div><h1>{title}</h1><p className="sumline">{fmtDay(x.day)} · {nameOf(a, x.author)} · {stampOf(x.created_at, x.updated_at)}</p></div><button onClick={onClose}>닫기</button></header>
      {facts.some(([, y]) => y) && <dl>{facts.filter(([, y]) => y).map(([k, y]) => <div key={k} className="pair"><dt>{k}</dt><dd>{y}</dd></div>)}</dl>}
      {x.part === "work" ? <><ul className="todo">{(v.items ?? []).map((i, n) => <li key={n}><span className={i.done ? "done" : ""}>{i.t}</span>{i.n && <Long text={i.n} />}</li>)}</ul>{typeof v.note === "string" && v.note && <Long text={v.note} />}</>
        : v.text ? (sectionsOf(v.text)?.map((y, n) => (y.name ? <Fold key={n} title={y.name} sum={y.body} open={/voc|고객/i.test(y.name)}><Long text={y.body} max={600} /></Fold> : <Long key={n} text={y.body} />)) ?? <Long text={v.text} max={600} />) : TEXTS[x.part].filter(([k]) => v[k]).map(([k, name]) => <Fold key={k} title={name} sum={String(v[k])} open={k === "voc"}><Long text={String(v[k])} max={600} /></Fold>)}
      <Files list={x.files} /><LinkList list={v.links ?? []} />
      <div className="btns gap">{mayEdit && <button onClick={() => setEdit(true)}>고치기</button>}</div>
      <Approve kind="report" id={id} ask={mine} />
      <Marks kind="report" id={id} author={x.author} />
      <h2 className="gap">댓글 {d.comments.length || ""}</h2>
      <div className="msgs free">{d.comments.map((c) => <div key={c.id} className={c.author === a.me.id ? "msg me" : "msg"}><small>{nameOf(a, c.author)} · {fmtTime(c.created_at)}</small><Long text={c.body} /></div>)}</div>
      <form className="say" onSubmit={(e) => { e.preventDefault(); if (!order.ask(text, post)) void post(); }}>{order.tip(text, setText, box)}<textarea ref={box} rows={2} maxLength={4000} aria-label="댓글" placeholder="댓글" value={text} onChange={(e) => setText(e.target.value)} /><button className="main" disabled={!text.trim()}>보내기</button></form>{order.sheet}
    </Sheet>
  );
}

/** 쓰던 내용은 이 기기에 남겨 두어 창이 닫혀도 이어 쓴다. own은 사람이 직접 고친 숫자라 글에서 다시 읽지 않는다 */
type Draft = { text: string; n: Record<string, string>; own: string[]; files: Attached[]; links?: string[] };
const FRAME = { hall: "1. VOC\n\n2. 매장 운영\n\n3. 시설\n\n4. 근무 인원\n", kitchen: "1. 주방 운영\n\n2. 시설·위생\n\n3. 메뉴\n\n4. 근무 인원\n" };
const CUTS = ["card", "cash", "delivery"];
/** 글 하나와 사진이면 끝. 매출과 팀 수는 붙여넣은 글에서 읽고, 없으면 두 칸만 적는다 */
function ReportForm({ store, part, day: first, onClose, onSaved }: { store: string; part: "hall" | "kitchen"; day: string; onClose: () => void; onSaved: (day: string) => void }) {
  const a = useApp(), [day, setDay] = useState(first), [id, setId] = useState<number | null>(null), [f, setF] = useState<Draft>(), [busy, setBusy] = useState(false), [bad, setBad] = useState(false), [fix, setFix] = useState(false), hall = part === "hall", key = `report2|${a.me.id}|${store}|${part}|${day}`;
  useEffect(() => {
    let on = true; setF(undefined); setBad(false);
    findReport(part, day, store).then((r) => {
      if (!on) return;
      let kept: Draft | null = null; try { kept = JSON.parse(localStorage.getItem(key) ?? "null") as Draft | null; } catch { /* 저장된 초안이 없으면 새로 쓴다 */ }
      const d = r?.detail ?? {}, s = (v: unknown) => (typeof v === "number" ? String(v) : ""), n: Record<string, string> = { sales: s(r?.sales), teams: s(r?.teams), purchase: s(r?.purchase) };
      NUMBERS.forEach((k) => { n[k] = s(d[k]); }); NATIONS.forEach(([k]) => { n["f_" + k] = s(d.foreign?.[k]); });
      if (!n.sales && CUTS.some((k) => n[k])) n.sales = String(totalSales(n));
      // 칸이 나뉘어 있던 예전 보고는 제목을 붙여 글 하나로 잇는다
      const text = d.text ?? TEXTS[part].filter(([k]) => d[k]).map(([k, name], i) => `${i + 1}. ${name}\n${d[k]}`).join("\n\n");
      setId(r?.id ?? null); setF({ text: kept?.text || text, n: { ...n, ...Object.fromEntries(Object.entries(kept?.n ?? {}).filter(([, v]) => v)) }, own: [...new Set([...Object.keys(n).filter((k) => n[k]), ...(kept?.own ?? [])])], files: kept?.files ?? r?.files ?? [], links: kept?.links ?? d.links ?? [] });
    }, () => on && setBad(true));
    return () => { on = false; };
  }, [key, part, day, store]);
  const set = (v: Draft) => { setF(v); try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* 저장이 막혀도 이번 화면에서는 쓸 수 있다 */ } };
  const write = (text: string) => { const own = f!.own, was = readNumbers(f!.text, part), got = readNumbers(text, part), n = { ...f!.n }; Object.keys({ ...was, ...got }).forEach((k) => { if (!own.includes(k)) n[k] = got[k] ?? ""; }); set({ ...f!, text, n }); };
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
    const done = await a.quick(() => saveReport(id, { part, day, store_id: store }, { sales: hall ? val("sales") : null, teams: hall ? val("teams") : null, foreign_teams: hall ? total : null, purchase: hall ? null : val("purchase"), detail, files: f.files }), "보고를 올렸어요.");
    setBusy(false); if (done) { try { localStorage.removeItem(key); } catch { /* 없어도 된다 */ } onSaved(day); }
  };
  // 글에서 읽었으면 칸 대신 읽은 값만 보여주고, 다를 때만 고치게 한다
  const read = f ? readNumbers(f.text, part) : {}, seen = !fix && !!f && (hall ? !!read.sales && !!read.teams && !!f.n.sales && !!f.n.teams : !!read.purchase && !!f.n.purchase);
  const told = f ? [f.n.sales && `매출 ${won(+f.n.sales)}`, f.n.teams && `${f.n.teams}팀`, f.n.purchase && `사입 ${won(+f.n.purchase)}`, f.n.bookToday && `오늘 예약 ${f.n.bookToday}건`, f.n.bookNext && `내일 예약 ${f.n.bookNext}건`, NATIONS.some(([k]) => read["f_" + k]) && `외국인 ${NATIONS.reduce((t, [k]) => t + Number(f.n["f_" + k] || 0), 0)}팀`].filter((x): x is string => !!x) : [];
  const more = f ? [CUTS.some((k) => f.n[k]) && "카드·현금·배달", TIMES.some(([k]) => f.n[k]) && "시간대", NATIONS.some(([k]) => f.n["f_" + k]) && "외국인", BOOKS.some((b) => f.n[b.sum]) && "예약"].filter(Boolean).join(", ") : "";
  return <Sheet label={`${PART[part]} 보고 쓰기`} onClose={onClose}><header className="head sm"><div><h1>{a.stores.find((s) => s.id === store)?.name} {PART[part]} 보고</h1><label className="daypick">{fmtDay(day)}<input type="date" aria-label="날짜" disabled={!f || !!id} max={today()} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></label></div><button onClick={onClose}>닫기</button></header>
    {bad ? <p className="empty">불러오지 못했어요. 창을 닫고 다시 열어주세요.</p> : !f ? <p className="empty">불러오는 중</p> : <form className="form easy" onSubmit={submit}>
      <label className="wide">오늘 어땠나요?<textarea rows={8} maxLength={12000} placeholder="쓰던 보고 글을 그대로 붙여넣어도 되고, 짧게 써도 돼요." value={f.text} onChange={(e) => write(e.target.value)} /></label>
      {!f.text.trim() && <button type="button" className="link wide left0" onClick={() => write(FRAME[part])}>양식 넣기</button>}
      {seen ? <div className="readout wide"><span>{told.map((x) => <em key={x} className="tag">{x}</em>)}</span><button type="button" className="link" onClick={() => setFix(true)}>고치기</button></div>
        : hall ? <>{N({ k: "sales", label: "총 매출(원)", req: true })}{N({ k: "teams", label: "팀 수(건)", req: true })}</> : N({ k: "purchase", label: "오늘 사입(원)" })}
      <Attach dir={`store/${store}`} uid={a.me.id} list={f.files} onChange={(files) => set({ ...f, files })} label="사진·파일 붙이기" />
      {(hall || (f.links?.length ?? 0) > 0) && <More title="더 적기" sum={more ? `${more} 있음` : "카드, 현금, 예약, 외국인, 링크 (안 적어도 돼요)"}>
        {hall && <><p className="hint wide">매출 나눠 적기</p>{N({ k: "card", label: "카드" })}{N({ k: "cash", label: "현금" })}{N({ k: "delivery", label: "배달" })}{TIMES.map(([k, n]) => N({ k, label: n }))}
          <p className="hint wide">예약</p>{BOOKS.map((b) => <Fragment key={b.sum}>{N({ k: b.sum, label: `${b.name}(건)` })}{N({ k: b.people, label: "인원(명)" })}</Fragment>)}
          <p className="hint wide">외국인 팀 수</p>{NATIONS.map(([k, n]) => N({ k: "f_" + k, label: n }))}</>}
        <AddLink list={f.links ?? []} onChange={(links) => set({ ...f, links })} /></More>}
      <button className="main wide" disabled={busy || (!hall && !f.text.trim() && !f.files.length && !f.n.purchase)}>{busy ? "올리는 중" : id ? "고친 내용 올리기" : "올리기"}</button></form>}</Sheet>;
}
function More({ title, sum, children }: { title: string; sum: string; children: React.ReactNode }) {
  const [open, set] = useState(false);
  return <section className={"fold wide" + (open ? " on" : "")}><button type="button" aria-expanded={open} onClick={() => set(!open)}><b>{title}</b><span>{sum}</span><i aria-hidden="true" /></button>{open && <div className="form foldin">{children}</div>}</section>;
}

/** 본사 보고: 아침에 할 일을 적고, 끝나면 체크하고 한 줄 남긴다. 플로우에 쓰던 출근·퇴근보고를 붙여넣어도 된다 */
function MyWork({ day }: { day: string }) {
  const a = useApp(), uid = a.me.id, now = day === today(), [r, setR] = useState<Report | null>(), [items, setItems] = useState<Item[]>([]), [note, setNote] = useState(""), [text, setText] = useState(""), [files, setFiles] = useState<Attached[]>([]), [links, setLinks] = useState<string[]>([]), [prev, setPrev] = useState<Item[]>([]), [busy, setBusy] = useState(false), [at, setAt] = useState<number | null>(null), [say, setSay] = useState(""), [link, setLink] = useState(false), rid = useRef<number | null>(null), line = useRef(Promise.resolve(true));
  useEffect(() => { let on = true; Promise.all([myWork(uid, day), now ? myWork(uid, day, true) : null]).then(([x, p]) => { if (!on) return; setR(x); rid.current = x?.id ?? null; setItems(x?.detail.items ?? []); setNote(String(x?.detail.note ?? "")); setFiles(x?.files ?? []); setLinks(x?.detail.links ?? []); setPrev((p?.detail.items ?? []).filter((i) => !i.done)); }, () => on && setR(null)); return () => { on = false; }; }, [uid, day, now]);
  /** 여러 번 누르거나 파일을 여럿 올려도 순서대로 저장한다 */
  const save = (l: Item[], fs = files, ls = links) => {
    const old = items; setBusy(true); setItems(l);
    const job = line.current.then(async () => {
      const done = await a.quick(async () => { rid.current = await saveReport(rid.current, { part: "work", day }, { detail: { items: l, ...(note.trim() && { note: note.trim() }), ...(ls.length && { links: ls }) }, files: fs }); });
      if (done) setR((x) => ({ ...(x ?? { part: "work", store_id: null, day, author: uid, sales: null, teams: null, foreign_teams: null, purchase: null, detail: {}, files: [], created_at: "", updated_at: "" }), id: rid.current! })); else setItems(old);
      setBusy(false); return done;
    });
    line.current = job; return job;
  };
  if (r === undefined) return <section className="panel"><p className="empty">불러오는 중</p></section>;
  const left = prev.filter((p) => !items.some((i) => i.t === p.t)), end = items.filter((i) => i.done).length;
  const keep = async (n: number) => { const t = say.trim(); if (await save(items.map((x, k) => (k === n ? { t: x.t, ...(x.done && { done: true }), ...(t && { n: t }) } : x)))) setAt(null); };
  return <section className="panel"><h2>내 보고 <small className="off">{fmtDay(day)}{items.length > 0 && ` · ${items.length}개 중 ${end}개 끝`}</small></h2>
    <div className="list">{items.map((i, n) => <div key={n} className="workitem"><div className="todoitem"><label className="ck"><input type="checkbox" disabled={busy} checked={!!i.done} onChange={(e) => void save(items.map((x, k) => (k === n ? { ...x, done: e.target.checked } : x)))} /><span className={i.done ? "done" : ""}>{i.t}</span></label><button className="link" aria-expanded={at === n} aria-label={`${i.t} 내용 적기`} onClick={() => { setAt(at === n ? null : n); setSay(i.n ?? ""); }}>{i.n ? "고치기" : "내용 적기"}</button></div>
      {at === n ? <form className="workn" onSubmit={(e) => { e.preventDefault(); void keep(n); }}><textarea autoFocus rows={3} maxLength={2000} aria-label="어떻게 됐나요" placeholder="어떻게 됐나요? 짧게 써도 돼요" value={say} onChange={(e) => setSay(e.target.value)} /><div className="btns"><button className="main" disabled={busy}>저장</button><button type="button" disabled={busy} onClick={() => { setAt(null); void save(items.filter((_, k) => k !== n)); }}>이 줄 빼기</button></div></form> : i.n && <div className="workn"><Long text={i.n} /></div>}</div>)}</div>
    {left.length > 0 && <button disabled={busy} onClick={() => void save([...items, ...left])}>지난번에 못 끝낸 {left.length}개 가져오기</button>}
    <form className={items.length ? "say gap" : "easy first"} onSubmit={async (e) => { e.preventDefault(); const l = readWork(text); if (l.length && await save(mergeWork(items, l))) { setText(""); setAt(null); } }}><textarea rows={items.length ? 2 : 6} aria-label="할 일" placeholder={items.length ? "더할 일이나 퇴근보고 글을 붙여넣어요" : "오늘 할 일을 한 줄에 하나씩 적어요.\n쓰던 출근보고, 퇴근보고를 그대로 붙여넣어도 돼요."} value={text} onChange={(e) => setText(e.target.value)} /><button className="main" disabled={busy || !text.trim()}>{items.length ? "더하기" : "올리기"}</button></form>
    <div className="gap"><Attach dir={`work/${uid}`} uid={uid} list={files} label="사진·파일 붙이기" onChange={setFiles} onDone={(l) => void save(items, l)} /></div>
    {links.length > 0 || link ? <div className="gap"><AddLink list={links} onChange={(l) => { setLinks(l); void save(items, files, l); }} /></div> : <button type="button" className="link" onClick={() => setLink(true)}>링크 붙이기</button>}
    {note && <Long text={note} />}
    {r && r.id > 0 && <button className="link" onClick={() => { location.hash = `#/reports/${r.id}`; }}>올라간 보고와 댓글 보기</button>}</section>;
}
