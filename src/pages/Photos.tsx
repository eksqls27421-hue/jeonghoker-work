import { useRef, useState } from "react";
import { addPhoto, captionPhoto, imageUrl, removePhoto, say, type Detail, type Task } from "../api";
import { manages, nameOf, useApp } from "../lib";
import { Fold, Notice, Picture, useDrop } from "../ui";
import type { Slot } from "../forms";
import { isBlurry } from "../sharp";
import { Blurry, lack, MIN_SHOTS, Shoot } from "./Shoot";

/** menu는 같은 메뉴로 묶는 번호, 이름은 caption에 함께 적는다 */
export type Pending = { slot: Slot; file: File; url: string; caption: string; menu?: number };
/** 촬영 가이드에서 들고 오는 사진, 저장된 뒤 할 일 */
export type Start = { files?: File[]; menu?: string; then?: () => void; /** 처음 고를 양식 */ form?: string };
export const MAX_PHOTOS = 100;
const images = (l: File[]) => l.filter((f) => f.type.startsWith("image/"));

/** 사진을 받는 단추. 음식 사진은 흐린지 살펴보고, 메뉴마다 5장이 되어야 넘긴다 */
function Picker({ room, label, food, have = 0, menu = "", onAdd }: { room: number; label: string; food: boolean; have?: number; menu?: string; onAdd: (l: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null), [cam, setCam] = useState(false), [busy, setBusy] = useState(false), [soft, setSoft] = useState<{ ok: File[]; bad: { file: File; url: string }[] } | null>(null);
  const add = async (l: File[]) => {
    const f = images(l).slice(0, room); if (!f.length) return; if (!food) return onAdd(f);
    setBusy(true); const ok: File[] = [], bad: { file: File; url: string }[] = [];
    for (const file of f) if (await isBlurry(file)) bad.push({ file, url: URL.createObjectURL(file) }); else ok.push(file);
    setBusy(false); if (bad.length) setSoft({ ok, bad }); else onAdd(ok);
  };
  const end = (l: File[]) => { soft!.bad.forEach((x) => URL.revokeObjectURL(x.url)); setSoft(null); if (l.length) onAdd(l); }, { over, drop } = useDrop((l) => void add(l), room > 0);
  return <div className={over ? "dropzone over" : "dropzone"} {...drop}><div className="btns">{food && <button type="button" disabled={room < 1 || busy} onClick={() => setCam(true)}>틀에 맞춰 찍기</button>}<button type="button" disabled={room < 1 || busy} onClick={() => ref.current!.click()}>{busy ? "사진 확인하는 중" : label}</button><span className="dragtip">여러 장을 끌어다 놓아도 돼요</span></div>
    <input ref={ref} type="file" accept="image/*" multiple hidden aria-label={menu ? `${menu} ${label}` : label} onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; void add(l); }} />
    {soft && <Blurry list={soft.bad} onRetake={() => end(soft.ok)} onKeep={() => end([...soft.ok, ...soft.bad.map((x) => x.file)])} />}
    {cam && <Shoot max={room} have={have} menu={menu} done="넣기" onClose={() => setCam(false)} onShots={(l) => { setCam(false); onAdd(l.map((s) => { URL.revokeObjectURL(s.url); return s.file; })); }} />}</div>;
}
const Count = ({ n }: { n: number }) => <small className={n < MIN_SHOTS ? "need" : "off"}>{n}/{MIN_SHOTS}장{n > 0 && n < MIN_SHOTS && ` · ${MIN_SHOTS - n}장 더 필요해요`}</small>;

/** 저장하기 전에 볼 것: 이름이 빠졌거나 5장이 안 되는 메뉴. 없으면 빈 글 */
export function shortOf(all: Pending[]) {
  const g = new Map<number, Pending[]>(); for (const p of all) if (p.slot === "food") g.set(p.menu!, [...(g.get(p.menu!) ?? []), p]);
  const few = [...g.values()].filter((l) => l.length < MIN_SHOTS).map((l) => `${l[0].caption.trim() || "이름 없는 메뉴"} ${MIN_SHOTS - l.length}장`), bare = [...g.values()].some((l) => !l[0].caption.trim());
  return few.length ? `메뉴마다 ${MIN_SHOTS}장 이상이어야 저장돼요. 더 필요한 사진은 ${few.join(", ")}이에요.` : bare ? "사진을 넣은 메뉴의 이름을 적어주세요." : "";
}

