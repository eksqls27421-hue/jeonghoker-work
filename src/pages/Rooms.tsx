import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { addToRoom, createRoom, leaveRoom, loadPosts, loadSeats, muteRoom, readRoom, sendPost, startDm, unsend, uploadFile, type Post, type Room, type Seat } from "../api";
import { CHANNEL, dayKey, fmtDay, fmtTime, hm, inCo, nameOf, place, roleOf, roomName, roomWho, storeCo, today, useApp } from "../lib";
import { FileLink, Fold, Long, Page, Picture, Sheet, TaskRow } from "../ui";

const when = (iso: string) => (dayKey(iso) === today() ? hm(iso) : fmtDay(dayKey(iso)));
const lastLine = (r: Room) => (r.last_deleted ? "지운 메시지" : r.last_body || (r.last_image ? "사진" : r.last_file ? "파일" : ""));

export function Chat({ roomId }: { roomId?: string }) {
  const a = useApp(), talks = a.tasks.filter((t) => t.last_at).sort((x, y) => y.last_at!.localeCompare(x.last_at!)), hasTalks = a.role.chat_in || a.role.chat_st || a.role.chat_pay;
  const rooms = a.rooms.filter((r) => inCo(a, r.company_id)), idle = rooms.filter((r) => !r.last_at && !["group", "dm"].includes(r.kind)), quiet = idle.length > 4 ? idle : [], live = rooms.filter((r) => !quiet.includes(r) && (r.last_at || r.kind !== "dm"));
  const [tab, setTab] = useState<"rooms" | "tasks">("rooms"), [make, setMake] = useState(false), cur = a.rooms.find((r) => r.id === roomId), n = (l: { unread: number }[]) => l.reduce((s, x) => s + x.unread, 0);
  const row = (r: Room) => (
    <button key={r.id} className="row" onClick={() => { location.hash = `#/chat/${r.id}`; }}>
      <span className={`face k-${r.kind}`} aria-hidden="true">{r.kind === "notice" ? "공지" : roomName(a, r).replace(/^(스케줄|샤브인서울|우나|더기와|공감) /, "").slice(0, 2)}</span>
      <span className="rowt"><b>{roomName(a, r)}{r.muted && <small className="off"> 알림 끔</small>}</b><small className="one">{r.last_at ? <>{r.kind !== "dm" && `${nameOf(a, r.last_author)}: `}{lastLine(r)}</> : roomWho[r.kind]}</small></span>
      {r.last_at && <small className="at">{when(r.last_at)}</small>}{r.unread > 0 && <em className="count" aria-label={`안 읽은 글 ${r.unread}개`}>{r.unread > 99 ? "99+" : r.unread}</em>}
    </button>);
  return (
    <Page title="대화" action={<button className="main" onClick={() => setMake(true)}>새 대화</button>}>
      {hasTalks && <div className="chips" role="group" aria-label="대화 종류"><button aria-pressed={tab === "rooms"} onClick={() => setTab("rooms")}>대화방{n(rooms) > 0 && ` ${n(rooms)}`}</button><button aria-pressed={tab === "tasks"} onClick={() => setTab("tasks")}>업무 대화{n(talks) > 0 && ` ${n(talks)}`}</button></div>}
      {tab === "rooms" ? <>
        {live.length > 0 && <section className="panel"><div className="list">{live.map(row)}</div></section>}
        {quiet.length > 0 && <Fold title="아직 조용한 방" sum={`${quiet.length}개`} open={!live.length}>{quiet.map(row)}</Fold>}
        {!rooms.length && <p className="empty">아직 대화가 없어요. ‘새 대화’를 눌러 말을 걸어보세요.</p>}
      </> : talks.length ? <section className="panel"><div className="list">{talks.map((t) => <TaskRow key={t.id} t={t} note={<><span className="ink">{nameOf(a, t.last_author)}: {t.last_body}</span><br />{place(a, t)} · {CHANNEL[t.last_channel!].name} · {fmtTime(t.last_at!)}</>} />)}</div></section> : <p className="empty">아직 업무 대화가 없어요. 업무를 열면 바로 말을 걸 수 있어요.</p>}
      {cur && <RoomSheet key={cur.id} r={cur} onClose={() => { location.hash = "#/chat"; }} />}
      {make && <NewTalk onClose={() => setMake(false)} />}
    </Page>
  );
}

