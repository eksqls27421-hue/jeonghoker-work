import { useEffect, useState } from "react";
import { ShootButton } from "./Shoot";
import { Trials, useVisits, VisitRows } from "./Trials";
import { loadMakes, setCost, type Task } from "../api";
import { MAKES, makesOf } from "../forms";
import { addDays, byDue, COST, dayKey, fmtDay, hm, place, STATUS, today, useApp, weekday, won, KIND } from "../lib";
import { Fold, Page, Picture, TaskRow } from "../ui";

export function Design() {
  const a = useApp(), l = a.tasks.filter((t) => t.kind === "design").sort((x, y) => Number(x.status === 3) - Number(y.status === 3) || byDue(x, y));
  const [makes, setMakes] = useState<Record<number, string>>({}), [pick, setPick] = useState("");
  useEffect(() => { let on = true; loadMakes().then((x) => on && setMakes(x), () => { /* 종류를 못 읽으면 전체만 보인다 */ }); return () => { on = false; }; }, [a.tick.tasks, a.tasks]);
  const has = (t: Task, k: string) => { const m = makesOf(makes[t.id]); return !k || (k === "미정" ? !m.length : k === "기타" ? m.some((x) => !MAKES.includes(x)) : m.includes(k)); };
  const kinds = [...MAKES, "기타", "미정"].map((k) => [k, l.filter((t) => has(t, k)).length] as const).filter(([, n]) => n), at = kinds.some(([k]) => k === pick) ? pick : "", show = l.filter((t) => has(t, at));
  return (
    <Page title="디자인" action={<div className="btns"><ShootButton />{a.role.can_create && <button className="main" onClick={() => a.create({ kind: "design" })}>디자인 요청</button>}</div>}>
      {kinds.some(([k]) => k !== "미정") && <div className="chips" role="group" aria-label="제작물 종류">{([["", l.length], ...kinds] as const).map(([k, n]) => <button key={k} aria-pressed={at === k} onClick={() => setPick(k)}>{k ? (k === "미정" ? "종류 미정" : k) : "전체"} {n}</button>)}</div>}
      {l.length ? <div className="gal">{show.map((t) => <button key={t.id} onClick={() => a.open(t.id)}><Picture path={t.last_path} alt={`${t.title} 최신 시안`} /><span className="galt"><em className={`tag t${t.status}`}>{STATUS[t.status]}{t.versions > 0 && ` · ${t.versions}차`}</em>{makesOf(makes[t.id]).map((x) => <em key={x} className="tag">{x}</em>)}<b>{t.title}</b><small>{place(a, t)} · {fmtDay(t.due)}</small></span></button>)}</div>
        : <p className="empty">아직 디자인 요청이 없어요.</p>}
    </Page>
  );
}

export function Calendar({ trials }: { trials: boolean }) {
  const a = useApp(), [w, setW] = useState(0), now = today(), mon = addDays(now, -((weekday(now) + 6) % 7) + w * 7), days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(mon, i));
  const [sel, setSel] = useState(now), cur = days.includes(sel) ? sel : days[0];
  const [only, setOnly] = useState(""), v = (d: string) => a.tasks.filter((t) => t.visit_at && (!only || t.kind === only) && dayKey(t.visit_at) === d).sort((x, y) => x.visit_at!.localeCompare(y.visit_at!)), seen = useVisits(mon, addDays(mon, 7)), sv = (d: string) => seen.filter((x) => dayKey(x.visit_at!) === d && (!only || (only === "influencer") === (x.list.kind === "mukstar"))), u = (d: string) => (only ? [] : a.tasks).filter((t) => t.due === d && t.status < 3 && !v(d).includes(t));
  return (
    <Page title="일정" action={trials ? undefined : <div className="btns"><button onClick={() => setW(w - 1)}>지난주</button><button onClick={() => { setW(0); setSel(now); }}>이번 주</button><button onClick={() => setW(w + 1)}>다음 주</button></div>}>
      <div className="chips" role="group" aria-label="보기"><button aria-pressed={!trials} onClick={() => { location.hash = "#/calendar"; }}>주간 일정</button><button aria-pressed={trials} onClick={() => { location.hash = "#/calendar/trials"; }}>먹스타·체험단 현황</button></div>
      {trials ? <Trials /> : <><div className="chips" role="group" aria-label="일정 종류">{[["", "모두"], ["influencer", "먹스타"], ["trial", "샤오홍슈·체험단"]].map(([k, n]) => <button key={k} aria-pressed={only === k} onClick={() => setOnly(k)}>{n}</button>)}</div>
      <div className="week">{days.map((d) => <button key={d} aria-pressed={d === cur} className={d === now ? "now" : ""} onClick={() => setSel(d)}><b>{fmtDay(d)}</b>{v(d).length + sv(d).length > 0 && <em className="tag sky">촬영·방문 {v(d).length + sv(d).length}</em>}{u(d).length > 0 && <em className="tag lemon">마감 {u(d).length}</em>}</button>)}</div>
      <section className="panel"><h2>{fmtDay(cur)}{cur === now && " 오늘"}</h2>{v(cur).length + u(cur).length + sv(cur).length ? <div className="list"><VisitRows l={sv(cur)} />{v(cur).map((t) => <TaskRow key={t.id} t={t} note={`${hm(t.visit_at!)} · ${KIND[t.kind]} · ${place(a, t)}`} />)}{u(cur).map((t) => <TaskRow key={t.id} t={t} />)}</div> : <p className="empty">일정이 없어요.</p>}</section></>}
    </Page>
  );
}

export function PayAction({ t }: { t: Task }) {
  const a = useApp();
  if (t.cost_status === 0 && a.role.see_all) return <button className="main" onClick={() => a.run(() => setCost(t.id, 1), "승인했어요.")}>승인</button>;
  if (t.cost_status === 1 && a.role.can_pay) return <button className="main" onClick={() => a.run(() => setCost(t.id, 2), "지급 완료로 표시했어요.")}>지급 완료로 표시</button>;
  if (t.cost_status === 1 && a.role.see_all) return <button onClick={() => a.run(() => setCost(t.id, 0), "승인을 취소했어요.")}>승인 취소</button>;
  return null;
}
/** 업무에 붙은 비용의 승인과 지급 */
export function TaskCosts() {
  const a = useApp(), all = a.tasks.filter((t) => t.cost_status !== null);
  return <>{COST.map((name, i) => {
    const l = all.filter((t) => t.cost_status === i).sort(byDue);
    return <Fold key={name} title={name} sum={`${l.length}건 · ${won(l.reduce((s, t) => s + t.amount!, 0))}`} open={a.role.see_paid ? i === 1 : i === 0}>
      {l.length ? l.map((t) => <div key={t.id} className="payrow"><TaskRow t={t} note={`${place(a, t)} · ${t.payee || "받는 곳 미정"}`} /><strong>{won(t.amount!)}</strong><PayAction t={t} /></div>) : <p className="empty">해당하는 건이 없어요.</p>}
      {i === 2 && l.length > 0 && <p className="hint">완료한 지 14일이 안 된 업무만 보여요.</p>}</Fold>;
  })}</>;
}
