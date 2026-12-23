import { useCallback, useEffect, useState, type FormEvent } from "react";
import { addDoc, addStaffNote, DOC, dropDoc, dropLeave, dropStaffNote, LEAVE, loadDocs, loadHrLog, loadLeaves, loadPrivate, loadStaffNotes, openDoc, saveHired, saveLeave, savePrivate, saveRule, setLeft, type Doc, type DocKind, type HrLog, type Leave, type LeaveKind, type Private, type Staff, type StaffNote } from "../apiStaff";
import { say, type Member } from "../api";
import { addDays, fmtDay, fmtTime, nameOf, today, useApp } from "../lib";
import { Fold } from "../ui";

/** 입사하고 얼마나 됐는지: 2년 3개월, 25일 */
export function since(hired: string | null, end = today()) {
  if (!hired) return ""; if (hired > end) return `${fmtDay(hired)} 입사 예정`;
  let m = (+end.slice(0, 4) - +hired.slice(0, 4)) * 12 + +end.slice(5, 7) - +hired.slice(5, 7); if (+end.slice(8) < +hired.slice(8)) m--;
  return m < 1 ? `${Math.round((+new Date(end) - +new Date(hired)) / 864e5) + 1}일째` : [m >= 12 && `${Math.floor(m / 12)}년`, m % 12 > 0 && `${m % 12}개월`].filter(Boolean).join(" ");
}
export const dayText = (n: number) => `${+n.toFixed(1)}일`;
export const restOf = (s: Staff) => (s.total === null ? null : s.total - (s.used ?? 0));
export const leaveSpan = (l: Pick<Leave, "from_day" | "to_day" | "days">) => `${fmtDay(l.from_day)}${l.to_day > l.from_day ? ` ~ ${fmtDay(l.to_day)}` : ""} · ${l.days === 0.5 ? "반차" : dayText(l.days)}`;
export const LSTATE = ["승인 대기", "승인", "반려"];

/** 휴가 적기. 본인은 신청, 점장·경리는 바로 기록 */
export function LeaveForm({ member, self, onDone }: { member: string; self?: boolean; onDone: () => void }) {
  const a = useApp(), [f, setF] = useState({ kind: "annual" as LeaveKind, from: today(), to: today(), half: false, days: "", reason: "" }), [busy, setBusy] = useState(false), span = Math.round((+new Date(f.to) - +new Date(f.from)) / 864e5) + 1, days = f.half && span === 1 ? 0.5 : Number(f.days) || span;
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); if (await a.quick(() => saveLeave({ p_member: member, p_kind: f.kind, p_from: f.from, p_to: f.to, p_days: days, p_reason: f.reason.trim() }), self ? "휴가를 신청했어요. 답이 오면 알려드려요." : "휴가를 적었어요.")) onDone(); setBusy(false); };
  return <form className="form gap" onSubmit={submit}>
    <div className="chips wide" role="group" aria-label="휴가 종류">{(Object.keys(LEAVE) as (LeaveKind | "off")[]).filter((k): k is LeaveKind => k !== "off" && !(self && k === "absent")).map((k) => <button type="button" key={k} aria-pressed={f.kind === k} onClick={() => setF({ ...f, kind: k })}>{LEAVE[k]}</button>)}</div>
    <label>첫날<input type="date" required value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: e.target.value > f.to ? e.target.value : f.to, days: "" })} /></label><label>마지막 날<input type="date" required min={f.from} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value, days: "" })} /></label>
    {span === 1 ? <label className="ck"><input type="checkbox" checked={f.half} onChange={(e) => setF({ ...f, half: e.target.checked })} />반차 (0.5일)</label> : <label>쉬는 일수<input type="number" step="0.5" min="0.5" max={span} placeholder={`${span}`} value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} /><small className="off">원래 쉬는 날이 끼어 있으면 빼고 적어주세요.</small></label>}
    <label className="wide">사유 (선택)<input maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
    <button className="main wide" disabled={busy || span < 1}>{busy ? "보내는 중" : self ? `${dayText(days)} 신청하기` : `${dayText(days)} 적기`}</button></form>;
}
export function LeaveRow({ l, onDrop }: { l: Leave; onDrop?: () => void }) {
  const [sure, setSure] = useState(false);
  return <p className="row still"><span className="rowt"><b>{LEAVE[l.kind]} <small className="off">{leaveSpan(l)}</small></b><small>{[l.reason, l.answer && `답: ${l.answer}`].filter(Boolean).join(" · ") || "사유 없음"}</small></span><em className={`tag t${[0, 3, 2][l.status]}`}>{LSTATE[l.status]}</em>{l.may_drop && onDrop && (sure ? <button className="danger" onClick={onDrop}>지우기</button> : <button onClick={() => setSure(true)}>{l.status ? "지우기" : "취소"}</button>)}</p>;
}

