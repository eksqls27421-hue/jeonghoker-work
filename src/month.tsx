import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { addDays, fmtDay, today, weekday } from "./lib";

/** 그 달이 든 주를 모두. 일요일부터, 4~6주 */
export function monthDays(day: string) {
  const first = day.slice(0, 8) + "01", from = addDays(first, -weekday(first)), end = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).toISOString().slice(0, 10), out: string[] = [];
  for (let d = from; d <= end || weekday(d) !== 0; d = addDays(d, 1)) out.push(d);
  return out;
}
export const shiftMonth = (day: string, k: number) => { const d = new Date(day.slice(0, 8) + "01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + k); const to = d.toISOString().slice(0, 10); return to.slice(0, 7) === today().slice(0, 7) ? today() : to; };

/** 한 달을 스크롤 없이 한 화면에. 남은 높이를 주 수로 나누고, 칸에 들어갈 줄 수를 칸에 알려준다 */
export function MonthGrid({ day, onPick, label, cell }: { day: string; onPick: (d: string) => void; label: (d: string) => string; cell: (d: string, /** 날짜 아래에 들어가는 줄 수 */ lines: number, /** 휴대폰처럼 좁은 칸 */ slim: boolean) => ReactNode }) {
  const days = monthDays(day), weeks = days.length / 7, box = useRef<HTMLDivElement>(null), [fit, setFit] = useState({ h: 0, w: 0 }), now = today();
  useLayoutEffect(() => {
    const el = box.current!, main = el.closest("main"); if (!main) return;
    const measure = () => { const top = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop, room = main.clientHeight - top - 8; setFit({ h: Math.round(Math.max(weeks * 37 + 22, Math.min(room, weeks * 128 + 22))), w: el.clientWidth / 7 }); };
    measure(); const o = new ResizeObserver(measure); o.observe(main); for (const x of main.children) o.observe(x); return () => o.disconnect();
  }, [weeks]);
  const row = (fit.h - 22) / weeks, slim = fit.w < 84, lines = Math.max(0, Math.floor((row - 30) / 20));
  return <div ref={box} className={`month fit${slim ? " slim" : ""}`} style={{ height: fit.h || undefined, gridTemplateRows: `18px repeat(${weeks},minmax(0,1fr))` }}>
    {["일", "월", "화", "수", "목", "금", "토"].map((d) => <span key={d} className="wd" aria-hidden="true">{d}</span>)}
    {fit.h > 0 && days.map((d) => <button key={d} type="button" data-day={d} aria-pressed={d === day} aria-label={`${fmtDay(d)} ${label(d)}`} className={`${d === now ? "now" : ""}${d.slice(0, 7) !== day.slice(0, 7) ? " far" : ""}`} onClick={() => onPick(d)}>{cell(d, lines, slim)}</button>)}</div>;
}
export const MonthHead = ({ day, set, children }: { day: string; set: (d: string) => void; children?: ReactNode }) => <div className="calhead"><button type="button" aria-label="지난달" onClick={() => set(shiftMonth(day, -1))}>이전</button><h2>{day.slice(0, 4)}년 {+day.slice(5, 7)}월</h2><button type="button" aria-label="다음 달" onClick={() => set(shiftMonth(day, 1))}>다음</button>{children}<button type="button" onClick={() => set(today())}>오늘</button></div>;
