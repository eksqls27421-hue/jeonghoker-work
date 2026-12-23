import { useEffect, useState } from "react";
import { say } from "./api";
import { today, useApp } from "./lib";
import { Sheet } from "./ui";
import { xlsx, type Cell } from "./xlsx";

export type XRow = { id: string; name: string; sub?: string; cells: Cell[] };
/** 화면에 없는 칸을 더 넣을 때(직원 개인정보). 고른 줄만 읽고, 읽은 기록은 서버에 남는다 */
type Extra = { label: string; hint: string; cols: string[]; load: (ids: string[]) => Promise<Map<string, Cell[]>> };
/** 휴대폰은 공유 창으로(파일에 저장, 카톡으로 보내기), 컴퓨터는 바로 내려받는다 */
async function hand(blob: Blob, name: string) {
  const f = new File([blob], name, { type: blob.type });
  if (matchMedia("(pointer:coarse)").matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if ((e as Error).name === "AbortError") return false; } }
  const u = URL.createObjectURL(blob), l = document.createElement("a"); l.href = u; l.download = name; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4); return true;
}
/** 엑셀로 내려받기: 모두, 또는 고른 것만. 이 화면에서 볼 수 있는 내용만 들어간다 */
export function Excel({ name, cols, rows, extra }: { name: string; cols: string[]; rows: () => XRow[] | Promise<XRow[]>; extra?: Extra }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)}>엑셀</button>{open && <Pick name={name} cols={cols} rows={rows} extra={extra} onClose={() => setOpen(false)} />}</>;
}
function Pick({ name, cols, rows, extra, onClose }: Parameters<typeof Excel>[0] & { onClose: () => void }) {
  const a = useApp(), [l, setL] = useState<XRow[]>(), [err, setErr] = useState(""), [on, setOn] = useState<Set<string>>(new Set()), [more, setMore] = useState(false), [busy, setBusy] = useState(false), [q, setQ] = useState("");
  // 창을 열 때 한 번만 읽는다
  useEffect(() => { let live = true; Promise.resolve().then(rows).then((x) => live && setL(x), (e) => live && setErr(say(e))); return () => { live = false; }; }, []);
  const shown = (l ?? []).filter((r) => `${r.name} ${r.sub ?? ""}`.includes(q.trim())), all = shown.length > 0 && shown.every((r) => on.has(r.id));
  const go = async (part: XRow[]) => { setBusy(true); let sent = false; const ok = await a.quick(async () => { const x = more && extra ? await extra.load(part.map((r) => r.id)) : null; sent = await hand(xlsx(name, [...cols, ...(x ? extra!.cols : [])], part.map((r) => [...r.cells, ...(x ? x.get(r.id) ?? [] : [])])), `${name}${name.includes(today()) ? "" : `_${today()}`}.xlsx`); }); setBusy(false); if (ok && sent) onClose(); };
  return <Sheet label="엑셀로 내려받기" onClose={onClose}><header className="head sm"><div><h1>엑셀로 내려받기</h1><p className="hint">{name} · 지금 화면에서 볼 수 있는 내용만 들어가요.</p></div><button onClick={onClose}>닫기</button></header>
    {err ? <p className="alert" role="alert">{err}</p> : !l ? <p className="empty">불러오는 중</p> : !l.length ? <p className="empty">내려받을 내용이 없어요.</p> : <>
      {extra && <label className="ck"><input type="checkbox" checked={more} onChange={(e) => setMore(e.target.checked)} /><span className="rowt"><b>{extra.label}</b><small>{extra.hint}</small></span></label>}
      <div className="btns sticky"><button className="main" disabled={busy} onClick={() => void go(l)}>{busy ? "만드는 중" : `모두 내려받기 (${l.length})`}</button><button disabled={busy || !on.size} onClick={() => void go(l.filter((r) => on.has(r.id)))}>선택한 것만 ({on.size})</button></div>
      {l.length > 12 && <input type="search" aria-label="줄 찾기" placeholder="이름이나 날짜로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />}
      <label className="ck"><input type="checkbox" checked={all} onChange={() => setOn((s) => { const n = new Set(s); for (const r of shown) if (all) n.delete(r.id); else n.add(r.id); return n; })} />{q.trim() ? "찾은 줄 모두 고르기" : "모두 고르기"}</label>
      <div className="people">{shown.map((r) => <label key={r.id} className="ck"><input type="checkbox" checked={on.has(r.id)} onChange={() => setOn((s) => { const n = new Set(s); if (!n.delete(r.id)) n.add(r.id); return n; })} /><span className="rowt"><b>{r.name}</b>{r.sub && <small>{r.sub}</small>}</span></label>)}</div></>}</Sheet>;
}
