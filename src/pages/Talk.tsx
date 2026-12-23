import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type MouseEvent, type PointerEvent } from "react";
import { addToRoom, downloadUrl, dropFolder, editPost, findPosts, imageUrl, leaveRoom, loadBetween, loadPosts, loadSeats, muteRoom, react, readRoom, removeRoom, renameRoom, roomFiles, saveFolder, say as why, sendPost, setRoomPref, unsend, uploadFile, type Folder, type Post, type Quote, type Room, type Seat } from "../api";
import { dayKey, fmtDay, fmtTime, hm, nameOf, roleOf, roomName, roomWho, storeCo, useApp } from "../lib";
import { FileLink, Fold, Long, Picture, Sheet, useDrop } from "../ui";
import { PeoplePick } from "./Rooms";

import { EMOJI } from "../marks";
import { useOrder } from "../order";
const gist = (q: Quote) => (q.deleted ? "지운 메시지" : q.body.replace(/\s+/g, " ").slice(0, 80) || (q.is_image ? "사진" : q.file_name ?? "파일"));
const tint = (id: string) => `f${[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % 5}`;
/** 이 글을 볼 수 있는 사람 가운데 읽은 사람과 아직 안 읽은 사람 */
const readers = (p: Post, seats: Seat[]) => {
  const l = seats.filter((s) => s.member_id !== p.author && s.since <= p.created_at), did = (s: Seat) => !!s.read_at && s.read_at >= p.created_at;
  return { yes: l.filter(did), no: l.filter((s) => !did(s)) };
};
const drafts = new Map<string, string>();
type Waiting = { key: number; body: string; file?: File; reply?: Post; bad?: string };
let seq = 0;