const drafts = new Map<string, string>();
function RoomSheet({ r, onClose }: { r: Room; onClose: () => void }) {
  const a = useApp(), [posts, setPosts] = useState<Post[]>(), [seats, setSeats] = useState<Seat[]>([]), [older, setOlder] = useState(false), [bad, setBad] = useState(false), [sel, setSel] = useState<number | null>(null), [busy, setBusy] = useState(false), [info, setInfo] = useState(false);
  const [text, setText] = useState(drafts.get(r.id) ?? ""), box = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null), stick = useRef(true), keep = useRef<number | null>(null), { reloadRooms, tick } = a;
  const load = useCallback(async () => {
    try {
      const [fresh, s] = await Promise.all([loadPosts(r.id), loadSeats(r.id)]);
      setPosts((old) => { const first = fresh[0]?.id ?? 0, before = (old ?? []).filter((p) => p.id < first); if (!old) setOlder(fresh.length === 50); return [...before, ...fresh]; });
      setSeats(s); setBad(false);
    } catch { setBad(true); }
  }, [r.id]);
  useEffect(() => { void load(); }, [load, tick.rooms]);
  useEffect(() => { if (r.unread) readRoom(r.id).then(reloadRooms, () => {}); }, [r.id, r.unread, reloadRooms]);
  useLayoutEffect(() => { const b = box.current; if (!b) return; if (keep.current !== null) { b.scrollTop = b.scrollHeight - keep.current; keep.current = null; } else if (stick.current) b.scrollTop = b.scrollHeight; }, [posts]);
  const put = (v: string) => { setText(v); drafts.set(r.id, v); }, again = async () => { stick.current = true; await Promise.all([load(), reloadRooms()]); };
  const say = async () => { const x = text.trim(); if (!x || busy) return; setBusy(true); if (await a.quick(() => sendPost(r.id, x))) { put(""); await again(); } setBusy(false); };
  const attach = async (l: File[]) => { setBusy(true); await a.quick(async () => { for (const f of l) await sendPost(r.id, "", await uploadFile(`room/${r.id}`, a.me.id, f)); }); await again(); setBusy(false); };
  const more = async () => { const p = await loadPosts(r.id, posts![0].id).catch(() => null); if (!p) return; keep.current = box.current!.scrollHeight - box.current!.scrollTop; setOlder(p.length === 50); setPosts([...p, ...posts!]); };
  const canWrite = r.kind !== "notice" || a.role.see_all, hq = a.role.side === "hq", owner = r.kind === "group" && (hq || r.created_by === a.me.id);
  const waiting = (p: Post) => seats.filter((s) => s.member_id !== p.author && (!s.read_at || s.read_at < p.created_at)).length;
  return (
    <Sheet label={roomName(a, r)} onClose={onClose}><div className="chatbox">
      <header className="head sm"><div><h1>{roomName(a, r)}</h1><button className="link" aria-expanded={info} onClick={() => setInfo(!info)}>{seats.length ? `${seats.length}명` : ""} · {roomWho[r.kind]}</button></div><button onClick={onClose}>닫기</button></header>
      {info && <RoomInfo r={r} seats={seats} owner={owner} onLeft={onClose} onAdded={load} />}
      <div className="msgs" ref={box} onScroll={(e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }}>
        {older && <button onClick={() => void more()}>이전 대화 더 보기</button>}
        {!posts && !bad && <p className="empty">불러오는 중</p>}{bad && !posts && <p className="empty">대화를 불러오지 못했어요. <button onClick={() => void load()}>다시 시도</button></p>}
        {posts?.map((p, i) => { const mine = p.author === a.me.id, day = dayKey(p.created_at), left = waiting(p); return <div key={p.id} className="msgw">
          {(i === 0 || dayKey(posts[i - 1].created_at) !== day) && <p className="daysep">{fmtDay(day)}</p>}
          <div className={mine ? "msg me" : "msg"}><small>{!mine && `${nameOf(a, p.author)} · `}{hm(p.created_at)}{left > 0 && !p.deleted && <span className="left"> · 안 읽음 {left}</span>}</small>
            {p.deleted ? <p className="gone">지운 메시지예요</p> : p.file_path ? (p.is_image ? <Picture path={p.file_path} bucket="files" alt={`${nameOf(a, p.author)}이(가) 보낸 사진`} big /> : <FileLink f={{ path: p.file_path, name: p.file_name ?? "파일", img: false }} />) : <Long text={p.body} />}
            {!p.deleted && (mine || (hq && a.role.can_create && p.body)) && <button className="link dots" aria-expanded={sel === p.id} onClick={() => setSel(sel === p.id ? null : p.id)}>{sel === p.id ? "닫기" : "더보기"}</button>}
            {sel === p.id && <span className="btns">{hq && a.role.can_create && p.body && <button onClick={() => a.create({ title: p.body.replace(/\s+/g, " ").slice(0, 80), ...(r.store_id ? { store_id: r.store_id, company_id: storeCo(a, r.store_id) } : r.company_id && { company_id: r.company_id }) })}>업무로 만들기</button>}{mine && <button onClick={async () => { if (await a.quick(() => unsend(p), "메시지를 지웠어요.")) { setSel(null); await again(); } }}>모두에게서 지우기</button>}</span>}
          </div></div>; })}
        {posts && !posts.length && <p className="empty">첫 글을 남겨보세요.</p>}
      </div>
      {canWrite ? <form className="say" onSubmit={(e) => { e.preventDefault(); void say(); }}>
        <button type="button" className="plus" aria-label="사진이나 파일 보내기" disabled={busy} onClick={() => file.current!.click()}>＋</button><input ref={file} type="file" multiple hidden aria-label="보낼 파일" onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; if (l.length) void attach(l); }} />
        <textarea rows={1} maxLength={4000} aria-label="메시지" placeholder={busy ? "보내는 중" : "메시지"} value={text} onChange={(e) => put(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer:fine)").matches) { e.preventDefault(); void say(); } }} /><button className="main" disabled={busy || !text.trim()}>보내기</button></form>
        : <p className="hint">공지는 대표와 팀장이 써요. 질문은 새 대화로 남겨주세요.</p>}
    </div></Sheet>
  );
}

