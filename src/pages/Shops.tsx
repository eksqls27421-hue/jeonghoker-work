import { useCallback, useEffect, useRef, useState } from "react";
import { dropVoc, loadBoards, loadLogins, loadVocPosts, saveBoard, saveVoc, say, sendPost, type Board, type SiteLogin, type Store, type VocPost } from "../api";
import { bookText, dayIn, draw, FROM, heads, hours, lunch, must, PARTS, readBookHtml, readBookText, readTrend, readVoc, sendOut, SRC, srcSum, storeIn, TAGS, tagsOf, vocSum, vocText, type Book, type Card, type Review, type Row, type Voc } from "../boards";
import { addDays, fmtDay, fmtTime, inCo, manages, nameOf, today, useApp } from "../lib";
import { Fold, Page, Sheet, useDrop } from "../ui";

type Kind = "book" | "voc";
const OBJ: Record<Kind, string> = { book: "예약을", voc: "리뷰를" }, SUB: Record<Kind, string> = { book: "예약이", voc: "리뷰가" };
const NAME: Record<Kind, string> = { book: "예약", voc: "리뷰" };
/** 볼 수 있는 지점. 본사는 담당 회사(맨 위에서 고른 회사), 매장은 자기 매장 */
export function useStores() {
  const a = useApp(), r = a.role, hq = r.side === "hq";
  return a.stores.filter((s) => s.active && (hq ? (r.see_all || a.memberCompanies.some((c) => c.member_id === a.me.id && c.company_id === s.company_id)) && inCo(a, s.company_id) : a.memberStores.some((m) => m.member_id === a.me.id && m.store_id === s.id)));
}