export function Talk({ r, wide, aim, onClose, folders, reloadFolders }: { r: Room; wide: boolean; /** 언급에서 눌러 온 글. 열리면 그 자리로 간다 */ aim?: { id: number }; onClose: () => void; folders: Folder[]; reloadFolders: () => Promise<void> }) {
  const a = useApp(), { reloadRooms, tick } = a, me = a.me.id;
  const [posts, setPosts] = useState<Post[]>(), [seats, setSeats] = useState<Seat[]>([]), [older, setOlder] = useState(false), [bad, setBad] = useState(false), [away, setAway] = useState(false);
  const [text, setText] = useState(drafts.get(r.id) ?? ""), [mode, setMode] = useState<{ edit: boolean; p: Post } | null>(null), [tray, setTray] = useState<File[]>([]), [wait, setWait] = useState<Waiting[]>([]);
  const [menu, setMenu] = useState<{ p: Post; x: number; y: number } | null>(null), [who, setWho] = useState<number | null>(null), [photo, setPhoto] = useState<number | null>(null), [panel, setPanel] = useState(false), [find, setFind] = useState(false), [hit, setHit] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null), input = useRef<HTMLTextAreaElement>(null), stick = useRef(true), keep = useRef<number | null>(null), have = useRef(0), line = useRef(Promise.resolve());
  const [looking, setLooking] = useState(() => document.visibilityState === "visible" && document.hasFocus());

  const load = useCallback(async () => {
    try {
      const n = Math.min(1000, Math.max(50, have.current)), [fresh, s] = await Promise.all([loadPosts(r.id, undefined, n), loadSeats(r.id)]);
      setPosts((old) => { const first = fresh[0]?.id ?? 0; if (!old) setOlder(fresh.length === n); return [...(old ?? []).filter((p) => p.id < first), ...fresh]; });
      setSeats(s); setBad(false);
    } catch { setBad(true); }
  }, [r.id]);
  useEffect(() => { have.current = posts?.length ?? 0; }, [posts]);
  useEffect(() => { void load(); }, [load, tick.rooms]);
  // 다른 사람이 읽은 표시는 열어 둔 동안 자주 확인한다
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === "visible") loadSeats(r.id).then(setSeats, () => {}); }, 6000); return () => clearInterval(t); }, [r.id]);
  useEffect(() => { const f = () => setLooking(document.visibilityState === "visible" && document.hasFocus()); addEventListener("focus", f); addEventListener("blur", f); document.addEventListener("visibilitychange", f); return () => { removeEventListener("focus", f); removeEventListener("blur", f); document.removeEventListener("visibilitychange", f); }; }, []);
  useEffect(() => { if (r.unread && looking) readRoom(r.id).then(reloadRooms, () => {}); }, [r.id, r.unread, looking, reloadRooms]);
  useLayoutEffect(() => { const b = box.current; if (!b) return; if (keep.current !== null) { b.scrollTop = b.scrollHeight - keep.current; keep.current = null; } else if (stick.current) b.scrollTop = b.scrollHeight; }, [posts, wait, mode, tray]);
  useEffect(() => { if (wide) input.current?.focus(); }, [wide, r.id]);

  const put = (v: string) => { setText(v); if (!mode?.edit) drafts.set(r.id, v); };
  const again = async () => { await Promise.all([load(), reloadRooms()]); };
  const calm = () => { setMode(null); setText(drafts.get(r.id) ?? ""); };
  const start = (edit: boolean, p: Post) => { setMode({ edit, p }); setText(edit ? p.body : drafts.get(r.id) ?? ""); setTimeout(() => input.current?.focus()); };
  /** 화면에 먼저 보이고 순서대로 보낸다. 실패하면 그 자리에 남는다 */
  const post = (l: Waiting[]) => {
    stick.current = true; setWait((w) => [...w.filter((x) => !l.some((y) => y.key === x.key)), ...l.map((x) => ({ ...x, bad: undefined }))]);
    for (const x of l) line.current = line.current.then(async () => {
      try { await sendPost(r.id, x.body, x.file && await uploadFile(`room/${r.id}`, me, x.file), x.reply?.id); await load(); setWait((w) => w.filter((y) => y.key !== x.key)); void reloadRooms(); }
      catch (e) { setWait((w) => w.map((y) => (y.key === x.key ? { ...y, bad: why(e) } : y))); }
    });
  };
  const attach = (l: File[]) => post(l.map((f) => ({ key: ++seq, body: "", file: f })));
  const order = useOrder({ store: r.store_id, company: r.company_id, people: r.peer ? [r.peer] : [] });
  const go = async (sure = false) => {
    const x = text.trim();
    if (mode?.edit) { if (!x) return; if (x === mode.p.body || await a.quick(() => editPost(mode.p.id, x))) { calm(); await again(); } return; }
    if (!x && !tray.length) return;
    if (!sure && order.ask(x, () => void go(true))) return;
    const l: Waiting[] = tray.map((f) => ({ key: ++seq, body: "", file: f })); if (x) l.push({ key: ++seq, body: x, reply: mode?.p });
    setTray([]); put(""); setMode(null); post(l);
  };
  const paste = (e: ClipboardEvent) => { const l = [...e.clipboardData.files]; if (l.length && !mode?.edit) { e.preventDefault(); stage(l); } };
  const stage = (l: File[]) => { setTray((t) => [...t, ...l].slice(0, 20)); input.current?.focus(); };
  const more = async () => { const p = await loadPosts(r.id, posts![0].id).catch(() => null); if (!p) return; keep.current = box.current!.scrollHeight - box.current!.scrollTop; setOlder(p.length === 50); setPosts([...p, ...posts!]); };
  const jump = async (id: number) => {
    stick.current = false;
    if (posts && id < posts[0].id) { const p = await loadBetween(r.id, id, posts[0].id).catch(() => null); if (!p?.length) return void a.quick(async () => { throw new Error("그 메시지는 볼 수 없어요."); }); setPosts([...p, ...posts]); setOlder(true); }
    setHit(id); setTimeout(() => document.getElementById(`p${id}`)?.scrollIntoView({ block: "center" }), 60); setTimeout(() => setHit(null), 2200);
  };
  const ready = !!posts, went = useRef<typeof aim>(undefined); useEffect(() => { if (aim && ready && went.current !== aim) { went.current = aim; void jump(aim.id); } });
  const canWrite = r.kind !== "notice" || a.role.see_all, { over, drop } = useDrop(stage, canWrite && !mode?.edit);
  const press = useRef<ReturnType<typeof setTimeout>>(undefined), hold = (p: Post) => ({
    onContextMenu: (e: MouseEvent) => { if ((e.target as Element).closest("a")) return; e.preventDefault(); clearTimeout(press.current); setMenu({ p, x: e.clientX, y: e.clientY }); },
    onPointerDown: (e: PointerEvent) => { if (e.pointerType !== "mouse") { const { clientX: x, clientY: y } = e; clearTimeout(press.current); press.current = setTimeout(() => setMenu({ p, x, y }), 450); } },
    onPointerMove: (e: PointerEvent) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 4) clearTimeout(press.current); }, onPointerUp: () => clearTimeout(press.current), onPointerCancel: () => clearTimeout(press.current),
  });
  const lastMine = useMemo(() => posts?.findLast((p) => p.author === me && !p.deleted), [posts, me]), photos = useMemo(() => (posts ?? []).filter((p) => p.is_image && p.file_path), [posts]);
  const body = (
    <div className={over ? "chatbox over" : "chatbox"} {...drop}>
      <header className="talkhead">{!wide && <button className="icon" aria-label="대화 목록으로" onClick={onClose}>←</button>}<div><h1>{roomName(a, r)}</h1><small>{r.kind !== "dm" && seats.length > 0 && `${seats.length}명 · `}{roomWho[r.kind]}</small></div>
        <button aria-expanded={find} onClick={() => setFind(!find)}>찾기</button><button onClick={() => setPanel(true)}>메뉴</button></header>
      {find && <Finder r={r} onPick={(id) => { void jump(id); if (!wide) setFind(false); }} />}
      <div className="msgs" ref={box} onLoadCapture={(e) => { if (stick.current) e.currentTarget.scrollTop = e.currentTarget.scrollHeight; }} onScroll={(e) => { const b = e.currentTarget, near = b.scrollHeight - b.scrollTop - b.clientHeight < 80; stick.current = near; setAway(!near); }}>
        {older && <button className="older" onClick={() => void more()}>이전 대화 더 보기</button>}
        {!posts && !bad && <p className="empty">불러오는 중</p>}{bad && !posts && <p className="empty">대화를 불러오지 못했어요. <button onClick={() => void load()}>다시 시도</button></p>}
        {posts?.map((p, i) => {
          const mine = p.author === me, day = dayKey(p.created_at), same = (q?: Post) => !!q && q.author === p.author && dayKey(q.created_at) === day && hm(q.created_at) === hm(p.created_at), first = !same(posts[i - 1]), last = !same(posts[i + 1]), { yes, no } = readers(p, seats);
          const marks = EMOJI.map((e) => ({ e, l: p.reactions.filter((x) => x.emoji === e) })).filter((x) => x.l.length);
          return <div key={p.id} id={`p${p.id}`} className={hit === p.id ? "msgw hit" : "msgw"}>
            {(i === 0 || dayKey(posts[i - 1].created_at) !== day) && <p className="daysep"><span>{fmtDay(day)}</span></p>}
            <div className={`msg${mine ? " me" : ""}${first ? " first" : ""}`}>
              {!mine && (first ? <span className={`face ${tint(p.author)}`} aria-hidden="true">{nameOf(a, p.author).slice(-2)}</span> : <span className="face none" />)}
              <div className="msgin">{!mine && first && <small className="from">{nameOf(a, p.author)} · {roleOf(a, p.author)}</small>}
                <div className="msgrow"><div className="bub" {...(p.deleted ? {} : hold(p))}>
                  {p.reply_to && !p.deleted && <button className="quote" onClick={() => p.reply && void jump(p.reply.id)}><b>{p.reply ? `${nameOf(a, p.reply.author)}에게 답장` : "답장"}</b>{p.reply ? gist(p.reply) : "볼 수 없는 메시지"}</button>}
                  {p.deleted ? <p className="gone">지운 메시지예요</p> : p.file_path ? (p.is_image ? <button className="shot" aria-label={`${nameOf(a, p.author)}이(가) 보낸 사진 크게 보기`} onClick={() => setPhoto(p.id)}><Picture path={p.file_path} bucket="files" alt="" /></button> : <FileLink f={{ path: p.file_path, name: p.file_name ?? "파일", img: false }} />) : <Long text={p.body} />}
                </div>
                  <div className="meta">{!p.deleted && no.length > 0 && <button className="left" aria-label={`안 읽은 사람 ${no.length}명 보기`} onClick={() => setWho(p.id)}>{no.length}</button>}{(last || p.edited_at) && <time>{p.edited_at && !p.deleted && `수정됨 ${hm(p.edited_at)} `}{last && hm(p.created_at)}</time>}</div>
                  {!p.deleted && <button className="dots" aria-label="메시지 메뉴" onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); setMenu({ p, x: b.left, y: b.bottom }); }}>⋯</button>}</div>
                {marks.length > 0 && <div className="marks">{marks.map(({ e, l }) => <button key={e} aria-pressed={l.some((x) => x.member_id === me)} title={l.map((x) => nameOf(a, x.member_id)).join(", ")} onClick={() => void a.quick(async () => { await react(p.id, l.some((x) => x.member_id === me) ? "" : e); await load(); })}>{e} {l.length}</button>)}</div>}
                {p.id === lastMine?.id && yes.length > 0 && <button className="readby" onClick={() => setWho(p.id)}>읽음 {yes.slice(0, 3).map((s) => nameOf(a, s.member_id)).join(", ")}{yes.length > 3 && ` 외 ${yes.length - 3}명`}</button>}
              </div></div></div>;
        })}
        {posts && !posts.length && !wait.length && <p className="empty">첫 글을 남겨보세요.</p>}
        {wait.map((w) => <div key={w.key} className="msg me first"><div className="msgin"><div className="msgrow"><div className="bub soft">{w.file ? <p>{w.file.name}</p> : <p className="pre">{w.body}</p>}</div></div>
          {w.bad ? <div className="btns"><small className="late">{w.bad}</small><button onClick={() => post([w])}>다시 보내기</button><button onClick={() => setWait((l) => l.filter((x) => x !== w))}>취소</button></div> : <small className="from">보내는 중</small>}</div></div>)}
      </div>
      {away && <button className="down1" aria-label="맨 아래로" onClick={() => { stick.current = true; box.current!.scrollTop = box.current!.scrollHeight; }}>↓{r.unread > 0 && ` 새 글 ${r.unread}`}</button>}
      {over && <div className="droptip" aria-hidden="true">여기에 놓으면 보낼 준비를 해요</div>}
      {canWrite ? <form className="say" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        {mode && <div className="bar1"><span><b>{mode.edit ? "메시지 수정" : `${nameOf(a, mode.p.author)}에게 답장`}</b>{gist(mode.p)}</span><button type="button" onClick={calm}>취소</button></div>}
        {tray.length > 0 && <div className="tray">{tray.map((f, i) => <Staged key={i} f={f} onRemove={() => setTray(tray.filter((_, j) => j !== i))} />)}</div>}
        {!mode?.edit && order.tip(text, put, input)}
        <button type="button" className="plus" aria-label="사진이나 파일 보내기" disabled={mode?.edit} onClick={() => file.current!.click()}>＋</button><input ref={file} type="file" multiple hidden aria-label="보낼 파일" onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; if (l.length) attach(l); }} />
        <textarea ref={input} rows={1} maxLength={4000} aria-label="메시지" placeholder={tray.length ? `${tray.length}개 보내기` : "메시지"} value={text} onPaste={paste} onChange={(e) => put(e.target.value)} onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === "Escape" && (mode || tray.length)) { e.preventDefault(); e.stopPropagation(); setTray([]); calm(); } if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches) { e.preventDefault(); void go(); } }} /><button className="main" disabled={!text.trim() && !tray.length}>{mode?.edit ? "저장" : "보내기"}</button></form>
        : <p className="hint">공지는 대표와 팀장이 써요. 질문은 새 대화로 남겨주세요.</p>}
      {order.sheet}
      {menu && <PostMenu r={r} m={menu} onClose={() => setMenu(null)} onReply={canWrite ? () => start(false, menu.p) : undefined} onEdit={canWrite ? () => start(true, menu.p) : undefined} onWho={() => setWho(menu.p.id)} again={again} />}
      {who !== null && posts?.some((p) => p.id === who) && <WhoRead p={posts.find((p) => p.id === who)!} seats={seats} onClose={() => setWho(null)} />}
      {photo !== null && <Viewer l={photos} at={photo} setAt={setPhoto} />}
      {panel && <RoomPanel r={r} seats={seats} folders={folders} reloadFolders={reloadFolders} onAdded={load} onClose={() => setPanel(false)} onGone={() => { setPanel(false); onClose(); }} />}
    </div>);
  return wide ? <section className="talkpane" aria-label={roomName(a, r)}>{body}</section> : <Sheet label={roomName(a, r)} full onClose={onClose}>{body}</Sheet>;
}

