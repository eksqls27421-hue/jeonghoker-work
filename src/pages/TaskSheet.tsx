import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { askShoot, loadDetail, markRead, patchTask, removeTask, loadCards, taskDoers, type Doer, saveForm, saveMemo, saveTask, send, server, stepTask, uploadDesign, say, type Channel, type Detail, type MenuItem, type Task } from "../api";
import { addDays, canMove, CHANNEL, channelsOf, COST, fmtDay, fmtTime, fromLocal, isLate, KIND, manages, myCompanies, askedOf, doerOf, nameOf, orderWord, place, PRIORITY, stampOf, stateOf, STATUS, telText, today, toLocal, useApp, whoIs, won } from "../lib";
import { Fold, Long, Notice, Picture, Sheet, Tag, useDrop } from "../ui";
import { answersOf, formOf, FORMS, itemText, MAKES, makesOf, readForm, SHORT, split, titleOf, type Answers } from "../forms";
import { storeIn } from "../boards";
import { TaskApprove } from "../approve";
import { MenuText } from "./MenuText";
import { Marks } from "../marks";
import { TaskActs } from "./Change";
import { useOrder } from "../order";
import { PayAction } from "./More";
import { ShareFinal } from "./Finals";
import { ShootPlanBox } from "./ShootPlan";
import { ClipBox, HoldClips, putHeld, type Held } from "./Clips";
import { PendingPhotos, putPending, shortOf, TaskPhotos, type Pending, type Start } from "./Photos";

export function TaskSheet({ t, onClose, onEdit }: { t: Task; onClose: () => void; onEdit: (d: Detail) => void }) {
  const a = useApp(), r = a.role, [d, setD] = useState<Detail>(), [bad, setBad] = useState(false), stamp = `${t.id}|${t.last_at}|${t.versions}|${t.status}`;
  const load = useCallback(() => loadDetail(t.id).then((x) => { setD(x); setBad(false); }, () => setBad(true)), [t.id]);
  const beat = a.tick.tasks; useEffect(() => { void load(); }, [load, stamp, beat]);
  const chans = channelsOf(a, t), judge = manages(a), store = r.side === "store";
  return (
    <Sheet label={t.title} onClose={onClose}>
      <header className="head sm"><div><Tag t={t} />{t.priority > 0 && <em className={`tag ${t.priority === 2 ? "hot" : ""}`}>{PRIORITY[t.priority]}</em>}{t.ordered && <em className="tag lilac">{orderWord(a, t)}</em>}<em className={`tag t${t.status}`}>{stateOf(t)}</em><h1>{t.title}</h1></div><button onClick={onClose}>닫기</button></header>
      <p className="sumline">{place(a, t)} · <span className={isLate(t) ? "late" : ""}>마감 {fmtDay(t.due)}</span>{t.visit_at && ` · 촬영·방문 ${fmtTime(t.visit_at)}`}</p>
      <p className="hint">{askedOf(a, t)}<br />{stampOf(t.created_at, t.edited_at)}</p>
      {canMove(a, t) && !t.ordered && !t.cancelled && <div className="seg four" role="group" aria-label="진행 상태">{STATUS.map((s, i) => <button key={s} aria-pressed={t.status === i} disabled={!judge && (i === 3 || t.status === 3)} onClick={() => a.run(() => patchTask(t.id, { status: i }), `‘${s}’로 바꿨어요.`)}>{s}</button>)}</div>}
      <TaskActs t={t} shoot={!!d?.shoot && d.shoot.state !== "shot"} />
      <TaskApprove t={t} />
      <Marks kind="task" id={t.id} author={t.created_by} priority={t.priority} />
      {bad && <p className="empty">자세한 내용을 불러오지 못했어요. <button onClick={() => void load()}>다시 시도</button></p>}
      {!d && !bad && <p className="empty">불러오는 중</p>}
      {d && <>
        {t.ordered && !t.cancelled && <Steps key={t.id + "/" + t.status} t={t} d={d} reload={load} />}
        {d.shoot && <ShootPlanBox key={d.shoot.updated_at} t={t} p={d.shoot} pics={d.photos.filter((p) => p.slot === "food").length} reload={load} />}
        <Fold title="기본 내용" sum={`담당 ${doerOf(a, t)}`}>
          <dl><dt>담당</dt><dd>{doerOf(a, t)}{!t.assignee && r.see_design && !t.ordered && <button onClick={() => a.run(() => patchTask(t.id, { assignee: a.me.id, status: 1 }), "내 작업으로 가져왔어요.")}>내가 할게요</button>}</dd><dt>요청한 사람</dt><dd>{whoIs(a, t.created_by, t.store_id)}</dd></dl>
          {judge && <>{t.store_id && <label className="ck"><input type="checkbox" checked={t.shared} onChange={(e) => a.run(() => patchTask(t.id, { shared: e.target.checked }), t.shared ? "매장에 숨겼어요." : "이제 매장에도 보여요.")} />매장에 공개</label>}
            <div className="btns"><button onClick={() => onEdit(d)}>내용 수정</button>{r.see_all && <Remove t={t} onDone={onClose} />}</div></>}
        </Fold>
        <ClipBox t={t} />
        <Memo key={"m" + t.id} id={t.id} was={d.memo} reload={load} />
        {t.kind === "design" && r.can_art && <><Art t={t} d={d} judge={judge} />{d.brief?.form.type === "menu" && <><MenuText t={t} saved={d.brief.items} reload={load} /></>}{formOf(d.brief?.form.type).photos.map((p) => <TaskPhotos key={p.slot} {...p} t={t} d={d} reload={load} />)}</>}
        {t.amount !== null && <Fold title="비용" sum={`${won(t.amount)} · ${COST[t.cost_status!]}`}><dl><dt>받는 곳</dt><dd>{t.payee || "미정"}</dd></dl><div className="btns"><PayAction t={t} /></div></Fold>}
        {!t.ordered && chans.length > 0 && <Talk t={t} d={d} chans={chans} reload={load} open={t.unread > 0 || store} />}
      </>}
    </Sheet>
  );
}

