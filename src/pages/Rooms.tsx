import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { createRoom, loadCalls, loadFolders, removedRooms, restoreRoom, startDm, type Call, type Folder, type Room } from "../api";
import { callsMe } from "../order";
import { addDays, CHANNEL, dayKey, fmtDay, fmtTime, hm, inCo, nameOf, place, roleOf, roomName, roomWho, today, useApp } from "../lib";
import { Fold, Page, Sheet, TaskRow } from "../ui";
import { FolderSheet, RoomPanel, Talk } from "./Talk";

const when = (iso: string) => (dayKey(iso) === today() ? hm(iso) : fmtDay(dayKey(iso)));
const lastLine = (r: Room) => (r.last_deleted ? "지운 메시지" : r.last_body || (r.last_image ? "사진" : r.last_file ? "파일" : ""));
const WIDE = matchMedia("(min-width:1000px)"), useWide = () => useSyncExternalStore((f) => { WIDE.addEventListener("change", f); return () => WIDE.removeEventListener("change", f); }, () => WIDE.matches);

export function Chat({ roomId }: { roomId?: string }) {
  const a = useApp(), wide = useWide(), talks = a.tasks.filter((t) => t.last_at).sort((x, y) => y.last_at!.localeCompare(x.last_at!)), hasTalks = a.role.chat_in || a.role.chat_st || a.role.chat_pay;
  const [view, setView] = useState("all"), [make, setMake] = useState(false), [q, setQ] = useState(""), [folders, setFolders] = useState<Folder[]>([]), [edit, setEdit] = useState<Folder | null | undefined>(), [side, setSide] = useState<Room | null>(null);
  const reloadFolders = useCallback(async () => setFolders(await loadFolders()), []);
  useEffect(() => { reloadFolders().catch(() => {}); }, [reloadFolders]);
  const [calls, setCalls] = useState<Call[]>(), [aim, setAim] = useState<{ room: string; id: number }>(), beat = a.tick.rooms;
  useEffect(() => { let on = true; loadCalls(addDays(today(), -60) + "T00:00:00+09:00").then((l) => on && setCalls(l), () => { /* 못 읽으면 다음 새 글 때 다시 읽는다 */ }); return () => { on = false; }; }, [beat]);
  const called = useMemo(() => [...(calls ?? [])].sort((x, y) => y.created_at.localeCompare(x.created_at)).filter((c) => c.author !== a.me.id && callsMe(a, c.body)).flatMap((c) => { const r = a.rooms.find((x) => x.id === c.room_id); return r && inCo(a, r.company_id) ? [{ c, r, fresh: !r.read_at || r.read_at < c.created_at }] : []; }), [calls, a]);
  const cur = a.rooms.find((r) => r.id === roomId), n = (l: { unread: number }[]) => l.reduce((s, x) => s + x.unread, 0), fold = folders.find((f) => f.id === view), word = q.trim();
  const mine = a.rooms.filter((r) => inCo(a, r.company_id) && !r.hidden), inFold = (f: Folder) => a.rooms.filter((r) => f.rooms.includes(r.id) && !r.hidden);
  const rooms = word ? a.rooms.filter((r) => `${roomName(a, r)} ${r.last_body ?? ""}`.includes(word)) : fold ? inFold(fold) : view === "unread" ? mine.filter((r) => r.unread > 0 || r.id === roomId) : mine;
  const idle = view === "all" && !word ? rooms.filter((r) => !r.last_at && !r.pinned && !["group", "dm"].includes(r.kind)) : [], quiet = idle.length > 4 ? idle : [];
  const live = rooms.filter((r) => !quiet.includes(r) && (r.last_at || r.kind !== "dm" || word || fold || r.id === roomId)).sort((x, y) => +y.pinned - +x.pinned);
  const row = (r: Room) => (
    <button key={r.id} className="row" aria-current={r.id === roomId} onClick={() => { location.hash = `#/chat/${r.id}`; }} onContextMenu={(e) => { e.preventDefault(); setSide(r); }}>
      <span className={`face k-${r.kind}`} aria-hidden="true">{r.kind === "notice" ? "공지" : roomName(a, r).replace(/^(스케줄|샤브인서울|우나|더기와|공감) /, "").slice(0, 2)}</span>
      <span className="rowt"><b className="one">{roomName(a, r)}{r.pinned && <small className="off"> 고정</small>}{r.muted && <small className="off"> 알림 끔</small>}</b><small className="one">{r.last_at ? <>{r.kind !== "dm" && `${nameOf(a, r.last_author)}: `}{lastLine(r)}</> : roomWho[r.kind]}</small></span>
      <span className="rowe">{r.last_at && <small className="at">{when(r.last_at)}</small>}{r.unread > 0 && <em className="count" aria-label={`안 읽은 글 ${r.unread}개`}>{r.unread > 99 ? "99+" : r.unread}</em>}</span>
    </button>);
  const chip = (k: string, name: string, c: number) => <button key={k} aria-pressed={view === k} onClick={() => { setView(k); setQ(""); }}>{name}{c > 0 && <em className="count">{c > 99 ? "99+" : c}</em>}</button>;
  const back = () => { location.hash = "#/chat"; };
  const list = <div className="talklist">
    <div className="chips tight" role="group" aria-label="대화 폴더">{chip("all", "전체", n(mine))}{chip("unread", "안 읽음", 0)}{chip("calls", "나를 언급", called.filter((x) => x.fresh).length)}{folders.map((f) => chip(f.id, f.name, n(inFold(f))))}{hasTalks && chip("tasks", "업무 대화", n(talks))}<button className="add" onClick={() => setEdit(null)}>＋ 폴더</button></div>
    {view !== "tasks" && view !== "calls" && <input type="search" aria-label="대화방 찾기" placeholder="방이나 사람 이름으로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />}
    {fold && !word && <div className="foldhead"><b>{fold.name}</b><button className="link" onClick={() => setEdit(fold)}>폴더 고치기</button></div>}
    {view === "calls" ? (called.length ? <section className="panel"><p className="hint">@나 #으로 나, 내 직급, 우리 매장을 부른 글이에요. 누르면 그 자리로 가요. 최근 60일 것만 보여요.</p><div className="list">{called.map(({ c, r, fresh }) => <button key={c.id} className="row" onClick={() => { setAim({ room: r.id, id: c.id }); location.hash = `#/chat/${r.id}`; }}><span className="rowt"><b className="one">{nameOf(a, c.author)}<small className="off"> {roomName(a, r)}</small></b><small className="two ink">{c.body}</small></span><span className="rowe"><small className="at">{fmtTime(c.created_at)}</small>{fresh && <em className="count">새 글</em>}</span></button>)}</div></section> : <p className="empty">{calls ? "아직 나를 부른 글이 없어요." : "불러오는 중"}</p>)
    : view !== "tasks" ? <>
      {live.length > 0 && <section className="panel"><div className="list">{live.map(row)}</div></section>}
      {quiet.length > 0 && <Fold title="아직 조용한 방" sum={`${quiet.length}개`} open={!live.length}>{quiet.map(row)}</Fold>}
      {!rooms.length && <p className="empty">{word ? "찾는 대화방이 없어요." : fold ? "아직 넣은 방이 없어요. ‘폴더 고치기’에서 골라주세요." : view === "unread" ? "안 읽은 대화가 없어요." : "아직 대화가 없어요. ‘새 대화’를 눌러 말을 걸어보세요."}</p>}
    </> : talks.length ? <section className="panel"><div className="list">{talks.map((t) => <TaskRow key={t.id} t={t} note={<><span className="ink">{nameOf(a, t.last_author)}: {t.last_body}</span><br />{place(a, t)} · {CHANNEL[t.last_channel!].name} · {fmtTime(t.last_at!)}</>} />)}</div></section> : <p className="empty">아직 업무 대화가 없어요. 업무를 열면 바로 말을 걸 수 있어요.</p>}
  </div>;
  const talk = cur && <Talk key={cur.id} r={cur} aim={aim?.room === cur.id ? aim : undefined} wide={wide} folders={folders} reloadFolders={reloadFolders} onClose={back} />;
  return (
    <Page title="대화" action={<button className="main" onClick={() => setMake(true)}>새 대화</button>}>
      {wide ? <div className="talk">{list}{talk || <section className="talkpane none"><p className="empty">왼쪽에서 대화방을 골라주세요.</p></section>}</div> : <>{list}{talk}</>}
      {side && <RoomPanel r={a.rooms.find((r) => r.id === side.id) ?? side} folders={folders} reloadFolders={reloadFolders} onClose={() => setSide(null)} onGone={() => { if (side.id === roomId) back(); setSide(null); }} />}
      {edit !== undefined && <FolderSheet f={edit} rooms={a.rooms} onClose={() => setEdit(undefined)} onDone={async (id) => { await reloadFolders(); setView(id || "all"); }} />}
      {make && <NewTalk onClose={() => setMake(false)} />}
    </Page>
  );
}

export function PeoplePick({ skip, pick, setPick }: { skip: string[]; pick: string[]; setPick: (l: string[]) => void }) {
  const a = useApp(), [q, setQ] = useState(""), spot = (id: string) => a.memberStores.filter((x) => x.member_id === id).map((x) => a.stores.find((s) => s.id === x.store_id)?.name).filter(Boolean).join(", ");
  const l = a.members.filter((m) => m.active && !skip.includes(m.id)).map((m) => ({ m, sub: [roleOf(a, m.id), spot(m.id)].filter(Boolean).join(" · ") })).filter((x) => `${x.m.name} ${x.sub}`.includes(q.trim()));
  return <><input type="search" aria-label="사람 찾기" placeholder="이름, 역할, 매장으로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="people">{l.map(({ m, sub }) => <label key={m.id} className="ck"><input type="checkbox" checked={pick.includes(m.id)} onChange={(e) => setPick(e.target.checked ? [...pick, m.id] : pick.filter((x) => x !== m.id))} /><span className="rowt"><b>{m.name}</b><small>{sub}</small></span></label>)}{!l.length && <p className="empty">찾는 사람이 없어요.</p>}</div></>;
}

function NewTalk({ onClose }: { onClose: () => void }) {
  const a = useApp(), [pick, setPick] = useState<string[]>([]), [name, setName] = useState(""), group = a.role.side === "hq" || a.role.can_invite_store, many = pick.length > 1;
  const [gone, setGone] = useState<Awaited<ReturnType<typeof removedRooms>>>([]);
  useEffect(() => { if (a.me.is_admin || group) removedRooms().then(setGone, () => {}); }, [a.me.is_admin, group]);
  const go = async (e: FormEvent) => {
    e.preventDefault(); let id = "";
    if (await a.quick(async () => { id = many ? await createRoom(name, pick) : await startDm(pick[0]); await a.reloadRooms(); })) { onClose(); location.hash = `#/chat/${id}`; }
  };
  return <Sheet label="새 대화" onClose={onClose}><header className="head sm"><h1>새 대화</h1><button onClick={onClose}>닫기</button></header>
    <p className="hint">{group ? "한 명을 고르면 1:1, 여러 명을 고르면 단체방이 돼요." : "대화할 사람을 골라주세요."}</p>
    <form className="stack" onSubmit={go}><PeoplePick skip={[a.me.id]} pick={pick} setPick={(l) => setPick(group ? l : l.slice(-1))} />
      {many && <label>방 이름<input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>}
      <button className="main" disabled={!pick.length}>{many ? `${pick.length}명과 방 만들기` : "대화 시작"}</button></form>
    {gone.length > 0 && <div className="gap"><Fold title="지운 방 되살리기" sum={`${gone.length}개`}>{gone.map((r) => <div key={r.id} className="payrow"><span className="rowt"><b>{roomName(a, r)}</b><small>{roomWho[r.kind]}</small></span><button onClick={async () => { if (await a.quick(async () => { await restoreRoom(r.id); await a.reloadRooms(); }, "방을 되살렸어요.")) setGone(gone.filter((x) => x !== r)); }}>되살리기</button></div>)}</Fold></div>}</Sheet>;
}
