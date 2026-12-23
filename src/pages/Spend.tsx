import { useCallback, useEffect, useState, type FormEvent } from "react";
import { loadExpense, loadExpenses, removeExpense, saveExpense, settle, type Expense } from "../api";
import { fmtDay, fmtTime, inCo, mayPay, myCompanies, nameOf, PAY_BY, SPEND_KIND, SPEND_PART, SPEND_STATUS, today, useApp, won, writeDay } from "../lib";
import { Excel } from "../excel";
import { Attach, Files, Fold, Page, Sheet } from "../ui";
import { TaskCosts } from "./More";
import { AgencyPays } from "./SheetLists";

const shift = (m: string, n: number) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + n, 1)).toISOString().slice(0, 7);

export function Spend({ spendId }: { spendId?: string }) {
  const a = useApp(), both = a.role.can_cost, agency = a.role.see_all || a.role.see_paid || a.me.is_admin, spot = (e: { store_id: string | null; company_id: string }) => a.stores.find((s) => s.id === e.store_id)?.name ?? `${a.companies.find((c) => c.id === e.company_id)?.name ?? ""} 본사`;
  const [tab, setTab] = useState<"spend" | "task" | "agency">("spend"), [month, setMonth] = useState(today().slice(0, 7)), [all, setAll] = useState<Expense[]>(), [bad, setBad] = useState(false), [form, setForm] = useState<Expense | "new" | null>(null), [n, bump] = useState(0), again = useCallback(() => bump((x) => x + 1), []);
  useEffect(() => { let on = true; loadExpenses(month, shift(month, 1)).then((x) => { if (on) { setAll(x); setBad(false); } }, () => on && setBad(true)); return () => { on = false; }; }, [month, a.tick.spend, n]);
  const l = (all ?? []).filter((e) => inCo(a, e.company_id)), sum = (x: Expense[]) => won(x.reduce((s, e) => s + e.amount, 0)), tr = (s: number) => l.filter((e) => e.pay_by === "transfer" && e.status === s), now = l.filter((e) => e.day.startsWith(month));
  const groups: [string, Expense[], boolean][] = [["입금 대기", tr(0), true], ["다시 확인", tr(2), true], ["입금 완료", tr(1), false], ["법인카드", l.filter((e) => e.pay_by === "card"), false], ["쿠팡·네이버페이", l.filter((e) => e.pay_by === "easy"), false]];
  const kinds = Object.keys(SPEND_KIND).map((k) => [k, now.filter((e) => e.category === k)] as const).filter(([, x]) => x.length);
  return (
    <Page title={both ? "정산" : "지출"} action={<button className="main" onClick={() => setForm("new")}>지출 올리기</button>}>
      {(both || agency) && <div className="chips" role="group" aria-label="정산 종류"><button aria-pressed={tab === "spend"} onClick={() => setTab("spend")}>지출결의</button>{both && <button aria-pressed={tab === "task"} onClick={() => setTab("task")}>업무 비용</button>}{agency && <button aria-pressed={tab === "agency"} onClick={() => setTab("agency")}>대행사 입금</button>}</div>}
      {tab === "agency" ? <AgencyPays /> : tab === "task" ? <TaskCosts /> : <>
        <div className="monthbar"><button onClick={() => setMonth(shift(month, -1))}>이전 달</button><b>{+month.slice(5)}월 {sum(now)}</b><button disabled={month >= today().slice(0, 7)} onClick={() => setMonth(shift(month, 1))}>다음 달</button>{l.length > 0 && <Excel key={month} name={`지출 ${month}`} cols={["날짜", "어디", "부서", "종류", "받는 곳", "내용", "금액", "결제", "상태", "입금 계좌", "올린 사람", "입금한 때"]} rows={() => l.map((e) => ({ id: String(e.id), name: `${e.payee} ${won(e.amount)}`, sub: `${spot(e)} · ${SPEND_KIND[e.category]} · ${fmtDay(e.day)}`, cells: [e.day, spot(e), SPEND_PART[e.part], SPEND_KIND[e.category], e.payee, e.memo, e.amount, PAY_BY[e.pay_by], e.pay_by === "transfer" ? SPEND_STATUS[e.status] : "", e.account, nameOf(a, e.created_by), e.paid_at ? fmtTime(e.paid_at) : ""] }))} />}</div>
        {bad && <p className="alert" role="alert">지출을 불러오지 못했어요. <button onClick={again}>다시 시도</button></p>}
        {!all && !bad ? <p className="empty">불러오는 중</p> : groups.map(([name, x, open]) => <Fold key={name} title={name} sum={x.length ? `${x.length}건 · ${sum(x)}` : "없음"} open={open && x.length > 0}>
          {x.map((e) => <button key={e.id} className="row" onClick={() => { location.hash = `#/spend/${e.id}`; }}><span className="rowt"><b>{e.payee}</b><small>{spot(e)} · {SPEND_PART[e.part]} · {SPEND_KIND[e.category]} · {fmtDay(e.day)}</small></span><strong className="amt">{won(e.amount)}</strong></button>)}{!x.length && <p className="empty">해당하는 지출이 없어요.</p>}</Fold>)}
        {kinds.length > 0 && <Fold title="종류별 합계" sum={kinds.length + "가지"}>{kinds.map(([k, x]) => <p key={k} className="payrow"><span>{SPEND_KIND[k]}</span><strong>{sum(x)}</strong></p>)}</Fold>}
      </>}
      {form && <SpendForm e={form === "new" ? null : form} onClose={() => setForm(null)} onSaved={again} />}
      {!form && spendId && /^\d+$/.test(spendId) && <SpendSheet key={spendId} id={+spendId} spot={spot} onClose={() => { location.hash = "#/pay"; }} onEdit={setForm} onChanged={again} />}
    </Page>
  );
}