type PendingProps = { slot: Slot; name: string; all: Pending[]; /** 양식에 적은 메뉴 이름 */ names?: string[]; onChange: (f: (l: Pending[]) => Pending[]) => void };
/** 요청을 보내기 전에 고른 사진. 요청이 저장된 뒤에 올린다 */
export function PendingPhotos({ slot, name, all, names = [], onChange }: PendingProps) {
  const food = slot === "food", room = MAX_PHOTOS - all.length, [menus, setMenus] = useState([{ id: 1, name: all.find((p) => p.menu === 1)?.caption ?? "" }]), next = useRef(2), list = all.filter((p) => p.slot === slot);
  const add = (menu?: number, caption = "") => (l: File[]) => onChange((x) => [...x, ...images(l).slice(0, MAX_PHOTOS - x.length).map((file) => ({ slot, file, url: URL.createObjectURL(file), caption, menu }))]);
  const thumb = (p: Pending) => <span key={p.url} className="file"><img className="thumb" src={p.url} alt="" />{!food && <input aria-label="참고할 부분" placeholder="참고할 부분" maxLength={200} value={p.caption} onChange={(e) => onChange((l) => l.map((x) => (x.url === p.url ? { ...x, caption: e.target.value } : x)))} />}<button type="button" onClick={() => { URL.revokeObjectURL(p.url); onChange((l) => l.filter((x) => x.url !== p.url)); }}>빼기</button></span>;
  if (!food) return <div className="wide"><p className="flabel">{name}{list.length > 0 && ` ${list.length}장`}</p>{list.length > 0 && <div className="files">{list.map(thumb)}</div>}<Picker room={room} food={false} label="사진 고르기" onAdd={add()} /></div>;
  const rename = (id: number, v: string) => { setMenus((m) => m.map((x) => (x.id === id ? { ...x, name: v } : x))); onChange((l) => l.map((p) => (p.menu === id ? { ...p, caption: v } : p))); }, more = (v = "") => { const blank = v && menus.find((m) => !m.name.trim()); if (blank) return rename(blank.id, v); setMenus((m) => [...m, { id: next.current++, name: v }]); };
  const rest = [...new Set(names.map((x) => x.trim()).filter(Boolean))].filter((x) => !menus.some((m) => m.name.trim() === x));
  return <div className="wide"><p className="flabel">{name}</p><p className="hint">메뉴마다 {MIN_SHOTS}장 이상 넣어주세요. 사진이 필요 없는 요청이면 비워두세요.</p>
    {menus.map((m, i) => { const l = list.filter((p) => p.menu === m.id); return <fieldset key={m.id} className="menuset"><legend>메뉴 {i + 1} <Count n={l.length} /></legend>
      <div className="btns"><input aria-label={`사진 메뉴 이름 ${i + 1}`} placeholder="메뉴 이름" maxLength={60} value={m.name} onChange={(e) => rename(m.id, e.target.value)} />{menus.length > 1 && <button type="button" aria-label={`사진 메뉴 ${i + 1} 빼기`} onClick={() => { l.forEach((p) => URL.revokeObjectURL(p.url)); onChange((x) => x.filter((p) => p.menu !== m.id)); setMenus((x) => x.filter((y) => y.id !== m.id)); }}>메뉴 빼기</button>}</div>
      {l.length > 0 && <div className="files">{l.map(thumb)}</div>}<Picker room={room} food have={l.length} menu={m.name.trim()} label="사진 고르기" onAdd={add(m.id, m.name)} /></fieldset>; })}
    <div className="btns">{rest.map((x) => <button type="button" key={x} onClick={() => more(x)}>＋ {x}</button>)}<button type="button" onClick={() => more()}>＋ 사진 넣을 메뉴 더하기</button></div></div>;
}