/** 업무마다 각자 적는 메모. 대표와 관리자에게도 안 보인다 */
function Memo({ id, was, reload }: { id: number; was: string; reload: () => Promise<void> }) {
  const a = useApp(), [text, setText] = useState(was), [busy, setBusy] = useState(false);
  const put = async () => { setBusy(true); if (await a.quick(() => saveMemo(id, text.trim()), "메모를 저장했어요. 나만 볼 수 있어요.")) await reload(); setBusy(false); };
  return <Fold title="내 메모" sum={was ? `나만 보여요 · ${was.split("\n")[0]}` : "나만 보여요"}><form className="form" onSubmit={(e) => { e.preventDefault(); void put(); }}><label className="wide">내 메모 <small className="off">나만 보여요. 대표와 관리자에게도 안 보여요.</small><textarea rows={3} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} /></label><button className="wide" disabled={busy || text.trim() === was}>{busy ? "저장하는 중" : "메모 저장"}</button></form></Fold>;
}

/** 지시·요청의 진행 상황. 받은 사람이 쓰면 시킨 사람에게 알림이 간다 */
function Steps({ t, d, reload }: { t: Task; d: Detail; reload: () => Promise<void> }) {
  const a = useApp(), [st, setSt] = useState(t.status), [text, setText] = useState(""), [busy, setBusy] = useState(false), [first, ...rest] = d.steps;
  const put = async () => { if (busy) return; setBusy(true); if (await a.run(() => stepTask(t.id, st, text.trim()), "진행 상황을 올렸어요.")) { setText(""); await reload(); } setBusy(false); };
  return <section className="steplog">{first && <div className="stepone"><small>{whoIs(a, first.author, t.store_id)} · {fmtTime(first.created_at)}</small><Long text={first.body} /></div>}
    <h2>진행 상황 {rest.length || ""}</h2>
    {rest.length ? <ol>{rest.map((s, i) => <li key={s.id}><small>{whoIs(a, s.author, t.store_id)} · {fmtTime(s.created_at)} {s.status !== null && s.status !== (rest[i - 1]?.status ?? 0) && <em className={`tag t${s.status}`}>{STATUS[s.status]}</em>}</small>{s.body && <Long text={s.body} />}</li>)}</ol> : <p className="empty">아직 진행 상황이 없어요.</p>}
    {!a.role.visits_only && <form className="form" onSubmit={(e) => { e.preventDefault(); void put(); }}><div className="seg four wide" role="group" aria-label="진행 상태">{STATUS.map((s, i) => <button type="button" key={s} aria-pressed={st === i} onClick={() => setSt(i)}>{s}</button>)}</div>
      <label className="wide">진행 상황<textarea rows={2} maxLength={4000} placeholder="어디까지 했는지 적어주세요" value={text} onChange={(e) => setText(e.target.value)} /></label>
      <button className="main wide" disabled={busy || (!text.trim() && st === t.status)}>{busy ? "올리는 중" : "진행 상황 올리기"}</button></form>}</section>;
}

