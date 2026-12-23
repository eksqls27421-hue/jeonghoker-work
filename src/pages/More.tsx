import { useEffect, useState, type ReactNode } from "react";
import { ShootButton } from "./Shoot";
import { Finals, ShareFinal } from "./Finals";
import { ShootAsk } from "./ShootPlan";
import { loadMakes, setCost, type Task } from "../api";
import { Approve } from "../approve";
import { MAKES, makesOf } from "../forms";
import { atSpot, byDue, COST, fmtDay, fmtTime, manages, place, spotOf, stampOf, STATUS, useApp, won } from "../lib";
import { byFirst, TaskTags } from "../marks";
import { Fold, Page, Picture, StorePick, TaskRow } from "../ui";

/** 디자인 요청과 완성 이미지. 알림에서 오면 f번호로 바로 연다 */
export function Design({ arg }: { arg?: string }) {
  const a = useApp(), done = arg === "done" || /^f\d+$/.test(arg ?? ""), [share, setShare] = useState(false);
  const tabs = <div className="chips tight" role="group" aria-label="볼 내용"><button aria-pressed={!done} onClick={() => { location.hash = "#/design"; }}>디자인 요청</button><button aria-pressed={done} onClick={() => { location.hash = "#/design/done"; }}>완성 이미지</button></div>;
  if (!done) return <Asks tabs={tabs} />;
  return <Page title="디자인" action={a.role.can_draw && <button className="main" onClick={() => setShare(true)}>완성 이미지 공유</button>}>{tabs}<Finals key={a.co} openId={arg === "done" ? undefined : +arg!.slice(1)} />{share && <ShareFinal onClose={() => setShare(false)} onDone={(id) => { location.hash = `#/design/f${id}`; }} />}</Page>;
}
function Asks({ tabs }: { tabs: ReactNode }) {
  const a = useApp(), [spot, setSpot] = useState(""), every = a.tasks.filter((t) => t.kind === "design"), l = every.filter((t) => atSpot(t, spot)).sort((x, y) => Number(x.status === 3) - Number(y.status === 3) || byFirst(a)(x, y));
  const [makes, setMakes] = useState<Record<number, string>>({}), [pick, setPick] = useState("");
  useEffect(() => { let on = true; loadMakes().then((x) => on && setMakes(x), () => { /* 종류를 못 읽으면 전체만 보인다 */ }); return () => { on = false; }; }, [a.tick.tasks, a.tasks]);
  const has = (t: Task, k: string) => { const m = makesOf(makes[t.id]); return !k || (k === "미정" ? !m.length : k === "기타" ? m.some((x) => !MAKES.includes(x)) : m.includes(k)); };
  const kinds = [...MAKES, "기타", "미정"].map((k) => [k, l.filter((t) => has(t, k)).length] as const).filter(([, n]) => n), at = kinds.some(([k]) => k === pick) ? pick : "", show = l.filter((t) => has(t, at));
  return (
    <Page title="디자인" action={<div className="btns"><ShootButton spot={spotOf(spot)} /><ShootAsk spot={spotOf(spot)} />{a.role.can_create && <button className="main" onClick={() => a.create({ kind: "design", ...spotOf(spot) })}>디자인 요청</button>}</div>}>{tabs}
      <StorePick value={spot} onChange={setSpot} count={(v) => every.filter((t) => atSpot(t, v)).length} />
      {kinds.some(([k]) => k !== "미정") && <div className="chips" role="group" aria-label="제작물 종류">{([["", l.length], ...kinds] as const).map(([k, n]) => <button key={k} aria-pressed={at === k} onClick={() => setPick(k)}>{k ? (k === "미정" ? "종류 미정" : k) : "전체"} {n}</button>)}</div>}
      {l.length ? <div className="gal">{show.map((t) => <button key={t.id} onClick={() => a.open(t.id)}><Picture path={t.last_path} alt={`${t.title} 최신 시안`} /><span className="galt"><em className={`tag t${t.status}`}>{STATUS[t.status]}{t.versions > 0 && ` · ${t.versions}차`}</em>{makesOf(makes[t.id]).map((x) => <em key={x} className="tag">{x}</em>)}<TaskTags t={t} /><b>{t.title}</b><small>{place(a, t)} · 마감 {fmtDay(t.due)}</small><small className="when">{t.version_at ? `시안 올림 ${fmtTime(t.version_at)}` : stampOf(t.created_at, t.edited_at)}</small></span></button>)}</div>
        : <p className="empty">{spot ? "이 매장에는 디자인 요청이 없어요." : "아직 디자인 요청이 없어요."}</p>}
    </Page>
  );
}

export function PayAction({ t }: { t: Task }) {
  const a = useApp();
  if (t.cost_status === 2) return null;
  return <><Approve kind="cost" id={t.id} ask={manages(a) && t.cost_status === 0} />{t.cost_status === 1 && a.role.can_pay && <button className="main" onClick={() => a.run(() => setCost(t.id, 2), "지급 완료로 표시했어요.")}>지급 완료로 표시</button>}</>;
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
