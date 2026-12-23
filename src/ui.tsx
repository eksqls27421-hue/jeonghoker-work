import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { downloadUrl, imageUrl, removeFile, say, uploadFile, type Attached, type Task } from "./api";
import { byFirst, noteOf, Seen, TaskTags } from "./marks";
import { fmtDay, isLate, KIND, nameOf, place, STATUS, useApp } from "./lib";

/** 업무 한 줄 요약. 누르면 전체가 열린다 */
export function TaskRow({ t, note }: { t: Task; note?: ReactNode }) {
  const a = useApp();
  return (
    <button className="row" onClick={() => a.open(t.id)}>
      <span className={`dot s${t.status}`} aria-label={STATUS[t.status]} />
      <span className="rowt"><b>{t.title}</b><small>{note ?? <>{place(a, t)} · <span className={isLate(t) ? "late" : ""}>{isLate(t) ? "마감 지남 " : "마감 "}{fmtDay(t.due)}</span> · {nameOf(a, t.assignee)}</>}<Seen n={noteOf(a, "task", t.id)} /></small></span>
      <TaskTags t={t} />
    </button>
  );
}
export const TaskList = ({ items, empty }: { items: Task[]; empty: string }) => { const a = useApp(); return items.length ? <div className="list">{[...items].sort(byFirst(a)).map((t) => <TaskRow key={t.id} t={t} />)}</div> : <p className="empty">{empty}</p>; };
export const Tag = ({ t }: { t: Task }) => <em className="tag">{KIND[t.kind]}</em>;