function Remove({ t, onDone }: { t: Task; onDone: () => void }) {
  const a = useApp(), [sure, set] = useState(false);
  return sure ? <><button className="danger" onClick={async () => { if (await a.run(() => removeTask(t.id), "업무를 지웠어요.")) onDone(); }}>대화까지 모두 지우기</button><button onClick={() => set(false)}>취소</button></> : <button onClick={() => set(true)}>지우기</button>;
}

function Art({ t, d, judge }: { t: Task; d: Detail; judge: boolean }) {
  const a = useApp(), file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [v, ...old] = d.versions, form = formOf(d.brief?.form.type), ans = answersOf(d.brief), shoot = form.id === "shoot", may = a.role.can_draw && t.status < 3 && !shoot, [share, setShare] = useState(false);
  const put = async (f: File) => { setBusy(true); await a.run(() => uploadDesign(t.id, f), "시안을 올렸어요. 확인 대기로 바뀌었어요."); setBusy(false); }, { over, drop } = useDrop((l) => { if (!busy) void put(l[0]); }, may);
  return (
    <div className={over ? "dropzone over" : "dropzone"} {...drop}><Fold title={shoot ? "촬영할 것" : "디자인"} sum={v ? `${v.no}차 시안 · ${fmtTime(v.created_at)}` : shoot ? ans.what ?? "" : "아직 시안 없음"} open={t.status < 3}>
      {v && <Picture path={v.path} alt={`${v.no}차 시안`} big />}
      <h3 className="formname">{form.name}{makesOf(ans.make).map((x) => <em key={x} className="tag">{x}</em>)}</h3>
      <dl><dt>매장명</dt><dd>{place(a, t)}</dd>{form.fields.filter((q) => !q.optional || ans[q.k]).map((q) => <div key={q.k} className="dlrow"><dt>{q.name}</dt><dd>{ans[q.k] ? <Long text={ans[q.k]} /> : "미정"}</dd></div>)}{ans.by && <><dt>요청한 사람</dt><dd>{ans.by}</dd></>}{ans.tel && <><dt>연락처</dt><dd><a href={`tel:${ans.tel.replace(/[^\d+]/g, "")}`}>{ans.tel}</a></dd></>}{d.brief?.items.length ? <><dt>메뉴별</dt><dd>{d.brief.items.map((m, i) => <p key={i}>{itemText(m)}</p>)}</dd></> : null}</dl>
      <div className="btns">{judge && t.status === 2 && <><button className="main" onClick={() => a.run(() => patchTask(t.id, { status: 3 }), "시안을 확정했어요.")}>이 시안으로 확정</button><button onClick={() => a.run(() => patchTask(t.id, { status: 1 }), "작업 중으로 돌렸어요. 대화에 고칠 점을 남겨주세요.")}>수정 요청</button></>}
        {may && <><button disabled={busy} onClick={() => file.current!.click()}>{busy ? "올리는 중" : "시안 올리기"}</button><input ref={file} type="file" accept="image/*" hidden aria-label="시안 이미지" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void put(f); }} /><span className="dragtip">시안을 여기로 끌어다 놓아도 돼요</span></>}{a.role.can_draw && v && t.store_id && !shoot && <button onClick={() => setShare(true)}>완성 이미지로 공유</button>}</div>{share && <ShareFinal from={t} make={makesOf(ans.make)[0]} onClose={() => setShare(false)} onDone={(id) => { a.open(0); location.hash = `#/design/f${id}`; }} />}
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
  const put = (v: string) => { setText(v); drafts.set(key, v); }, box = useRef<HTMLTextAreaElement>(null), order = useOrder({ store: t.store_id, company: t.company_id });
  const say = async () => { const x = text.trim(); if (x && await a.run(() => send(t.id, ch, x))) { put(""); await reload(); } };
  return <>
    <div className="chips" role="group" aria-label="대화 상대">{chans.map((c) => <button key={c} aria-pressed={c === ch} onClick={() => setPick(c)}>{CHANNEL[c].name}</button>)}</div>
    <p className="hint">보는 사람: {CHANNEL[ch].who}. 보내면 {{ in: "담당자, 요청한 사람, 이 대화에 쓴 사람", st: "담당자, 요청한 사람, 매장 사람", pay: "담당자, 요청한 사람, 경리" }[ch]}에게 알림이 가요.</p>
    <div className="msgs">{list.map((m) => <div key={m.id} className={m.author === a.me.id ? "msg me" : "msg"}><small>{nameOf(a, m.author)} · {fmtTime(m.created_at)}</small><p>{m.body}</p></div>)}{!list.length && <p className="empty">첫 메시지를 남겨보세요.</p>}<div ref={end} /></div>
    <form className="say" onSubmit={(e) => { e.preventDefault(); if (!order.ask(text, say)) void say(); }}>{order.tip(text, put, box)}<textarea ref={box} rows={2} maxLength={4000} aria-label="메시지" placeholder={`${CHANNEL[ch].name} 메시지`} value={text} onChange={(e) => put(e.target.value)} /><button className="main" disabled={!text.trim()}>보내기</button></form>{order.sheet}
  </>;
}

