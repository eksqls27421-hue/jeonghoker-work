import { useEffect, useState } from "react";
import { ShootButton } from "./Shoot";
import { loadMakes, setCost, type Task } from "../api";
import { MAKES, makesOf } from "../forms";
import { byDue, COST, fmtDay, place, STATUS, useApp, won } from "../lib";
import { byFirst, TaskTags } from "../marks";
import { Fold, Page, Picture, TaskRow } from "../ui";

export function Design() {
  const a = useApp(), l = a.tasks.filter((t) => t.kind === "design").sort((x, y) => Number(x.status === 3) - Number(y.status === 3) || byFirst(a)(x, y));
  const [makes, setMakes] = useState<Record<number, string>>({}), [pick, setPick] = useState("");
  useEffect(() => { let on = true; loadMakes().then((x) => on && setMakes(x), () => { /* 종류를 못 읽으면 전체만 보인다 */ }); return () => { on = false; }; }, [a.tick.tasks, a.tasks]);
  const has = (t: Task, k: string) => { const m = makesOf(makes[t.id]); return !k || (k === "미정" ? !m.length : k === "기타" ? m.some((x) => !MAKES.includes(x)) : m.includes(k)); };
  const kinds = [...MAKES, "기타", "미정"].map((k) => [k, l.filter((t) => has(t, k)).length] as const).filter(([, n]) => n), at = kinds.some(([k]) => k === pick) ? pick : "", show = l.filter((t) => has(t, at));
  return (
    <Page title="디자인" action={<div className="btns"><ShootButton />{a.role.can_create && <button className="main" onClick={() => a.create({ kind: "design" })}>디자인 요청</button>}</div>}>
      {kinds.some(([k]) => k !== "미정") && <div className="chips" role="group" aria-label="제작물 종류">{([["", l.length], ...kinds] as const).map(([k, n]) => <button key={k} aria-pressed={at === k} onClick={() => setPick(k)}>{k ? (k === "미정" ? "종류 미정" : k) : "전체"} {n}</button>)}</div>}
      {l.length ? <div className="gal">{show.map((t) => <button key={t.id} onClick={() => a.open(t.id)}><Picture path={t.last_path} alt={`${t.title} 최신 시안`} /><span className="galt"><em className={`tag t${t.status}`}>{STATUS[t.status]}{t.versions > 0 && ` · ${t.versions}차`}</em>{makesOf(makes[t.id]).map((x) => <em key={x} className="tag">{x}</em>)}<TaskTags t={t} /><b>{t.title}</b><small>{place(a, t)} · {fmtDay(t.due)}</small></span></button>)}</div>
        : <p className="empty">아직 디자인 요청이 없어요.</p>}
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