/** 접힌 상태에서는 요약 한 줄만 보이는 칸 */
export function Fold({ title, sum, open: init = false, children }: { title: string; sum: ReactNode; open?: boolean; children: ReactNode }) {
  const [open, set] = useState(init);
  return (
    <section className={"fold" + (open ? " on" : "")}>
      <button type="button" aria-expanded={open} onClick={() => set(!open)}><b>{title}</b><span>{sum}</span><i aria-hidden="true" /></button>
      {open && <div className="foldin">{children}</div>}
    </section>
  );
}
export function Sheet({ label, full, onClose, children }: { label: string; full?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className={full ? "full" : undefined} aria-label={label} onCancel={(e) => { if (e.target !== ref.current) return;   // 파일 고르기를 취소해도 같은 신호가 올라온다
    e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}><div className="sheet">{children}</div></dialog>;
}
export function Picture({ path, alt, big, bucket }: { path: string | null; alt: string; big?: boolean; bucket?: string }) {
  const [url, set] = useState<string>(), [bad, setBad] = useState(false);
  useEffect(() => { let on = true; set(undefined); setBad(false); if (path) imageUrl(path, bucket).then((u) => on && set(u), () => on && setBad(true)); return () => { on = false; }; }, [path, bucket]);
  if (!path) return <div className="pic none">시안 없음</div>;
  if (bad) return <div className="pic none">이미지를 불러오지 못했어요</div>;
  return big && url ? <a className="pic big" href={url} target="_blank" rel="noreferrer"><img src={url} alt={alt} /></a> : <div className="pic">{url && <img src={url} alt={alt} loading="lazy" />}</div>;
}
export const Page = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => <><header className="head"><h1>{title}</h1>{action}</header>{children}</>;

/** 붙은 사진과 파일. 사진은 작게, 누르면 크게 */
export function Files({ list, onRemove }: { list: Attached[]; onRemove?: (f: Attached) => void }) {
  if (!list.length) return null;
  return <div className="files">{list.map((f) => <span key={f.path} className={f.img ? "file img" : "file"}>
    {f.img ? <Picture path={f.path} bucket="files" alt={f.name} big /> : <FileLink f={f} />}
    {onRemove && <button type="button" aria-label={`${f.name} 빼기`} onClick={() => onRemove(f)}>빼기</button>}</span>)}</div>;
}
export function FileLink({ f }: { f: Attached }) {
  const [bad, setBad] = useState("");
  return <button type="button" className="filelink" onClick={() => downloadUrl(f).then((u) => { location.href = u; }, (e) => setBad(say(e)))}>{bad || <>{f.name}<small>내려받기</small></>}</button>;
}
/** 컴퓨터에서 끌어온 파일을 받는 칸. over가 참이면 안내를 띄운다 */
export function useDrop(onFiles: (l: File[]) => void, on = true) {
  const [over, set] = useState(false), depth = useRef(0), has = (e: DragEvent) => on && e.dataTransfer.types.includes("Files");
  return { over, drop: {
    onDragEnter: (e: DragEvent) => { if (has(e)) { e.preventDefault(); depth.current++; set(true); } },
    onDragOver: (e: DragEvent) => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } },
    onDragLeave: (e: DragEvent) => { if (has(e) && --depth.current <= 0) { depth.current = 0; set(false); } },
    onDrop: (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); depth.current = 0; set(false); const l = [...e.dataTransfer.files]; if (l.length) onFiles(l); },
  } };
}
/** 고르면 바로 올리고 목록에 더한다. 빼면 올린 파일도 지운다 */
export function Attach({ dir, uid, list, onChange, label = "사진·파일 붙이기" }: { dir: string; uid: string; list: Attached[]; onChange: (l: Attached[]) => void; label?: string }) {
  const ref = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const add = async (picked: File[]) => {
    setBusy(true); setErr("");
    const out = [...list];
    try { for (const f of picked.slice(0, 10 - list.length)) { out.push(await uploadFile(dir, uid, f)); onChange([...out]); } } catch (e) { setErr(say(e)); }
    setBusy(false);
  };
  const { over, drop } = useDrop((l) => { if (!busy && dir) void add(l); }, list.length < 10);
  return <div className={over ? "wide dropzone over" : "wide dropzone"} {...drop}><Files list={list} onRemove={(f) => { onChange(list.filter((x) => x !== f)); void removeFile(f.path); }} />
    {list.length < 10 && <button type="button" disabled={busy || !dir} onClick={() => ref.current!.click()}>{busy ? "올리는 중" : label}</button>}{list.length < 10 && <span className="dragtip">여기로 끌어다 놓아도 돼요</span>}
    <input ref={ref} type="file" multiple hidden aria-label={label} onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; if (l.length) void add(l); }} />
    {err && <p className="late" role="alert">{err}</p>}</div>;
}
const links = (t: string) => t.split(/(https?:\/\/[^\s<>"]+)/).map((x, i) => (i % 2 ? <a key={i} href={x} target="_blank" rel="noreferrer">{x}</a> : x));
/** 긴 글은 앞부분만 보이고 누르면 전체가 열린다 */
export function Long({ text, max = 260 }: { text: string; max?: number }) {
  const [open, set] = useState(false), long = text.length > max + 60;
  return <p className="pre">{links(long && !open ? text.slice(0, max) + "… " : text)}{long && <button className="link" onClick={() => set(!open)}>{open ? "접기" : "전체 보기"}</button>}</p>;
}

/** 비밀번호 칸. ‘보기’를 누르면 적은 글자가 보인다 */
export function Password({ label, value, set, fresh }: { label: string; value: string; set: (v: string) => void; fresh?: boolean }) {
  const [show, setShow] = useState(false);
  return <div className="pw"><label>{label}<input required {...(fresh && { minLength: 8 })} maxLength={72} type={show ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete={fresh ? "new-password" : "current-password"} value={value} onChange={(e) => set(e.target.value)} /></label>
    <button type="button" aria-label={show ? "비밀번호 숨기기" : "비밀번호 보기"} onClick={() => setShow(!show)}>{show ? "숨기기" : "보기"}</button></div>;
}
/** 가운데에 뜨는 알림창. 첫 단추가 권하는 쪽이다 */
export function Notice({ title, text, acts, pics = [] }: { title: string; text: string; pics?: string[]; acts: [string, () => void][] }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className="notice" role="alertdialog" aria-label={title} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); acts[0][1](); }}><div><h2>{title}</h2><p>{text}</p>{pics.length > 0 && <div className="strip">{pics.map((u) => <img key={u} src={u} alt="" />)}</div>}<div className="btns">{acts.map(([n, f], i) => <button type="button" key={n} className={i ? "" : "main"} onClick={f}>{n}</button>)}</div></div></dialog>;
}
