import { useEffect, useState, type FormEvent } from "react";
import { cancelEvent, cancelTask, dropEvent, moveTask, restoreTask, server, taskDoers, type Doer, type PlanEvent, type Task } from "../api";
import { fromLocal, manages, mayDrop, nameOf, toLocal, useApp, whoIs } from "../lib";
import { Sheet } from "../ui";

/** 일정의 변경과 취소. 취소하면 지우지 않고 "취소됨"으로 남고 함께 보는 사람에게 알림이 간다 */
export function EventActs({ e, day, onEdit, onChanged }: { e: PlanEvent; day: string; onEdit: () => void; onChanged: () => void }) {
  const a = useApp(), [sure, setSure] = useState<"off" | "drop" | null>(null), skip = !!e.skips?.includes(day);
  if (e.created_by !== a.me.id && !a.role.see_all) return null;
  const act = async (f: () => Promise<unknown>, done: string) => { if (await a.quick(f, done)) { setSure(null); onChanged(); } }, off = (d: string | null, undo = false) => act(() => cancelEvent(e.id, d, undo), undo ? "일정을 되살렸어요. 함께 보는 사람에게 알렸어요." : "일정을 취소했어요. 함께 보는 사람에게 알렸어요.");
  if (sure === "drop") return <div className="btns acts"><button className="danger" onClick={() => void act(() => dropEvent(e.id), "일정을 지웠어요.")}>완전히 지우기</button><button onClick={() => setSure(null)}>그만두기</button></div>;
  if (sure) return <div className="btns acts">{e.repeat ? <><button className="danger" onClick={() => void off(day)}>이날만 취소</button><button className="danger" onClick={() => void off(null)}>반복 모두 취소</button></> : <button className="danger" onClick={() => void off(null)}>일정 취소하기</button>}<button onClick={() => setSure(null)}>그만두기</button></div>;
  if (e.cancelled_at || skip) return <div className="btns acts"><button onClick={() => void off(e.cancelled_at ? null : day, true)}>취소 되돌리기</button>{e.cancelled_at && <button onClick={() => setSure("drop")}>지우기</button>}</div>;
  return <div className="btns acts"><button onClick={onEdit}>변경</button>{server.cancel ? <button onClick={() => setSure("off")}>취소</button> : <button onClick={() => setSure("drop")}>지우기</button>}</div>;
}

/** 업무와 요청의 날짜 변경과 취소. shoot은 촬영 날짜를 맞추는 중이거나 정해진 요청 */
export function TaskActs({ t, shoot, short }: { t: Task; shoot?: boolean; /** 달력의 좁은 줄에서는 말을 줄인다 */ short?: boolean }) {
  const a = useApp(), [sure, setSure] = useState(false), [move, setMove] = useState(false), mine = !manages(a), may = mayDrop(a, t) || (!!shoot && t.status < 3 && t.created_by === a.me.id);
  if (t.cancelled) return <div className="btns acts"><button onClick={() => void a.run(() => restoreTask(t.id), "다시 진행해요. 담당자에게 알렸어요.")}>취소 되돌리기</button></div>;
  if (!may || !server.cancel) return null;
  if (sure) return <div className="btns acts"><button className="danger" onClick={() => void a.run(() => cancelTask(t.id), "취소했어요. 담당자와 매장에 알렸어요.").then(() => setSure(false))}>{mine ? "요청 취소하기" : "취소하기"}</button><button onClick={() => setSure(false)}>그만두기</button></div>;
  return <div className="btns acts">{mayDrop(a, t) && <button onClick={() => setMove(true)}>{short ? "변경" : mine ? "마감 변경" : "날짜·담당 변경"}</button>}<button onClick={() => setSure(true)}>{short ? "취소" : mine ? "요청 취소" : "이 일 취소"}</button>{move && <MoveTask t={t} shoot={shoot} onClose={() => setMove(false)} />}</div>;
}

/** 마감, 촬영·방문 시각, 담당만 바꾸는 작은 창 */
function MoveTask({ t, shoot, onClose }: { t: Task; shoot?: boolean; onClose: () => void }) {
  const a = useApp(), judge = manages(a), [f, setF] = useState({ due: t.due ?? "", visit: t.visit_at ? toLocal(t.visit_at) : "", who: t.assignee ?? "" }), [doers, setDoers] = useState<Doer[]>([]), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; if (judge) taskDoers().then((l) => on && setDoers(l), () => { /* 담당은 지금 사람만 보인다 */ }); return () => { on = false; }; }, [judge]);
  const people = doers.filter((d) => d.member_id !== t.assignee && d.companies.includes(t.company_id)), submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); if (await a.run(() => moveTask(t.id, f.due || null, f.visit === (t.visit_at ? toLocal(t.visit_at) : "") ? t.visit_at : f.visit ? fromLocal(f.visit) : null, f.who || null), "바꿨어요. 담당자와 매장에 알렸어요.")) onClose(); setBusy(false); };
  return <Sheet label="날짜 변경" onClose={onClose}><header className="head sm"><div><h1>{judge ? "날짜·담당 변경" : "마감 변경"}</h1><p className="hint">{t.title}</p></div><button onClick={onClose}>닫기</button></header>
    <form className="form" onSubmit={submit}><label>마감<input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></label>
      {judge && !shoot && <label>촬영·방문 시각<input type="datetime-local" value={f.visit} onChange={(e) => setF({ ...f, visit: e.target.value })} /></label>}
      {judge && <label>담당<select value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })}><option value="">담당 미정</option>{t.assignee && <option value={t.assignee}>{nameOf(a, t.assignee)}</option>}{people.map((d) => <option key={d.member_id} value={d.member_id}>{whoIs(a, d.member_id)}</option>)}</select></label>}
      {shoot && <p className="hint wide">촬영 날짜는 요청 안의 ‘날짜 바꾸기’로 서로 맞춰요.</p>}
      <button className="main wide" disabled={busy}>{busy ? "저장하는 중" : "저장"}</button></form></Sheet>;
}