/** 저장된 요청의 사진 */
export function TaskPhotos({ slot, name, t, d, reload }: { slot: Slot; name: string; t: Task; d: Detail; reload: () => Promise<void> }) {
  const a = useApp(), [busy, setBusy] = useState(""), may = t.status < 3, l = d.photos.filter((p) => p.slot === slot), room = MAX_PHOTOS - d.photos.length, mine = (id: string) => may && (id === a.me.id || manages(a) || t.created_by === a.me.id);
  const food = slot === "food", [fresh, setFresh] = useState(""), [few, setFew] = useState<{ menu: string; n: number } | null>(null), groups = [...new Set(l.map((p) => p.caption.trim()))].map((menu) => ({ menu, l: l.filter((p) => p.caption.trim() === menu) }));
  const add = async (files: File[], menu = "") => {
    const f = images(files).slice(0, room), have = l.filter((p) => p.caption.trim() === menu).length; let n = 0;
    if (food && have + f.length < MIN_SHOTS) return setFew({ menu, n: have + f.length });
    await a.quick(async () => { for (const x of f) { setBusy(`${++n} / ${f.length}장 올리는 중`); await addPhoto(t.id, a.me.id, x, slot, menu); } }, `사진 ${f.length}장을 올렸어요.`); setBusy(""); setFresh(""); await reload();
  };
  const save = () => a.quick(async () => {
    for (let i = 0; i < l.length; i++) {
      setBusy(`${i + 1} / ${l.length}장 받는 중`);
      const r = await fetch(await imageUrl(l[i].path)); if (!r.ok) throw new Error("사진을 받지 못했어요. 잠시 뒤 다시 해주세요.");
      const u = URL.createObjectURL(await r.blob()), x = document.createElement("a"); x.href = u; x.download = `${t.title}-${String(i + 1).padStart(2, "0")}${l[i].caption ? "-" + l[i].caption : ""}.jpg`.replace(/[\\/:*?"<>|\n]/g, " "); x.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    }
  }).then(() => setBusy(""));
  const drop1 = (id: string, path: string) => async () => { if (await a.quick(() => removePhoto(Number(id), path), "사진을 뺐어요.")) await reload(); };
  const pic = (p: (typeof l)[number]) => <span key={p.id} className="file"><Picture path={p.path} alt={p.caption || name} big />{!food && <Caption key={p.caption} hint="참고할 부분" text={p.caption} edit={may && p.added_by === a.me.id} onSave={async (c) => { if (await a.quick(() => captionPhoto(p.id, c))) await reload(); }} />}<small className="hint">{nameOf(a, p.added_by)}</small>
    {mine(p.added_by) && <button type="button" onClick={drop1(String(p.id), p.path)}>빼기</button>}</span>;
  return <><Fold title={name} sum={l.length ? (food ? `메뉴 ${groups.length}개 · ${l.length}장` : `${l.length}장`) : "아직 없음"} open={t.status < 2 && l.length > 0}>
    {food ? groups.map((g) => <fieldset key={g.menu} className="menuset"><legend>{g.menu || "메뉴 이름 없음"} <Count n={g.l.length} /></legend>
        {may && g.l.every((p) => p.added_by === a.me.id) && <Caption hint="메뉴 이름" text={g.menu} edit onSave={async (c) => { if (c && (await a.quick(async () => { for (const p of g.l) await captionPhoto(p.id, c); }))) await reload(); }} />}
        <div className="files">{g.l.map(pic)}</div>{may && !busy && <Picker room={room} food have={g.l.length} menu={g.menu} label="사진 더하기" onAdd={(f) => void add(f, g.menu)} />}</fieldset>)
      : l.length > 0 && <div className="files">{l.map(pic)}</div>}
    {busy ? <p className="hint" role="status">{busy}</p> : <>{may && (food ? <fieldset className="menuset"><legend>{l.length ? "다른 메뉴 사진 넣기" : "메뉴 사진 넣기"}</legend><p className="hint">메뉴 이름을 적고 {MIN_SHOTS}장 이상 넣어주세요.</p><input aria-label="사진 넣을 메뉴 이름" placeholder="메뉴 이름" maxLength={60} value={fresh} onChange={(e) => setFresh(e.target.value)} />{fresh.trim() && <Picker room={room} food have={l.filter((p) => p.caption.trim() === fresh.trim()).length} menu={fresh.trim()} label="사진 더하기" onAdd={(f) => void add(f, fresh.trim())} />}</fieldset>
        : <Picker room={room} food={false} label="사진 더하기" onAdd={(f) => void add(f)} />)}{l.length > 0 && <div className="btns"><button type="button" onClick={() => void save()}>{l.length}장 모두 내려받기</button></div>}</>}
  </Fold>{few && <Notice title={`사진이 ${MIN_SHOTS - few.n}장 더 필요해요`} text={`${few.menu ? `${few.menu}: ` : ""}지금 ${few.n}장이에요. ${lack(few.n)} 한 번에 모두 골라주세요.`} acts={[["확인", () => setFew(null)]]} />}</>;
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
