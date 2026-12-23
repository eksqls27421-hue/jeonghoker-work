import { useCallback, useEffect, useRef, useState } from "react";
import { isBlurry } from "../sharp";
import { useApp } from "../lib";
import { Notice, useDrop } from "../ui";

/** 틀은 100×125(4:5) 같은 화면 비율 안에서 그린다. w, h는 화면 폭에 대한 %다 */
type Guide = { id: string; name: string; tip: string; how: string; w: number; h: number; r: number; inner?: number; extra?: [number, number, number][] };
const GUIDES: Guide[] = [
  { id: "top", name: "둥근 접시", tip: "접시 가장자리를 원에 맞춰주세요", how: "접시 바로 위에서, 휴대폰을 바닥과 나란히", w: 82, h: 82, r: 50, inner: 0.66 },
  { id: "bowl", name: "그릇 45도", tip: "그릇 윗부분을 타원에 맞춰주세요", how: "앉아서 보는 높이로 비스듬히", w: 84, h: 52, r: 50, inner: 0.72 },
  { id: "tray", name: "네모 접시", tip: "접시 네 모서리를 틀에 맞춰주세요", how: "접시 바로 위에서, 틀과 나란히", w: 84, h: 60, r: 5 },
  { id: "cup", name: "잔·병", tip: "잔이나 병을 세로 틀 안에 세워주세요", how: "잔과 같은 높이에서 정면으로", w: 42, h: 92, r: 9 },
  { id: "table", name: "한 상", tip: "큰 메뉴는 가운데, 반찬은 둘레 원에 놓아주세요", how: "상 바로 위에서, 모두 들어오게", w: 48, h: 48, r: 50, extra: [[17, 17, 25], [83, 17, 25], [17, 83, 25], [83, 83, 25]] },
];
const RATIOS = [{ id: "4:5", v: 4 / 5 }, { id: "1:1", v: 1 }, { id: "9:16", v: 9 / 16 }, { id: "4:3", v: 4 / 3 }];
export type Shot = { file: File; url: string };
/** 메뉴마다 이만큼은 찍어야 저장된다 */
export const MIN_SHOTS = 5;
export const lack = (n: number) => `메뉴마다 ${MIN_SHOTS}장 이상이어야 저장돼요. ${MIN_SHOTS - n}장 더 넣어주세요.`;
/** 틀 안쪽이 사진에서 차지하는 몫 */
const inside = (g: Guide, ratio: number) => { const H = 100 / ratio, k = Math.min(1, (H * 0.92) / (g.extra ? 100 : g.h)); return { w: (g.w * k) / 100, h: (g.h * k) / H }; };

function Frame({ g, ratio }: { g: Guide; ratio: number }) {
  // 좌표: 폭 100, 높이 100/ratio. 틀이 화면 밖으로 나가면 비율을 지켜 줄인다
  const H = 100 / ratio, all = g.extra ? 100 : g.h, k = Math.min(1, (H * 0.92) / all), w = g.w * k, h = g.h * k, cx = 50, cy = H / 2, rx = g.r === 50 ? w / 2 : g.r * k, ry = g.r === 50 ? h / 2 : g.r * k;
  const box = (s: number) => ({ x: cx - (w * s) / 2, y: cy - (h * s) / 2, width: w * s, height: h * s, rx: rx * s, ry: ry * s }), more = (g.extra ?? []).map(([x, y, d]) => ({ cx: cx + (x - 50) * k, cy: cy + (y - 50) * k, r: (d * k) / 2 }));
  return <svg className="guide" viewBox={`0 0 100 ${H}`} aria-hidden="true"><defs><mask id="hole"><rect width="100" height={H} fill="#fff" /><rect {...box(1)} fill="#000" />{more.map((c, i) => <circle key={i} {...c} fill="#000" />)}</mask></defs>
    <rect width="100" height={H} fill="#0b0d1a80" mask="url(#hole)" /><g fill="none" stroke="#fff" strokeWidth=".7"><rect {...box(1)} />{more.map((c, i) => <circle key={i} {...c} />)}<g strokeDasharray="2 2" strokeWidth=".4">{g.inner && <rect {...box(g.inner)} />}<path d={`M${cx - 4} ${cy}h8M${cx} ${cy - 4}v8`} strokeDasharray="none" /></g></g></svg>;
}