function Staged({ f, onRemove }: { f: File; onRemove: () => void }) {
  const [url, set] = useState("");
  useEffect(() => { if (!f.type.startsWith("image/")) return; const u = URL.createObjectURL(f); set(u); return () => URL.revokeObjectURL(u); }, [f]);
  return <span className="staged">{url ? <img src={url} alt={f.name} /> : <b>{f.name}</b>}<button type="button" aria-label={`${f.name} 빼기`} onClick={onRemove}>×</button></span>;
}

function PostMenu({ r, m: { p, x, y }, onClose, onReply, onEdit, onWho, again }: { r: Room; m: { p: Post; x: number; y: number }; onClose: () => void; onReply?: () => void; onEdit?: () => void; onWho: () => void; again: () => Promise<void> }) {
  const a = useApp(), ref = useRef<HTMLDialogElement>(null), mine = p.author === a.me.id, my = p.reactions.find((e) => e.member_id === a.me.id)?.emoji, [sure, setSure] = useState(false), [born] = useState(() => Date.now());
  useLayoutEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); d.style.left = `${Math.max(8, Math.min(x, innerWidth - d.offsetWidth - 8))}px`; d.style.top = `${Math.max(8, Math.min(y, innerHeight - d.offsetHeight - 8))}px`; return () => d.close(); }, [x, y, sure]);
  const pick = (f?: () => void) => f && (() => { onClose(); f(); });
  // 길게 눌러 연 직후 손을 떼는 동작이 메뉴를 바로 닫거나 누르지 않게
  return <dialog ref={ref} className="menu" aria-label="메시지 메뉴" onCancel={(e) => { e.preventDefault(); onClose(); }} onClickCapture={(e) => { if (Date.now() - born < 350) { e.stopPropagation(); e.preventDefault(); } }} onClick={(e) => e.target === ref.current && onClose()} onContextMenu={(e) => e.preventDefault()}><div>
    <div className="emos">{EMOJI.map((e) => <button key={e} aria-label={`공감 ${e}`} aria-pressed={my === e} onClick={async () => { onClose(); if (await a.quick(() => react(p.id, my === e ? "" : e))) await again(); }}>{e}</button>)}</div>
    {onReply && <button onClick={pick(onReply)}>답장</button>}
    {p.body && <button onClick={() => { onClose(); void a.quick(() => navigator.clipboard.writeText(p.body), "복사했어요."); }}>복사</button>}
    {p.file_path && <button onClick={() => { onClose(); void a.quick(async () => { location.href = await downloadUrl({ path: p.file_path!, name: p.file_name ?? "사진.jpg", img: p.is_image }); }); }}>내려받기</button>}
    <button onClick={pick(onWho)}>읽은 사람 보기</button>
    {mine && p.body && onEdit && <button onClick={pick(onEdit)}>수정</button>}
    {a.role.side === "hq" && a.role.can_create && p.body && <button onClick={() => { onClose(); a.create({ title: p.body.replace(/\s+/g, " ").slice(0, 80), ...(r.store_id ? { store_id: r.store_id, company_id: storeCo(a, r.store_id) } : r.company_id && { company_id: r.company_id }) }); }}>업무로 만들기</button>}
    {mine && (sure ? <button className="danger" onClick={async () => { onClose(); if (await a.quick(() => unsend(p), "메시지를 지웠어요.")) await again(); }}>모두에게서 지우기</button> : <button className="late" onClick={() => setSure(true)}>삭제</button>)}
  </div></dialog>;
}