function SpendSheet({ id, spot, onClose, onEdit, onChanged }: { id: number; spot: (e: Expense) => string; onClose: () => void; onEdit: (e: Expense) => void; onChanged: () => void }) {
  const a = useApp(), [e, setE] = useState<Expense | null>(), [ask, setAsk] = useState<string | null>(null), load = useCallback(() => loadExpense(id).then(setE, () => setE(null)), [id]);
  useEffect(() => { void load(); }, [load, a.tick.spend]);
  const act = (f: () => Promise<unknown>, done: string) => a.quick(async () => { await f(); await load(); onChanged(); await a.reloadSpend(); }, done);
  return <Sheet label="지출" onClose={onClose}><header className="head sm"><div>{e && <em className={`tag t${e.pay_by !== "transfer" ? 1 : e.status === 1 ? 3 : e.status === 2 ? 2 : 0}`}>{e.pay_by === "transfer" ? SPEND_STATUS[e.status] : PAY_BY[e.pay_by]}</em>}<h1>{e ? `${e.payee} ${won(e.amount)}` : "지출"}</h1></div><button onClick={onClose}>닫기</button></header>
    {!e ? <p className="empty">{e === undefined ? "불러오는 중" : "지출을 열 수 없어요. 지웠거나 볼 권한이 없어요."}</p> : <>
      {e.status === 2 && <p className="alert">확인할 것: {e.reply || "내용을 다시 봐주세요."}</p>}
      <dl><dt>어디</dt><dd>{spot(e)} · {SPEND_PART[e.part]}</dd><dt>날짜</dt><dd>{fmtDay(e.day)}</dd><dt>종류</dt><dd>{SPEND_KIND[e.category]}</dd><dt>내용</dt><dd className="pre">{e.memo || "없음"}</dd>
        {e.account && <><dt>입금 계좌</dt><dd>{e.account}<button onClick={() => a.quick(() => navigator.clipboard.writeText(e.account), "계좌를 복사했어요.")}>복사</button></dd></>}
        <dt>올린 사람</dt><dd>{nameOf(a, e.created_by)} · {fmtTime(e.created_at)}</dd>{e.paid_at && <><dt>입금</dt><dd>{nameOf(a, e.paid_by)} · {fmtTime(e.paid_at)}</dd></>}</dl>
      <Files list={e.files} />
      <div className="btns gap">
        {e.pay_by === "transfer" && mayPay(a, e.company_id) && (e.status === 1 ? <button onClick={() => act(() => settle(id, 0), "입금 완료를 취소했어요.")}>입금 완료 취소</button> : <><button className="main" onClick={() => act(() => settle(id, 1), "입금 완료로 표시했어요.")}>입금 완료</button>{e.status === 0 && ask === null && <button onClick={() => setAsk("")}>다시 확인 부탁</button>}</>)}
        {e.created_by === a.me.id && e.status !== 1 && <><button onClick={() => onEdit(e)}>고치기</button><button onClick={async () => { if (await a.quick(async () => { await removeExpense(id); onChanged(); await a.reloadSpend(); }, "지출을 지웠어요.")) onClose(); }}>지우기</button></>}</div>
      {ask !== null && e.status === 0 && <form className="say gap" onSubmit={async (x) => { x.preventDefault(); if (await act(() => settle(id, 2, ask.trim()), "올린 사람에게 돌려보냈어요.")) setAsk(null); }}><textarea rows={2} required maxLength={300} aria-label="확인할 것" placeholder="무엇을 확인해야 하나요?" value={ask} onChange={(x) => setAsk(x.target.value)} /><button className="main">보내기</button></form>}
    </>}</Sheet>;
}

