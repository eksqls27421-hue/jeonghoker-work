import { useEffect, useRef, useState } from "react";
import { addDays, today, useApp } from "../lib";
import { Page } from "../ui";
import { Overview, QuickNumbers } from "./Numbers";
import { dayArg, PlanMonth } from "./PlanMonth";
import { SalesExcel } from "./SalesExcel";
import { useStores } from "./Shops";

/** 맨 위는 이번 주 일정(누르면 한 달), 그 아래에 하루의 매출·예약·촬영. 매장은 자기 매장만, 본사는 담당 매장 전체 */
export function Today({ arg }: { arg?: string }) {
  const a = useApp(), stores = useStores(), [day, setDay] = useState(dayArg(arg) ?? today()), [sel, setSel] = useState(today()), [quick, setQuick] = useState<string | null>(null), [n, bump] = useState(0), last = addDays(today(), 14), sell = a.role.can_report || a.role.see_report;
  const name = [sell && "매출", !a.role.see_design && "예약", !a.role.see_paid && "촬영"].filter(Boolean).join("·"), daily = useRef<HTMLElement>(null), down = () => daily.current?.scrollIntoView({ block: "start" }), jump = !!arg;
  // 달력 높이가 정해진 다음에 내려간다
  useEffect(() => { if (jump) { const t = setTimeout(down, 60); return () => clearTimeout(t); } }, [jump, arg]);
  return <Page title="오늘">
    <PlanMonth brief extra={<button type="button" aria-label={`${name} 보기`} onClick={down}>{name.split("·")[0]} 보기</button>} sel={sel} setSel={setSel} onDay={{ name, upto: last, go: (d) => { setDay(d); setTimeout(down, 60); } }} />
    <section ref={daily} className="daily"><div className="head"><h2>{name}</h2><div className="btns"><button aria-label="전날" onClick={() => setDay(addDays(day, -1))}>이전</button><input type="date" aria-label="날짜" max={last} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /><button aria-label="다음 날" disabled={day >= last} onClick={() => setDay(addDays(day, 1))}>다음</button></div></div>
      {sell && <div className="btns tools"><SalesExcel month={day.slice(0, 7)} stores={stores} /></div>}
      <Overview day={day} stores={stores} n={n} onQuick={a.role.can_report && day <= today() ? setQuick : undefined} /></section>
    {quick && <QuickNumbers store={quick} day={day} onClose={() => setQuick(null)} onSaved={() => { setQuick(null); bump((x) => x + 1); }} />}
  </Page>;
}