function WhoRead({ p, seats, onClose }: { p: Post; seats: Seat[]; onClose: () => void }) {
  const a = useApp(), { yes, no } = readers(p, seats), row = (s: Seat) => <li key={s.member_id}><span className={`face ${tint(s.member_id)}`} aria-hidden="true">{nameOf(a, s.member_id).slice(-2)}</span><span className="rowt"><b>{nameOf(a, s.member_id)}</b><small>{roleOf(a, s.member_id)}</small></span></li>;
  return <Sheet label="읽은 사람" onClose={onClose}><header className="head sm"><h1>읽은 사람</h1><button onClick={onClose}>닫기</button></header>
    <p className="quote still">{gist(p)}</p>
    <h2>읽음 {yes.length}명</h2>{yes.length ? <ul className="who">{yes.map(row)}</ul> : <p className="empty">아직 읽은 사람이 없어요.</p>}
    <h2>안 읽음 {no.length}명</h2>{no.length ? <ul className="who">{no.map(row)}</ul> : <p className="empty">모두 읽었어요.</p>}</Sheet>;
}

function Viewer({ l, at, setAt }: { l: Post[]; at: number; setAt: (id: number | null) => void }) {
  const a = useApp(), ref = useRef<HTMLDialogElement>(null), i = l.findIndex((p) => p.id === at), p = l[i], [url, setUrl] = useState("");
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  useEffect(() => { let on = true; setUrl(""); if (p?.file_path) imageUrl(p.file_path, "files").then((u) => on && setUrl(u), () => {}); return () => { on = false; }; }, [p?.file_path]);
  const to = (n: number) => l[i + n] && setAt(l[i + n].id);
  return <dialog ref={ref} className="viewer" aria-label="사진 크게 보기" onCancel={(e) => { e.preventDefault(); setAt(null); }} onKeyDown={(e) => { if (e.key === "ArrowLeft") to(-1); if (e.key === "ArrowRight") to(1); }}>
    <header><span>{p && `${nameOf(a, p.author)} · ${fmtTime(p.created_at)}`}</span>{p && <button onClick={() => void a.quick(async () => { location.href = await downloadUrl({ path: p.file_path!, name: p.file_name ?? "사진.jpg", img: true }); })}>내려받기</button>}<button autoFocus onClick={() => setAt(null)}>닫기</button></header>
    <div onClick={(e) => e.target === e.currentTarget && setAt(null)}>{url && <img src={url} alt="" />}</div>
    {l.length > 1 && <footer><button disabled={!l[i - 1]} onClick={() => to(-1)}>이전</button><span>{i + 1} / {l.length}</span><button disabled={!l[i + 1]} onClick={() => to(1)}>다음</button></footer>}</dialog>;
}

