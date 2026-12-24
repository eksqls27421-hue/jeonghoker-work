import { useCallback, useEffect, useRef, useState } from "react";
import { clipFile, clipLink, loadClips, say, server, unclip, type Clip, type Task } from "../api";
import { manages, useApp } from "../lib";
import { AddLink, Attach, Files, Fold, LinkList, useDrop, usePaste } from "../ui";

/** 업무에 붙인 사진·파일과 링크. 이 업무를 볼 수 있는 사람까지만 보인다 */
export function ClipBox({ t }: { t: Task }) {
  const a = useApp(), uid = a.me.id, [l, setL] = useState<Clip[]>(), may = a.role.can_create || t.assignee === uid || t.created_by === uid;
  const load = useCallback(() => loadClips(t.id).then(setL, () => setL((x) => x ?? [])), [t.id]), beat = a.tick.tasks;
  useEffect(() => { if (server.clip) void load(); }, [load, beat]);
  if (!server.clip || !l || (!may && !l.length)) return null;
  const files = l.flatMap((c) => (c.path ? [{ path: c.path, name: c.name, img: c.img }] : [])), links = l.flatMap((c) => (c.url ? [c.url] : [])), mine = (c?: Clip) => !!c && (c.added_by === uid || manages(a)), after = async () => { await load(); await a.reload(); };
  const byPath = (p: string) => l.find((c) => c.path === p), byUrl = (u: string) => l.find((c) => c.url === u);
  const put = (now: string[]) => void a.quick(async () => { try { for (const u of now) if (!links.includes(u)) await clipLink(t.id, u); for (const u of links) if (!now.includes(u)) await unclip(byUrl(u)!); } finally { await after(); } });
  return <Fold key={l.length ? "on" : "off"} title="사진·링크" open={l.length > 0} sum={[files.length && `사진·파일 ${files.length}`, links.length && `링크 ${links.length}`].filter(Boolean).join(", ") || "아직 없음"}>
    {may ? <><Attach dir={`task/${t.id}`} uid={uid} list={files} max={30} put={(f) => clipFile(t.id, uid, f)} off={async (f) => { await unclip(byPath(f.path)!); await after(); }} mayRemove={(f) => mine(byPath(f.path))} onChange={() => {}} onDone={() => void after()} /><AddLink list={links} mayRemove={(u) => mine(byUrl(u))} onChange={put} /></> : <><Files list={files} /><LinkList list={links} /></>}</Fold>;
}

export type Held = { files: { file: File; url: string }[]; links: string[] };
/** 새 업무를 만들면서 고른 것. 업무가 저장된 뒤에 올린다 */
export function HoldClips({ v, onChange }: { v: Held; onChange: (v: Held) => void }) {
  const add = (l: File[]) => onChange({ ...v, files: [...v.files, ...l.map((file) => ({ file, url: file.type.startsWith("image/") ? URL.createObjectURL(file) : "" }))].slice(0, 20) });
  const { over, drop } = useDrop(add), box = useRef<HTMLDivElement>(null); usePaste(box, add, true);
  return <div ref={box} className={over ? "wide dropzone over" : "wide dropzone"} {...drop}>
    {v.files.length > 0 && <div className="files">{v.files.map((x, i) => <span key={i} className={x.url ? "file img" : "file"}>{x.url ? <span className="pic"><img src={x.url} alt={x.file.name} /></span> : x.file.name}<button type="button" aria-label={`${x.file.name} 빼기`} onClick={() => { URL.revokeObjectURL(x.url); onChange({ ...v, files: v.files.filter((y) => y !== x) }); }}>빼기</button></span>)}</div>}
    <label className="btn">사진·파일 붙이기<input type="file" multiple hidden onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} /></label><span className="dragtip">끌어다 놓거나 Ctrl+V로 붙여도 돼요</span>
    <AddLink list={v.links} onChange={(links) => onChange({ ...v, links })} /></div>;
}
export async function putHeld(task: number, uid: string, v: Held) {
  let why = "", left = 0;
  for (const go of [...v.files.map((x) => () => clipFile(task, uid, x.file)), ...v.links.map((u) => () => clipLink(task, u))]) try { await go(); } catch (e) { left++; why = say(e); }
  return left ? `업무는 저장했지만 사진·링크 ${left}개를 붙이지 못했어요. 업무를 열어 다시 붙여주세요. (${why})` : "";
}
