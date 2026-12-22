import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { loadDetail, markRead, patchTask, removeTask, saveTask, send, uploadDesign, type Channel, type Detail, type Task } from "../api";
import { addDays, canMove, CHANNEL, channelsOf, COST, fmtDay, fmtTime, isLate, KIND, manages, myCompanies, nameOf, place, PRIORITY, STATUS, today, useApp, won } from "../lib";
import { Fold, Picture, Sheet, Tag, useDrop } from "../ui";
import { PayAction } from "./More";

export function TaskSheet({ t, onClose, onEdit }: { t: Task; onClose: () => void; onEdit: (d: Detail) => void }) {
  const a = useApp(), r = a.role, [d, setD] = useState<Detail>(), [bad, setBad] = useState(false), stamp = `${t.id}|${t.last_at}|${t.versions}|${t.status}`;
  const load = useCallback(() => loadDetail(t.id).then((x) => { setD(x); setBad(false); }, () => setBad(true)), [t.id]);
  useEffect(() => { void load(); }, [load, stamp]);
  const chans = channelsOf(a, t), judge = manages(a), store = r.side === "store";
  return (
    <Sheet label={t.title} onClose={onClose}>
      <header className="head sm"><div><Tag t={t} />{t.priority > 0 && <em className={`tag ${t.priority === 2 ? "hot" : ""}`}>{PRIORITY[t.priority]}</em>}<em className={`tag t${t.status}`}>{STATUS[t.status]}</em><h1>{t.title}</h1></div><button onClick={onClose}>닫기</button></header>
      <p className="sumline">{place(a, t)} · <span className={isLate(t) ? "late" : ""}>마감 {fmtDay(t.due)}</span>{t.visit_at && ` · 촬영·방문 ${fmtTime(t.visit_at)}`}</p>
      {canMove(a, t) && <div className="seg four" role="group" aria-label="진행 상태">{STATUS.map((s, i) => <button key={s} aria-pressed={t.status === i} disabled={!judge && (i === 3 || t.status === 3)} onClick={() => a.run(() => patchTask(t.id, { status: i }), `‘${s}’로 바꿨어요.`)}>{s}</button>)}</div>}
      {bad && <p className="empty">자세한 내용을 불러오지 못했어요. <button onClick={() => void load()}>다시 시도</button></p>}
      {!d && !bad && <p className="empty">불러오는 중</p>}
      {d && <>
        <Fold title="기본 내용" sum={t.assignee ? `${nameOf(a, t.assignee)} 담당` : "담당 미정"}>
          <dl><dt>담당</dt><dd>{nameOf(a, t.assignee)}{!t.assignee && r.see_design && <button onClick={() => a.run(() => patchTask(t.id, { assignee: a.me.id, status: 1 }), "내 작업으로 가져왔어요.")}>내가 할게요</button>}</dd><dt>요청한 사람</dt><dd>{nameOf(a, t.created_by)}</dd>{r.can_memo && <><dt>내부 메모</dt><dd className="pre">{d.memo || "없음"}</dd></>}</dl>
          {judge && <>{t.store_id && <label className="ck"><input type="checkbox" checked={t.shared} onChange={(e) => a.run(() => patchTask(t.id, { shared: e.target.checked }), t.shared ? "매장에 숨겼어요." : "이제 매장에도 보여요.")} />매장에 공개</label>}
            <div className="btns"><button onClick={() => onEdit(d)}>내용 수정</button>{r.see_all && <Remove t={t} onDone={onClose} />}</div></>}
        </Fold>
        {t.kind === "design" && r.can_art && <Art t={t} d={d} judge={judge} />}
        {t.amount !== null && <Fold title="비용" sum={`${won(t.amount)} · ${COST[t.cost_status!]}`}><dl><dt>받는 곳</dt><dd>{t.payee || "미정"}</dd></dl><div className="btns"><PayAction t={t} /></div></Fold>}
        {chans.length > 0 && <Talk t={t} d={d} chans={chans} reload={load} open={t.unread > 0 || store} />}
      </>}
    </Sheet>
  );
}

