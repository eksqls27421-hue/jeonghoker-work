import { useState, type FormEvent } from "react";
import { dropEvent, saveEvent, type PlanEvent } from "../api";
import { addDays, fmtDay, inCo, myCompanies, nameOf, today, useApp, weekday } from "../lib";
import { EVENT, PLAN, usePlan, type Item } from "../plan";
import { Fold, Page, Sheet, StorePick } from "../ui";
import { Trials } from "./Trials";

const VIEW = "work-app-calendar", savedView = () => { try { return localStorage.getItem(VIEW) === "week" ? "week" : "month"; } catch { return "month"; } };

export function PlanRow({ x, onEvent, withDay }: { x: Item; onEvent?: (e: PlanEvent) => void; withDay?: boolean }) {
  const a = useApp(), go = x.task ? () => a.open(x.task!.id) : x.event ? () => (onEvent ? onEvent(x.event!) : (location.hash = `#/calendar/${x.day}`)) : x.go && (x.type === "mine" || !a.role.see_design) ? () => { location.hash = `#/${x.go}`; } : undefined;
  const body = <><span className={`dot p-${x.type}`} aria-hidden="true" /><span className="rowt"><b>{x.title}</b><small>{[withDay && fmtDay(x.day), x.at, x.sub].filter(Boolean).join(" · ")}</small></span><em className={`tag ${PLAN[x.type][1]}`}>{x.done ? "끝남" : x.type === "event" ? EVENT[x.event!.kind] : PLAN[x.type][0]}</em></>;
  return go ? <button className="row" onClick={go}>{body}</button> : <p className="row still">{body}</p>;
}

export function Calendar({ arg }: { arg?: string }) {
  const a = useApp(), now = today(), trials = arg === "trials", linked = arg?.match(/^\d{4}-\d\d-\d\d$/)?.[0], [view, setView] = useState<"month" | "week">(savedView), [sel, setSel] = useState(linked ?? now), [type, setType] = useState<Item["type"] | "">(""), [form, setForm] = useState<Partial<PlanEvent> | null>(null), [show, setShow] = useState<PlanEvent | null>(null);
  const [seen, setSeen] = useState(linked); if (linked !== seen) { setSeen(linked); if (linked) setSel(linked); }
  const monday = (d: string) => addDays(d, -((weekday(d) + 6) % 7)), sunday = (d: string) => addDays(d, -weekday(d)), first = sel.slice(0, 8) + "01", month = view === "month", from = month ? sunday(first) : monday(sel), n = month ? 42 : 7;
  const { items, bad, reload } = usePlan(from, n), [spot, setSpot] = useState(""), near = items.filter((x) => x.at_store?.includes(spot) || !spot), list = near.filter((x) => !type || x.type === type), on = (d: string) => list.filter((x) => x.day === d), days = Array.from({ length: n }, (_, i) => addDays(from, i)).filter((d, i, l) => !month || i < 35 || l[35].slice(0, 7) === sel.slice(0, 7));
  const step = (k: number) => { if (!month) return setSel(addDays(sel, k * 7)); const d = new Date(first + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + k); const to = d.toISOString().slice(0, 10); setSel(to.slice(0, 7) === now.slice(0, 7) ? now : to); }, pick = (v: "month" | "week") => { setView(v); try { localStorage.setItem(VIEW, v); } catch { /* 저장이 막혀도 이번에는 바뀐다 */ } if (trials) location.hash = "#/calendar"; };
  const kinds = (Object.keys(PLAN) as Item["type"][]).filter((k) => k !== "menu" || a.role.can_art);
  return <Page title="일정" action={trials ? undefined : <button className="main" onClick={() => setForm({ day: sel, ...(spot && !spot.startsWith("co:") && { stores: [spot] }) })}>일정 추가</button>}>
    <div className="chips" role="group" aria-label="보기"><button aria-pressed={!trials && month} onClick={() => pick("month")}>달력</button><button aria-pressed={!trials && !month} onClick={() => pick("week")}>주간 일정</button>{!a.role.see_paid && !a.role.see_design && <button aria-pressed={trials} onClick={() => { location.hash = "#/calendar/trials"; }}>먹스타·체험단 현황</button>}</div>
    {trials ? <Trials /> : <>
      <div className="calhead"><button aria-label={month ? "지난달" : "지난주"} onClick={() => step(-1)}>이전</button><h2>{month ? `${sel.slice(0, 4)}년 ${+sel.slice(5, 7)}월` : `${fmtDay(days[0])} ~ ${fmtDay(days[6])}`}</h2><button aria-label={month ? "다음 달" : "다음 주"} onClick={() => step(1)}>다음</button><button onClick={() => setSel(now)}>오늘</button></div>
      <StorePick value={spot} onChange={setSpot} count={(v) => items.filter((x) => !v || x.at_store?.includes(v)).length} />
      <div className="chips" role="group" aria-label="일정 종류"><button aria-pressed={!type} onClick={() => setType("")}>모두</button>{kinds.map((k) => <button key={k} aria-pressed={type === k} onClick={() => setType(k)}><i className={`dot p-${k}`} aria-hidden="true" /> {PLAN[k][0]}</button>)}</div>
      {bad && <p className="alert" role="alert">일정 일부를 불러오지 못했어요. <button onClick={() => void reload()}>다시 시도</button></p>}
      {month ? <div className="month">{["일", "월", "화", "수", "목", "금", "토"].map((d) => <span key={d} className="wd" aria-hidden="true">{d}</span>)}
        {days.map((d) => { const l = on(d); return <button key={d} aria-pressed={d === sel} aria-label={`${fmtDay(d)} 일정 ${l.length}개`} className={`${d === now ? "now" : ""}${d.slice(0, 7) !== sel.slice(0, 7) ? " far" : ""}`} onClick={() => setSel(d)}><b>{+d.slice(8)}</b>{l.slice(0, 3).map((x) => <em key={x.key} className={`${PLAN[x.type][1]}${x.done ? " fin" : ""}`}>{x.at && <small>{x.at}</small>} {x.title}</em>)}{l.length > 3 && <small className="more">외 {l.length - 3}개</small>}<span className="dots" aria-hidden="true">{[...new Set(l.map((x) => x.type))].map((t) => <i key={t} className={`dot p-${t}`} />)}</span></button>; })}</div>
        : <div className="week">{days.map((d) => { const l = on(d); return <button key={d} aria-pressed={d === sel} className={d === now ? "now" : ""} onClick={() => setSel(d)}><b>{fmtDay(d)}</b>{kinds.map((k) => { const c = l.filter((x) => x.type === k).length; return c > 0 && <em key={k} className={`tag ${PLAN[k][1]}`}>{PLAN[k][0]} {c}</em>; })}</button>; })}</div>}
      <section className="panel"><h2>{fmtDay(sel)}{sel === now && " 오늘"}</h2>{on(sel).length ? <div className="list">{on(sel).map((x) => <PlanRow key={x.key} x={x} onEvent={setShow} />)}</div> : <p className="empty">일정이 없어요.</p>}</section></>}
    {show && <EventSheet e={show} day={sel} onClose={() => setShow(null)} onEdit={() => { setForm(show); setShow(null); }} onChanged={() => { setShow(null); void reload(); }} />}
    {form && <EventForm e={form} onClose={() => setForm(null)} onSaved={(d) => { setForm(null); setSel(d); void reload(); }} />}
  </Page>;
}