export function Shops({ arg }: { arg?: string }) {
  const a = useApp(), stores = useStores(), write = manages(a) || a.role.can_report, link = arg?.match(/^(book|voc)-(\d{4}-\d\d-\d\d)$/), [kind, setKind] = useState<Kind>((link?.[1] as Kind) ?? "book"), [day, setDay] = useState(link?.[2] ?? today()), [posts, setPosts] = useState<VocPost[]>([]), [logins, setLogins] = useState<SiteLogin[]>([]), [rows, setRows] = useState<Board[]>(), [bad, setBad] = useState(false), [open, setOpen] = useState<string | null>(null), [add, setAdd] = useState<{ store?: string; file?: File } | null>(null), [n, bump] = useState(0);
  useEffect(() => { let on = true; setRows(undefined); loadBoards([day], ["book", "voc"]).then((x) => { if (on) { setRows(x); setBad(false); } }, () => on && setBad(true)); return () => { on = false; }; }, [day]);
  // 알림을 누르면 그 날짜가 열린다
  useEffect(() => { const m = arg?.match(/^(book|voc)-(\d{4}-\d\d-\d\d)$/); if (m) { setKind(m[1] as Kind); setDay(m[2]); } }, [arg]);
  useEffect(() => { if (a.role.side === "hq") loadLogins().then(setLogins, () => { /* 로그인 상태는 덤이라 못 읽어도 둔다 */ }); }, [a.role.side]);
  const readPosts = useCallback(() => { loadVocPosts(day).then(setPosts, () => setPosts([])); }, [day]);
  useEffect(readPosts, [readPosts, n]);
  const again = useCallback(() => { loadBoards([day], ["book", "voc"]).then((x) => { setRows(x); setBad(false); }, () => setBad(true)); }, [day]);
  useEffect(() => { if (n) again(); }, [n, again]);
  useEffect(() => { const f = () => { if (!document.hidden) again(); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, [again]);
  const { over, drop } = useDrop((l) => setAdd({ file: l[0] }), write);
  const pick = (k: Kind) => { setKind(k); if (k === "voc" && day === today() && !rows?.some((x) => x.kind === "voc")) setDay(addDays(day, -1)); if (k === "book" && day === addDays(today(), -1)) setDay(today()); };   // 리뷰는 보통 전날 것을 본다
  const cut = logins.filter((x) => !x.ok && stores.some((s) => s.id === x.store_id)), told = (s: string) => posts.filter((p) => p.store_id === s), voices = (s: Store) => kind === "voc" && <VocPosts key={s.id + day} store={s} day={day} list={told(s.id)} onChanged={readPosts} />;
  const get = (s: string) => rows?.find((x) => x.store_id === s && x.kind === kind), have = stores.filter((s) => get(s.id)), miss = stores.filter((s) => !get(s.id)), one = stores.length === 1 ? stores[0] : null, sel = stores.find((s) => s.id === open);
  const books = kind !== "book" ? [] : have.map((s) => get(s.id)!.data as unknown as Book), vocs = kind !== "voc" ? [] : have.map((s) => vocSum(get(s.id)!.data as unknown as Voc)), tot = (k: keyof ReturnType<typeof vocSum>) => vocs.reduce((t, v) => t + v[k], 0);
  return <Page title="지점" action={<div className="btns"><button aria-label="전날" onClick={() => setDay(addDays(day, -1))}>이전</button><input type="date" aria-label="날짜" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /><button aria-label="다음 날" onClick={() => setDay(addDays(day, 1))}>다음</button></div>}>
    {cut.length > 0 && <p className="alert" role="status">{cut.map((x) => `${stores.find((s) => s.id === x.store_id)!.name} ${SITES[x.site] ?? x.site}`).join(", ")} 로그인이 필요해요. 수집 컴퓨터의 전용 크롬 창에서 다시 로그인하면 사라져요.</p>}
    <div className={over ? "dropzone over" : "dropzone"} {...drop}>
      <div className="chips" role="group" aria-label="볼 내용">{(["book", "voc"] as Kind[]).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => pick(k)}>{k === "book" ? "예약현황" : "리뷰 VOC"}</button>)}{write && <button className="add" onClick={() => setAdd({ store: one?.id })}>＋ 받은 글 넣기</button>}</div>
      {bad ? <p className="alert" role="alert">불러오지 못했어요. <button onClick={again}>다시 시도</button></p> : !rows ? <p className="empty">불러오는 중</p> : one ? <>{get(one.id) ? <Detail key={one.id + kind + day} store={one} board={get(one.id)!} write={write} onChanged={() => bump((x) => x + 1)} /> : <section className="panel"><p className="empty">{fmtDay(day)} {SUB[kind]} 아직 없어요.{write && " ‘넣기’를 누르거나 파일을 여기로 끌어다 놓으세요."}</p></section>}{voices(one)}</>
        : <>{have.length > 0 && <div className="tiles see">{kind === "book" ? <><div className="tile sky"><span>{fmtDay(day)} 예약</span><strong className="mid">{books.reduce((t, b) => t + b.rows.length, 0)}팀</strong><small>{books.reduce((t, b) => t + heads(b.rows), 0)}명 · {have.length}곳</small></div>
          <div className="tile peach"><span>꼭 챙길 손님</span><strong className="mid">{books.reduce((t, b) => t + must(b.rows).length, 0)}팀</strong><small>6인 이상 단체와 응대</small></div></>
          : <><div className="tile mint"><span>{fmtDay(day)} 리뷰</span><strong className="mid">{tot("all")}건</strong><small>네이버 {tot("naver")} · 구글 {tot("google")} · 캐치 {tot("catch")} · 배달 {tot("delivery")} · 블로그 {tot("blog")}</small></div>
          <div className="tile rose"><span>미흡</span><strong className="mid">{tot("bad")}건</strong><small>칭찬 {tot("good")}건</small></div></>}</div>}
          <section className="panel slim">{have.map((s) => <button key={s.id} className="row" onClick={() => setOpen(s.id)}><span className="rowt"><b>{s.name}</b><small>{kind === "book" ? <BookLine b={get(s.id)!.data as unknown as Book} /> : <VocLine v={get(s.id)!.data as unknown as Voc} />}</small></span>{kind === "voc" && vocSum(get(s.id)!.data as unknown as Voc).bad > 0 && <em className="tag hot">미흡 {vocSum(get(s.id)!.data as unknown as Voc).bad}</em>}{kind === "voc" && told(s.id).length > 0 && <em className="tag lilac">글 {told(s.id).length}</em>}</button>)}
            {miss.length > 0 && <Fold title="아직 없는 지점" sum={`${miss.length}곳`} open={!have.length}><div className="list">{miss.map((s) => write || kind === "voc" ? <button key={s.id} className="row" onClick={() => (kind === "voc" ? setOpen(s.id) : setAdd({ store: s.id }))}><span className="dot s0" aria-hidden="true" /><span className="rowt"><b>{s.name}</b><small>{kind === "voc" ? (told(s.id).length ? `의견·조치 ${told(s.id).length}개` : "의견 보기") : "예약 넣기"}</small></span></button> : <p key={s.id} className="row still">{s.name}</p>)}</div></Fold>}</section></>}
    </div>
    {sel && (get(sel.id) || kind === "voc") && <Sheet label={`${sel.name} ${NAME[kind]}`} onClose={() => setOpen(null)}><header className="head sm"><div><h1>{sel.name}</h1><p className="hint">{fmtDay(day)} {kind === "book" ? "예약현황" : "리뷰 VOC"}</p></div><button onClick={() => setOpen(null)}>닫기</button></header>{get(sel.id) ? <Detail store={sel} board={get(sel.id)!} write={write} onChanged={() => bump((x) => x + 1)} /> : <section className="panel"><p className="empty">{fmtDay(day)} 정리본이 아직 없어요.</p>{write && <button onClick={() => { setOpen(null); setAdd({ store: sel.id }); }}>리뷰 넣기</button>}</section>}{voices(sel)}</Sheet>}
    {add && <AddBoard kind={kind} day={day} stores={stores} {...add} onClose={() => setAdd(null)} onSaved={(d, k, s) => { setAdd(null); setKind(k); if (d !== day) setDay(d); else bump((x) => x + 1); if (!one) setOpen(s); }} />}
  </Page>;
}
const BookLine = ({ b }: { b: Book }) => <>{b.rows.length}팀 {heads(b.rows)}명 · 점심 {b.rows.filter(lunch).length} · 저녁 {b.rows.filter((r) => !lunch(r)).length}{must(b.rows).length > 0 && ` · 챙길 손님 ${must(b.rows).length}`}</>;
const VocLine = ({ v }: { v: Voc }) => { const s = vocSum(v); return <>리뷰 {s.all}건 · 블로그 {s.blog}건 · 칭찬 {s.good}건{v.reply && ` · 답글 ${v.reply[0]}/${v.reply[1]}`}</>; };

