import { useCallback, useEffect, useState, type FormEvent } from "react";
import { decideFix, loadFixes, loadShifts, punch, saveFix, type Fix, type Rest, type Shift } from "../apiStaff";
import { say, type Member } from "../api";
import { Excel } from "../excel";
import { addDays, dayKey, fmtDay, fromLocal, hm, inCo, nameOf, storeCo, today, toLocal, useApp, whoIs, type App } from "../lib";
import { monthDays, MonthHead } from "../month";
import { Fold, Sheet, StorePick } from "../ui";

const MIN = 6e4, ms = (x: string) => +new Date(x);
export const hours = (m: number) => (m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}`);
/** 쉰 시간을 뺀 근무 분. 근무 중이면 지금까지 */
const work = (s: Pick<Shift, "in_at" | "out_at" | "rests" | "lost">, now = Date.now()) => { if (s.lost) return 0; const end = s.out_at ? ms(s.out_at) : now; return Math.max(0, Math.floor((end - ms(s.in_at) - s.rests.reduce((t, r) => t + (r.t ? ms(r.t) : end) - ms(r.f), 0)) / MIN)); };
const rested = (s: Shift, now = Date.now()) => Math.floor(s.rests.reduce((t, r) => t + (r.t ? ms(r.t) : s.out_at ? ms(s.out_at) : now) - ms(r.f), 0) / MIN);
/** 다음 날 새벽에 끝났으면 ‘다음 날’을 붙인다 */
const till = (s: Pick<Shift, "day">, at: string) => (dayKey(at) > s.day ? `다음 날 ${hm(at)}` : hm(at));
const span = (s: Shift) => `${hm(s.in_at)} ~ ${s.out_at ? till(s, s.out_at) : s.lost ? "퇴근 기록 없음" : "근무 중"}`;
const stateOf = (s: Shift | undefined): "on" | "rest" | "done" | "off" => (!s || s.lost ? "off" : s.out_at ? "done" : s.rests.some((r) => !r.t) ? "rest" : "on"), STATE = { on: ["근무 중", "t3"], rest: ["쉬는 중", "t2"], done: ["퇴근", ""], off: ["출근 전", "t0"] } as const;
/** 출퇴근을 누르는 사람: 점주를 뺀 매장 사람과 대표·팀장을 뺀 본사 사람 */
export const punches = (a: App) => (a.role.side === "store" ? !(a.role.can_invite_store && !a.role.can_staff) : !a.role.see_all);
const watches = (a: App) => a.role.see_all || a.role.can_staff || a.role.see_paid;
const useNow = () => { const [n, set] = useState(Date.now()); useEffect(() => { const t = setInterval(() => set(Date.now()), 3e4), f = () => set(Date.now()); document.addEventListener("visibilitychange", f); return () => { clearInterval(t); document.removeEventListener("visibilitychange", f); }; }, []); return n; };

/** 홈의 출퇴근 단추. 시각은 휴대폰이 아니라 서버 시계로 적힌다 */
export function PunchCard({ onDone }: { onDone?: () => void }) {
  const a = useApp(), now = useNow(), mine = a.stores.filter((s) => a.memberStores.some((m) => m.member_id === a.me.id && m.store_id === s.id)), [l, setL] = useState<Shift[]>(), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [shop, setShop] = useState(mine.length === 1 ? mine[0].id : ""), [sure, setSure] = useState(false), beat = a.tick.notes;
  const load = useCallback(() => loadShifts(addDays(today(), -1), today(), a.me.id).then((x) => { setL(x); setErr(""); }, (e) => setErr(say(e))), [a.me.id]);
  useEffect(() => { void load(); const f = () => { if (!document.hidden) void load(); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, [load, beat]);
  if (err) return <section className="punch"><p>출퇴근을 불러오지 못했어요. {err}</p><button onClick={() => void load()}>다시 시도</button></section>; if (!l) return null;
  const cur = l.find((s) => !s.out_at && !s.lost), st = stateOf(cur), done = l.filter((s) => s.day === today() && s.out_at), total = [...done, ...(cur ? [cur] : [])].reduce((t, s) => t + work(s, now), 0), lost = l.find((s) => s.lost && !s.waiting);
  const go = async (act: Parameters<typeof punch>[0], text: string) => { setBusy(true); setSure(false); if (await a.quick(() => punch(act, act === "in" ? shop || null : null), text)) { await load(); onDone?.(); } setBusy(false); };
  return <section className={`punch s-${st}`} aria-label="출퇴근">
    <div className="rowt"><b>{cur ? (st === "rest" ? "쉬는 중이에요" : "근무 중이에요") : done.length ? "오늘 근무를 마쳤어요" : "아직 출근 전이에요"}</b><small>{cur ? `${dayKey(cur.in_at) < today() ? "어제 " : ""}${hm(cur.in_at)} 출근 · ${hours(work(cur, now))} 일함${rested(cur, now) ? ` · ${hours(rested(cur, now))} 쉼` : ""}` : done.length ? `${done.map(span).join(", ")} · ${hours(total)} 일함` : "누르면 지금 시각이 적혀요."}</small></div>
    {!cur && mine.length > 1 && <select aria-label="일하는 매장" value={shop} onChange={(e) => setShop(e.target.value)}><option value="">매장 고르기</option>{mine.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
    <div className="btns">{!cur ? <button className="main" disabled={busy || (mine.length > 1 && !shop)} onClick={() => void go("in", "출근했어요. 오늘도 힘내세요!")}>{done.length ? "다시 출근" : "출근"}</button>
      : <>{st === "rest" ? <button className="main" disabled={busy} onClick={() => void go("back", "쉬는 시간이 끝났어요.")}>쉬는 시간 끝</button> : <button disabled={busy} onClick={() => void go("rest", "쉬는 시간을 시작했어요.")}>쉬는 시간 시작</button>}
        {sure ? <button className="danger" disabled={busy} onClick={() => void go("out", "퇴근했어요. 수고하셨어요!")}>지금 퇴근할게요</button> : <button className={st === "rest" ? "" : "main"} disabled={busy} onClick={() => setSure(true)}>퇴근</button>}</>}</div>
    {lost && <p className="hint">{fmtDay(lost.day)} 퇴근을 누르지 않았어요. <a href="#/leave/clock">시각 고치기</a></p>}</section>;
}

/** 달마다의 출퇴근 기록. 점장은 자기 매장, 경리는 담당 회사, 대표·팀장은 모두 */
export function ClockTab() {
  const a = useApp(), now = useNow(), wide = watches(a), [day, setDay] = useState(today()), month = day.slice(0, 7), [l, setL] = useState<Shift[]>(), [fixes, setFixes] = useState<Fix[]>([]), [err, setErr] = useState(""), [open, setOpen] = useState<Partial<Shift> | null>(null), [spot, setSpot] = useState(""), beat = a.tick.notes;
  const load = useCallback(async () => {
    const days = monthDays(month + "-01").filter((d) => d.startsWith(month)), parts: [string, string][] = []; for (let i = 0; i < days.length; i += wide ? 5 : 31) parts.push([days[i], days[Math.min(days.length, i + (wide ? 5 : 31)) - 1]]);
    // 어제 저녁에 출근해 아직 일하는 사람도 ‘지금’에 보이게 달의 첫날에는 전날도 읽는다
    if (days[0] === today()) parts.unshift([addDays(days[0], -1), addDays(days[0], -1)]);
    try { const [s, f] = await Promise.all([Promise.all(parts.map(([x, y]) => loadShifts(x, y))), loadFixes(days[0], days.at(-1)!)]); setL(s.flat().sort((x, y) => y.in_at.localeCompare(x.in_at))); setFixes(f); setErr(""); } catch (e) { setErr(say(e)); }
  }, [month, wide]);
  useEffect(() => { setL(undefined); }, [month]); useEffect(() => { void load(); }, [load, beat]);
  const cosOf = (m: string) => [...a.memberStores.filter((x) => x.member_id === m).map((x) => storeCo(a, x.store_id)), ...a.memberCompanies.filter((x) => x.member_id === m).map((x) => x.company_id)];
  const near = (x: { member_id: string; store_id: string | null }) => x.member_id === a.me.id || ((x.store_id ? inCo(a, storeCo(a, x.store_id)) : !a.co || cosOf(x.member_id).includes(a.co)) && (!spot || (spot.startsWith("co:") ? !x.store_id && cosOf(x.member_id).includes(spot.slice(3)) : x.store_id === spot)));
  const all = (l ?? []).filter(near), rows = all.filter((s) => s.day.startsWith(month)), mine = rows.filter((s) => s.member_id === a.me.id), others = [...new Set(rows.filter((s) => s.member_id !== a.me.id).map((s) => s.member_id))].sort((x, y) => whoIs(a, x).localeCompare(whoIs(a, y))), asks = fixes.filter((f) => f.may_decide && near(f)), isNow = month === today().slice(0, 7);
  const live = isNow ? others.flatMap((m) => { const s = all.find((x) => x.member_id === m && ((!x.out_at && !x.lost) || x.day === today())); return s ? [{ m, s, st: stateOf(s) }] : []; }) : [], n = (k: string) => live.filter((x) => x.st === k).length;
  const sum = (x: Shift[]) => `${new Set(x.map((s) => s.day)).size}일 · ${hours(x.reduce((t, s) => t + work(s, now), 0))}${x.some((s) => s.lost) ? ` · 퇴근 기록 없음 ${x.filter((s) => s.lost).length}` : ""}`, day1 = (s: Shift) => <button key={s.id} className="row" onClick={() => setOpen(s)}><span className="rowt"><b>{fmtDay(s.day)} <small className="off">{span(s)}</small></b><small>{s.lost ? "퇴근 시각을 고쳐주세요" : `${hours(work(s, now))} 일함${rested(s, now) ? ` · ${hours(rested(s, now))} 쉼` : ""}`}{s.edited_at && ` · ${nameOf(a, s.edited_by)} 고침`}</small></span>{s.waiting ? <em className="tag t2">수정 요청 중</em> : s.lost && <em className="tag hot">확인 필요</em>}</button>;
  const xrows = () => [...rows].sort((x, y) => whoIs(a, x.member_id).localeCompare(whoIs(a, y.member_id)) || x.in_at.localeCompare(y.in_at)).map((s) => ({ id: String(s.id), name: `${nameOf(a, s.member_id)} ${fmtDay(s.day)}`, sub: `${span(s)}${s.lost ? "" : ` · ${hours(work(s, now))}`}`, cells: [a.stores.find((x) => x.id === s.store_id)?.name ?? "본사", nameOf(a, s.member_id), s.day, hm(s.in_at), s.out_at ? till(s, s.out_at) : s.lost ? "기록 없음" : "근무 중", s.lost ? null : rested(s, now), s.lost ? null : +(work(s, now) / 60).toFixed(2), s.lost ? "" : hours(work(s, now)), s.edited_at ? `${nameOf(a, s.edited_by)} ${toLocal(s.edited_at).replace("T", " ")}` : ""] }));
  return <><MonthHead day={day} set={setDay} />{err && <p className="alert" role="alert">{err} <button onClick={() => void load()}>다시 시도</button></p>}
    <div className="btns tools">{wide && <StorePick value={spot} onChange={setSpot} count={(v) => (l ?? []).filter((s) => s.day.startsWith(month) && (!v || s.store_id === v)).length} />}<button onClick={() => setOpen({})}>빠진 날 적기</button><Excel key={month} name={`출퇴근 ${month}`} cols={["소속", "이름", "날짜", "출근", "퇴근", "쉰 시간(분)", "근무(시간)", "근무 시간", "고친 사람"]} rows={xrows} /></div>
    {!l && !err ? <p className="empty">불러오는 중</p> : <>
      {asks.length > 0 && <section className="panel"><h2>출퇴근 수정 요청 {asks.length}건</h2>{asks.map((f) => <Asked key={f.id} f={f} again={load} />)}</section>}
      {wide && isNow && <section className="panel"><h2>지금</h2><div className="tiles see"><div className="tile mint"><span>근무 중</span><strong className="mid">{n("on")}명</strong></div><div className="tile lemon"><span>쉬는 중</span><strong className="mid">{n("rest")}명</strong></div><div className="tile sky"><span>퇴근</span><strong className="mid">{n("done")}명</strong></div></div>
        {live.length ? <div className="list">{[...live].sort((x, y) => "on rest done".indexOf(x.st) - "on rest done".indexOf(y.st)).map(({ m, s, st }) => <button key={m} className="row" onClick={() => setOpen(s)}><span className="rowt"><b>{whoIs(a, m, s.store_id)}</b><small>{span(s)}</small></span><em className={`tag ${STATE[st][1]}`}>{STATE[st][0]}</em></button>)}</div> : <p className="empty">오늘 출근한 사람이 아직 없어요.</p>}</section>}
      {(punches(a) || mine.length > 0) && <section className="panel"><h2>내 기록 <small className="off">{sum(mine)}</small></h2>{mine.length ? <div className="list">{mine.map(day1)}</div> : <p className="empty">이 달 기록이 없어요.</p>}</section>}
      {wide && <section className="panel"><h2>직원별 {+month.slice(5)}월</h2>{others.map((m) => { const x = rows.filter((s) => s.member_id === m); return <Fold key={m} title={whoIs(a, m)} sum={sum(x)}><div className="list">{x.map(day1)}</div></Fold>; })}{!others.length && <p className="empty">이 달 기록이 없어요.</p>}</section>}</>}
    <p className="hint">근무 시간은 쉰 시간을 뺀 값이에요. 자정을 넘기면 출근한 날의 근무로 세요. 퇴근을 누르지 않고 20시간이 지나면 ‘퇴근 기록 없음’으로 남아요.</p>
    {open && <ShiftSheet s={open} fixes={fixes.filter((f) => f.shift_id === open.id && open.id)} onClose={() => setOpen(null)} onDone={() => { setOpen(null); void load(); }} />}</>;
}
const restText = (l: Rest[] | null) => (l ?? []).map((r) => `${hm(r.f)}~${r.t ? hm(r.t) : ""}`).join(", ") || "없음", line = (i: string | null, o: string | null, r: Rest[] | null) => (i ? `${hm(i)} ~ ${o ? hm(o) : "없음"} (쉼 ${restText(r)})` : "기록 없음");
function Asked({ f, again }: { f: Fix; again: () => Promise<void> }) {
  const a = useApp(), [no, setNo] = useState<string | null>(null), act = async (ok: boolean) => { if (await a.quick(() => decideFix(f.id, ok, no?.trim()), ok ? "승인했어요. 기록이 바뀌었어요." : "반려했어요.")) await again(); };
  return <div className="askbox"><b>{whoIs(a, f.member_id, f.store_id)} <small className="off">{fmtDay(f.day)}</small></b><p>지금: {line(f.old_in, f.old_out, f.old_rests)}<br />고칠 것: <strong>{line(f.new_in, f.new_out, f.new_rests)}</strong></p><p className="hint">{f.reason}</p>
    {no === null ? <div className="btns"><button className="main" onClick={() => void act(true)}>승인</button><button onClick={() => setNo("")}>반려</button></div> : <form className="linkadd" onSubmit={(e) => { e.preventDefault(); void act(false); }}><input required aria-label="반려 이유" maxLength={500} placeholder="반려하는 이유" value={no} onChange={(e) => setNo(e.target.value)} /><button>반려하기</button></form>}</div>;
}
/** 하루 기록 자세히와 고치기. 본인은 요청, 맡은 사람은 바로 고친다. 원래 시각은 지워지지 않는다 */
function ShiftSheet({ s, fixes, onClose, onDone }: { s: Partial<Shift>; fixes: Fix[]; onClose: () => void; onDone: () => void }) {
  const a = useApp(), fresh = !s.id, wide = watches(a), self = !s.member_id || s.member_id === a.me.id, [who, setWho] = useState(s.member_id ?? (punches(a) ? a.me.id : "")), direct = who !== a.me.id, may = fresh || (self ? !s.waiting : !!s.may_write), [edit, setEdit] = useState(fresh), [busy, setBusy] = useState(false);
  const [f, setF] = useState({ in: s.in_at ? toLocal(s.in_at) : `${addDays(today(), -1)}T10:00`, out: s.out_at ? toLocal(s.out_at) : s.in_at ? "" : `${addDays(today(), -1)}T20:00`, rests: (s.rests ?? []).map((r) => ({ f: toLocal(r.f), t: r.t ? toLocal(r.t) : "" })), reason: "" });
  const pool: Member[] = fresh && wide ? a.members.filter((m) => m.active && (m.id === a.me.id ? punches(a) : a.role.see_all ? !a.roles.find((r) => r.id === m.role_id)!.see_all : a.role.can_staff ? a.memberStores.some((x) => x.member_id === m.id && a.memberStores.some((y) => y.member_id === a.me.id && y.store_id === x.store_id)) : a.memberCompanies.some((c) => c.member_id === a.me.id && (a.memberCompanies.some((x) => x.member_id === m.id && x.company_id === c.company_id) || a.memberStores.some((x) => x.member_id === m.id && storeCo(a, x.store_id) === c.company_id))))) : [];
  const shops = a.memberStores.filter((x) => x.member_id === who).map((x) => x.store_id), [shop, setShop] = useState("");
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); if (await a.quick(() => saveFix({ p_shift: s.id ?? null, p_member: who, p_store: s.store_id ?? (shop || shops[0] || null), p_in: fromLocal(f.in), p_out: f.out ? fromLocal(f.out) : null, p_rests: f.rests.map((r) => ({ f: fromLocal(r.f), t: r.t ? fromLocal(r.t) : null })), p_reason: f.reason.trim() }), direct ? "기록을 고쳤어요." : "수정을 요청했어요. 승인되면 바뀌어요.")) onDone(); setBusy(false); };
  const rest = (i: number, k: "f" | "t") => (e: { target: { value: string } }) => setF({ ...f, rests: f.rests.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)) });
  return <Sheet label="출퇴근 기록" onClose={onClose}><header className="head sm"><div><h1>{fresh ? "빠진 날 적기" : `${fmtDay(s.day!)} ${nameOf(a, s.member_id!)}`}</h1>{!fresh && <p className="hint">{a.stores.find((x) => x.id === s.store_id)?.name ?? "본사"}</p>}</div><button onClick={onClose}>닫기</button></header>
    {!fresh && <dl><dt>출근</dt><dd>{hm(s.in_at!)}</dd><dt>쉰 시간</dt><dd>{restText(s.rests!)}</dd><dt>퇴근</dt><dd>{s.out_at ? till(s as Shift, s.out_at) : s.lost ? "기록 없음" : "근무 중"}</dd>{!s.lost && <><dt>근무 시간</dt><dd><b>{hours(work(s as Shift))}</b></dd></>}</dl>}
    {s.waiting && <p className="alert info">수정 요청이 답을 기다리고 있어요.</p>}
    {may && !edit && <button onClick={() => setEdit(true)}>{direct ? "시각 고치기" : "시각 고쳐 달라고 하기"}</button>}
    {edit && <form className="form gap" onSubmit={submit}>
      {pool.length > 0 && <label className="wide">누구<select required value={who} onChange={(e) => { setWho(e.target.value); setShop(""); }}><option value="">고르기</option>{pool.map((m) => <option key={m.id} value={m.id}>{whoIs(a, m.id)}</option>)}</select></label>}
      {fresh && shops.length > 1 && <label className="wide">매장<select required value={shop} onChange={(e) => setShop(e.target.value)}><option value="">고르기</option>{shops.map((x) => <option key={x} value={x}>{a.stores.find((y) => y.id === x)?.name}</option>)}</select></label>}
      <label>출근<input type="datetime-local" required value={f.in} onChange={(e) => setF({ ...f, in: e.target.value })} /></label><label>퇴근<input type="datetime-local" required={fresh || s.lost || !!s.out_at} min={f.in} value={f.out} onChange={(e) => setF({ ...f, out: e.target.value })} /></label>
      {f.rests.map((r, i) => <fieldset key={i} className="wide nums"><legend>쉬는 시간 {i + 1} <button type="button" className="link" onClick={() => setF({ ...f, rests: f.rests.filter((_, j) => j !== i) })}>빼기</button></legend><label>시작<input type="datetime-local" required min={f.in} value={r.f} onChange={rest(i, "f")} /></label><label>끝<input type="datetime-local" required={!!f.out} min={r.f} value={r.t} onChange={rest(i, "t")} /></label></fieldset>)}
      {f.rests.length < 10 && <button type="button" className="wide" onClick={() => setF({ ...f, rests: [...f.rests, { f: f.in, t: f.in }] })}>＋ 쉬는 시간</button>}
      <label className="wide">이유<input required maxLength={500} placeholder="예: 퇴근 누르는 것을 잊었어요" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label><button className="main wide" disabled={busy || !who}>{busy ? "보내는 중" : direct ? "고치기" : "수정 요청 보내기"}</button><p className="hint wide">{direct ? "원래 시각과 고친 사람이 함께 남아요." : "점장(본사는 대표·팀장)이 승인하면 바뀌어요. 원래 시각도 남아요."}</p></form>}
    {fixes.length > 0 && <section className="gap"><h3>고친 기록</h3>{fixes.map((x) => <p key={x.id} className="row still"><span className="rowt"><b>{line(x.old_in, x.old_out, x.old_rests)} → {line(x.new_in, x.new_out, x.new_rests)}</b><small>{nameOf(a, x.asked_by)} 요청 · {x.reason}{x.decided_by && ` · ${nameOf(a, x.decided_by)} ${x.status === 1 ? "승인" : "반려"}`}{x.answer && ` · ${x.answer}`}</small></span></p>)}</section>}</Sheet>;
}
