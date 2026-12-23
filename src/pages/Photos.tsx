import { useRef, useState } from "react";
import { addPhoto, captionPhoto, imageUrl, removePhoto, say, type Detail, type Task } from "../api";
import { manages, nameOf, useApp } from "../lib";
import { Fold, Picture, useDrop } from "../ui";
import type { Slot } from "../forms";
import { Shoot } from "./Shoot";

export type Pending = { slot: Slot; file: File; url: string; caption: string };
export const MAX_PHOTOS = 30;

function Picker({ room, label, camera, onAdd }: { room: number; label: string; camera: boolean; onAdd: (l: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null), [cam, setCam] = useState(false);
  return <><div className="btns">{camera && <button type="button" disabled={room < 1} onClick={() => setCam(true)}>틀에 맞춰 찍기</button>}<button type="button" disabled={room < 1} onClick={() => ref.current!.click()}>{label}</button><span className="dragtip">여러 장을 끌어다 놓아도 돼요</span></div>
    <input ref={ref} type="file" accept="image/*" multiple hidden aria-label={label} onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; if (l.length) onAdd(l.slice(0, room)); }} />
    {cam && <Shoot max={room} done="넣기" onClose={() => setCam(false)} onShots={(l) => { setCam(false); onAdd(l.map((s) => { URL.revokeObjectURL(s.url); return s.file; })); }} />}</>;
}

/** 요청을 보내기 전에 고른 사진. 요청이 저장된 뒤에 올린다 */
export function PendingPhotos({ slot, name, all, onChange }: { slot: Slot; name: string; all: Pending[]; onChange: (f: (l: Pending[]) => Pending[]) => void }) {
  const list = all.filter((p) => p.slot === slot), food = slot === "food", hint = food ? "메뉴 이름" : "참고할 부분", add = (l: File[]) => onChange((x) => [...x, ...l.filter((f) => f.type.startsWith("image/")).slice(0, MAX_PHOTOS - x.length).map((file) => ({ slot, file, url: URL.createObjectURL(file), caption: "" }))]), { over, drop } = useDrop(add);
  return <div className={over ? "wide dropzone over" : "wide dropzone"} {...drop}><p className="flabel">{name}{list.length > 0 && ` ${list.length}장`}</p>
    {list.length > 0 && <div className="files">{list.map((p) => <span key={p.url} className="file"><img className="thumb" src={p.url} alt="" /><input aria-label={hint} placeholder={hint} maxLength={200} value={p.caption} onChange={(e) => onChange((l) => l.map((x) => x.url === p.url ? { ...x, caption: e.target.value } : x))} /><button type="button" onClick={() => { URL.revokeObjectURL(p.url); onChange((l) => l.filter((x) => x.url !== p.url)); }}>빼기</button></span>)}</div>}
    <Picker room={MAX_PHOTOS - all.length} camera={food} label="사진 고르기" onAdd={add} /></div>;
}

/** 저장된 요청의 사진 */
export function TaskPhotos({ slot, name, t, d, reload }: { slot: Slot; name: string; t: Task; d: Detail; reload: () => Promise<void> }) {
  const a = useApp(), [busy, setBusy] = useState(""), may = t.status < 3, l = d.photos.filter((p) => p.slot === slot), room = MAX_PHOTOS - d.photos.length, mine = (id: string) => may && (id === a.me.id || manages(a) || t.created_by === a.me.id);
  const add = async (files: File[]) => {
    const f = files.filter((x) => x.type.startsWith("image/")).slice(0, room); let n = 0;
    await a.quick(async () => { for (const x of f) { setBusy(`${++n} / ${f.length}장 올리는 중`); await addPhoto(t.id, a.me.id, x, slot); } }, `사진 ${f.length}장을 올렸어요.`); setBusy(""); await reload();
  };
  const save = () => a.quick(async () => {
    for (let i = 0; i < l.length; i++) {
      setBusy(`${i + 1} / ${l.length}장 받는 중`);
      const r = await fetch(await imageUrl(l[i].path)); if (!r.ok) throw new Error("사진을 받지 못했어요. 잠시 뒤 다시 해주세요.");
      const u = URL.createObjectURL(await r.blob()), x = document.createElement("a"); x.href = u; x.download = `${t.title}-${String(i + 1).padStart(2, "0")}${l[i].caption ? "-" + l[i].caption : ""}.jpg`.replace(/[\\/:*?"<>|\n]/g, " "); x.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    }
  }).then(() => setBusy(""));
  const { over, drop } = useDrop((f) => { if (!busy) void add(f); }, may);
  return <div className={over ? "dropzone over" : "dropzone"} {...drop}><Fold title={name} sum={l.length ? `${l.length}장` : "아직 없음"} open={t.status < 2 && l.length > 0}>
    {l.length > 0 && <div className="files">{l.map((p) => <span key={p.id} className="file"><Picture path={p.path} alt={p.caption || name} big /><Caption key={p.caption} hint={slot === "food" ? "메뉴 이름" : "참고할 부분"} text={p.caption} edit={may && p.added_by === a.me.id} onSave={async (c) => { if (await a.quick(() => captionPhoto(p.id, c))) await reload(); }} /><small className="hint">{nameOf(a, p.added_by)}</small>
      {mine(p.added_by) && <button type="button" onClick={async () => { if (await a.quick(() => removePhoto(p.id, p.path), "사진을 뺐어요.")) await reload(); }}>빼기</button>}</span>)}</div>}
    {busy ? <p className="hint" role="status">{busy}</p> : <>{may && <Picker room={room} camera={slot === "food"} label="사진 더하기" onAdd={(f) => void add(f)} />}{l.length > 0 && <div className="btns"><button type="button" onClick={() => void save()}>{l.length}장 모두 내려받기</button></div>}</>}
  </Fold></div>;
}
function Caption({ hint, text, edit, onSave }: { hint: string; text: string; edit: boolean; onSave: (t: string) => Promise<void> }) {
  const [v, set] = useState(text);
  return edit ? <input aria-label={hint} placeholder={hint} maxLength={200} value={v} onChange={(e) => set(e.target.value)} onBlur={() => { if (v.trim() !== text) void onSave(v.trim()); }} /> : <b>{text}</b>;
}

/** 요청이 이미 저장된 뒤라, 사진이 일부 안 올라가도 요청은 남기고 몇 장이 빠졌는지 알린다 */
export async function putPending(task: number, uid: string, list: Pending[]) {
  let left = list.length, why = "";
  for (const p of list) try { await addPhoto(task, uid, p.file, p.slot, p.caption.trim()); left--; } catch (e) { why = say(e); }
  return left ? `요청은 보냈지만 사진 ${left}장을 올리지 못했어요. 업무를 열어 다시 넣어주세요. (${why})` : "";
}
