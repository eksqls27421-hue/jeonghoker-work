import { useState } from "react";
import { setCost, type Task } from "../api";
import { addDays, byDue, CHANNEL, COST, dayKey, fmtDay, fmtTime, hm, nameOf, place, STATUS, today, useApp, weekday, won } from "../lib";
import { Fold, Page, Picture, TaskRow } from "../ui";

export function Design() {
  const a = useApp(), l = a.tasks.filter((t) => t.kind === "design").sort((x, y) => Number(x.status === 3) - Number(y.status === 3) || byDue(x, y));
  return (
    <Page title="디자인" action={a.role.can_create && <button className="main" onClick={() => a.create({ kind: "design" })}>디자인 요청</button>}>
      {l.length ? <div className="gal">{l.map((t) => <button key={t.id} onClick={() => a.open(t.id)}><Picture path={t.last_path} alt={`${t.title} 최신 시안`} /><span className="galt"><em className={`tag t${t.status}`}>{STATUS[t.status]}{t.versions > 0 && ` · ${t.versions}차`}</em><b>{t.title}</b><small>{place(a, t)} · {fmtDay(t.due)}</small></span></button>)}</div>
        : <p className="empty">아직 디자인 요청이 없어요.</p>}
    </Page>
  );
}

export function Calendar() {
  const a = useApp(), [w, setW] = useState(0), now = today(), mon = addDays(now, -((weekday(now) + 6) % 7) + w * 7), days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(mon, i));
  const [sel, setSel] = useState(now), cur = days.includes(sel) ? sel : days[0];
  const v = (d: string) => a.tasks.filter((t) => t.visit_at && dayKey(t.visit_at) === d).sort((x, y) => x.visit_at!.localeCompare(y.visit_at!)), u = (d: string) => a.tasks.filter((t) => t.due === d && t.status < 3 && !v(d).includes(t));
  return (
    <Page title="일정" action={<div className="btns"><button onClick={() => setW(w - 1)}>지난주</button><button onClick={() => { setW(0); setSel(now); }}>이번 주</button><button onClick={() => setW(w + 1)}>다음 주</button></div>}>
      <div className="week">{days.map((d) => <button key={d} aria-pressed={d === cur} className={d === now ? "now" : ""} onClick={() => setSel(d)}><b>{fmtDay(d)}</b>{v(d).length > 0 && <em className="tag sky">방문 {v(d).length}</em>}{u(d).length > 0 && <em className="tag lemon">마감 {u(d).length}</em>}</button>)}</div>
      <section className="panel"><h2>{fmtDay(cur)}{cur === now && " 오늘"}</h2>{v(cur).length + u(cur).length ? <div className="list">{v(cur).map((t) => <TaskRow key={t.id} t={t} note={`${hm(t.visit_at!)} 방문 · ${place(a, t)}`} />)}{u(cur).map((t) => <TaskRow key={t.id} t={t} />)}</div> : <p className="empty">일정이 없어요.</p>}</section>
    </Page>
  );
}

export function Chat() {
  const a = useApp(), l = a.tasks.filter((t) => t.last_at).sort((x, y) => y.last_at!.localeCompare(x.last_at!));
  return <Page title="대화">{l.length ? <section className="panel"><div className="list">{l.map((t) => <TaskRow key={t.id} t={t} note={<><span className="ink">{nameOf(a, t.last_author)}: {t.last_body}</span><br />{place(a, t)} · {CHANNEL[t.last_channel!].name} · {fmtTime(t.last_at!)}</>} />)}</div></section> : <p className="empty">아직 대화가 없어요. 업무를 열면 바로 말을 걸 수 있어요.</p>}</Page>;
}

export function PayAction({ t }: { t: Task }) {
  const a = useApp();
  if (t.cost_status === 0 && a.role.see_all) return <button className="main" onClick={() => a.run(() => setCost(t.id, 1), "승인했어요.")}>승인</button>;
  if (t.cost_status === 1 && a.role.can_pay) return <button className="main" onClick={() => a.run(() => setCost(t.id, 2), "지급 완료로 표시했어요.")}>지급 완료로 표시</button>;
  if (t.cost_status === 1 && a.role.see_all) return <button onClick={() => a.run(() => setCost(t.id, 0), "승인을 취소했어요.")}>승인 취소</button>;
  return null;
}
export function Pay() {
  const a = useApp(), all = a.tasks.filter((t) => t.cost_status !== null);
  return <Page title="정산">{COST.map((name, i) => {
    const l = all.filter((t) => t.cost_status === i).sort(byDue);
    return <Fold key={name} title={name} sum={`${l.length}건 · ${won(l.reduce((s, t) => s + t.amount!, 0))}`} open={a.role.see_paid ? i === 1 : i === 0}>
      {l.length ? l.map((t) => <div key={t.id} className="payrow"><TaskRow t={t} note={`${place(a, t)} · ${t.payee || "받는 곳 미정"}`} /><strong>{won(t.amount!)}</strong><PayAction t={t} /></div>) : <p className="empty">해당하는 건이 없어요.</p>}
      {i === 2 && l.length > 0 && <p className="hint">완료한 지 14일이 안 된 업무만 보여요.</p>}</Fold>;
  })}</Page>;
}