function Remove({ t, onDone }: { t: Task; onDone: () => void }) {
  const a = useApp(), [sure, set] = useState(false);
  return sure ? <><button className="danger" onClick={async () => { if (await a.run(() => removeTask(t.id), "업무를 지웠어요.")) onDone(); }}>대화까지 모두 지우기</button><button onClick={() => set(false)}>취소</button></> : <button onClick={() => set(true)}>지우기</button>;
}

function Art({ t, d, judge }: { t: Task; d: Detail; judge: boolean }) {
  const a = useApp(), file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [v, ...old] = d.versions, b = d.brief, may = a.role.can_draw && t.status < 3;
  const put = async (f: File) => { setBusy(true); await a.run(() => uploadDesign(t.id, f), "시안을 올렸어요. 확인 대기로 바뀌었어요."); setBusy(false); }, { over, drop } = useDrop((l) => { if (!busy) void put(l[0]); }, may);
  return (
    <div className={over ? "dropzone over" : "dropzone"} {...drop}><Fold title="디자인" sum={v ? `${v.no}차 시안 · ${fmtTime(v.created_at)}` : "아직 시안 없음"} open={t.status === 2}>
      {v && <Picture path={v.path} alt={`${v.no}차 시안`} big />}
      <dl><dt>쓰는 곳</dt><dd>{b?.used_for || "미정"}</dd><dt>크기</dt><dd>{b?.size || "미정"}</dd><dt>들어갈 문구</dt><dd className="pre">{b?.copy || "미정"}</dd></dl>
      <div className="btns">{judge && t.status === 2 && <><button className="main" onClick={() => a.run(() => patchTask(t.id, { status: 3 }), "시안을 확정했어요.")}>이 시안으로 확정</button><button onClick={() => a.run(() => patchTask(t.id, { status: 1 }), "작업 중으로 돌렸어요. 대화에 고칠 점을 남겨주세요.")}>수정 요청</button></>}
        {may && <><button disabled={busy} onClick={() => file.current!.click()}>{busy ? "올리는 중" : "시안 올리기"}</button><input ref={file} type="file" accept="image/*" hidden aria-label="시안 이미지" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void put(f); }} /><span className="dragtip">시안을 여기로 끌어다 놓아도 돼요</span></>}</div>
      {old.length > 0 && <Fold title="이전 시안" sum={`${old.length}개`}>{old.map((x) => <figure key={x.id}><Picture path={x.path} alt={`${x.no}차 시안`} big /><figcaption>{x.no}차 · {nameOf(a, x.uploaded_by)} · {fmtTime(x.created_at)}</figcaption></figure>)}</Fold>}
    </Fold></div>
  );
}

