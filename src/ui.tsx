import { useEffect, useRef, useState, type ReactNode } from "react";
import { imageUrl, type Task } from "./api";
import { byDue, fmtDay, isLate, KIND, nameOf, place, STATUS, useApp } from "./lib";

/** 업무 한 줄 요약. 누르면 전체가 열린다 */
export function TaskRow({ t, note }: { t: Task; note?: ReactNode }) {
  const a = useApp();
  return (
    <button className="row" onClick={() => a.open(t.id)}>
      <span className={`dot s${t.status}`} aria-label={STATUS[t.status]} />
      <span className="rowt"><b>{t.title}</b><small>{note ?? <>{place(a, t)} · <span className={isLate(t) ? "late" : ""}>{isLate(t) ? "마감 지남 " : "마감 "}{fmtDay(t.due)}</span> · {nameOf(a, t.assignee)}</>}</small></span>
      {t.priority === 2 && t.status < 3 && <em className="tag hot">긴급</em>}
      {t.unread > 0 && <em className="count" aria-label={`새 대화 ${t.unread}개`}>{t.unread}</em>}
    </button>
  );
}
export const TaskList = ({ items, empty }: { items: Task[]; empty: string }) => items.length ? <div className="list">{[...items].sort(byDue).map((t) => <TaskRow key={t.id} t={t} />)}</div> : <p className="empty">{empty}</p>;
export const Tag = ({ t }: { t: Task }) => <em className="tag">{KIND[t.kind]}</em>;

/** 접힌 상태에서는 요약 한 줄만 보이는 칸 */
export function Fold({ title, sum, open: init = false, children }: { title: string; sum: ReactNode; open?: boolean; children: ReactNode }) {
  const [open, set] = useState(init);
  return (
    <section className={"fold" + (open ? " on" : "")}>
      <button aria-expanded={open} onClick={() => set(!open)}><b>{title}</b><span>{sum}</span><i aria-hidden="true" /></button>
      {open && <div className="foldin">{children}</div>}
    </section>
  );
}
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}><div className="sheet">{children}</div></dialog>;
}
export function Picture({ path, alt, big }: { path: string | null; alt: string; big?: boolean }) {
  const [url, set] = useState<string>(), [bad, setBad] = useState(false);
  useEffect(() => { let on = true; set(undefined); setBad(false); if (path) imageUrl(path).then((u) => on && set(u), () => on && setBad(true)); return () => { on = false; }; }, [path]);
  if (!path) return <div className="pic none">시안 없음</div>;
  if (bad) return <div className="pic none">이미지를 불러오지 못했어요</div>;
  return big && url ? <a className="pic big" href={url} target="_blank" rel="noreferrer"><img src={url} alt={alt} /></a> : <div className="pic">{url && <img src={url} alt={alt} loading="lazy" />}</div>;
}
export const Page = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => <><header className="head"><h1>{title}</h1>{action}</header>{children}</>;
