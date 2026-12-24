import { useEffect, useRef, useState } from "react";
import { myWork, saveReport, type Item } from "../api";
import { fmtDay, today, useApp } from "../lib";
import { mergeWork, readWork } from "../readReport";
import { Long } from "../ui";

/** 오늘 할 일: 한 줄에 하나씩 적고, 끝나면 체크하고 한 줄 남긴다. 그날 보고에 함께 담겨 "보고 쓰기"에서 글로 옮길 수 있다 */
export function MyWork() {
  const a = useApp(), uid = a.me.id, day = today(), [ready, setReady] = useState<boolean>(), [items, setItems] = useState<Item[]>([]), [text, setText] = useState(""), [prev, setPrev] = useState<Item[]>([]), [busy, setBusy] = useState(false), [at, setAt] = useState<number | null>(null), [say, setSay] = useState(""), line = useRef(Promise.resolve(true));
  useEffect(() => { let on = true; Promise.all([myWork(uid, day), myWork(uid, day, true)]).then(([x, p]) => { if (!on) return; setReady(true); setItems(x?.detail.items ?? []); setPrev((p?.detail.items ?? []).filter((i) => !i.done)); }, () => on && setReady((x) => x ?? false)); return () => { on = false; }; }, [uid, day, a.tick.reports]);
  /** 여러 번 눌러도 순서대로 저장한다. 그날 올린 보고 글과 사진은 그대로 둔다 */
  const save = (l: Item[]) => {
    const old = items; setBusy(true); setItems(l);
    const job = line.current.then(async () => {
      const done = await a.quick(async () => { const x = await myWork(uid, day); await saveReport(x?.id ?? null, { part: "work", day }, { detail: { ...x?.detail, items: l } }); });
      if (!done) setItems(old);
      setBusy(false); return done;
    });
    line.current = job; return job;
  };
  if (!ready) return <section className="panel"><p className="empty">{ready === false ? "할 일을 불러오지 못했어요. 새로고침해 주세요." : "불러오는 중"}</p></section>;
  const left = prev.filter((p) => !items.some((i) => i.t === p.t)), end = items.filter((i) => i.done).length;
  const keep = async (n: number) => { const t = say.trim(); if (await save(items.map((x, k) => (k === n ? { t: x.t, ...(x.done && { done: true }), ...(t && { n: t }) } : x)))) setAt(null); };
  return <section className="panel"><h2>오늘 할 일 <small className="off">{fmtDay(day)}{items.length > 0 && ` · ${items.length}개 중 ${end}개 끝`}</small></h2>
    <div className="list">{items.map((i, n) => <div key={n} className="workitem"><div className="todoitem"><label className="ck"><input type="checkbox" disabled={busy} checked={!!i.done} onChange={(e) => void save(items.map((x, k) => (k === n ? { ...x, done: e.target.checked } : x)))} /><span className={i.done ? "done" : ""}>{i.t}</span></label><button className="link" aria-expanded={at === n} aria-label={`${i.t} 내용 적기`} onClick={() => { setAt(at === n ? null : n); setSay(i.n ?? ""); }}>{i.n ? "고치기" : "내용 적기"}</button></div>
      {at === n ? <form className="workn" onSubmit={(e) => { e.preventDefault(); void keep(n); }}><textarea autoFocus rows={3} maxLength={2000} aria-label="어떻게 됐나요" placeholder="어떻게 됐나요? 짧게 써도 돼요" value={say} onChange={(e) => setSay(e.target.value)} /><div className="btns"><button className="main" disabled={busy}>저장</button><button type="button" disabled={busy} onClick={() => { setAt(null); void save(items.filter((_, k) => k !== n)); }}>이 줄 빼기</button></div></form> : i.n && <div className="workn"><Long text={i.n} /></div>}</div>)}</div>
    {left.length > 0 && <button disabled={busy} onClick={() => void save([...items, ...left])}>지난번에 못 끝낸 {left.length}개 가져오기</button>}
    <form className={items.length ? "say gap" : "easy first"} onSubmit={async (e) => { e.preventDefault(); const l = readWork(text); if (l.length && await save(mergeWork(items, l))) { setText(""); setAt(null); } }}><textarea rows={items.length ? 2 : 4} aria-label="할 일" placeholder={items.length ? "더할 일을 한 줄에 하나씩" : "오늘 할 일을 한 줄에 하나씩 적어요."} value={text} onChange={(e) => setText(e.target.value)} /><button className="main" disabled={busy || !text.trim()}>{items.length ? "더하기" : "적기"}</button></form>
    {items.length > 0 && <button className="link" onClick={() => { location.hash = "#/reports/write"; }}>이 목록으로 보고 쓰기</button>}</section>;
}
