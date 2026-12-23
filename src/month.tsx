import { useState, type ReactNode } from "react";
import { addDays, today, weekday } from "./lib";
import { Sheet } from "./ui";

/** 그 달이 든 주를 모두. 일요일부터, 4~6주 */
export function monthDays(day: string) {
  const first = day.slice(0, 8) + "01", from = addDays(first, -weekday(first)), end = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).toISOString().slice(0, 10), out: string[] = [];
  for (let d = from; d <= end || weekday(d) !== 0; d = addDays(d, 1)) out.push(d);
  return out;
}
export const shiftMonth = (day: string, k: number) => { const d = new Date(day.slice(0, 8) + "01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + k); const to = d.toISOString().slice(0, 10); return to.slice(0, 7) === today().slice(0, 7) ? today() : to; };

/** 연도와 달을 한 번에 고르기 */
function MonthPick({ day, set, onClose }: { day: string; set: (d: string) => void; onClose: () => void }) {
  const [y, setY] = useState(+day.slice(0, 4));
  return <Sheet label="달 고르기" onClose={onClose}><header className="head sm"><div className="calhead pick"><button type="button" aria-label="지난해" onClick={() => setY(y - 1)}>‹</button><h2>{y}년</h2><button type="button" aria-label="다음 해" onClick={() => setY(y + 1)}>›</button></div><button onClick={onClose}>닫기</button></header>
    <div className="months">{Array.from({ length: 12 }, (_, i) => { const m = `${y}-${String(i + 1).padStart(2, "0")}`; return <button key={m} type="button" aria-pressed={m === day.slice(0, 7)} onClick={() => { set(shiftMonth(`${m}-01`, 0)); onClose(); }}>{i + 1}월</button>; })}</div></Sheet>;
}
export function MonthHead({ day, set, children }: { day: string; set: (d: string) => void; children?: ReactNode }) {
  const [pick, setPick] = useState(false);
  return <><div className="calhead round"><button type="button" aria-label="지난달" onClick={() => set(shiftMonth(day, -1))}>‹</button><h2><button type="button" className="ym" aria-haspopup="dialog" onClick={() => setPick(true)}>{day.slice(0, 4)}년 {+day.slice(5, 7)}월 <small aria-hidden="true">▼</small></button></h2><button type="button" aria-label="다음 달" onClick={() => set(shiftMonth(day, 1))}>›</button><span className="gap" />{day.slice(0, 7) !== today().slice(0, 7) && <button type="button" onClick={() => set(today())}>이번 달</button>}{children}</div>{pick && <MonthPick day={day} set={set} onClose={() => setPick(false)} />}</>;
}