function Finder({ r, onPick }: { r: Room; onPick: (id: number) => void }) {
  const a = useApp(), [q, setQ] = useState(""), [l, setL] = useState<Post[] | null>(null);
  useEffect(() => { const w = q.trim(); if (w.length < 1) { setL(null); return; } let on = true; const t = setTimeout(() => findPosts(r.id, w).then((x) => on && setL(x), () => on && setL([])), 300); return () => { on = false; clearTimeout(t); }; }, [q, r.id]);
  return <div className="finder"><input type="search" autoFocus aria-label="대화 내용 찾기" placeholder="대화 내용이나 파일 이름" value={q} onChange={(e) => setQ(e.target.value)} />
    {l && <div className="list">{l.map((p) => <button key={p.id} className="row" onClick={() => onPick(p.id)}><span className="rowt"><b className="one">{gist(p)}</b><small>{nameOf(a, p.author)} · {fmtTime(p.created_at)}</small></span></button>)}{!l.length && <p className="empty">찾는 내용이 없어요.</p>}</div>}</div>;
}

export function RoomPanel({ r, seats, folders, reloadFolders, onAdded, onClose, onGone }: { r: Room; seats?: Seat[]; folders: Folder[]; reloadFolders: () => Promise<void>; onAdded?: () => Promise<void>; onClose: () => void; onGone: () => void }) {
  const a = useApp(), [got, setGot] = useState<Seat[]>([]), people = seats ?? got, [pick, setPick] = useState<string[]>([]), [name, setName] = useState(roomName(a, r)), [sure, setSure] = useState(false), [files, setFiles] = useState<Post[]>(), [fresh, setFresh] = useState("");
  const hq = a.role.side === "hq", owner = r.kind === "group" && (hq || r.created_by === a.me.id), keeper = r.kind !== "dm" && (a.me.is_admin || r.created_by === a.me.id), auto = r.kind === "store" || r.kind === "company";
  useEffect(() => { if (!seats) loadSeats(r.id).then(setGot, () => {}); roomFiles(r.id).then(setFiles, () => setFiles([])); }, [r.id, seats]);
  const pref = (p: { pinned?: boolean; hidden?: boolean }, done: string) => a.quick(async () => { await setRoomPref(r, p); await a.reloadRooms(); }, done);
  const pics = files?.filter((p) => p.is_image) ?? [], docs = files?.filter((p) => !p.is_image) ?? [], [photo, setPhoto] = useState<number | null>(null);
  return <Sheet label="대화방 메뉴" onClose={onClose}><header className="head sm"><div><h1>{roomName(a, r)}</h1><p className="hint">{roomWho[r.kind]}</p></div><button onClick={onClose}>닫기</button></header>
    <div className="btns"><button aria-pressed={r.pinned} onClick={() => pref({ pinned: !r.pinned }, r.pinned ? "고정을 풀었어요." : "맨 위에 고정했어요.")}>{r.pinned ? "고정 풀기" : "맨 위에 고정"}</button>
      <button onClick={() => a.quick(async () => { await muteRoom(r.id, !r.muted); await a.reloadRooms(); }, r.muted ? "이 방 알림을 켰어요." : "이 방 알림을 껐어요.")}>{r.muted ? "알림 켜기" : "알림 끄기"}</button>
      <button onClick={async () => { if (await pref({ hidden: true }, "목록에서 숨겼어요. 새 글이 오면 다시 보여요.")) onGone(); }}>목록에서 숨기기</button></div>
    <div className="gap">
      <Fold title="참여한 사람" sum={`${people.length}명`}><ul className="who">{people.map((s) => <li key={s.member_id}><span className={`face ${tint(s.member_id)}`} aria-hidden="true">{nameOf(a, s.member_id).slice(-2)}</span><span className="rowt"><b>{nameOf(a, s.member_id)}{s.member_id === a.me.id && " (나)"}</b><small>{roleOf(a, s.member_id)}</small></span></li>)}</ul>
        {owner && <Fold title="사람 초대" sum=""><PeoplePick skip={people.map((s) => s.member_id)} pick={pick} setPick={setPick} /><button className="main" disabled={!pick.length} onClick={async () => { if (await a.quick(() => addToRoom(r.id, pick), "초대했어요. 초대한 뒤의 대화부터 보여요.")) { setPick([]); if (onAdded) await onAdded(); else setGot(await loadSeats(r.id)); } }}>{pick.length}명 초대</button></Fold>}</Fold>
      <Fold title="사진과 파일" sum={files ? `사진 ${pics.length} · 파일 ${docs.length}` : "불러오는 중"}>{pics.length > 0 && <div className="files">{pics.map((p) => <button key={p.id} className="shot" aria-label="사진 크게 보기" onClick={() => setPhoto(p.id)}><Picture path={p.file_path} bucket="files" alt="" /></button>)}</div>}<div className="stack">{docs.map((p) => <FileLink key={p.id} f={{ path: p.file_path!, name: p.file_name ?? "파일", img: false }} />)}</div>{files && !files.length && <p className="empty">아직 주고받은 파일이 없어요.</p>}</Fold>
      <Fold title="내 폴더" sum={folders.filter((f) => f.rooms.includes(r.id)).map((f) => f.name).join(", ") || "넣지 않음"} open>
        {folders.map((f) => <label key={f.id} className="ck"><input type="checkbox" checked={f.rooms.includes(r.id)} onChange={(e) => { const on = e.target.checked; void a.quick(async () => { await saveFolder(f.id, f.name, on ? [...f.rooms, r.id] : f.rooms.filter((x) => x !== r.id)); await reloadFolders(); }); }} />{f.name}</label>)}
        <form className="inline" onSubmit={async (e) => { e.preventDefault(); if (await a.quick(async () => { await saveFolder(null, fresh, [r.id]); await reloadFolders(); }, "폴더를 만들고 이 방을 넣었어요.")) setFresh(""); }}><input aria-label="새 폴더 이름" placeholder="새 폴더 이름" maxLength={20} value={fresh} onChange={(e) => setFresh(e.target.value)} /><button disabled={!fresh.trim()}>만들기</button></form></Fold>
      {keeper && <Fold title="방 이름 바꾸기" sum=""><form className="inline" onSubmit={async (e) => { e.preventDefault(); await a.quick(async () => { await renameRoom(r.id, name); await a.reloadRooms(); }, "방 이름을 바꿨어요."); }}><input aria-label="방 이름" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><button className="main" disabled={(!auto && !name.trim()) || name.trim() === roomName(a, r)}>저장</button></form>{auto && <p className="hint">비우고 저장하면 원래 이름으로 돌아가요. 모두에게 바뀐 이름으로 보여요.</p>}</Fold>}
    </div>
    <div className="btns gap">{r.kind === "group" && <button onClick={async () => { if (await a.quick(async () => { await leaveRoom(r.id); await a.reloadRooms(); }, "방에서 나왔어요.")) onGone(); }}>방 나가기</button>}
      {keeper && !sure && <button className="late" onClick={() => setSure(true)}>방 삭제</button>}</div>
    {sure && <div className="panel slim warn"><p>모든 사람에게서 이 방과 대화가 사라져요. ‘새 대화’ 맨 아래에서 되살릴 수 있어요.</p><div className="btns gap"><button className="danger" onClick={async () => { if (await a.quick(async () => { await removeRoom(r.id); await a.reloadRooms(); }, "방을 지웠어요.")) onGone(); }}>모두에게서 삭제</button><button onClick={() => setSure(false)}>취소</button></div></div>}
    {photo !== null && <Viewer l={[...pics].reverse()} at={photo} setAt={setPhoto} />}
  </Sheet>;
}