type Row = Omit<MenuItem, "price"> & { price: string };
/** 메뉴판이나 주문기에 옮기기 쉽게 이름, 가격, 재료를 따로 적는 칸 (선택) */
function Items({ list, onChange }: { list: Row[]; onChange: (l: Row[]) => void }) {
  const put = (i: number, k: "name" | "price" | "ing") => (e: { target: { value: string } }) => onChange(list.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)));
  return <div className="wide items">{list.map((m, i) => <div key={i} className="item"><input aria-label={`메뉴 이름 ${i + 1}`} placeholder="메뉴 이름" maxLength={60} value={m.name} onChange={put(i, "name")} /><input aria-label={`가격 ${i + 1}`} placeholder="가격" inputMode="numeric" maxLength={12} value={m.price} onChange={put(i, "price")} /><input aria-label={`재료 ${i + 1}`} placeholder="들어가는 재료 (설명 만들 때 써요)" maxLength={400} value={m.ing} onChange={put(i, "ing")} /><button type="button" aria-label={`메뉴 ${i + 1} 빼기`} onClick={() => onChange(list.filter((_, j) => j !== i))}>빼기</button></div>)}
    {list.length < 40 && <button type="button" onClick={() => onChange([...list, { name: "", price: "", ing: "", desc: "" }])}>{list.length ? "메뉴 더하기" : "메뉴별로 나눠 적기 (선택)"}</button>}</div>;
}