function Detail({ store, board, write, onChanged }: { store: Store; board: Board; write: boolean; onChanged: () => void }) {
  const a = useApp(), foot = <p className="hint">{nameOf(a, board.updated_by)} · {fmtTime(board.updated_at)} 저장</p>, save = (d: object) => a.quick(() => saveBoard(store.id, board.day, board.kind, d), "저장했어요.").then((ok) => { if (ok) onChanged(); });
  return board.kind === "book" ? <><BookView store={store} day={board.day} b={board.data as unknown as Book} onSave={write ? save : undefined} />{foot}</> : <><VocView store={store} day={board.day} v={board.data as unknown as Voc} onSave={write ? save : undefined} />{foot}</>;
}

/** 카톡으로 보내기, 사진으로 보내기, 어플 매장 대화방에 올리기 */
export function Out({ text, more, card, store }: { text: string; more?: [string, string]; card: () => Card; store?: string }) {
  const a = useApp(), [msg, setMsg] = useState(""), [full, setFull] = useState(false), [see, setSee] = useState(false), room = store && a.rooms.find((r) => r.kind === "store" && r.store_id === store), body = full && more ? more[1] : text;
  const go = async (f: () => Promise<string>) => { try { setMsg(await f()); } catch (e) { setMsg(say(e)); } };
  return <section className="panel out"><div className="btns"><button className="main" onClick={() => void go(() => sendOut(body))}>카톡으로 보내기</button><button onClick={() => void go(async () => { const c = card(); return sendOut(body, await draw(c), `${c.title}.png`); })}>사진으로 보내기</button>
    {room && <button onClick={() => void a.quick(() => sendPost(room.id, body.slice(0, 4000)), "매장 대화방에 올렸어요.")}>매장 대화방에 올리기</button>}</div>
    {more && <label className="check"><input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} />{more[0]}</label>}
    <button className="link left0" onClick={() => setSee(!see)}>{see ? "보낼 글 접기" : "보낼 글 미리 보기"}</button>{see && <pre className="paper">{body}</pre>}{msg && <p className="hint" role="status">{msg}</p>}</section>;
}

