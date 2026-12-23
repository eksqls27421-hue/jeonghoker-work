import { useCallback, useEffect, useState } from "react";
import { decideLeave, dropLeave, LEAVE, loadLeaves, loadStaff, type Leave as L, type Staff } from "../apiStaff";
import { say } from "../api";
import { addDays, fmtTime, inCo, storeCo, today, useApp, whoIs, type App } from "../lib";
import { Fold, Page, Sheet } from "../ui";
import { ClockTab, PunchCard, punches } from "./Clock";
import { dayText, LeaveForm, LeaveRow, leaveSpan, restOf, since } from "./Staff";

const inHere = (a: App, m: string) => !a.co || m === a.me.id || a.memberCompanies.some((c) => c.member_id === m && c.company_id === a.co) || a.memberStores.some((s) => s.member_id === m && inCo(a, storeCo(a, s.store_id)));
/** 내 휴가와 신청, 답할 신청, 함께 일하는 사람의 쉬는 날과 근속. 두 번째 칸은 출퇴근 */
export function Leave({ arg }: { arg?: string }) {
  const a = useApp(), clock = arg === "clock", [n, bump] = useState(0);
  return <Page title="휴가·출퇴근">
    <div className="chips tight" role="group" aria-label="볼 내용"><button aria-pressed={!clock} onClick={() => { location.hash = "#/leave"; }}>휴가</button><button aria-pressed={clock} onClick={() => { location.hash = "#/leave/clock"; }}>출퇴근</button></div>
    {clock ? <>{punches(a) && <PunchCard onDone={() => bump(n + 1)} />}<ClockTab key={n} /></> : <Off />}</Page>;
}
function Off() {
  const a = useApp(), [staff, setStaff] = useState<Staff[]>(), [mine, setMine] = useState<L[]>([]), [near, setNear] = useState<L[]>([]), [err, setErr] = useState(""), [form, setForm] = useState(false), beat = a.tick.notes, me = a.me.id;
  const load = useCallback(() => Promise.all([loadStaff(), loadLeaves(addDays(today(), -365), addDays(today(), 400), me), loadLeaves(today(), addDays(today(), 60))]).then(([s, m, l]) => { setStaff(s); setMine(m); setNear(l); setErr(""); }, (e) => setErr(say(e))), [me]);
  useEffect(() => { void load(); }, [load, beat]);
  if (err) return <p className="alert" role="alert">{err} <button onClick={() => void load()}>다시 시도</button></p>; if (!staff) return <p className="empty">불러오는 중</p>;
  const my = staff.find((s) => s.member_id === me), rest = my && restOf(my), asks = near.filter((l) => l.may_decide && inHere(a, l.member_id)), coming = near.filter((l) => l.status === 1 && l.member_id !== me && inHere(a, l.member_id)).sort((x, y) => x.from_day.localeCompare(y.from_day)), mates = staff.filter((s) => s.member_id !== me && s.hired && (!s.left_on || s.left_on > today()) && inHere(a, s.member_id)).sort((x, y) => x.hired!.localeCompare(y.hired!));
  return <>
    {asks.length > 0 && <section className="panel"><h2>답할 휴가 신청 {asks.length}건</h2>{asks.map((l) => <Ask key={l.id} l={l} again={load} />)}</section>}
    {my && !a.role.can_approve && <><div className="tiles pairs"><div className="tile lilac"><span>일한 지</span><strong className="mid">{since(my.hired) || "-"}</strong><small>{my.hired ? `${my.hired} 입사` : a.role.side === "store" ? "점장이 입사일을 적으면 보여요" : "담당 경리가 입사일을 적으면 보여요"}</small></div>
      <div className="tile mint"><span>남은 휴가</span><strong className="mid">{my.mode === "none" || rest == null || (!my.hired && my.mode !== "fix") ? "-" : dayText(rest)}</strong><small>{my.mode === "none" ? "연차가 없는 근무예요" : rest == null || (!my.hired && my.mode !== "fix") ? "입사일이 있어야 계산돼요" : `전체 ${dayText(my.total!)} · 씀 ${dayText(my.used ?? 0)}${my.waiting ? ` · 신청 중 ${dayText(my.waiting)}` : ""}`}</small></div></div>
      <section className="panel"><div className="secthead"><h2>내 휴가</h2><button className="main" onClick={() => setForm(true)}>휴가 신청</button></div>{mine.length ? <div className="list">{mine.map((l) => <LeaveRow key={l.id} l={l} onDrop={async () => { if (await a.quick(() => dropLeave(l.id), "신청을 취소했어요.")) void load(); }} />)}</div> : <p className="empty">아직 쓴 휴가가 없어요.</p>}</section></>}
    <section className="panel"><h2>쉬는 사람 <small className="off">앞으로 60일</small></h2>{coming.length ? <div className="list">{coming.map((l) => <p key={l.id} className="row still"><span className="rowt"><b>{whoIs(a, l.member_id)}</b><small>{leaveSpan(l)}{l.kind !== "off" && ` · ${LEAVE[l.kind]}`}</small></span></p>)}</div> : <p className="empty">예정된 쉬는 날이 없어요.</p>}</section>
    {mates.length > 0 && <section className="panel slim"><Fold title="함께 일한 기간" sum={`${mates.length}명`}><div className="list">{mates.map((s) => <p key={s.member_id} className="row still"><span className="rowt"><b>{whoIs(a, s.member_id)}</b><small>{s.hired} 입사</small></span><span>{since(s.hired)}</span></p>)}</div></Fold></section>}
    {form && <Sheet label="휴가 신청" onClose={() => setForm(false)}><header className="head sm"><div><h1>휴가 신청</h1><p className="hint">{a.role.side === "store" && !a.role.can_staff ? "점장님께" : "대표님과 팀장님께"} 알림이 가요.</p></div><button onClick={() => setForm(false)}>닫기</button></header><LeaveForm member={me} self onDone={() => { setForm(false); void load(); }} /></Sheet>}</>;
}
function Ask({ l, again }: { l: L; again: () => Promise<void> }) {
  const a = useApp(), [no, setNo] = useState<string | null>(null), act = async (ok: boolean) => { if (await a.quick(() => decideLeave(l.id, ok, no?.trim()), ok ? "승인했어요. 달력에 들어갔어요." : "반려했어요.")) await again(); };
  return <div className="askbox"><b>{whoIs(a, l.member_id)} <small className="off">{LEAVE[l.kind]}</small></b><p>{leaveSpan(l)}</p><p className="hint">{l.reason || "사유 없음"}{l.created_at && ` · ${fmtTime(l.created_at)} 신청`}</p>
    {no === null ? <div className="btns"><button className="main" onClick={() => void act(true)}>승인</button><button onClick={() => setNo("")}>반려</button></div> : <form className="linkadd" onSubmit={(e) => { e.preventDefault(); void act(false); }}><input required aria-label="반려 이유" maxLength={500} placeholder="반려하는 이유" value={no} onChange={(e) => setNo(e.target.value)} /><button>반려하기</button></form>}</div>;
}