/** 카메라 위에 틀을 겹쳐 보여주고 그 비율대로 찍는다. 틀은 사진에 남지 않는다 */
export function Shoot({ max = 30, have = 0, menu = "", done, onClose, onShots }: { max?: number; /** 이 메뉴에 이미 있는 장수 */ have?: number; menu?: string; done: string; onClose: () => void; onShots: (l: Shot[]) => void }) {
  const dlg = useRef<HTMLDialogElement>(null), video = useRef<HTMLVideoElement>(null), stream = useRef<MediaStream>(undefined), pick = useRef<HTMLInputElement>(null);
  const [g, setG] = useState(GUIDES[0]), [ratio, setRatio] = useState(RATIOS[0]), [face, setFace] = useState<"environment" | "user">("environment"), [err, setErr] = useState(""), [ready, setReady] = useState(false), [shots, setShots] = useState<Shot[]>([]), [flash, setFlash] = useState(false);
  const shotsRef = useRef(shots), handed = useRef(false); shotsRef.current = shots;
  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = undefined; };
  const start = useCallback(async (alive: () => boolean) => {
    setErr(""); setReady(false); stop();
    if (!navigator.mediaDevices?.getUserMedia) return setErr("이 브라우저에서는 카메라를 바로 켤 수 없어요. 아래 ‘사진 고르기’로 넣거나, 크롬이나 사파리에서 열어주세요.");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: face }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
      if (!alive()) return s.getTracks().forEach((t) => t.stop());
      stream.current = s; const v = video.current!; v.srcObject = s; await v.play().catch(() => {}); if (alive()) setReady(true);
    } catch (e) {
      const n = (e as Error).name;
      if (alive()) setErr(n === "NotAllowedError" ? "카메라가 막혀 있어요. 휴대폰이나 브라우저 설정에서 이 어플의 카메라를 허용한 뒤 다시 켜주세요." : n === "NotFoundError" ? "카메라를 찾지 못했어요. 휴대폰에서 열거나 아래 ‘사진 고르기’로 넣어주세요." : "카메라를 켜지 못했어요. 다른 앱이 쓰고 있다면 닫고 다시 켜주세요.");
    }
  }, [face]);
  const [again, bump] = useState(0);
  useEffect(() => {
    let on = true; void start(() => on);
    // 다른 앱에 다녀오면 휴대폰이 카메라를 끄므로 다시 켠다
    const back = () => { if (!document.hidden && stream.current && !stream.current.getVideoTracks().some((t) => t.readyState === "live" && !t.muted)) void start(() => on); };
    document.addEventListener("visibilitychange", back);
    return () => { on = false; document.removeEventListener("visibilitychange", back); stop(); };
  }, [start, again]);
  useEffect(() => { const d = dlg.current!; if (!d.open) d.showModal(); return () => { d.close(); if (!handed.current) shotsRef.current.forEach((s) => URL.revokeObjectURL(s.url)); }; }, []);
  const [soft, setSoft] = useState<Shot[]>([]), [warn, setWarn] = useState<"few" | "close" | null>(null), [busy, setBusy] = useState(false), total = have + shots.length;
  const keep = (l: Shot[]) => setShots((x) => [...x, ...l.slice(0, max - x.length)]);
  const add = async (l: File[], box?: { w: number; h: number }) => {
    setBusy(true); const ok: Shot[] = [], bad: Shot[] = [];
    for (const file of l.slice(0, max - shotsRef.current.length)) ((await isBlurry(file, box)) ? bad : ok).push({ file, url: URL.createObjectURL(file) });
    keep(ok); setSoft(bad); setBusy(false);
  };
  const quit = () => (shots.length ? setWarn("close") : onClose()), finish = () => { if (total < MIN_SHOTS) return setWarn("few"); handed.current = true; onShots(shots); };
  const snap = () => {
    const v = video.current!, W = v.videoWidth, H = v.videoHeight; if (!W) return;
    const w = Math.min(W, H * ratio.v), h = w / ratio.v, c = document.createElement("canvas"); c.width = Math.round(w); c.height = Math.round(h);
    c.getContext("2d")!.drawImage(v, (W - w) / 2, (H - h) / 2, w, h, 0, 0, c.width, c.height);
    setFlash(true); setTimeout(() => setFlash(false), 140);
    c.toBlob((b) => b && void add([new File([b], `${g.name}-${Date.now()}.jpg`, { type: "image/jpeg" })], inside(g, ratio.v)), "image/jpeg", 0.92);
  };
  const { drop } = useDrop((l) => void add(l.filter((f) => f.type.startsWith("image/")))), full = shots.length >= max;
  return <dialog ref={dlg} className="shoot" aria-label="촬영 가이드" onCancel={(e) => { if (e.target !== dlg.current) return; e.preventDefault(); quit(); }} {...drop}>
    <header><b>{menu || "촬영 가이드"} <small className={total < MIN_SHOTS ? "need" : ""} role="status">{busy ? "확인하는 중" : `${total}/${MIN_SHOTS}장`}</small></b><button type="button" onClick={() => setFace(face === "user" ? "environment" : "user")}>카메라 전환</button><button type="button" onClick={quit}>닫기</button></header>
    <div className="opts" role="group" aria-label="틀">{GUIDES.map((x) => <button type="button" key={x.id} aria-pressed={x === g} onClick={() => setG(x)}>{x.name}</button>)}</div>
    <div className="stage"><div className="cam" style={{ aspectRatio: ratio.v, "--r": ratio.v } as React.CSSProperties}>
      <video ref={video} playsInline muted autoPlay className={face === "user" ? "flip" : ""} />{!err && <><Frame g={g} ratio={ratio.v} /></>}{flash && <i className="flash" />}
      {err && <div className="camerr" role="alert"><p>{err}</p><button type="button" onClick={() => bump(again + 1)}>카메라 다시 켜기</button></div>}</div></div>
    <p className="tip" role="status"><b>{g.tip}</b><span>{g.how}</span></p>
    <div className="opts" role="group" aria-label="사진 비율">{RATIOS.map((x) => <button type="button" key={x.id} aria-pressed={x === ratio} onClick={() => setRatio(x)}>{x.id}</button>)}</div>
    {shots.length > 0 && <div className="strip">{shots.map((s, i) => <button type="button" key={s.url} aria-label={`${i + 1}번째 사진 빼기`} onClick={() => { URL.revokeObjectURL(s.url); setShots(shots.filter((x) => x !== s)); }}><img src={s.url} alt="" /><span>빼기</span></button>)}</div>}
    <footer><button type="button" disabled={full} onClick={() => pick.current!.click()}>사진 고르기</button><button type="button" className="shutter" aria-label="찍기" disabled={!ready || full || busy} onClick={snap} /><button type="button" className="main" disabled={!shots.length || busy} onClick={finish}>{shots.length ? `${shots.length}장 ${done}` : done}</button></footer>
    <input ref={pick} type="file" accept="image/*" multiple hidden aria-label="사진 고르기" onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; if (l.length) void add(l); }} />
    {soft.length > 0 && <Blurry list={soft} camera onRetake={() => { soft.forEach((x) => URL.revokeObjectURL(x.url)); setSoft([]); }} onKeep={() => { keep(soft); setSoft([]); }} />}
    {warn === "few" && <Notice title={`사진이 ${MIN_SHOTS - total}장 더 필요해요`} text={`${menu ? `${menu}: ` : ""}지금 ${total}장이에요. ${lack(total)}`} acts={[["계속 찍기", () => setWarn(null)]]} />}
    {warn === "close" && <Notice title="찍은 사진이 사라져요" text={`아직 저장하지 않은 사진이 ${shots.length}장 있어요.`} acts={[["계속 찍기", () => setWarn(null)], ["버리고 닫기", onClose]]} />}
  </dialog>;
}