const drafts = new Map<string, string>();
function Talk({ t, d, chans, reload, open }: { t: Task; d: Detail; chans: Channel[]; reload: () => Promise<void>; open: boolean }) {
  const last = d.messages.at(-1), a = useApp();
  return <Fold title="대화" open={open} sum={last ? `${nameOf(a, last.author)}: ${last.body}` : "아직 없음"}><TalkBody t={t} d={d} chans={chans} reload={reload} /></Fold>;
}
function TalkBody({ t, d, chans, reload }: { t: Task; d: Detail; chans: Channel[]; reload: () => Promise<void> }) {
  const a = useApp(), [pick, setPick] = useState<Channel>(d.messages.filter((m) => m.author !== a.me.id).at(-1)?.channel ?? chans[0]), ch = chans.includes(pick) ? pick : chans[0], key = `${t.id}${ch}`;
  const [text, setText] = useState(drafts.get(key) ?? ""), list = d.messages.filter((m) => m.channel === ch), end = useRef<HTMLDivElement>(null), n = d.messages.length, { reload: refresh } = a;
  useEffect(() => { setText(drafts.get(key) ?? ""); }, [key]);
  useEffect(() => { if (t.unread) markRead(t.id).then(refresh, () => {}); }, [t.id, t.unread, refresh]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [n, ch]);
  const put = (v: string) => { setText(v); drafts.set(key, v); };
  return <>
    <div className="chips" role="group" aria-label="대화 상대">{chans.map((c) => <button key={c} aria-pressed={c === ch} onClick={() => setPick(c)}>{CHANNEL[c].name}</button>)}</div>
    <p className="hint">보는 사람: {CHANNEL[ch].who}</p>
    <div className="msgs">{list.map((m) => <div key={m.id} className={m.author === a.me.id ? "msg me" : "msg"}><small>{nameOf(a, m.author)} · {fmtTime(m.created_at)}</small><p>{m.body}</p></div>)}{!list.length && <p className="empty">첫 메시지를 남겨보세요.</p>}<div ref={end} /></div>
    <form className="say" onSubmit={async (e) => { e.preventDefault(); const x = text.trim(); if (x && await a.run(() => send(t.id, ch, x))) { put(""); await reload(); } }}><textarea rows={2} maxLength={4000} aria-label="메시지" placeholder={`${CHANNEL[ch].name} 메시지`} value={text} onChange={(e) => put(e.target.value)} /><button className="main" disabled={!text.trim()}>보내기</button></form>
  </>;
}

