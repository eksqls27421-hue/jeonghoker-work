import { useEffect, useRef, useState } from "react";
import { myWork, saveReport, loadDrafts, removeFile, server, type Attached, type Item } from "../api";
import { fmtDay, today, useApp } from "../lib";
import { mergeWork, readWork } from "../readReport";
import { AddLink, Attach, Files, LinkList, Long } from "../ui";

/** 할 일 줄에 섞어 쓴 주소는 링크로 뗀다. 주소만 있는 줄은 그대로 둔다 */
const linked = (i: Item): Item => { const l = i.t.match(/https?:\/\/[^\s<>"]+/g), t = i.t.replace(/https?:\/\/[^\s<>"]+/g, "").trim(); return l && t ? { ...i, t, l } : i; };

/** 오늘 할 일: 한 줄에 하나씩 적고, 끝나면 체크하고 한 줄 남긴다. 그날 보고에 함께 담겨 "보고 쓰기"에서 글로 옮길 수 있다 */
export function MyWork() {
  const a = useApp(), uid = a.me.id, day = today(), [ready, setReady] = useState<boolean>(), [items, setItems] = useState<Item[]>([]), [text, setText] = useState(""), [prev, setPrev] = useState<Item[]>([]), [files, setFiles] = useState<Attached[]>([]), [before, setBefore] = useState<Attached[]>([]), [busy, setBusy] = useState(false), [at, setAt] = useState<number | null>(null), [say, setSay] = useState(""), line = useRef(Promise.resolve(true));
  useEffect(() => { let on = true; Promise.all([myWork(uid, day), myWork(uid, day, true)]).then(([x, p]) => { if (!on) return; setReady(true); setItems(x?.detail.items ?? []); setFiles(x?.files ?? []); setBefore(p?.files ?? []); setPrev((p?.detail.items ?? []).filter((i) => !i.done)); }, () => on && setReady((x) => x ?? false)); return () => { on = false; }; }, [uid, day, a.tick.reports]);
  /** 여러 번 눌러도 순서대로 저장한다. 그날 올린 보고 글과 사진은 그대로 둔다 */
  const save = (l: Item[], add: Attached[] = [], drop?: string) => {
    const old = items, was = files, mix = (now: Attached[]) => [...now.filter((f) => f.path !== drop), ...add.filter((f) => !now.some((y) => y.path === f.path))]; setBusy(true); setItems(l); setFiles(mix(files));
    const job = line.current.then(async () => {
      const done = await a.quick(async () => { const x = await myWork(uid, day); await saveReport(x?.id ?? null, { part: "work", day }, { detail: { ...x?.detail, items: l }, ...((add.length || drop) && { files: mix(x?.files ?? []) }) }); });
      if (!done) { setItems(old); setFiles(was); }
      setBusy(false); return done;
    });
    line.current = job; return job;
  };
  if (!ready) return <section className="panel"><p className="empty">{ready === false ? "할 일을 불러오지 못했어요. 새로고침해 주세요." : "불러오는 중"}</p></section>;
  const left = prev.filter((p) => !items.some((i) => i.t === p.t)), end = items.filter((i) => i.done).length;
  const keep = async (n: number) => { const t = say.trim(); if (await save(items.map((x, k) => (k === n ? { ...x, n: t || undefined } : x)))) setAt(null); };
  // 파일은 그날 보고에 담고 줄에는 어느 것인지만 적는다. 어제 보고나 쓰던 보고에도 있으면 파일은 남긴다
  const max = server.clip ? 30 : 10, mine = (i: Item) => files.filter((f) => i.f?.includes(f.path)), fix = (n: number, v: Partial<Item>) => items.map((x, k) => (k === n ? { ...x, ...v } : x));
  const erase = async (l: Attached[]) => { const kept = (await loadDrafts(uid)).flatMap((d) => d.body.files); for (const f of l) if (![...before, ...kept].some((x) => x.path === f.path)) await removeFile(f.path); };
  const off = async (n: number, f: Attached) => { if (await save(fix(n, { f: items[n].f?.filter((p) => p !== f.path) }), [], f.path)) await erase([f]); };
  return <section className="panel"><h2>오늘 할 일 <small className="off">{fmtDay(day)}{items.length > 0 && ` · ${items.length}개 중 ${end}개 끝`}</small></h2>
    <div className="list">{items.map((i, n) => <div key={n} className="workitem"><div className="todoitem"><label className="ck"><input type="checkbox" disabled={busy} checked={!!i.done} onChange={(e) => void save(items.map((x, k) => (k === n ? { ...x, done: e.target.checked } : x)))} /><span className={i.done ? "done" : ""}>{i.t}</span></label><button className="link" aria-expanded={at === n} aria-label={`${i.t} 내용·사진`} onClick={() => { setAt(at === n ? null : n); setSay(i.n ?? ""); }}>{i.n || i.f?.length || i.l?.length ? "고치기" : "내용·사진"}</button></div>
      {at === n ? <form className="workn" onSubmit={(e) => { e.preventDefault(); void keep(n); }}><textarea autoFocus rows={3} maxLength={2000} aria-label="어떻게 됐나요" placeholder="어떻게 됐나요? 짧게 써도 돼요" value={say} onChange={(e) => setSay(e.target.value)} />
        <Attach dir={`work/${uid}`} uid={uid} list={mine(i)} max={mine(i).length + max - files.length} onChange={() => {}} onDone={(l) => void save(fix(n, { f: l.map((f) => f.path) }), l)} off={(f) => off(n, f)} /><AddLink list={i.l ?? []} onChange={(l) => void save(fix(n, { l }))} /><div className="btns"><button className="main" disabled={busy}>저장</button><button type="button" disabled={busy} onClick={() => { setAt(null); void save(items.filter((_, k) => k !== n)); }}>이 줄 빼기</button></div></form> : (i.n || mine(i).length > 0 || !!i.l?.length) && <div className="workn">{i.n && <Long text={i.n} />}<Files list={mine(i)} /><LinkList list={i.l ?? []} /></div>}</div>)}</div>
    {left.length > 0 && <button disabled={busy} onClick={() => void save([...items, ...left], before.filter((f) => left.some((i) => i.f?.includes(f.path))).slice(0, max - files.length))}>지난번에 못 끝낸 {left.length}개 가져오기</button>}
    <form className={items.length ? "say gap" : "easy first"} onSubmit={async (e) => { e.preventDefault(); const l = readWork(text).map(linked); if (l.length && await save(mergeWork(items, l))) { setText(""); setAt(null); } }}><textarea rows={items.length ? 2 : 4} aria-label="할 일" placeholder={items.length ? "더할 일을 한 줄에 하나씩" : "오늘 할 일을 한 줄에 하나씩 적어요."} value={text} onChange={(e) => setText(e.target.value)} /><button className="main" disabled={busy || !text.trim()}>{items.length ? "더하기" : "적기"}</button></form>
    {items.length > 0 && <button className="link" onClick={() => { location.hash = "#/reports/write"; }}>이 목록으로 보고 쓰기</button>}</section>;
}