const REPEAT = { "": "한 번", week: "매주", month: "매달" };
function EventSheet({ e, day, onClose, onEdit, onChanged }: { e: PlanEvent; day: string; onClose: () => void; onEdit: () => void; onChanged: () => void }) {
  const a = useApp(), may = e.created_by === a.me.id || a.role.see_all, [sure, setSure] = useState(false);
  const who = [e.everyone && "전 직원", ...e.companies.map((c) => `${a.companies.find((x) => x.id === c)?.name} 본사`), ...e.stores.map((s) => a.stores.find((x) => x.id === s)?.name), ...e.people.map((p) => nameOf(a, p))].filter(Boolean).join(", ");
  return <Sheet label={e.title} onClose={onClose}><header className="head sm"><div><em className="tag lilac">{EVENT[e.kind]}</em><h1>{e.title}</h1></div><button onClick={onClose}>닫기</button></header>
    <dl><dt>날짜</dt><dd>{fmtDay(day)}{e.at && ` ${e.at.slice(0, 5)}`}</dd><dt>반복</dt><dd>{REPEAT[e.repeat]}{e.repeat && (e.until ? ` · ${fmtDay(e.until)}까지` : " · 계속")}</dd><dt>함께 보는 사람</dt><dd>{who || "만든 사람만"}</dd><dt>만든 사람</dt><dd>{nameOf(a, e.created_by)}</dd>{e.memo && <><dt>메모</dt><dd className="pre">{e.memo}</dd></>}</dl>
    <p className="hint">전날 저녁 6시와 당일 아침 8시에 함께 보는 사람에게 알림이 가요.</p>
    {may && <div className="btns"><button onClick={onEdit}>고치기</button>{sure ? <button className="danger" onClick={async () => { if (await a.quick(() => dropEvent(e.id), "일정을 지웠어요.")) onChanged(); }}>{e.repeat ? "반복까지 모두 지우기" : "정말 지우기"}</button> : <button onClick={() => setSure(true)}>지우기</button>}</div>}</Sheet>;
}

