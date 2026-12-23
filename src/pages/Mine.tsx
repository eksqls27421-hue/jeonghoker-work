import { useCallback, useEffect, useState, type FormEvent } from "react";
import { addMine, dropMine, loadMine, patchMine, say, type MyNote } from "../api";
import { fmtDay, today, useApp } from "../lib";
import { Page, Sheet } from "../ui";

const first = (s: string) => s.split("\n")[0], rest = (s: string) => s.split("\n").slice(1).join("\n").trim();
const byWhen = (x: MyNote, y: MyNote) => Number(y.pinned) - Number(x.pinned) || (x.due ?? "9").localeCompare(y.due ?? "9") || (x.at ?? "99").localeCompare(y.at ?? "99") || x.id - y.id;

/** 본인만 보는 할 일과 메모. 서버 권한에서도 본인 것만 읽힌다 */
export function Mine() {
  const a = useApp(), [all, setAll] = useState<MyNote[]>(), [bad, setBad] = useState(""), [open, setOpen] = useState<Partial<MyNote> | null>(null), [f, setF] = useState({ body: "", due: "", at: "" }), [old, setOld] = useState(false), [busy, setBusy] = useState(false);
  const load = useCallback(() => loadMine().then((l) => { setAll(l); setBad(""); }, (e) => setBad(say(e))), []);
  useEffect(() => { void load(); }, [load, a.tick.notes]);
  const run = async (g: () => Promise<unknown>, done?: string) => { const ok = await a.quick(g, done); await load(); return ok; };
  const todos = (all ?? []).filter((n) => n.kind === "todo"), left = todos.filter((n) => !n.done).sort(byWhen), done = todos.filter((n) => n.done).sort((x, y) => y.id - x.id), notes = (all ?? []).filter((n) => n.kind === "note").sort((x, y) => Number(y.pinned) - Number(x.pinned) || y.updated_at.localeCompare(x.updated_at));
  const add = async (e: FormEvent) => { e.preventDefault(); if (busy || !f.body.trim()) return; setBusy(true); if (await run(() => addMine({ kind: "todo", body: f.body.trim(), due: f.due || null, at: (f.due && f.at) || null }))) setF({ body: "", due: "", at: "" }); setBusy(false); };
  // 업무로 저장되면 내 할 일에서는 뺀다
  const hand = (n: MyNote) => { setOpen(null); a.create({ title: first(n.body).slice(0, 80), ...(n.due && { due: n.due }) }, { then: () => void run(() => dropMine(n.id)) }); };
  const line = (n: MyNote) => <div key={n.id} className="todoitem"><label className="ck"><input type="checkbox" checked={n.done} aria-label={`${first(n.body)} 끝냄`} onChange={() => void run(() => patchMine(n.id, { done: !n.done }))} /></label><button className="row" onClick={() => setOpen(n)}><span className="rowt"><b className={n.done ? "done" : ""}>{first(n.body)}</b>{n.due && <small className={!n.done && n.due < today() ? "late" : ""}>{fmtDay(n.due)}{n.at && ` ${n.at.slice(0, 5)}`}</small>}</span>{n.pinned && <em className="tag hot">고정</em>}</button></div>;
  return <Page title="내 메모장"><p className="hint">여기 적은 것은 나만 보여요. 대표와 관리자도 볼 수 없어요.</p>{bad && <p className="alert" role="alert">{bad} <button onClick={() => void load()}>다시 시도</button></p>}
    <section className="panel"><h2>내 할 일 {left.length || ""}</h2>
      <form className="mineadd" onSubmit={(e) => void add(e)}><input aria-label="할 일" placeholder="할 일을 적어주세요" maxLength={200} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /><input type="date" aria-label="날짜 (선택)" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />{f.due && <input type="time" aria-label="시간 (선택)" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} />}<button className="main" disabled={busy || !f.body.trim()}>더하기</button></form>
      <p className="hint">날짜를 넣으면 내 일정에도 보이고, 그 시간에 나에게만 알려줘요. 시간을 비우면 아침 8시에 알려줘요.</p>
      {all && (left.length ? left.map(line) : <p className="empty">남은 할 일이 없어요.</p>)}{done.length > 0 && <><button className="link" aria-expanded={old} onClick={() => setOld(!old)}>끝낸 일 {done.length}개 {old ? "접기" : "보기"}</button>{old && done.map(line)}</>}</section>
    <section className="panel"><div className="secthead"><h2>메모 {notes.length || ""}</h2><button className="main" onClick={() => setOpen({ kind: "note" })}>새 메모</button></div>
      {all && (notes.length ? <div className="memos">{notes.map((n) => <button key={n.id} onClick={() => setOpen(n)}>{n.pinned && <em className="tag hot">고정</em>}<b>{first(n.body)}</b><span>{rest(n.body)}</span></button>)}</div> : <p className="empty">아직 메모가 없어요.</p>)}</section>
    {open && <Editor key={open.id ?? 0} n={open} onClose={() => setOpen(null)} run={run} onHand={a.role.can_create ? hand : undefined} />}</Page>;
}

function Editor({ n, onClose, run, onHand }: { n: Partial<MyNote>; onClose: () => void; run: (g: () => Promise<unknown>, done?: string) => Promise<boolean>; onHand?: (n: MyNote) => void }) {
  const todo = n.kind === "todo", [f, setF] = useState({ body: n.body ?? "", due: n.due ?? "", at: n.at?.slice(0, 5) ?? "", pinned: n.pinned ?? false }), [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); const x = { body: f.body.trim(), pinned: f.pinned, ...(todo && { due: f.due || null, at: (f.due && f.at) || null }) };
    if (await run(() => (n.id ? patchMine(n.id, x) : addMine({ kind: "note", ...x })), "저장했어요. 나만 볼 수 있어요.")) onClose(); setBusy(false);
  };
  return <Sheet label={todo ? "내 할 일" : "메모"} onClose={onClose}><header className="head sm"><div><h1>{todo ? "내 할 일" : n.id ? "메모" : "새 메모"}</h1><p className="hint">나만 보여요</p></div><button onClick={onClose}>닫기</button></header>
    <form className="form" onSubmit={(e) => void save(e)}><label className="wide">내용<textarea required rows={todo ? 3 : 12} maxLength={10000} placeholder={todo ? "" : "첫 줄이 제목으로 보여요"} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
      {todo && <><label>날짜 (선택)<input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></label><label>시간 (선택)<input type="time" disabled={!f.due} value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} /></label></>}
      <label className="ck wide"><input type="checkbox" checked={f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} />맨 위에 고정</label><button className="main wide" disabled={busy || !f.body.trim()}>저장</button></form>
    {n.id && <div className="btns gap">{todo && onHand && <button onClick={() => onHand(n as MyNote)}>업무로 바꾸기</button>}{sure ? <><button className="danger" onClick={async () => { if (await run(() => dropMine(n.id!), "지웠어요.")) onClose(); }}>정말 지우기</button><button onClick={() => setSure(false)}>취소</button></> : <button onClick={() => setSure(true)}>지우기</button>}</div>}
    {todo && onHand && <p className="hint">업무로 바꾸면 담당자를 정해 맡길 수 있고, 그때부터 다른 사람에게도 보여요.</p>}</Sheet>;
}