export function TaskForm({ t, d, start, onClose }: { t?: Partial<Task>; d?: Detail; start?: Start; onClose: () => void }) {
  const a = useApp(), r = a.role, store = r.side === "store", edit = !!t?.id, cos = r.see_all ? a.companies : myCompanies(a);
  const myStores = store ? a.stores : a.stores.filter((s) => (s.active || s.id === t?.store_id) && cos.some((c) => c.id === s.company_id));
  const [doers, setDoers] = useState<Doer[]>([]);
  useEffect(() => { let on = true; taskDoers().then((l) => on && setDoers(l), () => { /* 못 읽으면 담당 미정으로 보낸다 */ }); return () => { on = false; }; }, []);
  const kinds = r.see_design ? ["design"] : store ? ["design", "trial", "ad", "etc"] : Object.keys(KIND);
  const [f, setF] = useState({
    title: t?.title ?? "", kind: t?.kind ?? kinds[0], place: t?.store_id ?? (t?.company_id ? `co:${t.company_id}` : store ? myStores[0]?.id ?? "" : ""), client: t?.client ?? "", due: t?.due ?? (edit ? "" : addDays(today(), 3)), assignee: edit ? t?.assignee ?? "" : store || (start?.form === "shoot" && !r.see_design) ? "" : a.me.id,
    priority: t?.priority ?? 0, visit: t?.visit_at ? toLocal(t.visit_at) : "", shared: t?.shared ?? start?.form === "shoot", memo: d?.memo ?? "", message: "",
    amount: t?.amount ? String(t.amount) : "", payee: t?.payee ?? "",
  });
  const [fid, setFid] = useState(formOf(d?.brief?.form.type ?? start?.form).id), [when, setWhen] = useState(() => `${addDays(today(), 3)}T14:00`), [ask, setAsk] = useState<Answers>(() => (edit ? answersOf(d?.brief) : { by: whoIs(a, a.me.id, t?.store_id ?? (store ? a.stores[0]?.id : null) ?? null) })), [paste, setPaste] = useState<string | null>(null), form = formOf(fid), design = f.kind === "design", shoot = design && fid === "shoot", [pics, setPics] = useState<Pending[]>(() => (start?.files ?? []).map((file) => ({ slot: "food", file, url: URL.createObjectURL(file), caption: start!.menu ?? "", menu: 1 }))), [items, setItems] = useState<Row[]>((d?.brief?.items ?? []).map((m) => ({ ...m, price: m.price === null ? "" : m.price.toLocaleString("ko-KR") }))), [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }), isCo = f.place.startsWith("co:"), company = isCo ? f.place.slice(3) : a.stores.find((s) => s.id === f.place)?.company_id, paid = t?.cost_status === 2;
  // 이 회사를 맡은 사람만 고를 수 있다. 회사를 바꿔 맞지 않게 되면 담당 미정으로 돌아간다
  const staff = a.members.filter((m) => m.active && (m.id === t?.assignee || doers.some((x) => x.member_id === m.id && (!company || x.companies.includes(company))))), doer = staff.some((m) => m.id === f.assignee) || !doers.length ? f.assignee : "";
  const put = (k: string) => (e: { target: { value: string } }) => setAsk({ ...ask, [k]: e.target.value });
  // 메뉴 변경은 매장이 설명을 확인해야 하므로 처음부터 매장에 공개로 둔다
  const pickForm = (id: typeof fid) => { setFid(id); if (!edit) setF((x) => ({ ...x, shared: id === "menu" || id === "shoot", ...(id === "shoot" && !store && !r.see_design && x.assignee === a.me.id && { assignee: "" }) })); };
  const fill = () => {
    const x = readForm(paste ?? ""); if (!x) return void a.quick(async () => { throw new Error("양식 항목을 찾지 못했어요. ‘구분:’처럼 항목 이름이 있는 글을 붙여넣어 주세요."); });
    const shop = x.shop && storeIn(x.shop, myStores); pickForm(x.id); setAsk({ ...ask, ...x.v }); if (shop && !edit) setF((y) => ({ ...y, place: shop.id })); setPaste(null);
    void a.quick(async () => {}, `‘${formOf(x.id).name}’ 칸을 채웠어요. 확인해 주세요.`);
  };
  const [held, setHeld] = useState<Held>({ files: [], links: [] }), clip = !edit && server.clip;
  const [warn, setWarn] = useState(""), [more, setMore] = useState(edit), brief = !more, shown = (k: string) => !brief || SHORT.includes(k);
  // 연락처는 내 정보에 적어둔 것으로 채운다. 고칠 수 있다
  const uid = a.me.id;
  useEffect(() => { if (edit || !design) return; let on = true; loadCards().then((l) => { const tel = telText(l.find((c) => c.member_id === uid)?.phone ?? ""); if (on && tel) setAsk((x) => ({ ...x, tel: x.tel ?? tel })); }, () => { /* 못 읽으면 직접 적는다 */ }); return () => { on = false; }; }, [edit, design, uid]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const short = design && !edit && form.photos.some((x) => x.slot === "food" && !x.after) ? shortOf(pics) : ""; if (short) return setWarn(short);
    const p: Record<string, unknown> = { ...(edit && { id: t!.id }), company_id: company, store_id: isCo ? null : f.place, client: isCo ? f.client.trim() : "", kind: f.kind, title: (f.title.trim() || titleOf(fid, ask, pics.find((x) => x.slot === "food")?.caption || items[0]?.name)).slice(0, 80), due: (!shoot && f.due) || null };
    const parts = split(fid, ask);
    if (design) p.brief = parts.brief;
    if (store) { p.message = f.message.trim(); if (design && doer) p.assignee = doer; }
    else {
      Object.assign(p, { assignee: doer || null, priority: Number(f.priority), visit_at: f.visit ? fromLocal(f.visit) : null, shared: !isCo && f.shared, ...(!edit && f.memo.trim() && { memo: f.memo }) });
      if (manages(a) && !paid) p.cost = Number(f.amount) > 0 ? { amount: Number(f.amount), payee: f.payee.trim() } : null;
    }
    let id = 0, miss = "";
    setBusy(true);
    const done = await a.run(async () => {
      id = await saveTask(p); const lost = clip ? await putHeld(id, a.me.id, held) : ""; miss = lost;
      if (!design) return;
      await saveForm(id, parts.form, fid === "menu" ? items.filter((m) => m.name.trim()).map((m) => ({ ...m, name: m.name.trim(), price: m.price.replace(/\D/g, "") ? Number(m.price.replace(/\D/g, "")) : null, ing: m.ing.trim() })) : []).catch(() => { miss = "저장했지만 양식 일부가 빠졌어요. ‘내용 수정’에서 다시 적어주세요."; });
      if (shoot && !edit) await askShoot(id, fromLocal(when)).catch((e) => { miss = `요청은 보냈지만 날짜가 빠졌어요. (${say(e)})`; });
      miss = (await putPending(id, a.me.id, pics.filter((x) => form.photos.some((y) => y.slot === x.slot)))) || miss || lost;
    }, edit ? "저장했어요." : store ? "본사에 요청을 보냈어요." : "업무를 추가했어요.");
    setBusy(false);
    if (done) { start?.then?.(); onClose(); a.open(id); if (miss) await a.quick(async () => { throw new Error(miss); }); }
  };
  return (
    <Sheet label="업무" onClose={onClose}><header className="head sm"><h1>{edit ? "내용 수정" : store ? "본사에 요청하기" : "업무 추가"}</h1><button onClick={onClose}>닫기</button></header>
      <form className="form" onSubmit={submit}>
        <label className="wide">{store ? "무엇이 필요하세요?" : "제목"}<input required={!design} maxLength={80} placeholder={design ? "비워두면 양식 내용으로 정해요" : ""} value={f.title} onChange={set("title")} /></label>
        <label>종류<select disabled={edit} value={f.kind} onChange={set("kind")}>{kinds.map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</select></label>
        {(!store || myStores.length > 1) && <label>어디 업무<select required value={f.place} onChange={set("place")}><option value="" disabled>골라주세요</option>{(store ? a.companies.slice(0, 1) : cos).map((c) => store ? myStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>) : <optgroup key={c.id} label={c.name}>{myStores.filter((s) => s.company_id === c.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value={`co:${c.id}`}>{c.id === "wefun" ? "위펀 업무" : `${c.name} 공통`}</option></optgroup>)}</select></label>}
        {!store && isCo && <label>거래처<input maxLength={60} placeholder="없으면 비워두세요" value={f.client} onChange={set("client")} /></label>}
        {shoot ? !edit && <label>원하는 날짜·시간<input required type="datetime-local" min={`${today()}T00:00`} value={when} onChange={(e) => setWhen(e.target.value)} /></label> : <label>{store ? "언제까지" : "마감"}<input type="date" value={f.due} onChange={set("due")} /></label>}
        {!store && <><label>담당<select value={doer} onChange={set("assignee")}><option value="">담당 미정</option>{staff.map((m) => <option key={m.id} value={m.id}>{m.name} ({a.roles.find((x) => x.id === m.role_id)!.name})</option>)}</select></label>
          {more && <label>중요도<select value={f.priority} onChange={set("priority")}>{PRIORITY.map((x, i) => <option key={x} value={i}>{x}</option>)}</select></label>}
          {["influencer", "trial", "content"].includes(f.kind) && <label>촬영·방문 일시<input type="datetime-local" value={f.visit} onChange={set("visit")} /></label>}</>}
        {store && design && staff.length > 1 && <label>디자이너<select value={doer} onChange={set("assignee")}><option value="">아무나 괜찮아요</option>{staff.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
        {design && <>
          <div className="wide chips" role="group" aria-label="양식">{FORMS.filter((x) => !edit || (shoot ? x.id === "shoot" : x.id !== "shoot")).map((x) => <button type="button" key={x.id} aria-pressed={x.id === fid} onClick={() => pickForm(x.id)}>{x.name}</button>)}<button type="button" aria-expanded={paste !== null} onClick={() => setPaste(paste === null ? "" : null)}>＋ 받은 양식 붙여넣기</button></div>
          {paste !== null && <div className="wide pastebox"><textarea rows={6} aria-label="받은 양식" placeholder="카톡으로 받은 양식 글을 그대로 붙여넣으세요" value={paste} onChange={(e) => setPaste(e.target.value)} /><button type="button" className="main" disabled={!paste.trim()} onClick={fill}>칸에 채우기</button></div>}
          {fid !== "hire" && <Makes name={shoot ? "쓸 곳" : undefined} value={ask.make} onChange={(make) => setAsk({ ...ask, make })} />}
          {form.fields.filter((q) => shown(q.k)).map((q) => <label key={q.k} className={q.long ? "wide" : ""}>{q.name}{q.optional && " (선택)"}{q.pick ? <select value={ask[q.k] ?? ""} onChange={put(q.k)}><option value="">골라주세요</option>{q.pick.map((x) => <option key={x}>{x}</option>)}</select> : q.long ? <textarea rows={2} maxLength={3000} placeholder={q.hint} value={ask[q.k] ?? ""} onChange={put(q.k)} /> : <input maxLength={200} placeholder={q.hint} value={ask[q.k] ?? ""} onChange={put(q.k)} />}</label>)}
          {fid === "menu" && <Items list={items} onChange={setItems} />}
          {!edit && form.photos.filter((x) => !x.after && (shoot || !brief || !x.optional)).map((x) => <PendingPhotos key={x.slot} slot={x.slot} name={x.name + (x.optional ? " (선택)" : "")} all={pics} names={fid === "menu" ? items.map((m) => m.name) : undefined} onChange={setPics} />)}
          {brief ? <p className="hint wide">{[ask.by, ask.tel].filter(Boolean).join(" · ")}{ask.by || ask.tel ? "도 같이 보내요. 이 요청을 보는 사람에게 보여요." : ""}</p> : <fieldset className="auto"><legend>자동으로 채웠어요. 고쳐도 돼요</legend><p className="hint">{[isCo ? "" : a.stores.find((s) => s.id === f.place)?.name, `${fmtDay(today())} 요청`].filter(Boolean).join(" · ")}</p>
            <div className="form"><label>요청한 사람<input maxLength={60} value={ask.by ?? ""} onChange={put("by")} /></label><label>연락처 <small className="off">이 요청을 보는 사람에게 보여요</small><input type="tel" maxLength={30} value={ask.tel ?? ""} onChange={put("tel")} /></label></div></fieldset>}</>}
        {shoot && <p className="hint wide">디자이너가 날짜를 확인하거나 다른 날짜를 제안해요. 정해지면 달력에 들어가고 전날과 당일에 알림이 가요.</p>}
        {store ? !(design && brief) && !shoot && <label className="wide">자세한 내용<textarea rows={3} maxLength={4000} value={f.message} onChange={set("message")} /></label> : !edit && more && <label className="wide"><span>내 메모 <small className="off">나만 보여요</small></span><textarea rows={3} maxLength={5000} value={f.memo} onChange={set("memo")} /></label>}
        {!store && more && manages(a) && (paid ? <p className="hint wide">지급이 끝난 비용은 바꿀 수 없어요.</p> : <><label>비용(원)<input type="number" min="1" step="1" inputMode="numeric" placeholder="없으면 비워두세요" value={f.amount} onChange={set("amount")} /></label><label>받는 곳<input maxLength={80} value={f.payee} onChange={set("payee")} /></label></>)}
        {!store && more && !isCo && <label className="ck wide"><input type="checkbox" checked={f.shared} onChange={(e) => setF({ ...f, shared: e.target.checked })} />매장에 공개</label>}
        {clip && (!design || more) && <HoldClips v={held} onChange={setHeld} />}
        {brief && (!store || (design && form.fields.some((q) => !shown(q.k)))) && <button type="button" className="link wide left0" onClick={() => setMore(true)}>{store || r.see_design ? "더 자세히 적기 (선택)" : "더 적기: 중요도, 메모, 비용, 매장 공개 (선택)"}</button>}
        <button className="main wide" disabled={busy}>{busy ? (pics.length + held.files.length ? "사진 올리는 중" : "저장하는 중") : edit ? "저장" : store ? "요청 보내기" : "추가하기"}</button>
      </form>{warn && <Notice title="아직 저장할 수 없어요" text={warn} acts={[["사진 더 넣기", () => setWarn("")]]} />}</Sheet>
  );
}

/** 제작물 종류. 여러 개 고를 수 있고, 목록에 없으면 직접 적는다 */
function Makes({ name = "제작물 종류", value, onChange }: { name?: string; value?: string; onChange: (v: string) => void }) {
  const l = makesOf(value), etc = l.filter((x) => !MAKES.includes(x)).join(" "), [open, setOpen] = useState(false), on = open || !!etc;
  const put = (known: string[], other: string) => onChange([...MAKES.filter((x) => known.includes(x)), other].filter(Boolean).join(", "));
  return <fieldset className="makes"><legend>{name} (여러 개 가능)</legend><div className="chips">{MAKES.map((x) => <button type="button" key={x} aria-pressed={l.includes(x)} onClick={() => put(l.includes(x) ? l.filter((y) => y !== x) : [...l, x], etc)}>{x}</button>)}<button type="button" aria-pressed={on} onClick={() => { setOpen(!on); if (on) put(l, ""); }}>기타</button></div>
    {on && <Other value={etc} onChange={(v) => put(l, v)} />}</fieldset>;
}
function Other({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [v, setV] = useState(value);
  return <input aria-label="기타 제작물" placeholder="예: 쿠폰, 명함" maxLength={40} value={v} onChange={(e) => { setV(e.target.value); onChange(e.target.value.replace(/,/g, " ").trim()); }} />;
}