function BookView({ store, day, b, onSave }: { store: Store; day: string; b: Book; onSave?: (b: Book) => void }) {
  const l = b.rows, hs = hours(l), max = Math.max(...hs.map((h) => h.l.length), 1), lu = l.filter(lunch), di = l.filter((r) => !lunch(r)), big = must(l), tags = TAGS.map(([k, n]) => ({ k, n, l: l.filter((r) => tagsOf(r).includes(k)) })).filter((x) => x.l.length), [add, setAdd] = useState(false);
  const del = onSave && ((r: Row) => { if (confirm(`${r.t} ${r.n || "이 예약"}을 목록에서 뺄까요?`)) onSave({ ...b, rows: l.filter((x) => x !== r) }); });
  const card = (): Card => ({ title: `${store.name} 예약현황`, sub: `${fmtDay(day)}${b.asof ? ` · ${b.asof} 기준` : ""}`, tiles: [["전체", `${l.length}팀`, `${heads(l)}명`], ["점심 ~15시", `${lu.length}팀`, `${heads(lu)}명`], ["저녁 16시~", `${di.length}팀`, `${heads(di)}명`]], bars: hs.map((h) => [`${h.h}시`, h.l.length]),
    parts: [...(big.length ? [{ title: "꼭 챙길 손님", rows: big.map((r) => [`${r.t}  ${r.n || "이름 없음"}${r.seat ? ` (${r.seat})` : ""}${r.q ? `\n${r.q}` : ""}`, `${r.p}명`] as [string, string]) }] : []), ...(tags.length ? [{ title: "요청", rows: tags.map((x) => [x.n, `${x.l.length}팀`] as [string, string]) }] : [])] });
  return <>
    <div className="tiles three"><div className="tile sky"><span>전체</span><strong className="mid">{l.length}팀</strong><small>{heads(l)}명{b.asof && ` · ${b.asof} 기준`}</small></div><div className="tile lemon"><span>점심 ~15시</span><strong className="mid">{lu.length}팀</strong><small>{heads(lu)}명</small></div><div className="tile lilac"><span>저녁 16시~</span><strong className="mid">{di.length}팀</strong><small>{heads(di)}명</small></div></div>
    {hs.length > 0 && <section className="panel"><h2>시간대별 팀 <small className="off">{srcSum(l).map((x) => `${SRC[x.k]} ${x.n}`).join(" · ")}</small></h2><div className="hourbars" role="img" aria-label={hs.map((h) => `${h.h}시 ${h.l.length}팀`).join(", ")}>{hs.map((h) => <div key={h.h} className={h.l.length === max ? "top" : ""}><em>{h.l.length || ""}</em><i style={{ height: `${h.l.length / max * 100}px` }} /><span>{h.h}시</span></div>)}</div></section>}
    {big.length > 0 && <section className="panel"><h2>꼭 챙길 손님 <small className="off">단체 6인 이상, 응대</small></h2><Guests l={big} /></section>}
    <Out text={bookText(store.name, day, b)} card={card} store={store.id} />
    {b.cleared && <p className="hint">30일이 지나 손님 이름과 요청은 지웠고, 시간과 인원만 남아 있어요.</p>}
    {tags.length > 0 && <section className="panel slim"><h2>요청별</h2>{tags.map((x) => <Fold key={x.k} title={x.n} sum={`${x.l.length}팀 · ${x.l.slice(0, 2).map((r) => `${r.t} ${r.n ?? ""}`).join(" · ")}${x.l.length > 2 ? ` 외 ${x.l.length - 2}` : ""}`}><Guests l={x.l} /></Fold>)}</section>}
    <section className="panel slim"><h2>전체 예약</h2>{hs.filter((h) => h.l.length).map((h) => <Fold key={h.h} title={`${h.h}시`} sum={`${h.l.length}팀 ${heads(h.l)}명${h.l.length === max ? " · 가장 붐빔" : ""}`}><Guests l={h.l} onDel={del} /></Fold>)}</section>
    {onSave && (add ? <AddRow onAdd={(r) => { onSave({ ...b, rows: [...l, r].sort((x, y) => x.t.localeCompare(y.t)) }); setAdd(false); }} /> : <button className="wide" onClick={() => setAdd(true)}>예약 한 팀 더하기</button>)}
  </>;
}
const Guests = ({ l, onDel }: { l: Row[]; onDel?: (r: Row) => void }) => <ul className="guests">{l.map((r, i) => <li key={i}><b>{r.t}</b><span><b>{r.n || "손님"}</b>{r.tel && <small> *{r.tel}</small>}{r.src && r.src !== "etc" && <em className={`tag via ${r.src}`}>{SRC[r.src]}</em>}{r.q && <small className="q">{r.q}</small>}</span><span className="pp">{r.p}명{r.seat && <small>{r.seat}</small>}</span>{onDel && <button className="link" aria-label={`${r.t} ${r.n ?? ""} 빼기`} onClick={() => onDel(r)}>빼기</button>}</li>)}</ul>;
function AddRow({ onAdd }: { onAdd: (r: Row) => void }) {
  const [f, set] = useState({ t: "18:00", n: "", p: "2", src: "phone", seat: "", q: "" }), on = (k: string) => (e: { target: { value: string } }) => set({ ...f, [k]: e.target.value });
  return <form className="form panel" onSubmit={(e) => { e.preventDefault(); onAdd({ hand: true, t: f.t, p: Math.max(1, +f.p || 1), n: f.n.trim(), src: f.src as Row["src"], ...(f.seat && { seat: f.seat }), ...(f.q && { q: f.q }) }); }}><label>시간<input type="time" required value={f.t} onChange={on("t")} /></label><label>이름<input required maxLength={40} value={f.n} onChange={on("n")} /></label><label>인원<input type="number" min="1" max="300" required value={f.p} onChange={on("p")} /></label><label>경로<select value={f.src} onChange={on("src")}>{Object.entries(SRC).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label><label>자리<input maxLength={20} value={f.seat} onChange={on("seat")} /></label><label className="wide">요청<input maxLength={300} value={f.q} onChange={on("q")} /></label><button className="main wide">더하기</button></form>;
}

function VocView({ store, day, v, onSave }: { store: Store; day: string; v: Voc; onSave?: (v: Voc) => void }) {
  const s = vocSum(v), bad = v.list.filter((r) => r.bad), good = v.list.filter((r) => r.good), flip = onSave && ((r: Review, k: "bad" | "good") => onSave({ ...v, list: v.list.map((x) => (x === r ? { ...x, [k]: !x[k] } : x)) }));
  const line = (r: Review): [string] => [`[${FROM[r.src]}${r.star !== null ? ` ★${r.star}` : ""}] ${r.text || "글 없이 별점만"}${r.sin ? " (신고)" : ""}`];
  const card = (): Card => ({ title: `${store.name} 리뷰 VOC`, sub: `${fmtDay(day)} 데일리 리뷰`, tiles: [["리뷰", `${s.all}건`, `블로그 ${s.blog}건`], ["칭찬", `${s.good}건`], ["미흡", `${s.bad}건`], ...(v.reply ? [["답글", `${v.reply[0]}/${v.reply[1]}`] as [string, string]] : [])], parts: [{ title: "어디서 왔나요", rows: [["네이버", `${s.naver}건`], ["구글", `${s.google}건`], ["캐치테이블", `${s.catch}건`], ["배달앱", `${s.delivery}건`], ["블로그", `${s.blog}건`]] }, ...(bad.length ? [{ title: `미흡 ${bad.length}건`, rows: bad.map(line) }] : []), ...(good.some((r) => r.text) ? [{ title: "칭찬", rows: good.filter((r) => r.text).slice(0, 5).map(line) }] : [])] });
  return <>
    <div className="tiles three"><div className="tile mint"><span>리뷰</span><strong className="mid">{s.all}건</strong><small>블로그 {s.blog}건</small></div><div className="tile lemon"><span>칭찬</span><strong className="mid">{s.good}건</strong><small>친절·직원</small></div><div className="tile rose"><span>미흡</span><strong className="mid">{s.bad}건</strong><small>{v.reply ? `답글 ${v.reply[0]}/${v.reply[1]}` : "별점 3.5 이하, 신고"}</small></div></div>
    {v.sum?.summary && <section className="panel"><h2>정리</h2><p className="pre">{v.sum.summary}</p>{PARTS.map(([k, n]) => v.sum![k]?.length ? <Fold key={k} title={n} sum={`${v.sum![k]!.length}개`}><ul>{v.sum![k]!.map((x, i) => <li key={i}>{x}</li>)}</ul></Fold> : null)}</section>}
    {bad.length > 0 && <section className="panel"><h2 className="late">미흡 {bad.length}건</h2><Revs l={bad} flip={flip} /></section>}
    <Out text={vocText(store.name, day, v)} more={["리뷰 원문도 같이 보내기", vocText(store.name, day, v, true)]} card={card} store={store.id} />
    <section className="panel slim">{good.length > 0 && <Fold title="칭찬" sum={`${good.length}건`}><Revs l={good} flip={flip} /></Fold>}
    {(Object.keys(FROM) as Review["src"][]).map((k) => { const l = v.list.filter((r) => r.src === k); return l.length ? <Fold key={k} title={`${FROM[k]} 리뷰`} sum={`${l.length}건${l.some((r) => r.star !== null) ? ` · 평균 ★${(l.reduce((t, r) => t + (r.star ?? 0), 0) / l.filter((r) => r.star !== null).length).toFixed(1)}` : ""}`}><Revs l={l} flip={flip} /></Fold> : null; })}</section>
  </>;
}
const Revs = ({ l, flip }: { l: Review[]; flip?: (r: Review, k: "bad" | "good") => void }) => <ul className="revs">{l.map((r, i) => <li key={i}><p><b>{FROM[r.src]}{r.star !== null && ` ★ ${r.star}`}</b>{r.sin && <em className="tag hot">신고</em>}{flip && <span><button aria-pressed={!!r.good} onClick={() => flip(r, "good")}>칭찬</button><button aria-pressed={!!r.bad} onClick={() => flip(r, "bad")}>미흡</button></span>}</p><p className="pre">{r.text || <span className="off">글 없이 별점만 남겼어요</span>}</p>{r.ans && <details><summary>답글 보기</summary><p className="pre">{r.ans}</p></details>}</li>)}</ul>;

const SITES: Record<string, string> = { naver: "네이버", catch: "캐치테이블", google: "구글", delivery: "배달앱", blog: "블로그" }, POST = { voice: "의견", action: "조치" };
/** 대표·팀장과 그 매장 점주·점장이 쓰는 의견과 조치. 정리본이 없는 날에도 쓴다 */
function VocPosts({ store, day, list, onChanged }: { store: Store; day: string; list: VocPost[]; onChanged: () => void }) {
  const a = useApp(), may = a.role.see_all || (a.role.can_invite_store && a.memberStores.some((m) => m.member_id === a.me.id && m.store_id === store.id)), [kind, setKind] = useState<VocPost["kind"]>("voice"), [body, setBody] = useState(""), [edit, setEdit] = useState<number | null>(null), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); if (await a.quick(() => saveVoc(edit, store.id, day, kind, body), edit ? "고쳤어요." : "올렸어요.")) { setBody(""); setEdit(null); onChanged(); } setBusy(false); };
  return <section className="panel posts"><h2>의견과 조치 {list.length > 0 && <small className="off">{list.length}개</small>}</h2>
    {list.length ? <ul className="revs">{list.map((p) => <li key={p.id}><p><em className={`tag ${p.kind === "action" ? "mint" : "lilac"}`}>{POST[p.kind]}</em><b>{nameOf(a, p.author)}</b> <small className="off">{fmtTime(p.created_at)}{p.edited_at && " · 고침"}</small>{p.author === a.me.id && may && <span><button onClick={() => { setEdit(p.id); setKind(p.kind); setBody(p.body); }}>고치기</button><button onClick={() => { if (confirm("이 글을 지울까요?")) void a.quick(() => dropVoc(p.id), "지웠어요.").then((ok) => { if (ok) onChanged(); }); }}>지우기</button></span>}</p><p className="pre">{p.body}</p></li>)}</ul> : !may && <p className="empty">아직 글이 없어요.</p>}
    {may && <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}><div className="chips wide" role="group" aria-label="글 종류">{(["voice", "action"] as const).map((k) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{POST[k]}</button>)}</div>
      <label className="wide">{kind === "voice" ? "의견" : "조치한 일"}<textarea rows={3} required maxLength={4000} value={body} placeholder={kind === "voice" ? "리뷰를 보고 든 생각이나 부탁" : "무엇을 어떻게 바꿨는지"} onChange={(e) => setBody(e.target.value)} /></label>
      <div className="btns wide"><button className="main" disabled={busy || !body.trim()}>{edit ? "고친 글 저장" : "올리기"}</button>{edit && <button type="button" onClick={() => { setEdit(null); setBody(""); }}>취소</button>}</div></form>}</section>;
}