export function FolderSheet({ f, rooms, onClose, onDone }: { f: Folder | null; rooms: Room[]; onClose: () => void; onDone: (id: string) => Promise<void> }) {
  const a = useApp(), [name, setName] = useState(f?.name ?? ""), [pick, setPick] = useState(f?.rooms ?? []), [q, setQ] = useState("");
  return <Sheet label={f ? "폴더 고치기" : "새 폴더"} onClose={onClose}><header className="head sm"><h1>{f ? "폴더 고치기" : "새 폴더"}</h1><button onClick={onClose}>닫기</button></header><p className="hint">폴더는 나에게만 보여요. 한 방을 여러 폴더에 넣어도 돼요.</p>
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); let id = ""; if (await a.quick(async () => { id = await saveFolder(f?.id ?? null, name, pick); await onDone(id); })) onClose(); }}>
      <label>폴더 이름<input required maxLength={20} placeholder="예: 매장, 급한 일" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <input type="search" aria-label="방 찾기" placeholder="방 이름으로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="people">{rooms.filter((r) => roomName(a, r).includes(q.trim())).map((r) => <label key={r.id} className="ck"><input type="checkbox" checked={pick.includes(r.id)} onChange={(e) => setPick(e.target.checked ? [...pick, r.id] : pick.filter((x) => x !== r.id))} /><span className="rowt"><b>{roomName(a, r)}</b><small>{roomWho[r.kind]}</small></span></label>)}</div>
      <button className="main" disabled={!name.trim()}>{pick.length ? `방 ${pick.length}개 넣고 저장` : "저장"}</button>
      {f && <button type="button" className="late" onClick={async () => { if (await a.quick(async () => { await dropFolder(f.id); await onDone(""); }, "폴더를 지웠어요. 대화방은 그대로 있어요.")) onClose(); }}>폴더 삭제</button>}</form></Sheet>;
}