/** 직원 한 명: 입사일과 근속, 휴가, 특이사항, 서류, 퇴사. 볼 수 있는 칸만 보인다 */
export function StaffCard({ m, s, again }: { m: Member; s: Staff; again: () => void }) {
  const a = useApp(), rest = restOf(s);
  return <>
    <dl><dt>입사일</dt><dd>{s.hired ? `${s.hired} (${since(s.hired, s.left_on && s.left_on < today() ? s.left_on : today())})` : "아직 안 적음"}</dd>{s.left_on && <><dt>퇴사일</dt><dd>{s.left_on}</dd></>}{rest !== null && <><dt>남은 휴가</dt><dd>{s.mode === "none" ? "연차 없음" : s.hired || s.mode === "fix" ? `${dayText(rest)} (전체 ${dayText(s.total!)}, 씀 ${dayText(s.used ?? 0)}${s.waiting ? `, 신청 중 ${dayText(s.waiting)}` : ""})` : "입사일을 적으면 계산돼요"}</dd></>}
      {s.docs && <><dt>서류</dt><dd>{(["contract", "health", "bank"] as DocKind[]).map((k) => <em key={k} className={`tag t${s.docs!.includes(k) ? 3 : 0}`}>{DOC[k]} {s.docs!.includes(k) ? "냄" : "아직"}</em>)}</dd></>}</dl>
    {s.recheck && <p className="alert">직접 정한 휴가 개수가 지난해 것이에요. 담당 경리가 다시 정해주세요.</p>}
    {s.may_write && <Hired m={m} s={s} again={again} />}
    {(s.may_see || s.may_write) && m.id !== a.me.id && <Fold title="휴가 기록" sum={s.used !== null ? `올해 ${dayText(s.used)} 씀` : ""}><Leaves m={m} s={s} again={again} /></Fold>}
    {s.notes !== null && m.id !== a.me.id && <Fold title="특이사항" sum={s.notes ? `${s.notes}개` : "없음"}><Notes id={m.id} again={again} /></Fold>}
    {s.may_private && m.id !== a.me.id && <Fold title="개인정보와 서류" sum="담당 경리와 본인만 봐요"><Papers m={m} left={s.left_on} again={again} /></Fold>}
    {s.may_leave && m.id !== a.me.id && <Leaving m={m} s={s} again={again} />}
  </>;
}
function Hired({ m, s, again }: { m: Member; s: Staff; again: () => void }) {
  const a = useApp(), [day, setDay] = useState(s.hired ?? ""), [mode, setMode] = useState(s.mode ?? "law"), [fix, setFix] = useState(s.mode === "fix" ? String(s.total ?? "") : "");
  return <Fold title="입사일과 휴가 개수" sum={{ law: "근로기준법 기준", none: "연차 없음", fix: "직접 정함" }[s.mode ?? "law"]}>
    <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await a.quick(() => saveHired(m.id, day), "입사일을 저장했어요.")) again(); }}><label>입사일<input type="date" required value={day} onChange={(e) => setDay(e.target.value)} /></label><button disabled={!day || day === s.hired}>입사일 저장</button></form>
    {s.may_private ? <form className="form gap" onSubmit={async (e) => { e.preventDefault(); if (await a.quick(() => saveRule(m.id, mode, mode === "fix" ? Number(fix) : null), "휴가 개수 기준을 저장했어요.")) again(); }}>
      <label>휴가 개수<select value={mode} onChange={(e) => setMode(e.target.value as NonNullable<Staff["mode"]>)}><option value="law">근로기준법 기준으로 계산</option><option value="none">연차 없음</option><option value="fix">직접 정하기</option></select></label>
      {mode === "fix" && <label>올해 개수(일)<input required type="number" min="0" max="60" step="0.5" value={fix} onChange={(e) => setFix(e.target.value)} /></label>}
      <p className="hint wide">1년 미만은 한 달 개근마다 1일(최대 11일), 1년부터 15일, 3년부터 2년마다 1일씩 늘어 25일까지예요. 직원 5인 미만 매장은 법으로 정한 연차가 없고, 짧게 일하는 알바는 근무 시간에 비례하니 직접 정해주세요.</p><button className="wide">개수 기준 저장</button></form> : <p className="hint">휴가 개수가 다르면 담당 경리가 고칠 수 있어요.</p>}</Fold>;
}
function Leaves({ m, s, again }: { m: Member; s: Staff; again: () => void }) {
  const a = useApp(), [l, setL] = useState<Leave[]>(), [add, setAdd] = useState(false), [err, setErr] = useState(""), load = useCallback(() => loadLeaves(addDays(today(), -730), addDays(today(), 400), m.id).then(setL, (e) => setErr(say(e))), [m.id]);
  useEffect(() => { void load(); }, [load]); const done = () => { setAdd(false); void load(); again(); };
  return <>{err && <p className="alert" role="alert">{err}</p>}{s.may_write && (add ? <LeaveForm member={m.id} onDone={done} /> : <button onClick={() => setAdd(true)}>연차·병가·결근 적기</button>)}
    {!l ? <p className="empty">불러오는 중</p> : l.length ? <div className="list">{l.map((x) => <LeaveRow key={x.id} l={x} onDrop={async () => { if (await a.quick(() => dropLeave(x.id), "지웠어요.")) done(); }} />)}</div> : <p className="empty">아직 적은 휴가가 없어요.</p>}</>;
}
function Notes({ id, again }: { id: string; again: () => void }) {
  const a = useApp(), [l, setL] = useState<StaffNote[]>(), [text, setText] = useState(""), load = useCallback(() => loadStaffNotes(id).then(setL, () => setL([])), [id]);
  useEffect(() => { void load(); }, [load]); const act = async (f: () => Promise<unknown>, done: string) => { if (await a.quick(f, done)) { setText(""); await load(); again(); } };
  return <><p className="hint">점장, 담당 경리, 대표, 팀장만 봐요. 본인에게는 보이지 않아요.</p>{l?.map((n) => <div key={n.id} className="payrow"><span className="rowt"><b className="pre">{n.body}</b><small>{nameOf(a, n.author)} · {fmtTime(n.created_at)}</small></span>{n.author === a.me.id && <button onClick={() => void act(() => dropStaffNote(n.id), "지웠어요.")}>지우기</button>}</div>)}
    <form className="form" onSubmit={(e) => { e.preventDefault(); void act(() => addStaffNote(id, text.trim()), "적었어요."); }}><label className="wide">새로 적기<textarea rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></label><button className="wide" disabled={!text.trim()}>특이사항 적기</button></form></>;
}
function Leaving({ m, s, again }: { m: Member; s: Staff; again: () => void }) {
  const a = useApp(), [day, setDay] = useState(s.left_on ?? today()), [sure, setSure] = useState(false), act = async (d: string | null, done: string) => { if (await a.run(() => setLeft(m.id, d), done)) { setSure(false); again(); } };
  return <Fold title="퇴사 처리" sum={s.left_on ? `${fmtDay(s.left_on)} 퇴사` : "근무 중"}><p className="hint">퇴사일부터 로그인할 수 없어요. 그동안의 기록은 그대로 남아요.</p>
    <div className="form"><label>퇴사일<input type="date" value={day} onChange={(e) => { setDay(e.target.value); setSure(false); }} /></label><div className="btns wide">{sure ? <button className="danger" onClick={() => void act(day, `${m.name}님을 퇴사 처리했어요.`)}>{fmtDay(day)} 퇴사로 정하기</button> : <button disabled={!day || day === s.left_on} onClick={() => setSure(true)}>퇴사 처리</button>}{s.left_on && <button onClick={() => void act(null, "퇴사를 취소했어요.")}>퇴사 취소</button>}</div></div></Fold>;
}