function RoomInfo({ r, seats, owner, onLeft, onAdded }: { r: Room; seats: Seat[]; owner: boolean; onLeft: () => void; onAdded: () => Promise<void> }) {
  const a = useApp(), [add, setAdd] = useState(false), [pick, setPick] = useState<string[]>([]);
  return <section className="info">
    <p>{seats.map((s) => `${nameOf(a, s.member_id)}(${roleOf(a, s.member_id)})`).join(", ")}</p>
    <div className="btns"><button onClick={() => a.quick(async () => { await muteRoom(r.id, !r.muted); await a.reloadRooms(); }, r.muted ? "이 방 알림을 켰어요." : "이 방 알림을 껐어요.")}>{r.muted ? "알림 켜기" : "알림 끄기"}</button>
      {owner && <button aria-expanded={add} onClick={() => setAdd(!add)}>사람 초대</button>}
      {r.kind === "group" && <button onClick={async () => { if (await a.quick(async () => { await leaveRoom(r.id); await a.reloadRooms(); }, "방에서 나왔어요.")) onLeft(); }}>방 나가기</button>}</div>
    {add && <><PeoplePick skip={seats.map((s) => s.member_id)} pick={pick} setPick={setPick} /><button className="main" disabled={!pick.length} onClick={async () => { if (await a.quick(() => addToRoom(r.id, pick), "초대했어요. 초대한 뒤의 대화부터 보여요.")) { setAdd(false); setPick([]); await onAdded(); } }}>{pick.length}명 초대</button></>}
  </section>;
}

function PeoplePick({ skip, pick, setPick }: { skip: string[]; pick: string[]; setPick: (l: string[]) => void }) {
  const a = useApp(), [q, setQ] = useState(""), spot = (id: string) => a.memberStores.filter((x) => x.member_id === id).map((x) => a.stores.find((s) => s.id === x.store_id)?.name).filter(Boolean).join(", ");
  const l = a.members.filter((m) => m.active && !skip.includes(m.id)).map((m) => ({ m, sub: [roleOf(a, m.id), spot(m.id)].filter(Boolean).join(" · ") })).filter((x) => `${x.m.name} ${x.sub}`.includes(q.trim()));
  return <><input type="search" aria-label="사람 찾기" placeholder="이름, 역할, 매장으로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="people">{l.map(({ m, sub }) => <label key={m.id} className="ck"><input type="checkbox" checked={pick.includes(m.id)} onChange={(e) => setPick(e.target.checked ? [...pick, m.id] : pick.filter((x) => x !== m.id))} /><span className="rowt"><b>{m.name}</b><small>{sub}</small></span></label>)}{!l.length && <p className="empty">찾는 사람이 없어요.</p>}</div></>;
}

function NewTalk({ onClose }: { onClose: () => void }) {
  const a = useApp(), [pick, setPick] = useState<string[]>([]), [name, setName] = useState(""), group = a.role.side === "hq" || a.role.can_invite_store, many = pick.length > 1;
  const go = async (e: FormEvent) => {
    e.preventDefault(); let id = "";
    if (await a.quick(async () => { id = many ? await createRoom(name, pick) : await startDm(pick[0]); await a.reloadRooms(); })) { onClose(); location.hash = `#/chat/${id}`; }
  };
  return <Sheet label="새 대화" onClose={onClose}><header className="head sm"><h1>새 대화</h1><button onClick={onClose}>닫기</button></header>
    <p className="hint">{group ? "한 명을 고르면 1:1, 여러 명을 고르면 단체방이 돼요." : "대화할 사람을 골라주세요."}</p>
    <form className="stack" onSubmit={go}><PeoplePick skip={[a.me.id]} pick={pick} setPick={(l) => setPick(group ? l : l.slice(-1))} />
      {many && <label>방 이름<input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>}
      <button className="main" disabled={!pick.length}>{many ? `${pick.length}명과 방 만들기` : "대화 시작"}</button></form></Sheet>;
}
