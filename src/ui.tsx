import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { downloadUrl, imageUrl, removeFile, say, uploadFile, type Attached, type Task } from "./api";
import { byFirst, noteOf, Seen, TaskTags } from "./marks";
import { askedOf, fmtDay, isLate, KIND, myCompanies, place, stampOf, stateOf, useApp } from "./lib";

/** 업무 한 줄 요약. 누르면 전체가 열린다 */
export function TaskRow({ t, note }: { t: Task; note?: ReactNode }) {
  const a = useApp();
  return (
    <button className={t.cancelled ? "row fin cut" : "row"} onClick={() => a.open(t.id)}>
      <span className={`dot s${t.status}`} aria-label={stateOf(t)} />
      <span className="rowt"><b>{t.title}</b><small>{note ?? <>{t.cancelled && "취소됨 · "}{place(a, t)} · <span className={isLate(t) ? "late" : ""}>{isLate(t) ? "마감 지남 " : "마감 "}{fmtDay(t.due)}</span></>}<ClipNote pics={t.pics} links={t.links} /><Seen n={noteOf(a, "task", t.id)} /><span className="when">{stampOf(t.created_at, t.edited_at)}</span></small><Asked t={t} /></span>
      <TaskTags t={t} />
    </button>
  );
}
/** 붙어 있는 사진과 링크 수 */
export const ClipNote = ({ pics = 0, links = 0 }: { pics?: number; links?: number }) => (pics + links ? <span className="clipnote"> · {[pics && `사진·파일 ${pics}`, links && `링크 ${links}`].filter(Boolean).join(", ")}</span> : null);
/** 누가 누구에게 요청했는지, 지시·요청이면 최근 진행 상황까지 */
export const Asked = ({ t }: { t: Task }) => { const a = useApp(); return <><small className="asked">{askedOf(a, t)}</small>{t.step && <small className="asked">진행: {t.step}</small>}</>; };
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
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); d.focus(); return () => d.close(); }, []);   // 첫 칸이 저절로 골라지지 않게 창에 초점을 둔다
  return <dialog ref={ref} tabIndex={-1} className={full ? "full" : undefined} aria-label={label} onCancel={(e) => { if (e.target !== ref.current) return;   // 파일 고르기를 취소해도 같은 신호가 올라온다
    e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}><div className="sheet">{children}</div></dialog>;
}
export function Picture({ path, alt, big, bucket }: { path: string | null; alt: string; big?: boolean; bucket?: string }) {
  const [url, set] = useState<string>(), [bad, setBad] = useState(false);
  useEffect(() => { let on = true; set(undefined); setBad(false); if (path) imageUrl(path, bucket).then((u) => on && set(u), () => on && setBad(true)); return () => { on = false; }; }, [path, bucket]);
  if (!path) return <div className="pic none">시안 없음</div>;
  if (bad) return <div className="pic none">이미지를 불러오지 못했어요</div>;
  return big && url ? <a className="pic big" href={url} target="_blank" rel="noreferrer"><img src={url} alt={alt} /></a> : <div className="pic">{url && <img src={url} alt={alt} loading="lazy" />}</div>;
}
export const Page = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => <><header className="head"><h1>{title}</h1><a className="gear" href="#/settings" aria-label="설정"><Gear /></a>{action}</header>{children}</>;
export const Gear = () => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2" /><path d="M10.3 3h3.4l.5 2.5 1.8 1 2.4-.8 1.7 2.9-1.9 1.7v2.1l1.9 1.7-1.7 2.9-2.4-.8-1.8 1-.5 2.5h-3.4l-.5-2.5-1.8-1-2.4.8-1.7-2.9 1.9-1.7v-2.1L3.9 8.6l1.7-2.9 2.4.8 1.8-1z" /></svg>;

