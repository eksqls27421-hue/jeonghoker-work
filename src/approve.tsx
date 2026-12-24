import { useState } from "react";
import { askApproval, cancelApproval, decideApproval, server, type Approval, type Task } from "./api";
import { fmtTime, inCo, manages, nameOf, place, useApp, whoIs, won, type App } from "./lib";
import { Fold } from "./ui";

export const APPROVAL = ["승인 대기", "승인됨", "반려됨"];
export const approvalOf = (a: App, kind: Approval["kind"], ref: number) => a.approvals.find((x) => x.kind === kind && x.ref === ref);
const mineOn = (a: App, t: Task) => manages(a) || t.created_by === a.me.id || t.assignee === a.me.id;
/** 목록 한 줄에 붙는 승인 표시. 비용은 볼 수 있는 사람에게만 온다 */
export const ApprovalTag = ({ t }: { t: Task }) => { const a = useApp(), l = [approvalOf(a, "task", t.id), approvalOf(a, "cost", t.id)], hot = l.find((x) => x?.status === 2) ?? l.find((x) => x?.status === 0); return hot ? <em className={`tag ap${hot.status}`}>{hot.kind === "cost" ? "비용 " : ""}{APPROVAL[hot.status]}</em> : null; };

/** 승인 상태와 단추. 승인·반려는 대표만 누를 수 있고(서버도 막는다), 담당자는 요청만 한다 */
export function Approve({ kind, id, ask }: { kind: Approval["kind"]; id: number; /** 승인을 요청할 수 있는 사람인지 */ ask: boolean }) {
  const a = useApp(), x = approvalOf(a, kind, id), boss = a.role.can_approve, [why, setWhy] = useState<string | null>(null), [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  const act = async (f: () => Promise<unknown>, done: string) => { setBusy(true); if (await a.run(f, done)) setWhy(null); setBusy(false); };
  const wait = x ? x.status === 0 : kind === "cost";   // 비용은 적는 순간 승인 대기
  if (!x && !wait && !ask) return null;
  return <div className="approve">
    {(x || wait) && <p><em className={`tag ap${x?.status ?? 0}`}>{APPROVAL[x?.status ?? 0]}</em>{x && <small>{x.status === 0 ? `${nameOf(a, x.asked_by)} 요청 · ${fmtTime(x.asked_at)}` : fmtTime(x.decided_at!)}</small>}</p>}
    {x?.reason && <p className="why">{x.status === 2 ? "반려 이유: " : ""}{x.reason}</p>}
    {boss && wait && why === null && <div className="btns"><button className="main" disabled={busy} onClick={() => void act(() => decideApproval(kind, id, true), "승인했어요.")}>승인</button><button className="danger" disabled={busy} onClick={() => setWhy("")}>반려</button></div>}
    {boss && wait && why !== null && <form className="form" onSubmit={(e) => { e.preventDefault(); if (why.trim()) void act(() => decideApproval(kind, id, false, why.trim()), "반려했어요. 담당자에게 이유를 알렸어요."); }}><label className="wide">반려 이유<textarea required autoFocus rows={2} maxLength={1000} placeholder="무엇을 고치면 되는지 적어주세요" value={why} onChange={(e) => setWhy(e.target.value)} /></label><button className="danger" disabled={busy || !why.trim()}>반려하기</button><button type="button" onClick={() => setWhy(null)}>취소</button></form>}
    {server.cancel && x?.status === 0 && x.asked_by === a.me.id && (sure ? <div className="btns"><button className="danger" disabled={busy} onClick={() => void act(() => cancelApproval(kind, id), "승인 요청을 취소했어요.").then(() => setSure(false))}>{kind === "cost" ? "금액까지 빼고 취소하기" : "요청 취소하기"}</button><button onClick={() => setSure(false)}>그만두기</button></div> : <button disabled={busy} onClick={() => setSure(true)}>승인 요청 취소</button>)}
    {boss && x && x.status > 0 && <button className="link" disabled={busy} onClick={() => void act(() => decideApproval(kind, id, null), "다시 승인 대기로 돌렸어요.")}>{x.status === 1 ? "승인 취소" : "반려 취소"}</button>}
    {!boss && ask && !wait && x?.status !== 1 && <button disabled={busy} onClick={() => void act(() => askApproval(kind, id), "대표님께 승인을 요청했어요.")}>{x ? "고쳤어요, 다시 승인 요청" : "대표님 승인 요청"}</button>}
  </div>;
}
export const TaskApprove = ({ t }: { t: Task }) => { const a = useApp(); return <Approve kind="task" id={t.id} ask={t.status < 3 && !a.role.visits_only && mineOn(a, t)} />; };

type Row = { key: string; kind: Approval["kind"]; ref: number; title: string; sub: string };
/** 기다리는 승인. 비용은 승인 표가 없어도 상태가 0이면 기다리는 것이다 */
export function waitingApprovals(a: App): Row[] {
  const l = a.approvals.filter((x) => x.status === 0 && x.kind !== "cost" && inCo(a, x.company_id)).map((x): Row => { const t = x.kind === "task" ? a.tasks.find((y) => y.id === x.ref) : undefined; return { key: x.kind + x.ref, kind: x.kind, ref: x.ref, title: x.title, sub: `${x.kind === "report" ? "보고" : t?.kind === "design" ? "디자인" : "업무"} · ${x.store_id ? a.stores.find((s) => s.id === x.store_id)?.name ?? "" : t ? place(a, t) : ""} · ${whoIs(a, x.asked_by, x.store_id)} · ${fmtTime(x.asked_at)}` }; });
  const c = a.tasks.filter((t) => t.cost_status === 0 && approvalOf(a, "cost", t.id)?.status !== 2).map((t): Row => ({ key: "cost" + t.id, kind: "cost", ref: t.id, title: t.title, sub: `비용 ${won(t.amount!)} · ${place(a, t)} · ${whoIs(a, t.created_by, t.store_id)}` }));
  return [...l, ...c];
}
export function ApprovalPanel() {
  const a = useApp(), l = waitingApprovals(a);
  return <section className="panel approvals"><h2>승인 대기 {l.length}건</h2>{!a.role.can_approve && l.length > 0 && <p className="hint">승인과 반려는 대표님만 할 수 있어요.</p>}
    {l.map((x) => <Fold key={x.key} title={x.title} sum={x.sub}><Approve kind={x.kind} id={x.ref} ask={false} /><button onClick={() => { if (x.kind === "report") location.hash = `#/reports/${x.ref}`; else a.open(x.ref); }}>전체 내용 보기</button></Fold>)}
    {!l.length && <p className="empty">기다리는 승인이 없어요.</p>}</section>;
}