export function TaskForm({ t, d, onClose }: { t?: Partial<Task>; d?: Detail; onClose: () => void }) {
  const a = useApp(), r = a.role, store = r.side === "store", edit = !!t?.id, cos = r.see_all ? a.companies : myCompanies(a);
  const myStores = store ? a.stores : a.stores.filter((s) => (s.active || s.id === t?.store_id) && cos.some((c) => c.id === s.company_id));
  const staff = a.members.filter((m) => { const x = a.roles.find((y) => y.id === m.role_id)!; return m.active && x.side === "hq" && !x.see_paid; });
  const kinds = r.see_design ? ["design"] : store ? ["design", "trial", "ad", "etc"] : Object.keys(KIND);
  const [f, setF] = useState({
    title: t?.title ?? "", kind: t?.kind ?? kinds[0], place: t?.store_id ?? (t?.company_id ? `co:${t.company_id}` : store ? myStores[0]?.id ?? "" : ""), client: t?.client ?? "", due: edit ? t?.due ?? "" : addDays(today(), 3), assignee: edit ? t?.assignee ?? "" : store ? "" : a.me.id,
    priority: t?.priority ?? 0, visit: t?.visit_at ? new Date(t.visit_at).toLocaleString("sv-SE", { timeZone: "Asia/Seoul" }).slice(0, 16).replace(" ", "T") : "", shared: t?.shared ?? false, memo: d?.memo ?? "", message: "",
    used_for: d?.brief?.used_for ?? "", size: d?.brief?.size ?? "", copy: d?.brief?.copy ?? "", amount: t?.amount ? String(t.amount) : "", payee: t?.payee ?? "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }), isCo = f.place.startsWith("co:"), company = isCo ? f.place.slice(3) : a.stores.find((s) => s.id === f.place)?.company_id, paid = t?.cost_status === 2;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const p: Record<string, unknown> = { ...(edit && { id: t!.id }), company_id: company, store_id: isCo ? null : f.place, client: isCo ? f.client.trim() : "", kind: f.kind, title: f.title.trim(), due: f.due || null };
    if (f.kind === "design") p.brief = { used_for: f.used_for, size: f.size, copy: f.copy };
    if (store) p.message = f.message.trim();
    else {
      Object.assign(p, { assignee: f.assignee || null, priority: Number(f.priority), visit_at: f.visit ? f.visit + ":00+09:00" : null, shared: !isCo && f.shared, memo: f.memo });
      if (manages(a) && !paid) p.cost = Number(f.amount) > 0 ? { amount: Number(f.amount), payee: f.payee.trim() } : null;
    }
    let id = 0;
    if (await a.run(async () => { id = await saveTask(p); }, edit ? "저장했어요." : store ? "본사에 요청을 보냈어요." : "업무를 추가했어요.")) { onClose(); a.open(id); }
  };
  return (
    <Sheet label="업무" onClose={onClose}><header className="head sm"><h1>{edit ? "내용 수정" : store ? "본사에 요청하기" : "업무 추가"}</h1><button onClick={onClose}>닫기</button></header>
      <form className="form" onSubmit={submit}>
        <label className="wide">{store ? "무엇이 필요하세요?" : "제목"}<input required maxLength={80} value={f.title} onChange={set("title")} /></label>
        <label>종류<select disabled={edit} value={f.kind} onChange={set("kind")}>{kinds.map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</select></label>
        {(!store || myStores.length > 1) && <label>어디 업무<select required value={f.place} onChange={set("place")}><option value="" disabled>골라주세요</option>{(store ? a.companies.slice(0, 1) : cos).map((c) => store ? myStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>) : <optgroup key={c.id} label={c.name}>{myStores.filter((s) => s.company_id === c.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value={`co:${c.id}`}>{c.id === "wefun" ? "위펀 업무" : `${c.name} 공통`}</option></optgroup>)}</select></label>}
        {!store && isCo && <label>거래처<input maxLength={60} placeholder="없으면 비워두세요" value={f.client} onChange={set("client")} /></label>}
        <label>{store ? "언제까지" : "마감"}<input type="date" value={f.due} onChange={set("due")} /></label>
        {!store && <><label>담당<select value={f.assignee} onChange={set("assignee")}><option value="">담당 미정</option>{staff.map((m) => <option key={m.id} value={m.id}>{m.name} ({a.roles.find((x) => x.id === m.role_id)!.name})</option>)}</select></label>
          <label>중요도<select value={f.priority} onChange={set("priority")}>{PRIORITY.map((x, i) => <option key={x} value={i}>{x}</option>)}</select></label>
          {["influencer", "trial", "content"].includes(f.kind) && <label>촬영·방문 일시<input type="datetime-local" value={f.visit} onChange={set("visit")} /></label>}</>}
        {f.kind === "design" && <><label>쓰는 곳<input maxLength={200} placeholder="입간판, 메뉴판, 인스타그램" value={f.used_for} onChange={set("used_for")} /></label><label>크기<input maxLength={200} placeholder="600×1800mm" value={f.size} onChange={set("size")} /></label><label className="wide">들어갈 문구<textarea rows={2} maxLength={3000} value={f.copy} onChange={set("copy")} /></label></>}
        {store ? <label className="wide">자세한 내용<textarea rows={3} maxLength={4000} value={f.message} onChange={set("message")} /></label> : <label className="wide">내부 메모 (매장·경리에게 안 보임)<textarea rows={3} maxLength={5000} value={f.memo} onChange={set("memo")} /></label>}
        {!store && manages(a) && (paid ? <p className="hint wide">지급이 끝난 비용은 바꿀 수 없어요.</p> : <><label>비용(원)<input type="number" min="1" step="1" inputMode="numeric" placeholder="없으면 비워두세요" value={f.amount} onChange={set("amount")} /></label><label>받는 곳<input maxLength={80} value={f.payee} onChange={set("payee")} /></label></>)}
        {!store && !isCo && <label className="ck wide"><input type="checkbox" checked={f.shared} onChange={(e) => setF({ ...f, shared: e.target.checked })} />매장에 공개</label>}
        <button className="main wide">{edit ? "저장" : store ? "요청 보내기" : "추가하기"}</button>
      </form></Sheet>
  );
}