/** 붙은 사진과 파일. 사진은 작게, 누르면 크게 */
export function Files({ list, onRemove, mayRemove }: { list: Attached[]; onRemove?: (f: Attached) => void; mayRemove?: (f: Attached) => boolean }) {
  if (!list.length) return null;
  return <div className="files">{list.map((f) => <span key={f.path} className={f.img ? "file img" : "file"}>
    {f.img ? <Picture path={f.path} bucket="files" alt={f.name} big /> : <FileLink f={f} />}
    {onRemove && (mayRemove?.(f) ?? true) && <button type="button" aria-label={`${f.name} 빼기`} onClick={() => onRemove(f)}>빼기</button>}</span>)}</div>;
}
const kindOf = (n: string) => ({ pdf: "PDF", xlsx: "엑셀", xls: "엑셀", csv: "엑셀", docx: "워드", hwp: "한글", hwpx: "한글", pptx: "PPT" })[/\.(\w+)$/.exec(n)?.[1].toLowerCase() ?? ""];
const linkName = (u: string) => (/docs\.google\.com\/spreadsheets/.test(u) ? "구글 시트" : /docs\.google\.com\/document/.test(u) ? "구글 문서" : /docs\.google\.com\/presentation/.test(u) ? "구글 슬라이드" : /drive\.google\.com/.test(u) ? "구글 드라이브" : /notion\.(so|site)/.test(u) ? "노션" : /instagram\.com/.test(u) ? "인스타그램" : /(youtube\.com|youtu\.be)/.test(u) ? "유튜브" : "링크");
/** 붙인 링크. 누르면 새 창에서 열린다 */
export const LinkList = ({ list, onRemove, mayRemove }: { list: string[]; onRemove?: (u: string) => void; mayRemove?: (u: string) => boolean }) => (list.length ? <div className="links">{list.map((u) => <span key={u}><a href={u} target="_blank" rel="noreferrer"><em className="tag">{linkName(u)}</em><b className="one">{u.replace(/^https?:\/\/(www\.)?/, "")}</b><small>열기</small></a>{onRemove && (mayRemove?.(u) ?? true) && <button type="button" aria-label="링크 빼기" onClick={() => onRemove(u)}>빼기</button>}</span>)}</div> : null);
export function AddLink({ list, onChange, mayRemove }: { list: string[]; onChange: (l: string[]) => void; mayRemove?: (u: string) => boolean }) {
  const [v, set] = useState(""), [bad, setBad] = useState(false);
  const add = () => { const l = (v.match(/(https?:\/\/|www\.)[^\s<>"]+/g) ?? []).map((x) => (x.startsWith("www.") ? "https://" + x : x)); if (!l.length) return setBad(true); onChange([...new Set([...list, ...l])].slice(0, 20)); set(""); setBad(false); };
  return <div className="wide"><LinkList list={list} mayRemove={mayRemove} onRemove={(u) => onChange(list.filter((x) => x !== u))} /><div className="linkadd"><input aria-label="링크" inputMode="url" maxLength={2000} placeholder="구글 시트나 웹 주소 붙여넣기" value={v} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} /><button type="button" disabled={!v.trim()} onClick={add}>링크 붙이기</button></div>{bad && <p className="late" role="alert">https://로 시작하는 주소를 붙여넣어 주세요.</p>}</div>;
}
export function FileLink({ f }: { f: Attached }) {
  const [bad, setBad] = useState("");
  return <button type="button" className="filelink" onClick={() => downloadUrl(f).then((u) => { location.href = u; }, (e) => setBad(say(e)))}>{bad || <>{kindOf(f.name) && <em className="tag">{kindOf(f.name)}</em>}{f.name}<small>내려받기</small></>}</button>;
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
/** 복사한 사진을 Ctrl+V로 붙인다. 겹쳐 뜬 창이 있으면 맨 위 창만 받고, 글이 함께 복사돼 있으면 글로 둔다 */
export function usePaste(box: { current: HTMLElement | null }, onFiles: (l: File[]) => void, on: boolean) {
  const go = useRef(onFiles); go.current = onFiles;
  useEffect(() => {
    if (!on) return;
    const paste = (e: ClipboardEvent) => { const l = [...(e.clipboardData?.files ?? [])], top = [...document.querySelectorAll("dialog[open]")].at(-1) ?? null; if (e.defaultPrevented || !l.length || e.clipboardData!.getData("text/plain") || box.current?.closest("dialog") !== top) return; e.preventDefault(); go.current(l); };
    document.addEventListener("paste", paste); return () => document.removeEventListener("paste", paste);
  }, [box, on]);
}
export function Attach({ dir, uid, list, onChange, onDone, keep = [], label = "사진·파일 붙이기", max = 10, put = (f) => uploadFile(dir, uid, f), off, mayRemove }: { max?: number; /** 올리는 방법과 빼는 방법을 바꿀 때 */ put?: (f: File) => Promise<Attached>; off?: (f: Attached) => Promise<unknown>; mayRemove?: (f: Attached) => boolean; /** 이미 올린 글에 붙어 있어 아직 지우면 안 되는 파일 */ keep?: Attached[]; dir: string; uid: string; list: Attached[]; onChange: (l: Attached[]) => void; /** 올리기나 빼기가 끝났을 때 한 번 */ onDone?: (l: Attached[]) => void; label?: string }) {
  const ref = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const add = async (picked: File[]) => {
    setBusy(true); setErr(picked.length > max - list.length ? `파일은 ${max}개까지 붙일 수 있어요. 앞의 것만 올렸어요.` : "");
    const out = [...list];
    try { for (const f of picked.slice(0, max - list.length)) { out.push(await put(f)); onChange([...out]); } } catch (e) { setErr(say(e)); }
    if (out.length > list.length) onDone?.(out);
    setBusy(false);
  };
  const { over, drop } = useDrop((l) => { if (!busy && dir) void add(l); }, list.length < max); usePaste(box, (l) => { if (!busy && dir) void add(l); }, list.length < max);
  return <div ref={box} className={over ? "wide dropzone over" : "wide dropzone"} {...drop}><Files list={list} mayRemove={mayRemove} onRemove={(f) => { if (off) return void off(f).catch((e) => setErr(say(e))); const l = list.filter((x) => x !== f); onChange(l); onDone?.(l); if (!keep.some((x) => x.path === f.path)) void removeFile(f.path); }} />
    {list.length < max && <button type="button" disabled={busy || !dir} onClick={() => ref.current!.click()}>{busy ? "올리는 중" : label}</button>}{list.length < max && <span className="dragtip">끌어다 놓거나 Ctrl+V로 붙여도 돼요</span>}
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
/** 매장 고르기. 볼 매장이 하나뿐이면 보이지 않는다. 값은 매장 id 또는 co:회사 */
export function StorePick({ value, onChange, count }: { value: string; onChange: (v: string) => void; count: (v: string) => number }) {
  const a = useApp(), hq = a.role.side === "hq", cos = (hq ? myCompanies(a) : a.companies).filter((c) => !a.co || c.id === a.co), stores = a.stores.filter((s) => s.active && cos.some((c) => c.id === s.company_id));
  if (stores.length + (hq ? cos.length : 0) < 2) return null;
  return <select className="storepick" aria-label="매장 고르기" value={value} onChange={(e) => onChange(e.target.value)}><option value="">모든 매장 {count("")}</option>
    {cos.map((c) => { const l = stores.filter((s) => s.company_id === c.id); return (hq || l.length > 0) && <optgroup key={c.id} label={c.name}>{l.map((s) => <option key={s.id} value={s.id}>{s.name} {count(s.id)}</option>)}{hq && <option value={`co:${c.id}`}>{c.id === "wefun" ? "위펀 업무" : `${c.name} 공통`} {count(`co:${c.id}`)}</option>}</optgroup>; })}</select>;
}
export function Notice({ title, text, acts, pics = [], children }: { title: string; text: string; pics?: string[]; children?: ReactNode; acts: [string, () => void][] }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className="notice" role="alertdialog" aria-label={title} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); acts[0][1](); }}><div><h2>{title}</h2><p>{text}</p>{pics.length > 0 && <div className="strip">{pics.map((u) => <img key={u} src={u} alt="" />)}</div>}{children}<div className="btns">{acts.map(([n, f], i) => <button type="button" key={n} className={i ? "" : "main"} onClick={f}>{n}</button>)}</div></div></dialog>;
}