/** 지금 쓰는 예약현황 파일이나 리뷰 글을 그대로 넣는다. 매장과 날짜는 알아서 찾는다 */
function AddBoard({ kind: k0, day: d0, stores, store: s0, file, onClose, onSaved }: { kind: Kind; day: string; stores: Store[]; store?: string; file?: File; onClose: () => void; onSaved: (day: string, kind: Kind, store: string) => void }) {
  const a = useApp(), can = manages(a), [fix, setFix] = useState<Record<number, Review["src"]>>({}), [kind, setKind] = useState<Kind | "sales">(k0), [day, setDay] = useState(d0), [store, setStore] = useState(s0 ?? ""), [text, setText] = useState(""), [book, setBook] = useState<Book | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false), ref = useRef<HTMLInputElement>(null);
  const place = (t: string) => { const s = storeIn(t, stores), d = dayIn(t); if (s) setStore(s.id); if (d) setDay(d); };
  const read = async (f?: File) => {
    if (!f) return; setErr("");
    if (f.size > 3e6 || !/\.(html?|txt|csv)$/i.test(f.name)) { setErr("예약현황 HTML 파일이나 글 파일을 넣어주세요. 사진 속 글자는 아직 읽지 못해요."); return; }
    const t = await f.text(); if (!/<html|<!doctype/i.test(t)) { type(t, kind); return; }
    const x = readBookHtml(t); if (!x.book.rows.length) { setErr("이 파일에서 예약을 찾지 못했어요. 스케줄 성수 예약현황과 같은 모양의 파일만 읽을 수 있어요."); return; }
    setKind("book"); setBook(x.book); setText(""); place(x.head + " " + f.name);
  };
  const type = (t: string, k: Kind | "sales") => { setText(t); setBook(null); setFix({}); const kk: Kind | "sales" = can && Object.keys(readTrend(t, stores).sales).length > 1 ? "sales" : /VOC|리뷰|별점|[★⭐]/i.test(t) && !/예약/.test(t.slice(0, 60)) ? "voc" : readBookText(t).rows.length > 1 ? "book" : k; setKind(kk); place(t.slice(0, 400)); };
  useEffect(() => { void read(file); }, []);   // eslint-disable-line
  const { over, drop } = useDrop((l) => void read(l[0])), trend = kind === "sales" ? readTrend(text, stores) : null, raw = kind === "voc" && text.trim() ? readVoc(text) : null, voc = raw && { ...raw, list: raw.list.map((x, i) => (fix[i] ? { ...x, src: fix[i] } : x)) }, rows = kind === "book" ? book ?? (text.trim() ? readBookText(text) : null) : null, vs = voc && vocSum(voc), n = Object.keys(trend?.sales ?? {}).length, ready = trend ? n > 0 : !!(store && (rows?.rows.length || voc?.list.length));
  const save = async () => {
    setBusy(true); setErr("");
    if (trend) { try { const prev = addDays(day, -7); for (const [k, v] of Object.entries(trend.sales)) await saveBoard(k, day, "sales", { sales: v }); for (const [d, w] of [[day, trend.wx], [prev, trend.wy]] as const) if (Object.keys(w).length) await saveBoard(null, d, "weather", w); location.hash = `#/reports/trend-${day}`; } catch (e) { setErr(say(e)); } setBusy(false); return; }
    if (kind === "sales") return;
    try { const [was] = (await loadBoards([day], [kind])).filter((x) => x.store_id === store); if (!was || confirm(`${stores.find((s) => s.id === store)?.name} ${fmtDay(day)} ${SUB[kind]} 이미 있어요. 새 내용으로 바꿀까요?`)) { if (await a.quick(() => saveBoard(store, day, kind, (rows ?? voc)!), `${OBJ[kind]} 넣었어요.`)) onSaved(day, kind, store); } } catch (e) { setErr(say(e)); }
    setBusy(false);
  };
  return <Sheet label="넣기" onClose={onClose}><header className="head sm"><div><h1>받은 글 넣기</h1><p className="hint">카톡이나 플로우로 받은 글을 그대로 붙여넣으면 보고서로 바꿔드려요.</p></div><button onClick={onClose}>닫기</button></header>
    <div className="chips" role="group" aria-label="넣을 내용">{(["voc", "book", ...(can ? ["sales"] : [])] as (Kind | "sales")[]).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setErr(""); }}>{k === "book" ? "예약현황" : k === "voc" ? "리뷰 VOC" : "매출추이"}</button>)}</div>
    <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {kind === "book" && <div className={over ? "wide dropzone over" : "wide dropzone"} {...drop}><button type="button" onClick={() => ref.current!.click()}>예약현황 파일 고르기</button><span className="dragtip">HTML 파일을 여기로 끌어다 놓아도 돼요</span><input ref={ref} type="file" hidden accept=".html,.htm,.txt,.csv" aria-label="예약현황 파일" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void read(f); }} /></div>}
      <label className="wide">{kind === "book" ? "또는 받은 글 붙여넣기 (한 줄에 한 팀)" : "받은 글 붙여넣기"}<textarea rows={kind === "book" ? 5 : 8} value={text} placeholder={kind === "book" ? "18:30 홍길동 4명 네이버 창가 자리" : kind === "voc" ? "네이버 리뷰, 구글 리뷰처럼 제목을 두고 리뷰 사이를 한 줄 띄우면 더 잘 나눠요" : "[12/2(수) 전지점 매출추이 공유드립니다] …"} onChange={(e) => type(e.target.value, kind)} /></label>
      {kind !== "sales" && <label>지점<select required value={store} onChange={(e) => setStore(e.target.value)}><option value="">고르기</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}<label>날짜<input type="date" required value={day} onChange={(e) => setDay(e.target.value)} /></label>
      {rows && (rows.rows.length ? <p className="readout wide">예약 <b>{rows.rows.length}팀 {heads(rows.rows)}명</b>을 읽었어요. 점심 {rows.rows.filter(lunch).length}팀, 저녁 {rows.rows.filter((r) => !lunch(r)).length}팀이에요.</p> : <p className="late wide">시간과 인원이 있는 줄을 찾지 못했어요.</p>)}
      {vs && (vs.all + vs.blog ? <p className="readout wide">리뷰 <b>{vs.all}건</b>(네이버 {vs.naver}, 구글 {vs.google}, 캐치 {vs.catch}, 배달 {vs.delivery})과 블로그 {vs.blog}건을 읽었어요. 칭찬 {vs.good}건, 미흡 {vs.bad}건이에요.</p> : <p className="late wide">리뷰를 찾지 못했어요. 리뷰 글을 붙여넣어 주세요.</p>)}
      {voc && voc.list.length > 0 && <Fold title="읽은 리뷰 확인" sum="어디 리뷰인지 바꿀 수 있어요"><ul className="revs">{voc.list.map((x, i) => <li key={i}><p><select aria-label={`${i + 1}번째 리뷰 출처`} value={x.src} onChange={(e) => setFix({ ...fix, [i]: e.target.value as Review["src"] })}>{Object.entries(FROM).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>{x.star !== null && ` ★ ${x.star}`}{x.bad && " · 미흡"}{x.good && " · 칭찬"}</p><p className="pre">{x.text || "글 없이 별점만"}</p></li>)}</ul></Fold>}
      {trend && text.trim() && (n ? <p className="readout wide">매장 <b>{n}곳</b>의 매출과 날씨 {Object.keys(trend.wx).length}곳을 읽었어요. 저장하면 매출추이 보고서가 열려요.</p> : <p className="late wide">매장 이름과 매출이 있는 줄을 찾지 못했어요.</p>)}
      {err && <p className="late wide" role="alert">{err}</p>}<button className="main wide" disabled={!ready || busy}>{busy ? "저장하는 중" : "저장"}</button></form></Sheet>;
}