function EventForm({ e, onClose, onSaved }: { e: Partial<PlanEvent>; onClose: () => void; onSaved: (day: string) => void }) {
  const a = useApp(), r = a.role, hq = r.side === "hq", [f, setF] = useState({ kind: e.kind ?? "meeting", title: e.title ?? "", day: e.day ?? today(), at: e.at?.slice(0, 5) ?? "", repeat: e.repeat ?? "", until: e.until ?? "", memo: e.memo ?? "", everyone: e.everyone ?? false, people: e.people ?? [], stores: e.stores ?? [], companies: e.companies ?? [] }), [busy, setBusy] = useState(false);
  const cos = hq ? myCompanies(a) : [], stores = hq ? a.stores.filter((s) => s.active && inCo(a, s.company_id) && cos.some((c) => c.id === s.company_id)) : r.can_report ? a.stores.filter((s) => a.memberStores.some((m) => m.member_id === a.me.id && m.store_id === s.id)) : [];
  const people = hq || r.can_report ? a.members.filter((m) => m.active && m.id !== a.me.id && (hq || a.memberStores.some((x) => x.member_id === m.id && stores.some((s) => s.id === x.store_id)))) : [], flip = (l: string[], x: string) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
  const set = (k: "title" | "day" | "at" | "until" | "memo") => (x: { target: { value: string } }) => setF({ ...f, [k]: x.target.value }), total = f.companies.length + f.stores.length + f.people.length;
  const submit = async (x: FormEvent) => { x.preventDefault(); setBusy(true); if (await a.quick(() => saveEvent({ ...f, ...(e.id && { id: e.id }), title: f.title.trim() || EVENT[f.kind], at: f.at || null, until: f.repeat && f.until ? f.until : null, memo: f.memo.trim(), ...(f.everyone && { people: [], stores: [], companies: [] }) }), "일정을 저장했어요.")) onSaved(f.day); setBusy(false); };
  return <Sheet label="일정" onClose={onClose}><header className="head sm"><h1>{e.id ? "일정 고치기" : "일정 추가"}</h1><button onClick={onClose}>닫기</button></header>
    <form className="form" onSubmit={submit}>
      <div className="chips wide" role="group" aria-label="일정 종류">{(Object.keys(EVENT) as PlanEvent["kind"][]).map((k) => <button type="button" key={k} aria-pressed={f.kind === k} onClick={() => setF({ ...f, kind: k })}>{EVENT[k]}</button>)}</div>
      <label className="wide">제목<input maxLength={80} placeholder={`비워두면 ‘${EVENT[f.kind]}’으로 저장돼요`} value={f.title} onChange={set("title")} /></label>
      <label>날짜<input type="date" required value={f.day} onChange={set("day")} /></label><label>시간 (선택)<input type="time" value={f.at} onChange={set("at")} /></label>
      <label>반복<select value={f.repeat} onChange={(x) => setF({ ...f, repeat: x.target.value as PlanEvent["repeat"] })}>{Object.entries(REPEAT).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      {f.repeat && <label>언제까지 (선택)<input type="date" min={f.day} value={f.until} onChange={set("until")} /></label>}
      {(hq || r.can_report) && <div className="wide"><p className="flabel">함께 볼 사람 <small className="off">{f.everyone ? "전 직원" : total ? `${total}곳·명 고름` : "고르지 않으면 나만 봐요"}</small></p>
        {(r.see_all || (hq && a.me.is_admin)) && <label className="ck"><input type="checkbox" checked={f.everyone} onChange={(x) => setF({ ...f, everyone: x.target.checked })} />전 직원</label>}
        {!f.everyone && <>{cos.length > 0 && <Fold title="회사" sum={f.companies.map((c) => cos.find((x) => x.id === c)?.name).join(", ") || "담당자와 대표·팀장"}><div className="chips">{cos.map((c) => <button type="button" key={c.id} aria-pressed={f.companies.includes(c.id)} onClick={() => setF({ ...f, companies: flip(f.companies, c.id) })}>{c.name} 본사</button>)}</div></Fold>}
          <Fold title="매장" sum={f.stores.map((s) => stores.find((x) => x.id === s)?.name).filter(Boolean).join(", ") || "그 매장 사람 모두"}><div className="chips">{stores.map((s) => <button type="button" key={s.id} aria-pressed={f.stores.includes(s.id)} onClick={() => setF({ ...f, stores: flip(f.stores, s.id) })}>{s.name}</button>)}</div></Fold>
          <Fold title="사람" sum={f.people.map((p) => nameOf(a, p)).join(", ") || "한 명씩 고르기"}><div className="chips">{people.map((m) => <button type="button" key={m.id} aria-pressed={f.people.includes(m.id)} onClick={() => setF({ ...f, people: flip(f.people, m.id) })}>{m.name}</button>)}</div></Fold></>}</div>}
      <label className="wide">메모 (선택)<textarea rows={3} maxLength={2000} placeholder="장소, 준비할 것" value={f.memo} onChange={set("memo")} /></label>
      <p className="hint wide">전날 저녁 6시와 당일 아침 8시에 알림이 가요.</p>
      <button className="main wide" disabled={busy}>{busy ? "저장하는 중" : "저장"}</button></form></Sheet>;
}
