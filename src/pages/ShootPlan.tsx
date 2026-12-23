import { useState } from "react";
import { askShoot, endShoot, takeShoot, type ShootPlan, type Task } from "../api";
import { fmtTime, fromLocal, manages, today, toLocal, useApp, whoIs } from "../lib";

/** 디자이너에게 촬영을 부탁하는 단추 */
export function ShootAsk({ spot = {} }: { spot?: { store_id?: string; company_id?: string } }) {
  const a = useApp(); if (!a.role.can_create) return null;
  return <button type="button" onClick={() => a.create({ kind: "design", ...spot }, { form: "shoot" })}>촬영 요청</button>;
}

/** 내가 찍는 쪽인지, 부탁한 쪽인지. 서버가 같은 규칙으로 다시 확인한다 */
export const shootSide = (a: ReturnType<typeof useApp>, t: Task) => ({ shoots: t.assignee ? t.assignee === a.me.id : a.role.see_design, asks: t.created_by === a.me.id || manages(a) || (a.role.side === "store" && a.role.can_art) });

/** 촬영 날짜를 맞추고, 찍은 뒤 디자인으로 넘긴다 */
export function ShootPlanBox({ t, p, pics, reload }: { t: Task; p: ShootPlan; pics: number; reload: () => Promise<void> }) {
  const a = useApp(), { shoots, asks } = shootSide(a, t), [form, setForm] = useState(false), [at, setAt] = useState(toLocal(p.at)), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const act = async (f: () => Promise<unknown>, done: string) => { setBusy(true); await a.run(f, done); await reload(); setBusy(false); }, mine = (p.state === "ask" && shoots) || (p.state === "offer" && asks), done = p.state === "shot";
  if (done && t.status === 3) return <section className="shootbox"><h2>촬영 {fmtTime(p.at)}</h2><p className="hint">촬영을 마쳤어요.</p></section>;
  return <section className="shootbox"><h2>{p.state === "set" ? "촬영 날짜" : done ? "촬영한 날" : p.state === "offer" ? "제안한 날짜" : "원하는 날짜"} <strong>{fmtTime(p.at)}</strong></h2>
    {p.note && <p>{whoIs(a, p.by_member, t.store_id)}: {p.note}</p>}
    <p className="hint">{done ? "찍은 사진으로 디자인 작업 중이에요." : p.state === "set" ? "달력에 들어갔어요. 전날 저녁과 당일 아침에 알림이 가요." : mine ? "이 날짜가 괜찮은지 알려주세요." : p.state === "ask" ? "디자이너의 답을 기다리는 중이에요." : "요청한 쪽의 답을 기다리는 중이에요."}</p>
    {!done && t.status < 3 && (shoots || asks) && <>
      <div className="btns">{mine && <button className="main" disabled={busy} onClick={() => act(() => takeShoot(p), "촬영 날짜를 정했어요. 달력에 들어갔어요.")}>이 날짜로 정하기</button>}<button aria-expanded={form} disabled={busy} onClick={() => setForm(!form)}>{mine ? "다른 날짜 제안하기" : "날짜 바꾸기"}</button></div>
      {form && <form className="form gap" onSubmit={(e) => { e.preventDefault(); void act(() => askShoot(t.id, fromLocal(at), note.trim()), "날짜를 보냈어요. 상대가 확인하면 정해져요."); }}><label>날짜·시간<input required type="datetime-local" min={`${today()}T00:00`} value={at} onChange={(e) => setAt(e.target.value)} /></label><label>한마디 (선택)<input maxLength={500} placeholder="예: 점심 영업이 끝난 뒤가 좋아요" value={note} onChange={(e) => setNote(e.target.value)} /></label><button className="main wide" disabled={busy}>날짜 보내기</button></form>}
      {p.state === "set" && (shoots || manages(a)) && (pics ? <div className="gap"><p className="hint">찍은 사진 {pics}장이 올라왔어요. 이제 어떻게 할까요?</p><div className="btns"><button className="main" disabled={busy} onClick={() => act(() => endShoot(t.id, true), "디자인 작업으로 넘어갔어요.")}>이 사진으로 디자인 시작</button><button disabled={busy} onClick={() => act(() => endShoot(t.id, false), "촬영을 마쳤어요.")}>촬영만 하고 끝내기</button></div></div> : <p className="hint">촬영이 끝나면 아래 ‘찍은 사진’에 올려주세요. 그러면 디자인으로 넘길 수 있어요.</p>)}</>}
  </section>;
}