function SpendForm({ e, onClose, onSaved }: { e: Expense | null; onClose: () => void; onSaved: () => void }) {
  const a = useApp(), hq = a.role.side === "hq", cos = myCompanies(a).filter((c) => inCo(a, c.id)), stores = hq ? a.stores.filter((s) => s.active && cos.some((c) => c.id === s.company_id)) : a.stores, blank = { payee: "", memo: "", amount: "", account: "", files: [] as Expense["files"] };
  const [f, setF] = useState(e ? { place: e.store_id ?? `co:${e.company_id}`, day: e.day, part: e.part, pay_by: e.pay_by as string, category: e.category, payee: e.payee, memo: e.memo, amount: String(e.amount), account: e.account, files: e.files }
    : { place: hq ? (cos.length === 1 ? `co:${cos[0].id}` : "") : stores[0]?.id ?? "", day: writeDay(), part: hq ? "hq" : "hall", pay_by: "transfer", category: hq ? "ad" : "supply", ...blank });
  const [busy, setBusy] = useState(false), set = (k: string) => (x: { target: { value: string } }) => setF({ ...f, [k]: x.target.value }), isCo = f.place.startsWith("co:"), company = isCo ? f.place.slice(3) : stores.find((s) => s.id === f.place)?.company_id;
  const save = async (more: boolean) => {
    setBusy(true);
    const done = await a.quick(async () => { await saveExpense(e?.id ?? null, { company_id: company!, store_id: isCo ? null : f.place, day: f.day, part: f.part, pay_by: f.pay_by as Expense["pay_by"], category: f.category, payee: f.payee.trim(), memo: f.memo.trim(), amount: Number(f.amount), account: f.pay_by === "transfer" ? f.account.trim() : "", files: f.files }); await a.reloadSpend(); }, f.pay_by === "transfer" ? "입금을 요청했어요." : "지출을 올렸어요.");
    setBusy(false); if (!done) return; onSaved(); if (more) setF({ ...f, ...blank }); else onClose();
  };
  const submit = (x: FormEvent<HTMLFormElement>) => { x.preventDefault(); void save((x.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "more"); };
  return <Sheet label="지출 올리기" onClose={onClose}><header className="head sm"><h1>{e ? "지출 고치기" : "지출 올리기"}</h1><button onClick={onClose}>닫기</button></header>
    <form className="form" onSubmit={submit}>
      <div className="seg wide" role="group" aria-label="결제 방법">{Object.entries(PAY_BY).map(([k, n]) => <button type="button" key={k} aria-pressed={f.pay_by === k} onClick={() => setF({ ...f, pay_by: k })}>{n}</button>)}</div>
      {(hq || stores.length > 1) && <label className="wide">어디 지출<select required disabled={!!e} value={f.place} onChange={(x) => setF({ ...f, place: x.target.value, files: [] })}><option value="" disabled>골라주세요</option>{hq ? cos.map((c) => <optgroup key={c.id} label={c.name}><option value={`co:${c.id}`}>{c.name} 본사</option>{stores.filter((s) => s.company_id === c.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>) : stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      <label>사용처<input required maxLength={80} placeholder="받는 곳" value={f.payee} onChange={set("payee")} /></label><label>금액(원)<input required inputMode="numeric" value={f.amount ? Number(f.amount).toLocaleString("ko-KR") : ""} onChange={(x) => setF({ ...f, amount: x.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 11) })} /></label>
      {f.pay_by === "transfer" && <label className="wide">입금 계좌<input required maxLength={100} autoComplete="off" placeholder="은행과 계좌번호, 예금주" value={f.account} onChange={set("account")} /></label>}
      <label>종류<select value={f.category} onChange={set("category")}>{Object.entries(SPEND_KIND).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label><label>파트<select value={f.part} onChange={set("part")}>{Object.entries(SPEND_PART).filter(([k]) => hq || k !== "hq").map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      <label className="wide">쓴 날<input type="date" required max={today()} value={f.day} onChange={set("day")} /></label>
      <label className="wide">내용<textarea rows={2} maxLength={500} placeholder="무엇을 샀나요?" value={f.memo} onChange={set("memo")} /></label>
      <Attach dir={f.place ? (isCo ? `work/${a.me.id}` : `store/${f.place}`) : ""} uid={a.me.id} list={f.files} onChange={(files) => setF((x) => ({ ...x, files }))} label="영수증 붙이기" />
      <p className="hint wide">주민등록번호는 적지 마세요. 계좌는 이 매장 관리자, 경리, 대표·팀장만 봐요.</p>
      <button className="main wide" disabled={busy}>{f.pay_by === "transfer" ? "입금 요청하기" : "올리기"}</button>{!e && <button className="wide" value="more" disabled={busy}>올리고 하나 더 쓰기</button>}
    </form></Sheet>;
}