const RRN = /\d{6}\s*[-–]\s*[1-8]\d{6}/, ACT: Record<HrLog["act"], string> = { info: "개인정보를 봄", save: "개인정보를 고침", open: "서류를 엶", add: "서류를 올림", drop: "서류를 지움", excel: "엑셀로 받음" };
/** 주소·생일·계좌와 서류. 본인 것은 설정에서, 직원 것은 담당 경리만 */
export function Papers({ m, left, again }: { m: Pick<Member, "id" | "name">; left?: string | null; again?: () => void }) {
  const a = useApp(), self = m.id === a.me.id, [p, setP] = useState<Private>(), [docs, setDocs] = useState<Doc[]>(), [logs, setLogs] = useState<HrLog[]>([]), [err, setErr] = useState(""), [kind, setKind] = useState<DocKind>("contract"), [busy, setBusy] = useState(false), [sure, setSure] = useState<number | null>(null);
  const load = useCallback(() => Promise.all([loadDocs(m.id), loadHrLog(m.id)]).then(([d, h]) => { setDocs(d); setLogs(h); }, (e) => setErr(say(e))), [m.id]);
  useEffect(() => { loadPrivate([m.id]).then((x) => setP(x[0] ?? { member_id: m.id, address: "", birth: null, bank: "", account: "", holder: "" }), (e) => setErr(say(e))).finally(() => void load()); }, [m.id, load]);
  if (err) return <p className="alert" role="alert">{err}</p>; if (!p) return <p className="empty">불러오는 중</p>;
  const set = (k: "address" | "birth" | "bank" | "account" | "holder") => (e: { target: { value: string } }) => setP({ ...p, [k]: k === "account" ? e.target.value.replace(/[^\d-]/g, "") : e.target.value }), bad = RRN.test(`${p.address} ${p.account} ${p.holder}`), until = left && `${+left.slice(0, 4) + 3}${left.slice(4)}`;
  const put = async (f: File) => { setBusy(true); if (await a.quick(() => addDoc(m.id, a.me.id, kind, f), "서류를 올렸어요.")) { await load(); again?.(); } setBusy(false); };
  // 누르는 순간 창을 열어 두어야 휴대폰에서 막히지 않는다
  const see = async (d: Doc) => { const w = window.open("about:blank", "_blank"); if (!await a.quick(async () => { const u = await openDoc(d.id); if (w) { w.opener = null; w.location.href = u; } else location.href = u; })) w?.close(); void load(); };
  return <><p className="alert info">주민등록번호는 적지 마세요. 서류에 있으면 뒷자리를 가리고 올려주세요.</p>
    <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await a.quick(() => savePrivate(p), "저장했어요.")) void load(); }}><label className="wide">주소<input maxLength={200} value={p.address} onChange={set("address")} /></label><label>생년월일<input type="date" value={p.birth ?? ""} onChange={set("birth")} /></label><label>은행<input maxLength={30} value={p.bank} onChange={set("bank")} /></label><label>계좌번호<input inputMode="numeric" maxLength={30} value={p.account} onChange={set("account")} /></label><label>예금주<input maxLength={30} value={p.holder} onChange={set("holder")} /></label>{bad && <p className="late wide" role="alert">주민등록번호처럼 보이는 숫자가 있어요. 지워주세요.</p>}<button className="wide" disabled={bad}>개인정보 저장</button></form>
    <h3>서류</h3>{left && docs && docs.length > 0 && <p className={until! <= today() ? "alert" : "hint"}>{docs.some((d) => d.kind === "contract") && (until! <= today() ? "근로계약서는 보관 기간 3년이 지나 지워도 돼요. " : `근로계약서는 퇴사 뒤 3년(${until})까지 보관해 주세요. `)}{docs.some((d) => d.kind !== "contract") && "통장 사본과 보건증 등은 마지막 급여 정산이 끝났으면 지워주세요."}</p>}
    {docs?.length ? docs.map((d) => <div key={d.id} className="payrow"><span className="rowt"><b>{DOC[d.kind]}</b><small>{d.name} · {nameOf(a, d.uploaded_by)} · {fmtTime(d.created_at)}</small></span><button onClick={() => void see(d)}>열기</button>{d.may_drop && (sure === d.id ? <button className="danger" onClick={async () => { if (await a.quick(() => dropDoc(d.id), "서류를 지웠어요.")) { await load(); again?.(); } }}>정말 지우기</button> : <button onClick={() => setSure(d.id)}>지우기</button>)}</div>) : <p className="empty">{docs ? "아직 올린 서류가 없어요." : "불러오는 중"}</p>}
    <div className="linkadd"><select aria-label="서류 종류" value={kind} onChange={(e) => setKind(e.target.value as DocKind)}>{Object.entries(DOC).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select><label className="btn">{busy ? "올리는 중" : "서류 올리기"}<input type="file" hidden disabled={busy} accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void put(f); }} /></label></div>
    {logs.length > 0 && <Fold title="누가 봤는지" sum={`${logs.length}번`}>{logs.map((l, i) => <p key={i} className="payrow"><span className="rowt"><b>{nameOf(a, l.by_member)}{l.by_member === a.me.id && " (나)"}</b><small>{ACT[l.act]}{l.what && ` · ${l.what}`}</small></span><small className="at">{fmtTime(l.at)}</small></p>)}</Fold>}{self && <p className="hint">담당 경리와 나만 볼 수 있어요. 점장과 대표에게는 냈는지만 보여요.</p>}</>;
}