/** 흔들렸거나 초점이 안 맞은 사진을 다시 찍게 한다 */
export function Blurry({ list, camera, onRetake, onKeep }: { list: { url: string }[]; camera?: boolean; onRetake: () => void; onKeep: () => void }) {
  return <Notice title={camera ? "다시 찍어주세요" : "다시 골라주세요"} text={`사진${list.length > 1 ? ` ${list.length}장` : ""}이 흔들렸거나 초점이 안 맞았어요. ${camera ? "휴대폰을 잠깐 멈추고 음식을 한 번 눌러 초점을 맞춘 뒤 찍어주세요." : "또렷한 사진으로 바꿔주세요."}`} acts={[[camera ? "다시 찍기" : "빼고 다시 고르기", onRetake], ["그래도 쓰기", onKeep]]} pics={list.map((x) => x.url)} />;
}

/** 요청과 상관없이 찍어서 휴대폰에 저장하거나 다른 앱으로 보낼 때 */
export function ShootButton({ spot = {} }: { spot?: { store_id?: string; company_id?: string } }) {
  const a = useApp(), [open, setOpen] = useState(false), [got, setGot] = useState<Shot[] | null>(null), [menu, setMenu] = useState("");
  const out = async (l: Shot[]) => {
    const files = l.map((s) => s.file); setGot(null);
    try { if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files })) { await navigator.share({ files }); return; } } catch (e) { if ((e as Error).name === "AbortError") return; }
    for (const s of l) { const x = document.createElement("a"); x.href = s.url; x.download = s.file.name; x.click(); await new Promise((r) => setTimeout(r, 300)); }
  };
  return <><button type="button" onClick={() => setOpen(true)}>촬영 가이드</button>{open && <Shoot done="저장" onClose={() => setOpen(false)} onShots={(l) => { setOpen(false); if (a.role.can_create) { setMenu(""); setGot(l); } else void out(l); }} />}
    {got && <Notice title="이 사진으로 디자인 요청할까요?" text={`찍은 사진 ${got.length}장이 요청에 바로 붙어요. ‘아니요’를 누르면 사진만 저장돼요.`} pics={got.map((s) => s.url)} acts={[["예, 요청할게요", () => { const files = got.map((s) => { URL.revokeObjectURL(s.url); return s.file; }); setGot(null); a.create({ kind: "design", ...spot }, { files, menu: menu.trim() }); }], ["아니요, 사진만 저장", () => void out(got)]]}>
      <label className="ask">메뉴 이름<input maxLength={60} placeholder="예: 겨울 전골" value={menu} onChange={(e) => setMenu(e.target.value)} /></label></Notice>}</>;
}
